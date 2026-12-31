/**
 * "Look before you save": the whole note on one page, with an outline to pick what is copied or saved.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { writeClipboard } from './clipboard.js';
import { unlockFolder } from './folder-store.js';
import { ASKS, PRESETS, askText, partsFor } from './note-ask.js';
import { backMatter, childrenOf, joinNote, splitNote } from './note-parts.js';
import { buildObsidianNewUri } from './obsidian-uri.js';
import { canRetry, isSavePending, saveButtonText, saveErrorText, saveText } from './save-panel.js';
import { h, icon, setState, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    open: '先看内容，挑章节',
    openPlain: '先看内容',
    openTitle: '在新标签页里看完整内容，勾选要复制或保存的部分',
    page: '预览',
    loading: '正在读取页面内容…',
    failed: '没能读到内容',
    gone: '原来的页面已经关闭或换了内容。请重新打开那篇文章，再从弹窗进来。',
    again: '重试',
    back: '回到原页面',
    ask: '想问 AI 什么',
    askHint: '选一个或自己写，复制后粘贴到 AI 聊天里。只带需要的部分，省略了什么会写明。',
    askOwn: '自己写问题',
    askPick: '挑出相关部分',
    askUnsure: '没认出该挑哪些部分，先带上全部正文。可以自己去掉几个。',
    askCopy: '复制去问 AI',
    askCopied: '已复制，去 AI 里粘贴',
    outline: '要带上的部分',
    all: '全选',
    none: '全不选',
    main: '只留正文',
    mainTitle: '去掉参考文献、致谢和附录',
    intro: '开头',
    picked: '已选 {n}/{total} 部分',
    whole: '没有小标题，只能整篇复制或保存',
    partial: '只读到 {n}/{total} 条，其余没能加载。刷新本页可以重新读取。',
    scope: '前 {n} 条，共 {total} 条',
    reading: '已读到 {done}/{total} 条',
    readingOpen: '已读到 {done} 条',
    copy: '复制',
    copied: '已复制',
    copyFailed: '没能写入剪贴板，请再点一次「复制」。',
    download: '导出 Markdown',
    saving: '正在保存…',
    saved: '已保存：{path}',
    empty: '先勾选至少一个部分',
    dropped: '不保存',
    keep: '加回来',
    loadingHint: '不用等这一页，随时可以在弹窗里直接保存。',
  },
  en: {
    open: 'Preview & pick',
    openPlain: 'Preview',
    openTitle: 'Read the whole note in a new tab and choose which parts to copy or save',
    page: 'Preview',
    loading: 'Reading the page…',
    failed: 'Couldn’t read the content',
    gone: 'The original page was closed or shows something else now. Open the article again and come back from the popup.',
    again: 'Retry',
    back: 'Back to the page',
    ask: 'What do you want to ask an AI?',
    askHint: 'Choose or write a question, copy, and paste it into your AI chat. Only the parts it needs go along, with a note of what was left out.',
    askOwn: 'Your own question',
    askPick: 'Pick the parts',
    askUnsure: 'Couldn’t tell which parts matter, so the whole main text is included. Untick what you don’t need.',
    askCopy: 'Copy for AI',
    askCopied: 'Copied. Paste it into your AI chat',
    outline: 'Parts to include',
    all: 'All',
    none: 'None',
    main: 'Main text only',
    mainTitle: 'Leaves out references, acknowledgements and appendices',
    intro: 'Opening',
    picked: '{n} of {total} parts',
    whole: 'No headings, so it can only be copied or saved as a whole',
    partial: 'Only {n} of {total} could be read. Reload this page to try again.',
    scope: 'First {n} of {total}',
    reading: '{done} of {total} read',
    readingOpen: '{done} read',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Couldn’t write to the clipboard. Select Copy again.',
    download: 'Export Markdown',
    saving: 'Saving…',
    saved: 'Saved: {path}',
    empty: 'Pick at least one part first',
    dropped: 'Left out',
    keep: 'Keep it',
    loadingHint: 'No need to wait here. You can save from the popup at any time.',
  },
};

export function previewText(lang) {
  const table = String(lang || '').toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en;
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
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
 * @param {(progress: (state: { done: number, total?: number }) => void) => Promise<{ markdown: string, filename: string, title?: string, kind?: string, scope?: string, warning?: string }>} deps.load
 *   rejects with { code: 'gone' } or a message to show. scope: how much of the source this is; warning: what is missing
 * @param {(pick: (markdown: string) => string, kind: 'folder'|'mcp'|'download', markdown: string, entries: boolean[]) => Promise<{ path: string, note?: string }>} deps.save
 *   entries: for each entry in the note, whether it is kept
 *   pick() applies the selection to this note, or to the same note with local image paths
 * @param {() => Promise<object>} deps.target saveTarget() plus { vault, folder } for Obsidian
 * @param {(markdown: string) => Node} deps.render
 * @param {(markdown: string) => number} deps.countTokens
 * @param {(count: number) => string} deps.formatTokens
 * @param {keyof typeof ASKS} [deps.kind] which ready-made questions fit these pages; load() can name another for one page
 * @param {(body: string) => boolean} [deps.isEntry] see splitNote()
 * @param {(markdown: string, entries: number) => string} [deps.recount] corrects counts written in the note when entries were left out
 */
export async function renderPreview({ root, lang, icon: logo, load, save, target: findTarget, render, countTokens, formatTokens, kind = 'paper', isEntry, recount = (text) => text }) {
  const t = previewText(lang);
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

  function show({ markdown, filename, kind: ownKind = kind, title: ownTitle = '', scope = '', warning = '' }) {
    const split = (text) => splitNote(text, { isEntry });
    const note = split(markdown);
    const title = /^# (.+)$/m.exec(note.head)?.[1] || ownTitle || filename.replace(/\.md$/i, '');
    const { parts } = note;
    const kept = new Set(parts.map((part) => part.id));
    const matter = backMatter(parts);
    const rows = new Map();
    const entries = parts.filter((part) => part.entry);
    const pick = (text) => {
      const joined = joinNote(split(text), kept);
      const left = entries.filter((part) => kept.has(part.id)).length;
      return left === entries.length ? joined : recount(joined, left);
    };
    const total = formatTokens(countTokens(markdown));
    document.title = `${title} · ${t('page')}`;

    // ---------- the bar: what will be saved, and the buttons that do it ----------
    const summary = h('p', { id: 'summary', role: 'status' });
    const status = h('div', { id: 'status', role: 'status' });
    let hiding;
    function say(tone, first, ...rest) {
      clearTimeout(hiding);
      status.className = `is-${tone}`;
      status.replaceChildren(icon(tone === 'good' ? 'check' : 'alert', 18), h('div', {}, h('b', { text: first }), rest.filter(Boolean).map((text) => h('span', { text }))));
      if (tone === 'good') hiding = setTimeout(() => status.replaceChildren(), 8000);
    }

    const copy = h('button', {
      id: 'copy', class: 'btn', text: t('copy'),
      async onclick() {
        if (own.value.trim() && own.value.trim() !== asked) ask(own.value.trim(), { question: own.value }); // written, but not sent off yet
        const text = asked ? askText({ parts, kept, body: pick(markdown), question: asked, lang }) : pick(markdown);
        if (await writeClipboard(text, document)) say('good', `${t(asked ? 'askCopied' : 'copied')} · ${formatTokens(countTokens(text))}`, warning); else say('bad', t('copyFailed'));
      },
    });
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
      saveTo.classList.toggle('btn-main', !asked); // one main action: with a question it is copying
      download.classList.toggle('btn-main', !target.kind && !asked);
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
          say('good', t('saved', { path }), extra, warning);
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
    const unsure = h('p', { class: 'unsure', role: 'status', hidden: true, text: t('askUnsure') });
    const own = h('input', { type: 'text', id: 'question', class: 'field', placeholder: t('askOwn'), 'aria-label': t('askOwn'), autocomplete: 'off', oninput: () => { go.hidden = !own.value.trim(); } });
    const go = h('button', { class: 'btn', hidden: true, text: t('askPick') });
    const presets = ASKS[ownKind].map((preset) => {
      const question = PRESETS[preset][/^zh/i.test(lang) ? 'zh' : 'en'];
      return h('button', { type: 'button', 'aria-pressed': 'false', text: question, onclick: (event) => { const on = event.currentTarget.getAttribute('aria-pressed') !== 'true'; own.value = ''; go.hidden = true; ask(on ? question : '', { preset }); } });
    });
    const askBox = h('form', { class: 'ask', onsubmit: (event) => { event.preventDefault(); ask(own.value.trim(), { question: own.value }); } },
      h('h2', { text: t('ask') }), h('p', { text: t('askHint') }), h('div', { class: 'asks' }, presets), h('div', { class: 'own' }, own, go), unsure);

    /** An empty question takes the choice back: everything is ticked again */
    function ask(question, by) {
      asked = question;
      if (status.classList.contains('is-good')) status.replaceChildren(); // "Copied" was about the last question
      presets.forEach((button) => button.setAttribute('aria-pressed', String(Boolean(question) && button.textContent === question && Boolean(by.preset))));
      const { kept: ids, sure } = question ? partsFor(note, by) : { kept: parts.map((part) => part.id), sure: true };
      unsure.hidden = sure;
      setText(copy, t(question ? 'askCopy' : 'copy'));
      copy.classList.toggle('btn-main', Boolean(question));
      setKept([...ids]);
      loadTarget().then(update);
    }

    // ---------- the outline: what to keep ----------
    const everything = h('button', { class: 'link', onclick: () => setKept(kept.size === parts.length ? [] : parts.map((part) => part.id)) });
    const mainOnly = h('button', { class: 'link', text: t('main'), title: t('mainTitle'), onclick: () => setKept(parts.map((part) => part.id).filter((id) => !matter.has(id))) });
    const list = h('ul');
    const box = h('details', { open: wide.matches }, h('summary', {}, t('outline'), icon('chevron', 16)), h('div', { class: 'tools' }, matter.size > 0 && matter.size < parts.length && mainOnly, everything), list);
    wide.addEventListener('change', () => { box.open = wide.matches; });

    function setKept(ids) {
      kept.clear();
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
    const ownText = (part) => part.text.slice(part.text.indexOf('\n') + 1).trim();

    const plain = (part) => {
      if (!part.title) return t('intro');
      const holder = h('span');
      holder.append(render(`# ${part.title}`)); // as a heading: "1. Data" on its own would become a list
      holder.querySelectorAll('annotation, sup').forEach((extra) => extra.remove());
      return holder.textContent.trim() || part.title;
    };
    const tokensBelow = (part) => [part.id, ...childrenOf(parts, part.id)].reduce((sum, id) => sum + countTokens(parts.find((p) => p.id === id).text), 0);

    const article = h('article', { lang: /[\u4e00-\u9fff]/.test(markdown.slice(0, 2000)) ? 'zh-CN' : 'en' });
    for (const part of parts) {
      const name = plain(part);
      const check = h('input', { type: 'checkbox', 'aria-label': name, onchange: () => toggle(part.id, check.checked) });
      const go = h('button', {
        class: 'go', text: name, title: name,
        onclick() {
          if (!wide.matches) box.open = false;
          section.scrollIntoView({ block: 'start' });
        },
      });
      const section = h('section', {}, h('p', { class: 'dropped', hidden: true }, t('dropped'), h('button', { class: 'link', text: t('keep'), 'aria-label': `${t('keep')}: ${name}`, onclick: () => { toggle(part.id, true); check.focus({ preventScroll: true }); } })));
      const row = h('li', { style: `--depth: ${Math.min(part.depth, 4)}` }, check, go, h('small', { text: formatTokens(tokensBelow(part)).replace(/\s*tokens?$/i, '') }));
      list.append(row);
      rows.set(part.id, { row, check, section, go });
      article.append(section);
    }

    function update() {
      for (const part of parts) {
        const { row, check, section } = rows.get(part.id);
        const on = kept.has(part.id);
        check.checked = on;
        check.indeterminate = on && childrenOf(parts, part.id).some((id) => !kept.has(id));
        row.classList.toggle('is-off', !on);
        section.classList.toggle('is-off', !on);
        section.querySelector('.dropped').hidden = on;
      }
      const all = kept.size === parts.length;
      const size = all ? total : kept.size && `${formatTokens(countTokens(pick(markdown)))} / ${total}`;
      setText(summary, [scope, !all && t('picked', { n: kept.size, total: parts.length }), size, parts.length < 2 && t('whole')].filter(Boolean).join(' · '));
      setText(everything, t(all ? 'none' : 'all'));
      mainOnly.hidden = ![...matter].some((id) => kept.has(id));
      const empty = parts.length > 0 && !kept.size;
      buttons.forEach((b) => { b.disabled = busy || empty; b.title = empty ? t('empty') : b === saveTo ? saveButtonText(lang, target).title : ''; });
    }

    // ---------- the page ----------
    const head = h('section');
    head.append(render(note.head.replace(/^---\r?\n[\s\S]*?\n---\s*\n/, '')));
    article.prepend(head);
    const pickable = parts.length > 1; // nothing to pick from without headings
    root.replaceChildren(
      h('header', {}, h('img', { src: logo, alt: '', width: 28, height: 28 }), h('div', { class: 'what' }, h('h1', { text: title, title }), summary), h('div', { class: 'acts' }, buttons), status),
      h('div', { class: 'columns' }, h('div', { class: 'aside' }, askBox, pickable && h('nav', { 'aria-label': t('outline') }, box)), article));
    document.addEventListener('keydown', (event) => {
      if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      (saveTo.hidden ? download : saveTo).click();
    });
    update();
    loadTarget().then(update);
    if (warning) say('warn', warning);
    fill();

    async function fill() {
      const seen = new IntersectionObserver((found) => {
        for (const { target: section, isIntersecting } of found) section.toggleAttribute('data-seen', isIntersecting);
        const now = parts.find((part) => rows.get(part.id).section.hasAttribute('data-seen'));
        for (const part of parts) setState(rows.get(part.id).go, 'aria-current', part === now);
      }, { rootMargin: '-90px 0px -60% 0px' });
      for (const part of parts) {
        const { section } = rows.get(part.id);
        try { section.append(render(part.text)); } catch { section.append(h('pre', { text: part.text })); }
        seen.observe(section);
        await new Promise((resolve) => { setTimeout(resolve); }); // long papers: stay responsive between sections
      }
    }
  }

  await start();
}
