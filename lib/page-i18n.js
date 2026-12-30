/**
 * popup / 设置页的文字走 _locales（见 locale.js），取不到时回退到中文（与 zh_CN/messages.json 一致，test-page-i18n 会比对）。
 * msg(key, 中文兜底, ...subs)，兜底里用 $1..$n 占位。
 */
import { getMessage } from './locale.js';

const fill = (text, subs) => String(text).replace(/\$(\d)/g, (_, i) => String(subs[i - 1] ?? ''));

export function msg(key, fallback, ...subs) {
  return getMessage(key, subs) || fill(fallback, subs);
}
