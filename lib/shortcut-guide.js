// Z3-03：快捷键未注册（commands.getAll 返回空 shortcut）时，在弹窗底栏给出「去设置」引导。
// 除文字走 chrome.i18n（取不到时回退中文）外不依赖 chrome.*；不需要新权限（tabs.create 打开 chrome:// 页面不需要 tabs 权限）。
import { msg } from './page-i18n.js';

/** 按 UA 判断浏览器：'edge' | 'firefox' | 'chrome'（Brave 的 UA 与 Chrome 相同；Opera 也归为 chrome，由 Opera 把 chrome:// 重定向，真机验证前不单独处理） */
export function detectBrowser(ua = '') {
  if (/\bFirefox\//.test(ua)) return 'firefox';
  if (/\bEdg\//.test(ua)) return 'edge';
  return 'chrome';
}

export function shortcutsPageUrl(browser) {
  if (browser === 'edge') return 'edge://extensions/shortcuts';
  if (browser === 'firefox') return null; // Firefox 不允许扩展打开 about:addons 的快捷键页，只给文字提示
  return 'chrome://extensions/shortcuts';
}

/**
 * @param {Array<{name:string, shortcut?:string}>} cmds commands.getAll() 结果
 * @returns {{ set: true, shortcut: string } | { set: false, label: string, url: string|null, button: string|null, hint: string|null }}
 */
// 文字走 _locales 的 popShortcut* 条目，取不到时回退中文（与 zh_CN/messages.json 一致）。
export function shortcutGuide(cmds, commandName, ua = '') {
  const c = (cmds || []).find((x) => x && x.name === commandName);
  if (c && c.shortcut) return { set: true, shortcut: c.shortcut };
  const browser = detectBrowser(ua);
  const url = shortcutsPageUrl(browser);
  return {
    set: false,
    label: msg('popShortcutUnset', '快捷键未设置'),
    url,
    button: url ? msg('popShortcutSetup', '去设置') : null,
    hint: url ? null : msg('popShortcutFirefoxHint', '在附加组件管理里设置'),
  };
}
