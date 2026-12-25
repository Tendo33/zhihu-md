/**
 * Local MCP WebSocket connection (extension side), shared by the to-Markdown extensions.
 *
 * Owns the connection lifecycle: pairing handshake, reconnect backoff, heartbeat,
 * request dispatch, and Direct Vault Save round-trips. What a request actually does
 * is supplied by the site's mcp-bridge.js through `handleRpc`.
 *
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared). Site values come from mcp-identity.js.
 * Opt-in only and strictly loopback (ws://127.0.0.1:<port>).
 *
 * Pairing: with no token, or one the server rejects, the extension asks to be paired and shows a
 * 6-digit code. The user approves it from another to-Markdown extension that is already connected,
 * and the server then sends the right token. Servers older than 0.3 just reject the request, which
 * leaves the manual paste path.
 */

import { MCP_IDENTITY } from './mcp-identity.js';
import {
  DEFAULT_MCP_PORT,
  MCP_HEARTBEAT_MS,
  MCP_STORAGE_DEFAULTS,
  buildLoopbackWsUrl,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from './mcp-protocol.js';

export const RECONNECT_DELAYS_MS = Object.freeze([500, 2000, 5000, 10000, 20000]);
export const VAULT_SAVE_TIMEOUT_MS = 60000;
export const CLOSE_CODE_TOKEN_MISMATCH = 4001;
export const CLOSE_CODE_HEARTBEAT_TIMEOUT = 4002;
export const CLOSE_CODE_PAIRING_ENDED = 4003;

const CONFIG_KEYS = Object.keys(MCP_STORAGE_DEFAULTS);

/** 6 random digits the user compares between the two settings pages. */
export function createPairingCode() {
  const [n] = globalThis.crypto.getRandomValues(new Uint32Array(1));
  return String(n % 1000000).padStart(6, '0');
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Create the connection controller.
 * All external APIs are injectable for deterministic unit testing.
 * @param {object} deps
 * @param {(method: string, params: object) => Promise<any>} deps.handleRpc
 * @param {{ info?: Function, warn?: Function }} [deps.logger] site logger; it adds its own prefix
 */
export function createMcpConnection({
  handleRpc,
  logger = console,
  storage = globalThis.chrome?.storage,
  runtime = globalThis.chrome?.runtime,
  WebSocketImpl = globalThis.WebSocket,
  heartbeatMs = MCP_HEARTBEAT_MS,
  reconnectDelaysMs = RECONNECT_DELAYS_MS,
} = {}) {
  let config = { ...MCP_STORAGE_DEFAULTS };
  let ws = null;
  let state = 'disabled'; // 'disabled' | 'connecting' | 'connected' | 'error'
  let lastError = '';
  let errorCode = ''; // '' | 'unreachable' | 'token_missing' | 'token_mismatch' | 'disconnected'
  let pairing = null; // our own request: { code, approvers }
  let peers = []; // other extensions waiting for approval here: [{ id, name, code }]
  let connectedAt = null;
  let vaultEnabled = false;
  let vaultDirName = '';
  let retryAttempt = 0;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let lastPongAt = 0;
  let storageListenerAttached = false;
  let stopped = false;
  let nextClientReqId = 1;
  const pendingClientReqs = new Map();

  function getStatus() {
    return {
      enabled: Boolean(config.mcpEnabled),
      state,
      port: normalizeMcpPort(config.mcpPort).port,
      hasToken: Boolean(config.mcpToken),
      lastError,
      errorCode: state === 'error' ? errorCode : '',
      pairing: state === 'error' ? pairing : null,
      peers: state === 'connected' ? peers : [],
      connectedAt,
      vaultEnabled: state === 'connected' && vaultEnabled,
      vaultDirName: state === 'connected' && vaultEnabled ? vaultDirName : '',
      vaultSubdir: normalizeVaultSubdir(config.mcpVaultSubdir).subdir,
    };
  }

  function rejectPendingClientReqs(reason) {
    for (const [id, entry] of pendingClientReqs) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      pendingClientReqs.delete(id);
    }
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
  }

  function sendJson(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  function resetSession() {
    connectedAt = null;
    vaultEnabled = false;
    vaultDirName = '';
    pairing = null;
    peers = [];
    rejectPendingClientReqs('Disconnected from local MCP server');
  }

  function disconnect(nextState = 'disabled', errorMsg = '', code = '') {
    clearTimers();
    if (ws) {
      const prev = ws;
      ws = null;
      try { prev.onopen = prev.onmessage = prev.onclose = prev.onerror = null; } catch { /* ignore */ }
      try { prev.close(1000, 'disabled'); } catch { /* ignore */ }
    }
    state = nextState;
    lastError = errorMsg;
    errorCode = code;
    if (nextState !== 'connected') resetSession();
  }

  function scheduleReconnect() {
    if (stopped || !config.mcpEnabled) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    const delay = reconnectDelaysMs[Math.min(retryAttempt, reconnectDelaysMs.length - 1)];
    retryAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function extensionVersion() {
    try { return runtime?.getManifest?.().version || '0.0.0'; } catch { return '0.0.0'; }
  }

  /** Firefox closes an idle background page after 30 s; WebSocket traffic does not count as activity there, an extension API call does. */
  function keepBackgroundAlive() {
    try { runtime?.getPlatformInfo?.()?.catch?.(() => {}); } catch { /* extension reloaded */ }
  }

  function startHeartbeat() {
    lastPongAt = Date.now();
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      if (lastPongAt && Date.now() - lastPongAt > heartbeatMs * 2.5) {
        logger.warn?.('MCP Bridge heartbeat timeout; reconnecting...');
        try { ws?.close(CLOSE_CODE_HEARTBEAT_TIMEOUT, 'Heartbeat timeout'); } catch { /* ignore */ }
        return;
      }
      sendJson({ type: 'ping', ts: Date.now() });
      keepBackgroundAlive();
    }, heartbeatMs);
  }

  function onWelcome(msg, wsUrl) {
    state = 'connected';
    lastError = '';
    errorCode = '';
    pairing = null;
    connectedAt = Date.now();
    vaultEnabled = Boolean(msg.vaultEnabled);
    vaultDirName = typeof msg.vaultDirName === 'string' ? msg.vaultDirName : '';
    retryAttempt = 0;
    logger.info?.('MCP Bridge connected:', wsUrl);
    startHeartbeat();
  }

  async function onGrant(token) {
    if (typeof token !== 'string' || !token) return;
    config = { ...config, mcpToken: token };
    try { await storage?.local?.set?.({ mcpToken: token }); } catch { /* still usable until restart */ }
    retryAttempt = 0;
    connect();
  }

  function onRequest(msg, socket) {
    Promise.resolve()
      .then(() => handleRpc(msg.method, msg.params || {}))
      .then((result) => {
        if (ws !== socket) return;
        sendJson({ type: 'response', id: msg.id, ok: true, result });
      })
      .catch((error) => {
        if (ws !== socket) return;
        sendJson({
          type: 'response',
          id: msg.id,
          ok: false,
          error: error?.message || 'Bridge RPC failed',
          reason: error?.reason || 'unknown',
        });
      });
  }

  function connect() {
    if (stopped || !config.mcpEnabled) {
      disconnect('disabled', '');
      return;
    }
    openSocket(!config.mcpToken);
  }

  /** @param {boolean} asPairRequest ask to be paired instead of presenting a token */
  function openSocket(asPairRequest) {
    if (typeof WebSocketImpl !== 'function') {
      disconnect('error', 'WebSocket unavailable');
      return;
    }

    const tokenProblem = config.mcpToken ? 'token_mismatch' : 'token_missing';
    let opened = false;
    disconnect('connecting', '');
    const wsUrl = buildLoopbackWsUrl(config.mcpPort || DEFAULT_MCP_PORT);
    let socket;
    try {
      socket = new WebSocketImpl(wsUrl);
    } catch (err) {
      state = 'error';
      lastError = err?.message || 'Failed to open WebSocket';
      errorCode = 'unreachable';
      scheduleReconnect();
      return;
    }
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      opened = true;
      if (asPairRequest) {
        const code = createPairingCode();
        state = 'error';
        errorCode = tokenProblem;
        lastError = 'Waiting for pairing approval';
        pairing = { code, approvers: null };
        sendJson({ type: 'pair_request', code, extensionVersion: extensionVersion() });
        startHeartbeat();
        return;
      }
      sendJson({
        type: 'hello',
        token: config.mcpToken,
        extensionVersion: extensionVersion(),
        capabilities: [...MCP_IDENTITY.capabilities],
      });
    };

    socket.onmessage = (event) => {
      if (ws !== socket) return;
      let msg;
      try {
        msg = JSON.parse(String(event.data || ''));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'welcome') {
        onWelcome(msg, wsUrl);
        return;
      }

      if (msg.type === 'pair_pending' && pairing) {
        pairing = { ...pairing, approvers: Array.isArray(msg.approvers) ? msg.approvers.map(String) : [] };
        return;
      }

      if (msg.type === 'pair_grant' && pairing) {
        onGrant(msg.token);
        return;
      }

      if (msg.type === 'pair_requests' && state === 'connected') {
        peers = Array.isArray(msg.items) ? msg.items.map(({ id, name, code }) => ({ id, name: String(name), code: String(code) })) : [];
        return;
      }

      if (msg.type === 'vault_save_result' && msg.id != null) {
        const entry = pendingClientReqs.get(msg.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pendingClientReqs.delete(msg.id);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || 'Failed to save to vault'));
        return;
      }

      if (msg.type === 'ping') {
        sendJson({ type: 'pong', ts: msg.ts || Date.now() });
        return;
      }

      if (msg.type === 'pong') {
        lastPongAt = Date.now();
        return;
      }

      if (msg.type === 'request' && msg.id != null) {
        onRequest(msg, socket);
      }
    };

    socket.onclose = (ev) => {
      if (ws !== socket) return;
      clearTimers();
      ws = null;
      resetSession();
      if (!config.mcpEnabled || stopped) {
        state = 'disabled';
        return;
      }
      if (ev?.code === CLOSE_CODE_TOKEN_MISMATCH && !asPairRequest) {
        openSocket(true);
        return;
      }
      state = 'error';
      if (ev?.code === CLOSE_CODE_TOKEN_MISMATCH || ev?.code === CLOSE_CODE_PAIRING_ENDED) {
        // Old server, declined or expired: stop here; the user fixes the token or clicks reconnect.
        errorCode = tokenProblem;
        lastError = 'Token mismatch';
        return;
      }
      errorCode = opened ? 'disconnected' : 'unreachable';
      lastError = opened ? 'Disconnected from local MCP server' : 'Local MCP server not reachable';
      scheduleReconnect();
    };
  }

  async function applyConfig(next) {
    config = {
      ...MCP_STORAGE_DEFAULTS,
      ...config,
      ...next,
    };
    retryAttempt = 0;
    if (config.mcpEnabled) {
      connect();
    } else {
      disconnect('disabled', '');
    }
    return getStatus();
  }

  function onStorageChanged(changes, area) {
    if (area !== 'local') return;
    const patch = {};
    let touched = false;
    let reconnectNeeded = false;
    for (const key of CONFIG_KEYS) {
      if (changes[key] && changes[key].newValue !== config[key]) {
        patch[key] = changes[key].newValue;
        touched = true;
        if (key !== 'mcpVaultSubdir') reconnectNeeded = true;
      }
    }
    if (!touched) return;
    if (reconnectNeeded) applyConfig(patch);
    else config = { ...config, ...patch };
  }

  async function start() {
    stopped = false;
    if (!storage?.local?.get) return getStatus();
    try {
      const stored = await storage.local.get({ ...MCP_STORAGE_DEFAULTS });
      await applyConfig(stored || {});
    } catch { /* ignore in mock envs */ }
    if (!storageListenerAttached && storage?.onChanged?.addListener) {
      storageListenerAttached = true;
      storage.onChanged.addListener(onStorageChanged);
    }
    return getStatus();
  }

  function stop() {
    stopped = true;
    disconnect('disabled', '');
  }

  function buildVaultSaveMessage(id, payload) {
    const message = {
      type: 'vault_save',
      id,
      subdir: payload.subdir !== undefined
        ? payload.subdir
        : normalizeVaultSubdir(config.mcpVaultSubdir).subdir,
      imageDir: payload.imageDir || 'images',
      overwrite: Boolean(payload.overwrite),
    };
    if (Array.isArray(payload.files) && payload.files.length > 0) {
      message.files = payload.files;
      return message;
    }
    message.filename = payload.filename || MCP_IDENTITY.defaultFilename;
    message.content = payload.content || '';
    message.images = Array.isArray(payload.images) ? payload.images : [];
    return message;
  }

  /**
   * Ask the local MCP server to write Markdown (and optional images or split files) into the Vault.
   * @param {{ filename?: string, content?: string, images?: Array, imageDir?: string,
   *   files?: Array, subdir?: string, overwrite?: boolean }} payload
   * @param {number} [timeoutMs]
   */
  function saveToVault(payload = {}, timeoutMs = VAULT_SAVE_TIMEOUT_MS) {
    if (state !== 'connected' || !ws || ws.readyState !== 1) {
      return Promise.reject(new Error('Local MCP server is not connected'));
    }
    if (!vaultEnabled) {
      return Promise.reject(new Error('Direct Vault Save is not enabled on the local MCP server'));
    }
    const id = nextClientReqId;
    nextClientReqId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingClientReqs.delete(id);
        reject(new Error(`Vault save timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      pendingClientReqs.set(id, { resolve, reject, timer });
      if (!sendJson(buildVaultSaveMessage(id, payload))) {
        clearTimeout(timer);
        pendingClientReqs.delete(id);
        reject(new Error('Failed to send vault save request'));
      }
    });
  }

  /** Answer extensions waiting for approval. Ignored by the server unless we are authenticated. */
  function decidePairing(ids, approve) {
    if (state !== 'connected') return false;
    return sendJson({ type: 'pair_decision', ids, approve: approve === true });
  }

  return {
    start,
    stop,
    connect,
    disconnect,
    applyConfig,
    getStatus,
    decidePairing,
    saveToVault,
  };
}
