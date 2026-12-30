// 设置页：改了就存、关页面也存、条数和文件夹的校验、语言、重置只动该动的
import assert from 'node:assert/strict';
import { CJK, flush, openPage, read, test, wait } from './lib/page.js';

const { getMessage, readLocale, uiLanguage } = await import('../lib/locale.js');
let n = 0;
async function open({ hash = '', messages = {}, ...options } = {}) {
  const page = openPage(read('options/options.html'), { url: `https://ext.test/options.html${hash}`, ...options, chrome: { runtime: { getURL: (p) => p, sendMessage: async (m) => messages[m.action] || {} } } });
  globalThis.fetch = async (file) => ({ json: async () => JSON.parse(read(file)) });
  await import(`../options/options.js?t${n++}`);
  for (let i = 0; i < 100 && !page.$('row-language'); i++) await wait(5);
  await flush();
  const { $, window, document } = page;
  const change = async (id, value) => {
    const el = typeof id === 'string' ? $(id) : id;
    if (typeof value === 'boolean') el.checked = value; else if (el.type === 'radio') el.checked = true; else el.value = value;
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
    await wait(5);
  };
  const type = async (id, value, inputType = 'insertText') => { $(id).value = value; $(id).dispatchEvent(Object.assign(new window.Event('input', { bubbles: true }), { inputType })); await flush(); };
  const leave = async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new window.Event('visibilitychange'));
    await flush();
  };
  return { ...page, change, type, leave, active: () => [...document.querySelectorAll('[data-panel]')].filter((p) => !p.hidden).map((p) => p.dataset.panel) };
}

await test('每项设置都在', async () => {
  const ui = await open();
  for (const id of ['saveImages', 'includeComments', 'maxComments', 'maxAnswerCount', 'minVoteCount', 'splitCollectionExport', 'showFloatingBall', 'imageDir', 'obsidianVault', 'obsidianFolder', 'filenameTemplate', 'customTags', 'reset-settings', 'destination']) assert.ok(ui.$(id), id);
  for (const id of ['language', 'themePreference', 'frontMatterStyle']) assert.ok(ui.$(`row-${id}`), id);
  assert.match(ui.document.body.textContent, /右键复制/);
});

await test('改了就存，并在旁边说已保存；存不进去就说没有保存', async () => {
  const ui = await open();
  await ui.change('showFloatingBall', false);
  await ui.change('saveImages', true);
  assert.equal(ui.sync.data.showFloatingBall, false);
  assert.equal(ui.sync.data.downloadImages, true);
  assert.match(ui.text('save-state'), /已保存/);
  ui.sync.set = async () => { throw new Error('quota'); };
  await ui.change('splitCollectionExport', true);
  assert.doesNotMatch(ui.text('save-state'), /已保存/);
});

await test('还在输入就关掉标签页，也会存；存过的不重复存', async () => {
  for (const [id, value, stored] of [['obsidianVault', '我的笔记', '我的笔记'], ['customTags', '阅读', '阅读'], ['maxAnswerCount', '50', 50], ['imageDir', '配图', '配图']]) {
    const ui = await open();
    await ui.type(id, value);
    assert.equal(ui.sync.writes.length, 0, `${id}：还在输入时不保存`);
    await ui.leave();
    assert.equal(ui.sync.data[id], stored, id);
  }
  const ui = await open();
  await ui.type('customTags', '已保存');
  await ui.change('customTags', '已保存');
  await ui.leave();
  assert.equal(ui.sync.writes.length, 1);
});

await test('粘贴进来马上存，不改写输入框', async () => {
  const ui = await open();
  await ui.type('obsidianVault', 'Pasted', 'insertFromPaste');
  assert.equal(ui.sync.data.obsidianVault, 'Pasted');
  await ui.type('obsidianVault', 'My ', 'insertFromPaste'); // 以空格结尾：后面还要接着打，先不存也不改
  assert.equal(ui.$('obsidianVault').value, 'My ');
  await ui.type('obsidianVault', 'My Vault');
  await ui.leave();
  assert.equal(ui.sync.data.obsidianVault, 'My Vault');
});

await test('最多导出条数：超过上限和负数会改回来，并说明', async () => {
  const ui = await open({ sync: { maxAnswerCount: 9999 } });
  assert.equal(String(ui.$('maxAnswerCount').value), '1000', '旧的大值显示时截到 1000');
  for (const [raw, stored, note] of [['999', 999, ''], ['1000', 1000, ''], ['1001', 1000, '超过上限，已保存为 1000'], ['0', 0, ''], ['-5', 1, '需为 0 或正整数，已保存为 1'], ['', 20, ''], ['12.7', 12, '']]) {
    await ui.change('maxAnswerCount', raw);
    assert.equal(ui.sync.data.maxAnswerCount, stored, `输入 ${raw}`);
    assert.equal(String(ui.$('maxAnswerCount').value), String(stored), `回填 ${raw}`);
    assert.equal(ui.$('note-maxAnswerCount').textContent, note, `提示 ${raw}`);
  }
});

await test('图片文件夹写错：说原因，不存', async () => {
  const ui = await open({ sync: { imageDir: 'assets' } });
  for (const [raw, text] of [['a/b', /只能用/], ['.x', /不能以点/], ['con', /保留名/], ['x'.repeat(33), /32/]]) {
    await ui.change('imageDir', raw);
    assert.equal(ui.sync.data.imageDir, 'assets', raw);
    assert.match(ui.$('note-imageDir').textContent, text);
  }
  await ui.change('imageDir', '');
  assert.equal(ui.sync.data.imageDir, 'images');
});

await test('链接指到某一栏就打开它：#save、#mcp', async () => {
  const save = (await open({ hash: '#save' })).active();
  const mcp = (await open({ hash: '#mcp' })).active();
  assert.equal(save.length, 1);
  assert.equal(mcp.length, 1);
  assert.notDeepEqual(save, mcp);
});

await test('评论关掉时不问要几条', async () => {
  const ui = await open();
  const usable = () => !ui.$('maxComments').disabled;
  assert.equal(usable(), false);
  await ui.change('includeComments', true);
  assert.equal(usable(), true);
});

await test('选 English 就用英文，没有中文残留；重置后回到跟随浏览器，保存去处、密钥和记录都留着', async () => {
  const kept = { mcpToken: 'fixture-token', recentExports: [{ title: 'x' }], zhihuMdSyncLedger: { a: 1 } };
  const sync = { language: 'en', obsidianVault: 'Notes', obsidianFolder: 'Zhihu', downloadImages: true, maxAnswerCount: 50, customTags: 'ai', filenameTemplate: '{date}-{title}' };
  const { applyLanguage } = await import('../lib/locale.js');
  openPage('<html><body></body></html>');
  globalThis.fetch = async (file) => ({ json: async () => JSON.parse(read(file)) });
  await applyLanguage('en', { runtime: { getURL: (p) => p } });
  const { localeMessages } = globalThis.chrome.storage.local.data;
  const ui = await open({ sync: { ...sync }, local: { ...kept, localeMessages } });
  assert.equal(uiLanguage(), 'en');
  assert.equal(getMessage('popPartialText', [3, 10, 7]), "3/10 items exported, 7 couldn't load");
  const text = [...ui.document.querySelectorAll('[data-panel]')].map((p) => { const copy = p.cloneNode(true); copy.querySelectorAll('code, .preview, pre, input, #row-language, .file').forEach((x) => x.remove()); return copy.textContent; }).join('\n');
  assert.ok(!CJK.test(text), text.match(/.{0,30}\p{Script=Han}.{0,30}/u)?.[0]);
  await ui.click('reset-settings');
  assert.equal(ui.sync.data.maxAnswerCount, 50, '确认之前什么都不改');
  const dialog = ui.document.querySelector('dialog[open]');
  await ui.click([...dialog.querySelectorAll('button')].at(-1));
  await wait(20);
  assert.deepEqual(ui.sync.data, { obsidianVault: 'Notes', obsidianFolder: 'Zhihu', downloadImages: true });
  for (const [key, value] of Object.entries(kept)) assert.deepEqual(ui.local.data[key], value, key);
  await readLocale();
  assert.equal(uiLanguage(), 'zh-CN');
});

console.log('settings page tests passed');
process.exit(0);
