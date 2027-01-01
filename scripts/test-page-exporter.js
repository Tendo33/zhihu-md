// 后台导出：各去处交付什么、失败怎么报、什么时候记账
import assert from 'node:assert/strict';
import { createPageExporter } from '../background/page-exporter.js';
import { createJobRunner } from '../lib/export-jobs.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const URL1 = 'https://www.zhihu.com/question/1';

function setup({ page, stored = {}, vault, downloadBlob, collection, recordDownload } = {}) {
  const local = {};
  const log = { asked: [], blobs: [], finished: [] };
  const exporter = createPageExporter({
    jobs: createJobRunner({ area: { get: async (k) => ({ [k]: local[k] }), set: async (o) => Object.assign(local, o) } }),
    tabs: { sendMessage: async (id, message) => { log.asked.push(message); return page; } },
    storage: { sync: { get: (d, cb) => cb({ ...d, ...stored }) } },
    vault,
    collection,
    recordDownload,
    downloadBlob: downloadBlob || (async (blob, filename) => { log.blobs.push({ filename, text: await blob.text() }); return { downloadId: 7, filename }; }),
    downloadImages: async (images, { onProgress }) => { onProgress(images.length, images.length); return images.map(({ url }) => (url.includes('bad') ? { ok: false } : { ok: true, data: PNG })); },
    onFinished: (x) => log.finished.push(x),
  });
  return { exporter, log, local };
}

const split = {
  success: true,
  data: {
    filename: '收藏.md', title: '收藏', folderName: '收藏', imageDir: 'images', syncCommit: { source: 'collection:1', keys: ['a'] },
    splitFiles: [
      { filename: 'INDEX.md', content: '# 收藏' },
      { filename: '01-甲.md', content: '![](images/a.jpg)', images: [{ url: 'https://pic1.zhimg.com/a.jpg', filename: 'a.jpg' }] },
      { filename: '02-乙.md', content: '![](images/b.jpg)', images: [{ url: 'https://pic1.zhimg.com/bad.jpg', filename: 'b.jpg' }] },
    ],
  },
};

// 拆分导出 + 图片：每篇各自改写链接，下载不了的那张退回在线链接
{
  const { exporter, log } = setup({ page: split });
  const res = await exporter.exportPage({ tabId: 1, url: URL1, target: 'download' });
  assert.deepEqual([res.success, res.filename, res.downloadId, res.images, res.failedImages], [true, '收藏.zip', 7, 1, 1]);
  assert.ok(log.blobs[0].text.includes('![](images/a.png)') && log.blobs[0].text.includes('images/a.png'));
  assert.ok(log.blobs[0].text.includes('](https://pic1.zhimg.com/bad.jpg)'));
  assert.deepEqual(log.finished.map((x) => [x.title, x.ok, x.syncCommit.keys]), [['收藏', true, ['a']]]);
}

// 存进知识库：没设过图片开关时默认带图；下载时默认不带
{
  const saved = [];
  const vault = { saveNotes: async (...args) => { saved.push(args); return { vaultDirName: 'Notes', relativePath: 'Zhihu/收藏' }; } };
  const { exporter, log } = setup({ page: split, vault });
  const res = await exporter.exportPage({ tabId: 1, url: URL1, target: 'mcp' });
  assert.equal(res.filename, 'Notes/Zhihu/收藏');
  assert.equal(saved[0][0][1].images[0].base64, Buffer.from(PNG).toString('base64'));
  assert.deepEqual(saved[0][1], { imageDir: 'images', folderName: '收藏' });
  await exporter.exportPage({ tabId: 1, url: URL1, target: 'download' });
  assert.deepEqual(log.asked.map((m) => m.downloadImages), [true, false]);
}

// 保存失败：带上能对应到下一步的错误码，不记「已导出」，任务登记为失败
for (const [target, extra, code] of [
  ['mcp', { vault: { saveNotes: async () => { throw new Error('offline'); } } }, 'mcp_failed'],
  ['download', { downloadBlob: async () => { throw new Error('disk'); } }, 'save_failed'],
  ['download', { downloadBlob: async () => { throw Object.assign(new Error('USER_CANCELED'), { code: 'download_canceled' }); } }, 'download_canceled'],
]) {
  const { exporter, log, local } = setup({ page: split, ...extra });
  const res = await exporter.exportPage({ tabId: 1, url: URL1, title: '收藏', target });
  assert.deepEqual([res.success, res.code], [false, code]);
  assert.deepEqual(log.finished, [{ title: '收藏', ok: false }]);
  assert.equal(local.exportJobs[URL1].state, 'failed');
}

// 取消：马上结束，页面也跟着停；晚到的内容不保存、不记账、不记成失败
{
  let arrive;
  const { exporter, log, local } = setup({ page: new Promise((resolve) => { arrive = () => resolve(split); }) });
  const going = exporter.exportPage({ tabId: 1, url: URL1, target: 'download' });
  while (!log.asked.length) await new Promise((resolve) => { setTimeout(resolve, 0); });
  assert.deepEqual([exporter.cancel({ tab: 2 }), exporter.cancel({ url: URL1 })], [false, true]);
  assert.equal((await going).code, 'canceled');
  arrive();
  await new Promise((resolve) => { setTimeout(resolve, 10); });
  assert.deepEqual([log.blobs, log.finished, local.exportJobs[URL1].error.code], [[], [], 'canceled']);
  assert.deepEqual([log.asked[1].action, log.asked[1].read], ['stopReading', log.asked[0].read]);
}

// 没有新增不是失败，不留下失败记录
{
  const { exporter, log } = setup({ page: { success: false, reason: 'no_new_items', error: 'x' } });
  assert.equal((await exporter.exportPage({ tabId: 1, url: URL1, target: 'download' })).code, 'no_new_items');
  assert.deepEqual(log.finished, []);
}
// 预览收藏夹：带图片地址；取到一半停下时，给出已取到的并说清差多少；不碰暂停中的导出进度
{
  const asked = [];
  const cleared = [];
  const collection = {
    collect: async (request, options) => {
      asked.push(options);
      return options.finish ? { data: { content: 'x', images: [{ url: 'https://pic1.zhimg.com/a.jpg', filename: 'a.jpg' }] } } : { paused: true, reason: 'network', done: 20, total: 60, limit: 45 };
    },
    clear: async (url) => { cleared.push(url); },
  };
  const url = 'https://www.zhihu.com/collection/1';
  const { exporter, log, local } = setup({ collection, stored: { splitCollectionExport: true } });
  const res = await exporter.readNote({ tabId: 1, url, options: { limit: 45 } });
  assert.deepEqual([res.success, res.data.partial, res.data.images.length], [true, { exported: 20, total: 45, reason: 'network' }, 1]);
  assert.deepEqual(asked.map((o) => [o.limit, o.restart, Boolean(o.finish), o.opts.splitCollectionExport]), [[45, true, false, false], [45, false, true, false]]);
  assert.deepEqual([cleared, log.finished, log.blobs], [[url], [], []]);

  local.exportJobs = { [url]: { state: 'paused', updatedAt: Date.now() } };
  await exporter.readNote({ tabId: 1, url });
  assert.deepEqual([asked[2].restart, cleared.length], [false, 1]);
}

// 预览里挑过再存：按传来的条目记账
{
  const { exporter, log } = setup({});
  await exporter.saveNote({ title: '收藏', filename: '收藏.md', content: '# 收藏', syncCommit: { source: 'collection:1', keys: ['b'] } }, 'download');
  assert.deepEqual(log.finished[0].syncCommit.keys, ['b']);
}
// 保存窗口开着：登记进度并告诉页面上的悬浮球；一直没选位置不记成失败
{
  const states = [];
  const { exporter, log, local } = setup({
    page: split,
    downloadBlob: async (blob, filename, { onWaiting }) => {
      onWaiting();
      await new Promise((resolve) => setTimeout(resolve, 5));
      states.push(local.exportJobs[URL1].progress);
      throw Object.assign(new Error('still running'), { code: 'download_pending' });
    },
  });
  assert.equal((await exporter.exportPage({ tabId: 1, url: URL1, target: 'download' })).code, 'download_pending');
  assert.deepEqual([states, log.asked.at(-1), log.finished], [[{ stage: 'saving' }], { action: 'exportSaving', progress: { stage: 'saving' } }, []]);
}
// 下载一建立就交给账本等结果，不等保存窗口关掉
{
  const handed = [];
  let atStart;
  const { exporter } = setup({
    page: split,
    recordDownload: (commit, id) => handed.push([commit.keys, id]),
    downloadBlob: async (blob, filename, { onStarted }) => {
      onStarted(7);
      atStart = structuredClone(handed);
      throw Object.assign(new Error('still running'), { code: 'download_pending' });
    },
  });
  await exporter.saveNote({ filename: '收藏.md', content: '# 收藏', syncCommit: { source: 'collection:1', keys: ['b'] } }, 'download');
  assert.deepEqual([atStart, handed], [[[['b'], 7]], [[['b'], 7]]]);
}
console.log('page exporter tests passed');
