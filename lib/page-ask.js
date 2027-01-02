/**
 * Asking an AI from the web page itself, without opening the popup: the question and the sections it needs go to the
 * clipboard, the page's card says so, and the AI site opens. Used with page-ui.js.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { OPEN_AI_SITE } from './ai-sites.js';
import { askWords, createAskBox } from './ask-box.js';
import { canceledError, isCanceled, orStopped, reading } from './cancel.js';
import { copyTextLater } from './clipboard.js';
import { pageKey } from './export-jobs.js';
import { givenOf, hadBefore } from './follow.js';
import { PRESETS, askText, partsFor } from './note-ask.js';
import { joinNote, splitNote } from './note-parts.js';
import { SELECTED, aroundPassage, passageDone, passageKind, passageOf, passageText, sectionFor } from './passage.js';
import { lacksNothing, remedies } from './remedy.js';
import { saveText } from './save-panel.js';
import { markAsked, offerPassageTip } from './first-asks.js';
import { dropQuestion, keepQuestion, keptQuestion } from './unasked.js';

const NAMED = 24; // of the reader's own question, enough to know it by
const AROUND_MS = 12000; // a passage without its section now is worth more than one with it later

const pageTitle = () => (document.querySelector('meta[name="citation_title"]')?.content || document.title).replace(/\s+/g, ' ').trim();

/** The ask box as ui.css and popup.css draw it, for a shadow root that already has page-ui's styles */
export const askStyles = `
.ask { display: block; margin: 0; color: var(--ink); }
.ask-top { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; }
.ask-top h2 { margin: 0; font: 600 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }
.ask-top small { order: 1; flex-basis: 100%; color: var(--ink-2); font: inherit; font-size: 12px; }
.ask-top small::first-letter { text-transform: uppercase; }
.ask-top > span { flex: none; margin-left: auto; color: var(--ink-2); font-size: 12px; }
.ask-top > .ask-then { margin-left: 0; }
.ask-site { display: inline-flex; align-items: center; gap: 5px; min-height: 28px; padding: 2px 8px 2px 10px; border-radius: 6px; background: var(--fill); }
.ask-site span { font-size: 12px; font-weight: 500; }
.ask-site svg { rotate: 90deg; color: var(--ink-2); }
.ask-site[aria-expanded="true"] svg { rotate: -90deg; }
.ask-site:hover { background: var(--fill-hover); }
.ask-onward { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 6px 0 0; color: var(--ink-2); font-size: 12px; }
.ask-onward[hidden] { display: none; }
.ask-onward[inert] { opacity: 0.45; }
.ask-onward .link { flex: none; color: var(--brand-ink); font-size: 12px; text-decoration: underline; text-underline-offset: 2px; }
.ask-passage { margin: 8px 0 0; padding: 8px 12px 10px; border-radius: 10px; background: var(--fill); }
.ask-passage p { display: flex; justify-content: space-between; gap: 12px; margin: 0 0 2px; color: var(--ink-2); font-size: 12px; }
.ask-passage p > * { font-size: 12px; }
.ask-passage .link { color: var(--brand-ink); text-decoration: underline; text-underline-offset: 2px; }
.ask-passage q { display: block; max-height: calc(var(--lines, 2.4) * 1lh); overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; color: var(--ink); font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; overflow-wrap: anywhere; quotes: none; }
.ask-passage :is(sub, sup) { font-size: 0.75em; line-height: 0; }
.asks { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.asks button { min-height: 32px; padding: 5px 12px; border-radius: 16px; background: var(--fill); font-size: 13px; text-align: start; }
.asks button:hover { background: var(--fill-hover); }
.asks button[aria-pressed="true"] { background: var(--fill-hover); color: var(--brand-ink); font-weight: 600; }
.asks-rows { display: grid; gap: 2px; overflow: hidden; border-radius: 10px; }
.asks-rows button { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 3px 12px; border-radius: 0; }
.asks-rows b { flex: none; min-width: 5em; font-size: 13px; font-weight: 500; }
.asks-rows small { flex: 1; min-width: 0; overflow: hidden; color: var(--ink-2); font: inherit; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.asks-rows button:focus-visible { outline-offset: -2px; box-shadow: none; border-radius: 10px; }
.asks-rows .is-asked { background: var(--fill-hover); }
.asks-rows .is-asked small { color: var(--ink); white-space: normal; }
.ask.is-resumed .ask-hint, .ask.is-resumed .is-asked small { color: var(--ink); }
.is-told .ask-hint { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.ask-tip { margin: 8px 0 0; color: var(--ink-2); font: inherit; font-size: 12px; }
.own { display: flex; gap: 8px; margin-top: 8px; }
.own .field { flex: 1; min-width: 0; min-height: 34px; padding: 5px 11px; border: 1px solid var(--control-line); border-radius: 10px; background: var(--paper); color: var(--ink); font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }
.own .field::placeholder { color: var(--ink-2); opacity: 0.85; }
.own .field:focus-visible { outline: 2px solid var(--brand-ink); outline-offset: -1px; border-color: transparent; }
.own .btn { flex: none; min-height: 34px; padding: 0 14px; border-radius: 10px; background: var(--brand); color: #fff; font-size: 13px; font-weight: 500; }
.own .btn:hover { background: var(--brand-hover); }
.ask-hint { margin: 4px 0 0; color: var(--ink-2); font-size: 12px; }
@media (prefers-reduced-motion: no-preference) { .ask button { transition: background-color 120ms; } }
@media (forced-colors: active) { .ask button, .own .field { border: 1px solid ButtonText; } }
@media (max-width: 600px) { .asks button { min-height: 40px; } .own .field { font-size: 16px; } }
`;

/**
 * @param {object} site
 * @param {() => keyof typeof import('./note-ask.js').ASKS} site.kind what the page is, looked up each time the box opens
 * @param {(options: object) => Promise<{ markdown: string, lacking?: string[], notes?: string[], fix?: import('./remedy.js').Fix }>} site.read options.tell(title, progress) says on the card what it is doing now, progress from 0 to 1 when the end is known
 *   the page as Markdown; options.signal says when nobody waits for it any more; rejects when it cannot be read. lacking: what did not make it into the text; fix: what helps then; notes: worth knowing, nothing is missing
 * @param {(state: object) => void} site.show the card on the page
 * @param {(error: Error, again: (more?: object) => void, asking: { site: string }) => void} site.fail says why nothing was copied; again({ files }) asks all the same and opens these beside the AI site
 * @param {() => boolean} [site.busy] something else is under way
 * @param {(body: string) => boolean} [site.isEntry]
 * @param {(lang: string) => Promise<string>|string} [site.scope] how much of the page is asked about, when that is not all of it: "first 20 answers"
 * @param {() => string[]} [site.ids] other names of the same note, as in popup-app.js
 * @param {(passage: import('./passage.js').passageOf) => object|null} [site.around] what stands around a selected passage, straight from the page: see passageText(). Without it, or when it finds nothing, the note is read for it
 */
export function createPageAsk({ kind, read, show, fail, busy = () => false, isEntry, scope = () => '', ids = () => [], around = () => null }) {
  let asking = false;
  const single = () => !['answers', 'list'].includes(kind());
  const names = () => [...new Set([...ids(), pageKey(location.href)].filter(Boolean))];

  async function ask(question, by, to, lang, options = {}, follow = async () => null) {
    if (asking || busy()) return;
    const t = askWords(lang);
    asking = true;
    let note;
    let copied = '';
    let back = null;
    let given = null;
    let fresh = true;
    const known = names(); // the address can change while it is being read
    const keep = (why = '') => keepQuestion(known, { question, preset: by.preset, why });
    keep();
    const stop = new AbortController();
    const name = PRESETS[by.preset]?.[/^zh/i.test(lang) ? 'zh' : 'en'] || question; // the card takes the place of the questions
    const asked = t('about1', { question: [...name].length > NAMED ? `${[...name].slice(0, NAMED).join('').trimEnd()}…` : name });
    const tell = (title, progress) => { if (!stop.signal.aborted) show({ tone: 'working', title, progress, text: asked + (to.url ? t('opening', { site: to.name }) : ''), cancel: () => stop.abort(canceledError()) }); };
    tell(t('preparing'));
    try {
      // The clipboard is claimed within the click; the text follows
      await copyTextLater(async () => {
        note = await orStopped(read({ ...options, signal: stop.signal, tell }), stop.signal);
        const parsed = splitNote(note.markdown, { isEntry });
        const { kept } = partsFor(parsed, by);
        back = options.files?.length ? null : await follow();
        const had = back && hadBefore(parsed.parts, back);
        fresh = !had || [...kept].some((id) => !had.has(id));
        given = { ids: known, ...givenOf(parsed.parts, kept) };
        copied = askText({ parts: parsed.parts, kept, body: joinNote(parsed, kept), question, lang, attached: options.files?.length > 0, given: had, title: /^# (.+)$/m.exec(parsed.head)?.[1].trim() || pageTitle() });
        return copied;
      });
    } catch (error) {
      asking = false;
      if (isCanceled(error)) { dropQuestion(known); show({ tone: 'info', title: saveText(lang)('canceledCopy') }); return; }
      keep(note ? '' : 'unread');
      fail(error, (more) => ask(question, by, to, lang, { ...options, ...more }, follow), { site: to.url ? to.name : '' });
      return;
    }
    asking = false;
    markAsked('note');
    const { lacking = [], notes = [], fix } = note;
    const done = (text) => show({ tone: 'good', title: t(!back ? 'done' : fresh ? 'doneMore' : 'doneOn'), text, more: notes.join(' ') });
    const open = async (files = []) => {
      dropQuestion(known);
      const went = await chrome.runtime.sendMessage({ type: OPEN_AI_SITE, action: OPEN_AI_SITE, site: to.id, ...(files.length ? { files } : {}), ...(to.url ? { given } : {}), ...(back ? { back: back.tab } : {}) }).catch(() => null);
      if (!to.url) { if (options.files) done(t(files.length ? 'pasteFiles' : 'pasteAny')); return; }
      done(t(!went?.ok ? 'notOpened' : files.length ? 'pasteFilesAt' : 'paste', { site: to.name }));
    };
    if (!options.files && !(back && !fresh) && lacking.length && !lacksNothing(fix, copied)) { // the new tab would cover what is missing
      keep('partly');
      const { steps, actions } = remedies(fix, { lang, text: copied, site: to.url && to.name, open, again: () => ask(question, by, to, lang, options, follow) });
      show({ tone: fix?.enough && fix.title ? 'good' : 'warn', stay: true, title: fix?.title || t('partly'), text: [...lacking, !steps && to.url && t('paste', { site: to.name })].filter(Boolean).join(' '), steps, more: notes.join(' '), actions: actions.map(({ href, run, ...x }) => ({ ...x, run: run || (() => { window.open(href, '_blank', 'noopener'); }) })) });
    } else if (to.url || options.files?.length) await open(options.files);
    else { dropQuestion(known); done(t('pasteAny')); }
  }

  /** The section the passage stands in. What cannot be read, or takes too long, is left out: the passage itself is what was asked about */
  async function findAround(passage, { signal, tell }) {
    const here = { title: pageTitle(), url: location.href.replace(/#.*$/, '') };
    const near = around(passage);
    if (near) return { ...here, ...near };
    const over = new AbortController();
    const end = () => over.abort(canceledError());
    signal.addEventListener('abort', end, { once: true });
    const timer = setTimeout(end, AROUND_MS);
    try {
      const { markdown } = await orStopped(read({ allowAbstract: true, signal: over.signal, tell }), over.signal);
      const parsed = splitNote(markdown, { isEntry });
      return { ...here, title: /^# (.+)$/m.exec(parsed.head)?.[1].trim() || here.title, section: aroundPassage(parsed.parts, passage) };
    } catch (error) {
      if (signal.aborted) throw canceledError();
      if (!isCanceled(error)) console.warn('[to-md] the text around the selection could not be read', error);
      return here;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', end);
    }
  }

  async function askPassage(passage, question, by, to, lang, follow = async () => null) {
    if (asking || busy()) return;
    const t = askWords(lang);
    asking = true;
    const stop = new AbortController();
    const tell = (title = t('preparing'), progress) => { if (!stop.signal.aborted) show({ tone: 'working', title, progress, text: to.url ? t('opening', { site: to.name }) : '', cancel: () => stop.abort(canceledError()) }); };
    tell();
    let found;
    let back;
    let given;
    try {
      await copyTextLater(async () => {
        found = await orStopped(findAround(passage, { signal: stop.signal, tell }), stop.signal);
        back = await follow();
        ({ section: found.section, given } = sectionFor(found.section, back, single()));
        return passageText({ ...found, question, passage, lang });
      });
    } catch (error) {
      asking = false;
      if (isCanceled(error)) { show({ tone: 'info', title: saveText(lang)('canceledCopy') }); return; }
      fail(error, () => askPassage(passage, question, by, to, lang, follow), { site: to.url ? to.name : '' });
      return;
    }
    asking = false;
    markAsked('passage');
    const went = to.url && await chrome.runtime.sendMessage({ type: OPEN_AI_SITE, action: OPEN_AI_SITE, site: to.id, given: { ids: names(), ...given }, ...(back ? { back: back.tab } : {}) }).catch(() => null);
    const { title, more } = passageDone(found.section, lang);
    show({ tone: 'good', title, text: to.url ? t(went?.ok ? 'paste' : 'notOpened', { site: to.name }) : t('pasteAny'), more });
  }

  /** What is selected on the page right now; text: what the browser says is, where the page cannot tell (its PDF viewer) */
  function selected(lang, text = '') {
    const passage = passageOf(window.getSelection()) || (text.trim() ? { text: text.trim(), around: '', node: null } : null);
    if (!passage) return null;
    return { ...passage, kind: passageKind(passage, lang) };
  }

  /** A box whose questions are asked about this page */
  function box(lang, options = {}) {
    const made = createAskBox({
      lang,
      noteIds: names,
      ...options,
      onAsk: (question, by) => { const passage = made.passage(); if (question && passage) askPassage(passage, question, by, made.site(), lang, made.follow); else if (question) ask(question, by, made.site(), lang, {}, made.follow); },
      onWhole: () => { goOn(made); },
      onType: (text) => { if (made.passage()) return; if (text.trim()) keepQuestion(names(), { question: text, why: 'typed' }); else dropQuestion(names()); },
    });
    made.setKind(kind());
    tellScope(made, lang);
    goOn(made);
    if (options.rows) offerPassageTip(() => made.setTip()); // the box that is opened looks at the selection; one that stands in the page does not
    return made;
  }

  const tellScope = (made, lang) => { Promise.resolve(scope(lang)).then((text) => made.setScope(text)).catch(() => {}); };

  /** What was left unasked, here or in the popup. Questions about several notes stay with the popup, which can bring the others */
  async function goOn(made) {
    const left = await keptQuestion(names());
    if (asking || made.passage() || made.own.value && made.own.value !== left?.question) return;
    made.resume(left?.others?.length ? null : left);
  }

  let panel;
  let panelLang;
  return {
    box,
    styles: askStyles,
    /** The popup asks about what is selected here: see SELECTED. @returns {boolean} whether the message was that */
    hear({ type, action, read: name, question, lang, before }, reply) {
      if (SELECTED !== (type || action)) return false;
      const passage = selected(lang);
      if (!passage) reply(null);
      else if (!question) reply({ text: passage.text, kind: passage.kind });
      else {
        reading(name, (signal) => findAround(passage, { signal, tell() {} }))
          .then((found) => { const { section, given } = sectionFor(found.section, before, single()); reply({ text: passageText({ ...found, section, question, passage, lang }), more: passageDone(section, lang).more, given }); }).then(null, () => reply(null));
      }
      return true;
    },
    /** The one box beside the round button, made when it is first opened */
    open(lang, { text = '' } = {}) {
      const passage = selected(lang, text);
      if (panelLang !== lang) { panel = box(lang, { rows: true }); panelLang = lang; } else if (!passage) { goOn(panel); tellScope(panel, lang); }
      panel.look();
      panel.setKind(kind());
      if (passage || panel.passage()) { panel.resume(null); panel.own.value = ''; panel.own.dispatchEvent(new Event('input')); }
      panel.setPassage(passage);
      return panel;
    },
  };
}
