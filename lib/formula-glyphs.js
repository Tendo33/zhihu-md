/**
 * KaTeX writes MathML the old way, and Chrome draws only MathML Core: `mathvariant` is ignored, so 𝒞, 𝐏 and ℝ
 * all come out as plain italics, and an arrow with a label is not drawn at all.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
// [capitals, small letters, digits, Greek capitals, Greek small letters] in Unicode's mathematical alphabets
const ALPHABETS = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce, 0x1d6a8, 0x1d6c2],
  italic: [0x1d434, 0x1d44e, 0, 0x1d6e2, 0x1d6fc],
  'bold-italic': [0x1d468, 0x1d482, 0x1d7ce, 0x1d71c, 0x1d736],
  script: [0x1d49c, 0x1d4b6],
  'bold-script': [0x1d4d0, 0x1d4ea],
  fraktur: [0x1d504, 0x1d51e],
  'bold-fraktur': [0x1d56c, 0x1d586],
  'double-struck': [0x1d538, 0x1d552, 0x1d7d8],
  'sans-serif': [0x1d5a0, 0x1d5ba, 0x1d7e2],
  'bold-sans-serif': [0x1d5d4, 0x1d5ee, 0x1d7ec, 0x1d756, 0x1d770],
  'sans-serif-italic': [0x1d608, 0x1d622, 0x1d7e2],
  'sans-serif-bold-italic': [0x1d63c, 0x1d656, 0x1d7ec, 0x1d790, 0x1d7aa],
  monospace: [0x1d670, 0x1d68a, 0x1d7f6],
};
// These had a place in Unicode before the alphabets did; theirs is empty there
const ELSEWHERE = {
  italic: { h: 'ℎ' },
  script: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' },
  fraktur: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' },
  'double-struck': { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' },
};
const RANGES = [['A', 'Z'], ['a', 'z'], ['0', '9'], ['Α', 'Ω'], ['α', 'ω']];

/** “C” in the given alphabet; a character it does not have stays as it is */
export function inAlphabet(text, variant) {
  const starts = ALPHABETS[variant];
  if (!starts) return text;
  return Array.from(text, (char) => {
    const own = ELSEWHERE[variant]?.[char];
    if (own) return own;
    const at = RANGES.findIndex(([first, last]) => char >= first && char <= last);
    return starts[at] ? String.fromCodePoint(starts[at] + char.codePointAt(0) - RANGES[at][0].codePointAt(0)) : char;
  }).join('');
}

/**
 * For the markup, before it is parsed: a sign or letter may hold only text. KaTeX puts a labelled arrow inside an operator,
 * where the parser takes it for HTML and the sanitizer then drops it. Such an element becomes a plain group,
 * and a sign directly inside gets back the space it has by itself.
 */
export function openTokens(html) {
  const renamed = [];
  let bare = false;
  return html.replace(/<(\/?)(mi|mo|mn|ms|mtext)((?:\s[^<>]*)?)>(?=(<[^/])?)/g, (tag, closing, name, attributes, element) => {
    if (closing) return renamed.pop() ? '</mrow>' : tag;
    const group = Boolean(element) && !attributes.endsWith('/');
    if (!attributes.endsWith('/')) renamed.push(group);
    const inside = bare;
    bare = group && name === 'mo';
    if (group) return '<mrow>';
    return inside ? `<${name}${attributes.replace(/\s[lr]space="0(?:em)?"/g, '')}>` : tag;
  });
}

const ACCENTS = { '^': 'ˆ', '~': '˜' }; // the narrow ones, made to stand on a letter

/** For the parsed formulas: letters of other alphabets, and signs that stand on a letter */
export function drawGlyphs(fragment) {
  for (const el of fragment.querySelectorAll('math :is(mi, mn, mo)[mathvariant]')) {
    const variant = el.getAttribute('mathvariant');
    if (!ALPHABETS[variant] || el.firstElementChild) continue;
    el.textContent = inAlphabet(el.textContent, variant);
    el.setAttribute('mathvariant', 'normal');
  }
  for (const over of fragment.querySelectorAll('math mover[accent="true"]')) {
    const sign = over.lastElementChild;
    if (sign.localName !== 'mo') continue;
    if (sign.textContent === '\u20d7') { // drawn left of its letter, as it is made to follow one
      sign.textContent = '→';
      sign.setAttribute('class', 'vec');
    } else if (sign.getAttribute('stretchy') !== 'true' && ACCENTS[sign.textContent]) sign.textContent = ACCENTS[sign.textContent];
  }
}
