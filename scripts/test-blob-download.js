// 离屏 Blob 下载模块单测：覆盖正常流程、onCreated 先于 blobUrl 的竞态、SW 重启 ping 恢复、并发创建锁、回退路径与 ZIP 文件名
import assert from 'node:assert/strict';
import { createBlobDownloader, downloadViaApi, OFFSCREEN_PATH } from '../lib/blob-download.js';

function createChannelBus() {
  const peers = new Set();
  return class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      this.closed = false;
      peers.add(this);
    }
    postMessage(data) {
      if (this.closed) return;
      for (const peer of [...peers]) {
        if (peer !== this && !peer.closed && peer.name === this.name && typeof peer.onmessage === 'function') {
          queueMicrotask(() => peer.onmessage({ data }));
        }
      }
    }
    close() {
      this.closed = true;
      peers.delete(this);
    }
  };
}

function createFakeChrome({ hasExisting = false, createError = null } = {}) {
  const listeners = { onCreated: [], onChanged: [] };
  let docOpen = hasExisting;
  let createCalls = 0;
  let closeCalls = 0;
  const apiDownloads = [];

  return {
    listeners,
    get createCalls() { return createCalls; },
    get closeCalls() { return closeCalls; },
    get docOpen() { return docOpen; },
    apiDownloads,
    emitCreated(item) {
      listeners.onCreated.forEach((fn) => fn(item));
    },
    emitChanged(delta) {
      listeners.onChanged.forEach((fn) => fn(delta));
    },
    chrome: {
      runtime: {
        id: 'ext123',
        getURL: (p) => `chrome-extension://ext123/${p}`,
        getContexts: async ({ documentUrls }) => (
          docOpen && documentUrls.includes(`chrome-extension://ext123/${OFFSCREEN_PATH}`)
            ? [{ contextType: 'OFFSCREEN_DOCUMENT' }]
            : []
        ),
      },
      offscreen: {
        createDocument: async () => {
          createCalls += 1;
          if (createError) throw createError;
          docOpen = true;
        },
        closeDocument: async () => {
          closeCalls += 1;
          docOpen = false;
        },
      },
      downloads: {
        onCreated: { addListener: (fn) => listeners.onCreated.push(fn) },
        onChanged: { addListener: (fn) => listeners.onChanged.push(fn) },
        download: async (opts) => {
          apiDownloads.push(opts);
          return 900 + apiDownloads.length;
        },
      },
    },
  };
}

class FakeFileReader {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buf).toString('base64')}`;
      this.onload();
    });
  }
}

// 1. 正常路径：blobUrl 先到，随后 onCreated 到达；下载完成后回收 blobUrl 并关闭空闲离屏页
{
  const Bus = createChannelBus();
  const env = createFakeChrome();
  const revoked = [];
  let offPeer = null;
  let urlSeq = 0;

  const origCreate = env.chrome.offscreen.createDocument;
  env.chrome.offscreen.createDocument = async (...args) => {
    await origCreate(...args);
    offPeer = new Bus('zhihu-md-download');
    offPeer.onmessage = ({ data }) => {
      if (data.type === 'ping') offPeer.postMessage({ type: 'ready' });
      else if (data.type === 'download') {
        const blobUrl = `blob:chrome-extension://ext123/u-${++urlSeq}`;
        offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl });
        setTimeout(() => env.emitCreated({ id: 42, url: blobUrl }), 10);
      } else if (data.type === 'revoke') {
        revoked.push(data.blobUrl);
      }
    };
    offPeer.postMessage({ type: 'ready' });
  };

  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: Bus,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
    idleCloseMs: 20,
  });

  const downloadId = await dl.downloadBlob(new Blob(['# hi'], { type: 'text/markdown' }), '知乎标题.md');
  assert.equal(downloadId, 42);
  assert.equal(env.createCalls, 1);
  assert.equal(env.apiDownloads.length, 0);

  env.emitChanged({ id: 42, state: { current: 'complete' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(revoked, ['blob:chrome-extension://ext123/u-1']);
  assert.equal(env.closeCalls, 1);
  dl.dispose();
  offPeer?.close();
}

// 2. 竞态路径：onCreated 先于 blobUrl 到达，依然能精确匹配 downloadId
{
  const Bus = createChannelBus();
  const env = createFakeChrome();
  let offPeer = null;

  const origCreate = env.chrome.offscreen.createDocument;
  env.chrome.offscreen.createDocument = async (...args) => {
    await origCreate(...args);
    offPeer = new Bus('zhihu-md-download');
    offPeer.onmessage = ({ data }) => {
      if (data.type === 'download') {
        const blobUrl = 'blob:chrome-extension://ext123/early-1';
        // 模拟 onCreated 比 BroadcastChannel 更早到达 SW
        env.emitCreated({ id: 77, url: blobUrl });
        setTimeout(() => offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl }), 15);
      }
    };
    offPeer.postMessage({ type: 'ready' });
  };

  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: Bus,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
    idleCloseMs: -1,
  });

  const downloadId = await dl.downloadBlob(new Blob(['# early'], { type: 'text/markdown' }), '竞态标题.md');
  assert.equal(downloadId, 77);
  dl.dispose();
  offPeer?.close();
}

// 3. SW 重启路径：离屏页已存在但 SW 内存已清空，通过 ping/ready 复用，不重复 createDocument
{
  const Bus = createChannelBus();
  const env = createFakeChrome({ hasExisting: true });
  const offPeer = new Bus('zhihu-md-download');
  let pinged = false;
  offPeer.onmessage = ({ data }) => {
    if (data.type === 'ping') {
      pinged = true;
      offPeer.postMessage({ type: 'ready' });
    } else if (data.type === 'download') {
      const blobUrl = 'blob:chrome-extension://ext123/reused-1';
      offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl });
      setTimeout(() => env.emitCreated({ id: 88, url: blobUrl }), 5);
    }
  };

  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: Bus,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
    idleCloseMs: -1,
  });

  const downloadId = await dl.downloadBlob(new Blob(['# reuse'], { type: 'text/markdown' }), '复用离屏页.md');
  assert.equal(pinged, true);
  assert.equal(env.createCalls, 0);
  assert.equal(downloadId, 88);
  dl.dispose();
  offPeer.close();
}

// 4. 并发下载：同时发起两次下载，只调用一次 createDocument，两边各自拿回自己的 downloadId
{
  const Bus = createChannelBus();
  const env = createFakeChrome();
  let offPeer = null;
  let seq = 0;

  const origCreate = env.chrome.offscreen.createDocument;
  env.chrome.offscreen.createDocument = async (...args) => {
    await new Promise((r) => setTimeout(r, 15));
    await origCreate(...args);
    offPeer = new Bus('zhihu-md-download');
    offPeer.onmessage = ({ data }) => {
      if (data.type === 'download') {
        const n = ++seq;
        const blobUrl = `blob:chrome-extension://ext123/conc-${n}`;
        offPeer.postMessage({ type: 'blobUrl', id: data.id, blobUrl });
        setTimeout(() => env.emitCreated({ id: 100 + n, url: blobUrl }), 5);
      }
    };
    offPeer.postMessage({ type: 'ready' });
  };

  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: Bus,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
    idleCloseMs: -1,
  });

  const [a, b] = await Promise.all([
    dl.downloadBlob(new Blob(['a']), '文章A.md'),
    dl.downloadBlob(new Blob(['b']), '文章B.md'),
  ]);
  assert.equal(env.createCalls, 1);
  assert.equal(typeof a, 'number');
  assert.equal(typeof b, 'number');
  assert.notEqual(a, b);
  dl.dispose();
  offPeer?.close();
}

// 5. Firefox / 无 chrome.offscreen 回退到 chrome.downloads.download
{
  const env = createFakeChrome();
  delete env.chrome.offscreen;
  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: null,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
  });

  const downloadId = await dl.downloadBlob(new Blob(['# ff'], { type: 'text/markdown' }), 'Firefox文章.md');
  assert.equal(downloadId, 901);
  assert.equal(env.apiDownloads.length, 1);
  assert.equal(env.apiDownloads[0].filename, 'Firefox文章.md');
  assert.equal(env.apiDownloads[0].saveAs, true);
  dl.dispose();
}

// 6. offscreen 创建失败时平滑回退到 chrome.downloads.download，不产生未处理拒绝
{
  const Bus = createChannelBus();
  const env = createFakeChrome({ createError: new Error('offscreen unavailable') });
  const dl = createBlobDownloader({
    chrome: env.chrome,
    BroadcastChannel: Bus,
    fallback: (blob, name) => downloadViaApi(blob, name, { downloads: env.chrome.downloads, FileReader: FakeFileReader }),
    readyTimeoutMs: 30,
  });

  const downloadId = await dl.downloadBlob(new Blob(['# fallback'], { type: 'text/markdown' }), '回退文章.md');
  assert.equal(downloadId, 901);
  assert.equal(env.apiDownloads.length, 1);
  await new Promise((r) => setTimeout(r, 60));
  dl.dispose();
}

// 7. background.js 集成：含 .md 的标题打包 ZIP 只替换末尾 .md
{
  const L = {};
  let dlOpts = null;
  const ev = (name) => ({ addListener: (fn) => { L[name] = fn; } });
  globalThis.chrome = {
    runtime: { onMessage: ev('msg'), onInstalled: ev('inst'), id: 'me' },
    commands: { onCommand: ev('cmd') },
    contextMenus: { create() {}, removeAll: (cb) => cb && cb(), onClicked: ev('menu') },
    tabs: { query: async () => [], sendMessage: async () => ({}) },
    downloads: { download: async (opts) => { dlOpts = opts; return 55; } },
    storage: { local: { get: async (d) => d, set: async () => {} }, sync: { get: (d, cb) => cb(d) } },
  };
  globalThis.FileReader = FakeFileReader;
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'image/png' },
    blob: async () => new Blob([PNG], { type: 'image/png' }),
  });

  await import('../background/background.js?blob-dl-zip-name');
  globalThis.chrome.tabs.sendMessage = async () => ({ success: true, data: {
    filename: 'readme.md_教程.md',
    content: '![图](images/img_001_v2-a.jpg)',
    images: [{ url: 'https://pic1.zhimg.com/v2-a.jpg', filename: 'img_001_v2-a.jpg' }],
  } });
  const res = await new Promise((done) => L.msg({ action: 'exportPage', tabId: 1, url: 'https://zhuanlan.zhihu.com/p/1', target: 'download' }, { id: 'me', url: 'chrome-extension://me/popup.html' }, done));
  assert.equal(res.success, true);
  assert.equal(res.filename, 'readme.md_教程.zip');
  assert.equal(dlOpts.filename, 'readme.md_教程.zip');
}

// Firefox 会拒绝带 U+200C/U+200D 的下载文件名；Chrome 照原样
{
  const name = '\u{1F468}\u200d\u{1F4BB} می\u200cروم.md';
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  for (const [userAgent, expected] of [
    ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', '\u{1F468}\u{1F4BB} میروم.md'],
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', name],
  ]) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
    let got;
    await downloadViaApi(new Blob(['x']), name, {
      downloads: { download: (opts, cb) => { got = opts.filename; cb(1); } },
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    });
    assert.equal(got, expected);
  }
  if (original) Object.defineProperty(globalThis, 'navigator', original);
}

console.log('blob download tests passed');
