// 后台整条接线：预览里存一份带账本的内容，下载完立刻被清掉记录也要记账；取消的不记，后台重启后也能补记
import assert from 'node:assert/strict';
import { LEDGER_KEY, PENDING_KEY } from '../lib/sync-ledger.js';

const event = () => { const fs = []; return { addListener: (f) => fs.push(f), removeListener: (f) => { if (fs.includes(f)) fs.splice(fs.indexOf(f), 1); }, fire: (...a) => [...fs].forEach((f) => f(...a)) }; };
const local = {};
const area = (data) => ({ get(q, cb) { const out = typeof q === 'string' ? { [q]: data[q] } : { ...q, ...Object.fromEntries(Object.keys(q || {}).filter((k) => k in data).map((k) => [k, data[k]])) }; cb?.(out); return Promise.resolve(out); }, async set(o) { Object.assign(data, structuredClone(o)); } });
const items = new Map();
let nextId = 1;
const onChanged = event();
const noop = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : noop), apply: () => Promise.resolve() });
const onMessage = event();
globalThis.chrome = {
  runtime: { id: 'me', onMessage, onInstalled: event(), onStartup: event(), getURL: (p) => `chrome-extension://me/${p}`, sendMessage: async () => {}, getManifest: () => ({ version: '0' }) },
  storage: { local: area(local), sync: area({}), session: area({}), onChanged: event() },
  downloads: { onChanged, search: async ({ id }) => (items.has(id) ? [{ id, state: items.get(id) }] : []), download: async () => { items.set(nextId, 'in_progress'); return nextId++; } },
  tabs: { query: async () => [], sendMessage: async () => {}, onUpdated: event(), onRemoved: event() },
  commands: { onCommand: event() }, contextMenus: noop, action: noop, alarms: { onAlarm: event(), create() {}, clear: async () => true, get: async () => null }, notifications: { create() {}, onClicked: event() }, i18n: { getMessage: (k) => k, getUILanguage: () => 'zh-CN' },
};
globalThis.WebSocket = class { close() {} addEventListener() {} };
await import('../background/background.js');

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const save = (key) => new Promise((resolve) => {
  onMessage.fire({ action: 'saveNote', target: 'download', note: { title: 't', filename: 't.md', content: '# t', syncCommit: { source: 'collection:1', keys: [key] } } }, { id: 'me', url: 'chrome-extension://me/preview/preview.html' }, resolve);
});
const keys = () => local[LEDGER_KEY]?.['collection:1']?.keys || [];

for (const [key, state, expected] of [['a', 'complete', ['a']], ['b', 'interrupted', ['a']]]) {
  const id = nextId;
  const result = save(key);
  await wait();
  assert.deepEqual([keys().includes(key), Object.keys(local[PENDING_KEY])], [false, [String(id)]], '保存窗口开着时已经落盘等着');
  onChanged.fire({ id, state: { current: state }, ...(state === 'interrupted' ? { error: { current: 'USER_CANCELED' } } : {}) });
  items.delete(id); // 清理下载记录的扩展
  assert.equal((await result).success, state === 'complete');
  await wait();
  assert.deepEqual([keys(), local[PENDING_KEY]], [expected, {}]);
}
console.log('ledger wiring tests passed');
process.exit(0);
