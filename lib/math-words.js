/**
 * A formula as a few plain characters, for places that take no markup: tooltips, the page title, names read aloud.
 * 1/√d_k instead of “1dk”, which is what the text of the element gives.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const SHORT = /^√?[\p{L}\p{N}.]+(?:_[\p{L}\p{N}]+)?$/u;
const held = (words) => (SHORT.test(words) ? words : `(${words})`);
const raised = (words) => (/^[′″*∗†]+$/.test(words) ? words : `^${held(words)}`);

const KINDS = {
  mfrac: ([top, bottom]) => `${held(top)}/${held(bottom)}`,
  msqrt: (all) => `√${held(all.join(''))}`,
  mroot: ([base, degree]) => `${degree}√${held(base)}`,
  msub: ([base, low]) => `${base}_${held(low)}`,
  msup: ([base, high]) => `${base}${raised(high)}`,
  msubsup: ([base, low, high]) => `${base}_${held(low)}${raised(high)}`,
  mover: ([base]) => base, // a hat or a bar
  annotation: () => '',
};

function words(node) {
  if (node.nodeType !== 1) return node.nodeType === 3 ? node.data.trim() : '';
  const kind = KINDS[node.localName];
  const inner = Array.from(kind && node.localName !== 'msqrt' ? node.children : node.childNodes, words);
  return kind ? kind(inner) : inner.join('');
}

/** The text of an element, with its formulas in words @param {Element} element */
export function textWithMath(element) {
  const copy = element.cloneNode(true);
  copy.querySelectorAll('math').forEach((math) => math.replaceWith(words(math).replace(/[\u2061-\u2064]/g, '').replaceAll('∗', '*')));
  return copy.textContent.replace(/\s+/g, ' ').trim();
}
