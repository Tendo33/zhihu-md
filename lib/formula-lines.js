/*
 * A formula longer than its line: browsers do not break MathML, so its end was cut off.
 * It is cut before “=”, “+” and the like into pieces that follow each other; the page breaks between them only when it has to.
 * A piece that is longer than the line by itself breaks between its factors and words; rows set under each other are taken apart (stackRows).
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const MATHML = 'http://www.w3.org/1998/Math/MathML';
const RELATION = /^(?:[−=–]*[→←]|[=<>≤≥⩽⩾≦≧≲≳≠≢≈≃≅≡∼≍≐≑≒∝∈∉∋⊂⊆⊊⊃⊇⊋→←↔↦⇒⇐⇔⟹⟸⟺⟶⟵⟷⟼↪↠⇝≜≝≔≕≪≫⪯⪰≺≻≼≽⊢⊨]|:=)$/u;
const BETWEEN = /^[+−±∓×·⋅∪∩∧∨⊕⊗⊙⊖∘∗⋆⋊∖⊔⊎-]$/u;
const WORD = /^(?:or|and|if|where|otherwise)$/;
const AFTER = /^[,;]$/;
const OPEN = /^[([{⟨⌊⌈]$/u;
const CLOSE = /^[)\]}⟩⌋⌉]$/u;
const SHORT = 8; // a piece of so few never fills a line
const LONG = 30; // characters in brackets that are worth breaking in

const text = (node) => node.textContent.replace(/\s/g, '');
const DRESSED = /^(?:mover|munder|munderover|msub|msup|msubsup)$/;
/** The sign a part is; an arrow with a name above it is that arrow */
function signOf(node) {
  if (node.localName === 'mo') return text(node);
  let inner = node;
  while (inner.firstElementChild && (DRESSED.test(inner.localName) || (/^(?:mrow|mstyle)$/.test(inner.localName) && inner.children.length === 1))) inner = inner.firstElementChild;
  const signs = inner.localName === 'mo' || (inner.children.length && [...inner.children].every((x) => x.localName === 'mo')); // a long arrow is drawn in two
  return signs && RELATION.test(text(inner)) ? text(inner) : '';
}

/** The parts of a row; a long bracket counts as its parts, not as one */
function partsOf(row) {
  if (row.children.length === 1 && /^(?:mrow|mstyle)$/.test(row.firstElementChild.localName)) return partsOf(row.firstElementChild);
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

const TALL = /^(?:mfrac|msqrt|mroot)$/;
const SUMS = /^[∑∏∫∬∮⋃⋂⨁⨂⋁⋀∐]$/u;
const baseOf = (node) => (DRESSED.test(node.localName) && node.firstElementChild ? baseOf(node.firstElementChild) : node);
const isSum = (node) => { const base = baseOf(node); return base.localName === 'mo' && SUMS.test(text(base)); };
const isBracketed = (node) => { const base = baseOf(node); return base.localName === 'mrow' && OPEN.test(signOf(base.firstElementChild || base)); };
const endsBracket = (node) => isBracketed(node) || (baseOf(node).localName === 'mo' && CLOSE.test(text(baseOf(node))));
const MARK = /^(?:[-‐–'’.,;:!?)\]]|\s*$)/; // “F-subspace”, a full stop: never first on a line
const isName = (node) => text(node).endsWith('\u2061') || (node.localName === 'mi' && text(node).length > 1); // log, exp: what follows belongs to it

/** Between two factors, or beside words: no sign stands there, so only a piece longer than the line breaks here */
function factorsOf(nodes) {
  const all = nodes.flatMap((node) => {
    const words = node.localName === 'mtext' ? node.textContent.split(/(?<=\S)(?=[\s\u00a0])/) : [];
    return words.length < 3 ? [node] : words.map((word) => { const one = node.cloneNode(false); one.textContent = word; return one; });
  });
  const held = heldOf(all);
  const factors = [[]];
  all.forEach((node, i) => {
    const last = all.slice(0, i).findLast((one) => one.localName !== 'mspace');
    if (last && !held[i] && !MARK.test(node.textContent)) {
      const operand = last.localName !== 'mo' && !isSum(last) && !signOf(last) && !isName(last);
      const ended = operand || endsBracket(last);
      const starts = TALL.test(node.localName) || isSum(node);
      const bracket = isBracketed(node) || OPEN.test(signOf(node));
      const thing = node.localName !== 'mo' && !signOf(node);
      if (node.localName === 'mtext' || last.localName === 'mtext' ? ended && (thing || bracket)
        : (starts && ended) || (bracket && (endsBracket(last) || TALL.test(last.localName))) || (thing && (TALL.test(last.localName) || endsBracket(last)))) factors.push([]);
    }
    factors.at(-1).push(node);
  });
  return factors;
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
  if (math.getAttribute('display') === 'block' || math.getAttribute('displaystyle') === 'true') piece.setAttribute('displaystyle', 'true');
  if (nodes[0].localName === 'mo' && !OPEN.test(signOf(nodes[0]))) nodes[0].setAttribute('form', 'infix');
  piece.append(...nodes);
  return piece;
}

/** One piece; its factors stay on one line as long as they fit there */
function pieceOf(math, nodes) {
  const factors = text({ textContent: nodes.map((node) => node.textContent).join('') }).length > SHORT ? factorsOf(nodes) : [nodes];
  if (factors.length < 2) return mathOf(math, nodes);
  const piece = math.ownerDocument.createElement('span');
  piece.className = 'piece';
  piece.append(...factors.map((some) => mathOf(math, some)));
  return piece;
}

/** Rows under each other, set around their “=”; a matrix has more columns or no sign there */
function isRows(node) {
  if (node?.localName === 'mrow' && node.children.length === 1) return isRows(node.firstElementChild);
  if (node?.localName !== 'mtable') return false;
  const rows = [...node.children].map((row) => row.children);
  const columns = Math.max(...rows.map((cells) => cells.length));
  return columns === 1 || (rows.every((cells) => cells.length <= 2) || /^right left/.test(node.getAttribute('columnalign') || ''))
    && rows.some((cells) => cells[1] && partsOf(cells[1]).slice(0, 2).some((part) => RELATION.test(signOf(part)) || BETWEEN.test(signOf(part))));
}

/** The rows of a formula that is too wide, each a line that can break. The formula itself is not changed. */
export function stackRows(math) {
  const copy = math.cloneNode(true);
  let table = topOf(copy);
  while (table.localName === 'mrow') table = table.firstElementChild;
  return [...table.children].map((row) => {
    const line = math.ownerDocument.createElement('span');
    const cells = [...row.children].filter((cell) => text(cell));
    line.className = row.children.length > 1 && !text(row.children[0]) ? 'goes-on' : '';
    line.append(...cells.flatMap((cell) => (cell.children.length ? piecesOf(cell).filter((nodes) => nodes.some(text)).map((nodes) => pieceOf(math, nodes)) : [])));
    return line;
  }).filter((line) => line.hasChildNodes());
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

/** In pieces it can no longer be read back: what it was written as stays on what is around it, for passage.js */
function keepSource(math) {
  const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim();
  const holder = math.parentElement;
  if (tex && holder?.classList.contains('katex')) holder.dataset.tex = tex;
}

export function breakFormulas(fragment) {
  for (const math of fragment.querySelectorAll('math')) {
    const top = topOf(math);
    if (!top) continue;
    const doc = math.ownerDocument;
    keepSource(math);
    if (math.getAttribute('display') !== 'block') { // in a sentence
      const pieces = top.localName === 'mrow' && text(top).length > LONG ? piecesOf(top) : [];
      const made = pieces.length > 1 ? pieces.map((nodes) => pieceOf(math, nodes)) : [math];
      if (made.length > 1) math.replaceWith(...made);
      keepMark(made.at(-1));
      continue;
    }
    const { row, tag } = (top.localName === 'mtable' && numbered(top)) || { row: top.localName === 'mrow' || isRows(top) ? top : null, tag: numberAfter(math) };
    if (!row) continue;
    const table = isRows(row) ? row : row.children.length === 1 && isRows(row.firstElementChild) ? row.firstElementChild : null;
    const pieces = table ? [[table]] : piecesOf(row);
    if (pieces.length < 2 && !tag && !table && text(row).length <= LONG) continue;
    const box = doc.createElement('span');
    box.className = table ? 'formula rows' : 'formula';
    const lines = doc.createElement('span');
    lines.append(...pieces.map((nodes) => (table ? mathOf : pieceOf)(math, nodes)));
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
