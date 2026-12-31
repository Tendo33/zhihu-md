/**
 * "What do you want to ask an AI?": ready-made questions, the reader's own, and which AI site opens afterwards.
 * Shared by the popup and the preview page. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The text only goes to the clipboard. The site is opened empty: pasting and sending stay with the reader.
 */
import { ASKS, PRESETS } from './note-ask.js';
import { h, icon, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    title: '问 AI', site: '复制好，粘贴到', copyOnly: '只复制', own: '自己写问题，按回车', ownMany: '自己写问题，问这 {n} 篇，按回车', go: '问',
    busy: '正在备好内容，先别关弹窗…', step: '{step}，先别关弹窗',
    copied: '已复制 · {size}，去 AI 里粘贴', partly: '已复制，但不完整', open: '仍然打开 {site}', together: '连同打开的另外 {n} 篇一起问', togetherOne: '连同打开的另外 1 篇一起问', some: '连同打开的 {n}/{all} 篇一起问', which: '一起问哪几篇', pick: '挑选', picked: '选好了', reading: '已读好 {done}/{total} 篇，先别关弹窗…', without: '「{title}」没带上：{why}', about: '「{title}」：{why}', closed: '标签页已经关了', slow: '页面一直没加载完', unread: '没读出正文，刷新那个标签页再试', alone: '另外几篇都没读到', copyOpen: '复制并打开 {site}', copyFor: '复制去问 AI',
  },
  en: {
    title: 'Ask an AI', site: 'Copy, then paste into', copyOnly: 'Just copy', own: 'Your own question, then Enter', ownMany: 'Ask all {n}, then Enter', go: 'Ask',
    busy: 'Getting it ready · don’t close', step: '{step} · don’t close',
    copied: 'Copied · {size}. Paste it into your AI chat', partly: 'Copied, but incomplete', open: 'Open {site} anyway', together: 'Ask together with {n} others open', togetherOne: 'Ask together with 1 other open', some: 'Ask together with {n} of {all} open', which: 'Which ones to ask about', pick: 'Choose', picked: 'Done', reading: '{done} of {total} ready · don’t close', without: 'Left out “{title}”: {why}', about: '“{title}”: {why}', closed: 'its tab was closed', slow: 'its page did not finish loading', unread: 'could not read it; reload that tab and try again', alone: 'None of the others could be read', copyOpen: 'Copy and open {site}', copyFor: 'Copy for AI',
  },
};

export function askWords(lang) {
  const table = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

export const AI_SITES = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
  deepseek: { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  kimi: { name: 'Kimi', url: 'https://www.kimi.com/' },
  doubao: { name: 'Doubao', zh: '豆包', url: 'https://www.doubao.com/chat/' },
  none: { name: '', url: '' },
};
const KEY = 'askSite';

/** Opens the chosen site next to the page; nothing of the note is in the address */
export function openAiSite(site, tab) {
  const beside = tab?.id == null ? {} : { index: tab.index + 1, openerTabId: tab.id };
  return chrome.tabs.create({ url: site.url, ...beside }).catch(() => chrome.tabs.create({ url: site.url }));
}

/**
 * @param {object} deps
 * @param {string} deps.lang
 * @param {(question: string, by: { preset?: string, question?: string }) => void} deps.onAsk
 * @param {boolean} [deps.keeps] a question stays chosen until it is chosen again (the preview); otherwise choosing it acts at once
 * @param {boolean} [deps.rows] one question to a line, with what comes of it; the one that was clicked says how far it is
 * @param {string} [deps.hint] a line under the title
 * @param {string} [deps.go] what the button next to the own question says
 * @param {() => void} [deps.onSite] another site was chosen
 */
export function createAskBox({ lang, onAsk, keeps = false, rows = false, hint = '', go: goText = '', onSite = () => {} }) {
  const t = askWords(lang);
  const zh = /^zh/i.test(lang);
  let busy = false;
  let kind = '';
  let base = '';
  let progress = '';
  let stepped = false; // changes several times a second: not read out each time
  let buttons = [];
  let asked = ''; // the ready-made question under way, or just answered
  let chosen = zh ? 'deepseek' : 'chatgpt';

  const nameOf = (id) => (zh && AI_SITES[id].zh) || AI_SITES[id].name;
  /** The sites take the place of the questions while one is being chosen, so the popup keeps its height */
  const current = h('span');
  const pick = h('button', { type: 'button', id: 'ask-site', class: 'ask-site', 'aria-expanded': 'false', 'aria-controls': 'ask-sites', onclick: () => { if (!busy) choosing(sites.hidden); } }, current, icon('chevron', 13));
  const sites = h('div', { id: 'ask-sites', class: 'asks', role: 'group', 'aria-label': t('site'), hidden: true }, Object.keys(AI_SITES).map((id) => h('button', { type: 'button', 'data-site': id, text: nameOf(id) || t('copyOnly'), onclick() {
    chosen = id;
    chrome.storage.local.set({ [KEY]: id }).catch(() => {});
    said = '';
    choosing(false);
    pick.focus();
    onSite();
  } })));
  function choosing(on) {
    if (on && !picks.hidden) picking(false);
    sites.hidden = !on;
    asks.hidden = on;
    mine.hidden = on;
    pick.setAttribute('aria-expanded', String(on));
    draw();
    if (on) sites.querySelector('[aria-pressed="true"]')?.focus();
  }
  const line = h('p', { class: 'ask-hint', role: 'status', hidden: true });
  /** The other notes open right now: one tick takes them all along, and each can be left out again */
  let near = [];
  const together = h('input', { type: 'checkbox', id: 'together', onchange: () => { for (const x of near) x.box.checked = together.checked; choose(); } });
  const togetherText = h('span');
  const picks = h('div', { id: 'ask-with', class: 'ask-with', role: 'group', 'aria-label': t('which'), hidden: true });
  const toPicks = h('button', { type: 'button', id: 'ask-pick', class: 'link', 'aria-expanded': 'false', 'aria-controls': 'ask-with', onclick: () => { if (!busy) picking(picks.hidden); } });
  const many = h('div', { class: 'ask-many', hidden: true }, h('label', { class: 'check' }, together, togetherText), toPicks);
  const others = () => near.filter((x) => x.box.checked).map((x) => x.note);
  function choose() {
    together.checked = others().length > 0;
    said = '';
    if (!together.checked && !picks.hidden && document.activeElement === together) picking(false);
    draw();
  }
  /** Like the sites, the list takes the place of the questions, so the popup keeps its height */
  function picking(on) {
    picks.hidden = !on;
    asks.hidden = on;
    mine.hidden = on;
    toPicks.setAttribute('aria-expanded', String(on));
    draw();
    if (on) near[0].box.focus();
  }
  const asks = h('div', { class: rows ? 'asks asks-rows' : 'asks' });
  const own = h('input', { type: 'text', id: 'question', class: 'field', placeholder: t('own'), 'aria-label': t('own'), autocomplete: 'off', oninput: () => { go.hidden = !own.value.trim(); } });
  const go = h('button', { id: 'ask-own', class: 'btn', hidden: true, text: goText || t('go') });
  const opens = h('span', { 'aria-hidden': 'true', text: t('site') });
  const mine = h('div', { class: 'own' }, own, go);
  const root = h('form', { class: 'ask', id: 'ask', onsubmit(event) {
    event.preventDefault();
    if (busy) return;
    asked = '';
    onAsk(own.value.trim(), { question: own.value });
  } }, h('div', { class: 'ask-top' }, h('h2', { text: t('title') }), opens, pick), line, many, picks, sites, asks, mine);

  const site = () => ({ name: nameOf(chosen), url: AI_SITES[chosen].url });
  let said = '';
  function draw() {
    drawKind();
    many.hidden = !near.length || !sites.hidden;
    many.inert = busy;
    const [n, all] = [others().length, near.length];
    setText(togetherText, n && n < all ? t('some', { n, all }) : all === 1 ? t('togetherOne') : t('together', { n: all }));
    togetherText.parentElement.title = near.map((x) => x.row.title).join('\n');
    own.placeholder = n ? t('ownMany', { n: n + 1 }) : t('own');
    own.setAttribute('aria-label', own.placeholder);
    toPicks.hidden = picks.hidden && (!n || all < 2);
    setText(toPicks, t(picks.hidden ? 'pick' : 'picked'));
    line.setAttribute('aria-live', busy && stepped ? 'off' : 'polite');
    setText(line, busy ? progress || t('busy') : said || hint);
    line.hidden = !line.textContent;
    drawRows(busy || said ? line.textContent : '');
    opens.style.visibility = site().url ? '' : 'hidden';
    setText(current, nameOf(chosen) || t('copyOnly'));
    pick.setAttribute('aria-label', `${t('site')} ${current.textContent}`);
    for (const button of sites.children) button.setAttribute('aria-pressed', String(button.dataset.site === chosen));
    root.classList.toggle('is-busy', busy);
    for (const button of [...buttons, go, pick]) if (busy) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
  }

  /** What is happening is said in the line that was clicked, so nothing below it moves */
  function drawRows(news) {
    if (!rows) return;
    let told = false;
    for (const button of buttons) {
      const on = Boolean(news) && button.dataset.ask === asked;
      told ||= on;
      button.classList.toggle('is-asked', on);
      button.querySelector('.spinner').hidden = !(on && busy);
      setText(button.querySelector('small'), on ? news : button.gist);
    }
    root.classList.toggle('is-told', told);
  }

  /** Several notes are asked other things than one */
  function drawKind() {
    const next = others().length ? { paper: 'papers', article: 'papers' }[base] || 'posts' : base;
    if (next === kind) return;
    kind = next;
    buttons = ASKS[kind].map((preset) => {
      const { [zh ? 'zh' : 'en']: name, ask, gist } = PRESETS[preset];
      const question = ask[zh ? 'zh' : 'en'];
      const button = h('button', { type: 'button', title: question, 'data-ask': preset, onclick() {
        if (busy) return;
        const off = keeps && button.getAttribute('aria-pressed') === 'true';
        own.value = '';
        go.hidden = true;
        asked = preset;
        onAsk(off ? '' : question, { preset });
      } }, ...(rows ? [h('b', { text: name }), h('span', { class: 'spinner', hidden: true }), h('small')] : [name]));
      button.gist = gist[zh ? 'zh' : 'en'];
      if (keeps) button.setAttribute('aria-pressed', 'false');
      return button;
    });
    asks.replaceChildren(...buttons);
  }

  const ready = chrome.storage.local.get({ [KEY]: '' }).then((saved) => {
    if (AI_SITES[saved?.[KEY]]) chosen = saved[KEY];
    draw();
    onSite();
  }).catch(() => {});
  draw();

  return {
    root, own, site, ready,
    /** @param {keyof typeof ASKS} next */
    setKind(next) { if (next !== base) { base = next; draw(); } },
    /** @param {{ key: string, title: string, by?: string }[]} notes the other notes that can come along */
    setOthers(notes) {
      near = notes.map((note) => {
        const box = h('input', { type: 'checkbox', onchange: choose });
        const name = [note.title, note.by].filter(Boolean).join(' · ');
        return { note, box, row: h('label', { class: 'check', title: name }, box, h('span', { text: name })) };
      });
      if (!picks.hidden) picking(false);
      together.checked = false;
      picks.replaceChildren(...near.map((x) => x.row));
      draw();
    },
    others,
    /** Which ready-made question is chosen, or none */
    mark(preset = '') { buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.ask === preset))); },
    setBusy(on) { if (busy === on) return; busy = on; said = ''; progress = ''; stepped = false; draw(); },
    /** How far reading the one note is; reading several counts notes instead */
    step(text) {
      if (progress && !stepped) return;
      stepped = Boolean(text);
      progress = text && t('step', { step: text });
      draw();
    },
    /** How far reading several notes is */
    reading(done, total) { stepped = false; progress = t('reading', { done, total }); draw(); },
    say(text) { said = text; draw(); },
  };
}
