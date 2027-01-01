/**
 * Questions that have not reached an AI yet: closing the popup, signing in or moving on to the publisher's page must not
 * lose them. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Kept in the browser's memory only (chrome.storage.session), never on disk, and forgotten after half an hour or once asked.
 */
export const UNASKED_KEY = 'unasked';
const KEEP_MS = 30 * 60 * 1000;
const MOST = 10;

const area = () => chrome.storage.session; // not there in every browser: then nothing is kept
let queue = Promise.resolve();

const fresh = (list, now) => (Array.isArray(list) ? list : []).filter((x) => now - x.at < KEEP_MS);
const same = (x, ids) => x.ids.some((id) => ids.includes(id));

function change(edit) {
  queue = queue.then(async () => {
    const { [UNASKED_KEY]: list } = await area().get(UNASKED_KEY);
    const next = edit(fresh(list, Date.now()));
    if (next) await area().set({ [UNASKED_KEY]: next.slice(0, MOST) });
  }).catch(() => {});
  return queue;
}

/**
 * @typedef {{ question: string, preset?: string, others?: string[], why?: ''|'typed'|'unread'|'partly' }} Unasked
 *   others: keys of the notes that were to come along; why: '' when it was cut short, 'typed' when it was never sent
 * @param {string[]} ids everything this note is known by, so another page about it finds the question too
 * @param {Unasked} what
 */
export const keepQuestion = (ids, what) => change((list) => [{ ...what, ids, at: Date.now() }, ...list.filter((x) => !same(x, ids))]);

/** Asked, or not wanted any more */
export const dropQuestion = (ids) => change((list) => (list.some((x) => same(x, ids)) ? list.filter((x) => !same(x, ids)) : null));

/** @returns {Promise<Unasked|null>} */
export async function keptQuestion(ids) {
  await queue;
  try {
    const { [UNASKED_KEY]: list } = await area().get(UNASKED_KEY);
    return fresh(list, Date.now()).find((x) => same(x, ids)) || null;
  } catch { return null; }
}

/** Background: lets the round button on the page keep and find them as well */
export function shareWithPages() {
  try { area()?.setAccessLevel?.({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' })?.catch?.(() => {}); } catch { /* the popup still has them */ }
}
