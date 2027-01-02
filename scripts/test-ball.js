// 悬浮球：点一下导出、右键复制、拖动和记住位置，以及结果卡片说什么、怎么告诉读屏
import assert from 'node:assert/strict';
import { CJK, flush, openPage, read, test, wait } from './lib/page.js';

const { FloatingBall, aroundSelection } = await import('../content/modules/floating-ball.js');
const { PageDetector } = await import('../content/modules/detector.js');
const { QuestionExporter } = await import('../content/modules/exporters/question.js');
const { ArticleExporter } = await import('../content/modules/exporters/article.js');

async function open({ save = { success: true, filename: 'a.md' }, position, ...options } = {}) {
  FloatingBall.remove();
  FloatingBall.exporting = false;
  FloatingBall.wanted = true;
  const page = openPage('<!doctype html><html><body><article class="Post-RichTextContainer"><p>正文</p></article></body></html>', { ...options, local: position ? { floatingBallPosition: position } : {}, chrome: { runtime: { sendMessage: async (m) => (typeof save === 'function' ? save(m) : save) } } });
  const heard = new Map();
  void page.window.addEventListener; // linkedom 第一次读到它时才建好事件对象
  Object.assign(page.window, {
    innerWidth: 1280, innerHeight: 800, elementsFromPoint: () => [], getSelection: () => null,
    addEventListener: (type, f) => heard.set(type, f), removeEventListener: (type, f) => { if (heard.get(type) === f) heard.delete(type); },
  });
  page.document.elementsFromPoint = () => [];
  page.window.HTMLElement.prototype.getBoundingClientRect = function rect() {
    const [left, top] = [parseFloat(this.style.left) || 1212, parseFloat(this.style.top) || 732];
    return { left, top, right: left + 44, bottom: top + 44, width: 44, height: 44 };
  };
  const ui = FloatingBall.mount();
  await flush();
  const card = ui.card.root;
  return {
    ...page, ui, card, heard, spot: ui.root.querySelector('.spot'),
    say: () => (card.hidden ? '' : card.textContent), tone: () => (card.hidden ? '' : card.dataset.tone), live: () => ui.card.live.textContent,
    press: async (el, type = 'click') => { const e = new page.window.Event(type, { bubbles: true, cancelable: true }); el.dispatchEvent(e); await flush(); return e; },
    button: (text) => [...card.querySelectorAll('.does button')].find((b) => b.textContent === text),
  };
}
const at = (page) => [page.spot.style.left || '', page.spot.style.top || ''];

await test('点一下就导出：先说在保存，再说文件名，读屏也听得到', async () => {
  let finish;
  const page = await open({ save: () => new Promise((resolve) => { finish = resolve; }) });
  await page.press(page.ui.ball);
  assert.equal(page.tone(), 'working');
  assert.equal(page.ui.ball.getAttribute('aria-busy'), 'true');
  await page.press(page.ui.ball); // 导出中再点没有用
  finish({ success: true, filename: '标题.md' });
  await flush();
  assert.equal(page.tone(), 'good');
  assert.match(page.say(), /已保存.*标题\.md/);
  assert.match(page.live(), /已保存/);
  assert.ok(!page.ui.ball.hasAttribute('aria-busy'));
});

await test('右键复制整页，不弹浏览器菜单；悬停出来的按钮也能复制', async () => {
  const page = await open();
  const original = ArticleExporter.exportMarkdown;
  ArticleExporter.exportMarkdown = async () => ({ success: true, data: { content: '# 全文' } });
  const event = await page.press(page.ui.ball, 'contextmenu');
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(page.written, ['# 全文']);
  assert.match(page.say(), /已复制/);
  await page.press(page.ui.root.querySelector('[data-act="copy"]'));
  assert.equal(page.written.length, 2);
  ArticleExporter.exportMarkdown = original;
});

await test('问 AI：指一下就列出问题，点一个就复制好并打开网站；只取到一部分时先说缺什么', async () => {
  const sent = [];
  const page = await open({ save: async (m) => { sent.push(m); return { ok: true }; } });
  const original = ArticleExporter.exportMarkdown;
  const panel = page.ui.root.querySelector('.panel');
  const pointAtAsk = async () => { page.ui.root.querySelector('[data-act="ask"]').dispatchEvent(new page.window.Event('mouseenter')); await wait(150); };
  try {
    ArticleExporter.exportMarkdown = async () => ({ success: true, data: { content: '# 标题\n\n全文在这里' } });
    assert.equal(panel.hidden, true);
    await pointAtAsk();
    assert.equal(panel.hidden, false);
    assert.deepEqual([...panel.querySelectorAll('[data-ask]')].map((b) => b.dataset.ask), ['plain', 'doubt']);
    await page.press(panel.querySelector('[data-ask="doubt"]'));
    assert.equal(panel.hidden, true);
    assert.match(page.written.at(-1), /哪些说法可能是错的[\s\S]*全文在这里/);
    assert.deepEqual(sent.map((m) => [m.action, m.site]), [['openAiSite', 'deepseek']]);
    assert.equal(page.tone(), 'good');
    assert.match(page.say(), /已复制.*DeepSeek/);

    ArticleExporter.exportMarkdown = async () => ({ success: true, data: { content: '# 标题\n\n半篇', partial: { exported: 3, total: 9, reason: 'login_required' } } });
    page.ui.hide();
    await pointAtAsk();
    await page.press(panel.querySelector('[data-ask="plain"]'));
    assert.equal(page.tone(), 'warn');
    assert.match(page.say(), /不完整.*3\/9/);
    assert.equal(sent.length, 1); // 还没打开
    await page.press(page.button('仍然打开 DeepSeek'));
    assert.equal(sent.length, 2);

    ArticleExporter.exportMarkdown = async () => ({ success: false, error: 'x', reason: 'not_loaded' });
    page.ui.hide();
    await pointAtAsk();
    const quiet = console.error;
    console.error = () => {};
    await page.press(panel.querySelector('[data-ask="plain"]'));
    console.error = quiet;
    assert.equal(sent.length, 2); // 没复制成就不打开
    assert.equal(page.tone(), 'bad');
  } finally { ArticleExporter.exportMarkdown = original; }
});

await test('一页页读的页面：提问前写明读多少条，复制、保存时写明取到第几条', async () => {
  let finish;
  const page = await open({ save: () => new Promise((resolve) => { finish = resolve; }) });
  const detect = PageDetector.detectPageType;
  const { exportMultipleAnswers, getPageDeclaredAnswerCount } = QuestionExporter;
  try {
    PageDetector.detectPageType = () => 'question';
    QuestionExporter.getPageDeclaredAnswerCount = () => 61;
    let step; let read;
    QuestionExporter.exportMultipleAnswers = (_images, _options, onProgress) => new Promise((resolve) => { step = onProgress; read = resolve; });
    page.ui.root.querySelector('[data-act="ask"]').dispatchEvent(new page.window.Event('mouseenter')); await wait(150);
    assert.equal(page.ui.root.getElementById('ask-scope').textContent, '前 20 条回答，共 61 条');
    await page.press(page.ui.root.querySelector('[data-act="copy"]'));
    step({ stage: 'items', done: 0, total: 20, limit: 20, known: 61, answers: true });
    assert.match(page.say(), /正在读前 20 条回答/);
    step({ stage: 'items', done: 10, total: 20, limit: 20, known: 61, answers: true });
    assert.match(page.say(), /已取到 10\/20 条/);
    assert.equal(page.card.querySelector('.meter').getAttribute('aria-valuenow'), '50');
    assert.ok(page.card.querySelector('.cancel'));
    read({ success: true, data: { content: '# 全' } });
    await flush();
    assert.equal(page.tone(), 'good');
    FloatingBall.showReading({ stage: 'items', done: 5, total: 20 }); // 弹窗发起的导出不在球上显示
    assert.equal(page.tone(), 'good');
    await page.press(page.ui.ball);
    FloatingBall.showReading({ stage: 'items', done: 15, total: 20 });
    assert.match(page.say(), /已取到 15\/20 条/);
    finish({ success: true, filename: 'q.md' });
    await flush();
    assert.equal(page.tone(), 'good');
  } finally { PageDetector.detectPageType = detect; Object.assign(QuestionExporter, { exportMultipleAnswers, getPageDeclaredAnswerCount }); }
});

await test('后台的内部错误不给用户看；失败留着，能重试', async () => {
  let reply = { success: false, code: 'failed', error: 'TypeError: 无法解析内容' };
  const page = await open({ save: () => reply });
  await page.press(page.ui.ball);
  assert.equal(page.tone(), 'bad');
  assert.match(page.say(), /导出失败.*刷新知乎页面后重试/);
  assert.doesNotMatch(page.say() + page.live() + page.ui.ball.getAttribute('aria-label'), /TypeError|无法解析/);
  assert.match(page.ui.ball.getAttribute('aria-label'), /重试/);
  reply = { success: true, filename: 'b.md' };
  await page.press(page.button('重试'));
  assert.equal(page.tone(), 'good');
});

await test('各种失败说原因；没有新内容、暂停和等选位置不算故障', async () => {
  for (const [res, tone, text] of [
    [{ code: 'security_check' }, 'bad', /限流或需要验证/], [{ code: 'login_required' }, 'bad', /登录/], [{ code: 'network' }, 'bad', /没连上知乎/],
    [{ code: 'no_new_items' }, 'warn', /没有新内容/], [{ code: 'paused', done: 12, reason: 'network' }, 'warn', /停在第 12 条/],
  ]) {
    const page = await open({ save: { success: false, ...res } });
    await page.press(page.ui.ball);
    assert.equal(page.tone(), tone, res.code);
    assert.match(page.say(), text, res.code);
    assert.equal(Boolean(page.button('重试')), tone === 'bad', `${res.code} 的重试`);
  }
});

await test('部分导出、到上限和图片没下全都说清楚', async () => {
  let page = await open({ save: { success: true, filename: 'q.md', partial: { exported: 12, total: 20, failedPage: 2, reason: 'network' }, failedImages: 1, keptImages: 2 } });
  await page.press(page.ui.ball);
  assert.equal(page.tone(), 'warn');
  assert.match(page.say(), /已导出 12\/20 条，8 条未能加载/);
  assert.match(page.say(), /中途连不上知乎。检查网络/);
  assert.match(page.say(), /1 张图片未能下载，2 张不支持保存/);
  assert.doesNotMatch(page.live(), /失败/);
  page = await open({ save: { success: true, filename: 'q.md', truncated: { exported: 20 } } });
  await page.press(page.ui.ball);
  assert.match(page.say(), /已保存前 20 条/);
});

await test('没有选中内容：说怎么做', async () => {
  const page = await open();
  assert.equal(await FloatingBall.copySelection({ toString: () => '', rangeCount: 0, isCollapsed: true }), false);
  assert.match(page.say(), /没有选中内容/);
});

await test('记住的位置：夹在视口里，坏数据当没有，窗口变小跟着挪', async () => {
  for (const [position, want] of [[{ x: 400, y: 300 }, ['400px', '300px']], [{ x: '300', y: '200' }, ['300px', '200px']]]) assert.deepEqual(at(await open({ position })), want);
  for (const position of [{ x: -12, y: -12 }, { x: 9999, y: 9999 }]) {
    const [x, y] = at(await open({ position })).map(parseFloat);
    assert.ok(x >= 0 && x <= 1280 - 44 && y >= 0 && y <= 800 - 44, `${x},${y}`);
  }
  for (const position of [{}, { x: 'abc', y: null }, { x: 100, y: Infinity }, { x: '', y: 5 }, { x: 100 }, { x: '0x10', y: '100' }]) assert.deepEqual(at(await open({ position })), ['', ''], JSON.stringify(position));
  const page = await open({ position: { x: 1200, y: 700 } });
  Object.defineProperty(page.document.documentElement, 'clientWidth', { configurable: true, get: () => 585 }); // 不压在滚动条下
  Object.assign(page.window, { innerWidth: 600, innerHeight: 400 });
  page.heard.get('resize')();
  assert.ok(parseFloat(at(page)[0]) <= 585 - 44 && parseFloat(at(page)[1]) <= 400 - 44);
});

await test('拖动：靠边吸住、记住位置，松手不算点击；抖一下仍算点击', async () => {
  let saves = 0;
  const page = await open({ save: () => { saves += 1; return { success: true, filename: 'a.md' }; } });
  const down = () => page.ui.ball.dispatchEvent(Object.assign(new page.window.Event('pointerdown'), { button: 0, clientX: 1230, clientY: 750, pointerId: 1 }));
  down();
  page.heard.get('pointermove')({ clientX: 1229, clientY: 751 });
  page.heard.get('pointerup')();
  await page.press(page.ui.ball);
  assert.equal(saves, 1);
  down();
  page.heard.get('pointermove')({ clientX: 30, clientY: 320 });
  page.heard.get('pointerup')();
  page.ui.ball.dispatchEvent(new page.window.Event('click'));
  await wait(5);
  assert.equal(saves, 1, '拖完那一下不是点击');
  const { floatingBallPosition: saved } = page.local.data;
  assert.ok(saved.x >= 0 && saved.x < 12 && saved.y > 200, JSON.stringify(saved));
  assert.ok(!page.heard.has('pointermove'));
});

await test('鼠标按下不抢焦点：点完球再按空格是翻页，不是再存一次', async () => {
  const page = await open();
  assert.equal((await page.press(page.ui.ball, 'mousedown')).defaultPrevented, true);
  assert.equal((await page.press(page.ui.root.querySelector('[data-act="copy"]'), 'mousedown')).defaultPrevented, true);
  assert.equal((await page.press(page.card, 'mousedown')).defaultPrevented, false, '卡片上的文件名还能选中');
});

await test('隐藏：马上不见，能撤销；关掉以后快捷键仍然有反馈', async () => {
  const page = await open();
  await page.press(page.ui.root.querySelector('[data-act="hide"]'));
  assert.equal(page.sync.data.showFloatingBall, false);
  assert.equal(page.spot.hidden, true);
  await page.press(page.button('恢复'));
  assert.equal(page.sync.data.showFloatingBall, true);
  assert.equal(page.spot.hidden, false);
  FloatingBall.setWanted(false);
  await FloatingBall.save();
  assert.equal(page.spot.hidden, true);
  assert.equal(page.tone(), 'good');
});

await test('反复进出页面只有一个球；没有正文的页面不放', async () => {
  const page = await open();
  const saved = [PageDetector.isValidArticlePage, PageDetector.hasContent];
  PageDetector.isValidArticlePage = () => true;
  PageDetector.hasContent = () => true;
  for (let i = 0; i < 3; i++) { FloatingBall.init(); await flush(); }
  assert.equal(page.document.querySelectorAll('to-md-button').length, 1);
  PageDetector.isValidArticlePage = () => false;
  FloatingBall.init();
  assert.equal(page.document.querySelectorAll('to-md-button').length, 0);
  [PageDetector.isValidArticlePage, PageDetector.hasContent] = saved;
});

await test('导出中途换到不能导出的页面：球收起，结果照说；换回来不会再导一次', async () => {
  let finish;
  let saves = 0;
  const page = await open({ save: () => { saves += 1; return new Promise((resolve) => { finish = resolve; }); } });
  const saved = [PageDetector.isValidArticlePage, PageDetector.hasContent];
  PageDetector.hasContent = () => true;
  const go = async (valid) => { PageDetector.isValidArticlePage = () => valid; page.ui.leavePage(); FloatingBall.init(); await flush(); };
  await page.press(page.ui.ball);
  await go(false);
  assert.equal(page.spot.hidden, true);
  await go(true);
  assert.equal(page.spot.hidden, false);
  await page.press(page.ui.ball);
  assert.equal(saves, 1);
  await go(false);
  finish({ success: true, filename: 'q.md', partial: { exported: 12, total: 20 } });
  await flush();
  assert.equal(page.tone(), 'warn');
  assert.match(page.say(), /12\/20.*q\.md/);
  assert.equal(page.spot.hidden, true);
  FloatingBall.init(); // 新页面的正文还没出来，又查了一次
  await flush();
  assert.match(page.say(), /12\/20.*q\.md/, '结果不能跟着球一起消失');
  [PageDetector.isValidArticlePage, PageDetector.hasContent] = saved;
});

await test('不能导出的页面上复制选中内容：只说结果，不冒出球', async () => {
  const page = await open({ url: 'https://www.zhihu.com/settings/account' });
  FloatingBall.remove();
  await FloatingBall.copySelection({ toString: () => '', rangeCount: 0, isCollapsed: true });
  const { root } = page.document.querySelector('to-md-button').pageButton;
  assert.equal(root.querySelector('.spot').hidden, true);
  assert.match(root.querySelector('.card').textContent, /没有选中内容/);
});

await test('Esc 收起结果；英文界面里没有中文', async () => {
  for (const save of [{ success: true, filename: 'a.md', failedImages: 1 }, { success: false, code: 'failed', error: '无法解析内容' }, { success: false, code: 'login_required' }, { success: true, filename: 'a.md', partial: { exported: 1, total: 3 } }]) {
    const page = await open({ lang: 'en', save });
    await page.press(page.ui.ball);
    const names = [...page.ui.root.querySelectorAll('button')].map((b) => `${b.title} ${b.getAttribute('aria-label')} ${b.textContent}`).join(' ');
    assert.ok(!CJK.test(page.say() + page.live() + names), page.say() + names);
    page.ui.root.dispatchEvent(Object.assign(new page.window.Event('keydown', { bubbles: true }), { key: 'Escape' }));
    assert.equal(page.say(), '');
  }
});

await test('选中一段再问：带上它所在的那条回答、作者和链接，不带别的回答；跨了几条就只带标题', async () => {
  const page = await open();
  const answer = (n) => `<div class="AnswerItem"><span class="AuthorInfo-name">作者${n}</span><div class="RichText"><p>第${n}条的第一段</p><p>第${n}条的第二段</p></div><div class="ContentItem-time"><a href="http://www.zhihu.com/question/1/answer/${n}">发布于</a></div></div>`;
  const box = page.document.createElement('div');
  box.append(...[1, 2].map((n) => new page.window.DOMParser().parseFromString(`<html><body>${answer(n)}</body></html>`, 'text/html').querySelector('.AnswerItem')));
  page.document.body.append(box);
  const around = aroundSelection({ node: box.querySelectorAll('p')[2] });
  assert.equal(around.section.whole, true);
  assert.match(around.section.text, /^第2条的第一段\n\n第2条的第二段$/);
  assert.equal(around.by, '作者2');
  assert.equal(around.url, 'https://www.zhihu.com/question/1/answer/2');
  assert.equal(aroundSelection({ node: box }).section, undefined);
});

for (const file of ['lib/safe-dom.js', 'lib/page-ui.js', 'lib/ui-dom.js', 'lib/popup-app.js', 'lib/settings-app.js', 'content/modules/floating-ball.js', 'content/modules/exporters/question.js', 'content/modules/exporters/article.js', 'popup/popup.js']) {
  assert.doesNotMatch(read(file), /\.innerHTML\s*=(?!=)|insertAdjacentHTML/, `${file} 不用 innerHTML`);
}
FloatingBall.remove();
console.log('ball tests passed');
process.exit(0);
