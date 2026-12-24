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
      const box = win.document.createElement('div');
      box.className = 'pv-wide';
      table.replaceWith(box);
      box.append(table);
    }
    return fragment;
  };
}
