/**
 * The AI sites a question can be taken to, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * A site is always opened empty: the text is on the clipboard, and pasting and sending stay with the reader.
 */
export const AI_SITES = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
  deepseek: { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  kimi: { name: 'Kimi', url: 'https://www.kimi.com/' },
  doubao: { name: 'Doubao', zh: '豆包', url: 'https://www.doubao.com/chat/' },
  none: { name: '', url: '' },
};

/** Opens the chosen site next to the page; nothing of the note is in the address */
export function openAiSite(site, tab) {
  const beside = tab?.id == null ? {} : { index: tab.index + 1, openerTabId: tab.id };
  return chrome.tabs.create({ url: site.url, ...beside }).catch(() => chrome.tabs.create({ url: site.url }));
}

/** A web page cannot open tabs itself, so it names a site from the list above and the background opens it. Any other name does nothing. */
export const OPEN_AI_SITE = 'openAiSite';
export async function openAiSiteFor(id, tab) {
  const site = Object.hasOwn(AI_SITES, id) && AI_SITES[id];
  if (!site?.url) return { ok: false };
  try { await openAiSite(site, tab); return { ok: true }; } catch { return { ok: false }; }
}
