/**
 * What the to-Markdown extensions put on web pages: one round button, and one card that says how a save went.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Everything sits in a shadow root, so neither side's styles reach the other. The button saves on click, copies on
 * right-click, can be dragged anywhere, and shows Copy, Ask AI and Hide beside itself on hover or keyboard focus.
 * Pointing at Ask AI is enough to see the questions, so asking takes one click.
 */
import { h, icon, setState, setText, stepList } from './ui-dom.js';
import { createTimeLeft } from './time-left.js';

const TEXT = {
  zh: { main: '保存 Markdown', hint: '保存 Markdown（右键复制）', save: '保存', copy: '复制', ask: '问 AI', hide: '隐藏', saving: '正在保存…', retry: '重试', cancel: '取消', close: '关闭', undo: '恢复', hidden: '按钮已隐藏', hiddenText: '可以在扩展设置的「页面与外观」里再打开。', group: '导出 Markdown' },
  en: { main: 'Save Markdown', hint: 'Save Markdown (right-click to copy)', save: 'Save', copy: 'Copy', ask: 'Ask AI', hide: 'Hide', saving: 'Saving…', retry: 'Retry', cancel: 'Cancel', close: 'Close', undo: 'Undo', hidden: 'Button hidden', hiddenText: 'Turn it back on under Page & appearance in the extension’s settings.', group: 'Export Markdown' },
};
export const pageText = (lang) => (String(lang).toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en);

/** Accent, accent on hover, accent as text: the same values as ui.css */
const ACCENT = {
  arxiv: [['#b31b1b', '#981616', '#a51818'], ['#c43a34', '#d04a43', '#ff948c']],
  zhihu: [['#1562d6', '#1053b8', '#1259c4'], ['#2f6fdb', '#3f7ce3', '#8bb6ff']],
  journal: [['#0f6b60', '#0b574e', '#0f665c'], ['#18796d', '#1f877a', '#6fd0c1']],
};
const accent = ([brand, hover, ink]) => `--brand:${brand};--brand-hover:${hover};--brand-ink:${ink};`;

export const pageStyles = (brand) => `
:host {
  all: initial; color-scheme: light;
  --paper:#fff; --ink:#1d1d1f; --ink-2:#5a5a60; --line:rgb(29 29 31 / 13%); --control-line:#85858c; --fill:rgb(29 29 31 / 5.5%); --fill-hover:rgb(29 29 31 / 9.5%);
  --good:#17703d; --warn:#8a5000; --bad:#b3261e; --lift:0 1px 2px rgb(0 0 0 / 10%), 0 6px 20px rgb(0 0 0 / 14%);
  ${accent(ACCENT[brand][0])}
}
:host([data-theme="dark"]) {
  color-scheme: dark;
  --paper:#232326; --ink:#ececee; --ink-2:#ababb2; --line:rgb(255 255 255 / 15%); --control-line:#8a8a92; --fill:rgb(255 255 255 / 8%); --fill-hover:rgb(255 255 255 / 13%);
  --good:#6fcf97; --warn:#eab866; --bad:#ff9a90; --lift:0 1px 2px rgb(0 0 0 / 40%), 0 6px 20px rgb(0 0 0 / 45%);
  ${accent(ACCENT[brand][1])}
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
div, section, p, b, span, button { font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; letter-spacing: normal; }
button { margin: 0; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
button:focus { outline: none; }
button:focus-visible { outline: 2px solid var(--brand-ink); outline-offset: 2px; box-shadow: 0 0 0 2px var(--paper); }
svg { display: block; flex: none; }
.spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.spot { position: fixed; right: calc(24px + var(--off-x, 0px)); bottom: calc(var(--lift-by, 24px) + var(--off-y, 0px)); z-index: 2147483646; width: 44px; height: 44px; }
.ball {
  position: relative; display: grid; place-items: center; width: 44px; height: 44px; border: 1.5px solid var(--paper); border-radius: 50%;
  background: var(--brand); color: #fff; font-size: 14px; font-weight: 700; line-height: 1; letter-spacing: -0.01em; box-shadow: var(--lift); touch-action: none; user-select: none; -webkit-user-select: none;
}
.ball:hover { background: var(--brand-hover); }
.ball[aria-busy="true"] { background: var(--paper); border-color: var(--line); color: var(--ink-2); cursor: default; } /* the card next to it turns */
.ball[data-tone="good"] { background: #17703d; }
.ball[data-tone="warn"] { background: #8a5000; }
.ball[data-tone="bad"] { background: #b3261e; }
.spot.is-dragging .ball { cursor: grabbing; }
.spot.is-tucked:not(:hover, :has(:focus-visible))[data-side="right"] .ball { translate: 40% 0; opacity: 0.7; }
.spot.is-tucked:not(:hover, :has(:focus-visible))[data-side="left"] .ball { translate: -40% 0; opacity: 0.7; }

/* what else the button can do: next to it, only while it is pointed at */
.more { position: absolute; top: 4px; right: 52px; display: flex; padding: 3px; border: 1px solid var(--line); border-radius: 18px; background: var(--paper); color: var(--ink); opacity: 0; visibility: hidden; }
.more::after { content: ""; position: absolute; top: 0; left: 100%; width: 12px; height: 100%; }
[data-side="left"] .more { right: auto; left: 52px; }
[data-side="left"] .more::after { left: auto; right: 100%; }
.spot:is(:hover, :has(:focus-visible)):not(.is-dragging, .is-busy, .is-telling) .more, .spot.is-asking .more { opacity: 1; visibility: visible; }
.more button { height: 28px; padding: 0 12px; border-radius: 14px; font-size: 13px; font-weight: 500; white-space: nowrap; }
.more button:hover { background: var(--fill-hover); }
.more button[aria-expanded="true"] { background: var(--fill-hover); }
.more .quiet { color: var(--ink-2); font-weight: 400; }

.panel { position: fixed; z-index: 2147483647; width: 340px; max-width: calc(100vw - 24px); padding: 12px 14px 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); color: var(--ink); box-shadow: var(--lift); }

.card { display: grid; grid-template-columns: 18px minmax(0, 1fr) 28px; gap: 0 12px; align-items: start; width: 340px; max-width: calc(100vw - 24px); padding: 14px 10px 14px 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); color: var(--ink); }
.card.floats { position: fixed; z-index: 2147483647; box-shadow: var(--lift); }
.panel:not([hidden]) ~ .card.floats { visibility: hidden; } /* back when the questions close */
.card b, .card p { display: block; margin: 0; overflow-wrap: anywhere; }
.card b { font-weight: 600; }
.card p { margin-top: 2px; color: var(--ink-2); font-size: 13px; line-height: 1.55; }
.mark { margin-top: 1.5px; color: var(--ink-2); }
[data-tone="good"] > .mark { color: var(--good); }
[data-tone="warn"] > .mark { color: var(--warn); }
[data-tone="bad"] > .mark { color: var(--bad); }
.spin { width: 16px; height: 16px; border: 2px solid var(--brand-ink); border-right-color: transparent; border-radius: 50%; }
.close { display: grid; place-items: center; width: 28px; height: 28px; margin-top: -3px; border-radius: 7px; color: var(--ink-2); }
.close:hover { background: var(--fill); color: var(--ink); }
.card:has(> .cancel) { grid-template-columns: 18px minmax(0, 1fr) auto; }
.cancel { min-height: 30px; margin: -4.5px 0; padding: 3px 12px; border-radius: 8px; background: var(--fill); font-size: 13px; font-weight: 500; }
.cancel:hover { background: var(--fill-hover); }
.cancel[aria-disabled="true"] { color: var(--ink-2); cursor: default; }
.card .steps { margin-top: 9px; }
.card .steps p { color: var(--ink); }
.steps ol { display: flex; flex-wrap: wrap; gap: 4px 10px; margin: 5px 0 0; padding: 0; counter-reset: step; list-style: none; font-size: 13px; font-weight: 500; }
.steps li { display: flex; gap: 4px; counter-increment: step; }
.steps li::before { content: counter(step) "."; font-variant-numeric: tabular-nums; }
.does { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 10px; }
.does button { min-height: 30px; padding: 3px 12px; border-radius: 8px; background: var(--fill); font-size: 13px; font-weight: 500; }
.does button:hover { background: var(--fill-hover); }
.does .main { background: var(--brand); color: #fff; }
.does .main:hover { background: var(--brand-hover); }
.track { display: flex; align-items: center; gap: 10px; min-height: 18px; margin-top: 5px; color: var(--ink-2); font-size: 12px; white-space: nowrap; }
.meter { flex: 1; height: 3px; border-radius: 2px; overflow: hidden; background: var(--fill-hover); }
.meter i { display: block; height: 100%; background: var(--brand-ink); }

@media (prefers-reduced-motion: no-preference) {
  .ball { transition: background-color 120ms, translate 240ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 240ms, scale 120ms; }
  .ball:active:not([aria-busy="true"]) { scale: 0.94; }
  .spin { animation: turn 0.8s linear infinite; }
  .ball > svg { animation: arrive 240ms cubic-bezier(0.2, 0.8, 0.2, 1); }
  .more { transition: opacity 120ms, visibility 120ms; }
  :is(.card.floats, .panel):not([hidden]) { animation: rise 200ms cubic-bezier(0.2, 0.8, 0.2, 1); }
  .meter i { transition: width 240ms; }
}
@keyframes turn { to { rotate: 1turn; } }
@keyframes arrive { from { scale: 0.5; opacity: 0; } }
@keyframes rise { from { opacity: 0; translate: 0 6px; } }
@media (forced-colors: active) { .ball, .cancel, .does button { border: 1px solid ButtonText; } }
@media print { .spot, .panel, .card.floats { display: none; } }
`;

// ---------- light or dark: whatever the page is ----------
function darkness(color) {
  const [r, g, b, a = 1] = (String(color).match(/[\d.]+/g) || []).map(Number);
  if (b === undefined || a < 0.5) return null;
  const line = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b) < 0.2;
}
export function pageTheme(doc = document) {
  const said = doc.documentElement.getAttribute('data-theme');
  if (said === 'dark' || said === 'light') return said;
  for (const node of [doc.body, doc.documentElement]) {
    const dark = node && darkness(doc.defaultView.getComputedStyle(node).backgroundColor);
    if (dark != null) return dark ? 'dark' : 'light';
  }
  return 'light';
}
/** Keeps a host in the page's theme. Returns a function that stops. */
export function followTheme(host, doc = document) {
  const apply = () => host.setAttribute('data-theme', pageTheme(doc));
  const watch = new MutationObserver(apply);
  for (const node of [doc.documentElement, doc.body]) if (node) watch.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'] });
  const media = doc.defaultView.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener?.('change', apply);
  apply();
  return () => { watch.disconnect(); media?.removeEventListener?.('change', apply); };
}

// ---------- the card ----------
export const STAY_MS = 10000;
const MARK = { good: 'check', warn: 'alert', bad: 'alert', info: 'clock' };

/** Under the pointer, or holding the keyboard focus. A mouse click leaves focus behind too: that is not use */
const inUse = (node) => {
  const active = node.getRootNode().activeElement;
  return node.matches(':hover') || Boolean(active && node.contains(active) && active.matches(':focus-visible'));
};

/**
 * show({ tone: 'working'|'good'|'warn'|'bad'|'info', title, text, more, steps, progress, actions, cancel, stay })
 *   more: a second line; steps: what is left to do by hand, see stepList(); progress: 0–1 when the total is known; rest: more of unknown length comes after that, so the time left is not said; actions: [{ label, run, main }], where run may return the button's new words;
 *   cancel: on a working card, stops what it is about;
 *   stay: keeps it until closed. Good and info cards leave after a while otherwise, but never while pointed at or focused.
 */
export function createCard({ lang, onChange = () => {} }) {
  let words = pageText(lang);
  let now = null;
  let timer;
  const left = h('span', { class: 'left', 'aria-hidden': 'true' });
  const clock = createTimeLeft({ lang: () => lang, onChange: (text) => setText(left, text) });
  const live = h('div', { class: 'spoken', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const root = h('section', { class: 'card', hidden: true, onmouseenter: () => clearTimeout(timer), onmouseleave: wait, onfocusin: () => clearTimeout(timer), onfocusout: wait });
  function wait() {
    clearTimeout(timer);
    if (!now || now.stay || !['good', 'info'].includes(now.tone)) return;
    timer = setTimeout(() => { if (!inUse(root)) hide(); }, STAY_MS);
  }
  function hide() {
    clearTimeout(timer);
    clock.stop();
    now = null;
    root.hidden = true;
    setText(live, '');
    onChange(null);
  }
  function show(state) {
    const updating = now?.tone === 'working' && state.tone === 'working';
    now = state;
    const { tone, title, text, more, steps, progress, cancel, actions = [] } = state;
    const known = typeof progress === 'number';
    if (!updating) clock.stop();
    clock.see(tone === 'working' ? progress : null, { rest: state.rest });
    live.setAttribute('role', tone === 'bad' ? 'alert' : 'status');
    live.setAttribute('aria-live', tone === 'bad' ? 'assertive' : 'polite');
    const said = [title, text, more, steps && steps.why + steps.list.join(lang.startsWith('zh') ? '，' : ', ')].filter(Boolean).join(lang.startsWith('zh') ? '。' : '. ');
    const wording = (x) => x.replace(/[\d.,/%\s]+/g, ' ');
    if (!updating || wording(said) !== wording(live.textContent)) setText(live, said); // a number that keeps growing is not read out each time
    root.dataset.tone = tone;
    root.hidden = false;
    const meter = root.querySelector('.meter');
    const stops = tone === 'working' && Boolean(cancel);
    if (updating && root.querySelector('b') && known === Boolean(meter) && stops === Boolean(root.querySelector('.cancel'))) { // the spinner keeps turning
      setText(root.querySelector('b'), title);
      if (meter) {
        const percent = Math.round(progress * 100);
        meter.setAttribute('aria-label', title);
        meter.setAttribute('aria-valuenow', String(percent));
        meter.firstElementChild.style.width = `${percent}%`;
      }
    }
    else {
      const focused = inUse(root) && root.getRootNode().activeElement?.matches('.cancel'); // the button they were on goes away
      const mark = tone === 'working' ? h('span', { class: 'spin' }) : icon(MARK[tone], 18);
      mark.classList.add('mark');
      root.replaceChildren(...[mark, h('div', {}, h('b', { text: title }), text && h('p', { class: 'text', text }), more && h('p', { class: 'more-text', text: more }),
        known && h('div', { class: 'track' }, h('div', { class: 'meter', role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(progress * 100)) }, h('i', { style: `width: ${Math.round(progress * 100)}%` })), left),
        actions.length > 0 && h('div', { class: 'does' }, actions.map(({ label, run, main }) => {
          const button = h('button', {
            class: main && 'main', text: label,
            async onclick() {
              const said = await run();
              if (typeof said === 'string') { setText(button, said); setText(live, said); }
            },
          });
          return button;
        })), steps && stepList(steps)),
      stops && h('button', { class: 'cancel', text: words.cancel, onclick({ currentTarget }) { if (currentTarget.ariaDisabled) return; currentTarget.setAttribute('aria-disabled', 'true'); now?.cancel?.(); } }),
      tone !== 'working' && h('button', { class: 'close', 'aria-label': words.close, title: words.close, onclick: hide }, icon('close', 15))].filter(Boolean));
      if (focused) root.querySelector('button')?.focus();
    }
    onChange(state);
    wait();
  }
  return { root, live, show, hide, get state() { return now; }, setLang(next) { lang = next; words = pageText(next); } };
}

// ---------- the button ----------
const SIZE = 44;
const EDGE = 4;
const HOME = 24;
const TUCK_MS = 800;
const POINT_MS = 120; // passing over is not pointing
const LEAVE_MS = 400; // the way from the button to the panel
const clamp = (v, max) => Math.max(EDGE, Math.min(v, Math.max(EDGE, max - EDGE)));
const isNumber = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v));

/** Cookie banners and feedback tabs also like the bottom right corner: how far up the button has to go to clear them */
export function clearance(doc, host, win = doc.defaultView) {
  if (typeof doc.elementsFromPoint !== 'function') return HOME;
  const blocker = doc.elementsFromPoint(win.innerWidth - HOME - SIZE / 2, win.innerHeight - HOME - SIZE / 2)
    .find((el) => el !== host && ['fixed', 'sticky'].includes(win.getComputedStyle(el).position));
  if (!blocker) return HOME;
  const modal = (blocker.localName === 'dialog' && blocker.open) || (() => { try { return blocker.matches(':modal'); } catch { return false; } })();
  const lifted = Math.round(win.innerHeight - blocker.getBoundingClientRect().top + 16);
  return modal || lifted > win.innerHeight / 2 ? HOME : Math.max(HOME, lifted); // nothing goes over a modal, and half a page is a page
}

/**
 * @param {object} site
 * @param {string} site.id id of the host element; mounting twice returns the first one
 * @param {'arxiv'|'zhihu'|'journal'} site.brand
 * @param {string} site.lang
 * @param {() => void} site.onSave
 * @param {() => void} [site.onCopy]
 * @param {{ styles: string, open: (lang: string) => { root: HTMLElement } }} [site.ask] the questions to ask about the page (page-ask.js)
 * @param {() => void} [site.onHide]
 * @param {() => void} [site.onShow] undoes onHide
 * @param {{ load: () => Promise<{x, y}|undefined>, save: (at: {x: number, y: number}) => void }} [site.place] remembers where it was dragged to
 * @param {boolean} [site.ball] false: only the card, for people who turned the button off
 */
export function mountPageButton({ id, brand, lang, onSave, onCopy, ask, onHide, onShow, place, ball: withBall = true }) {
  const existing = document.getElementById(id);
  if (existing?.pageButton) return existing.pageButton;
  existing?.remove(); // left behind by this extension before it was updated
  const win = window;
  let words = pageText(lang);
  let dropped = null; // where the user put it; null: the corner
  const host = h('to-md-button', { id });
  const root = host.attachShadow({ mode: 'open' });

  const card = createCard({ lang, onChange: reflect });
  card.root.classList.add('floats');
  const ball = h('button', { class: 'ball', onclick: () => { if (!moved && !busy()) onSave(); }, oncontextmenu: copyInstead });
  const more = h('div', { class: 'more', role: 'group' });
  const spot = h('div', { class: 'spot' }, ball, more);
  spot.hidden = !withBall;
  const panel = h('section', { class: 'panel', id: 'ask-panel', hidden: true });
  root.append(h('style', { text: pageStyles(brand) + (ask?.styles || '') }), spot, panel, card.root, card.live);

  const busy = () => card.state?.tone === 'working';
  function copyInstead(event) {
    if (!onCopy) return;
    event.preventDefault();
    if (!busy()) onCopy();
  }
  // ---------- the questions ----------
  let turning;
  const askButton = () => more.querySelector('[data-act="ask"]');
  function openPanel(about) {
    clearTimeout(turning);
    if (!about && (!panel.hidden || spot.hidden) || busy() || spot.classList.contains('is-dragging')) return;
    panel.replaceChildren(ask.open(lang, about).root);
    panel.setAttribute('aria-label', words.ask);
    panel.style.minHeight = '';
    panel.hidden = false;
    panel.style.minHeight = `${panel.offsetHeight}px`; // the list of sites is shorter: the pointer must not end up outside
    spot.classList.add('is-asking');
    askButton().setAttribute('aria-expanded', 'true');
    placeBeside(panel);
  }
  function closePanel() {
    clearTimeout(turning);
    if (panel.hidden) return;
    panel.hidden = true;
    spot.classList.remove('is-asking');
    askButton()?.setAttribute('aria-expanded', 'false');
  }
  const leave = () => {
    clearTimeout(turning);
    if (!panel.hidden) turning = setTimeout(() => { if (!inUse(panel) && !inUse(spot)) closePanel(); }, LEAVE_MS);
  };
  const clickedAway = (event) => { if (!panel.hidden && !event.composedPath().includes(host)) closePanel(); };
  if (ask) {
    for (const node of [spot, panel]) {
      node.addEventListener('mouseleave', leave);
      node.addEventListener('focusout', leave);
    }
    document.addEventListener('pointerdown', clickedAway, true);
    // What is typed here is not a shortcut of the page's
    for (const type of ['keydown', 'keypress', 'keyup']) host.addEventListener(type, (event) => { if (event.composedPath()[0].localName === 'input') event.stopPropagation(); });
  }

  function hideButton() {
    closePanel();
    spot.hidden = true;
    onHide();
    card.show({ tone: 'info', title: words.hidden, text: words.hiddenText, actions: onShow ? [{ label: words.undo, run: () => { spot.hidden = false; card.hide(); onShow(); } }] : [] });
  }

  /** The button's face and name follow the card */
  function reflect(state) {
    const tone = state?.tone;
    if (state) closePanel();
    spot.classList.toggle('is-busy', tone === 'working');
    spot.classList.toggle('is-telling', Boolean(state));
    if (tone && tone !== 'info') ball.dataset.tone = tone; else delete ball.dataset.tone;
    setState(ball, 'aria-busy', tone === 'working');
    if (ball.dataset.face !== (tone || '')) {
      ball.dataset.face = tone || '';
      ball.replaceChildren(['good', 'warn', 'bad'].includes(tone) ? icon(MARK[tone], 20) : h('span', { 'aria-hidden': 'true', text: 'M↓' }));
      ball.setAttribute('aria-label', tone === 'bad' ? `${words.main} · ${words.retry}` : words.main);
    }
    if (state) placeCard();
  }
  function write() {
    closePanel();
    ball.title = words.hint;
    more.setAttribute('aria-label', words.group);
    more.replaceChildren(...[
      h('button', { text: words.save, 'data-act': 'save', onclick: () => onSave() }),
      onCopy && h('button', { text: words.copy, 'data-act': 'copy', onclick: () => onCopy() }),
      ask && h('button', {
        text: words.ask, 'data-act': 'ask', 'aria-expanded': 'false', 'aria-controls': 'ask-panel',
        onmouseenter: () => { clearTimeout(turning); turning = setTimeout(() => openPanel(), POINT_MS); },
        onmouseleave: () => { if (panel.hidden) clearTimeout(turning); },
        onclick(event) {
          openPanel();
          if (event.detail === 0) panel.querySelector('.asks:not([hidden]) button')?.focus(); // from the keyboard
        },
      }),
      onHide && h('button', { text: words.hide, class: 'quiet', 'data-act': 'hide', onclick: hideButton }),
    ].filter(Boolean));
    delete ball.dataset.face;
    reflect(card.state);
  }

  // ---------- where things are ----------
  const area = () => ({ vw: document.documentElement.clientWidth || win.innerWidth, vh: win.innerHeight });
  /** Wide tables push arXiv's pages past a phone's screen, and `fixed` with them: stay in the part that is visible */
  const view = win.visualViewport;
  function fit() {
    if (view && view.scale <= 1.01) {
      host.style.setProperty('--off-x', `${Math.max(0, Math.round(win.innerWidth - view.offsetLeft - view.width))}px`);
      host.style.setProperty('--off-y', `${Math.max(0, Math.round(win.innerHeight - view.offsetTop - view.height))}px`);
    }
    settle();
  }
  function settle() {
    const { vw, vh } = area();
    if (dropped) {
      const [x, y] = [clamp(dropped.x, vw - SIZE), clamp(dropped.y, vh - SIZE)];
      Object.assign(spot.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
      spot.dataset.side = x + SIZE / 2 > vw / 2 ? 'right' : 'left';
    } else {
      host.style.removeProperty('--lift-by');
      const lift = withBall ? clearance(document, host) : HOME;
      if (lift !== HOME) host.style.setProperty('--lift-by', `${lift}px`);
      spot.dataset.side = 'right';
    }
    if (card.state) placeCard();
    if (!panel.hidden) placeBeside(panel);
  }
  const placeCard = () => placeBeside(card.root);
  function placeBeside(node) {
    const { vw, vh } = area();
    const on = spot.hidden ? { left: vw - HOME - SIZE, top: vh - HOME, bottom: vh - HOME, height: 0 } : spot.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = node;
    const above = on.top > vh / 2;
    const left = spot.dataset.side === 'left' ? on.left : on.left + SIZE - width;
    const { style } = node;
    style.left = `${Math.max(12, Math.min(left, vw - width - 12))}px`;
    style.top = above ? 'auto' : `${Math.min(on.bottom + 12, Math.max(12, vh - height - 12))}px`;
    style.bottom = above ? `${Math.max(12, win.innerHeight - on.top + (spot.hidden ? 0 : 12))}px` : 'auto';
  }

  // ---------- dragging ----------
  let moved = false;
  let tucking;
  /** Left at an edge, it slips halfway out of the way */
  function tuck() {
    clearTimeout(tucking);
    spot.classList.remove('is-tucked');
    if (!dropped) return;
    const { vw } = area();
    if (dropped.x <= EDGE + 1 || dropped.x >= vw - SIZE - EDGE - 1) tucking = setTimeout(() => spot.classList.add('is-tucked'), TUCK_MS);
  }
  function drag(down) {
    moved = false;
    if (down.button !== 0 || !place) return;
    const from = spot.getBoundingClientRect();
    const move = (event) => {
      const [dx, dy] = [event.clientX - down.clientX, event.clientY - down.clientY];
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) { moved = true; ball.setPointerCapture?.(down.pointerId); closePanel(); spot.classList.add('is-dragging'); spot.classList.remove('is-tucked'); }
      dropped = { x: from.left + dx, y: from.top + dy };
      settle();
    };
    const up = () => {
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', up);
      win.removeEventListener('pointercancel', up);
      spot.classList.remove('is-dragging');
      if (!moved) return;
      const { vw, vh } = area();
      const x = clamp(dropped.x, vw - SIZE);
      dropped = { x: x < 30 ? EDGE : vw - SIZE - x < 30 ? vw - SIZE - EDGE : x, y: clamp(dropped.y, vh - SIZE) };
      settle();
      tuck();
      place.save({ ...dropped });
      setTimeout(() => { moved = false; }); // the click that ends a drag is not a click
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', up);
    win.addEventListener('pointercancel', up);
  }
  ball.addEventListener('pointerdown', drag);
  // A mouse press leaves the keyboard with the page: Space goes on scrolling instead of saving again
  root.addEventListener('mousedown', (event) => { if (event.target.closest?.('button')) event.preventDefault(); });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!panel.hidden) {
      closePanel();
      if (!spot.hidden) askButton().focus();
      return;
    }
    if (!card.state || busy()) return;
    card.hide();
    ball.focus();
  });

  document.documentElement.append(host);
  const stopTheme = followTheme(host);
  write();
  fit();
  place?.load().then((at) => { if (at && isNumber(at.x) && isNumber(at.y)) { dropped = { x: Number(at.x), y: Number(at.y) }; settle(); tuck(); } }).catch(() => {});
  // Banners come within seconds and go when dismissed; after half a minute only a resize matters
  let looks = 0;
  const looking = setInterval(() => { if (!inUse(spot) && !dropped) settle(); if (++looks >= 15) clearInterval(looking); }, 2000);
  win.addEventListener('resize', fit);
  view?.addEventListener('resize', fit);
  view?.addEventListener('scroll', fit);
  document.addEventListener('close', settle, true);

  const api = {
    host, root, ball, card,
    get busy() { return busy(); },
    show: card.show,
    hide: card.hide,
    /** Asked for from the context menu, where the button may be out of sight. text: the selection as the browser knows it */
    askAbout(text) {
      if (!ask || busy()) return false;
      openPanel({ text });
      panel.querySelector('.asks:not([hidden]) button')?.focus({ focusVisible: false });
      return true;
    },
    /** What the popup wants to know of the selection: see hear() in page-ask.js */
    hear: (message, reply) => Boolean(ask?.hear(message, reply)),
    /** Another article without a new page: what a finished card offers is about the one before */
    leavePage() { closePanel(); if (card.state && card.state.tone !== 'working') card.hide(); },
    /** Out of the way while the page has the same buttons in view */
    setHidden(hidden) { if (hidden) closePanel(); spot.hidden = hidden || !withBall; },
    get isHidden() { return spot.hidden; },
    setLang(next) { if (next === lang) return; lang = next; words = pageText(next); card.setLang(next); write(); },
    remove() {
      clearInterval(looking);
      clearTimeout(tucking);
      clearTimeout(turning);
      document.removeEventListener('pointerdown', clickedAway, true);
      stopTheme();
      win.removeEventListener('resize', fit);
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
      document.removeEventListener('close', settle, true);
      host.remove();
    },
  };
  host.pageButton = api;
  return api;
}
