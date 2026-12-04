/**
 * Blob download helper for the background worker.
 *
 * In Chromium, chrome.downloads.download({ url: dataUrl, filename }) loses its
 * filename (falling back to "下载.md" / "download.md") whenever any extension
 * installed later registers a chrome.downloads.onDeterminingFilename listener
 * (CrBug #40706258 / #40734759). Triggering the download through an offscreen
 * document's <a download="..."> sets the base filename in Blink before
 * onDeterminingFilename runs, while still emitting chrome.downloads.onCreated
 * so the popup's "Show in folder" button keeps working.
 *
 * Environments without chrome.offscreen (Firefox, older browsers, test mocks)
 * use chrome.downloads.download directly.
 */

export const OFFSCREEN_PATH = 'offscreen/offscreen.html';
export const DOWNLOAD_CHANNEL = 'zhihu-md-download';
const DEFAULT_READY_TIMEOUT_MS = 5000;
const DEFAULT_CREATED_TIMEOUT_MS = 5000;
const DEFAULT_REVOKE_FALLBACK_MS = 5 * 60 * 1000;
const DEFAULT_IDLE_CLOSE_MS = 3000;
const EARLY_CREATED_TTL_MS = 15000;

/**
 * Fallback download via FileReader + chrome.downloads.download (Firefox / fallback).
 * @param {Blob} blob
 * @param {string} filename
 * @param {object} [deps]
 * @returns {Promise<{downloadId: number, filename: string}>}
 */
export async function downloadViaApi(blob, filename, deps = {}) {
  const downloads = deps.downloads || chrome.downloads;
  const Reader = deps.FileReader || FileReader;
  const reader = new Reader();

  return new Promise((resolve, reject) => {
    reader.onload = async () => {
      try {
        const downloadId = await downloads.download({
          url: reader.result,
          filename,
          saveAs: true,
        });
        resolve({ downloadId, filename });
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Create a blob downloader that prefers Chromium's offscreen <a download>
 * pipeline and transparently falls back to chrome.downloads.download.
 * @param {object} [options]
 */
export function createBlobDownloader(options = {}) {
  const api = options.chrome || (typeof chrome !== 'undefined' ? chrome : null);
  const ChannelCtor = options.BroadcastChannel !== undefined
    ? options.BroadcastChannel
    : (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
  const Reader = options.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
  const logger = options.logger || null;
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
  let closeTimer = null;
  let seq = 0;

  function canUseOffscreen() {
    return Boolean(
      ChannelCtor &&
      api?.offscreen?.createDocument &&
      api?.runtime?.getURL &&
      api?.downloads?.onCreated?.addListener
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
      Promise.resolve(api.offscreen.closeDocument()).catch(() => {});
    }, idleCloseMs);
  }

  function revokeBlobUrl(downloadId, blobUrl) {
    const timer = revokeTimers.get(downloadId);
    if (timer != null) {
      clearTimeout(timer);
      revokeTimers.delete(downloadId);
    }
    const url = blobUrl || activeBlobUrls.get(downloadId);
    activeBlobUrls.delete(downloadId);
    if (url && channel) {
      try {
        channel.postMessage({ type: 'revoke', blobUrl: url });
      } catch {
        // Channel may already be closed during teardown.
      }
    }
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
    req.resolve({ downloadId, filename: req.filename });
  }

  function attachListeners() {
    if (listenersAttached) return;
    listenersAttached = true;

    channel = new ChannelCtor(DOWNLOAD_CHANNEL);
    channel.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ready') {
        offscreenReady = true;
        readyWaiters.splice(0).forEach((fn) => fn());
        return;
      }

      if (msg.type === 'error') {
        const req = pendingReq.get(msg.id);
        if (req) {
          pendingReq.delete(msg.id);
          req.reject(new Error(msg.message || 'Offscreen download failed'));
        }
        return;
      }

      if (msg.type === 'blobUrl' && typeof msg.blobUrl === 'string') {
        const req = pendingReq.get(msg.id);
        if (!req) {
          // Request already timed out; release the blob URL immediately.
          channel.postMessage({ type: 'revoke', blobUrl: msg.blobUrl });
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

    api.downloads.onCreated.addListener((item) => {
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
    });

    if (api.downloads.onChanged?.addListener) {
      api.downloads.onChanged.addListener((delta) => {
        if (!delta || !activeBlobUrls.has(delta.id)) return;
        const state = delta.state?.current;
        if (state === 'complete' || state === 'interrupted') {
          revokeBlobUrl(delta.id);
        }
      });
    }
  }

  function createReadyWaiter() {
    if (offscreenReady) return { promise: Promise.resolve(), cancel() {} };
    let timer = null;
    let onReady = null;
    const promise = new Promise((resolve, reject) => {
      onReady = () => {
        clearTimeout(timer);
        resolve();
      };
      timer = setTimeout(() => {
        readyWaiters = readyWaiters.filter((fn) => fn !== onReady);
        reject(new Error('Offscreen document ready timeout'));
      }, readyTimeoutMs);
      readyWaiters.push(onReady);
    });
    return {
      promise,
      cancel() {
        clearTimeout(timer);
        readyWaiters = readyWaiters.filter((fn) => fn !== onReady);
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
    attachListeners();
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const docUrl = api.runtime.getURL(OFFSCREEN_PATH);
      const exists = await hasOffscreenDocument(docUrl);

      if (exists) {
        if (offscreenReady) return;
        // Service worker restarted while the offscreen document stayed alive.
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
          url: OFFSCREEN_PATH,
          reasons: ['BLOBS'],
          justification: 'Create blob download links that preserve exported filenames',
        });
      } catch (error) {
        // Another call or surviving document may already exist; probe it once.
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
        resolve: (info) => {
          clearTimeout(timer);
          resolve(info);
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
          channel.postMessage({ type: 'revoke', blobUrl: req.blobUrl });
        }
        scheduleIdleClose();
        reject(new Error('Offscreen download timed out'));
      }, createdTimeoutMs);

      pendingReq.set(id, req);
      channel.postMessage({ type: 'download', id, blob, filename });
    });
  }

  /**
   * Download a Blob with the exact requested filename.
   * @param {Blob} blob
   * @param {string} filename
   * @returns {Promise<{downloadId: number, filename: string}>}
   */
  async function downloadBlob(blob, filename) {
    const safeName = filename || 'zhihu-article.md';
    if (canUseOffscreen()) {
      try {
        return await downloadViaOffscreen(blob, safeName);
      } catch (error) {
        logger?.warn?.('Offscreen 下载失败，回退到 chrome.downloads.download:', error);
      }
    }
    return downloadViaApi(blob, safeName, { downloads: api?.downloads, FileReader: Reader });
  }

  function dispose() {
    cancelIdleClose();
    for (const timer of revokeTimers.values()) clearTimeout(timer);
    revokeTimers.clear();
    if (channel && typeof channel.close === 'function') channel.close();
  }

  return { downloadBlob, dispose };
}
