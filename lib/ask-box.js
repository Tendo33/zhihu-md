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
    title: '问 AI', site: '复制好，粘贴到', copyOnly: '只复制', own: '自己写问题，按回车', go: '问',
    busy: '正在备好内容，先别关弹窗…',
    copied: '已复制 · {size}，去 AI 里粘贴', partly: '已复制，但不完整', open: '仍然打开 {site}', copyOpen: '复制并打开 {site}', copyFor: '复制去问 AI',
  },
  en: {
    title: 'Ask an AI', site: 'Copy, then paste into', copyOnly: 'Just copy', own: 'Your own question, then Enter', go: 'Ask',
    busy: 'Getting it ready. Keep this popup open…',
    copied: 'Copied · {size}. Paste it into your AI chat', partly: 'Copied, but incomplete', open: 'Open {site} anyway', copyOpen: 'Copy and open {site}', copyFor: 'Copy for AI',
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
 * @param {string} [deps.hint] a line under the title
 * @param {string} [deps.go] what the button next to the own question says
 * @param {() => void} [deps.onSite] another site was chosen
 */
export function createAskBox({ lang, onAsk, keeps = false, hint = '', go: goText = '', onSite = () => {} }) {
  const t = askWords(lang);
  const zh = /^zh/i.test(lang);
  let busy = false;
  let kind = '';
  let buttons = [];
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
    sites.hidden = !on;
    asks.hidden = on;
    mine.hidden = on;
    pick.setAttribute('aria-expanded', String(on));
    draw();
    if (on) sites.querySelector('[aria-pressed="true"]')?.focus();
  }
  const line = h('p', { class: 'ask-hint', role: 'status', hidden: true });
  const asks = h('div', { class: 'asks' });
  const own = h('input', { type: 'text', id: 'question', class: 'field', placeholder: t('own'), 'aria-label': t('own'), autocomplete: 'off', oninput: () => { go.hidden = !own.value.trim(); } });
  const go = h('button', { id: 'ask-own', class: 'btn', hidden: true, text: goText || t('go') });
  const opens = h('span', { 'aria-hidden': 'true', text: t('site') });
  const mine = h('div', { class: 'own' }, own, go);
  const root = h('form', { class: 'ask', id: 'ask', onsubmit(event) {
    event.preventDefault();
    if (!busy) onAsk(own.value.trim(), { question: own.value });
  } }, h('div', { class: 'ask-top' }, h('h2', { text: t('title') }), opens, pick), line, sites, asks, mine);

  const site = () => ({ name: nameOf(chosen), url: AI_SITES[chosen].url });
  let said = '';
  function draw() {
    setText(line, busy ? t('busy') : said || hint);
    line.hidden = !line.textContent;
    opens.style.visibility = site().url ? '' : 'hidden';
    setText(current, nameOf(chosen) || t('copyOnly'));
    pick.setAttribute('aria-label', `${t('site')} ${current.textContent}`);
    for (const button of sites.children) button.setAttribute('aria-pressed', String(button.dataset.site === chosen));
    root.classList.toggle('is-busy', busy);
    for (const button of [...buttons, go, pick]) if (busy) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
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
    setKind(next) {
      if (next === kind) return;
      kind = next;
      buttons = ASKS[kind].map((preset) => {
        const { [zh ? 'zh' : 'en']: name, ask } = PRESETS[preset];
        const question = ask[zh ? 'zh' : 'en'];
        const button = h('button', { type: 'button', text: name, title: question, 'data-ask': preset, onclick() {
          if (busy) return;
          const off = keeps && button.getAttribute('aria-pressed') === 'true';
          own.value = '';
          go.hidden = true;
          onAsk(off ? '' : question, { preset });
        } });
        if (keeps) button.setAttribute('aria-pressed', 'false');
        return button;
      });
      asks.replaceChildren(...buttons);
      draw();
    },
    /** Which ready-made question is chosen, or none */
    mark(preset = '') { buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.ask === preset))); },
    setBusy(on) { if (busy === on) return; busy = on; said = ''; draw(); },
    say(text) { said = text; draw(); },
  };
}
