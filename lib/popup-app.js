/**
 * The popup of every to-Markdown extension: what it shows and how saving, copying and coming back to a running
 * export work. An extension only says how to recognise its pages and how to ask for the text.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * All state lives in `state`; every change goes through show(), which redraws from it.
 */
import { openAiSite } from './ai-sites.js';
import { askWords, createAskBox } from './ask-box.js';
import { openNotes, readMany } from './ask-many.js';
import { CANCEL_EXPORT, askToRead, canceledError, isCanceled, orStopped } from './cancel.js';
import { copyTextLater } from './clipboard.js';
import { bindDiagnostics } from './diagnostics.js';
import { h, icon, setState, setText, stepList } from './ui-dom.js';
import { pageKey, watchJob } from './export-jobs.js';
import { unlockFolder } from './folder-store.js';
import { mcpStatusText } from './mcp-panel.js';
import { givenOf, hadBefore } from './follow.js';
import { PRESETS, askManyText, askText, partsFor } from './note-ask.js';
import { joinNote, splitNote } from './note-parts.js';
import { markAsked, offerPassageTip } from './first-asks.js';
import { SELECTED, passageDone, passageText } from './passage.js';
import { buildObsidianNewUri } from './obsidian-uri.js';
import { lengthText, openPreview, previewText } from './preview-page.js';
import { fitPopup, move } from './popup-fit.js';
import { createRecentList } from './recent-exports.js';
import { joinFixes, lacksNothing, remedies } from './remedy.js';
import { createTimeLeft } from './time-left.js';
import { dropQuestion, keepQuestion, keptQuestion } from './unasked.js';
import { canRetry, isSavePending, needsSettings, saveButtonText, saveErrorText, saveTarget, saveText, wantsImages } from './save-panel.js';

const TEXT = {
  zh: {
    settings: '设置', recent: '最近导出', options: '导出选项', others: '其他', actions: '导出', retry: '重试', refresh: '刷新页面', reading: '正在读取当前页…', cancel: '取消', canceling: '正在取消…',
    exportMd: '导出 Markdown', working: '正在转换…', saved: '已保存', savedPart: '已保存，但不完整', again: '再存一份（不覆盖）', fetchAgain: '重新取内容，另存一份', show: '在文件夹中显示',
    copy: '复制 Markdown', copying: '正在复制…', copied: '已复制', copyFailed: '没有复制成功', copyHint: '浏览器没让写入剪贴板。别关这个小窗，再点一次。', copyRetry: '再复制一次', saveShort: '导出', copyShort: '复制', saveMine: '只导出本页', copyMine: '只复制本页',
    download: '下载 .md 文件', downloadTitle: '另存一份到浏览器的下载文件夹',
    toDownloads: '存到浏览器的下载文件夹', toFolder: '存进笔记文件夹', toMcp: '通过本地服务直接写入', mayClose: '可以关掉这个小窗，会继续存', willStop: '关掉这个小窗会停下', toObsidian: '经剪贴板新建笔记，图片保留在线链接',
    choose: '改存到笔记文件夹', change: '更换位置',
    more: '更多', isOn: '已开：', pictures: '图片', and: '、',
    menu: '网页右键菜单里也能导出', noShortcut: '还没有快捷键', setShortcut: '设置快捷键', addons: '快捷键可在附加组件管理器里设置',
    second: '文件夹里已有同名文件，所以这份加了 {n}。', failed: '没有保存成功', failedHint: '点「重试」；还不行就刷新页面。',
  },
  en: {
    settings: 'Settings', recent: 'Recent', options: 'Export options', others: 'More', actions: 'Export', retry: 'Retry', refresh: 'Reload page', reading: 'Reading this page…', cancel: 'Cancel', canceling: 'Canceling…',
    exportMd: 'Export Markdown', working: 'Converting…', saved: 'Saved', savedPart: 'Saved, but incomplete', again: 'Save another copy', fetchAgain: 'Try again for the rest (new file)', show: 'Show in folder',
    copy: 'Copy Markdown', copying: 'Copying…', copied: 'Copied', copyFailed: 'Couldn’t copy', copyHint: 'The browser blocked the clipboard. Keep this popup open and copy again.', copyRetry: 'Copy again', saveShort: 'Export', copyShort: 'Copy', saveMine: 'Export page', copyMine: 'Copy page',
    download: 'Download .md', downloadTitle: 'Also put a copy in your browser’s download folder',
    toDownloads: 'Goes to your Downloads folder', toFolder: 'Goes into your notes folder', toMcp: 'Written by the local service', mayClose: 'Keeps saving if closed', willStop: 'Closing this stops it', toObsidian: 'New note via the clipboard; images stay online',
    choose: 'Use a notes folder', change: 'Change',
    more: 'More', isOn: 'On: ', pictures: 'pictures', and: ', ',
    menu: 'Also in the right-click menu', noShortcut: 'No shortcut yet', setShortcut: 'Set a shortcut', addons: 'Set a shortcut in the Add-ons Manager',
    second: 'That name was taken, so this one ends in {n}.', failed: 'Not saved', failedHint: 'Select Retry. If it keeps failing, reload the page.',
  },
};
const JOB_SHOWN_MS = 10 * 60 * 1000;
const SELECTED_MS = 500;
const NAME_SAID = 24; // in a step
const TITLE_SAID = 44; // enough to tell one open tab from another; a Chinese character counts as two

/** A title inside a sentence that goes on to say something else */
function brief(title, most = TITLE_SAID) {
  let room = most;
  const end = [...title].findIndex((x) => { room -= x > '\u2e80' ? 2 : 1; return room < 0; });
  if (end < 0) return title;
  const cut = [...title].slice(0, end).join('');
  return `${(/[\w]$/.test(cut) && cut.replace(/\s+\S*$/, '')) || cut}…`;
}

/** A long file name keeps its end: that is where "(1)" tells a second copy from the first */
function fileLine(name) {
  const end = /.{0,6} \(\d+\)\.\w+$/u.exec(name)?.[0];
  const start = end && brief(name.slice(0, -end.length), 46);
  return end && start.endsWith('…') ? start + end : name;
}

/** “(1)” is the browser's or the folder's way to say that the name was taken; a year in the name is longer */
const copyMark = (name) => / (\(\d{1,2}\))\.\w+$/u.exec(name || '')?.[1];

export const popupText = (lang) => (key) => (lang === 'zh' ? TEXT.zh : TEXT.en)[key];

/** An action as words: a button, or a link when it opens a page */
function action({ id, label, href, run, busy }, className, ...children) {
  const inside = children.length ? children : [label];
  return href
    ? h('a', { id, class: className, href, target: '_blank', rel: 'noopener noreferrer' }, ...inside)
    : h('button', { id, class: className, disabled: busy, onclick: run }, ...inside);
}

/** Browsers other than Firefox can open their shortcut page from a link */
export function shortcutsPage(ua = navigator.userAgent) {
  if (/\bFirefox\//.test(ua)) return '';
  return `${/\bEdg\//.test(ua) ? 'edge' : 'chrome'}://extensions/shortcuts`;
}

/** obsidian:// opens in the page's own tab: the browser only asks "Open Obsidian?" and stays where it is */
async function openObsidian(tabId, uri) {
  try {
    await chrome.tabs.update(tabId, { url: uri });
  } catch { // Firefox refuses custom schemes in tabs.update
    const a = h('a', { href: uri, target: '_blank', rel: 'noopener noreferrer', hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
  }
}

/**
 * @typedef {{ ok: true, filename?: string, title?: string, downloadId?: number, tone?: 'good'|'warn'|'info', notes?: string[], lost?: boolean }} Saved
 *   lost: reading and saving once more may bring what is missing
 * @typedef {{ ok: false, code?: string, folder?: string, title?: string, hint?: string, tone?: 'bad'|'warn'|'info', diagnose?: boolean, retry?: false|Function, retryLabel?: string, refresh?: boolean, steps?: { why: string, list: string[] }, actions?: object[], replace?: object }} Failed
 *   replace: { label, desc, run|href } takes the place of the main action; with `beside` the other actions stay
 *   ways: { label, desc, run|href, more }[] other ways to get the text, best first
 *
 * @param {object} site
 * @param {string} site.app for diagnostics, e.g. "arxiv-md"
 * @param {string} site.name
 * @param {string} site.icon
 * @param {'zh'|'en'} site.lang
 * @param {string} site.command name of the export command in the manifest
 * @param {{ settings: string, save: string, mcp: string, preview: string }} site.pages
 * @param {object} site.mcpMessage asks the background for the MCP status
 * @param {() => { vault: string, folder: string }|Promise<object>} site.obsidian
 * @param {{ get: () => Promise<boolean|undefined>, set: (on: boolean) => Promise<void> }} site.images
 * @param {{ id: string, label: string, brief?: string, title?: string, get: () => Promise<boolean>, set: (on: boolean) => Promise<void>, on?: (page: object) => boolean, changed?: Function }[]} site.toggles
 * @param {(tab: object, app: object) => Promise<object>} site.detect the page: { kind: 'note', type, title, masthead, facts: (string|{code:string}|Array)[], pages, notice, ids }
 *   openMore: what is under “More” is needed here, so it starts open
 *   ids: other names of the same note, e.g. its DOI: a question that could not be asked here is found again on another page about it
 *   notice: { tone, title, text, actions } what to know about the page before clicking anything, drawn as a block under the facts
 * 
 *   or { kind: 'none', title, text, code, refresh, actions }
 * @param {(target: string, options: object, app: object, again: Function) => Promise<Saved|Failed>} site.save again(more) does the same once more, with more options
 * @param {(app: object, options: object, again: Function) => Promise<{ ok: true, markdown: string, filename: string, notes?: string[], tone?: 'info'|'warn', actions?: object[], fix?: import('./remedy.js').Fix }|Failed>} site.read
 * @param {(page: object) => string} site.askKind which ready-made questions fit the page, see ASKS in note-ask.js
 * @param {(body: string) => boolean} [site.isEntry] see splitNote()
 * @param {(tab: object) => { key: string, title: string, by?: string }|null} site.sibling a tab whose note can be asked about together with others, see openNotes(). They are read with site.read(), where app.other is true; app.signal says when nobody waits for the text any more
 * @param {(job: object, app: object, again: Function) => Saved|Failed} site.fromJob a job the background finished
 * @param {(job: object, app: object) => object} [site.progress] { label, value, actions } for progress only this extension has
 * @param {(app: object) => { id: string, label: string, brief?: string, title?: string, when?: string, run: Function, on?: boolean, always?: boolean }[]} [site.quiet] small actions; `brief` names it on the line that says what is under “More”; `when` says beside it what it is for, while there is room; `always` also works while busy or when saving can't
 * @param {(app: object) => Element|null} [site.controls] drawn once, between the options and the action
 * @param {(app: object) => Element|null} [site.tasks] drawn once, above the recent exports
 * @param {(app: object, tell: (step: Step|null) => void) => () => void} [site.steps] how far the reading behind saving, copying and asking is; returns a function that stops watching
 *   Step: { label, short, copying, early, say, value, rest } where value is 0–1 or null, rest: more of unknown length comes after it, short fits next to a question, `copying` on the copy button, idle also shows it before anything was clicked, in the words of `early`
 * @param {(app: object) => Promise<unknown>} [site.cancel] stops the save under way; the background is asked to otherwise
 * @param {(app: object) => Element[]} [site.foot]
 */
export async function startPopup(site) {
  const { lang } = site;
  const t = popupText(lang);
  const s = saveText(lang);
  const a = askWords(lang);
  const state = {
    page: null,
    target: { kind: '', name: '' },
    images: undefined,
    running: null, // { label, value, actions, stop: how to cancel it, aim: what it leads to when that is no file }
    outcome: null, // Saved, shown in place of the action
    problem: null, // Failed, shown right under it
    copy: '', // '' | 'busy' | what the button says for a moment
    asking: false, // the copy under way answers a question
    many: null, // of several notes read together, the share that is ready
    step: null, // how far reading the page's text is, whoever asked for it
    shortcut: null,
  };
  let failure = {};
  let startedAt = 0;
  let own = false; // waiting for an export this popup started: it reports the result itself
  let copyTimer;
  let canceling = false; // the background may be busy converting for a moment
  let stopper = new AbortController(); // for what this popup reads itself

  /** Only the words change: what is around them keeps its place and its focus */
  const clock = createTimeLeft({ lang: () => lang, onChange: (text) => { setText(left, text && !state.asking ? `${text} · ` : ''); askBox.left(state.asking ? text : ''); } });
  const left = h('span', { id: 'left' });

  const openPage = (path) => { chrome.tabs.create({ url: chrome.runtime.getURL(path) }); window.close(); };
  const openSettings = (path = site.pages.save) => openPage(path);

  // ---------- drawn once ----------
  const mcp = h('button', { id: 'mcp', class: 'link link-quiet', hidden: true, text: 'MCP', onclick: () => openSettings(site.pages.mcp) });
  const top = h('header', { class: 'top' }, h('img', { src: site.icon, alt: '' }), h('h1', { text: site.name }), mcp,
    h('button', { id: 'settings', class: 'icon-btn', title: t('settings'), 'aria-label': t('settings'), onclick: () => { chrome.runtime.openOptionsPage(); window.close(); } }, icon('settings', 18)));

  const note = h('section', { id: 'note', class: 'note', 'aria-live': 'polite' }, h('p', { class: 'facts', text: t('reading') }));
  const imagesBox = h('input', { type: 'checkbox', id: 'images', onchange: () => { state.images = imagesBox.checked; site.images.set(imagesBox.checked); } });
  const toggles = site.toggles.map((toggle) => {
    const box = h('input', { type: 'checkbox', id: toggle.id, onchange: () => { toggle.set(box.checked); toggle.changed?.(box.checked); } });
    return { ...toggle, box, row: h('label', { class: 'check', title: toggle.title }, box, h('span', { text: toggle.label })) };
  });
  const imagesFor = h('span'); // copying keeps the links whatever this says
  const imagesRow = h('label', { class: 'check', title: s('withImagesTitle') }, imagesBox, imagesFor);
  const options = h('div', { class: 'options', id: 'options', role: 'group', 'aria-label': t('options'), hidden: true }, imagesRow, toggles.map((x) => x.row));

  const fill = h('span', { class: 'fill' });
  const label = h('span', { class: 'label' });
  const about = h('small', { hidden: true });
  const spin = h('span', { class: 'spinner', hidden: true });
  const key = h('kbd', { 'aria-hidden': 'true' });
  const save = h('button', { id: 'save', class: 'save', 'aria-describedby': 'where', onclick: () => main() }, fill, spin, h('span', { class: 'words' }, label, about), key);
  const outcome = h('div', { id: 'outcome', class: 'outcome', role: 'status', hidden: true });
  const problem = h('div', { id: 'problem', class: 'outcome', role: 'alert', hidden: true });
  const where = h('div', { id: 'where', class: 'where' });
  const spoken = h('p', { class: 'sr-only', role: 'status' });
  const copy = h('button', { id: 'copy', class: 'btn', onclick: () => (canCopyAgain(state.problem) ? state.problem.retry() : copyNote()) });
  const preview = h('button', { id: 'preview', class: 'btn', title: previewText(lang)('openTitle'), onclick: async () => { if (isBusy()) return; await openPreview(site.pages.preview, app.tab, site.previewParams?.(app)); window.close(); } });
  /** Next to the count on the copy button, where the preview cannot be opened meanwhile */
  const stopCopy = h('button', { id: 'copy-cancel', class: 'btn', text: t('cancel'), hidden: true, onclick: () => { copy.focus(); stopReading(); } });
  const second = h('div', { class: 'second' }, copy, preview, stopCopy);
  const ways = h('ul', { id: 'ways', class: 'ways', hidden: true });
  const quiet = h('div', { class: 'quiet', hidden: true }); // until there is something in it
  const stage = h('section', { id: 'stage', 'aria-label': t('actions'), hidden: true }, save, outcome, problem, ways, where, spoken, second);
  const askBox = createAskBox({ lang, rows: true, onCancel: stopReading, noteIds: () => (app.tab ? ids() : []), onFollow: () => fit(), onWhole: () => { askBox.own.value = ''; fit(); goOn(); }, onType: (text) => { if (askBox.passage()) return; if (text.trim()) keepQuestion(ids(), { question: text, others: askBox.others().map((x) => x.key), why: 'typed' }); else dropQuestion(ids()); }, onAsk: (question, by) => { if (question && askBox.passage()) askPassage(question, askBox.passage()); else if (question) askNote(question, { ...by, others: askBox.others() }); } });
  askBox.root.hidden = true;
  const recent = h('section', { id: 'recent', class: 'list', hidden: true });
  const keyHint = h('span', { id: 'shortcut' });
  let recentAsked = false;
  const toRecent = h('button', { id: 'to-recent', class: 'link', hidden: true, text: t('recent'), onclick: () => { recentAsked = true; fit(); recent.scrollIntoView({ block: 'end' }); recent.querySelector('li button, li a')?.focus({ preventScroll: true }); } });
  // What is needed now and then is one click away, and stays open for those who use it. The line says what is in there, or what is switched on
  let opened; // what was clicked here; until then it is open for those who left it open, and where the page needs what is in there
  let kept = false;
  let cramped = false; // opening it unasked would push something else out of sight
  const isOpen = () => opened ?? Boolean((kept || state.page?.openMore) && !cramped);
  const inside = h('small');
  let names = []; // of the small actions
  const more = h('button', { id: 'more', class: 'more', 'aria-expanded': 'false', 'aria-controls': 'rest', onclick: () => { opened = !isOpen(); chrome.storage.local.set({ popupMore: opened }); drawMore(); fit(); } }, h('b', { text: t('more') }), icon('chevron', 14), inside);
  const last = h('div', { class: 'last' }, keyHint, h('span', { id: 'version', text: `v${chrome.runtime.getManifest().version}` }));
  const rest = h('section', { id: 'rest', class: 'rest', 'aria-label': t('others'), hidden: true }, options, quiet);
  const bar = h('div', { class: 'bar' }, more);
  const foot = h('footer', { class: 'foot' }, bar, rest, toRecent, last); // what the line opens comes next for the keyboard; the other link stands at its end

  const app = {
    tab: null,
    state,
    get page() { return state.page; },
    get type() { return state.page?.type; },
    get signal() { return stopper.signal; },
    show,
    run,
    fail,
    main: (options, once) => saveNote(options, once),
    openPage,
    openSettings,
    refresh,
    /** How much of the page a question is about, such as "first 20 answers"; empty: all of it */
    scope: (text) => askBox.setScope(text),
    /** The question that could not be asked is not wanted any more */
    dropQuestion: () => dropQuestion(ids()),
  };
  const controls = site.controls?.(app);
  const tasks = site.tasks?.(app);
  const body = h('main', {}, note, controls, stage, askBox.root, tasks, recent);
  const pop = h('div', { class: 'pop' }, top, body, foot);
  document.body.replaceChildren(pop);
  if (site.foot) keyHint.after(...site.foot(app));
  const list = createRecentList({ root: recent, lang: () => lang, onDraw: () => fit() });

  // ---------- redraw ----------
  const fitOnce = () => fitPopup({ pop, body, ask: askBox.root, recent, toRecent, recentAsked, tucked: state.page?.kind === 'note' });
  function fit() {
    if (cramped) { cramped = false; drawMore(); }
    if (fitOnce() || opened != null || !isOpen()) return;
    cramped = true;
    drawMore();
    fitOnce();
  }

  function show(patch = {}) {
    Object.assign(state, patch);
    drawNote();
    drawStage();
    drawMore();
    drawKeys();
    fit();
  }

  let drawnPage;
  const waiting = h('span', { id: 'waiting', hidden: true });
  const noticeBox = h('div', { id: 'notice', class: 'outcome' });
  function drawNote() {
    const { page, step } = state;
    // before anything is clicked, or when the popup comes back to a copy it was closed on
    waiting.hidden = !step?.idle || isBusy();
    setText(waiting, waiting.hidden ? '' : step.early || step.label);
    if (waiting.previousElementSibling?.previousElementSibling) waiting.previousElementSibling.hidden = !waiting.hidden; // takes the place of the last fact: the popup must not grow
    if (!page || page === drawnPage) return;
    drawnPage = page;
    const isNote = page.kind === 'note';
    if (isNote) {
      const fact = (value) => h('span', { class: value.code && 'code', text: value.code || value });
      const line = (facts) => h('span', { class: 'facts-line' }, facts.filter(Boolean).map(fact));
      const lines = (page.facts || []).filter((x) => x && x.length !== 0);
      note.className = 'note';
      note.replaceChildren(...[
        page.masthead && h('p', { class: 'masthead', id: 'masthead', text: page.masthead }),
        h('h2', { id: 'title', title: page.title, text: page.title }),
        lines.length && h('p', { class: 'facts', id: 'facts' }, lines.map(line)),
        page.notice && noticeBox,
      ].filter(Boolean));
      note.querySelector('.facts-line:last-child')?.append(waiting);
      if (page.notice) {
        const { tone, title, text, actions = [] } = page.notice;
        fillOutcome(noticeBox, tone, title, [text], actions.map((x) => action(x, 'link')));
      }
    } else {
      failure = page.code ? { page: page.type, code: page.code, route: 'detect', ms: page.ms } : failure;
      note.className = 'none';
      note.replaceChildren(...[
        h('h2', { id: 'title', text: page.title }),
        page.text && h('p', { text: page.text }),
        (page.actions?.length || page.refresh || page.code) && h('div', { class: 'row' },
          page.refresh && h('button', { id: 'refresh', class: 'btn btn-main', text: t('refresh'), onclick: refresh }),
          (page.actions || []).map((x, i) => action(x, `btn ${i || page.refresh ? '' : 'btn-main'}`)),
          page.code && diagnostics('link link-quiet')),
      ].filter(Boolean));
    }
    stage.hidden = !isNote;
    if (controls) controls.hidden = !(isNote && site.hasControls?.(page));
    imagesRow.hidden = page.images === false;
    for (const { on, row } of toggles) row.hidden = Boolean(on) && !on(page);
    preview.title = previewText(lang, site.askKind(page))('openTitle');
  }

  function diagnostics(className = 'link') {
    const button = h('button', { id: 'diagnostics', class: className });
    bindDiagnostics(button, () => lang, () => ({ app: site.app, page: state.page?.type, ...failure }));
    return button;
  }

  /** Why this file has a number, unless the article's own title ends in one */
  function secondCopy(name) {
    const mark = copyMark(name);
    return mark && !state.page?.title?.trim().endsWith(mark) && t('second').replace('{n}', mark);
  }

  const TONES = { good: 'check', warn: 'alert', bad: 'alert' };
  function fillOutcome(box, tone, title, lines, actions, steps) {
    box.className = `outcome is-${tone}`;
    box.replaceChildren(icon(TONES[tone] || (box === outcome ? 'clock' : 'alert'), 18), h('div', { class: 'say' },
      h('b', { text: title }), lines.filter(Boolean).map((x, i) => h('p', { class: i ? 'extra' : box === outcome && 'file', title: !i && box === outcome && x, text: !i && box === outcome ? fileLine(x) : x })),
      h('div', { class: 'row' }, actions),
      steps && stepList(steps))); // after the button: they come once the site is open
    box.hidden = false;
  }

  function drawMore() {
    const isNote = state.page?.kind === 'note';
    bar.hidden = !isNote;
    const open = isOpen();
    rest.hidden = !isNote || !open;
    last.hidden = isNote && !open;
    more.setAttribute('aria-expanded', String(open));
    const on = options.hidden ? [] : [!imagesRow.hidden && imagesBox.checked && t('pictures'), ...toggles.map((x) => !x.row.hidden && x.box.checked && (x.brief || x.label))].filter(Boolean);
    const all = [!options.hidden && !imagesRow.hidden && t('pictures'), ...names, ...(options.hidden ? [] : toggles.map((x) => !x.row.hidden && (x.brief || x.label)))].filter(Boolean);
    setText(inside, open ? '' : on.length ? t('isOn') + on.join(t('and')) : [...new Set(all)].join(t('and')));
  }

  /** The keys are on the main button; when that says something else they move to the last line */
  function drawKeys() {
    keyHint.hidden = state.page?.kind !== 'note'; // nothing here to export, by any way
    if (!state.shortcut) return;
    const onButton = key.textContent && !stage.hidden && !save.hidden && !second.contains(save);
    // next to what the extension has there itself, only the short form fits on the line
    keyHint.replaceChildren(onButton ? t('menu') : `${site.foot ? t('saveShort') : `${t('menu')} ·`} `, ...(onButton ? [] : [h('kbd', { text: state.shortcut })]));
  }

  function drawStage() {
    const { outcome: done, problem: bad, target, step } = state;
    const running = state.running?.plain && step ? { ...state.running, ...step } : state.running;
    const busy = Boolean(running) || state.copy === 'busy';
    const isNote = state.page?.kind === 'note';
    const other = bad?.replace;
    const only = other && !other.beside; // the usual actions cannot work here
    options.hidden = !isNote || only;
    setText(imagesFor, s({ '': 'imagesOnExport', obsidian: 'imagesOnDownload' }[target.kind] || 'imagesOnSave'));
    askBox.root.hidden = !isNote || only;
    if (isNote) askBox.setKind(site.askKind(state.page));
    askBox.setBusy(busy && state.asking);
    if (busy && state.asking) askBox.step(step?.short || '');
    askBox.root.inert = busy && !state.asking;
    note.classList.toggle('is-brief', Boolean(only && bad.ways)); // room for the ways out
    if (busy && noticeBox.contains(document.activeElement)) save.focus(); // inert would drop the focus
    noticeBox.inert = busy;
    if (!isNote) return;

    // the action itself: ready, working, or giving way to its result
    const hadFocus = stage.contains(document.activeElement) && document.activeElement !== copy;
    // the question has been asked: what came of it is first, and the export steps back into the line of small buttons
    const aside = Boolean(bad?.asked && !other && !running);
    if (second.contains(save) !== aside) move(save, () => (aside ? second : stage).prepend(save));
    second.classList.toggle('is-aside', aside);
    const mine = aside && bad.several; // the answer was about several tabs, these are about this one
    const text = aside ? t(mine ? 'saveMine' : 'saveShort') : running ? running.label : other ? other.label : bad && bad.retry !== false && !bad.copying ? bad.retryLabel || t('retry') : target.kind ? saveButtonText(lang, target).label : t('exportMd');
    setText(label, text);
    setText(about, !running && other?.desc || '');
    about.hidden = !about.textContent;
    save.title = aside ? (target.kind ? saveButtonText(lang, target).label : t('exportMd')) : running || bad ? '' : saveButtonText(lang, target).title;
    save.hidden = Boolean(done);
    setState(save, 'aria-busy', running);
    if (busy) save.setAttribute('aria-disabled', 'true'); else save.removeAttribute('aria-disabled');
    spin.hidden = !running;
    const known = running && running.value != null;
    fill.hidden = !running;
    fill.classList.toggle('is-open', Boolean(running) && !known);
    fill.style.scale = known ? `${running.value} 1` : '';
    setText(key, !running && !bad && state.shortcut || '');
    // pictures come after the text, and nobody knows yet how many
    const picturesNext = Boolean(running) && !running.pictures && wantsImages(state.images, target) && state.page.images !== false;
    const share = running ? running.value : state.copy === 'busy' ? state.many ?? step?.value : null;
    clock.see(share, { rest: picturesNext || Boolean((running || step)?.rest) });
    for (const [node, on] of [[copy, state.copy === 'busy' && !state.asking], [askBox.root, state.copy === 'busy' && state.asking]]) {
      if (on && share != null) node.style.setProperty('--done', String(share)); else node.style.removeProperty('--done');
      node.classList.toggle('is-counted', on && share != null);
    }
    setText(spoken, running ? running.say || running.label : state.copy === 'busy' && !state.asking ? step?.say || t('copying') : '');

    outcome.hidden = !done;
    if (done && outcome.shown !== done) {
      const saveMore = () => h('button', { id: 'again', class: 'link', text: t(done.lost ? 'fetchAgain' : 'again'), onclick: () => (done.again || saveNote)() });
      const canShow = done.downloadId != null && chrome.downloads?.show;
      fillOutcome(outcome, done.tone || 'good', done.title || t(done.tone === 'warn' ? 'savedPart' : 'saved'), [done.filename, secondCopy(done.filename), ...(done.notes || [])], [
        (done.actions || []).map((x) => action(x, 'link')),
        done.lost && saveMore(),
        canShow && h('button', { id: 'open', class: 'link', text: t('show'), onclick: () => chrome.downloads.show(done.downloadId) }),
        !done.lost && saveMore(),
      ]);
    }
    outcome.shown = done;

    problem.hidden = !bad;
    if (bad && problem.shown !== bad) {
      const tone = bad.tone || 'bad';
      problem.setAttribute('role', tone === 'bad' ? 'alert' : 'status');
      fillOutcome(problem, tone, bad.title, [bad.hint, ...(bad.notes || [])], [
        (bad.actions || []).map((x) => action(x, x.main ? 'btn btn-small' : 'link')),
        bad.refresh && h('button', { id: 'refresh', class: 'link', text: t('refresh'), onclick: refresh }),
        bad.code === 'folder_locked' && h('button', { id: 'save-settings', class: 'link', text: s('openSettings'), onclick: () => openSettings() }),
        (tone === 'bad' || bad.diagnose) && diagnostics(),
      ], bad.steps);
    }
    if (bad !== problem.shown) {
      ways.replaceChildren(...(bad?.ways || []).map((x) => h('li', {},
        action(x, 'way', h('span', {}, h('b', { text: x.label }), x.desc && h('small', { text: x.desc })), icon(x.href ? 'external' : 'chevron', 15)),
        x.more && action(x.more, 'link'))));
    }
    ways.hidden = !bad?.ways?.length;
    problem.shown = bad;

    // where it goes, or what can be done meanwhile
    where.hidden = Boolean(done || bad);
    where.inert = state.copy === 'busy' && state.asking; // it is about the export, which waits
    const kind = { folder: 'toFolder', mcp: 'toMcp', obsidian: 'toObsidian' }[target.kind];
    const copying = state.copy === 'busy' && !state.asking;
    preview.hidden = copying;
    stopCopy.hidden = !copying;
    const holding = state.copy === 'busy'; // closing the popup now loses it: what leads elsewhere waits
    for (const x of [top, recent, toRecent, last]) x.inert = holding;
    const stop = running?.stop;
    const line = `${copying} ${holding} ${Boolean(stop) && !canceling} ${target.kind} ${target.name} ${running ? (running.actions || []).map((x) => x.label + x.busy) : 'ready'} ${running?.stays} ${running?.aim}`;
    if (where.shown !== line) {
      where.shown = line;
      where.replaceChildren(h('span', {}, left, running?.aim || t(running?.stays ? 'mayClose' : running || copying ? 'willStop' : kind || 'toDownloads')), ...(copying ? [] : running
        ? [...(running?.actions || []), stop && { id: 'cancel', label: t(canceling ? 'canceling' : 'cancel'), busy: canceling, run: stop }].filter(Boolean).map((x) => action(x, 'btn btn-small'))
        : holding ? [] : [h('button', { id: 'change', class: 'link', text: t(target.kind ? 'change' : 'choose'), onclick: () => openSettings() })]));
    }

    options.inert = busy;
    if (controls) controls.inert = busy;
    second.hidden = Boolean(only);
    for (const button of [copy, preview]) if (busy) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
    const copied = Boolean(state.copy) && state.copy !== 'busy';
    const copyWords = copied ? state.copy : state.copy && !state.asking ? step?.copying || step?.short || t('copying') : t(canCopyAgain(bad) ? 'copyRetry' : mine ? 'copyMine' : aside ? 'copyShort' : 'copy');
    copy.title = aside ? t('copy') : '';
    setText(preview, previewText(lang, site.askKind(state.page))(state.page.plain ? 'openPlain' : mine ? 'openMine' : aside ? 'openShort' : 'open'));
    if (copy.textContent !== copyWords) copy.replaceChildren(...(copied ? [icon('check', 15)] : state.copy && !state.asking ? [h('span', { class: 'spinner' })] : []), copyWords);
    copy.classList.toggle('good', copied);
    if (state.copy === 'busy' && !state.asking) copy.setAttribute('aria-busy', 'true'); else copy.removeAttribute('aria-busy');

    const small = [
      target.kind && { id: 'download', label: t('download'), title: t('downloadTitle'), run: () => saveNote({ to: 'download' }) },
      ...(site.quiet?.(app) || []),
    ].filter((x) => x && x.on !== false && (!only || (x.always && !bad.ways)));
    names = small.filter((x) => x.id !== 'download').map((x) => x.brief || x.label);
    const drawn = small.map((x) => [x.id, x.label, x.when]).join();
    if (quiet.shown !== drawn) {
      quiet.shown = drawn;
      quiet.replaceChildren(...small.map((x) => h('span', {},
        h('button', { id: x.id, class: 'link', title: x.title, text: x.label, onclick: (e) => { if (!isBusy() || x.always) x.run(e.currentTarget); } }),
        x.when && h('small', { text: x.when }))));
    }
    small.forEach((x, i) => { const { firstChild: button } = quiet.children[i]; if (busy && !x.always) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled'); });
    quiet.hidden = !small.length;

    imagesBox.checked = wantsImages(state.images, target);
    if (hadFocus && !stage.contains(document.activeElement)) (done ? outcome.querySelector('button') : save).focus();
  }

  // ---------- doing ----------
  const canCopyAgain = (bad) => Boolean(bad?.copying && bad.retry);
  const isBusy = () => Boolean(state.running) || state.copy === 'busy';

  function begin(running) {
    startedAt = Date.now();
    clearTimeout(copyTimer);
    stopper = new AbortController();
    canceling = false;
    app.asking = null;
    show({ running, outcome: null, problem: null, copy: '', asking: false, many: null, ...(state.step?.idle ? {} : { step: null }) }); // a count from last time says nothing about this one
  }

  /** What runs says when it has stopped: at once, or when the page has got the message */
  function stopReading() {
    stopper.abort(canceledError());
    if (!state.running) return;
    canceling = true;
    show();
  }
  /** The background answers through the export itself, which then ends as canceled */
  function cancelSave() {
    canceling = true;
    show();
    Promise.resolve(site.cancel ? site.cancel(app) : chrome.runtime.sendMessage({ type: CANCEL_EXPORT, action: CANCEL_EXPORT, url: app.tab.url })).catch(() => {});
  }

  /** @param {Failed} result @param {Function} again what the main action does next */
  function fail(result, again, route = '', ms = Date.now() - startedAt) {
    failure = { code: result.code || 'failed', route, ms };
    const words = saveErrorText(lang, result.code, result.folder);
    const problem = {
      ...(needsSettings(result.code) ? { replace: { label: s('openSettings'), run: () => openSettings(), beside: true } } : {}),
      ...result,
      title: result.title || words?.[0] || t('failed'),
      hint: result.hint ?? words?.[1] ?? t('failedHint'),
      tone: result.tone || (isSavePending(result.code) ? 'warn' : isCanceled(result) ? 'info' : 'bad'),
      retry: result.retry === false || isCanceled(result) || !canRetry(result.code) ? false : typeof result.retry === 'function' ? result.retry : again,
    };
    show({ running: null, outcome: null, problem });
  }

  /** Runs something that ends in a file; the main action shows how far it is
   * @param {{ counted?: boolean, stop?: true|Function|null, aim?: string }} [how] counted: site.steps() tells how far it is; stop: true aborts app.signal */
  async function run(work, { label: text = t('working'), route = '', again, stays = false, stop = null, counted = false, aim = '' } = {}) {
    if (isBusy()) return;
    begin({ label: text, plain: counted || text === t('working'), stays, aim, stop: stop === true ? stopReading : stop });
    own = true;
    let result;
    try { result = await work(); } catch (error) { result = { ok: false, code: error?.code || 'failed' }; }
    own = false;
    if (result?.quiet) show({ running: null });
    else if (result?.ok) show({ running: null, outcome: { ...result, again } });
    else fail(result || { code: 'interrupted' }, again, route);
  }

  /** @param {object} [once] options for this time only: a retry or "save again" leaves them out */
  async function saveNote({ to = state.target.kind || 'download', ...options } = {}, once = {}) {
    if (isBusy()) return;
    const again = (more) => saveNote({ to, ...options, ...more });
    if (to === 'obsidian') { sendToObsidian(options); return; }
    // Asking for the folder again has to happen inside this click
    if (to === 'folder' && state.target.locked && !(await unlockFolder().catch(() => false))) {
      fail({ code: 'folder_locked', folder: state.target.name }, (more) => saveNote({ to, ...options, ...more }, once), to);
      return;
    }
    if (to === 'folder') state.target.locked = false;
    await run(() => site.save(to, { ...options, ...once }, app, again), { route: to, again, stays: true, stop: cancelSave });
  }

  function main() {
    if (isBusy()) return;
    const { problem: bad } = state;
    if (bad?.replace?.href) { chrome.tabs.create({ url: bad.replace.href }); window.close(); }
    else if (bad?.replace) bad.replace.run();
    else if (bad && bad.retry && !bad.copying) bad.retry();
    else saveNote();
  }

  /** The clipboard is claimed inside the click, the text follows: a long page would use up the permission */
  async function toClipboard(options, again, { ready = null, shape = (markdown) => markdown, read = () => site.read(app, options, again) } = {}) {
    let got = ready;
    try {
      await copyTextLater(async () => {
        if (!got) {
          got = await orStopped(read(), stopper.signal);
          if (got?.ok) got = { ...got, markdown: await shape(got.markdown) };
        }
        if (!got?.ok) throw new Error('unread');
        return got.markdown;
      });
      return got;
    } catch (error) {
      if (isCanceled(error)) return { ok: false, code: 'canceled', title: s('canceledCopy') };
      return got?.ok ? { ok: false, code: 'clipboard', title: t('copyFailed'), hint: t('copyHint'), text: got } : got || { ok: false };
    }
  }

  async function copyNote({ ready = null, ...options } = {}) {
    if (isBusy()) return;
    const retry = (more) => copyNote({ ...options, ...more });
    begin(null);
    show({ copy: 'busy' });
    const got = await toClipboard(options, retry, { ready });
    if (!got.ok) {
      state.copy = '';
      // the text is already here: copying again only has to reach the clipboard
      fail({ ...got, title: got.title || t('copyFailed'), copying: true }, () => retry({ ready: got.text || null }), 'copy');
      return;
    }
    const size = lengthText(site.words(got.markdown), lang);
    const help = got.tone === 'info' ? { actions: [] } : remedies(got.fix, { lang, text: got.markdown, again: () => retry(), open: (files) => openAiSite(null, app.tab, files) });
    show({ copy: `${t('copied')} · ${size}`, problem: got.notes?.length ? { tone: got.tone === 'info' || got.fix?.enough ? 'good' : got.tone || 'warn', title: got.fix?.title || t('copied'), hint: got.notes[0], notes: got.notes.slice(1), steps: help.steps, actions: [...help.actions, ...(got.actions || [])], retry: false } : null });
    setText(spoken, `${t('copied')} · ${size}`);
    copyTimer = setTimeout(() => show({ copy: '' }), 6000);
  }

  let self = null; // the current note among the open ones
  const ids = () => [...new Set([self?.key, ...(state.page?.ids || []), pageKey(app.tab.url)].filter(Boolean))];

  /** The current note and the ones that come along, as one text. One that cannot be read is left out and named */
  async function readTogether(question, { others, ...by }, options, again) {
    const { signal } = stopper;
    const rests = new AbortController();
    const stopRest = () => rests.abort(signal.reason);
    signal.addEventListener('abort', stopRest, { once: true });
    const slow = new Map(); // the others that take long say how far they are; the first of them is shown
    let count = [0, others.length + 1];
    const draw = () => { if (!rests.signal.aborted) { askBox.reading(...count, [...slow.values()][0]); show({ many: count[0] / count[1] }); } };
    const { self: mine, others: rest } = await readMany(others, {
      signal: rests.signal,
      readSelf: () => site.read(app, options, again),
      readOther: (tab, { title }) => site.read({ other: true, tab, page: { title }, signal: rests.signal, tell(step) { if (step) slow.set(tab.id, step.short); else slow.delete(tab.id); draw(); } }, { allowAbstract: true }, () => {}),
      onRead: (...now) => { count = now; draw(); },
      onSelfLost: stopRest,
    });
    signal.removeEventListener('abort', stopRest);
    if (!mine.ok) return mine;
    const read = rest.filter(({ got }) => got.ok && got.markdown);
    const lost = rest.filter((x) => !read.includes(x)).map(({ note: { title }, got }) => a('without', { title: brief(title), why: { closed: a('closed'), slow: a('slow') }[got.code] || got.title || a('unread') }));
    if (!read.length) return { ok: false, code: 'others_unread', title: a(others.length > 1 ? 'alone' : 'aloneOne'), hint: lost[0], notes: lost.slice(1) };
    const elsewhere = (text, here) => (here ? text : text.replaceAll('本页', '那一页').replace(/\b([Tt])his page\b/g, '$1hat page')); // “this page” is the one the popup is on
    const flaws = [{ note: state.page, got: mine }, ...read].filter(({ got }) => got.notes?.length && got.tone !== 'info').map(({ note: { title }, got }) => a('about', { title: brief(title), why: elsewhere(got.notes.join(lang === 'zh' ? '' : ' '), got === mine) }));
    const notes = [...lost, ...flaws];
    const lacking = lost.length + [mine, ...read.map(({ got }) => got)].filter((got) => got.notes?.length && got.tone !== 'info' && !got.fix?.enough).length;
    const fix = joinFixes([{ note: state.page, got: mine }, ...read].filter(({ got }) => got.tone !== 'info' && got.fix).map(({ note: { title }, got }) => ({ ...got.fix, of: brief(title, NAME_SAID) })));
    const whole = !lost.length && [mine, ...read.map(({ got }) => got)].every((got) => got.tone === 'info' || !got.notes?.length || got.fix?.enough);
    if (fix.enough && whole) fix.title = a('ready', { n: read.length + 1 }); // nothing is missing, some of it only comes from a PDF
    const attached = options.files?.length > 0;
    const texts = [{ markdown: mine.markdown, title: state.page.title, by: self?.by }, ...read.map(({ note, got }) => ({ markdown: got.markdown, title: note.title, by: note.by }))];
    return { ok: true, markdown: askManyText(texts, by, { question, lang, isEntry: site.isEntry, attached }), filename: mine.filename, partly: a('partlyMany', { n: others.length + 1, k: lacking, are: lacking > 1 ? 'are' : 'is' }), notes, tone: notes.length ? 'warn' : 'info', actions: mine.actions, fix };
  }

  /**
   * The question and the parts it needs go to the clipboard, then the AI site opens for pasting.
   * options.files: the reader chose these to go along instead of what the text lacks, or chose to do without ([]): nothing more to say then.
   */
  async function askNote(question, by, { ready = null, ...options } = {}) {
    if (isBusy()) return;
    const again = (more) => askNote(question, by, { ...options, ...more });
    begin(null);
    app.asking = { question: PRESETS[by.preset]?.[lang === 'zh' ? 'zh' : 'en'] || question, site: askBox.site().url ? askBox.site().name : '' };
    show({ copy: 'busy', asking: true });
    const keep = (why = '') => keepQuestion(ids(), { question, preset: by.preset, others: by.others.map((x) => x.key), why }); // until it is asked, whatever happens to this popup
    keep();
    let { back = null, given = null, repeats = false } = ready || {}; // back: the chat it goes on in, repeats: which has all of it already
    const got = await toClipboard(options, again, by.others.length ? { ready, read: () => readTogether(question, by, options, again) } : {
      ready,
      async shape(markdown) {
        const parsed = splitNote(markdown, { isEntry: site.isEntry });
        const { kept } = partsFor(parsed, by);
        back = options.files?.length ? null : await askBox.follow();
        given = { ids: ids(), ...givenOf(parsed.parts, kept) };
        const had = back && hadBefore(parsed.parts, back);
        repeats = Boolean(had) && [...kept].every((id) => had.has(id));
        return askText({ parts: parsed.parts, kept, body: joinNote(parsed, kept), question, lang, attached: options.files?.length > 0, given: had, title: state.page.title });
      },
    });
    Object.assign(state, { copy: '', asking: false });
    if (isCanceled(got)) {
      dropQuestion(ids());
      show();
      askBox.say(got.title, { calm: true });
      return;
    }
    if (!got.ok) {
      if (got.code !== 'clipboard') keep('unread');
      fail({ ...got, title: got.title || t('copyFailed'), copying: true }, () => again({ ready: got.text ? { ...got.text, back, given, repeats } : null }), 'ask');
      return;
    }
    await markAsked('note');
    const to = askBox.site();
    const open = async (files = []) => { await dropQuestion(ids()); await openAiSite(to, app.tab, files, { given, back: back?.tab }); window.close(); };
    const lacking = !options.files && !repeats && got.notes?.length && got.tone !== 'info' && !lacksNothing(got.fix, got.markdown);
    if (lacking) { // opening the site would close this popup before anyone read what is missing
      keep('partly');
      const help = remedies(got.fix, { lang, text: got.markdown, site: to.url && to.name, again: () => again(), open });
      show({ problem: { tone: got.fix?.enough && got.fix.title ? 'good' : 'warn', title: got.fix?.title || got.partly || a('partly'), hint: got.notes[0], notes: got.notes.slice(1), steps: help.steps, actions: [...help.actions, ...(got.actions || [])], retry: false, asked: true, several: by.others.length > 0 } });
    } else if (to.url || options.files?.length) {
      show();
      await open(options.files);
    } else {
      dropQuestion(ids());
      show();
      askBox.say([a('copied', { size: lengthText(site.words(got.markdown), lang) }), ...(got.notes || [])].join(lang === 'zh' ? '。' : '. '));
    }
  }

  /** What is selected on the page, if anything. A page too busy to answer is not waited for */
  const selectedThere = () => Promise.race([
    chrome.tabs.sendMessage(app.tab.id, { type: SELECTED, action: SELECTED, lang }).then((found) => found || { none: true }, () => null),
    new Promise((resolve) => { setTimeout(resolve, SELECTED_MS, null); }),
  ]);

  /** Only about what is selected on the page, which knows what stands around it. When it says nothing, the passage goes alone */
  async function askPassage(question, passage, ready = null) {
    if (isBusy()) return;
    begin(null);
    show({ copy: 'busy', asking: true });
    let { back = null, given = null } = ready || {};
    const got = await toClipboard({}, null, { ready, async read() {
      back = await askBox.follow();
      const answer = await askToRead((message) => chrome.tabs.sendMessage(app.tab.id, message), { type: SELECTED, action: SELECTED, question, lang, ...(back ? { before: { parts: back.parts, all: back.all } } : {}) }, stopper.signal).catch((error) => { if (isCanceled(error)) throw error; return null; });
      if (answer?.given) given = { ids: ids(), ...answer.given };
      return { ok: true, ...(answer?.text ? { markdown: answer.text, more: answer.more } : { markdown: passageText({ question, passage, title: state.page.title, url: app.tab.url.replace(/#.*$/, ''), lang }), more: passageDone(null, lang).more }) };
    } });
    Object.assign(state, { copy: '', asking: false });
    if (isCanceled(got)) { show(); askBox.say(got.title, { calm: true }); return; }
    if (!got.ok) { fail({ ...got, copying: true }, () => askPassage(question, passage, got.text ? { ...got.text, back, given } : null), 'ask'); return; }
    await markAsked('passage');
    show();
    const to = askBox.site();
    if (to.url) { await openAiSite(to, app.tab, [], { given, back: back?.tab }); window.close(); } else askBox.say(`${passageDone(null, lang).title}${lang === 'zh' ? '。' : '. '}${got.more}`);
  }

  /** No local service needed: text to the clipboard, then Obsidian makes the note from it */
  async function sendToObsidian(options) {
    const again = (more) => sendToObsidian({ ...options, ...more });
    await run(async () => {
      const got = await toClipboard(options, again);
      if (isCanceled(got)) return { ok: false, code: got.code };
      if (!got.ok) return got.code === 'clipboard' ? { ok: false, code: 'obsidian' } : got;
      const { vault, folder } = await site.obsidian();
      const uri = buildObsidianNewUri({ vault, folder, filename: got.filename });
      if (!uri) return { ok: false, code: 'obsidian' };
      try { await openObsidian(app.tab.id, uri.uri); } catch { return { ok: false, code: 'obsidian' }; }
      // Browsers don't say whether Obsidian took it, so the way out is always there
      return { ok: true, actions: got.actions, title: s('obsidianSent'), filename: `${vault}/${uri.path}.md`, notes: [...(got.notes || []), s('obsidianSentHint')] };
    }, { route: 'obsidian', again, stop: true });
  }

  /** An export started earlier, by a shortcut, or by this popup before it was closed */
  function onJob(job) {
    const { progress = {} } = job;
    if (job.state === 'running') {
      const counted = progress.stage === 'images' && progress.total > 0;
      const extra = site.progress?.(progress, app);
      state.outcome = null;
      if (!own) state.problem = null;
      show({
        running: {
          stays: true,
          stop: job.final || extra?.actions?.length ? null : cancelSave, // what can be paused is not thrown away
          ...(extra || {
            label: counted || progress.stage === 'saving' ? s(`${progress.stage}_progress`, progress) : t('working'),
            plain: !counted && progress.stage !== 'saving' && job.action !== 'pdf',
            value: counted ? progress.done / progress.total : null,
            pictures: counted,
            say: counted ? s('images_progress', { done: '', total: progress.total }) : '',
          }),
        },
      });
      return;
    }
    canceling = false;
    if (own) return;
    const finishedAt = job.finishedAt ?? job.updatedAt ?? 0;
    if (isCanceled(job.error) && !state.running) return; // said where it was cancelled
    if (job.state !== 'paused' && Date.now() - finishedAt > JOB_SHOWN_MS) { show({ running: null }); return; }
    const again = (more) => saveNote(more);
    const result = site.fromJob(job, app, again);
    if (result.ok) show({ running: null, problem: null, outcome: result });
    else fail(result, again, job.target || job.action || '', finishedAt - job.startedAt);
  }

  // ---------- finding out ----------
  async function loadTarget() {
    const status = (await chrome.runtime.sendMessage(site.mcpMessage).catch(() => null))?.status || null;
    const { vault } = await site.obsidian();
    const target = await saveTarget({ mcpStatus: status, obsidianVault: vault });
    mcp.hidden = !status || status.state === 'disabled'; // only for those who turned it on
    const words = `MCP · ${mcpStatusText(status, lang).title}`;
    mcp.title = words;
    mcp.setAttribute('aria-label', words);
    mcp.classList.toggle('bad', status?.state === 'error');
    mcp.classList.toggle('is-on', status?.state === 'connected');
    const moved = state.target.kind && state.target.kind !== target.kind;
    show({ target, ...(moved && !isBusy() ? { problem: null } : {}) });
  }

  async function loadShortcut() {
    const all = await chrome.commands.getAll();
    state.shortcut = all.find((x) => x.name === site.command)?.shortcut || '';
    if (state.shortcut) {
      save.setAttribute('aria-keyshortcuts', state.shortcut);
    } else {
      const url = shortcutsPage();
      keyHint.replaceChildren(url ? h('button', { id: 'set-shortcut', class: 'link', text: t('setShortcut'), title: t('noShortcut'), onclick: () => { chrome.tabs.create({ url }); } }) : t('addons'));
    }
    show();
  }

  async function loadToggles() {
    state.images = await site.images.get();
    if ((await chrome.storage.local.get({ popupMore: false })).popupMore) kept = true;
    for (const { box, get, changed } of toggles) { box.checked = await get(); changed?.(box.checked); }
    show();
  }

  async function detect() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
    app.tab = tab;
    const from = Date.now();
    const page = await site.detect(tab, app);
    show({ page: { ms: Date.now() - from, ...page } });
    return page;
  }

  /** The page is loading: look again by itself when it is done */
  let waitingFor = null;
  chrome.tabs.onUpdated?.addListener((id, info) => {
    if (id !== waitingFor || info.status !== 'complete') return;
    waitingFor = null;
    open().catch(() => {});
  });
  async function refresh() {
    waitingFor = app.tab?.id ?? null;
    if (waitingFor == null) return;
    app.asking = null;
    show({ running: null, problem: null, outcome: null, page: { kind: 'none', title: t('reading') } });
    await chrome.tabs.reload(waitingFor);
  }

  /** A question this popup was closed on, or that another page about the same note could not answer */
  async function goOn() {
    const left = await keptQuestion(ids());
    if (!left || askBox.passage() || app.asking || isBusy() || askBox.own.value) return;
    askBox.resume(left, { focus: true });
    fit();
  }

  let stopWatching = () => {};
  let stopSteps = () => {};
  const targetKnown = loadTarget().catch(() => {});
  async function open() {
    let page = await detect();
    if (page.wait) {
      waitingFor = app.tab?.id ?? null;
      // it may have finished while we were looking
      const now = app.tab?.status !== 'complete' && await chrome.tabs.get(waitingFor).catch(() => null);
      if (now?.status === 'complete' && waitingFor != null) { waitingFor = null; page = await detect(); }
    }
    if (page.kind !== 'note') return;
    askBox.look();
    stopSteps();
    state.step = null;
    stopSteps = site.steps?.(app, (step) => show({ step })) || (() => {});
    const others = openNotes(app.tab, site.sibling, page.ids).then((found) => { self = found.self; askBox.setOthers(found.others); fit(); askBox.look(); }).catch(() => {});
    const passage = selectedThere().then((found) => { if (isBusy()) return; askBox.setPassage(found?.text ? found : null); fit(); return found; });
    passage.then((found) => found?.none && offerPassageTip(() => { askBox.setTip(); fit(); return !askBox.root.matches('.is-tight, .is-tipless'); })); // a page that cannot say what is selected has no passages to offer
    Promise.all([others, passage]).then(goOn);
    await targetKnown; // so a running export is drawn over the right words
    stopWatching();
    stopWatching = watchJob(app.tab.url, onJob);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.mcpEnabled || changes.mcpPort || changes.mcpToken)) loadTarget().catch(() => {});
    if (area === 'sync') { loadToggles().catch(() => {}); loadTarget().catch(() => {}); }
  });
  list.render().catch(() => {});
  loadShortcut().catch(() => {});
  await Promise.all([loadToggles().catch(() => {}), open()]);
  return app;
}
