// 「只导新增」账本 lib/sync-ledger.js：过滤已导出条目、合并顺序、单来源与来源数上限
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { CollectionExporter } from '../content/modules/exporters/collection.js';
import {
  LEDGER_KEY,
  MAX_KEYS_PER_SOURCE,
  MAX_SOURCES,
  commitLedger,
  filterNewItems,
  ledgerItemKey,
  ledgerSource,
  readLedgerEntry,
  waitForDownload,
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
  delete globalThis.chrome;
}

// 下载结束才记账：complete / interrupted / 监听前已结束 / 没有 downloads API
{
  const fakeDownloads = (initialState) => {
    const listeners = new Set();
    return {
      listeners,
      onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) },
      search: async () => [{ id: 7, state: initialState }],
      fire(delta) { [...listeners].forEach((f) => f(delta)); },
    };
  };
  const live = fakeDownloads('in_progress');
  const pending = waitForDownload(live, 7);
  await new Promise((r) => setTimeout(r, 0));
  live.fire({ id: 8, state: { current: 'complete' } });
  live.fire({ id: 7, state: { current: 'complete' } });
  assert.equal(await pending, 'complete');
  assert.equal(live.listeners.size, 0, '结束后摘掉监听');

  const cancelled = fakeDownloads('in_progress');
  const p2 = waitForDownload(cancelled, 7);
  await new Promise((r) => setTimeout(r, 0));
  cancelled.fire({ id: 7, state: { current: 'interrupted' } });
  assert.equal(await p2, 'interrupted');

  assert.equal(await waitForDownload(fakeDownloads('complete'), 7), 'complete');
  assert.equal(await waitForDownload(undefined, 7), 'unknown');
}

console.log('test-sync-ledger: ok');
