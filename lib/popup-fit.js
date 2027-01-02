/**
 * Keeps everything in the popup within reach without scrolling: a browser popup is at most 600px tall.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * What is said and what can be clicked stays; what repeats it gives way, one step at a time and only as far as needed:
 * the last line while “More” is open (version, other ways to export) unless it has something to click, the hint about passages, the line under each question, then what the result has said again anyway and the facts about the note, and last of all
 * what the numbered steps are for and the air between the lines. What a small action is for is said only where there is room left over.
 */
export const MAX_HEIGHT = 600;
/** What each one gives up is in popup.css. What is above the result goes last: the result appears where the click was */
const STEPS = ['is-slim', 'is-told', 'is-lean', 'is-cut', 'is-nameless', 'is-bare'];

/** Moving something drops the focus on it */
export function move(what, put) {
  const had = what.contains(document.activeElement) && document.activeElement;
  put();
  if (had) had.focus({ preventScroll: true });
}

/**
 * @param {object} o
 * @param {Element} o.pop the whole popup
 * @param {Element} o.body the part that scrolls
 * @param {Element} o.ask the questions
 * @param {Element} o.recent
 * @param {Element} o.toRecent the way to the recent exports while they are not shown
 * @param {boolean} o.recentAsked someone went there: they stay, and the popup scrolls
 * @param {boolean} o.tucked there is something to do on this page: the recent exports wait behind their link
 * @returns {boolean} whether everything is in view
 */
export function fitPopup({ pop, body, ask, recent, toRecent, recentAsked, tucked }) {
  const tall = () => body.scrollHeight > body.clientHeight + 1 || pop.offsetHeight > MAX_HEIGHT;
  const rows = [...recent.querySelectorAll('li')];
  for (const row of rows) row.hidden = false;
  recent.hidden = !rows.length || (tucked && !recentAsked);
  toRecent.hidden = !rows.length || !tucked || Boolean(recentAsked);
  ask.classList.remove('is-tipless', 'is-tight');
  pop.classList.remove('is-footless', ...STEPS, 'is-snug');
  pop.classList.add('is-terse');
  if (recentAsked) return true;
  const needs = (step) => { if (tall()) pop.classList.add(step); };
  while (!recent.hidden && rows.length > 1 && tall()) rows.pop().hidden = true;
  needs('is-footless');
  if (tall()) ask.classList.add('is-tipless'); // the hint has other places
  if (tall()) ask.classList.add('is-tight'); // the questions stay in view, only shorter
  STEPS.forEach(needs);
  needs('is-snug');
  if (tall()) return false;
  pop.classList.remove('is-terse');
  if (tall()) pop.classList.add('is-terse');
  return true;
}
