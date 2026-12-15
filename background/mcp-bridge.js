/**
 * Local MCP WebSocket Bridge (Extension Side)
 *
 * Opt-in only (disabled by default). Connects strictly to ws://127.0.0.1:<port>
 * with a user-controlled pairing token so local AI agents (via to-md-mcp or mcp/bin.js) can
 * ask the authenticated browser extension to read or export Zhihu pages.
 * Requires zero additional browser permissions.
 */

import { checkUrlType } from '../lib/page-detector.js';
import { applyImageResults, DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import {
  DEFAULT_MCP_PORT,
  MCP_HEARTBEAT_MS,
  MCP_STORAGE_DEFAULTS,
  buildLoopbackWsUrl,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from '../lib/mcp-protocol.js';

const RECONNECT_DELAYS_MS = [500, 2000, 5000, 10000, 20000];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Create the extension-side MCP bridge controller.
 * All external APIs are injectable for deterministic Node unit testing.
 */
export function createMcpBridge({
  logger = console,
  tabs = globalThis.chrome?.tabs,
  storage = globalThis.chrome?.storage,
  runtime = globalThis.chrome?.runtime,
  openAndWaitFn,
  downloadImagesFn,
  WebSocketImpl = globalThis.WebSocket,
  heartbeatMs = MCP_HEARTBEAT_MS,
} = {}) {
  let config = { ...MCP_STORAGE_DEFAULTS };
  let ws = null;
  let state = 'disabled'; // 'disabled' | 'connecting' | 'connected' | 'error'
  let lastError = '';
  let connectedAt = null;
  let vaultEnabled = false;
  let vaultDirName = '';
  let nextClientReqId = 1;
  const pendingVaultSaves = new Map();
  let retryAttempt = 0;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let lastPongAt = 0;
  let storageListenerAttached = false;
  let stopped = false;

  function getStatus() {
    return {
      enabled: Boolean(config.mcpEnabled),
      state,
      port: normalizeMcpPort(config.mcpPort).port,
      hasToken: Boolean(config.mcpToken),
      lastError,
      connectedAt,
      vaultEnabled: state === 'connected' && vaultEnabled,
      vaultDirName: state === 'connected' && vaultEnabled ? vaultDirName : '',
      vaultSubdir: normalizeVaultSubdir(config.mcpVaultSubdir).subdir,
    };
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

  function disconnect(nextState = 'disabled', errorMsg = '') {
    clearTimers();
    if (ws) {
      const prev = ws;
      ws = null;
      try { prev.onopen = prev.onmessage = prev.onclose = prev.onerror = null; } catch { /* ignore */ }
      try { prev.close(1000, 'disabled'); } catch { /* ignore */ }
    }
    state = nextState;
    lastError = errorMsg;
    if (nextState !== 'connected') {
      connectedAt = null;
      vaultEnabled = false;
      vaultDirName = '';
      for (const [id, entry] of pendingVaultSaves) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Disconnected from local MCP server'));
        pendingVaultSaves.delete(id);
      }
    }
  }

  function scheduleReconnect() {
    if (stopped || !config.mcpEnabled || !config.mcpToken) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    const delay = RECONNECT_DELAYS_MS[Math.min(retryAttempt, RECONNECT_DELAYS_MS.length - 1)];
    retryAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  async function sendToTabWithRetry(tabId, message, attempts = 8, delayMs = 450) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await tabs.sendMessage(tabId, message);
        if (res && res.success) return res;
        // Wait for SPA hydration if page is still loading
        if (res && res.reason === 'not_loaded' && i < attempts - 1) {
          await sleep(delayMs);
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) await sleep(delayMs);
      }
    }
    throw lastErr || new Error('Could not reach content script');
  }

  async function packExportForMcp(exportData, wantImages) {
    const dir = normalizeImageDir(exportData.imageDir || DEFAULT_IMAGE_DIR).dir;
    const splitExtra = Array.isArray(exportData.splitFiles) && exportData.splitFiles.length > 0
      ? { splitFiles: exportData.splitFiles, folderName: exportData.folderName || '' }
      : {};
    if (!wantImages || !Array.isArray(exportData.images) || exportData.images.length === 0 || !downloadImagesFn) {
      return {
        filename: exportData.filename,
        title: exportData.title || '',
        author: exportData.author || '',
        type: exportData.type || '',
        content: exportData.content,
        imageDir: dir,
        images: [],
        failedImages: 0,
        keptImages: 0,
        truncated: exportData.truncated || null,
        partial: exportData.partial || null,
        ...splitExtra,
      };
    }

    const fetched = await downloadImagesFn(exportData.images);
    const packed = applyImageResults(exportData.content, exportData.images, fetched, dir);
    return {
      filename: exportData.filename,
      title: exportData.title || '',
      author: exportData.author || '',
      type: exportData.type || '',
      content: packed.content,
      imageDir: dir,
      images: packed.files.map((f) => ({
        filename: f.filename,
        base64: bytesToBase64(f.data),
      })),
      failedImages: packed.failed,
      keptImages: packed.kept,
      truncated: exportData.truncated || null,
      partial: exportData.partial || null,
      ...splitExtra,
    };
  }

  async function handleRpc(method, params = {}) {
    if (method === 'get_active_tab_info') {
      const [tab] = await tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || !tab.url) return { supported: false, url: '', title: '' };
      const flags = checkUrlType(tab.url);
      if (!flags.isZhihu || !flags.pageType) {
        return { supported: false, url: tab.url, title: tab.title || '', pageType: null };
      }
      let info = null;
      try {
        const res = await sendToTabWithRetry(tab.id, { action: 'getArticleInfo' }, 3, 250);
        if (res?.success) info = res.data;
      } catch { /* fallback to tab title */ }
      return {
        supported: true,
        url: tab.url,
        pageType: flags.pageType,
        title: info?.title || tab.title || '',
        author: info?.author || '',
      };
    }

    if (method === 'export_active_tab') {
      const [tab] = await tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || !tab.id || !tab.url) {
        const err = new Error('No active browser tab found');
        err.reason = 'no_tab';
        throw err;
      }
      const flags = checkUrlType(tab.url);
      if (!flags.isZhihu || !flags.pageType) {
        const err = new Error(`Active tab is not a supported Zhihu page: ${tab.url}`);
        err.reason = 'unsupported';
        throw err;
      }
      const wantImages = Boolean(params.downloadImages);
      const res = await sendToTabWithRetry(tab.id, {
        action: 'exportMarkdown',
        downloadImages: wantImages,
        options: params.options || {},
      });
      if (!res || !res.success) {
        const err = new Error(res?.error || 'Export failed');
        err.reason = res?.reason || 'export_failed';
        throw err;
      }
      const result = await packExportForMcp(res.data, wantImages);
      return { ...result, url: tab.url };
    }

    if (method === 'export_url') {
      const url = String(params.url || '').trim();
      const flags = checkUrlType(url);
      if (!flags.isZhihu || !flags.pageType) {
        const err = new Error(`Unsupported Zhihu URL: ${url}`);
        err.reason = 'unsupported';
        throw err;
      }
      if (!openAndWaitFn) {
        throw new Error('openAndWaitFn is not configured');
      }

      // Reuse already-open tab with the same URL if available, otherwise open a background tab and close it after export
      let createdTabId = null;
      let targetTabId;
      try {
        const matchUrl = url.split('#')[0];
        let existingTabs = [];
        if (typeof tabs.query === 'function' && matchUrl && !matchUrl.includes('*')) {
          try {
            existingTabs = await tabs.query({ url: matchUrl }) || [];
          } catch {
            existingTabs = [];
          }
        }
        if (existingTabs && existingTabs.length > 0 && existingTabs[0].id != null) {
          targetTabId = existingTabs[0].id;
        } else {
          const opened = await openAndWaitFn({ url, active: false });
          if (opened?.timedOut) {
            if (opened.id != null && typeof tabs.remove === 'function') {
              tabs.remove(opened.id).catch?.(() => {});
            }
            const err = new Error('Timed out loading Zhihu page');
            err.reason = 'timeout';
            throw err;
          }
          createdTabId = opened.id;
          targetTabId = opened.id;
          // Give Zhihu React hydration a brief moment after document complete
          await sleep(600);
        }

        const wantImages = Boolean(params.downloadImages);
        const res = await sendToTabWithRetry(targetTabId, {
          action: 'exportMarkdown',
          downloadImages: wantImages,
          options: params.options || {},
        });
        if (!res || !res.success) {
          const err = new Error(res?.error || 'Export failed');
          err.reason = res?.reason || 'export_failed';
          throw err;
        }
        const result = await packExportForMcp(res.data, wantImages);
        return { ...result, url };
      } finally {
        if (createdTabId != null && typeof tabs.remove === 'function') {
          try { await tabs.remove(createdTabId); } catch { /* tab may already be closed */ }
        }
      }
    }

    const err = new Error(`Unknown bridge method: ${method}`);
    err.reason = 'unknown_method';
    throw err;
  }

  function connect() {
    if (stopped || !config.mcpEnabled) {
      disconnect('disabled', '');
      return;
    }
    if (!config.mcpToken) {
      disconnect('error', 'Missing pairing token');
      return;
    }
    if (typeof WebSocketImpl !== 'function') {
      disconnect('error', 'WebSocket unavailable');
      return;
    }

    disconnect('connecting', '');
    const wsUrl = buildLoopbackWsUrl(config.mcpPort || DEFAULT_MCP_PORT);
    let socket;
    try {
      socket = new WebSocketImpl(wsUrl);
    } catch (err) {
      state = 'error';
      lastError = err?.message || 'Failed to open WebSocket';
      scheduleReconnect();
      return;
    }
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      const version = (() => {
        try { return runtime?.getManifest?.().version || '0.0.0'; } catch { return '0.0.0'; }
      })();
      sendJson({
        type: 'hello',
        token: config.mcpToken,
        extensionVersion: version,
        capabilities: ['export_url', 'export_active_tab', 'get_active_tab_info'],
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
        state = 'connected';
        lastError = '';
        connectedAt = Date.now();
        lastPongAt = connectedAt;
        vaultEnabled = Boolean(msg.vaultEnabled);
        vaultDirName = String(msg.vaultDirName || '');
        retryAttempt = 0;
        logger.info?.('MCP Bridge 已连接:', wsUrl);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (lastPongAt && Date.now() - lastPongAt > heartbeatMs * 2.5) {
            logger.warn?.('MCP Bridge 心跳超时，重新连接…');
            try { ws?.close(4002, 'Heartbeat timeout'); } catch { /* ignore */ }
            return;
          }
          sendJson({ type: 'ping', ts: Date.now() });
        }, heartbeatMs);
        return;
      }

      if (msg.type === 'vault_save_result' && msg.id != null) {
        const entry = pendingVaultSaves.get(msg.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pendingVaultSaves.delete(msg.id);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || 'Vault save failed'));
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
    };

    socket.onerror = () => {
      if (ws !== socket) return;
      lastError = 'Local MCP server not reachable';
    };

    socket.onclose = (ev) => {
      if (ws !== socket) return;
      clearTimers();
      ws = null;
      connectedAt = null;
      vaultEnabled = false;
      vaultDirName = '';
      for (const [id, entry] of pendingVaultSaves) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Disconnected from local MCP server'));
        pendingVaultSaves.delete(id);
      }
      if (!config.mcpEnabled || stopped) {
        state = 'disabled';
        return;
      }
      if (ev?.code === 4001) {
        state = 'error';
        lastError = 'Token mismatch';
        // Don't hammer reconnect on auth failure; user will fix token or click reconnect
        return;
      }
      state = 'error';
      lastError = lastError || 'Disconnected from local MCP server';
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

  async function start() {
    stopped = false;
    if (!storage?.local?.get) return getStatus();
    try {
      const stored = await storage.local.get({ ...MCP_STORAGE_DEFAULTS });
      await applyConfig(stored || {});
    } catch { /* ignore in mock envs */ }
    if (!storageListenerAttached && storage?.onChanged?.addListener) {
      storageListenerAttached = true;
      storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        const patch = {};
        let touched = false;
        let reconnectNeeded = false;
        for (const key of ['mcpEnabled', 'mcpPort', 'mcpToken', 'mcpVaultSubdir']) {
          if (changes[key]) {
            patch[key] = changes[key].newValue;
            touched = true;
            if (key !== 'mcpVaultSubdir') reconnectNeeded = true;
          }
        }
        if (touched) {
          if (reconnectNeeded) applyConfig(patch);
          else config = { ...config, ...patch };
        }
      });
    }
    return getStatus();
  }

  function stop() {
    stopped = true;
    disconnect('disabled', '');
  }

  function saveToVault(payload, timeoutMs = 60000) {
    if (!ws || ws.readyState !== 1 || state !== 'connected') {
      return Promise.reject(new Error('Local MCP Bridge is not connected'));
    }
    if (!vaultEnabled) {
      return Promise.reject(new Error('Direct Vault Save is not configured on local MCP server'));
    }
    const id = nextClientReqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingVaultSaves.delete(id);
        reject(new Error(`Vault save timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      pendingVaultSaves.set(id, { resolve, reject, timer });
      const sent = sendJson({ type: 'vault_save', id, ...payload });
      if (!sent) {
        clearTimeout(timer);
        pendingVaultSaves.delete(id);
        reject(new Error('Failed to send vault_save over WebSocket'));
      }
    });
  }

  async function saveExportToVault(exportData, wantImages = false) {
    const baseSubdir = normalizeVaultSubdir(config.mcpVaultSubdir).subdir;
    if (Array.isArray(exportData?.splitFiles) && exportData.splitFiles.length > 0) {
      const folder = normalizeVaultSubdir(exportData.folderName || '').subdir;
      const subdir = [baseSubdir, folder].filter(Boolean).join('/');
      return saveToVault({
        subdir,
        files: exportData.splitFiles,
        overwrite: false,
      });
    }
    const packed = await packExportForMcp(exportData, wantImages);
    const saved = await saveToVault({
      subdir: baseSubdir,
      filename: packed.filename,
      content: packed.content,
      images: packed.images,
      imageDir: packed.imageDir,
      overwrite: false,
    });
    return {
      ...saved,
      failedImages: packed.failedImages,
      keptImages: packed.keptImages,
    };
  }

  return {
    start,
    stop,
    connect,
    disconnect,
    applyConfig,
    getStatus,
    handleRpc,
    saveToVault,
    saveExportToVault,
  };
}
