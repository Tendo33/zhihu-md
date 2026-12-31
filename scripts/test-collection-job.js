// 收藏夹 / 专栏分页任务：条数、暂停、断点续传、重试、只导新增
import assert from 'node:assert/strict';
import { createCollectionJob } from '../background/collection-job.js';
import { createPageExporter } from '../background/page-exporter.js';
import { composeCollection } from '../lib/collection-doc.js';
import { createJobRunner } from '../lib/export-jobs.js';
import { LEDGER_KEY, PENDING_KEY, createLedgerRecorder, savedKeys } from '../lib/sync-ledger.js';

const URL1 = 'https://www.zhihu.com/collection/9';
const SOURCE = 'collection:9';
const link = (n) => `https://zhuanlan.zhihu.com/p/${n}`;

/** 45 条、每页 20 条的收藏夹；hook(offset, 第几次请求) 可以返回失败 */
function setup({ size = 45, hook = () => null, known = [], onWait } = {}) {
  const saved = new Map();
  const local = known.length ? { [LEDGER_KEY]: { [SOURCE]: { keys: known.map(link), title: '', updatedAt: 1 } } } : {};
  const area = { get: async (k) => (typeof k === 'string' ? { [k]: local[k] } : { ...k, ...local }), set: async (o) => Object.assign(local, o) };
  const asked = [];
  const waits = [];
  const steps = [];
  const tabs = {
    sendMessage: async (id, { url, action }) => {
      if (action === 'exportStep') return steps.push(url); // 告诉网页上的悬浮球取到第几条，不是要一页
      const offset = Number(url || 0);
      asked.push(offset);
      const bad = hook(offset, asked.length);
      if (bad === 'throw') throw new Error('Receiving end does not exist');
      if (bad) return { success: false, reason: bad };
      const items = [];
      for (let n = offset; n < Math.min(size, offset + 20); n += 1) {
        items.push({ id: String(n), title: `第${n}篇`, author: '甲', url: link(n), bodyMd: `正文${n}\n\n![](images/${n}.jpg)`, images: [{ url: `https://pic1.zhimg.com/${n}.jpg`, filename: `${n}.jpg` }] });
      }
      return { success: true, total: size, next: offset + 20 < size ? String(offset + 20) : '', items, ...(url ? {} : { meta: { title: '收藏', author: '乙', sourceUrl: URL1, pageType: 'collection', source: SOURCE } }) };
    },
  };
  const store = { get: async (k) => structuredClone(saved.get(k) ?? null), set: async (k, v) => { saved.set(k, structuredClone(v)); }, delete: async (k) => { saved.delete(k); } };
  let job;
  const sleep = async (ms) => { waits.push(ms); onWait?.(job, asked.length); };
  const make = () => (job = createCollectionJob({ tabs, store, localArea: area, sleep }));
  return { job: make(), make, asked, waits, saved, area, local, tabs };
}
const page = { tabId: 1, url: URL1 };
const opts = { limit: 1000, incremental: false, imageDir: 'images', opts: {} };
const titles = (data) => data.content.match(/^## .*/gm);

// 条数到了就停，说清一共多少；图片跟着条目走
{
  const { job, asked } = setup();
  const seen = [];
  const { data } = await job.collect(page, { ...opts, limit: 25 }, (p) => seen.push(p));
  assert.deepEqual(asked, [0, 20]);
  assert.deepEqual([data.count, data.truncated.exported, data.truncated.total, data.images.length], [25, 25, 45, 25]);
  assert.deepEqual(seen.at(-1), { stage: 'items', done: 25, total: 25, limit: 25, known: 45 });
  seen.length = 0;
  await setup().job.collect(page, { ...opts, incremental: true }, (p) => seen.push(p));
  assert.ok(seen.every((p) => !p.limit && !p.total)); // 只导新增：不知道有几条新的，不说「前几条」
}

// 暂停后换一个后台进程继续：不重取已有的页，结果和一次取完相同
{
  const s = setup({ onWait: (job, pages) => { if (pages === 1) job.pause(URL1); } });
  assert.deepEqual(await s.job.collect(page, opts, () => {}), { paused: true, reason: 'user', done: 40, total: 45, limit: 1000 });
  const { data } = await s.make().collect(page, opts, () => {});
  assert.deepEqual(s.asked, [0, 20, 40]);
  assert.equal(titles(data).length, 45);
  assert.equal(titles(data)[44], '## 45. 第44篇');
  assert.equal(data.truncated, undefined);
}

// 断网：自动重试两次；还不行就停住保留进度，可以先存已取到的，也可以重来
{
  let down = true;
  const s = setup({ hook: (offset) => (down && offset === 20 ? 'network' : null) });
  assert.deepEqual(await s.job.collect(page, opts, () => {}), { paused: true, reason: 'network', done: 20, total: 45, limit: 1000 });
  assert.deepEqual(s.asked, [0, 20, 20, 20]);
  const { data } = await s.job.collect(page, { ...opts, finish: true }, () => {});
  assert.deepEqual([data.count, data.truncated.reason, data.truncated.total], [20, 'stopped', 45]);
  down = false;
  s.asked.length = 0;
  assert.equal((await s.job.collect(page, { ...opts, restart: true }, () => {})).data.count, 45);
  assert.deepEqual(s.asked, [0, 20, 40]);
}

// 限流、掉登录、页面被刷新：不反复请求知乎
for (const [bad, reason] of [['security_check', 'security_check'], ['login_required', 'login_required'], ['throw', 'page_closed']]) {
  const s = setup({ hook: (offset) => (offset === 20 ? bad : null) });
  assert.equal((await s.job.collect(page, opts, () => {})).reason, reason);
  assert.deepEqual(s.asked, [0, 20]);
}

// 第一页就取不到是失败，不算暂停
{
  const s = setup({ hook: () => 'login_required' });
  assert.deepEqual(await s.job.collect(page, opts, () => {}), { reason: 'login_required' });
}

// 只导新增：导出过的跳过且不占条数；翻到底没有新条目才说「没有新内容」
{
  const s = setup({ known: Array.from({ length: 30 }, (_, n) => n) });
  const { data } = await s.job.collect(page, { ...opts, incremental: true, limit: 5 }, () => {});
  assert.deepEqual(titles(data), [30, 31, 32, 33, 34].map((n, i) => `## ${i + 1}. 第${n}篇`));
  assert.equal(data.syncCommit.keys.length, 5);
  const all = setup({ known: Array.from({ length: 45 }, (_, n) => n) });
  assert.deepEqual(await all.job.collect(page, { ...opts, incremental: true }, () => {}), { reason: 'no_new_items' });
}

// 整条链路：暂停不算失败也不记账；写入失败后重试不用重新取；存好后丢掉进度；不带图时用在线地址
{
  let pause = true;
  const s = setup({ onWait: (job) => { if (pause) job.pause(URL1); } });
  const finished = [];
  const blobs = [];
  let diskFull = true;
  const exporter = createPageExporter({
    jobs: createJobRunner({ area: s.area }), tabs: s.tabs, collection: s.job,
    storage: { sync: { get: (d, cb) => cb({ ...d, maxAnswerCount: 0 }) } },
    downloadBlob: async (blob, filename) => { if (diskFull) throw new Error('disk'); blobs.push(await blob.text()); return { downloadId: 1, filename }; },
    downloadImages: async () => assert.fail('没开图片就不该下载'),
    onFinished: (x) => finished.push(x),
  });
  const ask = (options) => exporter.exportPage({ ...page, title: '收藏', target: 'download', options });
  const paused = await ask();
  assert.deepEqual([paused.success, paused.code, paused.reason, paused.done], [false, 'paused', 'user', 40]);
  assert.deepEqual(finished, []);
  pause = false;
  assert.equal((await ask()).code, 'save_failed');
  diskFull = false;
  const done = await ask();
  assert.equal(done.success, true);
  assert.deepEqual(s.asked, [0, 20, 40]);
  assert.ok(blobs[0].includes('![](https://pic1.zhimg.com/44.jpg)') && !blobs[0].includes('images/'));
  assert.deepEqual(finished.map((x) => x.ok), [false, true]);
  assert.equal(finished[1].syncCommit.keys.length, 45);
  await ask({ limit: 3 }); // 存好之后再导出就是从头来
  assert.deepEqual(s.asked, [0, 20, 40, 0]);
}
// 保存窗口开了很久才选位置：存好后照样记账，再导就是「没有新内容」；最后取消的不记账，下次还能导
for (const [end, again] of [['complete', { success: false, code: 'no_new_items' }], ['interrupted', { success: true }]]) {
  const s = setup();
  let state = 'in_progress';
  const listeners = [];
  const recorder = createLedgerRecorder({ area: s.area, downloads: { onChanged: { addListener: (f) => listeners.push(f) }, search: async ({ id }) => [{ id, state }] } });
  let dialogOpen = true;
  const exporter = createPageExporter({
    jobs: createJobRunner({ area: s.area }), tabs: s.tabs, collection: s.job,
    storage: { sync: { get: (d, cb) => cb({ ...d, maxAnswerCount: 0, incrementalSync: true }) } },
    downloadBlob: async (blob, filename, { onStarted }) => {
      onStarted(dialogOpen ? 7 : 8);
      if (dialogOpen) throw Object.assign(new Error('still running'), { code: 'download_pending', downloadId: 7 });
      return { downloadId: 8, filename };
    },
    recordDownload: (commit, id) => recorder.record(commit, id),
  });
  const ask = () => exporter.exportPage({ ...page, title: '收藏', target: 'download' });
  assert.equal((await ask()).code, 'download_pending');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([s.local[LEDGER_KEY], Object.keys(s.local[PENDING_KEY])], [undefined, ['7']], '还没存好，不记账，但已经在等');
  state = end;
  listeners.forEach((f) => f({ id: 7, state: { current: end } }));
  await new Promise((r) => setTimeout(r, 5));
  dialogOpen = false;
  const { success, code } = await ask();
  assert.deepEqual({ success, ...(code ? { code } : {}) }, again, end);
}
// 一直取不到正文的条目不占条数，后面的新条目照样轮得到；全都取不到时不会一直翻下去
for (const [bad, limit, keys, pages] of [[2, 1, [link(2)], 1], [Infinity, 5, [], 2]]) {
  const s = setup();
  const tabs = { sendMessage: async (...a) => { const page = await s.tabs.sendMessage(...a); page.items = page.items.map((item) => (Number(item.url.split('/').pop()) < bad ? { ...item, unread: true } : item)); return page; } };
  const job = createCollectionJob({ tabs, store: { get: async () => null, set: async () => {}, delete: async () => {} }, localArea: s.area, sleep: async () => {} });
  const { data } = await job.collect(page, { ...opts, incremental: true, limit }, () => {});
  assert.deepEqual(data.syncCommit.keys.filter(Boolean), keys);
  assert.equal(s.asked.length, pages);
}

// 没取到正文的那条不记账，下次「只导新增」还会再取
{
  const { syncCommit, partial, content } = composeCollection({ title: 'C', author: 'A', sourceUrl: '', pageType: 'collection', source: 'collection:1', opts: {}, items: [
    { title: '好的', url: 'https://zhuanlan.zhihu.com/p/1', author: 'A', bodyMd: '正文' },
    { title: '坏的', url: 'https://zhuanlan.zhihu.com/p/2', author: 'A', bodyMd: '> 没取到正文', unread: true },
  ] });
  assert.deepEqual(syncCommit.keys.filter(Boolean), ['https://zhuanlan.zhihu.com/p/1']);
  assert.deepEqual(savedKeys(syncCommit.keys, [true, false], false).filter(Boolean), ['https://zhuanlan.zhihu.com/p/1'], '预览里只挑好的那条，照样记账');
  assert.deepEqual(partial, { exported: 1, total: 2 });
  assert.match(content, /共导出 1 条内容，另有 1 条没取到正文/);
  const cutShort = composeCollection({ title: 'C', author: 'A', sourceUrl: '', pageType: 'collection', opts: {}, partial: { exported: 2, total: 5, failedPage: 2 }, items: [{ title: 'a', bodyMd: 'x' }, { title: 'b', bodyMd: '', unread: true }] });
  assert.deepEqual(cutShort.partial, { exported: 1, total: 5, failedPage: 2 });
}
console.log('collection job tests passed');
