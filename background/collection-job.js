/**
 * 收藏夹 / 专栏分页任务：一页一页向知乎页面要内容，每页都存盘，所以能暂停、断点续传。
 *
 * 请求和转 Markdown 在页面里做（要登录状态和 DOM），这里只管节奏、条数、去重和存盘。
 */
import { composeCollection } from '../lib/collection-doc.js';
import { pageKey } from '../lib/export-jobs.js';
import { MAX_KEYS_PER_SOURCE, ledgerItemKey, readLedgerEntry } from '../lib/sync-ledger.js';

const PAGE_GAP_MS = 400; // 对知乎保持克制
const RETRY_WAITS_MS = [2000, 8000];
// 已导出的条目不占条数，要翻过它们才能看到后面的新条目，页数上限按账本容量放宽（专栏接口每页最多给 10 条）
const MAX_PAGES = MAX_KEYS_PER_SOURCE / 10;
const MAX_UNREAD = 20; // 没取到正文的不占条数，否则「只导新增」会一直卡在它们上；太多就不再往后翻

export function createCollectionJob({ tabs, store, localArea, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const pauseAsked = new Set();

  async function askPage(tabId, request) {
    for (let attempt = 0; ; attempt += 1) {
      const page = await tabs.sendMessage(tabId, { action: 'collectionPage', ...request })
        .catch(() => ({ success: false, reason: 'page_closed' }));
      if (page?.success || page?.reason !== 'network' || attempt >= RETRY_WAITS_MS.length) return page || { success: false, reason: 'page_closed' };
      await sleep(RETRY_WAITS_MS[attempt]);
    }
  }

  /**
   * @param {{ tabId: number, url: string }} page
   * @param {{ limit: number, incremental: boolean, imageDir: string, opts: object, restart?: boolean, finish?: boolean, signal?: AbortSignal }} options
   *   finish：不再往下取，把已取到的存下来；restart：丢掉上次的进度
   * @param {(progress: { stage: 'items', done: number, total: number, limit?: number, known?: number }) => void} progress
   * @returns {Promise<{ data: object } | { paused: true, reason: string, done: number, total: number, limit: number } | { reason: string }>}
   */
  async function collect({ tabId, url }, { limit, incremental, imageDir, opts, restart = false, finish = false, signal }, progress) {
    const key = pageKey(url);
    pauseAsked.delete(key);
    let run = restart ? null : await store.get(key).catch(() => null);
    if (run && (run.incremental !== incremental || run.imageDir !== imageDir)) run = null;
    run ||= { items: [], next: '', pages: 0, total: 0, skipped: 0, end: false, meta: null, incremental, imageDir };

    const known = new Set(incremental && run.meta ? (await readLedgerEntry(localArea, run.meta.source))?.keys : []);
    const seen = new Set(run.items.map(ledgerItemKey));
    run.items = run.items.filter((item) => !known.has(ledgerItemKey(item))); // 暂停期间从预览里存过的，不再存第二次
    const count = () => Math.min(limit, incremental ? Infinity : run.total || limit);
    /** 凑够 limit 条要取到第几条 */
    const cutoff = () => {
      if (!incremental) return limit;
      let unread = 0;
      let i = 0;
      for (; i < run.items.length && i < limit + unread; i += 1) if (run.items[i].unread && unread < MAX_UNREAD) unread += 1;
      return limit + unread;
    };
    const report = () => progress({ stage: 'items', done: Math.min(run.items.length, limit), total: incremental ? 0 : count(), ...(incremental ? {} : { limit, known: run.total }) });
    const stopped = (reason) => ({ paused: true, reason, done: run.items.length, total: run.total, limit });
    report();

    while (!finish && !run.end && run.items.length < cutoff() && run.pages < MAX_PAGES) {
      if (pauseAsked.delete(key) || signal?.aborted) return stopped('user');
      if (run.pages) await sleep(PAGE_GAP_MS);
      const page = await askPage(tabId, { url: run.next, imageDir });
      if (!page.success) {
        // 一条都没取到就是失败；取到一些之后才谈得上暂停和继续
        if (!run.pages) return { reason: page.reason === 'page_closed' ? 'needs_refresh' : page.reason };
        return stopped(page.reason);
      }
      if (page.meta) {
        run.meta = page.meta;
        if (incremental) for (const k of (await readLedgerEntry(localArea, page.meta.source))?.keys || []) known.add(k);
      }
      run.total = page.total || run.total;
      for (const item of page.items) {
        const itemKey = ledgerItemKey(item);
        if (!itemKey || seen.has(itemKey)) continue;
        seen.add(itemKey);
        if (known.has(itemKey)) run.skipped += 1;
        else run.items.push(item); // 多取到的留着，调大条数后接着用
      }
      run.pages += 1;
      // 地址没往前走就当作到底，不原地打转
      run.end = !page.next || page.next === run.next;
      run.next = page.next;
      await store.set(key, run).catch(() => {}); // 存不下只影响断点续传
      report();
    }

    const items = run.items.slice(0, cutoff());
    if (!items.length) return { reason: !incremental || !run.skipped ? 'not_loaded' : run.end ? 'no_new_items' : 'incomplete_check' };
    const complete = run.end && items.length === run.items.length;
    return {
      data: {
        ...composeCollection({
          ...run.meta,
          items,
          opts,
          incremental: incremental ? { added: items.length, skipped: run.skipped } : null,
          truncated: complete ? null : { exported: items.length, total: incremental ? 0 : run.total, reason: finish && items.length < limit ? 'stopped' : 'limit', limit },
        }),
        imageDir,
      },
    };
  }

  return {
    collect,
    pause: (url) => { pauseAsked.add(pageKey(url)); },
    /** 保存成功后丢掉进度 */
    clear: (url) => store.delete(pageKey(url)).catch(() => {}),
  };
}
