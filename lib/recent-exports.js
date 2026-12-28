/**
 * "Recent exports" in the popup, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Kept in chrome.storage.local: title, whether it worked, when, and the download to show in its folder. Never the text.
 */

import { h, icon } from './ui-dom.js';

export const RECENT_KEY = 'recentExports';
export const RECENT_MAX = 20;

const TEXT = {
  zh: {
    title: '最近导出', clear: '清除', failed: '没保存成', show: '在文件夹中显示', showNamed: '在文件夹中显示：{title}',
    now: '刚刚', minutes: '{n} 分钟前', hours: '{n} 小时前', yesterday: '昨天', days: '{n} 天前',
  },
  en: {
    title: 'Recent exports', clear: 'Clear', failed: 'Not saved', show: 'Show in folder', showNamed: 'Show in folder: {title}',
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

/**
 * Draws the last few exports into `root`, which stays hidden while there is nothing to show, and follows new ones.
 * @param {object} deps
 * @param {Element} deps.root
 * @param {() => string} deps.lang
 * @param {number} [deps.rows]
 * @param {() => void} [deps.onDraw]
 * @returns {{ render: () => Promise<void> }}
 */
export function createRecentList({ root, lang, rows = 3, onDraw = () => {} }) {
  async function render() {
    const { [RECENT_KEY]: all } = await chrome.storage.local.get({ [RECENT_KEY]: [] });
    const items = (Array.isArray(all) ? all : []).slice(0, rows);
    const t = words(lang());
    root.hidden = !items.length;
    root.replaceChildren(
      h('div', { class: 'list-top' }, h('h2', { text: t.title }),
        h('button', { id: 'recent-clear', class: 'link link-quiet', text: t.clear, onclick: () => clearRecent(chrome.storage).then(render).catch(() => {}) })),
      h('ul', {}, items.map((item) => {
        const ok = item.ok !== false; // entries of older versions have no `ok`; they were only written after a success
        return h('li', {},
          h('span', { class: 'name', title: item.title, text: item.title }),
          h('small', {}, !ok && h('span', { class: 'bad', text: t.failed }), !ok && ' · ', relativeTime(item.ts || item.at, Date.now(), lang())),
          item.downloadId != null && chrome.downloads?.show
            && h('button', { class: 'icon-btn', title: t.show, 'aria-label': t.showNamed.replace('{title}', item.title), onclick: () => chrome.downloads.show(item.downloadId) }, icon('folder')));
      })),
    );
    onDraw();
  }

  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes[RECENT_KEY]) render().catch(() => {});
  });
  return { render };
}
