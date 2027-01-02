/*
 * “[12]” in the text opens that reference right where it is mentioned: nobody has to scroll to the end and find the way back.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { authorYear, mentionsIn } from './named-refs.js';
import { h, icon } from './ui-dom.js';

const DIGITS = /\d+/g;
const LONGEST = 60; // “[1–60]”: more than that is not a list of references
const LIST = /([[(])(\d{1,4}(?:\s?[,;–-]\s?\d{1,4})*)[\])]/g;
const RAISED = /^\s*(\[?)\d{1,4}(?:\s?[,–-]\s?\d{1,4}|\s\d{1,4})*(\]?)\s*$/; // BMJ prints “7 8”, Medicine prints “[7,8]”
/** “sin²”, “m²” and “10³” are not mentions: a word, a name (“Li”), a year or the end of a sentence comes before one */
const BEFORE_RAISED = /(?:\p{L}{3}|(?<!\p{L})\p{Lu}\p{Ll}|(?<!\d)(?:19|20)\d\d|\p{L}\)|[.,;:”’\])])\s?$/u;
const FUNCTION = /(?:sin|cos|tan|log|exp|max|min)\s?$/;
const isRaised = (text) => { const found = RAISED.exec(text); return Boolean(found) && Boolean(found[1]) === Boolean(found[2]); };
/** “median 9 [7–13]”; but “by 2015 [7–13]” */
const MEASURED = /(?:^|[^\p{L}\p{N}.,])(?!(?:19|20)\d\d\s?$)\d+(?:[.,]\d+)?\s?$/u;

const NUMBERED = /(?:formula|equations?|eqs?\.?|figures?|figs?\.?|tables?|steps?|models?|hypothes[ie]s)\s?$/i; // “Formula (3)”
/** “… done. (4) Get …” and “(1) age, (2) sex, and (3) …” count the points of a list */
function isPoint(list, before, after) {
  if (/(?:^|[.;:]\s)$/.test(before) && /^\s+\p{Lu}/u.test(after)) return true;
  return /^\d+$/.test(list) && /(?:^|[,;:.]|\b(?:and|or))\s?$/.test(before) && /^\s+\p{L}/u.test(after)
    && (before.includes(`(${list - 1}) `) || after.includes(` (${Number(list) + 1}) `));
}

/** “3, 5–7” → [3, 5, 6, 7] */
export function numbersIn(text) {
  const all = [];
  for (const part of text.trim().split(/[,;]|(?<=\d)\s(?=\d)/)) {
    const [from, to = from] = part.match(DIGITS).map(Number);
    if (to < from || to - from > LONGEST) return [];
    for (let n = from; n <= to; n += 1) all.push(n);
  }
  return [...new Set(all)];
}

/** What each mention is called: the key of its footnote, or the number printed before the reference; one without a number gets a name of its own */
export function entriesIn(article) {
  const entries = new Map();
  for (const entry of article.querySelectorAll('.entry')) {
    const no = entry.querySelector('.no');
    const key = (no.classList.contains('remark') ? 'note-' : '') + no.textContent.replace(/[[\]\s]/g, '');
    if (!entries.has(key)) entries.set(key, entry);
  }
  article.querySelectorAll('li.ref').forEach((entry, i) => entries.set(`ref-${i}`, entry));
  return entries;
}

const keysOf = (text, entries) => {
  const ends = text.match(DIGITS); // “[2,2,1]” is the shape of something
  const keys = numbersIn(text).map(String).filter((key) => entries.has(key));
  return new Set(ends).size === ends.length && ends.every((n) => entries.has(String(Number(n)))) ? keys : [];
};

const IN_FIGURE = /^\(In the figure: /; // “KAN [2,10,1]”, “10 (3)”: what is printed in a picture names no reference

function plainText(root) {
  const nodes = [];
  const walk = (el) => el.childNodes.forEach((node) => {
    if (node.nodeType === 3) nodes.push(node);
    else if (node.nodeType === 1 && !/^(?:A|CODE|PRE|MATH|BUTTON|H[1-6])$/i.test(node.nodeName) && !node.matches('.entry, .ref') && !IN_FIGURE.test(node.textContent)) walk(node);
  });
  walk(root);
  return nodes;
}

/** Text just before a node, across the tags around it */
const textBefore = (el) => { const before = el.previousSibling?.textContent ?? ''; return before.slice(-12); };

/**
 * @param {Element[]} sections where mentions are looked for
 * @param {Map<string, Element>} entries
 * @param {(text: string, keys: string[]) => Element} make
 */
export function markCites(sections, entries, make) {
  if (!entries.size) return;
  const found = { '[': [], '(': [], raised: [] }; // each: [the references it names, what marks it]
  let footnotes = 0;
  const ownKey = (mention) => (mention.classList.contains('remark') ? 'note-' : '') + mention.textContent.slice(1, -1);
  const mentions = sections.flatMap((section) => Array.from(section.querySelectorAll('sup.cite'))).map((mention) => [mention, [ownKey(mention)]]);
  mentions.forEach(([mention, keys], i) => { // “[11]–[16]”: either end opens all six
    const [last, lastKeys] = mentions[i + 1] ?? [];
    if (!last || mention.nextSibling?.nodeType !== 3 || !/^\s?[–-]\s?$/.test(mention.nextSibling.data) || mention.nextSibling.nextSibling !== last) return;
    if (![keys[0], lastKeys[0]].every((key) => /^\d+$/.test(key))) return;
    const range = numbersIn(`${keys[0]}–${lastKeys[0]}`).map(String);
    if (range.length > 2 && range.every((key) => entries.has(key))) [mentions[i][1], mentions[i + 1][1]] = [range, range];
  });
  for (const [mention, keys] of mentions) {
    if (!entries.has(keys[0]) || mention.closest('a')) continue;
    mention.replaceChildren(make(mention.textContent, keys));
    footnotes += 1;
  }
  if (footnotes) return; // such a note says what is a mention; “[2, 5, 1]” is something else
  for (const section of sections) {
    for (const node of plainText(section)) {
      const raised = node.parentElement.closest('sup');
      if (raised) {
        if (raised.classList.contains('cite') || raised.childNodes.length > 1 || !isRaised(node.data)) continue;
        if (/^\p{Lu}/u.test(raised.nextSibling?.textContent ?? '')) continue; // “¹University of …”: a list of places
        const before = textBefore(raised);
        const keys = BEFORE_RAISED.test(before) && !FUNCTION.test(before) ? keysOf(node.data, entries) : [];
        if (keys.length) found.raised.push([keys, node, 0, node.data]);
        continue;
      }
      for (const { 0: text, 1: open, 2: list, index } of node.data.matchAll(LIST)) {
        const before = node.data.slice(0, index);
        if (MEASURED.test(before) && (open === '(' || /[–-]/.test(list))) continue;
        if (open === '(' && (NUMBERED.test(before) || isPoint(list, before, node.data.slice(index + text.length)))) continue;
        const keys = keysOf(list, entries);
        if (keys.length) found[open].push([keys, node, index, text]);
      }
    }
  }
  // Brackets hold many other numbers: they are mentions in a paper that names most of its references that way
  if (new Set(found['('].flatMap(([keys]) => keys)).size < entries.size / 2) found['('] = [];
  // A paper writes its mentions in one way, the one that reaches the most references; the others are then a range of values, or marks of their own
  const covered = (marks) => new Set(marks.flatMap(([keys]) => keys)).size;
  const used = Object.values(found).reduce((most, each) => ((covered(each) - covered(most) || each.length - most.length) > 0 ? each : most));
  replaceIn(used.length ? used : named(sections, entries), make);
}

/** “Smith et al., 2020”: in a paper that has no numbers for its mentions */
function named(sections, entries) {
  const refs = Array.from(entries, ([key, entry]) => ({ ...authorYear(entry.textContent.replace(/^\s*\[\d+\]/, '')), key })).filter((ref) => ref.year);
  return sections.flatMap(plainText).flatMap((node) => mentionsIn(node.data, refs).map((found) => [found.refs.map((ref) => ref.key), node, found.at, found.text]));
}

function replaceIn(marks, make) {
  const byNode = new Map();
  for (const mark of marks) byNode.set(mark[1], [...(byNode.get(mark[1]) ?? []), mark]);
  for (const [node, list] of byNode) {
    let from = 0;
    const text = node.data;
    const pieces = list.flatMap(([keys, , at, mention]) => { const before = text.slice(from, at); from = at + mention.length; return [before, make(mention, keys)]; });
    node.replaceWith(...pieces, text.slice(from));
  }
}

/** The card with the reference. One for the page; Esc, a click elsewhere or the same mention again closes it. */
export function citeCard(article, entries, label, closing) {
  let from = null;
  let closed = null; // the press that closes the card comes before the click that would open it again
  const card = h('div', { class: 'cited', popover: 'auto', role: 'dialog', tabindex: '-1', 'aria-label': label });
  const close = h('button', { type: 'button', class: 'icon-btn', 'aria-label': closing, title: closing, onclick: () => card.hidePopover() }, icon('close', 16));
  card.addEventListener('beforetoggle', (event) => {
    if (event.newState === 'open') return;
    from?.setAttribute('aria-expanded', 'false');
    closed = from;
    setTimeout(() => { closed = null; }, 300);
  });
  article.append(card);

  function show(mention, keys) {
    if (closed === mention) { closed = null; return; }
    card.replaceChildren(close, ...keys.map((key) => {
      const entry = entries.get(key).cloneNode(true);
      entry.querySelectorAll('.cite').forEach((each) => each.removeAttribute('tabindex'));
      return entry.matches('li') ? h('p', {}, ...entry.childNodes) : entry;
    }));
    from = mention;
    card.showPopover();
    mention.setAttribute('aria-expanded', 'true');
    place(mention);
    card.scrollTop = 0;
    card.focus({ preventScroll: true });
  }

  /** In the coordinates of the page, so that it moves along when the text is scrolled */
  function place(mention) {
    const at = mention.getClientRects()[0];
    const page = document.documentElement;
    const { offsetWidth: width, offsetHeight: height } = card;
    const column = article.getBoundingClientRect();
    const left = Math.max(12, Math.min(at.left - 20, Math.max(column.right, width + 24) - width, page.clientWidth - width - 12));
    const bar = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const below = at.bottom + 8;
    const fits = below + height <= window.innerHeight - 12 || at.top - 8 - height < bar;
    card.style.left = `${left + window.scrollX}px`;
    card.style.top = `${(fits ? below : at.top - 8 - height) + window.scrollY}px`;
  }

  return (text, keys) => {
    const open = (event) => { event.preventDefault(); event.stopPropagation(); show(mention, keys); };
    // not a <button>: its text would be missing from what is selected and copied
    const mention = h('a', {
      class: 'cite', role: 'button', tabindex: '0', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', text, onclick: open,
      onkeydown: (event) => { if (event.key === 'Enter' || event.key === ' ') open(event); },
    });
    return mention;
  };
}
