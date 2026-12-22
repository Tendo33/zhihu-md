// 到了批量上限 / 信息流超时：弹窗提示「没取完」，不再只在文件开头写 truncated: true
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { withExportPage } from './lib/popup-chrome.js';

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const html = fs.readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8').replace(/<script[^>]*><\/script>/g, '');
const { window, document } = parseHTML(html);
globalThis.window = window;
globalThis.document = document;
const local = { recentExports: [] };
const exportRes = { success: true, data: { filename: 'q_多回答.md', content: '#', truncated: { exported: 20, limit: 20 } } };
globalThis.chrome = {
  tabs: { query: async () => [{ id: 1, url: 'https://www.zhihu.com/question/990002', title: 'q' }], sendMessage: async (id, m) => (m.action === 'getArticleInfo' ? { success: true, data: { title: 'Q', author: '' } } : exportRes), reload() {} },
  runtime: { sendMessage: async () => ({ success: true, downloadId: 5, filename: 'q_多回答.md' }), openOptionsPage() {}, getURL: (p) => p, getManifest: () => ({ version: '0' }) },
  commands: { getAll: async () => [] },
  downloads: { show() {} },
  storage: { sync: { get: (d, cb) => cb(d) }, local: { get: async (d) => ({ ...d, ...local }), set: async (o) => Object.assign(local, o) } },
};
withExportPage(globalThis.chrome);
await import(`../popup/popup.js?${Math.random()}`);
await flush();
document.getElementById('export-btn').dispatchEvent(new window.Event('click'));
await flush();
const $ = (id) => document.getElementById(id);
assert.ok(!$('action-info').classList.contains('hidden'), '截断提示可见');
assert.match($('info-text').textContent, /已导出前 20 条/, '说清导出了多少');
assert.match($('info-text').textContent, /调高上限/, '告诉用户去哪里改');
assert.ok($('refresh-btn').classList.contains('hidden'), '截断不是故障，不提示刷新');
assert.ok($('action-feedback').classList.contains('hidden'), '截断不是失败');
console.log('truncated popup tests passed');
