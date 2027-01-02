/**
 * What stands under a table or a figure is looked up, not read through: the preview sets it smaller, with one note to a line.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared). The note itself is not changed.
 */
const MARKED = /^(?:<sup>[^<]{1,3}<\/sup>|(?!\*\*[^*]+\*\*)[*∗†‡§¶‖#^]+[.:]?(?=[\s(-]*[\p{L}\d<=])|[a-h]\)\s|①)/u;
const NAMED = /^(?:notes?|abbreviations?|sources?|legend|key|footnotes?)\s?(?:[.:,]|(?=\p{Lu}))|^注\s?[:：]/iu;
const ABOUT = /^(?:(?:values|data|results|numbers|percentages|dashes|figures|p[- ]?values) (?:\p{L}+ )?(?:in|are|is|were|indicate|represent|may)\b|(?:bold(?:ed|face)?|italics?) |(?:statistically )?significant (?:at|p\b|values?\b|differences? (?:at|is|are)\b)|sample size varies|different letters|\(?continue[ds]\)?$|model \d+(?: was|:| is) |n = [\d,]+[.,;]|https?:\/\/doi\.org\/\S+\.[tg]\d{3}$)/iu;
const STARS = /[*∗†]+:? ?p[- ]?(?:values?)? ?[<=≤]/i; // “N = 240. *p < 0.05”
const DEFINED = String.raw`(?:(?=[^\s,:=]*(?:\p{Lu}[^\s,:=]*[\p{Lu}\d]|[α-ωΑ-Ω%]))[^\s,:=]{1,16}(?: \(?[^\s,:=]{1,12}\)?)?\s?[,:=–—]|[^\s,:=]{1,10}\s?[:=])\s?[\p{L}\d]`;
const DEFINITIONS = new RegExp(`^${DEFINED}[^;.]*[;.,] ?${DEFINED}`, 'u'); // “DBP, diastolic blood pressure; SBP, …”
const DEFINITION = new RegExp(`^(?=[^\\s,:=]*\\p{Lu}[^\\s,:=]*[\\p{Lu}\\d])${DEFINED}[^;.]{3,60}\\.?$`, 'u');
const SPELLED = /^(\p{Lu})[\p{Lu}\d-]{1,7}s? (?:\1|\p{Lu}\p{L}+ \1)\p{L}*(?:[ -][^\s,]+)*(?:$|, \p{Lu}[\p{Lu}\d-]+s? )/u; // “HBS Harvard Business School, …”
const IN_FIGURE = /^\(In the figure: /;
const LONGEST = 2500;

/** @param {string} html a paragraph, with its marks as `<sup>` */
export function isTableNote(html) {
  const text = html.replace(/<(?!\/?sup\b)[^>]*>/g, '').trim();
  const plain = text.replace(/<[^>]*>/g, '');
  if (plain.length > LONGEST) return false;
  return [MARKED, NAMED, ABOUT].some((it) => it.test(text)) || [DEFINITIONS, DEFINITION, SPELLED].some((it) => it.test(plain)) || (plain.length < 600 && STARS.test(plain));
}

/** “… walk test. ᵇDST: …”: the next letter starts a line of its own */
function oneToALine(note) {
  for (const mark of note.querySelectorAll('sup')) {
    const before = mark.previousSibling;
    const after = mark.nextSibling;
    if (before?.nodeType !== 3 || !/[\s.;]$/.test(before.data) || !/^\s?[\p{L}\d]/u.test(after?.textContent || '') || !/^[a-z*†‡§¶‖#]{1,3}$/i.test(mark.textContent)) continue;
    mark.before(note.ownerDocument.createElement('br'));
  }
}

/** Notes from a web page are quotes right below their table; a quote that opens with a bold name is the next caption */
const isUnder = (el) => (el?.tagName === 'BLOCKQUOTE' ? !/^(?:table|fig)/i.test(el.querySelector('strong')?.textContent ?? '') : el?.tagName === 'P' && isTableNote(el.innerHTML));

export function markTableNotes(fragment) {
  for (const table of fragment.querySelectorAll('table')) {
    for (let next = (table.closest('.wide') || table).nextElementSibling; isUnder(next); next = next.nextElementSibling) {
      next.classList.add('under');
      oneToALine(next);
    }
  }
  for (const p of fragment.querySelectorAll('blockquote + p')) if (IN_FIGURE.test(p.textContent)) p.classList.add('under');
}
