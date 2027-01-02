/**
 * What a reader has asked an AI so far, so that the welcome page can tick it off and the ask box can mention, a few times,
 * that one passage can be asked about as well. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Only when, never what: the time of the last question about a whole note and of the last one about a passage.
 */
export const ASKED_KEY = 'askedAbout';
const TIMES = 5; // after that the tip has been read, or is not wanted

const load = async () => (await chrome.storage.local.get({ [ASKED_KEY]: {} }))?.[ASKED_KEY] || {};
const add = async (patch) => { await chrome.storage.local.set({ [ASKED_KEY]: { ...await load(), ...patch } }); };

/** @param {'note'|'passage'} what the question and the text are on the clipboard */
export const markAsked = (what) => add({ [what]: Date.now() }).catch(() => {});

/** Mentions passages with `show`, unless that is known by now. A time counts unless `show` says it found no room: false */
export async function offerPassageTip(show) {
  try {
    const { passage, tips = 0 } = await load();
    if (passage || tips >= TIMES || show() === false) return;
    await add({ tips: tips + 1 });
  } catch { /* only a tip */ }
}
