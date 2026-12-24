// 预览页 e2e：干净 profile 加载 dist，离线的收藏夹（每页 2 条，共 4 条）。
// 看住三件事：只存勾选的条目和它的图；只给存过的条目记账；加载到一半失败时说清差多少。
// 运行：E2E_PLAYWRIGHT_DIR=… CHROME_PATH=… xvfb-run -a node scripts/e2e-preview.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.env.E2E_DIST || path.join(root, 'dist');
const { chromium } = createRequire(path.join(process.env.E2E_PLAYWRIGHT_DIR || root, 'package.json'))('playwright');
const PAGE = 'https://www.zhihu.com/collection/123';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const row = (n) => ({ content: {
  id: n, type: 'article', title: `文章 ${n}`, url: `https://zhuanlan.zhihu.com/p/${n}`, author: { name: `作者 ${n}` },
  // 每篇都提到第 1 篇：正文里出现链接不等于存了那一篇
  content: `<p>正文 ${n}，参见 <a href="https://zhuanlan.zhihu.com/p/1">第 1 篇</a></p><h2>小节</h2><p>细节</p><figure><img data-original="https://pic1.zhimg.com/v2-${n}.png" src="https://pic1.zhimg.com/v2-${n}.png"></figure>`,
} });

let failSecondPage = false;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-preview-'));
const ctx = await chromium.launchPersistentContext(prof, {
  headless: false, executablePath: process.env.CHROME_PATH || undefined, acceptDownloads: true, downloadsPath: fs.mkdtempSync(path.join(prof, 'dl-')),
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--lang=zh-CN'],
});
let code = 1;
try {
  await ctx.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    if (url.href === PAGE) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>收藏 - 知乎</title><h1 class="CollectionDetailPageHeader-title">测试收藏</h1>' });
    if (url.pathname.startsWith('/api/v4/collections/123/items')) {
      const second = url.searchParams.get('offset') !== '0';
      if (second && failSecondPage) return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: (second ? [3, 4] : [1, 2]).map(row), paging: { is_end: second, totals: 4, next: 'https://www.zhihu.com/api/v4/collections/123/items?offset=2&limit=20' } }) });
    }
    if (url.hostname.endsWith('.zhimg.com')) return route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG });
    return route.abort();
  });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  await sw.evaluate(() => chrome.storage.sync.set({ downloadImages: true }));
  const page = await ctx.newPage();
  await page.goto(PAGE);
  await page.waitForTimeout(1000);
  const tab = await sw.evaluate(async (url) => (await chrome.tabs.query({ url }))[0].id, PAGE);
  const preview = await ctx.newPage();
  const open = async () => {
    await preview.goto(`chrome-extension://${new URL(sw.url()).host}/preview/preview.html?tab=${tab}&url=${encodeURIComponent(PAGE)}`);
    await preview.waitForSelector('.pv-item', { timeout: 20000 });
  };
  const status = () => preview.textContent('.pv-status');

  await open();
  assert.deepEqual(await preview.locator('.pv-go').allTextContents(), [1, 2, 3, 4].flatMap((n) => [`${n}. 文章 ${n}`, '小节']));
  await preview.locator('.pv-outline .pv-row .btn').last().click(); // 全不选
  await preview.locator('.pv-item input').nth(2).check(); // 文章 2，连同它的小节
  await preview.locator('.pv-acts .btn', { hasText: /导出 Markdown|Export Markdown/ }).click();
  await preview.waitForSelector('.pv-status.ok, .pv-status.err', { timeout: 20000 });
  assert.match(await status(), /已保存|Saved/);
  let file;
  for (let i = 0; i < 25 && !file; i += 1) {
    await preview.waitForTimeout(200);
    file = (await sw.evaluate(() => chrome.downloads.search({ state: 'complete' })))[0];
  }
  const zip = fs.readFileSync(file.filename).toString('utf8'); // 只存不压缩的 ZIP，正文直接可读
  assert.match(zip, /文章 2/);
  assert.doesNotMatch(zip, /文章 [134]/);
  assert.match(zip, /共导出 1 条/);
  assert.equal(new Set(zip.match(/images\/[\w.-]+\.png/g)).size, 1);
  const ledger = async () => JSON.stringify((await sw.evaluate(() => chrome.storage.local.get('syncLedger'))).syncLedger || {});
  for (let i = 0; i < 25 && !(await ledger()).includes('/p/2'); i += 1) await preview.waitForTimeout(200);
  assert.match(await ledger(), /\/p\/2/);
  assert.doesNotMatch(await ledger(), /\/p\/[134]/);

  failSecondPage = true;
  await open();
  assert.equal(await preview.locator('.pv-item').count(), 4);
  assert.match(await status(), /只读到 2\/4 条|Only 2 of 4/);

  await preview.setViewportSize({ width: 390, height: 844 });
  await preview.waitForTimeout(300);
  assert.ok(await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390px 宽时横向滚动');
  console.log('e2e preview: PASS');
  code = 0;
} catch (e) {
  console.error('e2e preview: FAIL —', e.message);
} finally {
  await ctx.close();
  fs.rmSync(prof, { recursive: true, force: true });
}
process.exit(code);
