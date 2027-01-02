/**
 * The space between the signs of a formula, as TeX sets it. KaTeX leaves it to the browser, and Chrome's own rules
 * take “(−x)” for a subtraction, put “log” right against its “N”, and give signs in a subscript the space they have on the line.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const MATHML = 'http://www.w3.org/1998/Math/MathML';
const BINARY = /^[+−±∓×÷·⋅∗∘∪∩∧∨⊕⊗⊖⊙-]$/u;
const RELATION = /^(?:[=<>≤≥≠≈≃≅≡∼∝∈∉⊂⊆⊃⊇→←↔↦⇒⇐⇔⟶⟵⟹⟺≜≔≪≫⪯⪰≺≻:]|:=)$/u;
const OPEN = /^[([{⟨⌊⌈]$/u;
const CLOSE = /^[)\]}⟩⌋⌉]$/u;
const MARK = /^[,;]$/;
const BIG = /^[∑∏∐∫∬∭∮⋃⋂⨁⨂⨆⋁⋀]$/u;
const APPLY = '\u2061'; // KaTeX writes it after “log”, “max” and the like
const SCRIPTED = new Set(['msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mmultiscripts']);
const THIN = '0.1667em';

const isSpace = (el) => el.localName === 'mspace' || (el.localName === 'mtext' && !el.textContent.trim());
const isEmpty = (el) => !el.textContent && !el.firstElementChild;

/** “∑” of “∑ with its limits”; “)” of “) squared”; “=” alone in a group */
function signOf(el) {
  let core = el;
  while (core && (SCRIPTED.has(core.localName) || (core.localName === 'mrow' && core.children.length === 1))) core = core.firstElementChild;
  return core?.localName === 'mo' ? core.textContent.trim() : '';
}

const isName = (el) => {
  let core = el;
  while (core && SCRIPTED.has(core.localName)) core = core.firstElementChild;
  return core?.localName === 'mrow' ? core.lastElementChild?.textContent === APPLY : false;
};

function beside(el, side) {
  let next = el[side];
  while (next && isSpace(next)) next = next[side];
  return next;
}

/** A plus or minus with nothing to add to stands at its number; a lone “·” between brackets is no product */
function standsAlone(mo) {
  const before = beside(mo, 'previousElementSibling');
  const after = beside(mo, 'nextElementSibling');
  if (!before) return true;
  const last = signOf(before);
  if (/^[|∣∥‖]$/u.test(before.textContent)) { // “|−x|”, but “|x| − y”
    const outside = beside(before, 'previousElementSibling');
    return !outside || [OPEN, RELATION, BINARY, MARK].some((kind) => kind.test(signOf(outside)));
  }
  const next = after ? signOf(after) : ')';
  return last === APPLY || [OPEN, RELATION, BINARY, MARK, BIG].some((kind) => kind.test(last))
    || [CLOSE, RELATION, MARK].some((kind) => kind.test(next));
}

const inScript = (el) => {
  for (let node = el; node.parentElement && node.localName !== 'math'; node = node.parentElement) {
    const parent = node.parentElement;
    if (SCRIPTED.has(parent.localName) && parent.firstElementChild !== node && parent.getAttribute('accent') !== 'true') return true;
  }
  return false;
};

function setSpace(mo, left, right = left) {
  mo.setAttribute('lspace', left);
  mo.setAttribute('rspace', right);
}

/** “log N”, “2 log N”, but “log(N)” */
function spaceName(el, name) {
  const doc = el.ownerDocument;
  const gap = () => {
    const space = doc.createElementNS(MATHML, 'mspace');
    space.setAttribute('width', THIN);
    return space;
  };
  const after = el.nextElementSibling;
  if (after && !isSpace(after) && !isEmpty(after)) {
    const sign = signOf(after) || (after.localName === 'mrow' && after.firstElementChild ? signOf(after.firstElementChild) : '');
    if (!sign || BIG.test(sign)) el.after(gap());
  }
  const before = name.previousElementSibling;
  if (before && !isSpace(before) && !isEmpty(before) && !isName(before)) {
    const sign = signOf(before);
    if (!sign || CLOSE.test(sign)) name.before(gap());
  }
}

/** “+0.6em” is to be added to the width of a label; Chrome takes it for the whole width, and labels ran into each other */
function widenLabels(fragment) {
  for (const label of fragment.querySelectorAll('math mpadded[width^="+"]')) {
    const row = label.ownerDocument.createElementNS(MATHML, 'mrow');
    if (isEmpty(label) || !label.textContent) { label.replaceWith(row); continue; }
    const sides = [0, 1].map(() => {
      const side = label.ownerDocument.createElementNS(MATHML, 'mspace');
      side.setAttribute('width', '0.5em');
      return side;
    });
    row.append(sides[0], ...label.childNodes, sides[1]);
    row.setAttribute('class', row.querySelector('mtable, mfrac') ? 'label tall' : 'label');
    label.replaceWith(row);
  }
}

const BAR = 0.48; // em that one more bar adds (.bar in preview.css)
const SCRIPT = 0.71; // the size of a subscript
const sum = (sizes) => sizes.reduce((all, size) => all + size, 0);

/** About how wide something is, in em */
function widthOf(el) {
  const parts = [...el.children].map(widthOf);
  if (el.localName === 'mspace') return Math.max(0, parseFloat(el.getAttribute('width')) || 0);
  if (!parts.length) return Array.from(el.textContent.trim()).length * ({ mo: 0.6, mtext: 0.42 }[el.localName] || 0.5);
  if (['munder', 'mover', 'munderover'].includes(el.localName)) return Math.max(parts[0], ...parts.slice(1).map((size) => size * SCRIPT));
  if (SCRIPTED.has(el.localName)) return parts[0] + Math.max(...parts.slice(1)) * SCRIPT;
  if (['mfrac', 'mtable'].includes(el.localName)) return Math.max(...parts);
  return sum(parts) + (el.localName === 'mtr' ? parts.length * 0.8 : 0);
}

// What an arrow is made longer with, and on which side of it: [before, after, the arrow’s other end]
const SHAFTS = { '→': ['−', ''], '⟶': ['−', ''], '←': ['', '−'], '⟵': ['', '−'], '⇒': ['=', ''], '⟹': ['=', ''], '⇐': ['', '='], '⟸': ['', '='], '↔': ['', '−', '→', '←'], '⇔': ['', '=', '⇒', '⇐'] };

const ARROW = /^[→⟶←⟵⇒⟹⇐⟸↔⇔⟷⟺↦⟼↪↩⇌⇋⇀↼⇁↽]$/u;

/** An arrow as long as what is written on it. Chrome stretches a brace, but no arrow of the usual fonts; TeX, too, puts bars behind one */
function stretchArrows(fragment) {
  for (const holder of fragment.querySelectorAll('math :is(munder, mover, munderover)')) {
    const [base, ...labels] = holder.children;
    const written = labels.some((label) => label.getAttribute('class')?.startsWith('label'));
    let arrow = base;
    while (arrow?.children.length === 1) arrow = arrow.firstElementChild;
    let wanted = Math.max(...labels.map(widthOf), 0) * SCRIPT;
    const under = ARROW.test(arrow?.textContent);
    if (!under && RELATION.test(signOf(base))) holder.setAttribute('class', 'over-sign'); // “(i)” over “=” is wider than the sign and its space
    if (!under) { // “\overrightarrow{AB}”
      arrow = labels.find((label) => label.getAttribute('stretchy') === 'true' && SHAFTS[label.textContent]);
      wanted = widthOf(base) / SCRIPT - 0.3;
    }
    if (!arrow || arrow.localName !== 'mo') continue;
    const [before, after, right, left] = SHAFTS[arrow.textContent] || [];
    const own = /[⟶⟵⟹⟸]/u.test(arrow.textContent) ? 1.6 : 1;
    const bars = before || after ? Math.max(0, Math.min(40, Math.ceil((Math.max(wanted, written ? 1.5 : 0) - own) / BAR - 0.3))) : 0;
    if (!bars && !under) continue;
    const make = (sign, name) => {
      const mo = arrow.ownerDocument.createElementNS(MATHML, 'mo');
      mo.textContent = sign;
      mo.setAttribute('stretchy', 'false');
      setSpace(mo, '0em');
      if (name) mo.setAttribute('class', name);
      return mo;
    };
    const shaft = Array.from({ length: bars }, () => make(before || after, before ? 'bar' : 'bar after'));
    const row = arrow.ownerDocument.createElementNS(MATHML, 'mrow');
    if (under) {
      row.setAttribute('class', 'long');
      for (const label of labels) if (!label.hasAttribute('class')) label.setAttribute('class', 'label');
    }
    arrow.replaceWith(row);
    if (!bars) row.append(make(arrow.textContent), arrow.ownerDocument.createElementNS(MATHML, 'mi')); // alone it would keep its label far away
    else if (left) row.append(make(left), ...shaft.slice(1), make(right, 'end'));
    else if (before) row.append(...shaft, make(arrow.textContent));
    else row.append(make(arrow.textContent), ...shaft);
  }
}

/** “\big)” with a subscript: a bracket keeps its size only in a row with something else */
function keepSize(fragment) {
  for (const mo of fragment.querySelectorAll('math :is(msub, msup, msubsup) > mo[minsize]:first-child')) {
    const row = mo.ownerDocument.createElementNS(MATHML, 'mrow');
    mo.replaceWith(row);
    row.append(mo, mo.ownerDocument.createElementNS(MATHML, 'mi'));
  }
}

const GAPS = { '0em': 'gap-none', '0.2778em': 'gap-thin', '1em': 'gap-one', '2em': 'gap-two' };
const listOf = (table, name) => (table.getAttribute(name) || '').split(/\s+/).filter(Boolean);
const atOrLast = (list, i) => list[i] ?? list.at(-1);

/** The lines of a derivation stand under each other at their “=”; Chrome sets every column in the middle */
function alignColumns(fragment) {
  for (const table of fragment.querySelectorAll('math mtable[columnspacing]')) {
    const [sides, gaps, upright, level] = ['columnalign', 'columnspacing', 'columnlines', 'rowlines'].map((name) => listOf(table, name));
    const rows = [...table.children];
    rows.forEach((row, y) => [...row.children].forEach((cell, x) => {
      const names = [x ? GAPS[atOrLast(gaps, x - 1)] : 'gap-none'];
      if (/^(?:left|right)$/.test(atOrLast(sides, x))) names.push(`to-${atOrLast(sides, x)}`);
      if (x && /^(?:solid|dashed)$/.test(atOrLast(upright, x - 1))) names.push('line-before');
      if (/^(?:solid|dashed)$/.test(atOrLast(upright, x)) && x < row.children.length - 1) names.push('line-after');
      if (y < rows.length - 1 && /^(?:solid|dashed)$/.test(atOrLast(level, y))) names.push('line-under');
      cell.setAttribute('class', names.filter(Boolean).join(' '));
    }));
  }
}

export function spaceFormulas(fragment) {
  alignColumns(fragment);
  widenLabels(fragment);
  for (const mo of fragment.querySelectorAll('math mo')) {
    const sign = mo.textContent.trim();
    if (sign === APPLY) {
      const row = mo.parentElement;
      const base = row.localName === 'mrow' && row.children.length === 2 && SCRIPTED.has(row.parentElement?.localName);
      let whole = base ? row : mo;
      while (base && SCRIPTED.has(whole.parentElement?.localName) && whole.parentElement.firstElementChild === whole) whole = whole.parentElement;
      spaceName(whole, base ? whole : mo.previousElementSibling || mo);
      continue;
    }
    if (mo.hasAttribute('lspace')) continue;
    const binary = BINARY.test(sign);
    if (binary && standsAlone(mo)) setSpace(mo, '0em');
    else if ((binary || RELATION.test(sign) || MARK.test(sign)) && inScript(mo)) setSpace(mo, '0em');
  }
  keepSize(fragment);
  stretchArrows(fragment);
}
