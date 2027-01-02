/**
 * In the preview: a button next to what is selected, to ask an AI about that alone.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { passageKind, passageOf } from './passage.js';
import { h } from './ui-dom.js';

const SETTLED_MS = 120; // after the last change made with the keyboard
const MARK = 'asked-about';
const GAP = 8;

/** The keyboard goes on from where the range ends @param {Range|null} range @returns {boolean} whether that is still there */
export function standAt(range) {
  const end = range?.endContainer;
  const place = end?.nodeType === 3 ? end.parentElement : end;
  if (!place?.isConnected) return false;
  if (!place.hasAttribute('tabindex')) { place.tabIndex = -1; place.addEventListener('blur', () => place.removeAttribute('tabindex'), { once: true }); }
  place.focus({ preventScroll: true });
  return true;
}

/**
 * @param {Element} article
 * @param {{ lang: string, text: string, onTake: (passage: object, range: Range) => void }} options text: what the button says
 * @returns {{ forget: () => void }} forget: nothing is marked as being asked about any more
 */
export function watchPassages(article, { lang, text, onTake }) {
  const page = document.documentElement;
  let pressed = false;
  let timer;
  let found = null;
  let offered = false; // the Tab key has been to the button
  const button = h('button', { type: 'button', id: 'about-this', class: 'about-this', hidden: true, text, onclick: take });
  button.addEventListener('mousedown', (event) => event.preventDefault()); // the selection stays
  button.addEventListener('keydown', (event) => {
    if (!found || !['Tab', 'Escape'].includes(event.key)) return;
    const { range } = found;
    if (event.key === 'Escape') hide(); else if (event.shiftKey) { event.preventDefault(); offered = false; } // a Tab forward goes on by itself from here
    standAt(range);
  });
  article.append(button);

  const hide = () => { clearTimeout(timer); button.hidden = true; found = null; offered = false; };

  function look() {
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const passage = range && article.contains(range.commonAncestorContainer) ? passageOf(selection) : null;
    if (!passage) { hide(); return; }
    found = { passage: { ...passage, kind: passageKind(passage, lang) }, range: range.cloneRange() };
    button.hidden = false;
    offered = false; // this is another selection
    place(range);
  }

  /** Under the last line; above the first when there is no room. In the coordinates of the page, so it moves along */
  function place(range) {
    const lines = [...range.getClientRects()].filter((line) => line.width > 1);
    if (!lines.length) return;
    const last = lines.reduce((low, line) => (line.bottom >= low.bottom ? line : low));
    const top = Math.min(...lines.map((line) => line.top));
    const { offsetWidth: width, offsetHeight: height } = button;
    const acts = document.querySelector('header .acts');
    const floor = acts && window.getComputedStyle(acts).position === 'fixed' ? acts.getBoundingClientRect().top : window.innerHeight; // in a narrow window the buttons lie over the text
    const fits = last.bottom + GAP + height <= floor - 12;
    const bar = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
    const y = fits ? last.bottom + GAP : Math.max(bar + GAP, top - GAP - height);
    button.style.left = `${Math.max(12, Math.min(last.right - width, page.clientWidth - width - 12)) + window.scrollX}px`;
    button.style.top = `${y + window.scrollY}px`;
  }

  function take() {
    if (!found) return;
    const { passage, range } = found;
    hide();
    globalThis.CSS?.highlights?.set(MARK, new globalThis.Highlight(range)); // stays while a question is chosen or written, which a selection does not
    window.getSelection().removeAllRanges();
    onTake(passage, range);
  }

  const later = (ms) => { clearTimeout(timer); timer = setTimeout(look, ms); };
  document.addEventListener('pointerdown', (event) => { if (event.target !== button) { pressed = true; hide(); } });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, (event) => { pressed = false; if (event.target !== button) later(0); });
  document.addEventListener('selectionchange', () => { if (!pressed) later(SETTLED_MS); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
    // The button stands at the end of the article: without this, every link on the way there comes first
    const { activeElement: at } = document;
    if (event.key !== 'Tab' || event.shiftKey || button.hidden || offered || at === button || !(at === document.body || article.contains(at))) return;
    event.preventDefault();
    offered = true;
    button.focus();
  });

  return { forget() { globalThis.CSS?.highlights?.delete(MARK); } };
}
