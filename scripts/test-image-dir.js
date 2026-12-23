// 图片文件夹：校验、Markdown 路径、ZIP 目录、设置页只在改这个字段时写入
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { applyImageResults, normalizeImageDir } from '../lib/image-pack.js';
import { createZipWithImages } from '../lib/zip.js';
import { createTurndownService } from '../content/modules/turndown-rules.js';

assert.deepEqual(normalizeImageDir('assets'), { dir: 'assets', error: '' });
assert.deepEqual(normalizeImageDir('  图片_1.v2 '), { dir: '图片_1.v2', error: '' });
assert.deepEqual(normalizeImageDir(''), { dir: 'images', error: '' });
assert.deepEqual(normalizeImageDir('   '), { dir: 'images', error: '' });
assert.deepEqual(normalizeImageDir('a'.repeat(32)), { dir: 'a'.repeat(32), error: '' });
assert.deepEqual(normalizeImageDir('a'.repeat(33)), { dir: 'images', error: 'too_long' });
assert.deepEqual(normalizeImageDir('图'.repeat(32)), { dir: '图'.repeat(32), error: '' });
assert.deepEqual(normalizeImageDir('图'.repeat(33)), { dir: 'images', error: 'too_long' });
assert.deepEqual(normalizeImageDir('my assets'), { dir: 'images', error: 'charset' });
assert.deepEqual(normalizeImageDir('a/b'), { dir: 'images', error: 'charset' });
assert.deepEqual(normalizeImageDir('.hidden'), { dir: 'images', error: 'dots' });
assert.deepEqual(normalizeImageDir('end.'), { dir: 'images', error: 'dots' });
assert.deepEqual(normalizeImageDir('con'), { dir: 'images', error: 'reserved' });
assert.deepEqual(normalizeImageDir('COM1'), { dir: 'images', error: 'reserved' });

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const one = [{ url: 'https://pic1.zhimg.com/v2-a.jpg', filename: 'img_001_v2-a.jpg' }];
const packed = applyImageResults('![图](assets/img_001_v2-a.jpg)', one, [{ ok: true, data: PNG }], 'assets');
assert.equal(packed.content, '![图](assets/img_001_v2-a.png)');
assert.deepEqual(packed.files.map((file) => file.filename), ['img_001_v2-a.png']);
const fallback = applyImageResults('![图](images/img_001_v2-a.jpg)', one, [{ ok: true, data: PNG }], 'my assets');
assert.equal(fallback.content, '![图](images/img_001_v2-a.png)', '非法目录回退到 images，仍能对上默认路径');

const zipBlob = await createZipWithImages('a.md', packed.content, packed.files, 'assets');
const zip = Buffer.from(await zipBlob.arrayBuffer()).toString('latin1');
assert.ok(zip.includes('assets/img_001_v2-a.png'));
assert.ok(!zip.includes('images/img_001_v2-a.png'));

{
  const doc = parseHTML('<!doctype html><html><body><img data-original="https://pic1.zhimg.com/v2-abc.jpg" alt="图"></body></html>').document;
  const td = createTurndownService(true, 'assets');
  assert.match(td.turndown(doc.body), /!\[图\]\(assets\/img_001_v2-abc\.jpg\)/);
}

const html = `<!doctype html><html><body>
<input type="checkbox" id="showFloatingBall" checked>
<input type="number" id="maxAnswerCount" value="20">
<div class="field-note" id="note-maxAnswerCount"></div>
<input type="text" id="imageDir" value="images">
<div class="field-note" id="note-imageDir"></div>
<div id="status"></div>
<span id="app-version"></span>
</body></html>`;

function page() {
  const parsed = parseHTML(html);
  return { window: parsed.window, document: parsed.document };
}

function raf() {
  const frames = [];
  globalThis.requestAnimationFrame = (cb) => { frames.push(cb); return frames.length; };
  globalThis.cancelAnimationFrame = (id) => { if (id) frames[id - 1] = null; };
  return () => {
    const pending = frames.splice(0);
    pending.forEach((cb) => cb && cb());
  };
}

{
  const { window, document } = page();
  globalThis.window = window;
  globalThis.document = document;
  let stored = { showFloatingBall: true, maxAnswerCount: 20, imageDir: 'assets' };
  let pendingGet = null;
  let pendingSet = null;
  globalThis.chrome = {
    storage: {
      sync: {
        get: (defaults, done) => { pendingGet = () => done({ ...defaults, ...stored }); },
        set: (obj, done) => {
          pendingSet = () => {
            if (!globalThis.chrome.runtime?.lastError) stored = { ...stored, ...obj };
            done && done();
          };
        },
      },
    },
  };
  const flush = raf();
  await import('../options/options.js?image-dir');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const input = document.getElementById('imageDir');
  const note = document.getElementById('note-imageDir');
  const status = document.getElementById('status');
  input.value = 'figures';
  input.dispatchEvent(new window.Event('input'));
  flush();
  pendingGet();
  assert.equal(input.value, 'figures', '读取完成前改过的文件夹不被旧值盖掉');

  document.getElementById('showFloatingBall').checked = false;
  document.getElementById('showFloatingBall').dispatchEvent(new window.Event('change'));
  pendingSet();
  pendingSet = null;
  assert.equal(stored.showFloatingBall, false);
  assert.equal(stored.imageDir, 'assets', '改其他设置不写图片文件夹');

  input.value = 'my assets';
  input.dispatchEvent(new window.Event('change'));
  flush();
  assert.equal(pendingSet, null);
  assert.match(note.textContent, /不允许使用/);
  assert.equal(status.textContent, '图片文件夹名未保存');
  assert.equal(stored.imageDir, 'assets');

  input.value = 'a'.repeat(33);
  input.dispatchEvent(new window.Event('change'));
  flush();
  assert.equal(input.value, 'a'.repeat(33), '超长名字留在输入框里，不截成 32 再保存');
  assert.match(note.textContent, /32/);

  input.value = 'assets';
  input.dispatchEvent(new window.Event('change'));
  const stale = pendingSet;
  pendingSet = null;
  input.value = 'my assets';
  input.dispatchEvent(new window.Event('input'));
  flush();
  stale();
  flush();
  assert.match(note.textContent, /不允许使用/, '旧的保存回调不能把新的错误提示清掉');
  assert.notEqual(status.textContent, '✓ 已保存');
  assert.equal(stored.imageDir, 'assets');

  input.value = '  图片_1 ';
  input.dispatchEvent(new window.Event('change'));
  pendingSet();
  flush();
  assert.equal(stored.imageDir, '图片_1');
  assert.equal(input.value, '图片_1');
  assert.equal(status.textContent, '✓ 已保存');
  assert.equal(note.textContent, '');

  globalThis.chrome.runtime = { lastError: { message: 'quota' } };
  input.value = 'figures';
  input.dispatchEvent(new window.Event('change'));
  pendingSet();
  flush();
  assert.equal(stored.imageDir, '图片_1');
  assert.match(note.textContent, /未能保存/);
  assert.equal(status.textContent, '图片文件夹名未保存');
  delete globalThis.chrome.runtime;

  input.value = '   ';
  input.dispatchEvent(new window.Event('change'));
  pendingSet();
  flush();
  assert.equal(stored.imageDir, 'images', '清空后回到默认 images');
  assert.equal(input.value, 'images');
}

{
  const { window, document } = page();
  globalThis.window = window;
  globalThis.document = document;
  const stored = { showFloatingBall: true, maxAnswerCount: 20, downloadImages: false, imageDir: 'bad name' };
  let pendingGet = null;
  globalThis.chrome = {
    storage: {
      sync: {
        get: (defaults, done) => { pendingGet = () => done({ ...defaults, ...stored }); },
        set: () => {},
      },
    },
  };
  const flush = raf();
  await import('../options/options.js?image-dir-restore');
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  pendingGet();
  flush();
  assert.equal(document.getElementById('imageDir').value, 'bad name');
  assert.match(document.getElementById('note-imageDir').textContent, /不允许使用/);
}

{
  const L = {};
  let dlUrl = null;
  const ev = (name) => ({ addListener: (fn) => { L[name] = fn; } });
  globalThis.chrome = {
    runtime: { onMessage: ev('msg'), onInstalled: ev('inst'), id: 'me' },
    commands: { onCommand: ev('cmd') },
    contextMenus: { create() {}, removeAll: (cb) => cb && cb(), onClicked: ev('menu') },
    tabs: { query: async () => [], sendMessage: async () => ({}) },
    downloads: { download: async (opts) => { dlUrl = opts.url; return 7; } },
    storage: { local: { get: async (defaults) => defaults, set: async () => {} }, sync: { get: (defaults, cb) => cb(defaults) } },
  };
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = 'data:application/zip;base64,' + Buffer.from(buf).toString('base64');
        this.onload();
      });
    }
  };
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'image/png' },
    blob: async () => new Blob([PNG], { type: 'image/png' }),
  });
  await import('../background/background.js?image-dir');
  const md = '![图](assets/img_001_v2-a.jpg)';
  globalThis.chrome.tabs.sendMessage = async () => ({ success: true, data: { filename: 'a.md', content: md, images: one, imageDir: 'assets' } });
  const res = await new Promise((done) => L.msg({ action: 'exportPage', tabId: 1, url: 'https://zhuanlan.zhihu.com/p/1', target: 'download' }, { id: 'me', url: 'chrome-extension://me/popup.html' }, done));
  assert.equal(res.success, true);
  const packedZip = Buffer.from(dlUrl.split(',')[1], 'base64').toString('latin1');
  assert.ok(packedZip.includes('assets/img_001_v2-a.png'));
  assert.ok(packedZip.includes('](assets/img_001_v2-a.png)'));
  assert.ok(!packedZip.includes('images/img_001_v2-a'));
}

console.log('image dir tests passed');
