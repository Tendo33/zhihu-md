/**
 * "Look before you save": the whole note on one page, with an outline to pick what is copied or saved.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { writeClipboard } from './clipboard.js';
import { unlockFolder } from './folder-store.js';
import { backMatter, childrenOf, joinNote, splitNote } from './note-parts.js';
import { buildObsidianNewUri } from './obsidian-uri.js';
import { canRetry, isSavePending, saveButtonText, saveErrorText, saveText } from './save-panel.js';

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
    outline: '选择要保存的部分',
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
    toOutline: '目录',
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
    outline: 'Choose what to save',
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
    dropped: 'left out',
    toOutline: 'Outline',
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
 * @param {(progress: (state: { done: number, total?: number }) => void) => Promise<{ markdown: string, filename: string, title?: string, scope?: string, warning?: string }>} deps.load
 *   rejects with { code: 'gone' } or a message to show. scope: how much of the source this is; warning: what is missing
 * @param {(pick: (markdown: string) => string, kind: 'folder'|'mcp'|'download', markdown: string, entries: boolean[]) => Promise<{ path: string, note?: string }>} deps.save
 *   entries: for each entry in the note, whether it is kept
 *   pick() applies the selection to this note, or to the same note with local image paths
 * @param {() => Promise<object>} deps.target saveTarget() plus { vault, folder } for Obsidian
 * @param {(markdown: string) => Node} deps.render
 * @param {(markdown: string) => number} deps.countTokens
 * @param {(count: number) => string} deps.formatTokens
 * @param {(body: string) => boolean} [deps.isEntry] see splitNote()
 * @param {(markdown: string, entries: number) => string} [deps.recount] corrects counts written in the note when entries were left out
 */
export async function renderPreview({ root, lang, icon, load, save, target: findTarget, render, countTokens, formatTokens, isEntry, recount = (text) => text }) {
  const doc = root.ownerDocument;
  const t = previewText(lang);
  const node = (tag, className = '', text = '') => {
    const made = doc.createElement(tag);
    if (className) made.className = className;
    if (text) made.textContent = text;
    return made;
  };
  const button = (className, text, onClick) => {
    const made = Object.assign(node('button', `btn ${className}`, text), { type: 'button' });
    made.addEventListener('click', onClick);
    return made;
  };
  doc.title = t('page');

  function showMessage(title, text, ...actions) {
    const box = node('div', 'pv-message');
    box.setAttribute('role', 'status');
    if (!actions.length) box.append(node('span', 'spinner'));
    box.append(node('h1', '', title));
    if (text) box.append(node('p', '', text));
    if (actions.length) { const row = node('div', 'pv-row'); row.append(...actions); box.append(row); }
    root.replaceChildren(box);
  }

  async function start() {
    showMessage(t('loading'), ' ');
    const line = root.querySelector('p');
    let loaded;
    try {
      loaded = await load(({ done, total }) => { if (done) line.textContent = t(total ? 'reading' : 'readingOpen', { done, total }); });
    } catch (error) {
      const back = async () => {
        const tab = await chrome.tabs.update(Number(new URLSearchParams(globalThis.location.search).get('tab')), { active: true }).catch(() => null);
        if (!tab) await chrome.tabs.create({ url: new URLSearchParams(globalThis.location.search).get('url') });
      };
      showMessage(t('failed'), error?.code === 'gone' ? t('gone') : error?.message, button('btn-primary', t('again'), start), button('btn-secondary', t('back'), back));
      return;
    }
    await show(loaded);
  }

  async function show({ markdown, filename, title: ownTitle = '', scope = '', warning = '' }) {
    const split = (text) => splitNote(text, { isEntry });
    const note = split(markdown);
    const title = /^# (.+)$/m.exec(note.head)?.[1] || ownTitle || filename.replace(/\.md$/i, '');
    const { parts } = note;
    const kept = new Set(parts.map((part) => part.id));
    const back = backMatter(parts);
    const rows = new Map();
    const entries = parts.filter((part) => part.entry);
    const pick = (text) => {
      const joined = joinNote(split(text), kept);
      const left = entries.filter((part) => kept.has(part.id)).length;
      return left === entries.length ? joined : recount(joined, left);
    };
    const total = formatTokens(countTokens(markdown));
    doc.title = `${title} · ${t('page')}`;

    // ---------- header ----------
    const header = node('header', 'pv-hd');
    const logo = Object.assign(node('img', 'brand-logo'), { src: icon, alt: '', width: 28, height: 28 });
    const heading = node('div', 'pv-title');
    const summary = Object.assign(node('p', 'pv-sum'), { role: 'status' });
    heading.append(Object.assign(node('h1', '', title), { title }), summary);
    const actions = node('div', 'pv-row pv-acts');
    const status = node('div', 'pv-status alert hidden');
    status.setAttribute('role', 'status');
    header.append(logo, heading, actions, status);

    let hiding;
    function say(tone, ...lines) {
      clearTimeout(hiding);
      status.className = `pv-status alert ${tone}`;
      const [first, ...rest] = lines.filter(Boolean);
      const text = node('div');
      text.append(node('b', '', first), ...rest.map((line) => node('span', '', line)));
      status.replaceChildren(text);
      if (tone === 'ok') hiding = setTimeout(() => status.classList.add('hidden'), 8000);
    }

    const copy = button('btn-secondary', t('copy'), async () => {
      const text = pick(markdown);
      const ok = await writeClipboard(text, doc);
      if (ok) say('ok', `${t('copied')} · ${formatTokens(countTokens(text))}`, warning); else say('err', t('copyFailed'));
    });
    const download = button('btn-secondary', t('download'), () => run(download, 'download'));
    const saveTo = button('btn-primary hidden', '', () => run(saveTo, target.kind));
    const buttons = [copy, download, saveTo];
    actions.append(...buttons);

    /** Failure hints speak of "Retry", so that is what the button says until the next attempt */
    let failed = null;
    let busy = false;
    let target = { kind: '', name: '' };
    async function loadTarget() {
      target = await findTarget().catch(() => ({ kind: '', name: '' }));
      const { label, title: hint } = saveButtonText(lang, target);
      saveTo.textContent = failed === saveTo ? saveText(lang)('retry') : label;
      download.textContent = failed === download ? saveText(lang)('retry') : t('download');
      saveTo.title = hint;
      saveTo.classList.toggle('hidden', !target.kind);
      download.classList.toggle('btn-primary', !target.kind);
      download.classList.toggle('btn-secondary', Boolean(target.kind));
    }

    async function run(clicked, kind) {
      const setBusy = (on) => {
        busy = on;
        buttons.forEach((b) => { b.disabled = on; });
        if (on) clicked.textContent = t('saving');
        clicked.toggleAttribute('aria-busy', on);
      };
      failed = null;
      setBusy(true);
      try {
        if (kind === 'obsidian') {
          const built = buildObsidianNewUri({ vault: target.vault, folder: target.folder, filename });
          if (!built || !(await writeClipboard(pick(markdown), doc))) throw Object.assign(new Error(), { code: 'obsidian' });
          Object.assign(node('a'), { href: built.uri }).click();
          say('ok', saveText(lang)('obsidianSent'), saveText(lang)('obsidianSentHint'));
        } else {
          // Asking for folder access has to happen inside this click
          if (kind === 'folder' && target.locked && !(await unlockFolder().catch(() => false))) throw Object.assign(new Error(), { code: 'folder_locked', folder: target.name });
          const { path, note: extra } = await save(pick, kind, markdown, entries.map((part) => kept.has(part.id)));
          say('ok', t('saved', { path }), extra, warning);
        }
      } catch (error) {
        failed = canRetry(error?.code) ? clicked : null;
        if (error?.code === 'gone') say('err', t('gone'));
        else say(isSavePending(error?.code) ? 'warn' : 'err', ...(saveErrorText(lang, error?.code || 'save_failed', error?.folder ?? target.name) || saveErrorText(lang, 'save_failed')));
      }
      setBusy(false);
      await loadTarget();
      update();
    }

    // ---------- outline ----------
    const outline = node('nav', 'pv-outline');
    outline.setAttribute('aria-label', t('outline'));
    const tools = node('div', 'pv-row');
    const everything = button('btn-ghost btn-xs', t('none'), () => setKept(kept.size === parts.length ? [] : parts.map((part) => part.id)));
    const mainOnly = button('btn-secondary btn-xs', t('main'), () => setKept(parts.map((part) => part.id).filter((id) => !back.has(id))));
    mainOnly.title = t('mainTitle');
    if (back.size && back.size < parts.length) tools.append(mainOnly);
    tools.append(everything);
    const list = node('ul', 'pv-list');
    const box = node('details', 'pv-box');
    const wide = globalThis.matchMedia?.('(min-width: 900px)');
    box.open = wide ? wide.matches : true;
    wide?.addEventListener?.('change', () => { box.open = wide.matches; });
    box.append(node('summary', '', t('outline')), tools, list);
    outline.append(box);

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
      const holder = node('span');
      holder.append(render(`# ${part.title}`)); // as a heading: "1. Data" on its own would become a list
      holder.querySelectorAll('annotation, sup').forEach((extra) => extra.remove());
      return holder.textContent.trim() || part.title;
    };

    const article = node('article', 'pv-note');
    for (const part of parts) {
      const row = node('li', 'pv-item');
      row.style.setProperty('--depth', Math.min(part.depth, 4));
      const check = Object.assign(node('input'), { type: 'checkbox', checked: true });
      const name = plain(part);
      check.setAttribute('aria-label', name);
      const section = node('section', 'pv-part');
      const link = Object.assign(node('button', 'pv-go', name), { type: 'button', title: name });
      link.addEventListener('click', () => {
        if (wide && !wide.matches) box.open = false;
        section.scrollIntoView({ block: 'start' });
      });
      const size = node('small', '', formatTokens([part.id, ...childrenOf(parts, part.id)].reduce((sum, id) => sum + countTokens(parts.find((p) => p.id === id).text), 0)).replace(/\s*tokens?$/i, ''));
      check.addEventListener('change', () => toggle(part.id, check.checked));
      row.append(check, link, size);
      list.append(row);
      rows.set(part.id, { row, check, section });
      section.dataset.dropped = t('dropped');
      article.append(section);
    }

    function update() {
      for (const part of parts) {
        const { row, check, section } = rows.get(part.id);
        const below = childrenOf(parts, part.id);
        const on = kept.has(part.id);
        check.checked = on;
        check.indeterminate = on && below.some((id) => !kept.has(id));
        row.classList.toggle('is-off', !on);
        section.classList.toggle('is-off', !on);
      }
      const all = kept.size === parts.length;
      const chosen = all ? '' : t('picked', { n: kept.size, total: parts.length });
      const size = all ? total : kept.size && `${formatTokens(countTokens(pick(markdown)))} / ${total}`;
      summary.textContent = [scope, chosen, size, parts.length < 2 && t('whole')].filter(Boolean).join(' · ');
      everything.textContent = kept.size === parts.length ? t('none') : t('all');
      mainOnly.classList.toggle('hidden', ![...back].some((id) => kept.has(id)));
      buttons.forEach((b) => { const empty = parts.length > 0 && !kept.size; b.disabled = busy || empty; b.title = empty ? t('empty') : b === saveTo ? saveButtonText(lang, target).title : ''; });
    }

    // ---------- note ----------
    const top = node('section', 'pv-part pv-head');
    top.append(render(note.head.replace(/^---\r?\n[\s\S]*?\n---\s*\n/, '')));
    article.prepend(top);
    const layout = node('div', `pv-layout${parts.length > 1 ? '' : ' is-plain'}`); // nothing to pick from without headings
    layout.append(...(parts.length > 1 ? [outline] : []), article);
    root.replaceChildren(header, layout);
    update();
    loadTarget();
    if (warning) say('warn', warning);
    for (const part of parts) {
      try { rows.get(part.id).section.append(render(part.text)); } catch { rows.get(part.id).section.append(node('pre', '', part.text)); }
      await new Promise((resolve) => { setTimeout(resolve); }); // long papers: stay responsive between sections
    }
  }

  await start();
}
