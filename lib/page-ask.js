/**
 * Asking an AI from the web page itself, without opening the popup: the question and the sections it needs go to the
 * clipboard, the page's card says so, and the AI site opens. Used with page-ui.js.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { OPEN_AI_SITE } from './ai-sites.js';
import { askWords, createAskBox } from './ask-box.js';
import { canceledError, isCanceled, orStopped } from './cancel.js';
import { copyTextLater } from './clipboard.js';
import { askText, partsFor } from './note-ask.js';
import { joinNote, splitNote } from './note-parts.js';
import { lacksNothing, remedies } from './remedy.js';
import { saveText } from './save-panel.js';

/** The ask box as ui.css and popup.css draw it, for a shadow root that already has page-ui's styles */
export const askStyles = `
.ask { display: block; margin: 0; color: var(--ink); }
.ask-top { display: flex; align-items: center; gap: 8px; }
.ask-top h2 { margin: 0; font: 600 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }
.ask-top > span { margin-left: auto; color: var(--ink-2); font-size: 12px; }
.ask-site { display: inline-flex; align-items: center; gap: 5px; min-height: 28px; padding: 2px 8px 2px 10px; border-radius: 6px; background: var(--fill); }
.ask-site span { font-size: 12px; font-weight: 500; }
.ask-site svg { rotate: 90deg; color: var(--ink-2); }
.ask-site[aria-expanded="true"] svg { rotate: -90deg; }
.ask-site:hover { background: var(--fill-hover); }
.asks { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.asks button { min-height: 32px; padding: 5px 12px; border-radius: 16px; background: var(--fill); font-size: 13px; text-align: start; }
.asks button:hover { background: var(--fill-hover); }
.asks button[aria-pressed="true"] { background: var(--fill-hover); color: var(--brand-ink); font-weight: 600; }
.asks-rows { display: grid; gap: 2px; overflow: hidden; border-radius: 10px; }
.asks-rows button { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 3px 12px; border-radius: 0; }
.asks-rows b { flex: none; min-width: 5em; font-size: 13px; font-weight: 500; }
.asks-rows small { flex: 1; min-width: 0; overflow: hidden; color: var(--ink-2); font: inherit; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.asks-rows button:focus-visible { outline-offset: -2px; box-shadow: none; border-radius: 10px; }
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
 * @param {(options: object) => Promise<{ markdown: string, lacking?: string[], notes?: string[], fix?: import('./remedy.js').Fix }>} site.read
 *   the page as Markdown; options.signal says when nobody waits for it any more; rejects when it cannot be read. lacking: what did not make it into the text; fix: what helps then; notes: worth knowing, nothing is missing
 * @param {(state: object) => void} site.show the card on the page
 * @param {(error: Error, again: (more?: object) => void, asking: { site: string }) => void} site.fail says why nothing was copied; again({ files }) asks all the same and opens these beside the AI site
 * @param {() => boolean} [site.busy] something else is under way
 * @param {(body: string) => boolean} [site.isEntry]
 */
export function createPageAsk({ kind, read, show, fail, busy = () => false, isEntry }) {
  let asking = false;

  async function ask(question, by, to, lang, options = {}) {
    if (asking || busy()) return;
    const t = askWords(lang);
    asking = true;
    let note;
    let copied = '';
    const stop = new AbortController();
    show({ tone: 'working', title: t('preparing'), cancel: () => stop.abort(canceledError()) });
    try {
      // The clipboard is claimed within the click; the text follows
      await copyTextLater(async () => {
        note = await orStopped(read({ ...options, signal: stop.signal }), stop.signal);
        const parsed = splitNote(note.markdown, { isEntry });
        const { kept } = partsFor(parsed, by);
        copied = askText({ parts: parsed.parts, kept, body: joinNote(parsed, kept), question, lang, attached: options.files?.length > 0 });
        return copied;
      });
    } catch (error) {
      asking = false;
      if (isCanceled(error)) { show({ tone: 'info', title: saveText(lang)('canceledCopy') }); return; }
      fail(error, (more) => ask(question, by, to, lang, { ...options, ...more }), { site: to.url ? to.name : '' });
      return;
    }
    asking = false;
    const { lacking = [], notes = [], fix } = note;
    const done = (text) => show({ tone: 'good', title: t('done'), text, more: notes.join(' ') });
    const open = async (files = []) => {
      const went = await chrome.runtime.sendMessage({ type: OPEN_AI_SITE, action: OPEN_AI_SITE, site: to.id, ...(files.length ? { files } : {}) }).catch(() => null);
      if (!to.url) { if (options.files) done(t('pasteAny')); return; }
      done(t(went?.ok ? 'paste' : 'notOpened', { site: to.name }));
    };
    if (!options.files && lacking.length && !lacksNothing(fix, copied)) { // the new tab would cover what is missing
      const { hint, actions } = remedies(fix, { lang, text: copied, site: to.url && to.name, open, again: () => ask(question, by, to, lang, options) });
      show({ tone: 'warn', stay: true, title: t('partly'), text: [...lacking, hint].filter(Boolean).join(' '), more: notes.join(' '), actions: actions.map(({ href, run, ...x }) => ({ ...x, run: run || (() => { window.open(href, '_blank', 'noopener'); }) })) });
    } else if (to.url || options.files?.length) await open(options.files);
    else done(t('pasteAny'));
  }

  /** A box whose questions are asked about this page */
  function box(lang, options = {}) {
    const made = createAskBox({ lang, ...options, onAsk: (question, by) => { if (question) ask(question, by, made.site(), lang); } });
    made.setKind(kind());
    return made;
  }

  let panel;
  let panelLang;
  return {
    box,
    styles: askStyles,
    /** The one box beside the round button, made when it is first opened */
    open(lang) {
      if (panelLang !== lang) { panel = box(lang, { rows: true }); panelLang = lang; }
      panel.setKind(kind());
      return panel;
    },
  };
}
