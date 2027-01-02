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
const QUESTION = 'https://www.zhihu.com/question/9';
const POST = (n) => `https://zhuanlan.zhihu.com/p/90${n}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const row = (n) => ({ content: {
  id: n, type: 'article', title: `文章 ${n}`, url: `https://zhuanlan.zhihu.com/p/${n}`, author: { name: `作者 ${n}` },
  // 每篇都提到第 1 篇：正文里出现链接不等于存了那一篇
  content: `<p>正文 ${n}，参见 <a href="https://zhuanlan.zhihu.com/p/1">第 1 篇</a></p><h2>小节</h2><p>细节</p><figure><img data-original="https://pic1.zhimg.com/v2-${n}.png" src="https://pic1.zhimg.com/v2-${n}.png"></figure>`,
} });

let failSecondPage = false;
let imagesHang = false;
let feedsSlow = false;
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
    if (url.href === QUESTION) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>问题 - 知乎</title><h1 class="QuestionHeader-title">测试问题</h1><h4 class="List-headerText">9 个回答</h4><div class="AnswerItem" name="7"><span class="AuthorInfo-name">甲</span><div class="RichText ztext"><p>页面上的回答</p></div></div>' });
    const post = /^https:\/\/zhuanlan\.zhihu\.com\/p\/90(\d)$/.exec(url.href)?.[1];
    if (post) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><title>专栏 ${post} - 知乎</title><article class="Post-Main"><h1 class="Post-Title">专栏 ${post}</h1><div class="AuthorInfo"><span class="AuthorInfo-name">作者 ${post}</span></div><div class="Post-RichTextContainer"><div class="RichText ztext Post-RichText"><p>第 ${post} 篇的正文</p><figure><img src="https://pic1.zhimg.com/v2-post${post}.jpg" width="600"></figure></div></div></article>` });
    if (url.pathname.startsWith('/api/v4/questions/9/feeds')) { setTimeout(() => { route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }).catch(() => {}); }, feedsSlow ? 3000 : 0); return undefined; }
    if (url.pathname.startsWith('/api/v4/collections/123/items')) {
      const second = url.searchParams.get('offset') !== '0';
      if (second && failSecondPage) return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: (second ? [3, 4] : [1, 2]).map(row), paging: { is_end: second, totals: 4, next: 'https://www.zhihu.com/api/v4/collections/123/items?offset=2&limit=20' } }) });
    }
    if (url.hostname.endsWith('.zhimg.com') && imagesHang) return undefined;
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
    await preview.waitForSelector('nav li input', { timeout: 20000 });
  };
  const status = () => preview.textContent('#status');

  await open();
  assert.deepEqual(await preview.locator('nav li .go').allTextContents(), [1, 2, 3, 4].flatMap((n) => [`${n}. 文章 ${n}`, '小节']));
  // 一组内容不替用户删减：问题加在最前面，四篇都在
  const each = preview.locator('[data-ask]').first();
  await each.click();
  assert.equal(await preview.locator('nav li input:checked').count(), 8);
  assert.match(await preview.textContent('#copy'), /DeepSeek|ChatGPT/); // 默认会打开的网站写在按钮上
  await preview.click('#ask-site');
  await preview.click('[data-site="none"]');
  assert.match(await preview.textContent('#copy'), /复制去问 AI|Copy for AI/);
  await preview.click('#copy');
  await preview.waitForSelector('#status.is-good', { timeout: 10000 });
  assert.match(await status(), /去 AI 里粘贴|Paste it into your AI chat/);
  await each.click();
  await preview.locator('nav .tools button').last().click(); // 全不选
  await preview.locator('nav li input').nth(2).check(); // 文章 2，连同它的小节
  assert.match(await preview.textContent('#summary'), /已选 1\/4 条|1 of 4 items/); // 数的是条目，不是小标题
  // 没勾的也能先看：点开不改动勾选，再点收起
  const left = preview.locator('article section.is-off:not([hidden])').first();
  await left.locator('.look').click();
  assert.equal(await left.locator('.look').getAttribute('aria-expanded'), 'true');
  assert.equal(await preview.locator('nav li input:checked').count(), 2);
  await left.locator('.look').click();
  assert.equal(await left.locator('.look').getAttribute('aria-expanded'), 'false');
  await each.click(); // 挑好了再选问题：挑的不变
  assert.equal(await preview.locator('nav li input:checked').count(), 2);
  await each.click();
  assert.equal(await preview.locator('nav li input:checked').count(), 2);
  await preview.click('#download');
  await preview.waitForSelector('#status:is(.is-good, .is-bad)', { timeout: 20000 });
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
  assert.equal(await preview.locator('nav li').count(), 4);
  assert.match(await status(), /知乎限制了访问.*只读到 2\/4 条|Zhihu is limiting requests.*Only 2 of 4/);

  // 问题页的接口要登录：给出页面上已有的回答，并说清为什么不全
  const question = await ctx.newPage();
  await question.goto(QUESTION);
  await question.waitForTimeout(500);
  const qTab = await sw.evaluate(async (url) => (await chrome.tabs.query({ url }))[0].id, QUESTION);
  await preview.goto(`chrome-extension://${new URL(sw.url()).host}/preview/preview.html?tab=${qTab}&url=${encodeURIComponent(QUESTION)}`);
  await preview.waitForSelector('#status.is-warn', { timeout: 20000 }); // 只有一条回答，没有可挑的目录
  assert.match(await status(), /要登录知乎才能看.*只读到 1\/9 条|when you are signed in.*Only 1 of 9/);

  assert.equal(await preview.locator('#fix-link, #login').getAttribute('href'), 'https://www.zhihu.com/signin'); // 只看链接，不真的访问
  await preview.click('#read-again'); // 还没登录：重新取内容，再复制，照样说清缺多少
  await preview.waitForSelector('#status.is-warn #read-again', { timeout: 20000 });

  await preview.setViewportSize({ width: 390, height: 844 });
  await preview.waitForTimeout(300);
  assert.ok(await preview.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390px 宽时横向滚动');

  // 在问题页上问之前就写明会读多少条；读的时候也说
  const onQuestion = (q) => question.locator(`#zhihu-md-ball-host ${q}`);
  await question.bringToFront();
  await onQuestion('.ball').hover();
  await onQuestion('[data-act="ask"]').click();
  await onQuestion('#ask-scope').waitFor({ state: 'visible', timeout: 5000 });
  assert.match(await onQuestion('#ask-scope').textContent(), /^(全部 9 条回答|all 9 answers)$/);
  feedsSlow = true;
  await onQuestion('.ball').click();
  await onQuestion('.card b').filter({ hasText: /正在读全部 9 条回答|Reading all 9 answers/ }).waitFor({ timeout: 2800 });
  await onQuestion('.card .cancel').click();
  await onQuestion('.card:not([data-tone="working"])').waitFor({ timeout: 3000 });
  feedsSlow = false;

  // 弹窗：两篇专栏一起问，合成一份、编好号
  await question.close();
  for (const n of [1, 2]) { const post = await ctx.newPage(); await post.goto(POST(n)); await post.waitForTimeout(800); }
  // 不开弹窗，在页面上问：键盘走到「问 AI」，回车列出问题，再回车就复制好并打开网站
  const post = ctx.pages().find((p) => p.url() === POST(2));
  await post.bringToFront();
  const ball = (q) => post.locator(`#zhihu-md-ball-host ${q}`);
  await post.keyboard.press('Tab');
  await ball('.ball').focus();
  await post.waitForTimeout(200);
  for (const key of ['Tab', 'Tab', 'Tab', 'Enter']) await post.keyboard.press(key);
  await ball('[data-ask="plain"]').waitFor({ state: 'visible', timeout: 5000 });
  await sw.evaluate(() => chrome.storage.local.set({ askSite: 'claude' })); // 前面选过「只复制」，记住了；页面上已经画好的也要跟着换
  await sw.evaluate(() => { globalThis.realCreate = chrome.tabs.create; globalThis.opened = []; chrome.tabs.create = async (tab) => { globalThis.opened.push(tab.url); return {}; }; }); // 只记下要打开哪里，不真的访问
  await post.keyboard.press('Enter');
  await ball('.card:not([data-tone="working"])').waitFor({ timeout: 20000 });
  assert.match(await ball('.card').textContent(), /问题和正文已复制|Question and text copied/);
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), ['https://claude.ai/new']);
  // 选中一段再问：右键菜单把面板打开，只问这段
  await post.evaluate(() => { const p = [...document.querySelectorAll('.RichText p, .RichText')].find((x) => x.textContent.trim().length > 5); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
  await sw.evaluate(async (url) => { const [found] = await chrome.tabs.query({ url }); await chrome.tabs.sendMessage(found.id, { action: 'askSelection' }); }, POST(2));
  await ball('#ask-quote').waitFor({ state: 'visible', timeout: 5000 });
  await ball('[data-ask="clear"]').click();
  await ball('.card').filter({ hasText: /问题和选中的这段已复制|Question and selection copied/ }).waitFor({ timeout: 20000 });
  assert.equal(await sw.evaluate(() => globalThis.opened.length), 2);
  await post.evaluate(() => getSelection().removeAllRanges());
  await sw.evaluate(async () => { chrome.tabs.create = globalThis.realCreate; await chrome.storage.local.set({ askSite: 'none' }); }); // 后面的弹窗也不要真的打开网站
  const [active] = await sw.evaluate((url) => chrome.tabs.query({ url }), POST(1));
  const popup = await ctx.newPage();
  await popup.addInitScript((current) => {
    const query = chrome.tabs.query.bind(chrome.tabs); // 弹窗在这里是普通标签页，当前页要指给它
    chrome.tabs.query = async (q) => (q.active ? [current] : query(q));
    window.close = () => {};
    for (const name of ['write', 'writeText']) {
      const write = navigator.clipboard[name].bind(navigator.clipboard);
      navigator.clipboard[name] = async (what) => { window.copiedText = typeof what === 'string' ? what : await (await what[0].getType('text/plain')).text(); return write(what); };
    }
  }, active);
  await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup/popup.html`);
  await popup.check('#together', { timeout: 10000 });
  await popup.click('[data-ask="common"]');
  await popup.waitForFunction(() => window.copiedText, null, { timeout: 30000 });
  const together = await popup.evaluate(() => window.copiedText);
  assert.equal(together.match(/^===== .*$/gm).length, 2);
  assert.match(together, /第 1 篇的正文[\s\S]*=====[\s\S]*第 2 篇的正文/);

  // 文章里选中一段再打开弹窗：只问这段
  const first = ctx.pages().find((p) => p.url() === POST(1));
  await first.evaluate(() => { const p = [...document.querySelectorAll('.RichText p, .RichText')].find((x) => x.textContent.trim().length > 5); const range = document.createRange(); range.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(range); });
  await popup.reload();
  await popup.locator('#ask-quote').waitFor({ state: 'visible', timeout: 10000 });
  await popup.click('[data-ask="clear"]');
  await popup.waitForFunction(() => window.copiedText, null, { timeout: 30000 });
  assert.match(await popup.evaluate(() => window.copiedText), /(?:下面引用的是我选中的一段|The passage I selected)[\s\S]*\n> /);

  // 图片一直下不完：在页面上取消，马上停，不留下文件；接着再存一次照样能存
  failSecondPage = false;
  imagesHang = true;
  const saved = async () => (await sw.evaluate(() => chrome.downloads.search({ state: 'complete' }))).length;
  const savedBefore = await saved();
  await post.bringToFront();
  await ball('.ball').click();
  await post.waitForTimeout(3000);
  await ball('.card .cancel').click({ timeout: 5000 });
  await ball('.card:not([data-tone="working"])').waitFor({ timeout: 3000 });
  assert.match(await ball('.card').textContent(), /已取消，没有保存|Canceled, nothing was saved/);
  imagesHang = false;
  await post.waitForTimeout(1500);
  assert.equal(await saved(), savedBefore);
  await ball('.card .close').click();
  await ball('.ball').click();
  await ball('.card:is([data-tone="good"], [data-tone="warn"])').waitFor({ timeout: 20000 });
  assert.equal(await saved(), savedBefore + 1);
  console.log('e2e preview: PASS');
  code = 0;
} catch (e) {
  console.error('e2e preview: FAIL —', e.message);
} finally {
  await ctx.close();
  fs.rmSync(prof, { recursive: true, force: true });
}
process.exit(code);
