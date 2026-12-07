/**
 * Loopback-only WebSocket Bridge Server (MCP Server Side)
 *
 * Listens strictly on 127.0.0.1:<port>, authenticates the Zhihu-MD Chrome/Firefox
 * extension using a shared pairing token, and dispatches RPC requests.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import { DEFAULT_MCP_PORT, MCP_PROTOCOL_VERSION } from '../lib/mcp-protocol.js';
import { FrameParser, OPCODE, computeAcceptKey, encodeCloseFrame, encodeServerFrame } from './ws-frame.js';

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser clients / local test harnesses
  return /^(chrome-extension|moz-extension|extension):\/\//i.test(origin);
}

/**
 * Create a local WebSocket server that bridges MCP tools to the browser extension.
 */
export function createWsBridgeServer({
  port = DEFAULT_MCP_PORT,
  token = '',
  host = '127.0.0.1',
  requestTimeoutMs = 90000,
  logger = { info() {}, warn() {}, error() {} },
} = {}) {
  let server = null;
  let activeSocket = null;
  let extensionInfo = null;
  let nextReqId = 1;
  const pending = new Map();

  function sendJson(socket, obj) {
    if (!socket || socket.destroyed) return false;
    try {
      socket.write(encodeServerFrame(OPCODE.TEXT, JSON.stringify(obj)));
      return true;
    } catch {
      return false;
    }
  }

  function closeActive(code = 1000, reason = 'closing') {
    const sock = activeSocket;
    activeSocket = null;
    extensionInfo = null;
    if (sock && !sock.destroyed) {
      try { sock.write(encodeCloseFrame(code, reason)); } catch { /* ignore */ }
      try { sock.end(); } catch { /* ignore */ }
    }
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Browser extension disconnected before completing request'));
      pending.delete(id);
    }
  }

  function handleUpgrade(req, socket) {
    const origin = req.headers.origin || '';
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();

    if (upgrade !== 'websocket' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!isAllowedOrigin(origin)) {
      logger.warn('Rejected non-extension WebSocket origin:', origin);
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = computeAcceptKey(key);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const parser = new FrameParser();
    let authed = false;

    // Require hello handshake within 5 seconds
    const authTimer = setTimeout(() => {
      if (!authed && !socket.destroyed) {
        try { socket.write(encodeCloseFrame(4001, 'Auth timeout')); } catch { /* ignore */ }
        socket.destroy();
      }
    }, 5000);

    socket.on('data', (chunk) => {
      let frames;
      try {
        frames = parser.push(chunk);
      } catch (err) {
        logger.warn('WebSocket frame parse error:', err.message);
        try { socket.write(encodeCloseFrame(1009, err.message)); } catch { /* ignore */ }
        socket.destroy();
        return;
      }

      for (const frame of frames) {
        if (frame.opcode === OPCODE.CLOSE) {
          if (activeSocket === socket) closeActive(1000, 'client closed');
          else socket.destroy();
          return;
        }
        if (frame.opcode === OPCODE.PING) {
          if (!socket.destroyed) socket.write(encodeServerFrame(OPCODE.PONG, frame.payload));
          continue;
        }
        if (frame.opcode === OPCODE.PONG) continue;
        if (frame.opcode !== OPCODE.TEXT) continue;

        let msg;
        try {
          msg = JSON.parse(frame.payload.toString('utf8'));
        } catch {
          continue;
        }
        if (!msg || typeof msg !== 'object') continue;

        if (!authed) {
          if (msg.type === 'hello' && (!token || timingSafeEquals(msg.token, token))) {
            authed = true;
            clearTimeout(authTimer);
            if (activeSocket && activeSocket !== socket) {
              closeActive(1000, 'replaced by new connection');
            }
            activeSocket = socket;
            extensionInfo = {
              extensionVersion: msg.extensionVersion || 'unknown',
              capabilities: Array.isArray(msg.capabilities) ? msg.capabilities : [],
              connectedAt: Date.now(),
            };
            sendJson(socket, { type: 'welcome', serverVersion: MCP_PROTOCOL_VERSION });
            logger.info('Zhihu-MD extension connected, v' + extensionInfo.extensionVersion);
          } else {
            clearTimeout(authTimer);
            logger.warn('Extension authentication failed (token mismatch)');
            try { socket.write(encodeCloseFrame(4001, 'Invalid pairing token')); } catch { /* ignore */ }
            socket.destroy();
            return;
          }
          continue;
        }

        if (msg.type === 'ping') {
          sendJson(socket, { type: 'pong', ts: msg.ts || Date.now() });
          continue;
        }
        if (msg.type === 'pong') continue;

        if (msg.type === 'response' && msg.id != null) {
          const entry = pending.get(msg.id);
          if (!entry) continue;
          clearTimeout(entry.timer);
          pending.delete(msg.id);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            const err = new Error(msg.error || 'Extension RPC failed');
            err.reason = msg.reason || 'unknown';
            entry.reject(err);
          }
        }
      }
    });

    const cleanup = () => {
      clearTimeout(authTimer);
      if (activeSocket === socket) {
        closeActive(1001, 'socket closed');
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  async function start() {
    if (server) return getAddress();
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        service: 'zhihu-md-mcp-bridge',
        connected: Boolean(activeSocket),
        extension: extensionInfo,
      }));
    });
    server.on('upgrade', handleUpgrade);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    return getAddress();
  }

  async function stop() {
    closeActive(1001, 'server shutting down');
    if (!server) return;
    const s = server;
    server = null;
    await new Promise((resolve) => s.close(() => resolve()));
  }

  function getAddress() {
    if (!server) return null;
    const addr = server.address();
    return addr && typeof addr === 'object' ? { host: addr.address, port: addr.port } : null;
  }

  function isConnected() {
    return Boolean(activeSocket && !activeSocket.destroyed);
  }

  function getExtensionInfo() {
    return extensionInfo;
  }

  function call(method, params = {}, timeoutMs = requestTimeoutMs) {
    if (!activeSocket || activeSocket.destroyed) {
      return Promise.reject(new Error(
        'Zhihu-MD browser extension is not connected. Open Chrome/Firefox, enable "Agent / MCP Bridge" in Zhihu to Markdown Settings, and verify the port & pairing token match.'
      ));
    }
    const id = nextReqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Extension request "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      const sent = sendJson(activeSocket, { type: 'request', id, method, params });
      if (!sent) {
        clearTimeout(timer);
        pending.delete(id);
        reject(new Error('Failed to write request to browser extension socket'));
      }
    });
  }

  return {
    start,
    stop,
    call,
    isConnected,
    getAddress,
    getExtensionInfo,
  };
}
