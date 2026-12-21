/**
 * Local MCP WebSocket Bridge (Extension Side)
 *
 * Opt-in only (disabled by default). Connects strictly to ws://127.0.0.1:<port>
 * with a user-controlled pairing token so local AI agents (via to-md-mcp or mcp/bin.js) can
 * ask the authenticated browser extension to read or export Zhihu pages.
 * Requires zero additional browser permissions.
 *
 * Connection lifecycle (pairing, reconnect, heartbeat, Vault saves) lives in the shared
 * mcp-connection.js; this file only maps bridge requests onto this extension's exporters.
 */

import { checkUrlType } from '../lib/page-detector.js';
import { applyImageResults, DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import { normalizeVaultSubdir } from '../lib/mcp-protocol.js';
import { createMcpConnection, sleep } from '../lib/mcp-connection.js';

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
  heartbeatMs,
} = {}) {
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

  const connection = createMcpConnection({
    handleRpc,
    logger,
    storage,
    runtime,
    WebSocketImpl,
    heartbeatMs,
  });

  async function saveExportToVault(exportData, wantImages = false) {
    const baseSubdir = connection.getStatus().vaultSubdir;
    if (Array.isArray(exportData?.splitFiles) && exportData.splitFiles.length > 0) {
      const folder = normalizeVaultSubdir(exportData.folderName || '').subdir;
      const subdir = [baseSubdir, folder].filter(Boolean).join('/');
      return connection.saveToVault({
        subdir,
        files: exportData.splitFiles,
        overwrite: false,
      });
    }
    const packed = await packExportForMcp(exportData, wantImages);
    const saved = await connection.saveToVault({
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
    ...connection,
    handleRpc,
    saveExportToVault,
  };
}
