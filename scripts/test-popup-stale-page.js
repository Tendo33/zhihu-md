// 安装前已打开的页面没有内容脚本：弹窗要直接说「刷新一次即可」，点刷新后自动恢复可导出
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const { document, window } = parseHTML(fs.readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8'));
const tab = { id: 1, url: 'https://www.zhihu.com/question/1', title: 'q', status: 'complete' };
const zh = JSON.parse(fs.readFileSync(new URL('../_locales/zh_CN/messages.json', import.meta.url), 'utf8'));
let injected = false;
let reloads = 0;
let onUpdated;
const area = { get: (k, cb) => { const r = typeof k === 'object' && !Array.isArray(k) ? { ...k } : {}; if (cb) cb(r); return Promise.resolve(r); }, set: async () => {} };
Object.assign(globalThis, { window, document });
globalThis.chrome = {
  tabs: {
    query: async () => [{ ...tab }],
    sendMessage: async () => {
      if (!injected) throw new Error('Could not establish connection. Receiving end does not exist.');
      return { success: true, data: { title: 'Q', author: '' } };
    },
    reload: async () => { reloads += 1; tab.status = 'loading'; },
    onUpdated: { addListener: (fn) => { onUpdated = fn; } },
  },
  i18n: { getMessage: (k) => zh[k]?.message || '', getUILanguage: () => 'zh-CN' },
  runtime: { sendMessage: async () => ({}), getManifest: () => ({ version: '1' }), getURL: (p) => p },
  storage: { sync: area, local: area, onChanged: { addListener() {} } },
  commands: { getAll: async () => [] },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await import('../popup/popup.js');
await wait(1200);
const $ = (id) => document.getElementById(id);
const hidden = (id) => $(id).classList.contains('hidden');

assert.match($('info-text').textContent, /刷新一次即可/);
assert.doesNotMatch($('info-text').textContent, /正在加载|还在加载/);
assert.equal(hidden('refresh-btn'), false);

$('refresh-btn').dispatchEvent(new window.Event('click'));
await wait(20);
assert.equal(reloads, 1);
assert.equal(hidden('refresh-btn'), true, '刷新中不再给刷新按钮');

injected = true;
tab.status = 'complete';
onUpdated(2, { status: 'complete' });
await wait(20);
assert.equal($('export-btn').disabled, true, '别的标签页加载完不算');
onUpdated(1, { status: 'complete' });
await wait(50);
assert.equal($('export-btn').disabled, false);
assert.equal(hidden('action-info'), true);
console.log('popup stale page tests passed');
process.exit(0);
