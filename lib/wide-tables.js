/*
 * Tables wider than the text: first use the empty margin beside it, then smaller type, then let “42 (36.8)” break; what still does not fit slides, and shows that it does.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const STATES = ['wider', 'tight', 'breaks', 'slides', 'more-before', 'more-after'];
const tooWide = (box) => box.scrollWidth > box.clientWidth + 1;

/** The cells of the first column. A merged cell reaches into later rows, whose first cell then belongs to another column. */
export function firstColumn(table) {
  const cells = [];
  let covered = 0;
  for (const row of table.rows) {
    if (covered > 0) { covered -= 1; continue; }
    const cell = row.cells[0];
    if (!cell) continue;
    covered = cell.rowSpan - 1;
    if (cell.colSpan === 1) cells.push(cell);
  }
  return cells;
}

/** Marks on which side more columns wait */
export function markEdges(box) {
  const left = Math.abs(box.scrollLeft);
  box.classList.toggle('more-before', left > 1);
  box.classList.toggle('more-after', left + box.clientWidth < box.scrollWidth - 1);
}

/** Each step is measured for all boxes before any of them changes: a paper can have a hundred tables. */
export function fitTables(boxes, label) {
  for (const box of boxes) {
    box.classList.remove(...STATES);
    for (const cell of box.querySelectorAll('.pinned')) cell.classList.remove('pinned');
    for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
  }
  let left = boxes;
  for (const state of ['wider', 'tight', 'breaks', 'slides']) {
    left = left.filter(tooWide);
    if (state === 'slides') for (const box of left) box.classList.remove('breaks'); // it slides anyway
    for (const box of left) box.classList.add(state);
  }
  const pins = left.map((box) => {
    const cells = firstColumn(box.querySelector('table'));
    return cells.length > 1 && cells[0].offsetWidth <= box.clientWidth * 0.4 ? cells : []; // names that take half the room would hide the numbers
  });
  left.forEach((box, i) => {
    for (const cell of pins[i]) cell.classList.add('pinned');
    box.tabIndex = 0; // the arrow keys slide it
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    markEdges(box);
  });
}

/** Keeps tables fitted while sections open and the window changes; give it each new piece of the page */
export function watchTables(label) {
  const all = new Set();
  const fittedFor = new WeakMap();
  const room = (box) => `${box.parentElement?.clientWidth ?? 0} ${globalThis.innerWidth}`;
  const refit = (boxes) => {
    const stale = [...boxes].filter((box) => box.clientWidth > 0 && fittedFor.get(box) !== room(box));
    if (!stale.length) return;
    fitTables(stale, label);
    for (const box of stale) fittedFor.set(box, room(box));
  };
  const seen = new ResizeObserver((found) => refit(found.map((entry) => entry.target)));
  globalThis.addEventListener('resize', () => refit(all)); // the margin can grow while the text column stays as it is
  return (root) => {
    for (const box of root.querySelectorAll('.wide')) {
      all.add(box);
      box.addEventListener('scroll', () => markEdges(box), { passive: true });
      seen.observe(box);
    }
  };
}
