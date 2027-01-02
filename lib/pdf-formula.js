/*
 * Formulas read from the text layer of a PDF: “[Formula, PDF p. 7] m = M/k_M”, one equation per line, with “(a + b)/c”, “√(…)”, “_{…}” and “^{…}”.
 * To read, they are drawn as formulas. What does not parse stays as the characters it is; nothing is left out.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const FORMULA = /^(```|~~~)[\s\S]*?^\1|^(\[Formula, PDF p\. \d+\]) (\S.*(?:\n(?!\[Formula, ).*\S.*)*)$/gm;
const WORD = /^(?:\p{L}|[.\d])(?:[\p{L}\p{N}\p{M}¯˜ˆ′'%]|\.(?=\d))*/u;
const OVERSIZED = /^[∑∏∫⋃⋂]/;
const LIMITS = /^(?:min|max|lim|sup|inf|arg ?min|arg ?max)$/;
const NUMBER = /^(\S.*) (\((?:[A-Z]|S)?\.?\d+(?:[.-]\d+)*[a-z]?\))$/; // “… = b (17)”: the number of the equation, not a factor
const CLOSE = { '(': ')', '[': ']', '{': '}' };

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/`/g, '&#96;');
const row = (parts) => (parts.length === 1 ? parts[0] : `<mrow>${parts.join('')}</mrow>`);

/** Where the bracket opened at `from` closes, or -1. What is inside “_{…}” counts on its own. */
function closing(text, from) {
  const open = text[from];
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    if (open !== '{' && /[_^]/.test(text[i]) && text[i + 1] === '{') { const end = closing(text, i + 1); if (end > 0) { i = end; continue; } }
    if (text[i] === open) depth += 1;
    else if (text[i] === CLOSE[open]) { depth -= 1; if (!depth) return i; }
  }
  return -1;
}

/** One thing and its scripts at `from`: { xml, end, inner } — inner is what a bracket holds, for a fraction that no longer needs it */
function thing(text, from) {
  let end;
  let xml;
  let inner = null;
  let limits = false;
  const rest = text.slice(from);
  const word = WORD.exec(rest)?.[0];
  if (word) {
    end = from + word.length;
    limits = LIMITS.test(word);
    xml = /^[.\d]+$/.test(word) ? `<mn>${word}</mn>` : `<mi>${escape(word)}</mi>`;
  } else if (rest.startsWith('√(') && closing(text, from + 1) > 0) {
    end = closing(text, from + 1) + 1;
    xml = `<msqrt>${draw(text.slice(from + 2, end - 1)).join('')}</msqrt>`;
  } else if (rest[0] === '(' && closing(text, from) > 0) {
    end = closing(text, from) + 1;
    inner = row(draw(text.slice(from + 1, end - 1)));
    xml = `<mrow><mo>(</mo>${inner}<mo>)</mo></mrow>`;
  } else {
    const [char] = rest;
    const whole = String.fromCodePoint(rest.codePointAt(0));
    end = from + whole.length;
    limits = OVERSIZED.test(char);
    xml = `<mo${/[()[\]{}|]/.test(char) ? ' stretchy="false"' : ''}>${escape(whole)}</mo>`;
  }
  const scripts = {};
  while (/[_^]/.test(text[end] || '') && !scripts[text[end]]) {
    const kind = text[end];
    const group = text[end + 1] === '{' ? closing(text, end + 1) : -1;
    const next = group > 0 ? group + 1 : end + 1 + String.fromCodePoint(text.codePointAt(end + 1) ?? 32).length;
    const held = group > 0 ? text.slice(end + 2, group) : text.slice(end + 1, next);
    if (!held.trim() || (group < 0 && held === '{')) break;
    scripts[kind] = row(draw(held));
    end = next;
    inner = null;
  }
  const { _: low, '^': high } = scripts;
  const [both, under, over] = limits ? ['munderover', 'munder', 'mover'] : ['msubsup', 'msub', 'msup'];
  if (low && high) xml = `<${both}>${xml}${low}${high}</${both}>`;
  else if (low) xml = `<${under}>${xml}${low}</${under}>`;
  else if (high) xml = `<${over}>${xml}${high}</${over}>`;
  return { xml, end, inner };
}

const isThing = (char) => /[\p{L}\p{N}(√]/u.test(char || '');

/** The characters of one line → MathML elements */
function draw(text) {
  const out = [];
  let wordBefore = false;
  for (let i = 0; i < text.length;) {
    const spaces = /^\s+/.exec(text.slice(i))?.[0].length || 0;
    i += spaces;
    if (i >= text.length) break;
    const starts = isThing(text[i]);
    if (spaces && starts && wordBefore) out.push('<mspace width="0.35em"></mspace>');
    const one = thing(text, i);
    i = one.end;
    if (starts && text[i] === '/' && isThing(text[i + 1])) {
      const under = thing(text, i + 1);
      out.push(`<mfrac>${one.inner ?? one.xml}${under.inner ?? under.xml}</mfrac>`);
      i = under.end;
    } else out.push(one.xml);
    wordBefore = starts || /[)\]},]/.test(text[i - 1]);
  }
  return out.length ? out : ['<mrow></mrow>'];
}

function lineOf(line) {
  const [, formula = line, number] = NUMBER.exec(line) || [];
  return `<math display="block"><mrow>${draw(formula).join('')}</mrow>${number ? `<mtext>${number}</mtext>` : ''}</math>`;
}

/** Markdown with its PDF formulas as HTML; code blocks are passed over */
export function drawFormulas(markdown) {
  return markdown.replace(FORMULA, (all, fence, from, lines) => (fence ? all : `<div class="pdf-formula"><span>${from}</span>${
    lines.split('\n').map(lineOf).join('')}</div>`));
}
