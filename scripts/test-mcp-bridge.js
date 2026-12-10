import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_MCP_PORT,
  buildLoopbackWsUrl,
  buildMcpClientConfig,
  generateMcpToken,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from '../lib/mcp-protocol.js';
import { FrameParser, OPCODE, encodeClientFrame, encodeServerFrame } from '../mcp/ws-frame.js';
import { createWsBridgeServer } from '../mcp/ws-bridge.js';
import { createMcpServer } from '../mcp/server.js';
import { saveMarkdownToDisk } from '../mcp/file-writer.js';
import { convertZhihuHtml } from '../mcp/html-converter.js';
import { createMcpBridge } from '../background/mcp-bridge.js';

// 1. Protocol & loopback safety tests
assert.equal(normalizeMcpPort('').port, DEFAULT_MCP_PORT);
assert.equal(normalizeMcpPort('18000').port, 18000);
assert.equal(normalizeMcpPort('80').error, 'range');
assert.equal(normalizeMcpPort('abc').error, 'invalid');
assert.equal(buildLoopbackWsUrl(18000), 'ws://127.0.0.1:18000');
const token = generateMcpToken();
assert.match(token, /^[0-9a-f]{32}$/);
const cfgJson = JSON.parse(buildMcpClientConfig({ port: 18000, token }));
assert.equal(cfgJson.mcpServers['zhihu-md'].env.ZHIHU_MD_TOKEN, token);

// 2. WebSocket framing tests (small, medium >125B, large >65535B, masked)
{
  const parser = new FrameParser();
  const small = 'hello world';
  const med = 'x'.repeat(500);
  const large = 'L'.repeat(70000);
  const combined = Buffer.concat([
    encodeClientFrame(OPCODE.TEXT, small),
    encodeClientFrame(OPCODE.TEXT, med),
    encodeClientFrame(OPCODE.TEXT, large),
    encodeServerFrame(OPCODE.PING, 'hb'),
  ]);
  const frames = parser.push(combined);
  assert.equal(frames.length, 4);
  assert.equal(frames[0].payload.toString('utf8'), small);
  assert.equal(frames[1].payload.toString('utf8'), med);
  assert.equal(frames[2].payload.toString('utf8'), large);
  assert.equal(frames[3].opcode, OPCODE.PING);
}

// 3. Offline HTML converter test
{
  const converted = convertZhihuHtml({
    html: `
      <html><head><meta property="og:title" content="离线转换文章"></head>
      <body>
        <h1 class="Post-Title">离线转换文章</h1>
        <div class="AuthorInfo"><a href="https://www.zhihu.com/people/tester"><span class="AuthorInfo-name">测试者</span></a></div>
        <div class="Post-RichText">
          <p>公式 <span class="ztext-math" data-tex="E=mc^2">E=mc^2</span> 与代码块：</p>
          <pre><code class="language-js">console.log(1);</code></pre>
        </div>
      </body></html>
    `,
    url: 'https://zhuanlan.zhihu.com/p/999',
    frontMatterStyle: 'obsidian',
    customTags: 'mcp-test',
  });
  assert.equal(converted.title, '离线转换文章');
  assert.equal(converted.author, '测试者');
  assert.equal(converted.filename, '离线转换文章.md');
  assert.match(converted.content, /\$E=mc\^2\$/);
  assert.match(converted.content, /```js\nconsole\.log\(1\);\n```/);
  assert.match(converted.content, /source: "zhihu"/);
  assert.match(converted.content, /"mcp-test"/);
}

// 4. Safe file writer test (including uncompressed images & overwrite=false)
const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zhihu-md-mcp-test-'));
try {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const saved1 = await saveMarkdownToDisk({
    outputDir: tmpDir,
    filename: '../../escape_attempt.md',
    content: '# Hello\n\n![img](assets/pic1.png)\n',
    images: [{ filename: '../pic1.png', base64: pngBytes.toString('base64') }],
    imageDir: 'assets',
    overwrite: true,
  });
  assert.equal(path.dirname(saved1.markdownPath), tmpDir);
  assert.equal(path.basename(saved1.markdownPath), 'escape_attempt.md');
  assert.equal(saved1.savedImages.length, 1);
  assert.equal(path.dirname(saved1.savedImages[0]), path.join(tmpDir, 'assets'));
  assert.deepEqual(await fs.readFile(saved1.savedImages[0]), pngBytes);

  const saved2 = await saveMarkdownToDisk({
    outputDir: tmpDir,
    filename: 'escape_attempt.md',
    content: '# Second\n',
    overwrite: false,
  });
  assert.equal(path.basename(saved2.markdownPath), 'escape_attempt_1.md');

  // 5. Full End-to-End Integration: Node MCP Server <-> Real Loopback WS Bridge <-> Extension Bridge
  const vaultRoot = path.join(tmpDir, 'obsidian-vault');
  const wsServer = createWsBridgeServer({ port: 0, token, vaultDir: vaultRoot, requestTimeoutMs: 5000 });
  const addr = await wsServer.start();
  assert.equal(addr.host, '127.0.0.1');

  const openedTabs = [];
  const closedTabs = [];
  const fakeTabs = {
    query: async (q) => {
      if (q.active) return [{ id: 101, url: 'https://zhuanlan.zhihu.com/p/777', title: '当前标签页文章' }];
      return [];
    },
    sendMessage: async (tabId, msg) => {
      if (msg.action === 'exportMarkdown') {
        return {
          success: true,
          data: {
            filename: 'MCP_测试文章.md',
            title: 'MCP 测试文章',
            author: 'Agent 作者',
            type: 'column',
            content: '---\ntitle: "MCP 测试文章"\n---\n\n![图](images/img_001.jpg)\n',
            images: msg.downloadImages ? [{ url: 'https://pic1.zhimg.com/v2-a.jpg', filename: 'img_001.jpg' }] : [],
            imageDir: 'images',
          },
        };
      }
      return { success: false };
    },
    remove: async (id) => { closedTabs.push(id); },
  };

  const extBridge = createMcpBridge({
    tabs: fakeTabs,
    storage: { local: { get: async () => ({ mcpEnabled: true, mcpPort: addr.port, mcpToken: token }) } },
    runtime: { getManifest: () => ({ version: '1.4.1' }) },
    openAndWaitFn: async (props) => { openedTabs.push(props); return { id: 202 }; },
    downloadImagesFn: async () => [{ ok: true, data: new Uint8Array([0xff, 0xd8, 0xff]), contentType: 'image/jpeg' }],
    WebSocketImpl: globalThis.WebSocket,
    heartbeatMs: 60000,
  });

  await extBridge.start();

  // Wait until both server and extension bridge complete the auth handshake
  const deadline = Date.now() + 3000;
  while ((!wsServer.isConnected() || extBridge.getStatus().state !== 'connected') && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(wsServer.isConnected(), true, 'Extension bridge should authenticate and connect');
  assert.equal(extBridge.getStatus().state, 'connected');

  const mcp = createMcpServer({ bridge: wsServer });

  // MCP initialize & tools/list
  const initRes = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(initRes.result.serverInfo.name, 'zhihu-md-mcp');

  const listRes = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(
    listRes.result.tools.map((t) => t.name),
    ['zhihu_save_url', 'zhihu_read_url', 'zhihu_save_active_tab', 'zhihu_convert_html', 'zhihu_batch_save', 'zhihu_bridge_status']
  );

  // MCP tool: zhihu_save_url (with image download + tab auto-close)
  const saveRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'zhihu_save_url',
      arguments: {
        url: 'https://zhuanlan.zhihu.com/p/888',
        output_dir: path.join(tmpDir, 'notes'),
        download_images: true,
      },
    },
  });
  assert.equal(saveRes.result.isError, undefined);
  const saveSummary = JSON.parse(saveRes.result.content[0].text);
  assert.equal(saveSummary.saved, true);
  assert.equal(saveSummary.saved_images, 1);
  assert.equal(openedTabs.length, 1);
  assert.deepEqual(closedTabs, [202]);
  const writtenMd = await fs.readFile(saveSummary.markdown_path, 'utf8');
  assert.match(writtenMd, /MCP 测试文章/);

  // MCP tool: zhihu_save_active_tab (read-only mode without output_dir)
  const activeRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'zhihu_save_active_tab', arguments: {} },
  });
  assert.equal(activeRes.result.isError, undefined);
  assert.match(activeRes.result.content[0].text, /MCP 测试文章/);

  // MCP tool: zhihu_convert_html (offline)
  const htmlRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'zhihu_convert_html',
      arguments: {
        html: '<h1 class="Post-Title">直接转</h1><div class="Post-RichText"><p>正文内容</p></div>',
        url: 'https://zhuanlan.zhihu.com/p/12',
      },
    },
  });
  assert.match(htmlRes.result.content[0].text, /正文内容/);

  // MCP tool: zhihu_bridge_status & zhihu_batch_save (with per-item isolation)
  const statusRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 51,
    method: 'tools/call',
    params: { name: 'zhihu_bridge_status', arguments: {} },
  });
  const stJson = JSON.parse(statusRes.result.content[0].text);
  assert.equal(stJson.connected, true);
  assert.equal(stJson.vaultEnabled, true);

  const batchRes = await mcp.handleJsonRpc({
    jsonrpc: '2.0',
    id: 52,
    method: 'tools/call',
    params: {
      name: 'zhihu_batch_save',
      arguments: {
        urls: ['https://zhuanlan.zhihu.com/p/888', 'https://example.com/not-zhihu'],
        output_dir: path.join(tmpDir, 'batch'),
      },
    },
  });
  const batchSummary = JSON.parse(batchRes.result.content[0].text);
  assert.equal(batchSummary.total, 2);
  assert.equal(batchSummary.succeeded, 1);
  assert.equal(batchSummary.failed, 1);
  assert.ok(batchSummary.total_estimated_tokens > 0);

  // 6. Direct Vault Save (Extension -> Server) with uncompressed images & split subfolder + traversal protection
  const bridgeStatus = extBridge.getStatus();
  assert.equal(bridgeStatus.vaultEnabled, true);
  assert.equal(bridgeStatus.vaultDirName, 'obsidian-vault');

  const vaultSingle = await extBridge.saveToVault({
    filename: 'Vault_直存测试.md',
    content: '# Vault 直存\n\n![img](images/pic1.png)\n',
    images: [{ filename: 'pic1.png', base64: pngBytes.toString('base64') }],
    imageDir: 'images',
    subdir: '../../Inbox/Zhihu',
    overwrite: true,
  });
  assert.equal(vaultSingle.savedFiles, 1);
  assert.equal(vaultSingle.savedImages, 1);
  assert.ok(vaultSingle.markdownPath.startsWith(vaultRoot + path.sep), 'must remain inside allowlisted vaultDir');
  assert.match(await fs.readFile(vaultSingle.markdownPath, 'utf8'), /Vault 直存/);

  const vaultSplit = await extBridge.saveExportToVault({
    folderName: '我的收藏夹',
    splitFiles: [
      { filename: 'INDEX.md', content: '# 我的收藏夹\n' },
      { filename: '01-第一篇.md', content: '# 第一篇\n' },
    ],
  });
  assert.equal(vaultSplit.savedFiles, 2);
  assert.equal(await fs.readFile(path.join(vaultRoot, '我的收藏夹', '01-第一篇.md'), 'utf8'), '# 第一篇\n');

  // Vault subdir validation & duplicate storage.onChanged listener guard
  assert.deepEqual(normalizeVaultSubdir('Inbox/Zhihu'), { subdir: 'Inbox/Zhihu', error: '' });
  assert.equal(normalizeVaultSubdir('../escape').error, 'traversal');
  assert.equal(normalizeVaultSubdir('/etc/passwd').error, 'absolute');
  let listenerCount = 0;
  const dedupBridge = createMcpBridge({
    storage: {
      local: { get: async () => ({ mcpEnabled: false }) },
      onChanged: { addListener: () => { listenerCount += 1; } },
    },
  });
  await dedupBridge.start();
  await dedupBridge.start();
  assert.equal(listenerCount, 1);
  dedupBridge.stop();

  // Cleanup
  extBridge.stop();
  await wsServer.stop();
} finally {
  await fs.rm(tmpDir, { recursive: true, force: true });
}

console.log('MCP bridge & server end-to-end tests passed');
