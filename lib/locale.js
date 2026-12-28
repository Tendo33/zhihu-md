/**
 * 界面语言：默认跟随浏览器（chrome.i18n），在设置里选了中文 / English 时改用所选语言的 _locales 条目。
 * chrome.i18n 不能指定语言，内容脚本也读不到 _locales，所以由扩展页面或后台把所选语言的条目写进 storage.local，各处启动时读一次。
 */
export const LANGUAGES = ['auto', 'zh', 'en'];
export const LANGUAGE_KEY = 'language'; // storage.sync：用户的选择
const CHOSEN_KEY = 'localeMessages'; // storage.local：{ language, messages }
const DIRS = { zh: 'zh_CN', en: 'en' };

let chosen = null;

export const normalizeLanguage = (value) => (LANGUAGES.includes(value) ? value : 'auto');

/** 取一条文字；没有这一条时返回空串，由调用方兜底 */
export function getMessage(key, subs = []) {
  if (chosen) return String(chosen.messages[key] ?? '').replace(/\$(\d)/g, (_, i) => String(subs[i - 1] ?? ''));
  try { return globalThis.chrome?.i18n?.getMessage?.(key, subs.map(String)) || ''; } catch { return ''; }
}

/** 界面实际使用的语言，形如 zh-CN / en */
export function uiLanguage() {
  if (chosen) return chosen.language === 'zh' ? 'zh-CN' : 'en';
  try { return globalThis.chrome?.i18n?.getUILanguage?.() || 'zh-CN'; } catch { return 'zh-CN'; }
}

/** 读一次用户选的语言 */
export async function readLocale(storage = globalThis.chrome?.storage) {
  try { chosen = (await storage.local.get(CHOSEN_KEY))[CHOSEN_KEY] || null; } catch { chosen = null; }
}

/** 每个入口启动时调用一次；之后改了语言会自动换成新的条目，onChange 用来重画已经显示的文字 */
export async function loadLocale({ storage = globalThis.chrome?.storage, onChange } = {}) {
  storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes[CHOSEN_KEY]) return;
    chosen = changes[CHOSEN_KEY].newValue || null;
    onChange?.();
  });
  await readLocale(storage);
}

/** 命名占位符换成 $1..$n，只留文字 */
const flatten = (messages) => Object.fromEntries(Object.entries(messages).map(([key, { message, placeholders }]) => [
  key, message.replace(/\$(\w+)\$/g, (_, name) => placeholders?.[name.toLowerCase()]?.content ?? ''),
]));

/** 按用户的选择准备好条目；只能在扩展页面或后台调用。扩展更新后要再跑一次，条目才是新版本的 */
export async function applyLanguage(choice, { storage = chrome.storage, runtime = chrome.runtime } = {}) {
  const language = normalizeLanguage(choice);
  if (language === 'auto') { await storage.local.remove(CHOSEN_KEY); return; }
  const response = await fetch(runtime.getURL(`_locales/${DIRS[language]}/messages.json`));
  await storage.local.set({ [CHOSEN_KEY]: { language, messages: flatten(await response.json()) } });
}
