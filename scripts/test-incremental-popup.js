// 「只导新增」没有新内容 / 没能查完：提示语气与主按钮文字
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { FAILURE_MESSAGES } from '../lib/failure-reason.js';
import { withExportPage } from './lib/popup-chrome.js';

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const html = fs.readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const { window, document } = parseHTML(html);
globalThis.window = window;
globalThis.document = document;
const zh = JSON.parse(fs.readFileSync(new URL('../_locales/zh_CN/messages.json', import.meta.url), 'utf8'));
const local = { recentExports: [] };
let reason = 'no_new_items';
globalThis.chrome = {
  i18n: { getMessage: (key) => zh[key]?.message || '', getUILanguage: () => 'zh-CN' },
  tabs: { query: async () => [{ id: 1, url: 'https://www.zhihu.com/collection/1', title: 'c' }], sendMessage: async (id, m) => (m.action === 'getArticleInfo' ? { success: true, data: { title: 'C', author: '' } } : { success: false, reason, error: FAILURE_MESSAGES[reason] }), reload() {} },
  runtime: { sendMessage: async () => ({ success: true }), openOptionsPage() {}, getURL: (p) => p, getManifest: () => ({ version: '0' }) },
  commands: { getAll: async () => [] },
  downloads: { show() {} },
  storage: { sync: { get: (d, cb) => cb({ ...d, incrementalSync: true }) }, local: { get: async (d) => ({ ...d, ...local }), set: async (o) => Object.assign(local, o) } },
};
withExportPage(globalThis.chrome);
await import(`../popup/popup.js?${Math.random()}`);
await flush();
const $ = (id) => document.getElementById(id);
const label = () => $('export-btn').querySelector('.label').textContent;
const idle = label();
const click = async () => { $('export-btn').dispatchEvent(new window.Event('click')); await flush(); };

await click();
assert.equal(label(), idle, '没有新内容后按钮文字恢复，不停在「正在导出…」');
assert.ok($('action-feedback').classList.contains('warn'), '没有新内容是琥珀提示');
assert.match($('action-feedback').textContent, /没有新内容/);
assert.equal(local.recentExports.length, 0, '不记成失败');

reason = 'incomplete_check';
await click();
assert.equal(label(), '重试');
assert.ok($('action-feedback').classList.contains('err'));
assert.match($('action-feedback').textContent, /没能查完/);
console.log('incremental popup tests passed');
