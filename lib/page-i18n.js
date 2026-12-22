/**
 * popup / 设置页的文字走 _locales（见 locale.js），取不到时回退到中文（与 zh_CN/messages.json 一致，test-page-i18n 会比对）。
 * 静态文字：HTML 里直接写中文，各页的 i18n-map.js 列出「选择器 → 键」，applyI18n 在界面语言不是中文时换成对应语言。
 * 动态文字：msg(key, 中文兜底, ...subs)，兜底里用 $1..$n 占位；msgn 在 n 为 1 时优先取 `${key}One`（英文单复数）。
 */
import { getMessage, uiLanguage } from './locale.js';

const fill = (text, subs) => String(text).replace(/\$(\d)/g, (_, i) => String(subs[i - 1] ?? ''));

export function msg(key, fallback, ...subs) {
  return getMessage(key, subs) || fill(fallback, subs);
}

export function msgn(key, n, fallback, ...rest) {
  const subs = [n, ...rest];
  return (Number(n) === 1 && getMessage(`${key}One`, subs)) || msg(key, fallback, ...subs);
}

/**
 * @param {Array<[string, string, string?]>} map  [选择器, 键] 换文字；[选择器, 键, 属性名] 换属性
 * 取不到译文（没有 chrome.i18n、键不存在）或与现有文字相同时不动 DOM，所以中文界面保留 HTML 里原有的结构（如 .nw 分段）。
 */
export function applyI18n(map, root = globalThis.document) {
  if (!root?.querySelector) return;
  for (const [selector, key, attr] of map) {
    const el = root.querySelector(selector);
    const text = el && getMessage(key);
    if (!text) continue;
    if (attr) el.setAttribute(attr, text);
    else if (el.textContent !== text) el.textContent = text;
  }
  root.documentElement?.setAttribute('lang', /^zh/i.test(uiLanguage()) ? 'zh-CN' : 'en');
}
