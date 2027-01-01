/**
 * Exported Markdown → DOM for the preview page, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared). The packages are dependencies of each extension.
 */
import createDOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';
import mathPlugin from '@vscode/markdown-it-katex';
import { outsideCode } from './note-parts.js';

// MathML needs neither KaTeX's stylesheet nor its fonts
// Plain TeX that old papers still use
const macros = { '\\eqalign': '\\begin{aligned}#1\\end{aligned}' };
const math = { output: 'mathml', throwOnError: false, strict: 'ignore', macros };
const md = new MarkdownIt({ html: true, linkify: false }).use(mathPlugin.default || mathPlugin, math);

md.inline.ruler.before('link', 'footnote_mark', (state, silent) => {
  const found = /^\[\^([^\]\s]+)\](:?)/.exec(state.src.slice(state.pos, state.pos + 80));
  if (!found) return false;
  if (!silent) {
    state.push('sup_open', 'sup', 1);
    state.push('text', '', 0).content = `[${found[1].replace(/^note-/, '')}]`;
    state.push('sup_close', 'sup', -1);
  }
  state.pos += found[0].length;
  return true;
});

const CLEAN = {
  USE_PROFILES: { html: true, mathMl: true },
  ADD_TAGS: ['semantics', 'annotation'],
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio', 'source'],
  FORBID_ATTR: ['style', 'id', 'name', 'srcset'],
  ALLOW_DATA_ATTR: false,
  RETURN_DOM_FRAGMENT: true,
};

/** Cells of tables written as HTML keep their $…$ as text; render those too */
function renderCellMath(fragment, clean) {
  for (const cell of fragment.querySelectorAll('td, th')) {
    if (!cell.textContent.includes('$') || cell.querySelector('math')) continue;
    for (const node of Array.from(cell.childNodes)) {
      if (node.nodeType === 3 && /\$[^$]+\$/.test(node.data)) node.replaceWith(clean(md.renderInline(node.data)));
    }
  }
}

const LONG_CELL = 40;

/**
 * Lines follow the groups of a table with merged cells: a line runs the whole width or is left out, one darker line ends the header.
 * Notes rarely say which rows are the header, so a first row of headings counts, with the rows its cells reach into.
 */
function ruleTable(table) {
  const rows = Array.from(table.rows);
  if (!rows.length) return;
  const reach = rows.map((row, y) => Math.max(y, ...Array.from(row.cells, (cell) => Math.min(rows.length, y + cell.rowSpan) - 1)));
  const words = (cell) => cell.textContent.trim();
  const headings = (row) => row.cells.length > 0 && Array.from(row.cells).every((cell) => cell.tagName === 'TH' || !words(cell));
  let head = -1;
  if (table.tHead?.rows.length) head = table.tHead.rows.length - 1;
  else if (headings(rows[0])) {
    head = reach[0];
    const grouped = Array.from(rows[0].cells).some((cell) => cell.colSpan > 1);
    if (grouped && head === 0 && rows[reach[1] + 1] && !Array.from(rows[1].cells).some((cell) => /^\P{L}*\d/u.test(words(cell)))) head = reach[1];
  }
  let end = 0; // last row that a cell from above reaches into
  let start = 0;
  rows.forEach((row, y) => {
    end = Math.max(end, reach[y]);
    for (const cell of row.cells) if (y < head && cell.colSpan > 1 && cell.rowSpan === 1) cell.classList.add('over');
    if (y <= head) row.classList.add('heading', y === head ? 'head' : 'joined');
    if (end > y) return;
    if (y > start && y > head) {
      table.classList.add('merged');
      const group = rows.slice(Math.max(start, head + 1), y);
      const long = group.some((r) => Array.from(r.cells).some((cell) => cell.rowSpan === 1 && cell.textContent.length > LONG_CELL));
      if (!long) group.forEach((r) => r.classList.add('joined'));
    }
    start = y + 1;
  });
}

export function createNoteRenderer(win = globalThis.window) {
  const purify = createDOMPurify(win);
  const clean = (html) => purify.sanitize(html, CLEAN);
  return (markdown) => {
    const source = outsideCode(String(markdown), (prose) => prose
      .replace(/^\[\^[^\]\s]+\]:/gm, '\n$&') // one definition per paragraph
      .replace(/([\p{L}\d])?(\$(?:\\[a-z]+|[<>=~])\$)(?=([\p{L}\d])?)/giu, (_, before, symbol, after) => `${before ? `${before}\u200a` : ''}${symbol}${after ? '\u200a' : ''}`)); // 4$\pm$1: a $ next to a digit or letter is read as money
    const fragment = clean(md.render(source));
    renderCellMath(fragment, clean);
    for (const a of fragment.querySelectorAll('a[href]')) {
      if (/^https?:/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.removeAttribute('href');
    }
    for (const img of fragment.querySelectorAll('img')) {
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
    }
    for (const table of fragment.querySelectorAll('table')) {
      ruleTable(table);
      const box = win.document.createElement('div');
      box.className = 'wide';
      table.replaceWith(box);
      box.append(table);
    }
    return fragment;
  };
}
