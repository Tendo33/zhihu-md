// 共享连接层 lib/mcp-connection.js：握手身份、Vault 存储载荷、超时、Token 不匹配不重连
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { MCP_IDENTITY } from '../lib/mcp-identity.js';
import {
  CLOSE_CODE_TOKEN_MISMATCH,
  VAULT_SAVE_TIMEOUT_MS,
  createMcpConnection,
  sleep,
} from '../lib/mcp-connection.js';

const sockets = [];

class FakeSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    sockets.push(this);
  }

  send(data) { this.sent.push(JSON.parse(data)); }

  close() { this.readyState = 3; }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}

async function connected({ runtime = {} } = {}) {
  const connection = createMcpConnection({
    reconnectDelaysMs: [10],
    handleRpc: async () => ({}),
    logger: {},
    storage: null,
    runtime: { getManifest: () => ({ version: '9.9.9' }), ...runtime },
    WebSocketImpl: FakeSocket,
  });
  await connection.applyConfig({ mcpEnabled: true, mcpToken: 'a'.repeat(32) });
  const socket = sockets.at(-1);
  socket.open();
  socket.receive({ type: 'welcome', vaultEnabled: true });
  return { connection, socket };
}

// Handshake announces this extension's identity.
{
  const { connection, socket } = await connected();
  assert.equal(socket.url, `ws://127.0.0.1:${MCP_IDENTITY.defaultPort}`);
  assert.equal(socket.sent[0].type, 'hello');
  assert.equal(socket.sent[0].extensionVersion, '9.9.9');
  assert.deepEqual(socket.sent[0].capabilities, [...MCP_IDENTITY.capabilities]);
  assert.equal(connection.getStatus().state, 'connected');
  connection.stop();
}

// Firefox 后台页闲置 30 秒会被关掉，WebSocket 收发不算活动，调用扩展 API 才算；断开后不再调用
{
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const getPlatformInfo = mock.fn(async () => ({}));
  const { connection, socket } = await connected({ runtime: { getPlatformInfo } });
  mock.timers.tick(20000);
  socket.receive({ type: 'pong' });
  mock.timers.tick(20000);
  assert.equal(getPlatformInfo.mock.callCount(), 2);
  connection.stop();
  mock.timers.tick(60000);
  assert.equal(getPlatformInfo.mock.callCount(), 2);
  mock.timers.reset();
}

// Single-file vault save forwards images and fills defaults.
{
  const { connection, socket } = await connected();
  const images = [{ filename: 'a.png', base64: 'AAAA' }];
  const pending = connection.saveToVault({ content: '# Hi', images });
  const msg = socket.sent.at(-1);
  assert.equal(msg.type, 'vault_save');
  assert.equal(msg.filename, MCP_IDENTITY.defaultFilename);
  assert.equal(msg.content, '# Hi');
  assert.deepEqual(msg.images, images);
  assert.equal(msg.imageDir, 'images');
  assert.equal(msg.subdir, '');
  assert.equal(msg.overwrite, false);
  socket.receive({ type: 'vault_save_result', id: msg.id, ok: true, result: { markdownPath: '/v/a.md' } });
  assert.deepEqual(await pending, { markdownPath: '/v/a.md' });
  connection.stop();
}

// Split-file vault save carries files only.
{
  const { connection, socket } = await connected();
  const files = [{ filename: '01.md', content: 'a' }];
  connection.saveToVault({ subdir: 'Notes/Series', files }).catch(() => {});
  const msg = socket.sent.at(-1);
  assert.deepEqual(msg.files, files);
  assert.equal(msg.subdir, 'Notes/Series');
  assert.equal(msg.imageDir, 'images');
  assert.equal(msg.overwrite, false);
  assert.equal('filename' in msg, false);
  connection.stop();
}

// Timeout default is 60s; an explicit timeout rejects with the elapsed budget.
{
  assert.equal(VAULT_SAVE_TIMEOUT_MS, 60000);
  const { connection } = await connected();
  await assert.rejects(connection.saveToVault({ content: 'x' }, 20), /Vault save timed out after 20ms/);
  connection.stop();
}

// A rejected token asks to be paired once and then waits for the user; other closes reconnect.
{
  const { connection, socket } = await connected();
  const before = sockets.length;
  socket.onclose({ code: CLOSE_CODE_TOKEN_MISMATCH });
  assert.equal(sockets.length, before + 1);
  const pairSocket = sockets.at(-1);
  pairSocket.open();
  assert.equal(pairSocket.sent[0].type, 'pair_request');
  assert.match(pairSocket.sent[0].code, /^\d{6}$/);
  assert.equal(connection.getStatus().errorCode, 'token_mismatch');
  assert.equal(connection.getStatus().pairing.code, pairSocket.sent[0].code);
  // An older server does not know pair_request and rejects it the same way.
  pairSocket.onclose({ code: CLOSE_CODE_TOKEN_MISMATCH });
  assert.equal(connection.getStatus().pairing, null);
  await sleep(60);
  assert.equal(sockets.length, before + 1);
  connection.stop();
}
{
  const { connection, socket } = await connected();
  const before = sockets.length;
  socket.onclose({ code: 1006 });
  await sleep(60);
  assert.equal(sockets.length, before + 1);
  connection.stop();
}

console.log('mcp connection: ok');
