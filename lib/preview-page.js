/**
 * "Look before you save": the whole note on one page, with an outline to pick what is copied or saved.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { openAiSite } from './ai-sites.js';
import { askWords, createAskBox } from './ask-box.js';
import { citeCard, entriesIn, markCites } from './cites.js';
import { pageKey } from './export-jobs.js';
import { addFinders } from './find-ref.js';
import { writeClipboard } from './clipboard.js';
import { unlockFolder } from './folder-store.js';
import { askText, partsFor } from './note-ask.js';
import { givenOf, hadBefore } from './follow.js';
import { aroundPassage, passageDone, passageText, sectionFor } from './passage.js';
import { markAsked, offerPassageTip } from './first-asks.js';
import { watchPassages } from './passage-button.js';
import { backMatter, childrenOf, foldedAtFirst, joinNote, splitNote, statementRuns } from './note-parts.js';
import { buildObsidianNewUri } from './obsidian-uri.js';
import { linkPages, pdfOf } from './pdf-pages.js';
import { authorsOf, frontOfPost, setEntryLines, setFrontLines } from './front-lines.js';
import { textWithMath } from './math-words.js';
import { filesFor, remedies } from './remedy.js';
import { canRetry, isSavePending, saveButtonText, saveErrorText, saveText } from './save-panel.js';
import { h, icon, setState, setText, stepList } from './ui-dom.js';
import { watchFormulas, watchTables } from './wide-tables.js';

const TEXT = {
  zh: {
    open: '先看内容，挑章节',
    openPlain: '先看内容',
    openShort: '挑章节',
    openMine: '挑本页章节',
    openTitle: '在新标签页里看完整内容，勾选要复制或保存的部分',
    page: '预览',
    loading: '正在读取页面内容…',
    failed: '没能读到内容',
    gone: '原来的页面已经关闭或换了内容。请重新打开那篇文章，再点扩展图标进来。',
    again: '重试',
    back: '回到原页面',
    askHint: '会勾好需要的部分，省略了什么也会写明。',
    askWhole: '这篇没有分小节，会带上全文。',
    askPick: '挑出相关部分',
    about: '只问这段',
    along: '只发这段和它所在的「{name}」一节，不发全文。',
    alongBoth: '只发这段、它所在的「{name}」一节和摘要，不发全文。',
    alongNone: '只发这段，不发全文。',
    askUnsure: '没认出该挑哪些部分，先带上全部正文。可以自己去掉几个。',
    outline: '要带上的部分',
    all: '全选',
    none: '全不选',
    main: '只留正文',
    mainTitle: '去掉参考文献、致谢和附录',
    statements: '致谢和声明（{n}）',
    statementsFrom: '{first} 等 {n} 项',
    written: '创建于',
    edited: '编辑于',
    original: '查看原文',
    inside: '{n} 个小节',
    only: '只要',
    onlyTitle: '只带上这一节，其余都去掉',
    allBack: '全部勾回来',
    intro: '开头',
    picked: '已选 {n}/{total} 部分',
    every: '全部 {total} 部分',
    size: '{size}（全部 {total}）',
    whole: '没有小标题，只能整篇复制或保存',
    partial: '只读到 {n}/{total} 条，其余没能加载。刷新本页可以重新读取。',
    scope: '前 {n} 条，共 {total} 条',
    reading: '已读到 {done}/{total} 条',
    readingOpen: '已读到 {done} 条',
    copy: '复制',
    copied: '已复制', copyAgain: '再复制一次',
    copyFailed: '没能写入剪贴板，请再点一次「复制」。',
    askCopyFailed: '没能写入剪贴板，请再点一次那个问题。',
    download: '导出 Markdown',
    saving: '正在保存…',
    saved: '已保存：{path}',
    empty: '先勾选至少一个部分',
    table: '表格，可以左右滑动',
    slide: '共 {n} 列，左右滑动看全部',
    close: '关闭',
    formula: '公式，可以左右滑动',
    cited: '引用的文献',
    more: '显示全部',
    moreOf: '显示全部 {n} 条',
    less: '收起',
    find: '在 Google 学术搜索',
    findTitle: '这条文献没有链接，到 Google 学术里找它',
    look: '看内容',
    fold: '收起',
    keep: '带上',
    loadingHint: '不用等这一页，点扩展图标随时可以直接保存。',
  },
  en: {
    open: 'View & pick parts',
    openPlain: 'Preview',
    openShort: 'Pick sections',
    openMine: 'Preview page',
    openTitle: 'Read the whole note in a new tab and choose which sections to copy or save',
    page: 'Preview',
    loading: 'Reading the page…',
    failed: 'Couldn’t read the content',
    gone: 'The original page was closed or shows something else now. Open the article again and come back from the popup.',
    again: 'Retry',
    back: 'Back to the page',
    askHint: 'The sections it needs get ticked, and what is left out is named.',
    askWhole: 'This one has no sections, so the whole text goes along.',
    askPick: 'Pick the sections',
    about: 'Ask about this',
    along: 'Sends this and its section, “{name}”, not the whole text.',
    alongBoth: 'Sends this, its section “{name}” and the abstract, not the whole text.',
    alongNone: 'Sends this alone, not the whole text.',
    askUnsure: 'Couldn’t tell which sections matter, so the whole main text is included. Untick what you don’t need.',
    outline: 'Sections to include',
    all: 'All',
    none: 'None',
    main: 'Main text only',
    mainTitle: 'Leaves out references, acknowledgements and appendices',
    statements: 'Statements ({n})',
    statementsFrom: '{first} + {n} more',
    written: 'Written',
    edited: 'Edited',
    original: 'Open the original',
    inside: 'Subsections: {n}',
    only: 'Only',
    onlyTitle: 'Include only this section, leave out the rest',
    allBack: 'Include everything again',
    intro: 'Opening',
    picked: '{n} of {total} sections',
    every: 'All {total} sections',
    size: 'about {size} of {total}',
    whole: 'No headings, so it can only be copied or saved as a whole',
    partial: 'Only {n} of {total} could be read. Reload this page to try again.',
    scope: 'First {n} of {total}',
    reading: '{done} of {total} read',
    readingOpen: '{done} read',
    copy: 'Copy',
    copied: 'Copied', copyAgain: 'Copy again',
    copyFailed: 'Couldn’t write to the clipboard. Select Copy again.',
    askCopyFailed: 'Couldn’t write to the clipboard. Select the question again.',
    download: 'Export Markdown',
    saving: 'Saving…',
    saved: 'Saved: {path}',
    empty: 'Pick at least one section first',
    table: 'Table, scrolls sideways',
    slide: '{n} columns, scroll sideways to see them all',
    close: 'Close',
    formula: 'Formula, scrolls sideways',
    cited: 'Cited reference',
    more: 'Show all',
    moreOf: 'Show all {n}',
    less: 'Show less',
    find: 'Search Google Scholar',
    findTitle: 'This reference has no link: look it up on Google Scholar',
    look: 'Read',
    fold: 'Fold',
    keep: 'Include',
    loadingHint: 'No need to wait here. You can save from the popup at any time.',
  },
};

/** What there is to pick from differs: chapters of an article, answers to a question, items of a list */
const OF_KIND = {
  zh: {
    answers: { open: '先看内容，挑回答', openShort: '挑回答', openMine: '挑本页回答', openTitle: '在新标签页里看完整内容，勾选要复制或保存的回答', askHint: '带上勾选的回答，默认是全部。', outline: '要带上的回答', picked: '已选 {n}/{total} 个回答', every: '全部 {total} 个回答', empty: '先勾选至少一个回答', onlyTitle: '只带上这个回答，其余都去掉' },
    list: { open: '先看内容，挑条目', openShort: '挑条目', openMine: '挑本页条目', openTitle: '在新标签页里看完整内容，勾选要复制或保存的条目', askHint: '带上勾选的条目，默认是全部。', outline: '要带上的条目', picked: '已选 {n}/{total} 条', every: '全部 {total} 条', empty: '先勾选至少一条', onlyTitle: '只带上这一条，其余都去掉' },
  },
  en: {
    answers: { open: 'Preview & pick answers', openShort: 'Pick answers', openMine: 'Preview page', openTitle: 'Read everything in a new tab and choose which answers to copy or save', askHint: 'Brings the answers you ticked. That is all of them at first.', outline: 'Answers to include', picked: '{n} of {total} answers', every: 'All {total} answers', empty: 'Pick at least one answer first', onlyTitle: 'Include only this answer, leave out the rest' },
    list: { open: 'Preview & pick items', openShort: 'Pick items', openMine: 'Preview page', openTitle: 'Read everything in a new tab and choose which items to copy or save', askHint: 'Brings the items you ticked. That is all of them at first.', outline: 'Items to include', picked: '{n} of {total} items', every: 'All {total} items', empty: 'Pick at least one item first', onlyTitle: 'Include only this item, leave out the rest' },
  },
};

/** @param {string} [kind] what the page is, see ASKS in note-ask.js */
export function previewText(lang, kind = '') {
  const own = String(lang || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  const table = { ...TEXT[own], ...OF_KIND[own][kind] };
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/**
 * How long a text is, for people: characters in Chinese, words otherwise. Rounded, because Markdown marks are counted in.
 * @param {number} words
 * @param {string} lang
 * @param {''|'unit'|'bare'} [as] without “about”, or the number alone
 */
export function lengthText(words, lang, as = '') {
  const step = 10 ** Math.max(0, String(Math.round(words)).length - 2);
  const n = Math.round(words / step) * step;
  if (/^zh/i.test(lang)) {
    const number = n >= 10000 ? `${n / 10000} 万` : String(n);
    return as === 'bare' ? number : `${as ? '' : '约 '}${number}${n >= 10000 ? '' : ' '}字`;
  }
  const number = n.toLocaleString('en');
  return as === 'bare' ? number : `${as ? '' : 'about '}${number} ${n === 1 ? 'word' : 'words'}`;
}

/** Popup side: open the preview of a tab next to it */
export function openPreview(page, tab, params = {}) {
  const query = new URLSearchParams({ tab: String(tab.id), url: tab.url, ...params });
  const url = `${chrome.runtime.getURL(page)}?${query}`;
  // A private window cannot hold extension pages: open it wherever the browser allows
  return chrome.tabs.create({ url, index: tab.index + 1, openerTabId: tab.id }).catch(() => chrome.tabs.create({ url }));
}

const samePage = (a, b) => String(a || '').split('#')[0] === String(b || '').split('#')[0];

/** Preview side: the tab the popup came from, or an error when it is gone or shows another page */
export async function previewSource(search = globalThis.location.search) {
  const query = new URLSearchParams(search);
  const tab = await chrome.tabs.get(Number(query.get('tab'))).catch(() => null);
  if (!tab || !samePage(tab.url, query.get('url'))) throw Object.assign(new Error('gone'), { code: 'gone' });
  return { id: tab.id, url: tab.url, windowId: tab.windowId, query };
}

/**
 * @param {object} deps
 * @param {Element} deps.root
 * @param {string} deps.lang
 * @param {string} deps.icon
 * @param {(progress: (state: { done: number, total?: number }) => void) => Promise<{ markdown: string, filename: string, title?: string, kind?: string, scope?: string, warning?: string, note?: string, fix?: import('./remedy.js').Fix }>} deps.load
 *   rejects with { code: 'gone' } or a message to show. scope: how much of the source this is; warning: what is missing; note: worth knowing, nothing is missing
 * @param {(pick: (markdown: string) => string, kind: 'folder'|'mcp'|'download', markdown: string, entries: boolean[]) => Promise<{ path: string, note?: string }>} deps.save
 *   entries: for each entry in the note, whether it is kept
 *   pick() applies the selection to this note, or to the same note with local image paths
 * @param {() => Promise<object>} deps.target saveTarget() plus { vault, folder } for Obsidian
 * @param {(markdown: string) => Node} deps.render
 * @param {(markdown: string) => number} deps.countWords
 * @param {keyof typeof ASKS} [deps.kind] which ready-made questions fit these pages; load() can name another for one page
 * @param {(body: string) => boolean} [deps.isEntry] see splitNote()
 * @param {(markdown: string, entries: number) => string} [deps.recount] corrects counts written in the note when entries were left out
 */
export async function renderPreview({ root, lang, icon: logo, load, save, target: findTarget, render, countWords, kind = 'paper', isEntry, recount = (text) => text }) {
  const t = previewText(lang);
  const askSay = askWords(lang);
  const zh = /^zh/i.test(lang);
  const wide = globalThis.matchMedia('(min-width: 900px)');
  const source = new URLSearchParams(globalThis.location.search);
  document.title = t('page');

  function showMessage(title, text, actions) {
    root.replaceChildren(h('div', { class: 'message', role: 'status' }, !actions && h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      h('h1', { text: title }), h('p', { text }), actions && h('div', { class: 'acts' }, actions)));
  }

  async function back() {
    const tab = await chrome.tabs.update(Number(source.get('tab')), { active: true }).catch(() => null);
    if (!tab) await chrome.tabs.create({ url: source.get('url') });
  }

  async function start() {
    showMessage(t('loading'), t('loadingHint'));
    const line = root.querySelector('p');
    try {
      show(await load(({ done, total }) => { if (done) setText(line, t(total ? 'reading' : 'readingOpen', { done, total })); }));
    } catch (error) {
      showMessage(t('failed'), error?.code === 'gone' ? t('gone') : error?.message || '', [
        h('button', { class: 'btn btn-main', text: t('again'), onclick: start }), h('button', { class: 'btn', text: t('back'), onclick: back })]);
    }
  }

  function show({ markdown, filename, kind: ownKind = kind, title: ownTitle = '', scope = '', warning = '', note: aside = '', fix = null }) {
    const split = (text) => splitNote(text, { isEntry });
    const note = split(markdown);
    const title = /^# (.+)$/m.exec(note.head)?.[1] || '';
    const { parts } = note;
    const kept = new Set(parts.map((part) => part.id));
    const matter = backMatter(parts);
    const rows = new Map();
    const looking = new Set(); // left out, but opened to be read
    const entries = parts.filter((part) => part.entry);
    const named = previewText(lang, entries.length ? ownKind : ''); // nothing to pick by answer: speak of parts
    const pick = (text) => {
      const joined = joinNote(split(text), kept);
      const left = entries.filter((part) => kept.has(part.id)).length;
      return left === entries.length ? joined : recount(joined, left);
    };
    const all = countWords(markdown);
    const total = lengthText(all, lang);
    const heading = h('h1', {});
    const drawn = title ? render(`# ${title}`).querySelector('h1') : null; // formulas look as they do in the note
    drawn?.querySelectorAll('.cite, img').forEach((extra) => extra.remove());
    drawn?.querySelectorAll('a').forEach((link) => link.replaceWith(...link.childNodes));
    if (drawn?.textContent.trim()) heading.append(...drawn.childNodes);
    else heading.textContent = title || ownTitle || filename.replace(/\.md$/i, '');
    heading.title = textWithMath(heading);
    document.title = `${heading.title} · ${t('page')}`;

    // ---------- the bar: what will be saved, and the buttons that do it ----------
    const summary = h('p', { id: 'summary', role: 'status' });
    const status = h('div', { id: 'status', role: 'status' });
    let hiding;
    let lacking = false; // the line says what is missing
    function say(tone, first, ...rest) {
      clearTimeout(hiding);
      status.className = `is-${tone}`;
      status.replaceChildren(icon(tone === 'good' ? 'check' : 'alert', 18), h('div', {}, h('b', { text: first }), rest.filter(Boolean).map((text) => h('span', { text }))));
      offered = '';
      lacking = Boolean(warning) && [first, ...rest].includes(warning);
      if (lacking && fix) { offer(); return; } // what helps stays as long as it is said what is missing
      if (tone === 'good') hiding = setTimeout(() => status.replaceChildren(), 8000);
    }

    const sayLacking = () => say(fix?.enough ? 'info' : 'warn', warning);
    const help = (more) => remedies(fix, { lang, text: pick(markdown), site: askBox.site().name, again: start, reading: true, open: () => {}, ...more });
    /** What the text lacks goes along with a question by itself: the big button must not be the one that leaves it out */
    const bring = () => (question() && askBox.site().url && fix && !fix.enough ? filesFor(fix, pick(markdown)) : []);
    /** What helps with the missing part, next to where it is said */
    let offered = '';
    function offer() {
      const said = status.querySelector('div');
      if (!fix || !lacking || !said) return;
      const to = question() ? askBox.site() : {};
      const tab = () => chrome.tabs.getCurrent().catch(() => null);
      const done = status.classList.contains('is-good');
      const { steps, actions, plain } = help({ site: to.url && to.name, uncopied: !done, open: async (files) => (to.url ? copyOut(files) : openAiSite(null, await tab(), files)) });
      const along = bring().length > 0;
      // the copy button opens the site, and brings the files when they are needed
      const shown = actions.filter(({ id }) => id !== 'open-ai' && !(along && id === 'open-files'));
      const without = along && !done && { id: 'text-only', label: plain, run: () => copyOut([]) }; // last: it is not what we advise
      // copied: the files can still be opened by themselves, without the AI site once more
      if (along && done) shown.push(help({ site: '', open: async (files) => openAiSite(null, await tab(), files) }).actions.find(({ id }) => id === 'open-files'));
      const now = JSON.stringify([steps, [...shown, without].map((each) => each && each.label)]);
      if (now === offered) return;
      offered = now;
      said.querySelector('.help')?.remove();
      const links = (list) => list.length > 0 && h('div', { class: 'fixes' }, list.map(({ id, label, href, run: go }) => (href ? h('a', { id, class: 'link', href, target: '_blank', rel: 'noopener noreferrer', text: label }) : h('button', { id, class: 'link', type: 'button', text: label, onclick: go }))));
      if (shown.length || without) said.append(h('div', { class: 'help' }, links(shown), steps && stepList(steps), without && links([without])));
    }

    const copy = h('button', { id: 'copy', class: 'btn', text: t('copy'), onclick: () => copyOut() });
    /** @param {string[]} [only] opened along with the AI site, to be dragged in there; what the text lacks, unless told otherwise */
    async function copyOut(only) {
      if (!askBox.passage() && own.value.trim() && own.value.trim() !== asked) ask(own.value.trim(), { question: own.value }); // written, but not sent off yet
      const files = only || bring();
      const open = Boolean(only) || sent !== choice();
      const again = sent === choice();
      const back = !question() || files.length ? null : again ? sentBack : await askBox.follow();
      const had = back && (again ? hadThen : hadBefore(parts, back));
      const text = question() ? askText({ parts, kept, body: pick(markdown), question: asked, lang, attached: files.length > 0, given: had, title: heading.title }) : pick(markdown);
      if (!await writeClipboard(text, document)) { say('bad', t('copyFailed')); return; }
      if (question()) markAsked('note');
      const size = lengthText(countWords(text), lang);
      say('good', question() ? askSay(!had ? 'copied' : [...kept].every((id) => had.has(id)) ? 'copiedOn' : 'copiedMore', { size }) : `${t('copied')} · ${size}`, warning || aside);
      const to = askBox.site();
      if (!question() || !to.url || !open) return;
      sentBack = back;
      hadThen = had;
      await openAiSite(to, await chrome.tabs.getCurrent().catch(() => null), files, { given: { ids: [pageKey(source.get('url'))].filter(Boolean), ...givenOf(parts, kept) }, back: back?.tab });
      if (bring().every((url) => files.includes(url))) sent = choice(); // left the PDF out this time: the button still brings it
      drawCopy();
    }
    const download = h('button', { id: 'download', class: 'btn', text: t('download'), onclick: () => run(download, 'download') });
    const saveTo = h('button', { id: 'save', class: 'btn btn-main', hidden: true, onclick: () => run(saveTo, target.kind) });
    const buttons = [copy, download, saveTo];

    /** Failure hints speak of "Retry", so that is what the button says until the next attempt */
    let failed = null;
    let busy = false;
    let target = { kind: '', name: '' };
    async function loadTarget() {
      target = await findTarget().catch(() => ({ kind: '', name: '' }));
      setText(saveTo, failed === saveTo ? saveText(lang)('retry') : saveButtonText(lang, target).label);
      setText(download, failed === download ? saveText(lang)('retry') : t('download'));
      saveTo.hidden = !target.kind;
      saveTo.classList.toggle('btn-main', !question()); // one main action: with a question it is copying
      download.classList.toggle('btn-main', !target.kind && !question());
    }

    async function run(clicked, kind) {
      const setBusy = (on) => {
        busy = on;
        buttons.forEach((b) => { b.disabled = on; });
        if (on) clicked.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), t('saving'));
        setState(clicked, 'aria-busy', on);
      };
      failed = null;
      setBusy(true);
      try {
        if (kind === 'obsidian') {
          const built = buildObsidianNewUri({ vault: target.vault, folder: target.folder, filename });
          if (!built || !(await writeClipboard(pick(markdown), document))) throw Object.assign(new Error(), { code: 'obsidian' });
          h('a', { href: built.uri }).click();
          say('good', saveText(lang)('obsidianSent'), saveText(lang)('obsidianSentHint'));
        } else {
          // Asking for folder access has to happen inside this click
          if (kind === 'folder' && target.locked && !(await unlockFolder().catch(() => false))) throw Object.assign(new Error(), { code: 'folder_locked', folder: target.name });
          const { path, note: extra } = await save(pick, kind, markdown, entries.map((part) => kept.has(part.id)));
          say('good', t('saved', { path }), extra, warning || aside);
        }
      } catch (error) {
        failed = canRetry(error?.code) ? clicked : null;
        if (error?.code === 'gone') say('bad', t('gone'));
        else say(isSavePending(error?.code) ? 'warn' : 'bad', ...(saveErrorText(lang, error?.code || 'save_failed', error?.folder ?? target.name) || saveErrorText(lang, 'save_failed')));
      }
      setBusy(false);
      clicked.replaceChildren();
      await loadTarget();
      update();
    }

    // ---------- a question picks the parts it needs ----------
    let asked = '';
    let askedBy = ''; // the ready-made one
    /** What the big button is about. Asking about a passage is done in the box itself, and the buttons are about the note */
    const question = () => (askBox.passage() ? '' : asked);
    const pickable = parts.length > 1; // nothing to pick from without headings
    const unsure = h('p', { class: 'unsure', role: 'status', hidden: true, text: t('askUnsure') });
    const askBox = createAskBox({ lang, keeps: true, hint: pickable ? named('askHint') : t('askWhole'), go: t('askPick'), onWhole: () => about(null), onClose: leave, onAsk: (text, by) => { if (askBox.passage()) askPassage(text); else ask(text, by); }, onSite: () => { drawCopy(); offer(); }, noteIds: () => [pageKey(source.get('url'))].filter(Boolean), onFollow: (chosen) => { if (chosen) sent = ''; drawCopy(); } });
    askBox.setKind(ownKind);
    askBox.root.append(unsure);
    offerPassageTip(() => askBox.setTip({ here: true }));
    const { own } = askBox;
    /** What was last copied and taken to an AI site: that is open by now, so the button only copies again */
    let sent = '';
    let sentBack = null; // the chat it went on in then: copying again gives the same text
    let hadThen = null;
    const choice = () => JSON.stringify([question(), askBox.site().url, [...kept]]);
    function drawCopy() {
      const { url, name } = askBox.site();
      const both = bring().length > 0 && help({ uncopied: true }).actions.find(({ id }) => id === 'open-files').label;
      setText(copy, sent === choice() ? t('copyAgain') : both || (question() ? askSay(!url ? 'copyFor' : askBox.following() ? 'copyBack' : 'copyOpen', { site: name }) : t('copy')));
      copy.classList.toggle('btn-main', Boolean(question()));
    }

    /** In a narrow window the box lies over the text while it is about a passage */
    const narrow = globalThis.matchMedia?.('(max-width: 899px)');
    const sheetRoom = () => { const box = askBox.root.parentElement; if (box && narrow?.matches) box.style.minHeight = `${box.offsetHeight}px`; }; // what follows stays where it is
    let askedRange = null;
    /** The reader goes on where the passage ends, also with the keyboard */
    function leave() {
      const range = askedRange;
      about(null);
      const end = range?.endContainer;
      const place = end?.nodeType === 3 ? end.parentElement : end;
      if (!place?.isConnected) { document.activeElement?.blur(); return; }
      if (!place.hasAttribute('tabindex')) { place.tabIndex = -1; place.addEventListener('blur', () => place.removeAttribute('tabindex'), { once: true }); }
      place.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing && askBox.passage() && askBox.root.contains(document.activeElement)) leave();
    });
    function clearOfSheet() {
      const over = askedRange.getBoundingClientRect();
      const bar = root.querySelector('header').getBoundingClientRect().bottom;
      const hidden = over.bottom + 20 - askBox.root.getBoundingClientRect().top;
      if (hidden > 0) window.scrollBy({ top: Math.min(hidden, over.top - bar - 20) });
    }

    /** Only what is selected in the text, or null: the note again, with the question and the ticks it had */
    function about(passage) {
      const part = passage && parts.find(({ id }) => rows.get(id).section.contains(passage.node));
      const section = part ? aroundPassage(parts, passage, part) : null;
      if (passage) { if (!askBox.passage()) sheetRoom(); }
      askBox.setPassage(passage && { ...passage, section, along: t(!section ? 'alongNone' : section.abstract ? 'alongBoth' : 'along', { name: part && plain(part) }) });
      root.classList.toggle('is-about', Boolean(passage)); // the ticks are about the note
      if (!passage) { askBox.root.parentElement?.style.removeProperty('min-height'); askedRange = null; } // only now: the box is back in its place
      own.value = '';
      own.dispatchEvent(new Event('input'));
      unsure.hidden = true;
      if (!passage) { askBox.mark(askedBy); passages.forget(); }
      update();
      loadTarget().then(update);
    }
    async function askPassage(text) {
      const passage = askBox.passage();
      if (!text) return;
      const back = await askBox.follow();
      const { section, given } = sectionFor(passage.section, back);
      const { title: done, more } = passageDone(section, lang);
      if (!await writeClipboard(passageText({ question: text, passage, title: heading.title, url: source.get('url') || '', section, lang }), document)) { say('bad', t('askCopyFailed')); return; }
      markAsked('passage');
      const to = askBox.site();
      say('good', done, askSay(to.url ? 'paste' : 'pasteAny', { site: to.name }), more);
      if (to.url) await openAiSite(to, await chrome.tabs.getCurrent().catch(() => null), [], { given: { ids: [pageKey(source.get('url'))].filter(Boolean), ...given }, back: back?.tab });
    }

    /** An empty question takes the choice back: everything is ticked again. Answers and items are the reader's own pick, so a question leaves them alone */
    function ask(question, by) {
      asked = question;
      askedBy = (question && by.preset) || '';
      if (status.classList.contains('is-good')) { if (warning) sayLacking(); else status.replaceChildren(); } // "Copied" was about the last question
      askBox.mark(askedBy);
      const { kept: ids, sure } = entries.length && kept.size ? { kept: [...kept], sure: true } : question ? partsFor(note, by) : { kept: parts.map((part) => part.id), sure: true };
      unsure.hidden = sure || !pickable;
      setKept([...ids]);
      showPicked();
      loadTarget().then(update);
    }

    // ---------- the outline: what to keep ----------
    const everything = h('button', { class: 'link', onclick: () => setKept(kept.size === parts.length ? [] : parts.map((part) => part.id)) });
    const mainOnly = h('button', { class: 'link', text: t('main'), title: t('mainTitle'), onclick: () => setKept(parts.map((part) => part.id).filter((id) => !matter.has(id))) });
    const list = h('ul');
    const box = h('details', { open: wide.matches }, h('summary', {}, named('outline'), icon('chevron', 16)), h('div', { class: 'tools' }, matter.size > 0 && matter.size < parts.length && mainOnly, everything, h('small', { text: zh ? '字数' : 'words', 'aria-hidden': 'true' })), list);
    wide.addEventListener('change', () => { box.open = wide.matches; });

    function setKept(ids) {
      kept.clear();
      looking.clear();
      ids.forEach((id) => kept.add(id));
      update();
    }

    /** A part comes with its ancestors' headings, so what is left still reads as an outline */
    function toggle(id, on) {
      for (const each of [id, ...childrenOf(parts, id)]) if (on) kept.add(each); else kept.delete(each);
      const at = parts.findIndex((part) => part.id === id);
      for (let i = at - 1, depth = parts[at].depth; i >= 0 && depth > 0; i -= 1) {
        if (parts[i].depth >= depth) continue;
        depth = parts[i].depth;
        if (on) kept.add(parts[i].id);
        else if (!childrenOf(parts, parts[i].id).some((child) => kept.has(child)) && !ownText(parts[i])) kept.delete(parts[i].id);
      }
      update();
    }
    /** One section is often all that is wanted: one click leaves only it, the next brings everything back */
    function only(part) {
      if (isOnly(part)) { setKept(parts.map(({ id }) => id)); return; }
      kept.clear();
      looking.clear();
      toggle(part.id, true);
      if (wide.matches) rows.get(part.id).section.scrollIntoView({ block: 'start' });
    }
    function isOnly(part) {
      const at = parts.indexOf(part);
      const end = at + childrenOf(parts, part.id).length;
      return kept.size < parts.length && parts.every(({ id, depth }, i) => kept.has(id) === ((i >= at && i <= end) || (i < at && depth < part.depth && !parts.slice(i + 1, at).some((later) => later.depth <= depth))));
    }
    /** Reading something first is how one decides on it: what is left out folds to its heading, and opens without being ticked */
    function look(id, on = !looking.has(id)) {
      for (const each of [id, ...childrenOf(parts, id)]) if (on) looking.add(each); else looking.delete(each);
      update();
    }
    const parentOf = (at) => parts.slice(0, at).findLast((part) => part.depth < parts[at].depth);
    const ownText = (part) => part.text.slice(part.text.indexOf('\n') + 1).trim();

    const plain = (part) => {
      if (!part.title) return t('intro');
      const holder = h('span');
      holder.append(render(`# ${part.title}`)); // as a heading: "1. Data" on its own would become a list
      holder.querySelectorAll('sup').forEach((extra) => extra.remove());
      return textWithMath(holder) || part.title;
    };
    const wordsBelow = (part) => [part.id, ...childrenOf(parts, part.id)].reduce((sum, id) => sum + countWords(parts.find((p) => p.id === id).text), 0);

    const article = h('article', { lang: /[\u4e00-\u9fff]/.test(markdown.slice(0, 2000)) ? 'zh-CN' : 'en' });
    /** Rows of short statements stand behind one: ticked together, or opened to pick from */
    const groups = statementRuns(parts).map((ids, _, runs) => {
      // Two rows of the same name do not say which is which: then each begins with what comes first in it
      const name = runs.length > 1 ? t('statementsFrom', { first: plain(parts.find((part) => part.id === ids[0])), n: zh ? ids.length : ids.length - 1 }) : t('statements', { n: ids.length });
      const check = h('input', { type: 'checkbox', 'aria-label': name, onchange: () => { ids.forEach((id) => { if (check.checked) kept.add(id); else { kept.delete(id); looking.delete(id); } }); toggle(ids[0], check.checked); } });
      const go = h('button', { class: 'go', title: ids.map((id) => plain(parts.find((part) => part.id === id))).join(zh ? '、' : ', '), 'aria-expanded': 'false', onclick: () => { group.open = !group.open; drawFolds(); } }, h('span', { text: name }), icon('chevron', 14));
      const group = { ids, open: false, check, go, row: h('li', { class: 'group', style: `--depth: ${Math.min(parts.find((part) => part.id === ids[0]).depth, 4)}` }, check, go, h('small', { text: lengthText(ids.reduce((sum, id) => sum + countWords(parts.find((part) => part.id === id).text), 0), lang, 'bare') })) };
      return group;
    });
    /** Long outlines start with the chapters; what is in one stands behind its arrow */
    const groupOf = (id) => groups.find(({ ids }) => ids.includes(id));
    const folded = foldedAtFirst(parts, ({ id }) => !groupOf(id) || groupOf(id).ids[0] === id);
    let opened = []; // by a question, to show what it picked
    function showPicked() {
      opened.forEach((id) => folded.add(id));
      opened = parts.map(({ id }) => id).filter((id) => {
        const below = childrenOf(parts, id);
        return folded.has(id) && below.some((each) => kept.has(each)) && below.some((each) => !kept.has(each));
      });
      opened.forEach((id) => folded.delete(id));
      drawFolds();
    }
    const above = (id) => parts.slice(0, parts.findIndex((part) => part.id === id) + 1).reduceRight((line, part) => (line.length && part.depth >= line[0].depth ? line : [part, ...line]), []).slice(0, -1);
    const isFolded = (id) => above(id).some((part) => folded.has(part.id));
    function drawFolds() {
      for (const { id } of parts) {
        const { row, more } = rows.get(id);
        row.hidden = isFolded(id) || groupOf(id)?.open === false;
        if (more) more.setAttribute('aria-expanded', String(!folded.has(id)));
      }
      for (const group of groups) {
        group.row.hidden = isFolded(group.ids[0]);
        group.go.setAttribute('aria-expanded', String(group.open));
      }
      markNow();
    }
    /** The part being read, or the row it stands behind */
    let now = null;
    function markNow() {
      const line = now ? [now, ...above(now.id).reverse()] : [];
      const group = now && groupOf(now.id);
      const shown = group && !group.open && !group.row.hidden ? null : line.find((part) => !rows.get(part.id).row.hidden);
      for (const part of parts) setState(rows.get(part.id).go, 'aria-current', part === shown);
      for (const each of groups) setState(each.go, 'aria-current', each === group && !shown);
    }
    for (const part of parts) {
      const group = groups.find(({ ids }) => ids.includes(part.id));
      if (group?.ids[0] === part.id) list.append(group.row);
      const name = plain(part);
      const check = h('input', { type: 'checkbox', 'aria-label': name, onchange: () => toggle(part.id, check.checked) });
      const go = h('button', {
        class: 'go', text: name, title: name,
        onclick() {
          if (!wide.matches) box.open = false;
          if (!kept.has(part.id)) look(part.id, true);
          if (folded.delete(part.id)) drawFolds();
          section.scrollIntoView({ block: 'start' });
        },
      });
      const section = h('section', {}, h('p', { class: 'dropped', hidden: true },
        h('button', { class: 'link look', 'aria-label': `${t('look')}: ${name}`, 'aria-expanded': 'false', onclick() { look(part.id); if (section.getBoundingClientRect().top < 0) section.scrollIntoView({ block: 'start' }); } }),
        h('button', { class: 'link', text: t('keep'), 'aria-label': `${t('keep')}: ${name}`, onclick: () => { toggle(part.id, true); check.focus({ preventScroll: true }); } })));
      const just = h('button', { class: 'link only', onclick: () => only(part) });
      const inside = childrenOf(parts, part.id).length;
      const more = inside > 0 && h('button', {
        class: 'more', title: t('inside', { n: inside }), 'aria-label': `${name}: ${t('inside', { n: inside })}`,
        onclick() {
          opened = opened.filter((id) => id !== part.id); // theirs now
          if (!folded.delete(part.id)) folded.add(part.id);
          drawFolds();
        },
      }, icon('chevron', 14));
      const row = h('li', { style: `--depth: ${Math.min(part.depth + (group ? 1 : 0), 4)}` }, check, h('span', { class: 'name' }, go, more), h('small', { text: lengthText(wordsBelow(part), lang, 'bare') }), just);
      list.append(row);
      rows.set(part.id, { row, check, section, go, just, name, more });
      article.append(section);
    }

    function update() {
      for (const [at, part] of parts.entries()) {
        const { row, check, section, just, name } = rows.get(part.id);
        const on = kept.has(part.id);
        check.checked = on;
        check.indeterminate = on && childrenOf(parts, part.id).some((id) => !kept.has(id));
        row.classList.toggle('is-off', !on);
        const alone = on && isOnly(part);
        setText(just, t(alone ? 'all' : 'only'));
        just.title = alone ? t('allBack') : named('onlyTitle');
        just.setAttribute('aria-label', alone ? `${t('all')}: ${t('allBack')}` : `${t('only')}: ${name}`);
        section.classList.toggle('is-off', !on);
        const open = !on && looking.has(part.id);
        section.classList.toggle('is-open', open);
        section.hidden = !on && !open && parts[at].depth > 0 && Boolean(parentOf(at)) && !kept.has(parentOf(at).id); // the line of its chapter stands for it
        section.querySelector('.dropped').hidden = on;
        const button = section.querySelector('.look');
        setText(button, t(open ? 'fold' : 'look'));
        button.setAttribute('aria-expanded', String(open));
      }
      for (const { ids, check, row } of groups) {
        const some = ids.filter((id) => kept.has(id)).length;
        check.checked = some > 0;
        check.indeterminate = some > 0 && some < ids.length;
        row.classList.toggle('is-off', !some);
      }
      const whole = kept.size === parts.length;
      const size = whole ? total : kept.size > 0 && t('size', { size: lengthText(countWords(pick(markdown)), lang, zh ? '' : 'bare'), total: zh ? lengthText(all, lang, 'bare') : lengthText(all, lang, 'unit') });
      const [n, of] = entries.length ? [entries.filter((x) => kept.has(x.id)).length, entries.length] : [kept.size, parts.length];
      setText(summary, [scope, whole ? !scope && parts.length > 1 && named('every', { total: of }) : named('picked', { n, total: of }), size, parts.length < 2 && t('whole')].filter(Boolean).join(' · '));
      setText(everything, t(whole ? 'none' : 'all'));
      drawCopy(); // pictures go along only while their section does
      offer();
      mainOnly.hidden = ![...matter].some((id) => kept.has(id));
      const empty = parts.length > 0 && !kept.size;
      buttons.forEach((b) => { b.disabled = busy || empty; b.title = empty ? named('empty') : b === saveTo ? saveButtonText(lang, target).title : ''; });
    }

    // ---------- the page ----------
    const head = h('section');
    head.append(render(note.head.replace(/^---\r?\n[\s\S]*?\n---\s*\n/, '')));
    if (!title && kind === 'post') {
      const front = frontOfPost(markdown, parts.find((part) => part.title)?.title, t);
      if (front) head.append(front);
    }
    article.prepend(head);
    root.replaceChildren(
      h('header', {}, h('img', { src: logo, alt: '', width: 28, height: 28 }), h('div', { class: 'what' }, heading, summary), h('div', { class: 'acts' }, buttons), status),
      h('div', { class: 'columns' }, h('div', { class: 'aside' }, askBox.root, pickable && h('nav', { 'aria-label': named('outline') }, box)), article));
    const passages = watchPassages(article, { lang, text: t('about'), onTake(passage, range) {
      about(passage);
      askedRange = range;
      if (narrow?.matches) clearOfSheet(); else askBox.root.scrollIntoView({ block: 'nearest' });
      askBox.root.querySelector('.asks:not([hidden]) button')?.focus({ preventScroll: true, focusVisible: false });
    } });
    // What was copied, or is missing, is said in the bar: what stays below it has to make room
    if (globalThis.ResizeObserver) new ResizeObserver(([{ target: bar }]) => { document.documentElement.style.setProperty('--bar', `${bar.offsetHeight}px`); }).observe(root.querySelector('header'));
    document.addEventListener('keydown', (event) => {
      if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      (saveTo.hidden ? download : saveTo).click();
    });
    drawFolds();
    update();
    loadTarget().then(update);
    if (warning) sayLacking();
    else if (aside) say('info', aside);
    fill();

    async function fill() {
      const pdf = pdfOf(markdown);
      const watches = [watchTables(t('table'), (n) => t('slide', { n })), watchFormulas(t('formula'))];
      const fit = (root) => { for (const watch of watches) watch(root); };
      fit(head);
      const seen = new IntersectionObserver((found) => {
        for (const { target: section, isIntersecting } of found) section.toggleAttribute('data-seen', isIntersecting);
        now = parts.find((part) => rows.get(part.id).section.hasAttribute('data-seen'));
        markNow();
      }, { rootMargin: '-100px 0px -60% 0px' });
      for (const part of parts) {
        const { section } = rows.get(part.id);
        try { section.append(render(part.text)); } catch { section.append(h('pre', { text: part.text })); }
        linkPages(section, pdf);
        if (part.entry) setEntryLines(section, t('original'));
        else if (part === parts[0]) setFrontLines(section, authorsOf(markdown), t);
        fit(section);
        seen.observe(section);
        await new Promise((resolve) => { setTimeout(resolve); }); // long papers: stay responsive between sections
      }
      const entries = entriesIn(article);
      if (entries.size) markCites(parts.map((part) => rows.get(part.id).section), entries, citeCard(article, entries, t('cited'), t('close')));
      addFinders(entries.values(), { text: t('find'), title: t('findTitle') });
    }
  }

  await start();
}
