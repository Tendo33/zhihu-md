/*
 * A formula longer than its line: browsers do not break MathML, so its end was cut off.
 * It is cut before “=”, “+” and the like into pieces that follow each other; the page breaks between them only when it has to.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const MATHML = 'http://www.w3.org/1998/Math/MathML';
const RELATION = /^(?:[=<>≤≥≠≈≃≅≡∼∝∈∉⊂⊆⊃⊇→←↦⇒⇔⟹⟺⟶≜≔≪≫⪯⪰≺≻]|:=)$/u;
const BETWEEN = /^[+−±∓×·⋅∪∩∧∨⊕⊗∘-]$/u;
const WORD = /^(?:or|and|if|where|otherwise)$/;
const AFTER = /^[,;]$/;
const OPEN = /^[([{⟨⌊⌈]$/u;
const CLOSE = /^[)\]}⟩⌋⌉]$/u;
const LONG = 30; // characters in brackets that are worth breaking in

const text = (node) => node.textContent.replace(/\s/g, '');
const signOf = (node) => (node.localName === 'mo' ? text(node) : '');

/** The parts of a row; a long bracket counts as its parts, not as one */
function partsOf(row) {
  if (row.children.length === 1 && row.firstElementChild.localName === 'mrow') return partsOf(row.firstElementChild);
  return [...row.children].flatMap((node) => {
    const inside = node.children;
    if (node.localName !== 'mrow' || !OPEN.test(signOf(inside[0] || node)) || text(node).length <= LONG) return [node];
    return partsOf(node);
  });
}

/** For each part, how deep it stands in brackets short enough to stay in one piece */
function heldOf(parts) {
  const held = parts.map(() => 0);
  const open = [];
  parts.forEach((part, i) => {
    const sign = signOf(part);
    if (OPEN.test(sign)) open.push(i);
    else if (CLOSE.test(sign) && open.length) {
      const from = open.pop();
      if (parts.slice(from, i).reduce((n, p) => n + text(p).length, 0) <= LONG) for (let k = from + 1; k <= i; k += 1) held[k] += 1;
    }
  });
  return held;
}

function piecesOf(row) {
  const parts = partsOf(row);
  const held = heldOf(parts);
  const pieces = [[]];
  parts.forEach((part, i) => {
    const sign = signOf(part);
    const word = part.localName === 'mi' && WORD.test(text(part));
    const before = parts[i - 1] && signOf(parts[i - 1]);
    const binary = i > 0 && !OPEN.test(before) && !RELATION.test(before) && !BETWEEN.test(before) && !AFTER.test(before); // “= −1”: a sign, not a minus
    if (pieces.at(-1).length && !held[i] && (word || (binary && (RELATION.test(sign) || BETWEEN.test(sign))))) pieces.push([]);
    pieces.at(-1).push(part);
    if (AFTER.test(sign) && !held[i] && i < parts.length - 1) pieces.push([]);
  });
  return pieces;
}

/** KaTeX sets “\tag{3}” as a table as wide as the page: { row, tag } */
function numbered(table) {
  const cells = [...(table.querySelector(':scope > mtr')?.children || [])];
  if (table.children.length !== 1 || cells.length !== 4 || text(cells[0]) || text(cells[2]) || !text(cells[3])) return null;
  return { row: cells[1], tag: cells[3] };
}

/** A formula read from a PDF: its number is the text after it (pdf-formula.js) */
function numberAfter(math) {
  const last = math.lastElementChild;
  return math.children.length === 2 && last.localName === 'mtext' ? last : null;
}

/** One piece of `math`; the space a sign has between two things stays when it comes first */
function mathOf(math, nodes) {
  const piece = math.ownerDocument.createElementNS(MATHML, 'math');
  if (math.getAttribute('display') === 'block') piece.setAttribute('displaystyle', 'true');
  if (nodes[0].localName === 'mo' && !OPEN.test(signOf(nodes[0]))) nodes[0].setAttribute('form', 'infix');
  piece.append(...nodes);
  return piece;
}

const topOf = (math) => (math.querySelector(':scope > semantics') || math).firstElementChild;

/** “… = x” and its full stop stay on one line */
function keepMark(math) {
  const holder = math.parentElement?.classList.contains('katex') ? math.parentElement : math;
  const after = holder.nextSibling;
  const mark = after?.nodeType === 3 ? /^[.,;:!?)\]，。；：、）]+/.exec(after.data)?.[0] : '';
  if (!mark) return;
  const keep = math.ownerDocument.createElement('span');
  keep.className = 'keep';
  after.data = after.data.slice(mark.length);
  const last = holder.children.length === 1 ? holder : math;
  last.replaceWith(keep);
  keep.append(last, mark);
}

export function breakFormulas(fragment) {
  for (const math of fragment.querySelectorAll('math')) {
    const top = topOf(math);
    if (!top) continue;
    const doc = math.ownerDocument;
    if (math.getAttribute('display') !== 'block') { // in a sentence
      const pieces = top.localName === 'mrow' && text(top).length > LONG ? piecesOf(top) : [];
      const made = pieces.length > 1 ? pieces.map((nodes) => mathOf(math, nodes)) : [math];
      if (made.length > 1) math.replaceWith(...made);
      keepMark(made.at(-1));
      continue;
    }
    const { row, tag } = (top.localName === 'mtable' && numbered(top)) || { row: top.localName === 'mrow' ? top : null, tag: numberAfter(math) };
    if (!row) continue;
    const pieces = piecesOf(row);
    if (pieces.length < 2 && !tag) continue;
    const box = doc.createElement('span');
    box.className = 'formula';
    const lines = doc.createElement('span');
    lines.append(...pieces.map((nodes) => mathOf(math, nodes)));
    box.append(lines);
    if (tag) {
      const number = doc.createElement('span');
      number.className = 'tag';
      number.append(mathOf(math, tag.localName === 'mtext' ? [tag] : [...tag.childNodes].filter((n) => n.nodeType === 1)));
      box.append(number);
    }
    math.replaceWith(box);
  }
}
