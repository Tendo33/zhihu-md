/**
 * 收藏夹 / 专栏的「只导新增」：记住每个来源已经导出过哪些条目。
 *
 * 账本放在 chrome.storage.local（不跨设备同步，体积不受 sync 配额限制）：
 *   { [source]: { keys: string[], title: string, lastSyncAt: number } }
 * source 形如 "collection:123" / "column:abc"；key 是条目链接，没有链接时用条目 id。
 * 导出内容由内容脚本过滤，真正保存成功（下载或存入 Vault）后才由 background 写账本。
 */

export const LEDGER_KEY = 'syncLedger';
// 总量约 10 万个链接（≈5MB），留在 storage.local 默认 10MB 配额内
export const MAX_KEYS_PER_SOURCE = 2000;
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

function readArea(area) {
  return new Promise((resolve) => {
    try {
      const maybe = area.get({ [LEDGER_KEY]: {} }, (res) => resolve(res?.[LEDGER_KEY] || {}));
      if (maybe && typeof maybe.then === 'function') maybe.then((res) => resolve(res?.[LEDGER_KEY] || {}), () => resolve({}));
    } catch {
      resolve({});
    }
  });
}

/** @returns {Promise<object|null>} 某个来源的账本条目 */
export async function readLedgerEntry(area, source) {
  if (!area?.get || !source) return null;
  const ledger = await readArea(area);
  return ledger[source] || null;
}

/**
 * 合并一次成功导出的条目。新 key 排在前面，超出上限时丢掉最旧的；来源太多时丢掉最久没同步的。
 * @param {{ get: Function, set: Function }} area chrome.storage.local
 * @param {{ source: string, keys: string[], title?: string }} commit
 * @param {number} [now]
 */
export async function commitLedger(area, commit, now = Date.now()) {
  if (!area?.get || !area?.set || !commit?.source || !Array.isArray(commit.keys)) return null;
  const ledger = await readArea(area);
  const prev = ledger[commit.source] || { keys: [] };
  const merged = [...new Set([...commit.keys.filter(Boolean), ...(prev.keys || [])])].slice(0, MAX_KEYS_PER_SOURCE);
  ledger[commit.source] = { keys: merged, title: commit.title || prev.title || '', lastSyncAt: now };
  const sources = Object.keys(ledger);
  if (sources.length > MAX_SOURCES) {
    sources
      .sort((a, b) => (ledger[a].lastSyncAt || 0) - (ledger[b].lastSyncAt || 0))
      .slice(0, sources.length - MAX_SOURCES)
      .forEach((s) => { delete ledger[s]; });
  }
  await area.set({ [LEDGER_KEY]: ledger });
  return ledger[commit.source];
}

/**
 * 等一个下载结束。拿不到 downloads API 时返回 'unknown'（调用方按已保存处理）。
 * @returns {Promise<'complete'|'interrupted'|'unknown'>}
 */
export function waitForDownload(downloads, downloadId) {
  if (!downloads?.onChanged?.addListener || typeof downloads.search !== 'function') return Promise.resolve('unknown');
  return new Promise((resolve) => {
    let settled = false;
    const settle = (state) => {
      if (settled || (state !== 'complete' && state !== 'interrupted')) return;
      settled = true;
      downloads.onChanged.removeListener(onChanged);
      resolve(state);
    };
    function onChanged(delta) {
      if (delta && delta.id === downloadId && delta.state) settle(delta.state.current);
    }
    downloads.onChanged.addListener(onChanged);
    // 下载可能在挂上监听之前就已经结束
    Promise.resolve(downloads.search({ id: downloadId }))
      .then((items) => settle(items && items[0] && items[0].state))
      .catch(() => {});
  });
}
