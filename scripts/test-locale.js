// 界面语言：选了语言就用所选语言的条目，改回跟随浏览器就恢复；重置设置不动保存去处、密钥和记录
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const listeners = [];
function area(name, data) {
  const notify = (changes) => listeners.forEach((f) => f(changes, name));
  return {
    data,
    async get(keys) {
      if (typeof keys === 'string') return keys in data ? { [keys]: data[keys] } : {};
      if (Array.isArray(keys)) return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
      return { ...keys, ...Object.fromEntries(Object.keys(keys).filter((k) => k in data).map((k) => [k, data[k]])) };
    },
    async set(patch) { Object.assign(data, patch); notify(Object.fromEntries(Object.entries(patch).map(([k, newValue]) => [k, { newValue }]))); },
    async remove(keys) { for (const k of [keys].flat()) { delete data[k]; notify({ [k]: {} }); } },
  };
}
// options.js 用回调读写
const withCallback = (a) => ({ ...a, get: (k, cb) => { const p = a.get(k); return cb ? p.then(cb) : p; }, set: (v, cb) => { const p = a.set(v); return cb ? p.then(() => cb()) : p; } });

const sync = area('sync', { language: 'en', obsidianVault: 'Notes', obsidianFolder: 'Zhihu', downloadImages: true, maxAnswerCount: 50, customTags: 'ai', filenameTemplate: '{date}-{title}' });
const local = area('local', { mcpToken: 'secret-token-0123456789', recentExports: [{ title: 'x' }], zhihuMdSyncLedger: { a: 1 } });
const page = parseHTML(read('options/options.html').replace(/<script[\s\S]*?<\/script>/g, ''));
page.window.HTMLElement.prototype.showModal = function () { this.setAttribute('open', ''); };
page.window.HTMLElement.prototype.close = function () { this.removeAttribute('open'); };
globalThis.window = page.window;
globalThis.document = page.document;
globalThis.fetch = async (url) => ({ json: async () => JSON.parse(read(url)) });
globalThis.chrome = {
  i18n: { getUILanguage: () => 'zh-CN', getMessage: () => '' },
  runtime: { getURL: (p) => p, sendMessage: async () => ({}), getManifest: () => ({ version: '1' }) },
  storage: { sync: withCallback(sync), local: withCallback(local), onChanged: { addListener: (f) => listeners.push(f) } },
};

const { applyLanguage, getMessage, loadLocale, uiLanguage } = await import('../lib/locale.js');
const settle = () => new Promise((r) => setTimeout(r, 20));

await applyLanguage(sync.data.language);
await loadLocale();
assert.equal(uiLanguage(), 'en', '浏览器是中文，选了 English 就用英文');
assert.equal(getMessage('popPartialText', [3, 10, 7]), "3/10 items exported, 7 couldn't load", '占位符照常替换');

await import('../options/options.js?locale');
page.document.dispatchEvent(new page.window.Event('DOMContentLoaded'));
await settle();
const $ = (id) => page.document.getElementById(id);
assert.equal($('nav-save').textContent, 'Saving');
assert.equal($('maxAnswerCount').value, '50');

$('reset-settings').dispatchEvent(new page.window.Event('click'));
const buttons = $('reset-card').querySelectorAll('dialog button');
assert.equal(sync.data.maxAnswerCount, 50, '确认之前什么都不改');
buttons[1].dispatchEvent(new page.window.Event('click'));
await settle();
assert.deepEqual(sync.data, { obsidianVault: 'Notes', obsidianFolder: 'Zhihu', downloadImages: true }, '保存去处留着，其余恢复默认');
assert.deepEqual(Object.keys(local.data).sort(), ['mcpToken', 'recentExports', 'zhihuMdSyncLedger'], '密钥和导出记录留着');
assert.equal($('maxAnswerCount').value, '20');
assert.equal(uiLanguage(), 'zh-CN', '语言也回到跟随浏览器');

console.log('locale and reset tests passed');
