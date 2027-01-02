/**
 * Asking about the passage that is selected on the page: its text, the section it stands in, and what goes to the AI.
 * Used with page-ask.js. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { fingerprint } from './follow.js';
import { rolesOf } from './note-ask.js';
import { joinNote } from './note-parts.js';

/** popup → page: { lang } asks what is selected there; with { question }, for the text that goes to the AI. See hear() in page-ask.js */
export const SELECTED = 'selectedPassage';

const BLOCK = /^(?:address|article|aside|blockquote|dd|div|dl|dt|figcaption|figure|h[1-6]|header|hr|li|ol|p|pre|section|table|tr|ul)$/;
const SILENT = /^(?:button|input|noscript|script|select|style|svg|template|textarea)$/;
/** What a formula is drawn with; its source is written out instead, once */
const DRAWN = '.MathJax, .MathJax_Preview, .MathJax_Display, .MathJax_SVG, .MathJax_CHTML, .katex-html';

const texOf = (node) => (node.getAttribute('data-tex') || node.getAttribute('alttext') || node.querySelector('annotation[encoding="application/x-tex"]')?.textContent || '').trim();

function write(node) {
  if (node.nodeType === 3) return node.data.replace(/\s+/g, ' ');
  if (node.nodeType === 11) return [...node.childNodes].map(write).join('');
  if (node.nodeType !== 1) return '';
  const name = node.localName;
  if (name === 'script' && /^math\/tex/.test(node.type)) return `$${node.textContent.trim()}$`;
  if (SILENT.test(name) || node.matches(DRAWN)) return '';
  if (name === 'br') return '\n';
  if (name === 'math' || node.hasAttribute('data-tex')) {
    const tex = texOf(node);
    if (tex) return `$${tex}$`;
  }
  const inner = [...node.childNodes].map(write).join('');
  // 10⁵ must not become 105; a raised link is a citation or a footnote
  if (name === 'sup' && inner.trim()) return node.querySelector('a') || node.closest('a') ? `[${inner.trim().replace(/^\[|\]$/g, '')}]` : `^${inner.trim()}`;
  if (name === 'td' || name === 'th') return `${inner.trim()} | `;
  return BLOCK.test(name) ? `\n${inner}\n` : inner;
}

const tidy = (text) => text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n\n').trim();

/** The element a position of the selection is in */
const elementAt = (node) => (node?.nodeType === 1 ? node : node?.parentElement) || null;

/**
 * @param {Selection|null} selection
 * @returns {{ text: string, around: string, node: Element|null }|null} around: the paragraph it begins in, which finds the place of a selection of few words
 */
export function passageOf(selection) {
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const node = elementAt(selection.getRangeAt(0).startContainer);
  if (!node || node.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return null; // what the reader is writing
  const pieces = Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneContents());
  const text = tidy(pieces.map(write).join('\n'));
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  const block = node.closest('p, li, td, th, dd, figcaption, blockquote, h1, h2, h3, h4, h5, h6');
  return { text, around: block ? tidy(write(block)) : '', node };
}

/** Which questions fit: a passage in another language can be translated */
export function passageKind({ text }, lang) {
  const han = (text.match(/\p{Script=Han}/gu) || []).length;
  const words = (text.match(/\p{L}+/gu) || []).length;
  return words > 0 && han > words * 0.5 !== /^zh/i.test(lang) ? 'foreign' : 'passage';
}

/** Without formulas, citations and the addresses behind links: what the page and the note have in common */
const plain = (text) => String(text)
  .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, '\n')
  .replace(/\]\([^)\s]*\)/g, ' ')
  .replace(/<[^>\n]+>/g, ' ')
  .replace(/\[\^?[\d,\s–-]+\]/g, '\n')
  .toLowerCase();
const only = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');
const PROBE = 20;
const PROBES = 16;

/** Short stretches of the text, taken evenly from all of it. Formulas break a stretch: page and note write them differently */
function probesOf(text) {
  const all = plain(text).split('\n').map(only).filter((run) => run.length >= 8)
    .flatMap((run) => (run.length <= PROBE ? [run] : run.match(new RegExp(`.{${PROBE}}`, 'gu'))));
  const step = Math.max(1, all.length / PROBES);
  return Array.from({ length: Math.min(PROBES, all.length) }, (_, i) => all[Math.floor(i * step)]);
}

/**
 * The part of the note the passage stands in
 * @param {ReturnType<import('./note-parts.js').splitNote>['parts']} parts
 * @returns {object|null} null when it is not there, or could be in several places
 */
export function placeOf(parts, { text, around = '' }) {
  const bodies = parts.map((part) => only(plain(part.text)));
  for (const probes of [probesOf(text), probesOf(around)]) {
    const hits = bodies.map((body) => probes.filter((probe) => body.includes(probe)).length);
    const most = Math.max(0, ...hits);
    if (most >= Math.max(1, probes.length * 0.3) && hits.filter((n) => n === most).length === 1) return parts[hits.indexOf(most)];
  }
  return null;
}

/** The names of the headings above a part, outermost first, and its own */
function pathOf(parts, part) {
  const names = [part.title];
  let { depth } = part;
  for (let i = parts.indexOf(part) - 1; i >= 0 && depth > 0; i -= 1) {
    if (parts[i].title && parts[i].depth < depth) { names.unshift(parts[i].title); depth = parts[i].depth; }
  }
  return names.filter(Boolean).join(' › ');
}

/** What the passage cites: the entries of the reference list behind its [3] and [4–6] */
function citedIn(parts, text) {
  const numbers = new Set();
  for (const [, list] of text.replace(/\$[^$\n]*\$/g, ' ').matchAll(/\[\^?(\d+(?:\s*[,;–-]\s*\d+)*)\]/g)) {
    for (const [, from, to = from] of list.matchAll(/(\d+)(?:\s*[–-]\s*(\d+))?/g)) for (let n = Number(from); n <= Number(to) && n - from < MOST_CITED; n += 1) numbers.add(n);
  }
  if (!numbers.size) return '';
  return parts.flatMap((part) => part.text.match(/^\[\^\d+\]:.*$/gm) || [])
    .map((line) => /^\[\^(\d+)\]:\s*(.*)$/.exec(line)).filter(([, n]) => numbers.has(Number(n))).slice(0, MOST_CITED)
    .map(([, n, entry]) => `[${n}] ${entry}`).join('\n');
}

const MOST_CITED = 20;
const SHORT = 6000; // an abstract; anything longer is something else
/** The section around the passage, and the abstract, which says what the whole is about. part: where it stands, when that is known */
export function aroundPassage(parts, passage, part = placeOf(parts, passage)) {
  if (!part) return null;
  const { roles } = rolesOf(parts);
  const abstract = parts.find((x) => x !== part && x.text.length < SHORT && roles.get(x.id)?.has('abstract'));
  const textOf = (x) => joinNote({ head: '', parts }, new Set([x.id]));
  return { path: pathOf(parts, part), text: textOf(part), abstract: abstract ? textOf(abstract) : '', cited: citedIn(parts, passage.text), prints: [part, abstract].map((x) => (x ? fingerprint(x.text) : '')) };
}

const WORDS = {
  zh: {
    from: '下面引用的是我选中的一段，出自{source}：', section: '它所在的一节「{name}」全文：', untitled: '它前后的原文：', whole: '它所在的全文：', abstract: '这篇的摘要：', cited: '选中的这段引用的文献：', page: '网页', where: '的「{name}」一节',
    had: '（接着前面给过你的内容问，这段所在的部分不再重复。如果看不到，请先告诉我。）',
    end: '（以上只有选中的这段和它所在的部分，不是全文。需要别处的内容时请告诉我。）', endAbstract: '（以上只有选中的这段、它所在的部分和摘要，不是全文。需要别处的内容时请告诉我。）', alone: '（以上只有选中的这段，不是全文。需要上下文时请告诉我。）',
  },
  en: {
    from: 'The passage I selected, quoted below, is from {source}:', section: 'The whole section it stands in, “{name}”:', untitled: 'The text around it:', whole: 'The whole text it stands in:', abstract: 'The abstract:', cited: 'What the passage cites:', page: 'a web page', where: ', section “{name}”',
    had: '(This goes on about what was given above; the part it stands in is not repeated. If you cannot see it, tell me first.)',
    end: '(This is only the passage and the part it stands in, not the whole text. Tell me if you need more of it.)', endAbstract: '(This is only the passage, the part it stands in and the abstract, not the whole text. Tell me if you need more of it.)', alone: '(This is only the passage, not the whole text. Tell me if you need what is around it.)',
  },
};

/** What goes along once more when the chat has part of it already; and what that hands over. single: the page is one text, so a chat that has all of it has this too */
export function sectionFor(section, before, single = false) {
  if (!section) return { section, given: { parts: [], all: false } };
  const [own = fingerprint(section.text), abstract = ''] = section.prints || [];
  const had = (print) => Boolean(before) && ((single && before.all && !section.prints) || before.parts.includes(print));
  return {
    section: before ? { ...section, had: had(own), abstract: had(abstract) ? '' : section.abstract } : section,
    given: { parts: [own, abstract].filter(Boolean), all: false },
  };
}

const DONE = {
  zh: { done: '问题和选中的这段已复制', section: '还带上了它所在的「{name}」一节。', near: '还带上了它前后的原文。', whole: '还带上了它所在的全文。', had: '它所在的部分上次给过了，没有重复带。', alone: '没取到它所在的那一节，只带了选中的这段和出处。' },
  en: { done: 'Question and selection copied', section: 'The section it stands in came along: “{name}”.', near: 'The text around it came along.', whole: 'The whole text it stands in came along.', had: 'The part it stands in was given before, so it is not repeated.', alone: 'Its section could not be read, so only the selection and its source came along.' },
};
/** What to say once it is copied: { title, more }, more being what came along with the passage */
export function passageDone(section, lang) {
  const p = DONE[/^zh/i.test(lang) ? 'zh' : 'en'];
  return { title: p.done, more: section?.had ? p.had : !section ? p.alone : section.whole ? p.whole : section.path ? p.section.replace('{name}', () => section.path.split(' › ').pop()) : p.near };
}

/**
 * What gets pasted into the AI
 * @param {{ question: string, passage: { text: string }, title?: string, url?: string, by?: string, section?: { path?: string, text: string, abstract?: string, cited?: string, whole?: boolean }|null, lang?: string }} ask
 *   section.whole: the text around it is all there is, such as one answer
 */
export function passageText({ question, passage, title = '', by = '', url = '', section = null, lang = 'zh' }) {
  const zh = /^zh/i.test(lang);
  const w = (key, vars = {}) => WORDS[zh ? 'zh' : 'en'][key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const name = title ? (zh ? `《${title}》` : `“${title}”`) : w('page');
  const source = [name, by && (zh ? `（${by}）` : ` by ${by}`), section?.path && !section.whole && w('where', { name: section.path }), url && (zh ? `（${url}）` : ` (${url})`)].filter(Boolean).join('');
  const body = section?.had ? '' : section?.text.trim();
  return `${[
    question.trim(),
    w('from', { source }),
    passage.text.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n'),
    section?.cited && `${w('cited')}\n\n${section.cited}`,
    body && `---\n\n${section.whole ? w('whole') : section.path ? w('section', { name: section.path }) : w('untitled')}\n\n${body}`,
    body && section.abstract && `---\n\n${w('abstract')}\n\n${section.abstract.trim()}`,
    section?.had && w('had'),
    section?.had && section.abstract && `---\n\n${w('abstract')}\n\n${section.abstract.trim()}`,
    !section?.had && (!body || !section.whole) && `---\n\n${w(!body ? 'alone' : section.abstract ? 'endAbstract' : 'end')}`,
  ].filter(Boolean).join('\n\n')}\n`;
}
