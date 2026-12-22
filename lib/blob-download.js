/**
 * Offscreen blob downloader for Chrome / Edge MV3 service workers, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Clicking an <a download="..."> element inside an offscreen document sets Blink's suggested filename
 * before Chrome's downloads.onDeterminingFilename pipeline runs, so other extensions listening to
 * onDeterminingFilename cannot override exported filenames to "download.md" / "下载.md" (CrBug #40706258).
 * Environments without chrome.offscreen (Firefox, older browsers, test mocks) fall back to chrome.downloads.
 */
import { MCP_IDENTITY } from './mcp-identity.js';

export const OFFSCREEN_PATH = MCP_IDENTITY.offscreenPath || 'offscreen.html';
export const DOWNLOAD_CHANNEL = `${MCP_IDENTITY.slug}-download`;

const DEFAULT_READY_TIMEOUT_MS = 5000;
const DEFAULT_CREATED_TIMEOUT_MS = 5000;
const DEFAULT_REVOKE_FALLBACK_MS = 5 * 60 * 1000;
const DEFAULT_IDLE_CLOSE_MS = 3000;
const EARLY_CREATED_TTL_MS = 15000;

/**
 * Fallback download via FileReader + chrome.downloads.download (Firefox / offscreen unavailable).
 * @param {Blob} blob
 * @param {string} filename
 * @param {{ downloads?: object, FileReader?: typeof FileReader, saveAs?: boolean }} [deps]
 * @returns {Promise<number>}
 */
export async function downloadViaApi(blob, filename, deps = {}) {
  const downloads = deps.downloads || (typeof chrome !== 'undefined' ? chrome.downloads : null);
  const Reader = deps.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
  if (!downloads || !Reader) throw new Error('downloads_unavailable');
  const reader = new Reader();
  const saveAs = deps.saveAs ?? true;

  return new Promise((resolve, reject) => {
    reader.onload = () => {
      const opts = { url: reader.result, filename, saveAs };
      let settled = false;
      const finish = (err, downloadId) => {
        if (settled) return;
        settled = true;
        if (err) reject(err instanceof Error ? err : new Error(err.message || String(err)));
        else resolve(downloadId);
      };
      const onCallback = (downloadId) => finish(globalThis.chrome?.runtime?.lastError || null, downloadId);
      let ret;
      try {
        ret = downloads.download.length >= 2 ? downloads.download(opts, onCallback) : downloads.download(opts);
      } catch (error) {
        finish(error);
        return;
      }
      if (ret && typeof ret.then === 'function') {
        ret.then((downloadId) => finish(null, downloadId), (error) => finish(error));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onabort = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Create a blob downloader that prefers Chromium's offscreen <a download>
 * pipeline and transparently falls back when offscreen is unavailable or fails.
 * @param {object} [options]
 */
export function createBlobDownloader(options = {}) {
  const api = options.chrome || (typeof chrome !== 'undefined' ? chrome : null);
  const ChannelCtor = options.BroadcastChannel !== undefined
    ? options.BroadcastChannel
    : (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
  const offscreenPath = options.offscreenPath || OFFSCREEN_PATH;
  const channelName = options.channelName || DOWNLOAD_CHANNEL;
  let activeLogger = options.logger || null;
  const defaultFallback = typeof options.fallback === 'function' ? options.fallback : null;
  const readyTimeoutMs = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  const createdTimeoutMs = options.createdTimeoutMs ?? DEFAULT_CREATED_TIMEOUT_MS;
  const revokeFallbackMs = options.revokeFallbackMs ?? DEFAULT_REVOKE_FALLBACK_MS;
  const idleCloseMs = options.idleCloseMs ?? DEFAULT_IDLE_CLOSE_MS;

  const pendingReq = new Map();
  const pendingUrls = new Map();
  const earlyCreated = new Map();
  const activeBlobUrls = new Map();
  const revokeTimers = new Map();

  let channel = null;
  let listenersAttached = false;
  let offscreenReady = false;
  let readyWaiters = [];
  let ensurePromise = null;
  let closePromise = null;
  let closeTimer = null;
  let onDownloadCreated = null;
  let onDownloadChanged = null;
  let seq = 0;

  function canUseOffscreen() {
    return Boolean(
      ChannelCtor &&
      api?.offscreen?.createDocument &&
      api?.runtime?.getURL &&
      api?.downloads?.onCreated?.addListener,
    );
  }

  function ownBlobPrefix() {
    const id = api?.runtime?.id;
    return id ? `blob:chrome-extension://${id}/` : 'blob:chrome-extension://';
  }

  function cancelIdleClose() {
    if (closeTimer != null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  }

  function scheduleIdleClose() {
    if (pendingReq.size > 0 || pendingUrls.size > 0 || activeBlobUrls.size > 0) return;
    if (!api?.offscreen?.closeDocument || idleCloseMs < 0) return;
    cancelIdleClose();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (pendingReq.size > 0 || pendingUrls.size > 0 || activeBlobUrls.size > 0 || ensurePromise) return;
      offscreenReady = false;
      const p = Promise.resolve(api.offscreen.closeDocument()).catch(() => {});
      closePromise = p.finally(() => {
        if (closePromise === p) closePromise = null;
      });
    }, idleCloseMs);
  }

  function safePost(msg) {
    if (!channel) return;
    try {
      channel.postMessage(msg);
    } catch {
      // Channel may already be closed during teardown.
    }
  }

  function revokeBlobUrl(downloadId, blobUrl) {
    const timer = revokeTimers.get(downloadId);
    if (timer != null) {
      clearTimeout(timer);
      revokeTimers.delete(downloadId);
    }
    const url = blobUrl || activeBlobUrls.get(downloadId);
    activeBlobUrls.delete(downloadId);
    if (url) safePost({ type: 'revoke', blobUrl: url });
    scheduleIdleClose();
  }

  function trackActiveBlobUrl(downloadId, blobUrl) {
    activeBlobUrls.set(downloadId, blobUrl);
    const timer = setTimeout(() => {
      revokeBlobUrl(downloadId, blobUrl);
    }, revokeFallbackMs);
    revokeTimers.set(downloadId, timer);
  }

  function pruneEarlyCreated(now = Date.now()) {
    for (const [url, entry] of earlyCreated) {
      if (now - entry.ts > EARLY_CREATED_TTL_MS) earlyCreated.delete(url);
    }
  }

  function resolveMatched(req, downloadId, blobUrl) {
    trackActiveBlobUrl(downloadId, blobUrl);
    req.resolve(downloadId);
  }

  function attachListeners() {
    if (listenersAttached) return;
    listenersAttached = true;

    channel = new ChannelCtor(channelName);
    channel.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ready') {
        offscreenReady = true;
        readyWaiters.splice(0).forEach((entry) => entry.resolve());
        return;
      }

      if (msg.type === 'error') {
        const req = pendingReq.get(msg.id);
        if (req) {
          pendingReq.delete(msg.id);
          req.reject(new Error(msg.message || 'Offscreen download failed'));
          scheduleIdleClose();
        }
        return;
      }

      if (msg.type === 'blobUrl' && typeof msg.blobUrl === 'string') {
        const req = pendingReq.get(msg.id);
        if (!req) {
          safePost({ type: 'revoke', blobUrl: msg.blobUrl });
          return;
        }
        pendingReq.delete(msg.id);
        req.blobUrl = msg.blobUrl;

        const early = earlyCreated.get(msg.blobUrl);
        if (early) {
          earlyCreated.delete(msg.blobUrl);
          resolveMatched(req, early.id, msg.blobUrl);
          return;
        }
        pendingUrls.set(msg.blobUrl, req);
      }
    };

    onDownloadCreated = (item) => {
      if (!item || typeof item.url !== 'string') return;
      const req = pendingUrls.get(item.url);
      if (req) {
        pendingUrls.delete(item.url);
        resolveMatched(req, item.id, item.url);
        return;
      }
      if (item.url.startsWith(ownBlobPrefix())) {
        pruneEarlyCreated();
        earlyCreated.set(item.url, { id: item.id, ts: Date.now() });
      }
    };
    api.downloads.onCreated.addListener(onDownloadCreated);

    if (api.downloads.onChanged?.addListener) {
      onDownloadChanged = (delta) => {
        if (!delta || !activeBlobUrls.has(delta.id)) return;
        const state = delta.state?.current;
        if (state === 'complete' || state === 'interrupted') {
          revokeBlobUrl(delta.id);
        }
      };
      api.downloads.onChanged.addListener(onDownloadChanged);
    }
  }

  function createReadyWaiter() {
    if (offscreenReady) return { promise: Promise.resolve(), cancel() {} };
    let timer = null;
    let entry = null;
    const promise = new Promise((resolve, reject) => {
      entry = {
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      timer = setTimeout(() => {
        readyWaiters = readyWaiters.filter((item) => item !== entry);
        reject(new Error('Offscreen document ready timeout'));
      }, readyTimeoutMs);
      readyWaiters.push(entry);
    });
    return {
      promise,
      cancel() {
        clearTimeout(timer);
        readyWaiters = readyWaiters.filter((item) => item !== entry);
      },
    };
  }

  async function hasOffscreenDocument(docUrl) {
    if (typeof api.runtime.getContexts === 'function') {
      const contexts = await api.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [docUrl],
      });
      return contexts.length > 0;
    }
    if (typeof api.offscreen.hasDocument === 'function') {
      return api.offscreen.hasDocument();
    }
    return false;
  }

  async function ensureOffscreen() {
    cancelIdleClose();
    if (closePromise) await closePromise;
    attachListeners();
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const docUrl = api.runtime.getURL(offscreenPath);
      const exists = await hasOffscreenDocument(docUrl);

      if (exists) {
        if (offscreenReady) return;
        const waiter = createReadyWaiter();
        channel.postMessage({ type: 'ping' });
        try {
          await waiter.promise;
          return;
        } catch {
          waiter.cancel();
          offscreenReady = false;
          if (api.offscreen.closeDocument) {
            await Promise.resolve(api.offscreen.closeDocument()).catch(() => {});
          }
        }
      }

      offscreenReady = false;
      const waiter = createReadyWaiter();
      try {
        await api.offscreen.createDocument({
          url: offscreenPath,
          reasons: ['BLOBS'],
          justification: 'Create blob download links that preserve exported filenames',
        });
      } catch (error) {
        if (String(error?.message || '').includes('single offscreen document')) {
          channel.postMessage({ type: 'ping' });
        } else {
          waiter.cancel();
          throw error;
        }
      }
      await waiter.promise;
    })();

    try {
      await ensurePromise;
    } finally {
      ensurePromise = null;
    }
  }

  async function downloadViaOffscreen(blob, filename) {
    await ensureOffscreen();
    const id = `dl-${++seq}-${Date.now()}`;

    return new Promise((resolve, reject) => {
      const req = {
        filename,
        blobUrl: null,
        resolve: (downloadId) => {
          clearTimeout(timer);
          resolve(downloadId);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };

      const timer = setTimeout(() => {
        pendingReq.delete(id);
        if (req.blobUrl) {
          pendingUrls.delete(req.blobUrl);
          safePost({ type: 'revoke', blobUrl: req.blobUrl });
        }
        scheduleIdleClose();
        reject(new Error('Offscreen download timed out'));
      }, createdTimeoutMs);

      pendingReq.set(id, req);
      try {
        channel.postMessage({ type: 'download', id, blob, filename });
      } catch (error) {
        pendingReq.delete(id);
        req.reject(error);
      }
    });
  }

  /**
   * Download a Blob via offscreen `<a download>`, falling back to `fallback` or `options.fallback`.
   * @param {Blob} blob
   * @param {string} filename
   * @param {Function} [fallback]
   * @returns {Promise<number>}
   */
  async function downloadBlob(blob, filename, fallback) {
    const safeName = filename || MCP_IDENTITY.defaultFilename || 'document.md';
    const fb = typeof fallback === 'function' ? fallback : defaultFallback;
    let offscreenError = null;
    if (canUseOffscreen()) {
      try {
        return await downloadViaOffscreen(blob, safeName);
      } catch (error) {
        offscreenError = error;
        if (fb) activeLogger?.warn?.('Offscreen blob download failed, falling back:', error);
      }
    }
    if (fb) return fb(blob, safeName);
    throw offscreenError || new Error('offscreen_unavailable');
  }

  function setLogger(next) {
    if (next) activeLogger = next;
  }

  function dispose() {
    cancelIdleClose();
    for (const timer of revokeTimers.values()) clearTimeout(timer);
    revokeTimers.clear();
    const disposedErr = new Error('Blob downloader disposed');
    for (const req of pendingReq.values()) req.reject(disposedErr);
    pendingReq.clear();
    for (const req of pendingUrls.values()) req.reject(disposedErr);
    pendingUrls.clear();
    readyWaiters.splice(0).forEach((entry) => entry.reject(disposedErr));
    activeBlobUrls.clear();
    earlyCreated.clear();
    if (onDownloadCreated) {
      api?.downloads?.onCreated?.removeListener?.(onDownloadCreated);
      onDownloadCreated = null;
    }
    if (onDownloadChanged) {
      api?.downloads?.onChanged?.removeListener?.(onDownloadChanged);
      onDownloadChanged = null;
    }
    if (channel) {
      channel.onmessage = null;
      if (typeof channel.close === 'function') channel.close();
      channel = null;
    }
    listenersAttached = false;
    offscreenReady = false;
  }

  return { canUseOffscreen, downloadBlob, dispose, setLogger };
}

let sharedDownloader = null;
export function getSharedBlobDownloader(logger) {
  if (!sharedDownloader) {
    const instance = createBlobDownloader({ logger });
    const origDispose = instance.dispose;
    instance.dispose = () => {
      if (sharedDownloader === instance) sharedDownloader = null;
      origDispose();
    };
    sharedDownloader = instance;
  } else if (logger) {
    sharedDownloader.setLogger(logger);
  }
  return sharedDownloader;
}
