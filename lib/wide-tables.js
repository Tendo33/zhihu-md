/*
 * Tables (and formulas) wider than the text: first use the empty margin beside it, then smaller type, then let “42 (36.8)” break; what still does not fit slides, and shows that it does.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { placed, shareRoom } from './column-widths.js';
import { stackRows } from './formula-lines.js';

const STATES = ['wider', 'tight', 'breaks', 'slides', 'long', 'more-before', 'more-after'];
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

const LONG_WORD = /\S{25}/;
const TALL = 0.4; // of the window: a row higher than that is hard to read across
const WRAPS = 40; // lower than that, every row is one line
const LONG = 110; // four lines: what stands beside them starts at the top too
const tallestRow = (box) => Math.max(0, ...Array.from(box.querySelector('table').rows, (row) => row.offsetHeight));
const textWidth = (cell) => { const range = document.createRange(); range.selectNodeContents(cell); return range.getBoundingClientRect().width; };

/** Gives long sentences the room that short words leave. Kept only where the table gets clearly lower. */
function shareColumns(boxes) {
  const tables = boxes.map((box) => ({ box, table: box.querySelector('table') })).filter(({ box, table }) => table?.rows.length && tallestRow(box) > WRAPS);
  for (const t of tables) { t.before = t.table.offsetHeight; t.width = t.table.offsetWidth; t.cells = placed(t.table); }
  for (const { box } of tables) box.classList.add('one-line');
  for (const t of tables) for (const c of t.cells) c.text = textWidth(c.cell);
  for (const { box } of tables) { box.classList.remove('one-line'); box.classList.add('narrowest'); }
  for (const t of tables) {
    t.least = [];
    for (const c of t.cells) if (c.cell.colSpan === 1) t.least[c.col] ||= c.cell.getBoundingClientRect().width;
    const style = getComputedStyle(t.cells[0].cell);
    t.pad = parseFloat(style.paddingRight) || 0;
    t.line = parseFloat(style.lineHeight) || 20;
    t.room = t.box.clientWidth;
  }
  for (const { box } of tables) box.classList.remove('narrowest');
  const changed = tables.filter((t) => {
    if (t.least.length < 2 || [...t.least].some((w) => !w)) return false; // a column of merged cells only
    const cells = t.cells.filter((c) => c.cell.colSpan === 1).map((c) => ({ row: c.row, col: c.col, text: c.text, pad: t.pad, rows: c.cell.rowSpan }));
    const slides = t.box.classList.contains('slides');
    const most = (col) => (slides ? t.room * (col ? 0.8 : 0.4) : Infinity); // a sentence is read without sliding, beside the names that stay
    let wide = Math.max(t.room, t.width);
    let share = shareRoom(cells, t.least, wide, most);
    while (slides && share.tallest * t.line > globalThis.innerHeight * TALL && wide < t.room * 2.5) { wide *= 1.15; share = shareRoom(cells, t.least, wide, most); }
    const group = document.createElement('colgroup');
    for (const width of share.widths) { const col = document.createElement('col'); col.style.width = `${width}px`; group.append(col); }
    t.table.prepend(group);
    t.table.style.width = `${share.widths.reduce((a, b) => a + b, 0)}px`;
    return true;
  });
  const worse = changed.map((t) => t.table.offsetHeight > t.before * 0.95);
  changed.forEach((t, i) => { if (worse[i]) plain(t.table); });
}

/** An address or a name of 60 letters may break at its joints: it alone would make the table wider than the window. Nothing is added to the text. */
export function looseLongWords(box) {
  const texts = [];
  const walk = (el) => el.childNodes.forEach((node) => { if (node.nodeType === 3) texts.push(node); else if (node.nodeType === 1 && !/^(?:math|svg)$/i.test(node.nodeName)) walk(node); });
  for (const cell of box.querySelectorAll('td, th')) walk(cell);
  for (const node of texts) {
    if (!LONG_WORD.test(node.data)) continue;
    const pieces = node.data.split(/(?<=[/._?&=-])(?=[^\s/._?&=-])/);
    node.replaceWith(...pieces.flatMap((piece, i) => (i ? [document.createElement('wbr'), piece] : [piece])));
  }
}

/** Says above the table that it slides, in words; drawn by the style sheet, so it is no part of the note */
function sayHint(box, words) {
  const before = box.previousElementSibling;
  const there = before?.classList.contains('slide-hint') ? before : null;
  if (!box.classList.contains('slides') || !words) { there?.remove(); return; }
  const line = there || document.createElement('div');
  line.className = 'slide-hint';
  line.setAttribute('aria-hidden', 'true'); // the label of the table says it
  const columns = Math.max(...Array.from(box.querySelector('table').rows, (row) => Array.from(row.cells).reduce((sum, cell) => sum + cell.colSpan, 0)));
  line.dataset.say = words(columns);
  if (!there) box.before(line);
}

const plain = (table) => { table?.querySelector('colgroup')?.remove(); table?.style.removeProperty('width'); };

/** Each step is measured for all boxes before any of them changes: a paper can have a hundred tables. */
export function fitTables(boxes, label, hint) {
  for (const box of boxes) {
    box.classList.remove(...STATES);
    plain(box.querySelector('table'));
    for (const cell of box.querySelectorAll('.pinned')) cell.classList.remove('pinned');
    for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
  }
  let left = boxes;
  for (const state of ['wider', 'tight', 'breaks', 'slides']) {
    left = left.filter(tooWide);
    if (state === 'slides') for (const box of left) box.classList.remove('breaks'); // it slides anyway
    for (const box of left) box.classList.add(state);
  }
  const tall = boxes.filter((box) => !box.classList.contains('wider') && tallestRow(box) > globalThis.innerHeight * TALL);
  for (const box of tall) box.classList.add('wider');
  shareColumns(boxes);
  // a row taller than the window is never seen whole: then sliding is the lesser evil
  const towering = boxes.filter((box) => !left.includes(box) && box.querySelector('table')?.rows[0]?.cells.length > 2 && tallestRow(box) > globalThis.innerHeight);
  for (const box of towering) { plain(box.querySelector('table')); box.classList.add('tight', 'slides'); }
  shareColumns(towering);
  for (const box of towering) if (!tooWide(box)) box.classList.remove('slides');
  left = boxes.filter((box) => box.classList.contains('slides'));
  const long = boxes.filter((box) => tallestRow(box) > LONG);
  for (const box of long) box.classList.add('long');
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
  for (const box of boxes) sayHint(box, hint);
}

/** Keeps tables fitted while sections open and the window changes; give it each new piece of the page */
export function watchTables(label, hint) {
  const all = new Set();
  const fittedFor = new WeakMap();
  const room = (box) => `${box.parentElement?.clientWidth ?? 0} ${globalThis.innerWidth}`;
  const refit = (boxes) => {
    const stale = [...boxes].filter((box) => box.clientWidth > 0 && fittedFor.get(box) !== room(box));
    if (!stale.length) return;
    fitTables(stale, label, hint);
    for (const box of stale) fittedFor.set(box, room(box));
  };
  const seen = new ResizeObserver((found) => refit(found.map((entry) => entry.target)));
  globalThis.addEventListener('resize', () => refit(all)); // the margin can grow while the text column stays as it is
  return (root) => {
    for (const box of root.querySelectorAll('.wide')) {
      all.add(box);
      looseLongWords(box);
      box.addEventListener('scroll', () => markEdges(box), { passive: true });
      seen.observe(box);
    }
  };
}

/** Rows set around their “=” stay so where they fit; where they do not, each becomes a line that can break. All are measured before any changes again. */
function fitRows(boxes, whole) {
  const stale = [];
  for (const box of boxes) {
    if (!whole.has(box)) whole.set(box, { math: box.firstElementChild.firstElementChild, room: 0 });
    const it = whole.get(box);
    const room = box.clientWidth;
    if (room && it.room !== room) { it.room = room; stale.push([box, box.firstElementChild, it.math]); }
  }
  for (const [box, lines, math] of stale) if (box.classList.contains('stacked')) { box.classList.remove('stacked'); lines.replaceChildren(math); }
  const wide = stale.filter(([box, lines]) => tooWide(box) || tooWide(lines)); // the number beside it must stay clear
  for (const [box, lines, math] of wide) { lines.replaceChildren(...stackRows(math)); box.classList.add('stacked'); }
}

/** What is left of a long formula once it has been broken into lines slides like a table */
export function watchFormulas(label) {
  const whole = new WeakMap();
  const seen = new ResizeObserver((found) => {
    const boxes = found.map((entry) => entry.target);
    fitRows(boxes.filter((box) => box.classList.contains('rows')), whole);
    const sliding = boxes.map((box) => tooWide(box) || (box.classList.contains('formula') && tooWide(box.firstElementChild))); // or it runs under its number
    boxes.forEach((box, i) => {
      const slides = sliding[i];
      if (slides === box.classList.contains('slides')) return;
      box.classList.toggle('slides', slides);
      for (const [name, value] of [['tabindex', '0'], ['role', 'group'], ['aria-label', label]]) if (slides) box.setAttribute(name, value); else box.removeAttribute(name);
    });
    boxes.forEach((box, i) => { if (sliding[i] || box.classList.contains('more-before') || box.classList.contains('more-after')) markEdges(box); });
  });
  return (root) => {
    for (const box of root.querySelectorAll('.formula, math[display="block"]')) {
      box.addEventListener('scroll', () => markEdges(box), { passive: true });
      seen.observe(box);
    }
  };
}
