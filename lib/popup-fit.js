/**
 * Keeps everything in the popup within reach without scrolling: a browser popup is at most 600px tall.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * What is said and what can be clicked stays; what repeats it gives way, one step at a time and only as far as needed:
 * the recent exports, the line under each question, the small actions (they move into the last line, which never
 * scrolls), then what the result has said again anyway and the facts about the note, and last of all what the numbered steps are for. What a small action is for is said
 * only where there is room left over.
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
 * @param {boolean} o.recentAsked someone went there: it stays, and the popup scrolls
 * @param {Element} o.rest where the small actions are when there is room
 * @param {Element} o.quiet the small actions
 * @param {Element} o.foot the last line
 */
export function fitPopup({ pop, body, ask, recent, toRecent, recentAsked, rest, quiet, foot }) {
  const tall = () => body.scrollHeight > body.clientHeight + 1 || pop.offsetHeight > MAX_HEIGHT;
  const rows = [...recent.querySelectorAll('li')];
  for (const row of rows) row.hidden = false;
  recent.hidden = !rows.length;
  toRecent.hidden = true;
  ask.classList.remove('is-tight');
  pop.classList.remove(...STEPS);
  pop.classList.add('is-terse');
  // measured as if the small actions were in their own line: `rest` keeps the room while they are away
  rest.hidden = quiet.hidden;
  const settle = (low) => {
    rest.hidden = low || quiet.hidden;
    pop.classList.toggle('is-low', low);
    if (foot.contains(quiet) !== low) move(quiet, () => (low ? foot.prepend(quiet) : rest.append(quiet)));
  };
  if (recentAsked) { settle(false); return; }
  while (rows.length > 1 && tall()) rows.pop().hidden = true;
  if (rows.length && tall()) { recent.hidden = true; toRecent.hidden = false; }
  if (tall()) ask.classList.add('is-tight'); // the questions stay in view, only shorter
  settle(!quiet.hidden && tall());
  const cramped = () => foot.contains(quiet) && quiet.scrollWidth > quiet.clientWidth + 1; // too many for one line
  if (cramped()) settle(false);
  for (const step of STEPS) if (tall()) pop.classList.add(step);
  if (tall()) return;
  pop.classList.remove('is-terse');
  if (tall() || cramped()) pop.classList.add('is-terse');
}
