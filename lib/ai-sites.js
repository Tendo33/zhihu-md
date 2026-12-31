/**
 * The AI sites a question can be taken to, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * A site is always opened empty: the text is on the clipboard, and pasting and sending stay with the reader.
 */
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
 */
export async function openAiSite(site, tab, files = []) {
  const beside = tab?.id == null ? {} : { index: tab.index + 1, openerTabId: tab.id };
  const open = (tab) => chrome.tabs.create({ ...tab, ...beside }).catch(() => chrome.tabs.create(tab));
  const [front, ...behind] = [site?.url, ...files.filter((url) => url !== tab?.url)].filter(Boolean);
  for (const url of behind.reverse()) await open({ url, active: false }); // each goes right after the page, so the last one opened comes first
  return front ? open({ url: front }) : null;
}

/** A web page cannot open tabs itself, so it names a site from the list above and the background opens it. Any other name does nothing. */
export const OPEN_AI_SITE = 'openAiSite';
export async function openAiSiteFor(id, tab, files = []) {
  const site = Object.hasOwn(AI_SITES, id) ? AI_SITES[id] : null;
  const pages = Array.isArray(files) ? files.filter(isWebPage).slice(0, 8) : [];
  if (!site || (!site.url && !pages.length)) return { ok: false };
  try { await openAiSite(site, tab, pages); return { ok: true }; } catch { return { ok: false }; }
}
