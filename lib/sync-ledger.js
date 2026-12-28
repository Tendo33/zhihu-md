/**
 * 收藏夹 / 专栏的「只导新增」：记住每个来源已经导出过哪些条目。
 *
 * 账本放在 chrome.storage.local（不跨设备同步，体积不受 sync 配额限制）：
 *   { [source]: { keys: string[], title: string, lastSyncAt: number } }
 * source 形如 "collection:123" / "column:abc" / "people:abc"；key 是条目链接，没有链接时用条目 id。
 * 导出内容由内容脚本过滤，真正保存成功（下载或存入 Vault）后才由 background 写账本。
 */

export const LEDGER_KEY = 'syncLedger';
/** 等下载结束的提交：{ [downloadId]: commit }，落盘是为了后台被浏览器停掉后还能补记 */
export const PENDING_KEY = 'syncLedgerPending';
export const MAX_KEYS_PER_SOURCE = 10000;
// 10 万个链接约 7MB，留在 storage.local 默认 10MB 配额内
export const MAX_TOTAL_KEYS = 100000;
export const MAX_SOURCES = 50;

/** @returns {string} 例如 "collection:123"；缺 id 时返回空串（不参与增量） */
export function ledgerSource(kind, id) {
  const k = String(kind || '').trim();
  const v = String(id || '').trim();
  return k && v ? `${k}:${v}` : '';
}

/** 条目的稳定标识：优先链接，其次 id */
export function ledgerItemKey(item) {
  return String(item?.url || item?.id || '').trim();
}

/**
 * 去掉账本里已有的条目。没有链接也没有 id 的条目无法记账，增量模式下一并丢掉，
 * 否则它们每次都会被当成新增。
 * @returns {{ fresh: Array, skipped: number }}
 */
export function filterNewItems(items, entry) {
  const known = new Set(Array.isArray(entry?.keys) ? entry.keys : []);
  const fresh = [];
  let skipped = 0;
  for (const item of items || []) {
    const key = ledgerItemKey(item);
    if (!key) continue;
    if (known.has(key)) skipped += 1;
    else fresh.push(item);
  }
  return { fresh, skipped };
}

/** 读取失败时 reject，不能当成空账本：随后的整份写回会清掉其他来源的记录 */
function readKey(area, key) {
  return new Promise((resolve, reject) => {
    const done = (res) => (res ? resolve(res[key] || {}) : reject(new Error(`storage read failed: ${key}`)));
    const maybe = area.get({ [key]: {} }, done);
    if (maybe && typeof maybe.then === 'function') maybe.then(done, reject);
  });
}

/** @returns {Promise<object|null>} 某个来源的账本条目；读不到时为 null（最多重复导出，不会漏） */
export async function readLedgerEntry(area, source) {
  if (!area?.get || !source) return null;
  const ledger = await readKey(area, LEDGER_KEY).catch(() => ({}));
  const entry = ledger[source];
  // 旧版本记过 http 开头的链接，现在统一成 https，不换过来就认不出
  return entry ? { ...entry, keys: (entry.keys || []).map((key) => String(key).replace(/^http:/, 'https:')) } : null;
}

/**
 * 合并一次成功导出的条目。新 key 排在前面，超出上限时丢掉最旧的；来源或总条数太多时丢掉最久没同步的来源。
 * 读取失败时 reject，不写入。
 * @param {{ get: Function, set: Function }} area chrome.storage.local
 * @param {{ source: string, keys: string[], title?: string }} commit
 * @param {number} [now]
 */
export async function commitLedger(area, commit, now = Date.now()) {
  if (!area?.get || !area?.set || !commit?.source || !Array.isArray(commit.keys)) return null;
  const ledger = await readKey(area, LEDGER_KEY);
  const prev = ledger[commit.source] || { keys: [] };
  const merged = [...new Set([...commit.keys.filter(Boolean), ...(prev.keys || [])])].slice(0, MAX_KEYS_PER_SOURCE);
  ledger[commit.source] = { keys: merged, title: commit.title || prev.title || '', lastSyncAt: now };
  let total = merged.length;
  Object.keys(ledger)
    .filter((s) => s !== commit.source)
    .sort((a, b) => (ledger[b].lastSyncAt || 0) - (ledger[a].lastSyncAt || 0))
    .forEach((s, i) => {
      total += ledger[s].keys?.length || 0;
      if (i >= MAX_SOURCES - 1 || total > MAX_TOTAL_KEYS) delete ledger[s];
    });
  await area.set({ [LEDGER_KEY]: ledger });
  return ledger[commit.source];
}

/**
 * 保存成功后记账。下载要等真正完成才记，待记的提交先落盘：后台被停掉（例如另存为对话框开太久）后，
 * 由下载事件唤醒或下次启动时补记。须在 background 顶层创建，事件才能唤醒后台。
 * 读写都是整对象，所以全部串行执行。
 */
export function createLedgerRecorder({ area, downloads, onError = () => {} }) {
  let queue = Promise.resolve();
  const enqueue = (task) => {
    queue = queue.then(task).catch(onError);
    return queue;
  };
  const canTrack = Boolean(downloads?.onChanged?.addListener) && typeof downloads.search === 'function';

  const ended = new Map(); // 已经结束的下载；有的扩展一下完就清掉记录，之后查不到

  async function settle(id, state) {
    if (state !== 'complete' && state !== 'interrupted') return;
    const pending = await readKey(area, PENDING_KEY);
    if (!pending[id]) return;
    if (state === 'complete') await commitLedger(area, pending[id]);
    delete pending[id];
    await area.set({ [PENDING_KEY]: pending });
  }

  async function check(id) {
    const items = await downloads.search({ id: Number(id) });
    // 下载记录已被清除、无从确认时不记账：最多重复导出，不会漏
    await settle(id, items?.[0]?.state ?? ended.get(Number(id)) ?? 'interrupted');
  }

  if (canTrack) {
    downloads.onChanged.addListener((delta) => {
      const state = delta?.state?.current;
      if (state !== 'complete' && state !== 'interrupted') return;
      ended.set(delta.id, state);
      enqueue(() => settle(delta.id, state));
    });
  }

  return {
    /** 直存 Vault 没有 downloadId，已经保存成功，直接记账 */
    record(commit, downloadId) {
      return enqueue(async () => {
        if (downloadId == null || !canTrack) {
          await commitLedger(area, commit);
          return;
        }
        const pending = await readKey(area, PENDING_KEY);
        pending[downloadId] = commit;
        await area.set({ [PENDING_KEY]: pending });
        await check(downloadId); // 下载可能在落盘之前就已经结束
      });
    },
    /** 后台启动时补记上次没等到结果的下载 */
    resume() {
      if (!area?.get || !canTrack) return queue;
      return enqueue(async () => {
        for (const id of Object.keys(await readKey(area, PENDING_KEY))) await check(id);
      });
    },
  };
}

/**
 * 预览里挑着存时该记哪些条目：没存的下次还会再出现。
 * 正文一字没少才全记；认出的条数对不上时都不记，宁可重复导出也不漏。
 */
export function savedKeys(keys, entries, whole) {
  if (whole) return keys;
  return keys.length === entries.length ? keys.filter((_, i) => entries[i]) : [];
}
