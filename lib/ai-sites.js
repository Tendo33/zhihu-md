/**
 * The AI sites a question can be taken to, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * A site is always opened empty: the text is on the clipboard, and pasting and sending stay with the reader.
 */
import { TAB_OPEN, rememberGiven, tabOpen } from './follow.js';
import { isWebPage } from './remedy.js';

export const AI_SITES = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
  deepseek: { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  kimi: { name: 'Kimi', url: 'https://www.kimi.com/' },
  doubao: { name: 'Doubao', zh: '豆包', url: 'https://www.doubao.com/chat/' },
  none: { name: '', url: '' },
};

/**
 * Opens the chosen site next to the page; nothing of the note is in the address.
 * files: pictures or a PDF the text lacks. They open behind it, and first: a popup is gone once the site is in front.
 * One that is the page itself is open already.
 * given: what the clipboard holds of which note, see follow.js; back: the tab of the chat the question goes on in.
 */
export async function openAiSite(site, tab, files = [], { given = null, back = null } = {}) {
  const beside = tab?.id == null ? {} : { index: tab.index + 1, openerTabId: tab.id };
  const open = (tab) => chrome.tabs.create({ ...tab, ...beside }).catch(() => chrome.tabs.create(tab));
  const [front, ...behind] = [site?.url, ...files.filter((url) => url !== tab?.url)].filter(Boolean);
  for (const url of behind.reverse()) await open({ url, active: false }); // each goes right after the page, so the last one opened comes first
  if (!front) return null;
  if (!site?.url) return open({ url: front }); // only the files
  const id = site.id || Object.keys(AI_SITES).find((key) => AI_SITES[key].url === site.url);
  if (back != null) {
    const there = await chrome.tabs.get(back).catch(() => null);
    if (there) {
      if (given) await rememberGiven(given, id, back);
      if (there.windowId !== tab?.windowId) await chrome.windows?.update(there.windowId, { focused: true }).catch(() => {});
      return chrome.tabs.update(back, { active: true }).catch(() => null);
    }
  }
  if (!given || !chrome.storage?.session) return open({ url: front });
  const made = await open({ url: front, active: false });
  if (made?.id == null) return made;
  await rememberGiven(given, id, made.id);
  return chrome.tabs.update(made.id, { active: true }).catch(() => null); // closed again already
}

/** A web page cannot open tabs itself, so it names a site from the list above and the background opens it. Any other name does nothing. */
export const OPEN_AI_SITE = 'openAiSite';
export async function openAiSiteFor(id, tab, files = [], { given, back } = {}) {
  const site = Object.hasOwn(AI_SITES, id) ? AI_SITES[id] : null;
  const pages = Array.isArray(files) ? files.filter(isWebPage).slice(0, 8) : [];
  if (!site || (!site.url && !pages.length)) return { ok: false };
  const known = Array.isArray(given?.ids) && Array.isArray(given?.parts) ? { ids: given.ids.map(String).slice(0, 20), parts: given.parts.map(String).slice(0, 2000), all: given.all === true } : null;
  try { await openAiSite({ ...site, id }, tab, pages, { given: known, back: Number.isInteger(back) ? back : null }); return { ok: true }; } catch { return { ok: false }; }
}

/** Background: whether the tab of a chat is still there */
export { TAB_OPEN };
export const aiTabOpen = async (id) => ({ open: Number.isInteger(id) && await tabOpen(id) });
