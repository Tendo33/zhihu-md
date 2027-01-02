// 弹窗从打开到出结果的整条路：认页面、保存、复制、条数、暂停和继续、失败后的下一步、最近导出
import assert from 'node:assert/strict';
import { createJobRunner } from '../lib/export-jobs.js';
import { CJK, flush, openPage, read, test, wait } from './lib/page.js';

const html = read('popup/popup.html');
const QUESTION = 'https://www.zhihu.com/question/1';
const COLLECTION = 'https://www.zhihu.com/collection/9';
const page = (data) => ({ success: true, data: { title: '标题', author: '作者', ...data } });
let n = 0;

async function open({ info = page(), save = { success: true, filename: 'a.md', downloadId: 9 }, body = { success: true, data: { content: '# 正文', filename: 'a.md' } }, first, ...options } = {}) {
  const asked = [];
  const ui = openPage(html, {
    ...options,
    chrome: {
      ...options.chrome,
      tabs: {
        sendMessage: async (_id, message) => {
          if (message.action === 'getArticleInfo') return typeof info === 'function' ? info() : info;
          if (message.action === 'collectionPage') return first || { success: false };
          asked.push(message);
          return typeof body === 'function' ? body(message) : body;
        },
        ...options.chrome?.tabs,
      },
      runtime: {
        sendMessage: async (message) => {
          if (message.action === 'mcpGetStatus') return { success: true, status: { state: 'disabled' } };
          if (message.action !== 'exportPage' && message.action !== 'pauseExport') return {};
          asked.push(message);
          return typeof save === 'function' ? save(message) : save;
        },
      },
    },
  });
  await import(`../popup/popup.js?t${n++}`);
  await flush();
  return { ...ui, asked, exports: () => asked.filter((m) => m.action === 'exportPage') };
}
const label = (ui) => ui.$('save').querySelector('.label').textContent;
const usable = (ui, id) => Boolean(ui.$(id)) && !ui.$(id).closest('[hidden]');

await test('文章页：标题、作者、类型和一个主按钮；次要操作都在，快捷键写在按钮上', async () => {
  const ui = await open();
  assert.match(ui.text('note'), /标题/);
  assert.match(ui.text('facts'), /作者.*专栏文章/);
  assert.equal(ui.$('title').getAttribute('title'), '标题', '长标题能看到全文');
  for (const id of ['copy', 'preview', 'settings', 'change']) assert.ok(usable(ui, id), id);
  assert.ok(!usable(ui, 'images'), '偶尔才用的收在「更多」里');
  assert.match(ui.text('more'), /更多/);
  assert.match(ui.text('more'), /图片/, '不点开也知道里面有什么');
  await ui.click('more');
  assert.equal(ui.$('more').getAttribute('aria-expanded'), 'true');
  for (const id of ['images', 'comments', 'obsidian', 'version']) assert.ok(usable(ui, id), id);
  for (const id of ['new-only', 'split', 'limit']) assert.ok(!usable(ui, id), `${id} 只在收藏夹、专栏或问题页`);
  assert.match(ui.$('save').querySelector('kbd').textContent, /Alt\+Shift\+K/);
  assert.match(ui.text('shortcut'), /右键/);
});

await test('保存：一次点击，结果就在按钮的位置，带文件名；能打开、能再来一次', async () => {
  const ui = await open();
  await ui.click('save');
  assert.equal(ui.exports().length, 1);
  assert.equal(ui.exports()[0].target, 'download');
  assert.match(ui.text('outcome'), /已保存/);
  assert.match(ui.text('outcome'), /a\.md/);
  assert.ok(ui.$('outcome').className.includes('is-good'));
  await ui.click('open');
  assert.deepEqual(ui.seen.shown, [9]);
  await ui.click('again');
  assert.equal(ui.exports().length, 2);
});

await test('没有下载编号就不给「打开」', async () => {
  const ui = await open({ save: { success: true, filename: 'q.md' } });
  await ui.click('save');
  assert.ok(!usable(ui, 'open'));
});

await test('部分导出：提醒语气，不说已保存；写清多少条、为什么断、怎么补、图片怎样', async () => {
  const ui = await open({ url: QUESTION, save: { success: true, filename: 'q.md', downloadId: 9, partial: { exported: 43, total: 100, failedPage: 3, reason: 'security_check' }, failedImages: 1, keptImages: 2 } });
  await ui.click('save');
  const text = ui.text('outcome');
  assert.ok(ui.$('outcome').className.includes('is-warn'));
  assert.equal(ui.$('outcome').getAttribute('role'), 'status');
  assert.match(text, /已导出 43\/100 条，57 条未能加载/);
  assert.match(text, /知乎限制了访问。在知乎页面完成验证，或等几分钟，再导出一次/);
  assert.match(text, /1 张图片未能下载，2 张不支持保存，均已保留在线链接/);
  assert.equal(ui.text('again'), '重新取内容，另存一份');
  assert.ok(usable(ui, 'open'));
});

await test('图片：没下全是提醒；只是格式不支持，仍算成功但说明原因', async () => {
  let ui = await open({ save: { success: true, filename: 'a.zip', failedImages: 3 } });
  await ui.click('save');
  assert.ok(ui.$('outcome').className.includes('is-warn'));
  assert.match(ui.text('outcome'), /3 张图片未能下载，已保留在线链接/);
  ui = await open({ save: { success: true, filename: 'a.zip', keptImages: 2 } });
  await ui.click('save');
  assert.ok(ui.$('outcome').className.includes('is-good'));
  assert.match(ui.text('outcome'), /2 张图片保留为在线链接。图片格式或来源不支持保存到本地/);
  assert.equal(ui.text('again'), '再存一份（不覆盖）'); // 再取也还是存不了
});

await test('到了条数上限：说导出了多少、怎样拿到更多，不当成失败', async () => {
  const ui = await open({ url: 'https://www.zhihu.com/', save: { success: true, filename: 'h.md', truncated: { exported: 20, limit: 20 } } });
  await ui.click('save');
  assert.match(ui.text('outcome'), /已导出前 20 条/);
  assert.match(ui.text('outcome'), /调高上限/);
  assert.equal(ui.text('problem'), null);
});

await test('问 AI：回答一条不少，问题在最前面；没取全时先说清楚，不直接跳走', async () => {
  const content = '# 问题\n\n## 甲\n\n**作者**: 甲\n\n一\n\n## 乙\n\n**作者**: 乙\n\n二\n';
  const created = [];
  const chrome = { tabs: { create: async (tab) => { created.push(tab.url); } } };
  const ask = (ui) => ui.click(ui.document.querySelector('[data-ask="views"]'));
  let ui = await open({ url: QUESTION, chrome, body: { success: true, data: { content, filename: 'q.md' } } });
  await ask(ui);
  assert.match(ui.written.at(-1), /^这些回答的分歧在哪？.*\n\n---\n\n# 问题[\s\S]*一[\s\S]*二/);
  assert.deepEqual(created, ['https://chat.deepseek.com/']);
  ui = await open({ url: QUESTION, chrome, body: { success: true, data: { content, filename: 'q.md', partial: { exported: 2, total: 9, reason: 'security_check' } } } });
  await ask(ui);
  assert.equal(created.length, 1);
  assert.match(ui.text('problem'), /已复制，但不完整.*2\/9 条/);
  await ui.click('copy'); // 直接复制也一样要说
  assert.match(ui.text('problem'), /2\/9 条/);
});

await test('预览按钮按页面说话：问题挑回答，收藏夹挑条目，文章和单个回答挑章节', async () => {
  for (const [url, label] of [[QUESTION, '先看内容，挑回答'], ['https://www.zhihu.com/collection/9', '先看内容，挑条目'], ['https://www.zhihu.com/question/1/answer/2', '先看内容，挑章节'], ['https://zhuanlan.zhihu.com/p/3', '先看内容，挑章节']]) {
    const ui = await open({ url });
    assert.equal(ui.text('preview'), label, url);
  }
});

await test('页面上选中了一段：打开就只问这段，文字向页面要，不取全文；能改回全文', async () => {
  const ui = await open({ body: (m) => (m.action !== 'selectedPassage' ? { success: true, data: { content: '# 标题\n\n全文', filename: 'a.md' } } : m.question ? { text: `${m.question}\n\n> 选中的话`, more: '' } : { text: '选中的话', kind: 'passage' }) });
  assert.equal(ui.text('ask-quote'), '选中的话');
  await ui.click(ui.document.querySelector('[data-ask="clear"]'));
  await flush();
  assert.match(ui.written.at(-1), /> 选中的话$/);
  assert.ok(!ui.asked.some((m) => m.action === 'exportMarkdown'));
  await ui.click('ask-whole');
  assert.ok(ui.document.querySelector('.ask-passage').hidden);
});

await test('连同打开的几篇一起问：写明作者，条数只管当前页，首页和收藏夹不算', async () => {
  const all = ['question/1', 'question/1/answer/2', 'question/1/answer/3?x=1', 'collection/9', 'hot'].map((p, i) => ({ id: i + 1, url: `https://www.zhihu.com/${p}`, title: '(3 条消息) 怎么看？ - 知乎', status: 'complete' }));
  const asked = [];
  const ui = await open({ url: QUESTION, chrome: { tabs: {
    query: async ({ active }) => (active ? all.slice(0, 1) : all), get: async (id) => all.find((x) => x.id === id),
    sendMessage: async (id, message) => {
      if (message.action === 'getArticleInfo') { if (id === 3) throw new Error('asleep'); return page({ title: '怎么看？', author: `作者${id}`, answerCount: 50 }); }
      if (message.action === 'exportMarkdown') asked.push([id, message.options?.maxAnswerCount]);
      return { success: true, data: { content: `# 怎么看？\n\n正文${id}`, filename: 'a.md' } };
    },
  } } });
  assert.match(ui.text('ask'), /带上另外 2 个标签页一起问看是哪些/);
  ui.$('together').checked = true;
  ui.$('together').dispatchEvent(new ui.window.Event('change'));
  await ui.click('ask-pick');
  assert.equal(ui.text('ask-with'), '怎么看？作者2 · 回答怎么看？回答');
  await ui.click(ui.document.querySelector('[data-ask="common"]'));
  await flush();
  assert.deepEqual(asked, [[1, 20], [2, undefined], [3, undefined]]);
  assert.match(ui.written.at(-1), /第 2 篇，共 3 篇：怎么看？（作者2） =====\n\n# 怎么看？\n\n正文2/);
});

await test('复制：写进剪贴板，按钮上告诉多少 token', async () => {
  const ui = await open();
  await ui.click('copy');
  assert.deepEqual(ui.written, ['# 正文']);
  assert.match(ui.text('copy'), /已复制 · 约 [\d.]+ (万)?字/);
});

await test('剪贴板被拒：再点只重写剪贴板，不重新取正文', async () => {
  const ui = await open();
  navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  await ui.click('copy');
  assert.match(ui.text('problem'), /没有复制成功/);
  let copied = '';
  navigator.clipboard.writeText = async (text) => { copied = text; };
  await ui.click('copy');
  assert.equal(copied, '# 正文');
  assert.equal(ui.asked.filter((m) => m.action === 'exportMarkdown').length, 1);
});

await test('填了 Obsidian 库名：主按钮直接送进 Obsidian，仍能改为下载', async () => {
  const ui = await open({ sync: { obsidianVault: 'Research' } });
  await ui.click('save');
  assert.deepEqual(ui.written, ['# 正文']);
  assert.equal(ui.seen.updated[0][1].url, 'obsidian://new?vault=Research&file=a&clipboard');
  await ui.click('download');
  assert.equal(ui.exports()[0].target, 'download');
});

await test('「更多」：开着的选项不点开也看得到；展开过的下次还展开，收起后不再展开', async () => {
  const on = await open({ sync: { includeComments: true, downloadImages: true } });
  assert.match(on.text('more'), /已开：图片、附带热评$/);
  const used = await open({ local: { popupMore: true } });
  assert.ok(usable(used, 'images'));
  await used.click('more');
  assert.ok(!usable(used, 'images'));
  assert.equal((await used.window.chrome.storage.local.get({ popupMore: null })).popupMore, false);
  const none = await open({ url: 'https://www.example.com/', local: { popupMore: true } });
  assert.ok(!usable(none, 'images') && !usable(none, 'more') && usable(none, 'version'));
});

await test('开关：改了就存，下次打开还在', async () => {
  const ui = await open({ sync: { includeComments: true } });
  assert.equal(ui.$('comments').checked, true);
  for (const [id, key, value] of [['comments', 'includeComments', false], ['obsidian', 'frontMatterStyle', 'obsidian'], ['images', 'downloadImages', true]]) {
    ui.$(id).checked = typeof value === 'boolean' ? value : true;
    ui.$(id).dispatchEvent(new ui.window.Event('change'));
    await flush();
    assert.equal(ui.sync.data[key], value, id);
  }
});

await test('问题页：临时改条数，「全部」一次选满；超过上限自动改回', async () => {
  const ui = await open({ url: QUESTION, info: page({ answerCount: 60 }), sync: { maxAnswerCount: 20 } });
  assert.equal(String(ui.$('limit').value), '20');
  assert.match(ui.text('limit-total'), /共 60 个回答/);
  await ui.click('limit-all');
  await ui.click('save');
  assert.equal(ui.exports()[0].options.limit, 60);
  ui.$('limit').value = '99999';
  ui.$('limit').dispatchEvent(new ui.window.Event('change'));
  assert.equal(String(ui.$('limit').value), '1000');
  assert.equal(ui.sync.data.maxAnswerCount, 20, '不改设置里的默认值');
});

await test('收藏夹：条数读得慢也能马上保存；读到后告诉共多少条、导过多少', async () => {
  const slow = { url: COLLECTION, first: new Promise(() => {}) };
  const early = await open(slow);
  await early.click('save');
  assert.equal(early.exports().length, 1);
  const ui = await open({ url: COLLECTION, first: { success: true, total: 88, meta: { source: 's' } } });
  assert.match(ui.text('limit-total'), /共 88 条/);
  for (const id of ['new-only', 'split']) assert.ok(usable(ui, id), id);
  ui.$('new-only').checked = true;
  ui.$('new-only').dispatchEvent(new ui.window.Event('change'));
  await flush();
  assert.equal(ui.sync.data.incrementalSync, true);
  assert.match(ui.$('limit').parentElement.textContent, /新增最多/);
});

await test('只导新增：没有新内容是提醒，不记成失败；没查完才是失败，能重试', async () => {
  let code = 'no_new_items';
  const ui = await open({ url: COLLECTION, save: () => ({ success: false, code }) });
  const idle = label(ui);
  await ui.click('save');
  assert.match(ui.text('problem'), /没有新内容/);
  assert.ok(ui.$('problem').className.includes('is-warn'));
  assert.equal(label(ui), idle);
  code = 'incomplete_check';
  await ui.click('save');
  assert.match(ui.text('problem'), /没能查完/);
  assert.ok(ui.$('problem').className.includes('is-bad'));
  assert.equal(label(ui), '重试');
});

await test('暂停：主按钮变成「继续」，也能先存已取到的，或重新开始', async () => {
  const ui = await open({ url: COLLECTION, save: { success: false, code: 'paused', done: 40, total: 300, reason: 'network', limit: 300 } });
  await ui.click('save');
  assert.equal(label(ui), '继续');
  assert.match(ui.text('problem'), /已暂停，取到 40\/300 条/);
  assert.match(ui.text('problem'), /网络断开了/);
  assert.equal(String(ui.$('limit').value), '300', '按暂停前选的条数继续');
  await ui.click('finish');
  assert.equal(ui.exports().at(-1).options.finish, true);
  await ui.click('restart');
  assert.equal(ui.exports().at(-1).options.restart, true);
  await ui.click('save');
  assert.ok(!ui.exports().at(-1).options.finish && !ui.exports().at(-1).options.restart);
});

await test('先存已取到的、重新开始都只算这一次：再存、重试时不再带上', async () => {
  let reply = { success: false, code: 'paused', done: 40, total: 300, reason: 'network', limit: 300 };
  const ui = await open({ url: COLLECTION, save: () => reply });
  await ui.click('save');
  reply = { success: true, filename: 'a.md' };
  await ui.click('finish');
  await ui.click('again');
  assert.equal(ui.exports().at(-1).options.finish, undefined);
  reply = { success: false, code: 'paused', done: 40, total: 300, reason: 'network', limit: 300 };
  await ui.click('again');
  reply = { success: false, code: 'network' };
  await ui.click('restart');
  assert.equal(ui.exports().at(-1).options.restart, true);
  await ui.click('save');
  assert.equal(ui.exports().at(-1).options.restart, undefined);
});

await test('失败：主按钮变成「重试」，重跑同一件事；成功后换成结果', async () => {
  let fail = true;
  const ui = await open({ save: () => (fail ? { success: false, code: 'network', error: '内部错误 TypeError' } : { success: true, filename: 'a.md' }) });
  await ui.click('save');
  assert.equal(label(ui), '重试');
  assert.equal(ui.$('problem').getAttribute('role'), 'alert');
  assert.match(ui.text('problem'), /没连上知乎/);
  assert.doesNotMatch(ui.text('problem'), /TypeError/, '内部错误不给用户看');
  assert.ok(usable(ui, 'diagnostics'));
  fail = false;
  await ui.click('save');
  assert.match(ui.text('outcome'), /a\.md/);
  assert.equal(ui.text('problem'), null);
});

await test('导出完再打开弹窗：后台记下的结果没有 success 字段，仍然是已保存', async () => {
  const after = async (url, result) => { // 和后台走同一段登记代码
    const local = {};
    const area = { get: async (key) => ({ [key]: local[key] }), set: async (values) => { Object.assign(local, values); } };
    await createJobRunner({ area }).run(url, { action: 'export' }, async () => result);
    return open({ url, local });
  };
  let ui = await after('https://zhuanlan.zhihu.com/p/1', { filename: 'a.md', downloadId: 3 });
  assert.match(ui.text('outcome'), /已保存.*a\.md/);
  assert.equal(ui.text('problem'), null);
  ui = await after(COLLECTION, { filename: 'b.md', partial: { exported: 12, total: 20 } });
  assert.match(ui.text('outcome'), /12.*20.*b\.md/);
});

await test('复制中点预览没有反应：弹窗一关，复制就断了', async () => {
  let finish;
  const ui = await open({ body: () => new Promise((resolve) => { finish = resolve; }) });
  await ui.click('copy');
  await ui.click('preview');
  assert.deepEqual(ui.seen.created, []);
  finish({ success: true, data: { content: '# 正文', filename: 'a.md' } });
  await flush();
  assert.deepEqual(ui.written, ['# 正文']);
  await ui.click('preview');
  assert.equal(ui.seen.created.length, 1);
});

await test('接着问同一个问题下的回答：回到上次那个标签页，只带问题；标签页关了就重新带上', async () => {
  const content = '# 问题\n\n## 甲\n\n**作者**: 甲\n\n一一一\n\n## 乙\n\n**作者**: 乙\n\n二二二\n';
  const went = [];
  const gone = new Set();
  const chrome = {
    tabs: { create: async (tab) => { went.push(tab.url); return { id: 50 + went.length, windowId: 1 }; }, get: async (id) => { if (gone.has(id)) throw new Error('gone'); return { id, windowId: 1, url: QUESTION, status: 'complete' }; }, update: async (id) => { went.push(id); return { id }; } },
  };
  const ui = await open({ url: QUESTION, chrome, body: { success: true, data: { content, filename: 'q.md' } } });
  const ask = async () => { await ui.click(ui.document.querySelector('[data-ask="views"]')); await wait(20); };
  await ask();
  assert.match(ui.written.at(-1), /一一一[\s\S]*二二二/);
  assert.ok(!JSON.stringify((await globalThis.chrome.storage.session.get('given')).given).includes('一一一'), '只记编号，不记内容');
  assert.match(ui.text('ask'), /接着上次的对话问/);
  await ask();
  assert.match(ui.written.at(-1), /^这些回答的分歧在哪？[\s\S]*接着问前面给过你的《标题》/);
  assert.doesNotMatch(ui.written.at(-1), /一一一|二二二/);
  assert.equal(went.filter((x) => typeof x === 'string').length, 1);
  went.filter((x) => typeof x === 'number').forEach((id) => gone.add(id));
  await ask();
  assert.match(ui.written.at(-1), /一一一[\s\S]*二二二/);
});

await test('安全验证：说在知乎页面完成验证后重试', async () => {
  const ui = await open({ save: { success: false, code: 'security_check' } });
  await ui.click('save');
  assert.match(ui.text('problem'), /完成验证后点「重试」/);
});

await test('知乎上没有这个页面：去首页搜索，不给刷新', async () => {
  const ui = await open({ info: () => ({ success: false, code: 'not_found', error: '知乎上没有这个页面：可能已被删除，或网址不对' }) });
  assert.match(ui.text('note'), /知乎上没有这个页面/);
  assert.equal(ui.$('home').getAttribute('href'), 'https://www.zhihu.com/');
  assert.ok(!ui.$('refresh'));
  assert.ok(ui.$('shortcut').hidden);
});

await test('安装前就开着的页面：给刷新按钮，加载完自动恢复', async () => {
  let stale = true;
  const ui = await open({ info: () => { if (stale) throw new Error('Receiving end does not exist'); return page(); } });
  assert.match(ui.text('note'), /刷新一次即可/);
  assert.ok(!usable(ui, 'save'));
  await ui.click('refresh');
  assert.equal(ui.seen.reloads, 1);
  stale = false;
  ui.seen.onUpdated(2, { status: 'complete' }, { id: 2 });
  await flush();
  assert.ok(!usable(ui, 'save'), '别的标签页加载完不算');
  ui.seen.onUpdated(1, { status: 'complete' }, { id: 1, url: 'https://zhuanlan.zhihu.com/p/1' });
  await flush();
  await wait(20);
  assert.ok(usable(ui, 'save'));
});

await test('不支持的页面：说在哪能用，不给没用的按钮，最近导出还在', async () => {
  const ui = await open({ url: 'https://example.com/', local: { recentExports: [{ ok: true, title: '成功的', ts: Date.now(), url: 'https://zhuanlan.zhihu.com/p/2' }, { ok: false, title: '失败的', ts: Date.now() }] } });
  assert.match(ui.text('note'), /这个页面不支持导出/);
  for (const id of ['save', 'copy', 'preview', 'options']) assert.ok(!usable(ui, id), id);
  assert.match(ui.text('recent'), /成功的/);
  assert.match(ui.text('recent'), /失败的/);
});

for (const [ua, url] of [['Chrome/130', 'chrome://extensions/shortcuts'], ['Chrome/130 Edg/130', 'edge://extensions/shortcuts'], ['Chrome/130 OPR/124', 'chrome://extensions/shortcuts'], ['Firefox/140', null]]) {
  await test(`快捷键没设（${ua}）`, async () => {
    const ui = await open({ userAgent: ua, chrome: { commands: { getAll: async () => [{ name: 'export-page' }] } } });
    await ui.click('more');
    if (!url) { assert.ok(!usable(ui, 'set-shortcut')); assert.match(ui.text('shortcut'), /附加组件/); return; }
    await ui.click('set-shortcut');
    assert.deepEqual(ui.seen.created, [url]);
  });
}

await test('复制和提问时写明取到了几条；别的标签页报的不算；下一次从头写起', async () => {
  let hear; let done;
  const slow = () => new Promise((r) => { done = () => r({ success: true, data: { content: '# 正文', filename: 'a.md' } }); });
  const ui = await open({ url: QUESTION, body: slow });
  const { onMessage } = globalThis.chrome.runtime;
  assert.ok(onMessage);
  hear = ui.seen.onMessage;
  const tell = (count, tab = 1) => { hear({ action: 'exportProgress', progress: { stage: 'items', done: count, total: 30 } }, { tab: { id: tab } }); };
  await ui.click('copy');
  tell(7, 2);
  assert.equal(ui.text('copy'), '正在复制…');
  tell(12);
  assert.equal(ui.text('copy'), '已取到 12/30 条');
  done();
  await flush();
  assert.match(ui.text('copy'), /已复制/);
  await ui.click(ui.document.querySelector('[data-ask]'));
  assert.doesNotMatch(ui.document.querySelector('.ask-hint').textContent, /12/);
  tell(20);
  assert.equal(ui.document.querySelector('.ask-hint').textContent, '已取到 20/30 条。关掉这个小窗会停下，问题会留着');
  done();
});

await test('提问那里写明问的是多少条：跟着条数走；全要时说全部；赞数门槛写在条数旁边；单篇不写', async () => {
  const said = (ui) => { const x = ui.$('ask-scope'); return x.hidden ? '' : x.textContent; };
  const ui = await open({ url: QUESTION, info: page({ answerCount: 61 }) });
  assert.equal(said(ui), '前 20 条');
  await ui.click('limit-all');
  assert.equal(said(ui), '全部 61 条');
  const liked = await open({ url: QUESTION, info: page({ answerCount: 61 }), sync: { minVoteCount: 100 } });
  assert.equal(liked.text('limit-total'), '共 61 条 · 100 赞以上');
  assert.equal(said(await open({ url: COLLECTION, first: { success: true, total: 88, meta: {} } })), '前 20 条');
  assert.equal(said(await open({ url: 'https://www.zhihu.com/' })), '前 20 条');
  assert.equal(said(await open({ url: 'https://zhuanlan.zhihu.com/p/3' })), '');
});

await test('还没取到一条时先说要读多少；导出过一次，条数框还是原来选的', async () => {
  let done;
  const ui = await open({ url: QUESTION, info: page({ answerCount: 61 }), body: () => new Promise((r) => { done = () => r({ success: true, data: { content: '# 正文', filename: 'a.md' } }); }) });
  await ui.click(ui.document.querySelector('[data-ask]'));
  ui.seen.onMessage({ action: 'exportProgress', progress: { stage: 'items', done: 0, total: 0, limit: 20, known: 61, min: 100, answers: true } }, { tab: { id: 1 } });
  assert.match(ui.document.querySelector('.is-asked').textContent, /正在读前 20 条 100 赞以上的回答/);
  assert.equal(ui.$('ask-scope').hidden, true);
  ui.seen.onMessage({ action: 'exportProgress', progress: { stage: 'items', done: 40, total: 0, limit: 20, known: 61, min: 100, answers: true } }, { tab: { id: 1 } });
  assert.match(ui.document.querySelector('.is-asked').textContent, /已看过 40 条，在挑 100 赞以上的/);
  done();
});

await test('英文界面里没有中文', async () => {
  const ui = await open({ lang: 'en', url: COLLECTION, info: page({ title: 'T', author: 'A' }), first: { success: true, total: 88, meta: {} }, save: { success: false, code: 'paused', done: 4, total: 30 } });
  assert.ok(!CJK.test(ui.document.body.textContent), ui.document.body.textContent);
  await ui.click('save');
  assert.ok(!CJK.test(ui.document.body.textContent), ui.document.body.textContent);
});

console.log('popup tests passed');
process.exit(0);
