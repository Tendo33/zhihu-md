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
const API_BLOB_REVOKE_MS = 60 * 1000;
const SAVE_TIMEOUT_MS = 4 * 60 * 1000; // Chrome ends a service worker event after 5 minutes
const SAVE_NOTICE_MS = 1000; // a file saved without a dialog is done long before this
const SAVE_POLL_MS = 20 * 1000; // an extension API call this often keeps the service worker alive

/** What to tell the user when the browser did not finish a download; codes are those of saveErrorText() */
const INTERRUPT_CODES = { USER_CANCELED: 'download_canceled', FILE_NO_SPACE: 'folder_full' };

/**
 * An id only means that a download was created: the save dialog may still be open, be canceled, or the write may fail.
 * Resolves with the id once the file is complete.
 * onWaiting runs once when the file is not there after noticeMs, which in practice means that a save dialog is open.
 * Rejects with code download_canceled, folder_full or save_failed, or download_pending when it is still going after timeoutMs.
 */
export function waitForDownload(id, { downloads = globalThis.chrome?.downloads, timeoutMs = SAVE_TIMEOUT_MS, pollMs = SAVE_POLL_MS, noticeMs = SAVE_NOTICE_MS, onWaiting } = {}) {
  if (id == null || typeof downloads?.search !== 'function') return Promise.resolve(id);
  return new Promise((resolve, reject) => {
    let seen = false;
    let timer = null;
    let poll = null;
    let notice = null;
    const finish = (code, message) => {
      clearTimeout(timer);
      clearInterval(poll);
      clearTimeout(notice);
      downloads.onChanged?.removeListener?.(onChanged);
      if (code) reject(Object.assign(new Error(message), { code, downloadId: id }));
      else resolve(id);
    };
    const settle = (state, reason) => {
      if (state === 'complete') finish();
      else if (state === 'interrupted') finish(INTERRUPT_CODES[reason] || 'save_failed', `Download interrupted: ${reason || 'UNKNOWN'}`);
    };
    const onChanged = (delta) => {
      if (delta?.id === id) settle(delta.state?.current, delta.error?.current);
    };
    const check = async () => {
      const items = await Promise.resolve(downloads.search({ id })).catch(() => null);
      if (!items) return;
      if (items[0]) {
        seen = true;
        settle(items[0].state, items[0].error);
      } else if (seen) finish('download_canceled', 'Download removed from the list');
      else finish(); // finished and cleared from the list before we looked
    };
    downloads.onChanged?.addListener?.(onChanged);
    timer = setTimeout(() => finish('download_pending', 'Download still running'), timeoutMs);
    poll = setInterval(check, pollMs);
    if (onWaiting) notice = setTimeout(onWaiting, noticeMs);
    check();
  });
}

/** The name a finished download really got: the browser turns a second "a.md" into "a (1).md", and a save dialog lets the user choose */
export async function savedName(id, asked, downloads = globalThis.chrome?.downloads) {
  if (id == null || typeof downloads?.search !== 'function') return asked;
  const [item] = (await Promise.resolve(downloads.search({ id })).catch(() => null)) || [];
  const name = item?.filename?.split(/[\\/]/).pop() || '';
  const kind = (x) => /\.[^.]*$/.exec(x)?.[0].toLowerCase();
  return name && kind(name) === kind(asked) ? name : asked; // a browser under automation gives files names of its own
}

/** Firefox rejects a download whose name holds U+200C / U+200D (emoji sequences, Persian); Chrome and folder saves keep them. */
export function downloadFilename(filename, userAgent = globalThis.navigator?.userAgent || '') {
  return /\bFirefox\//.test(userAgent) && typeof filename === 'string' ? filename.replace(/[\u200c\u200d]/g, '') : filename;
}

function invokeDownload(downloads, opts) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, downloadId) => {
      if (settled) return;
      settled = true;
      if (!err && downloadId == null) err = new Error('Download failed to start');
      if (err) reject(err instanceof Error ? err : new Error(err.message || String(err)));
      else resolve(downloadId);
    };
    const lastError = () => globalThis.chrome?.runtime?.lastError || globalThis.browser?.runtime?.lastError || null;
    const onCallback = (downloadId) => finish(lastError(), downloadId);
    let ret;
    try {
      ret = downloads.download(opts, onCallback);
    } catch (error) {
      try {
        ret = downloads.download(opts);
      } catch (inner) {
        finish(inner || error);
        return;
      }
      if (!ret || typeof ret.then !== 'function') {
        finish(error);
        return;
      }
    }
    if (ret && typeof ret.then === 'function') {
      ret.then((downloadId) => finish(null, downloadId), (error) => finish(error));
    }
  });
}

/**
 * Fallback download via URL.createObjectURL (Firefox MV3 event page) or FileReader data URL
 * (Chrome MV3 service worker without offscreen) + chrome.downloads.download.
 * Firefox rejects data: URLs in downloads.download (Bug 1622986), so blob: URLs must come first when available.
 * @param {Blob} blob
 * @param {string} filename
 * @param {{ downloads?: object, FileReader?: typeof FileReader, URL?: typeof URL, saveAs?: boolean }} [deps]
 * @returns {Promise<number>}
 */
export async function downloadViaApi(blob, filename, deps = {}) {
  const downloads = deps.downloads || (typeof chrome !== 'undefined' ? chrome.downloads : null);
  if (!downloads || typeof downloads.download !== 'function') throw new Error('downloads_unavailable');
  const saveAs = deps.saveAs ?? true;
  const Reader = deps.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
  const urlApi = deps.URL !== undefined ? deps.URL : (deps.FileReader ? null : globalThis.URL);

  if (urlApi && typeof urlApi.createObjectURL === 'function') {
    const blobUrl = urlApi.createObjectURL(blob);
    // Node.js URL.createObjectURL produces `blob:nodedata:...`; when a FileReader mock is installed in Node tests, prefer it.
    if (deps.URL === undefined && Reader && String(blobUrl).startsWith('blob:nodedata:')) {
      try { urlApi.revokeObjectURL?.(blobUrl); } catch { /* ignore */ }
    } else {
      let revoked = false;
      let onChanged = null;
      let timer = null;
      const cleanup = () => {
        if (revoked) return;
        revoked = true;
        if (timer != null) clearTimeout(timer);
        if (onChanged) downloads.onChanged?.removeListener?.(onChanged);
        try { urlApi.revokeObjectURL?.(blobUrl); } catch { /* ignore */ }
      };
      try {
        const downloadId = await invokeDownload(downloads, { url: blobUrl, filename: downloadFilename(filename), saveAs });
        if (downloads.onChanged?.addListener) {
          onChanged = (delta) => {
            if (delta && delta.id === downloadId && (delta.state?.current === 'complete' || delta.state?.current === 'interrupted')) {
              cleanup();
            }
          };
          downloads.onChanged.addListener(onChanged);
        }
        timer = setTimeout(cleanup, API_BLOB_REVOKE_MS);
        timer?.unref?.();
        return downloadId;
      } catch (error) {
        cleanup();
        throw error;
      }
    }
  }

  if (!Reader) throw new Error('downloads_unavailable');
  const reader = new Reader();
  const dataUrl = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onabort = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
  return invokeDownload(downloads, { url: dataUrl, filename: downloadFilename(filename), saveAs });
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
  let disposed = false;
  let readyWaiters = [];
  let ensurePromise = null;
  let closePromise = null;
  let closeTimer = null;
  let onDownloadCreated = null;
  let onDownloadChanged = null;
  let seq = 0;
  let guests = 0;

  function canUseOffscreen() {
    return Boolean(
      !disposed &&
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
    if (disposed || guests > 0 || pendingReq.size > 0 || pendingUrls.size > 0 || activeBlobUrls.size > 0) return;
    if (!api?.offscreen?.closeDocument || idleCloseMs < 0) return;
    cancelIdleClose();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (disposed || guests > 0 || pendingReq.size > 0 || pendingUrls.size > 0 || activeBlobUrls.size > 0 || ensurePromise) return;
      offscreenReady = false;
      const p = Promise.resolve(api.offscreen.closeDocument()).catch(() => {});
      closePromise = p.finally(() => {
        if (closePromise === p) closePromise = null;
      });
    }, idleCloseMs);
    closeTimer?.unref?.();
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
    timer?.unref?.();
    revokeTimers.set(downloadId, timer);
  }

  function pruneEarlyCreated(now = Date.now()) {
    for (const [url, entry] of earlyCreated) {
      if (now - entry.ts > EARLY_CREATED_TTL_MS) earlyCreated.delete(url);
    }
  }

  function resolveMatched(req, downloadId, blobUrl, alreadyFinished = false) {
    if (alreadyFinished) {
      safePost({ type: 'revoke', blobUrl });
      req.resolve(downloadId);
      scheduleIdleClose();
      return;
    }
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
          resolveMatched(req, early.id, msg.blobUrl, early.done);
          return;
        }
        pendingUrls.set(msg.blobUrl, req);
      }
    };

    onDownloadCreated = (item) => {
      if (!item || typeof item.url !== 'string') return;
      const finished = item.state === 'complete' || item.state === 'interrupted';
      const req = pendingUrls.get(item.url);
      if (req) {
        pendingUrls.delete(item.url);
        resolveMatched(req, item.id, item.url, finished);
        return;
      }
      if (item.url.startsWith(ownBlobPrefix())) {
        pruneEarlyCreated();
        earlyCreated.set(item.url, { id: item.id, ts: Date.now(), done: finished });
      }
    };
    api.downloads.onCreated.addListener(onDownloadCreated);

    if (api.downloads.onChanged?.addListener) {
      onDownloadChanged = (delta) => {
        if (!delta) return;
        const state = delta.state?.current;
        if (state !== 'complete' && state !== 'interrupted') return;
        if (activeBlobUrls.has(delta.id)) {
          revokeBlobUrl(delta.id);
          return;
        }
        for (const entry of earlyCreated.values()) {
          if (entry.id === delta.id) entry.done = true;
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
      timer?.unref?.();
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
    if (disposed) throw new Error('Blob downloader disposed');
    cancelIdleClose();
    if (closePromise) await closePromise;
    if (disposed) throw new Error('Blob downloader disposed');
    attachListeners();
    if (ensurePromise) return ensurePromise;

    ensurePromise = (async () => {
      const docUrl = api.runtime.getURL(offscreenPath);
      const exists = await hasOffscreenDocument(docUrl);
      if (disposed) throw new Error('Blob downloader disposed');

      if (exists) {
        if (offscreenReady) return;
        const waiter = createReadyWaiter();
        safePost({ type: 'ping' });
        try {
          await waiter.promise;
          return;
        } catch {
          waiter.cancel();
          if (disposed) throw new Error('Blob downloader disposed');
          offscreenReady = false;
          if (api.offscreen.closeDocument) {
            await Promise.resolve(api.offscreen.closeDocument()).catch(() => {});
          }
        }
      }

      if (disposed) throw new Error('Blob downloader disposed');
      offscreenReady = false;
      const waiter = createReadyWaiter();
      try {
        await api.offscreen.createDocument({
          url: offscreenPath,
          reasons: ['BLOBS'],
          justification: 'Create blob download links that preserve exported filenames',
        });
      } catch (error) {
        if (disposed) {
          waiter.cancel();
          throw new Error('Blob downloader disposed', { cause: error });
        }
        if (String(error?.message || '').includes('single offscreen document')) {
          safePost({ type: 'ping' });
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
    cancelIdleClose();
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
      timer?.unref?.();

      pendingReq.set(id, req);
      if (!channel) {
        pendingReq.delete(id);
        req.reject(new Error('Blob downloader disposed'));
        return;
      }
      try {
        channel.postMessage({ type: 'download', id, blob, filename });
      } catch (error) {
        pendingReq.delete(id);
        req.reject(error);
      }
    });
  }

  /**
   * Download a Blob via offscreen `<a download>`, falling back to `fallback` or `options.fallback`,
   * and wait until the file is on disk (see waitForDownload for the errors).
   * @param {Blob} blob
   * @param {string} filename
   * @param {Function} [fallback]
   * @param {{ waitForSave?: boolean, onWaiting?: () => void }} [opts] waitForSave false: resolve as soon as the download exists
   * @returns {Promise<number>}
   */
  async function downloadBlob(blob, filename, fallback, { waitForSave = true, onWaiting } = {}) {
    const id = await startDownload(blob, filename, fallback);
    return waitForSave ? waitForDownload(id, { downloads: api?.downloads, onWaiting }) : id;
  }

  async function startDownload(blob, filename, fallback) {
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

  /** Other work that needs a page: the offscreen document is there, and stays, until `work` settles */
  async function withDocument(work) {
    guests += 1;
    try {
      await ensureOffscreen();
      return await work();
    } finally {
      guests -= 1;
      scheduleIdleClose();
    }
  }

  function setLogger(next) {
    if (next) activeLogger = next;
  }

  function dispose() {
    disposed = true;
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

  return { canUseOffscreen, downloadBlob, withDocument, dispose, setLogger };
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
