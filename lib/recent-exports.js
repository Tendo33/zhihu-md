/**
 * "Recent exports" in the popup, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Kept in chrome.storage.local: title, whether it worked, when, and the download to show in its folder. Never the text.
 */

export const RECENT_KEY = 'recentExports';
export const RECENT_MAX = 20;

const TEXT = {
  zh: {
    title: '最近导出', clear: '清除', ok: '成功', failed: '失败', show: '在文件夹中显示', showNamed: '在文件夹中显示：{title}',
    now: '刚刚', minutes: '{n} 分钟前', hours: '{n} 小时前', yesterday: '昨天', days: '{n} 天前',
  },
  en: {
    title: 'Recent exports', clear: 'Clear', ok: 'Succeeded', failed: 'Failed', show: 'Show in folder', showNamed: 'Show in folder: {title}',
    now: 'Just now', minutes: '{n} min ago', hours: '{n} h ago', yesterday: 'Yesterday', days: '{n} d ago',
  },
};
const words = (lang) => (String(lang || '').toLowerCase().startsWith('en') ? TEXT.en : TEXT.zh);

/** Exporting the same thing again replaces its earlier entry */
export function addRecent(list, entry, now = Date.now()) {
  const title = String(entry.title || '').slice(0, 200);
  const rest = (Array.isArray(list) ? list : []).filter((x) => x && x.title !== title);
  const item = { title, ok: !!entry.ok, ts: entry.ts || now };
  if (entry.downloadId != null) item.downloadId = entry.downloadId;
  return [item, ...rest].slice(0, RECENT_MAX);
}

export async function recordRecent(storage, entry) {
  if (!storage || !storage.local || !entry.title) return;
  const got = await storage.local.get({ [RECENT_KEY]: [] });
  await storage.local.set({ [RECENT_KEY]: addRecent(got[RECENT_KEY], entry) });
}

export async function clearRecent(storage) {
  if (!storage || !storage.local) return;
  await storage.local.set({ [RECENT_KEY]: [] });
}

export function relativeTime(ts, now = Date.now(), lang = 'zh') {
  const t = words(lang);
  const minutes = Math.floor(Math.max(0, now - ts) / 60000);
  if (minutes < 1) return t.now;
  if (minutes < 60) return t.minutes.replace('{n}', minutes);
  const today = new Date(now).setHours(0, 0, 0, 0);
  if (ts >= today) return t.hours.replace('{n}', Math.floor(minutes / 60));
  if (ts >= today - 86400000) return t.yesterday;
  return t.days.replace('{n}', Math.ceil((today - ts) / 86400000));
}

export function titleFromFilename(name) {
  return String(name || '').replace(/^.*[\\/]/, '').replace(/(_with_images)?\.(md|zip|pdf)$/i, '');
}

const ICONS = {
  ok: ['M5 12.5l4.5 4.5L19 7.5'],
  failed: ['M12 8v5', 'M12 16.5v.01', 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z'],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z'],
};
function icon(doc, name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(NS, 'svg');
  const size = name === 'folder' ? 15 : 13;
  const attrs = { 'aria-hidden': 'true', viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  for (const d of ICONS[name]) {
    const path = doc.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * Draws the list into `root`, which stays hidden while there is nothing to show, and follows new exports.
 * @param {object} deps
 * @param {Element} deps.root
 * @param {() => string} deps.lang
 * @param {() => number} [deps.rows] how many fit right now
 * @returns {{ render: () => Promise<void> }} call render() after the language or the number of rows changes
 */
export function createRecentList({ root, lang, rows = () => 3 }) {
  const doc = root.ownerDocument;
  const node = (tag, className, text = '') => Object.assign(doc.createElement(tag), { className, textContent: text });

  async function render() {
    const { [RECENT_KEY]: all } = await chrome.storage.local.get({ [RECENT_KEY]: [] });
    const items = (Array.isArray(all) ? all : []).slice(0, rows());
    root.classList.toggle('hidden', !items.length);
    const t = words(lang());
    const head = node('div', 'recent-hd');
    const clear = Object.assign(node('button', 'btn btn-ghost btn-xs', t.clear), { type: 'button', id: 'recent-clear' });
    clear.addEventListener('click', () => clearRecent(chrome.storage).then(render).catch(() => {}));
    head.append(node('span', '', t.title), clear);
    const list = Object.assign(node('div', 'card recent-list'), { id: 'recent-list' });
    for (const item of items) {
      const ok = item.ok !== false; // entries of older versions have no `ok`; they were only written after a success
      const badge = node('span', `badge ${ok ? 'ok' : 'err'}`);
      badge.setAttribute('role', 'img');
      badge.setAttribute('aria-label', ok ? t.ok : t.failed);
      badge.append(icon(doc, ok ? 'ok' : 'failed'));
      const row = node('div', 'recent-row');
      row.append(badge, Object.assign(node('span', 'n', item.title), { title: item.title }), node('small', '', relativeTime(item.ts || item.at, Date.now(), lang())));
      if (item.downloadId != null && chrome.downloads?.show) {
        const show = Object.assign(node('button', 'row-open'), { type: 'button', title: t.show });
        show.setAttribute('aria-label', t.showNamed.replace('{title}', item.title));
        show.append(icon(doc, 'folder'));
        show.addEventListener('click', () => chrome.downloads.show(item.downloadId));
        row.append(show);
      }
      list.append(row);
    }
    root.replaceChildren(head, list);
  }

  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[RECENT_KEY]) render().catch(() => {});
  });
  return { render };
}
