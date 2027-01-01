/**
 * Exported Markdown → DOM for the preview page, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared). The packages are dependencies of each extension.
 */
import createDOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';
import mathPlugin from '@vscode/markdown-it-katex';
import { authorYear } from './named-refs.js';
import { outsideCode } from './note-parts.js';

// MathML needs neither KaTeX's stylesheet nor its fonts
// Plain TeX that old papers still use
const macros = { '\\eqalign': '\\begin{aligned}#1\\end{aligned}' };
const math = { output: 'mathml', throwOnError: false, strict: 'ignore', macros };
const md = new MarkdownIt({ html: true, linkify: false }).use(mathPlugin.default || mathPlugin, math);
md.disable('reference'); // “[^1]: https://x.test” is a footnote; read as the address of a link, it would vanish

md.inline.ruler.before('link', 'footnote_mark', (state, silent) => {
  const found = /^\[\^([^\]\s]+)\](:?)/.exec(state.src.slice(state.pos, state.pos + 80));
  if (!found) return false;
  if (!silent) {
    const open = state.push('sup_open', 'sup', 1);
    const own = found[2] && state.pos === 0; // the entry itself, not a mention of it
    open.attrSet('class', `${own ? 'no' : 'cite'}${found[1].startsWith('note-') ? ' remark' : ''}`);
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

const ADDRESS = /https?:\/\/[^\s<>"“”，。；）]+/g;
/** “(see https://x.test/a_(b)).”: the full stop and the bracket that was opened before it belong to the sentence */
function addressOf(found) {
  let url = found;
  for (;;) {
    const last = url.at(-1);
    const extra = /[.,;:!?'’\]]/.test(last) || (last === ')' && url.split(')').length > url.split('(').length);
    if (!extra) return url;
    url = url.slice(0, -1);
  }
}

/** Addresses printed in a reference can be opened */
function linkAddresses(root) {
  const nodes = [];
  const walk = (el) => el.childNodes.forEach((node) => { if (node.nodeType === 3) nodes.push(node); else if (!/^(?:A|CODE|MATH)$/i.test(node.nodeName)) walk(node); });
  walk(root);
  for (const node of nodes) {
    const parts = [];
    let from = 0;
    for (const found of node.data.matchAll(ADDRESS)) {
      const url = addressOf(found[0]);
      const a = node.ownerDocument.createElement('a');
      a.setAttribute('href', url);
      a.textContent = url;
      parts.push(node.data.slice(from, found.index), a);
      from = found.index + url.length;
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(from));
  }
}

/** A reference or footnote: its number stands beside the text. Papers read from a PDF have “[12] Li E, …” as plain paragraphs; one alone could be anything. */
function markEntries(fragment) {
  const numberOf = (el) => (el?.tagName === 'P' && el.firstChild?.nodeType === 3 ? Number(/^\[(\d{1,4})\]\s/.exec(el.firstChild.data)?.[1] ?? NaN) : NaN);
  const plain = Array.from(fragment.querySelectorAll('p')).map((p) => [p, numberOf(p)]).filter(([, n]) => n >= 0)
    .filter(([p, n]) => numberOf(p.previousElementSibling) === n - 1 || numberOf(p.nextElementSibling) === n + 1);
  for (const [p, n] of plain) {
    const no = p.ownerDocument.createElement('span');
    no.className = 'no';
    no.textContent = `[${n}]`;
    p.firstChild.data = p.firstChild.data.replace(/^\[\d+\]/, '');
    p.prepend(no);
  }
  for (const no of fragment.querySelectorAll('p > .no:first-child')) {
    const next = no.nextSibling;
    if (next?.nodeType === 3) next.data = next.data.trimStart();
    no.append(' '); // selected text still reads “[1] Li E”, and the first line starts where the others do
    no.parentElement.classList.add('entry');
    linkAddresses(no.parentElement);
  }
}

const FEWEST = 5;
/** References without numbers, as papers that write “Smith et al., 2020” list them: most points of the list name an author and a year */
function markNamed(fragment) {
  const points = Array.from(fragment.querySelectorAll('ul > li'));
  const refs = points.filter((li) => li.textContent.length > 40 && authorYear(li.textContent));
  if (refs.length < FEWEST || refs.length < points.length * 0.6) return;
  for (const li of refs) { li.classList.add('ref'); linkAddresses(li); }
}

const SHORT_VALUE = 22;
/** “42 (36.8)”, “0.41–1.45”, “<.001”: numbers that belong together, with no words in between */
const isValue = (text) => text.length <= SHORT_VALUE && /\d/.test(text) && !/\p{L}{3}/u.test(text);

const SHORT_LABEL = 8; // a column name this short stays on one line
const LONG_CELL = 40;

/** The header cell cut at its top-level “ / ”: “Books / Recall” is [Books, Recall], each a list of nodes */
function partsOf(cell) {
  const parts = [[]];
  for (const node of Array.from(cell.childNodes)) {
    if (node.nodeType !== 3) { parts.at(-1).push(node); continue; }
    node.textContent.split(/\s\/\s/).forEach((text, i) => {
      if (i) parts.push([]);
      if (text.trim()) parts.at(-1).push(node.ownerDocument.createTextNode(text));
    });
  }
  return parts;
}

/**
 * A Markdown table has one header row, so the note names the group in every column (“Books / Recall | Books / NDCG”).
 * To read, neighbours with the same group get it back as one cell above them.
 */
function stackHeader(table) {
  const [row, more] = table.tHead?.rows ?? [];
  if (!row || more || Array.from(row.cells).some((cell) => cell.colSpan > 1 || cell.rowSpan > 1)) return;
  const names = Array.from(row.cells, (cell) => {
    const parts = partsOf(cell);
    return { cell, parts, keys: parts.map((nodes) => nodes.map((node) => node.outerHTML ?? node.textContent.trim()).join('')), depth: 0 };
  });
  const sameGroup = (a, b, level) => a && b && [a, b].every((n) => n.keys.length > level + 1 && n.depth >= level)
    && a.keys.slice(0, level + 1).every((key, i) => key && key === b.keys[i]);
  const levels = []; // per level: the cells of each group
  for (let level = 0; ; level += 1) {
    const groups = [];
    names.forEach((name, i) => {
      if (sameGroup(names[i - 1], name, level)) groups.at(-1).push(name); else groups.push([name]);
    });
    const real = groups.filter((group) => group.length > 1);
    if (!real.length) break;
    real.flat().forEach((name) => { name.depth = level + 1; });
    levels.push(real);
  }
  if (!levels.length) return;
  const rows = [row, ...levels.map(() => table.tHead.appendChild(row.cloneNode(false)))];
  const between = () => row.ownerDocument.createTextNode(' / ');
  for (const name of names) {
    levels.slice(0, name.depth).forEach((groups, level) => {
      const group = groups.find((g) => g[0] === name);
      if (!group) return;
      const cell = name.cell.cloneNode(false);
      cell.colSpan = group.length;
      cell.scope = 'colgroup';
      cell.append(...name.parts[level]);
      rows[level].append(cell);
    });
    name.cell.replaceChildren(...name.parts.slice(name.depth).flatMap((nodes, i) => (i ? [between(), ...nodes] : nodes)));
    if (rows.length - name.depth > 1) name.cell.rowSpan = rows.length - name.depth;
    rows[name.depth].append(name.cell);
    const label = name.cell.cloneNode(true);
    label.querySelectorAll('annotation').forEach((source) => source.remove());
    if (name.depth && label.textContent.trim().length <= SHORT_LABEL) name.cell.classList.add('short');
  }
}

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
    markEntries(fragment);
    markNamed(fragment);
    for (const a of fragment.querySelectorAll('a[href]')) {
      if (/^https?:/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.removeAttribute('href');
    }
    for (const img of fragment.querySelectorAll('img')) {
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
    }
    for (const table of fragment.querySelectorAll('table')) {
      stackHeader(table);
      ruleTable(table);
      for (const cell of table.querySelectorAll('td')) if (isValue(cell.textContent.trim())) cell.classList.add('value');
      const box = win.document.createElement('div');
      box.className = 'wide';
      table.replaceWith(box);
      box.append(table);
    }
    return fragment;
  };
}
