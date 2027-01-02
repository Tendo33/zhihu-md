/**
 * Asking once more about the same note: the chat it went to is still open in a tab, so the question goes back there and
 * brings only what was not given before. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Kept in the browser's memory only (chrome.storage.session): which tab, when, and a fingerprint of each part. Never the text.
 */
export const GIVEN_KEY = 'given';
const KEEP_MS = 6 * 60 * 60 * 1000;
const MOST = 20;

/** Tells one part from another without keeping it */
export function fingerprint(text) {
  const bare = String(text).replace(/\s+/g, '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < bare.length; i += 1) hash = Math.imul(hash ^ bare.charCodeAt(i), 0x01000193) >>> 0;
  return `${hash.toString(36)}.${bare.length.toString(36)}`;
}

/** What asking about these parts of a note hands over. all: nothing was left out */
export const givenOf = (parts, kept) => ({
  parts: parts.filter((part) => kept.has(part.id)).map((part) => fingerprint(part.text)),
  all: parts.length > 0 && parts.every((part) => kept.has(part.id)),
});

/** Which of the parts the chat already has */
export function hadBefore(parts, before) {
  const had = new Set(before?.parts);
  return new Set(parts.filter((part) => had.has(fingerprint(part.text))).map((part) => part.id));
}

const area = () => chrome.storage.session; // not there in every browser: then every question brings all it needs
const fresh = (list) => (Array.isArray(list) ? list : []).filter((x) => Date.now() - x.at < KEEP_MS);
const same = (x, ids, site) => x.site === site && x.ids.some((id) => ids.includes(id));
const load = async () => fresh((await area().get(GIVEN_KEY))[GIVEN_KEY]);

/**
 * Extension pages and the background, once the tab is known and before it comes to the front: a popup is gone then
 * @param {{ ids: string[], parts: string[], all?: boolean }} note
 */
export async function rememberGiven({ ids, parts, all = false }, site, tab) {
  try {
    const list = await load();
    const before = list.find((x) => same(x, ids, site) && x.tab === tab);
    const next = { ids: [...new Set([...ids, ...(before?.ids || [])])], site, tab, at: Date.now(), parts: [...new Set([...(before?.parts || []), ...parts])], all: all || Boolean(before?.all) };
    await area().set({ [GIVEN_KEY]: [next, ...list.filter((x) => !same(x, ids, site))].slice(0, MOST) });
  } catch { /* the next question brings everything again */ }
}

/** A web page cannot look at tabs: the background answers this */
export const TAB_OPEN = 'aiTabOpen';
export const tabOpen = (id) => Promise.resolve(chrome.tabs.get(id)).then(Boolean, () => false);
const stillOpen = (id) => (chrome.tabs?.get ? tabOpen(id) : chrome.runtime.sendMessage({ type: TAB_OPEN, action: TAB_OPEN, tab: id }).then((answer) => answer === true || answer?.open === true, () => false));

/** @returns {Promise<{ tab: number, parts: string[], all: boolean }|null>} the chat this note was taken to, while its tab is open */
export async function givenBefore(ids, site) {
  try {
    const found = (await load()).find((x) => same(x, ids, site));
    return found && await stillOpen(found.tab) ? found : null;
  } catch { return null; }
}
