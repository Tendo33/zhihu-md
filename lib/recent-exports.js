/**
 * Round 3 C-2：popup「最近导出」记录（storage.local，最多 20 条，popup 显示 3 条）。
 * 只存标题、成功与否、时间戳，不存正文。
 */
export const RECENT_KEY = 'recentExports';
export const RECENT_MAX = 20;

export function addRecent(list, entry, now = Date.now()) {
  const title = String(entry.title || '').slice(0, 200);
  // 发版审计：同一篇连续导出只保留最新一条
  const rest = (Array.isArray(list) ? list : []).filter((x) => x && x.title !== title);
  const item = { title, ok: !!entry.ok, ts: entry.ts || now };
  // 记下下载 ID，弹窗里才能点开文件所在的文件夹（不存正文）
  if (entry.downloadId != null) item.downloadId = entry.downloadId;
  const next = [item, ...rest];
  return next.slice(0, RECENT_MAX);
}

export async function recordRecent(storage, entry) {
  if (!storage || !storage.local) return;
  const got = await storage.local.get({ [RECENT_KEY]: [] });
  await storage.local.set({ [RECENT_KEY]: addRecent(got[RECENT_KEY], entry) });
}

export async function clearRecent(storage) {
  if (!storage || !storage.local) return;
  await storage.local.set({ [RECENT_KEY]: [] });
}

/** 相对时间的档位和数值：now / minutes / hours / yesterday / days；文字由调用方按界面语言取 */
export function relativeTimeParts(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return { unit: 'now', n: 0 };
  const m = Math.floor(s / 60);
  if (m < 60) return { unit: 'minutes', n: m };
  const h = Math.floor(m / 60);
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  if (ts >= d0.getTime()) return { unit: 'hours', n: h };
  if (ts >= d0.getTime() - 86400000) return { unit: 'yesterday', n: 1 };
  return { unit: 'days', n: Math.ceil((d0.getTime() - ts) / 86400000) };
}

/** 样稿里的相对时间（中文）：刚刚 / n 分钟前 / n 小时前 / 昨天 / n 天前 */
export function relativeTime(ts, now = Date.now()) {
  const { unit, n } = relativeTimeParts(ts, now);
  if (unit === 'now') return '刚刚';
  if (unit === 'minutes') return `${n} 分钟前`;
  if (unit === 'hours') return `${n} 小时前`;
  if (unit === 'yesterday') return '昨天';
  return `${n} 天前`;
}

export function titleFromFilename(name) {
  return String(name || '').replace(/^.*[\\/]/, '').replace(/(_with_images)?\.(md|zip)$/i, '');
}
