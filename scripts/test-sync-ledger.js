// 「只导新增」账本 lib/sync-ledger.js：过滤已导出条目、合并顺序、单来源与来源数上限
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { CollectionExporter, fetchCollectionOrColumnItems } from '../content/modules/exporters/collection.js';
import {
  LEDGER_KEY,
  MAX_KEYS_PER_SOURCE,
  MAX_SOURCES,
  MAX_TOTAL_KEYS,
  PENDING_KEY,
  commitLedger,
  createLedgerRecorder,
  filterNewItems,
  ledgerItemKey,
  ledgerSource,
  readLedgerEntry,
  savedKeys,
} from '../lib/sync-ledger.js';

function fakeArea(initial = {}) {
  const data = { ...initial };
  return {
    data,
    get(defaults, cb) { cb({ ...defaults, ...data }); },
    set(obj) { Object.assign(data, obj); return Promise.resolve(); },
  };
}

assert.equal(ledgerSource('collection', 123), 'collection:123');
assert.equal(ledgerSource('', 123), '');
assert.equal(ledgerSource('column', ''), '');
assert.equal(ledgerItemKey({ url: 'https://zhuanlan.zhihu.com/p/1', id: 9 }), 'https://zhuanlan.zhihu.com/p/1');
assert.equal(ledgerItemKey({ id: 9 }), '9');
assert.equal(ledgerItemKey({}), '');

{
  const items = [{ url: 'a' }, { url: 'b' }, { id: 'c' }, {}];
  const { fresh, skipped } = filterNewItems(items, { keys: ['a', 'c'] });
  assert.deepEqual(fresh, [{ url: 'b' }], '没有 key 的条目无法记账，增量模式下丢掉');
  assert.equal(skipped, 2);
  assert.equal(filterNewItems(items, null).fresh.length, 3, '没有账本时有 key 的全部是新增');
}

{
  const area = fakeArea();
  assert.equal(await readLedgerEntry(area, 'collection:1'), null);
  await commitLedger(area, { source: 'collection:1', keys: ['a', 'b'], title: 'T' }, 100);
  await commitLedger(area, { source: 'collection:1', keys: ['c', 'a', ''] }, 200);
  const entry = await readLedgerEntry(area, 'collection:1');
  assert.deepEqual(entry.keys, ['c', 'a', 'b'], '新 key 在前、去重、丢掉空串');
  assert.equal(entry.title, 'T', '没给标题时保留旧标题');
  assert.equal(entry.lastSyncAt, 200);
}

{
  const area = fakeArea();
  const many = Array.from({ length: MAX_KEYS_PER_SOURCE + 10 }, (_, i) => `k${i}`);
  await commitLedger(area, { source: 'column:x', keys: ['old'] }, 1);
  await commitLedger(area, { source: 'column:x', keys: many }, 2);
  const entry = await readLedgerEntry(area, 'column:x');
  assert.equal(entry.keys.length, MAX_KEYS_PER_SOURCE);
  assert.ok(!entry.keys.includes('old'), '超上限时丢最旧的 key');
}

{
  const ledger = {};
  for (let i = 0; i < MAX_SOURCES; i += 1) ledger[`collection:${i}`] = { keys: ['x'], lastSyncAt: 1000 + i };
  const area = fakeArea({ [LEDGER_KEY]: ledger });
  await commitLedger(area, { source: 'column:new', keys: ['y'] }, 5000);
  const after = area.data[LEDGER_KEY];
  assert.equal(Object.keys(after).length, MAX_SOURCES);
  assert.ok(!after['collection:0'], '来源太多时丢最久没同步的');
  assert.ok(after['column:new']);
}

{
  assert.equal(await commitLedger(fakeArea(), { source: '', keys: ['a'] }), null);
  assert.equal(await commitLedger(null, { source: 's', keys: ['a'] }), null);
  assert.equal(await readLedgerEntry(null, 's'), null);
}

// 收藏夹导出器：全量导出也带 syncCommit；开启「只导新增」后只留新条目，全无新增时给 no_new_items
{
  const { document, window } = parseHTML(`<html><body>
    <h1 class="CollectionDetailPageHeader-title">工程收藏夹</h1></body></html>`);
  globalThis.document = document;
  globalThis.window = { ...window, DOMParser: window.DOMParser, location: { href: 'https://www.zhihu.com/collection/555', pathname: '/collection/555' } };
  const article = (id) => ({
    content: { id, type: 'article', title: `文章${id}`, author: { name: 'A', url_token: 'a', type: 'people' }, updated: 1730000000, content: `<p>正文${id}</p>` },
  });
  let feed = [article(1), article(2)];
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: feed, paging: { is_end: true } }) });
  const local = fakeArea();
  globalThis.chrome = { storage: { local } };

  const full = await CollectionExporter.exportCollection('collection');
  assert.equal(full.success, true);
  assert.equal(full.data.incremental, undefined);
  assert.equal(full.data.syncCommit.source, 'collection:555');
  assert.deepEqual(full.data.syncCommit.keys, ['https://zhuanlan.zhihu.com/p/1', 'https://zhuanlan.zhihu.com/p/2']);
  await commitLedger(local, full.data.syncCommit);

  const none = await CollectionExporter.exportCollection('collection', { incrementalSync: true });
  assert.equal(none.success, false);
  assert.equal(none.reason, 'no_new_items');

  feed = [article(3), article(1), article(2)];
  const inc = await CollectionExporter.exportCollection('collection', { incrementalSync: true });
  assert.equal(inc.success, true);
  assert.deepEqual(inc.data.incremental, { added: 1, skipped: 2 });
  assert.equal(inc.data.count, 1);
  assert.match(inc.data.title, /^工程收藏夹 - 新增 \d{4}-\d{2}-\d{2}$/);
  assert.equal(inc.data.syncCommit.title, '工程收藏夹');
  assert.deepEqual(inc.data.syncCommit.keys, ['https://zhuanlan.zhihu.com/p/3']);
  assert.match(inc.data.content, /文章3/);
  assert.doesNotMatch(inc.data.content, /文章1/);

  // 已保存的开关不影响没显式传开关的调用（复制、Agent 导出）
  globalThis.chrome.storage.sync = { get: (defaults, cb) => cb({ ...defaults, incrementalSync: true }) };
  const copyLike = await CollectionExporter.exportCollection('collection');
  assert.equal(copyLike.success, true);
  assert.equal(copyLike.data.incremental, undefined);
  assert.equal(copyLike.data.count, 3);
  delete globalThis.chrome.storage.sync;

  // 新条目多于条数上限：已导出的边翻页边跳过、不占上限，剩下的新条目下次接着导，不会被永远漏掉
  const fresh = fakeArea();
  globalThis.chrome = { storage: { local: fresh } };
  feed = [article(10), article(11), article(12), article(13), article(14)];
  await commitLedger(fresh, { source: 'collection:555', keys: ['https://zhuanlan.zhihu.com/p/10', 'https://zhuanlan.zhihu.com/p/11'] });
  const first = await CollectionExporter.exportCollection('collection', { incrementalSync: true, maxAnswerCount: 2 });
  assert.deepEqual(first.data.syncCommit.keys, ['https://zhuanlan.zhihu.com/p/12', 'https://zhuanlan.zhihu.com/p/13']);
  assert.ok(first.data.truncated, '还有新条目没导时标记截断');
  await commitLedger(fresh, first.data.syncCommit);
  const second = await CollectionExporter.exportCollection('collection', { incrementalSync: true, maxAnswerCount: 2 });
  assert.deepEqual(second.data.syncCommit.keys, ['https://zhuanlan.zhihu.com/p/14']);
  assert.deepEqual(second.data.incremental, { added: 1, skipped: 4 });

  // 第二页请求失败：后面可能还有新条目，不能说「没有新内容」
  feed = [article(10), article(11)];
  globalThis.fetch = async (url) => (url.includes('offset=0')
    ? { ok: true, json: async () => ({ data: feed, paging: { is_end: false, next: 'https://www.zhihu.com/api/v4/collections/555/items?offset=20' } }) }
    : { ok: false });
  const cut = await CollectionExporter.exportCollection('collection', { incrementalSync: true });
  assert.equal(cut.reason, 'incomplete_check');

  // 接口失败退回页面：先过滤再截断，已导出的 10、11 不能挤掉页面上的 15
  globalThis.fetch = async () => ({ ok: false });
  for (const n of [10, 11, 15]) {
    const el = document.createElement('div');
    el.className = 'ContentItem';
    el.innerHTML = `<h2 class="ContentItem-title"><a href="https://zhuanlan.zhihu.com/p/${n}">文章${n}</a></h2><div class="RichText">正文</div>`;
    document.body.appendChild(el);
  }
  const dom = await CollectionExporter.exportCollection('collection', { incrementalSync: true, maxAnswerCount: 2 });
  assert.deepEqual(dom.data.syncCommit.keys, ['https://zhuanlan.zhihu.com/p/15']);
  delete globalThis.chrome;
}

// 前 1000 条都导出过时，仍能翻到第 1001 条
{
  const total = 1005;
  const fetchImpl = async (url) => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    const data = Array.from({ length: Math.min(20, total - offset) }, (_, i) => ({ id: offset + i + 1, type: 'article' }));
    return { ok: true, json: async () => ({ data, paging: { is_end: offset + 20 >= total, next: `https://www.zhihu.com/x?offset=${offset + 20}` } }) };
  };
  const isKnown = (key) => Number(key.split('/').pop()) <= 1000;
  const res = await fetchCollectionOrColumnItems({ kind: 'collection', id: '1', targetCount: 20, fetchImpl, isKnown });
  assert.equal(res.items.length, 5);
  assert.equal(res.skipped, 1000);
  assert.equal(res.isEnd, true);
}

// 总条数超上限时丢最久没同步的来源
{
  const keys = Array.from({ length: MAX_KEYS_PER_SOURCE }, (_, i) => `k${i}`);
  const ledger = {};
  const n = MAX_TOTAL_KEYS / MAX_KEYS_PER_SOURCE;
  for (let i = 0; i < n; i += 1) ledger[`collection:${i}`] = { keys, lastSyncAt: 1000 + i };
  const area = fakeArea({ [LEDGER_KEY]: ledger });
  await commitLedger(area, { source: 'column:new', keys: ['y'] }, 5000);
  assert.ok(!area.data[LEDGER_KEY]['collection:0']);
  assert.ok(area.data[LEDGER_KEY]['collection:1']);
}

// 读取失败时不能写回，否则会清掉其他来源的记录
{
  for (const get of [async () => { throw new Error('read failed'); }, (_defaults, cb) => cb(undefined)]) {
    let writes = 0;
    await assert.rejects(commitLedger({ get, set: async () => { writes += 1; } }, { source: 's', keys: ['a'] }));
    assert.equal(writes, 0);
  }
}

// 下载完成才记账；后台中途被停掉后能补记
const fakeDownloads = (states) => {
  const listeners = [];
  return {
    onChanged: { addListener: (f) => listeners.push(f) },
    search: async ({ id }) => (states[id] ? [{ id, state: states[id] }] : []),
    fire(id, current) { listeners.forEach((f) => f({ id, state: { current } })); },
  };
};
{
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const commit = (k) => ({ source: 'collection:1', keys: [k] });
  const keysOf = (area) => area.data[LEDGER_KEY]?.['collection:1']?.keys || [];

  const area = fakeArea();
  const states = { 7: 'in_progress', 8: 'in_progress', 9: 'complete' };
  const downloads = fakeDownloads(states);
  const recorder = createLedgerRecorder({ area, downloads });
  await recorder.record(commit('a'), 7);
  assert.deepEqual(keysOf(area), [], '下载没结束前不记账');
  downloads.fire(7, 'complete');
  await tick();
  assert.deepEqual(keysOf(area), ['a']);
  await recorder.record(commit('b'), 8);
  downloads.fire(8, 'interrupted');
  await tick();
  assert.deepEqual(keysOf(area), ['a'], '取消的下载不记账');
  await recorder.record(commit('c'), 9);
  assert.deepEqual(keysOf(area), ['c', 'a'], '落盘前已经下完');
  await recorder.record(commit('d'));
  assert.deepEqual(keysOf(area), ['d', 'c', 'a'], '直存 Vault 直接记账');
  assert.deepEqual(area.data[PENDING_KEY], {});

  states[10] = 'in_progress';
  states[11] = 'in_progress';
  await recorder.record(commit('e'), 10);
  await recorder.record(commit('f'), 11);
  states[10] = 'complete';
  delete states[11];
  await createLedgerRecorder({ area, downloads: fakeDownloads(states) }).resume();
  assert.deepEqual(keysOf(area), ['e', 'd', 'c', 'a'], '重启后补记已完成的，查不到的不记');
  assert.deepEqual(area.data[PENDING_KEY], {});
}

// 清理下载记录的扩展：一下完就查不到了，仍要记账；取消的不记
for (const [state, keys] of [['complete', ['a']], ['interrupted', []]]) {
  const area = fakeArea();
  const downloads = fakeDownloads({});
  const recorder = createLedgerRecorder({ area, downloads });
  downloads.fire(7, state);
  await recorder.record({ source: 'collection:1', keys: ['a'] }, 7);
  assert.deepEqual(area.data[LEDGER_KEY]?.['collection:1']?.keys || [], keys, state);
}

// 旧版本记的 http 链接要认得出
{
  const area = fakeArea();
  await commitLedger(area, { source: 'column:x', keys: ['http://zhuanlan.zhihu.com/p/1'] });
  assert.deepEqual((await readLedgerEntry(area, 'column:x')).keys, ['https://zhuanlan.zhihu.com/p/1']);
}

// 预览里挑着存：只记真存了的
assert.deepEqual(savedKeys(['a', 'b', 'c'], [true, false, true], false), ['a', 'c']);
assert.deepEqual(savedKeys(['a', 'b', 'c'], [true, true], true), ['a', 'b', 'c'], '整篇都存了就全记');
assert.deepEqual(savedKeys(['a', 'b', 'c'], [true, true], false), [], '有一条没认出来又没全存，不能当成都存了');

console.log('test-sync-ledger: ok');

