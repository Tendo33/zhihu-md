/**
 * Asking about several notes at once: the ones already open in the same window. Shared by the to-Markdown popups.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Nothing is collected or kept: the open tabs are the list, and closing one takes it off.
 */
export const MOST = 9; // others next to the current one: more than ten long papers no longer fit in one chat
const AT_ONCE = 3;
const WAKE_MS = 20000;
const POLL_MS = 300;

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * The other open tabs that hold a note of this extension, each note once
 * @param {object} tab the current one
 * @param {(tab: object) => { key: string, title: string, by?: string, what?: string }|null|Promise<object|null>} sibling key: the same for two addresses of one note; `by`: who wrote it; `what`: the kind of page, for the list
 * @param {string[]} [ids] every other name of the current note: the same article open on another site is not another one
 * @returns {Promise<{ self: object|null, others: { key: string, title: string, by?: string, tab: object }[] }>}
 */
export async function openNotes(tab, sibling, ids = []) {
  const know = async (x) => { try { return await sibling(x); } catch { return null; } };
  const [self, tabs] = await Promise.all([know(tab), chrome.tabs.query({ currentWindow: true }).catch(() => [])]);
  if (!self) return { self: null, others: [] };
  const found = await Promise.all(tabs.filter((x) => x.id !== tab.id && x.url).map(async (x) => ({ tab: x, ...await know(x) })));
  const seen = new Set([self.key, ...ids]);
  const others = found.filter(({ key }) => key && !seen.has(key) && seen.add(key));
  return { self, others: others.slice(0, MOST) };
}

/** A tab the browser put to sleep has no page to read: load it again, in the background, and wait */
async function awake(tab, wakeMs) {
  let now = await chrome.tabs.get(tab.id);
  if (now.discarded || now.status === 'unloaded') await chrome.tabs.reload(tab.id);
  else if (now.status !== 'loading') return now;
  for (const until = Date.now() + wakeMs; Date.now() < until;) {
    await sleep(POLL_MS);
    now = await chrome.tabs.get(tab.id);
    if (now.status === 'complete' && !now.discarded) return now;
  }
  throw Object.assign(new Error('still loading'), { code: 'slow' });
}

/**
 * Reads the current note and the chosen others, a few at a time, and keeps their order
 * @param {object} deps
 * @param {() => Promise<object>} deps.readSelf
 * @param {(tab: object, other: object) => Promise<object>} deps.readOther
 * @param {(done: number, total: number) => void} deps.onRead
 * @param {AbortSignal} [deps.signal] no further tab is read, or woken up, after it
 * @param {() => void} [deps.onSelfLost] the current note could not be read, so there is nothing to ask about yet: the others are not waited for
 * @returns {Promise<{ self: object, others: { note: object, got: object }[] }>} got.code 'closed' | 'slow' when the tab itself was the trouble
 */
export async function readMany(others, { readSelf, readOther, onRead, onSelfLost = () => {}, wakeMs = WAKE_MS, signal }) {
  const results = [];
  let next = 0;
  let done = 0;
  const jobs = [readSelf, ...others.map((other) => async () => {
    let tab;
    try { tab = await awake(other.tab, wakeMs); } catch (error) { return { ok: false, code: error.code || 'closed' }; }
    return readOther(tab, other);
  })];
  onRead(0, jobs.length);
  let giveUp;
  const selfLost = new Promise((resolve) => { giveUp = resolve; });
  const all = Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < jobs.length && !signal?.aborted) {
      const at = next;
      next += 1;
      results[at] = await jobs[at]().catch(() => ({ ok: false }));
      if (at === 0 && !results[at]?.ok) { onSelfLost(); giveUp(); }
      done += 1;
      onRead(done, jobs.length);
    }
  }));
  await Promise.race([all, selfLost]);
  const [self, ...rest] = results;
  return { self, others: rest.map((got, i) => ({ note: others[i], got })) };
}
