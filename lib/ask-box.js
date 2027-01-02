/**
 * "What do you want to ask an AI?": ready-made questions, the reader's own, and which AI site opens afterwards.
 * Shared by the popup and the preview page. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The text only goes to the clipboard. The site is opened empty: pasting and sending stay with the reader.
 */
import { AI_SITES } from './ai-sites.js';
import { ASKS, PRESETS } from './note-ask.js';
import { h, icon, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    title: '问 AI', close: '关闭，留在原处', passage: '只问选中的这段', whole: '改问全文', ownPassage: '自己写问题，问这一段，按回车', tip: '只想问一段？先在网页上选中它，再打开这里。', tipHere: '只想问一段？在正文里选中它。', site: '复制并打开', then: '再粘贴', opening: '备好后到 {site} 粘贴', about1: '「{question}」', copyOnly: '只复制', own: '自己写问题，按回车', ownMany: '自己写问题，问这 {n} 个标签页，按回车', ownBoth: '自己写问题，问这 2 个标签页，按回车', go: '问',
    busy: '正在备好内容', closing: '关掉这个小窗会停下，问题会留着', closes: '关掉会停，问题会留着',
    copied: '已复制 · {size}，去 AI 里粘贴', partly: '已复制，但不完整', partlyMany: '已复制，但 {n} 篇里有 {k} 篇不完整', together: '带上另外 {n} 个标签页一起问', togetherOne: '带上另一个标签页：{title}', some: '带上另外 {n}/{all} 个标签页一起问', which: '带上哪几个标签页', see: '看是哪些', pick: '挑选', picked: '选好了', cancel: '取消', reading: '已读好 {done}/{total} 个标签页', readingStep: '已读好 {done}/{total} 个标签页 · {step}', ready: '问题和 {n} 篇的文字已复制，粘贴就能问', without: '「{title}」没带上：{why}', about: '「{title}」：{why}', closed: '标签页已经关了', slow: '页面一直没加载完', unread: '没读出正文，刷新那个标签页再试', alone: '另外几个标签页都没读到', aloneOne: '另一个标签页没读到', copyOpen: '复制并打开 {site}', copyFor: '复制去问 AI',
    preparing: '正在备好问题和正文…', done: '问题和正文已复制', paste: '到 {site} 里粘贴就能问。', pasteFilesAt: '到 {site} 里先粘贴，再把打开的文件放进对话。', pasteAny: '打开你常用的 AI，粘贴就能问。', pasteFiles: '打开你常用的 AI，先粘贴，再把打开的文件放进对话。', notOpened: '没能打开 {site}，自己打开以后粘贴就能问。',
    leftCut: '上次没来得及问', leftUnread: '上次没取到正文', leftPartly: '上次内容没取全', leftTyped: '上次写到这里', goOn: '{why}，点这里接着问', goOnOwn: '{why}，按回车接着问', goOnNamed: '「{name}」{why}，点一下接着问',
  },
  en: {
    title: 'Ask AI', close: 'Close and stay here', passage: 'Only about the selection', whole: 'Ask about all', ownPassage: 'Ask about the selection, then Enter', tip: 'Just one passage? Select it on the page, then open this.', tipHere: 'Just one passage? Select it in the text.', site: 'Copy & open', then: 'then paste', opening: 'Then paste it into {site}', about1: '“{question}” ', copyOnly: 'Just copy', own: 'Your own question, then Enter', ownMany: 'Ask about all {n} tabs, then Enter', ownBoth: 'Ask about both tabs, then Enter', go: 'Ask',
    busy: 'Getting it ready', closing: 'Closing this stops it; your question is kept', closes: 'Closing stops it; question kept',
    copied: 'Copied · {size}. Paste it into your AI chat', partly: 'Copied, but incomplete', partlyMany: 'Copied, but {k} of {n} {are} incomplete', together: 'Include {n} other tabs', togetherOne: 'Also ask about: {title}', some: 'Include {n} of {all} other tabs', which: 'Which tabs to include', see: 'See which', pick: 'Choose', picked: 'Done', cancel: 'Cancel', reading: '{done} of {total} tabs ready', readingStep: '{done} of {total} tabs ready · {step}', ready: 'Question and {n} texts copied, ready to paste', without: 'Left out “{title}”: {why}', about: '“{title}”: {why}', closed: 'its tab was closed', slow: 'its page did not finish loading', unread: 'could not read it; reload that tab and try again', alone: 'None of the other tabs could be read', aloneOne: 'The other tab could not be read', copyOpen: 'Copy and open {site}', copyFor: 'Copy for AI',
    preparing: 'Getting the question and text ready…', done: 'Question and text copied', paste: 'Paste them into {site} to ask.', pasteFilesAt: 'Paste them into {site} first, then add the files that opened.', pasteAny: 'Paste them into your AI chat to ask.', pasteFiles: 'Paste them into your AI chat first, then add the files that opened.', notOpened: '{site} did not open. Open it yourself and paste to ask.',
    leftCut: 'Not asked yet', leftUnread: 'No text last time', leftPartly: 'Incomplete last time', leftTyped: 'You left off here', goOn: '{why}. Ask again', goOnOwn: '{why}. Press Enter to ask', goOnNamed: '“{name}”: {why}. Select it to ask again',
  },
};

export function askWords(lang) {
  const table = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  return (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

export const KEY = 'askSite';

/**
 * @param {object} deps
 * @param {string} deps.lang
 * @param {(question: string, by: { preset?: string, question?: string }) => void} deps.onAsk
 * @param {boolean} [deps.keeps] a question stays chosen until it is chosen again (the preview); otherwise choosing it acts at once
 * @param {boolean} [deps.rows] one question to a line, with what comes of it; the one that was clicked says how far it is
 * @param {string} [deps.hint] a line under the title
 * @param {string} [deps.go] what the button next to the own question says
 * @param {() => void} [deps.onCancel] stops the question under way; without it there is no way to
 * @param {() => void} [deps.onSite] another site was chosen
 * @param {(text: string) => void} [deps.onType] the own question as it is being written
 * @param {() => void} [deps.onClose] puts the box away where it lies over the text; without it there is no button for that
 * @param {() => void} [deps.onWhole] the selected passage is not what the question is about after all
 */
export function createAskBox({ lang, onAsk, keeps = false, rows = false, hint = '', go: goText = '', onCancel, onSite = () => {}, onType = () => {}, onWhole = () => {}, onClose }) {
  const t = askWords(lang);
  const zh = /^zh/i.test(lang);
  let busy = false;
  let kind = '';
  let base = '';
  let progress = '';
  let left = '';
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
  const own = h('input', { type: 'text', id: 'question', class: 'field', placeholder: t('own'), 'aria-label': t('own'), autocomplete: 'off', oninput: () => { go.hidden = !own.value.trim(); onType(own.value); } });
  const go = h('button', { id: 'ask-own', class: 'btn', hidden: true, text: goText || t('go') });
  const opens = h('span', { 'aria-hidden': 'true', text: t('site') });
  /** The part that stays with the reader, said before they leave: the site opens empty */
  const then = h('span', { class: 'ask-then', 'aria-hidden': 'true', text: t('then') });
  /** How much of the page the question is asked about, when that is not all of it */
  const scope = h('small', { id: 'ask-scope', hidden: true });
  const mine = h('div', { class: 'own' }, own, go);
  /** Said the first few times: nothing on a page shows that a selection changes what is asked */
  const tip = h('p', { class: 'ask-tip', hidden: true });
  /** What is selected on the page, when the question is about that alone */
  let passage = null;
  const quote = h('q', { id: 'ask-quote' });
  const quoted = h('div', { class: 'ask-passage', hidden: true }, h('p', {}, h('span', { text: t('passage') }), h('button', { type: 'button', id: 'ask-whole', class: 'link', text: t('whole'), onclick() { setPassage(null); onWhole(); (buttons[0] || own).focus(); } })), quote);
  function setPassage(next) {
    passage = next;
    setText(quote, next ? next.text.replace(/\s+/g, ' ') : '');
    quote.scrollTop = 0;
    draw();
  }
  /** Takes the place of the field, which cannot be used now anyway */
  const wait = h('span', { class: 'left' });
  const after = h('p', { class: 'ask-after', 'aria-hidden': 'true', hidden: true }, h('span', {}, wait, t('closing')));
  /** Takes the place of the site, which cannot be changed now anyway */
  const stop = h('button', { type: 'button', id: 'ask-cancel', class: 'btn btn-small', text: t('cancel'), hidden: true, onclick: () => { onCancel(); (buttons.find((x) => x.dataset.ask === asked) || own).focus(); } });
  const root = h('form', { class: 'ask', id: 'ask', onsubmit(event) {
    event.preventDefault();
    if (busy) return;
    asked = '';
    onAsk(own.value.trim(), { question: own.value });
  } }, h('div', { class: 'ask-top' }, h('h2', { text: t('title') }), scope, opens, pick, then, stop, onClose && h('button', { type: 'button', id: 'ask-close', class: 'icon-btn', 'aria-label': t('close'), title: t('close'), onclick: () => onClose() }, icon('close', 18))), quoted, line, many, picks, sites, asks, mine, tip, after);

  const site = () => ({ id: chosen, name: nameOf(chosen), url: AI_SITES[chosen].url });
  let said = '';
  let resumed = false; // `said` reminds of a question from before
  let saidThere = ''; // the same, on the question itself
  function draw() {
    drawKind();
    quoted.hidden = !passage;
    many.hidden = Boolean(passage) || !near.length || !sites.hidden;
    many.inert = busy;
    tip.hidden = !tip.textContent || Boolean(passage) || busy || Boolean(said) || !sites.hidden || !picks.hidden;
    const [n, all] = [others().length, near.length];
    setText(togetherText, n && n < all ? t('some', { n, all }) : all === 1 ? t('togetherOne', { title: near[0].name }) : t('together', { n: all }));
    togetherText.parentElement.title = near.map((x) => x.row.title).join('\n');
    own.placeholder = passage ? t('ownPassage') : n ? t(n === 1 ? 'ownBoth' : 'ownMany', { n: n + 1 }) : t('own');
    own.setAttribute('aria-label', own.placeholder);
    scope.hidden = !scope.textContent || n > 0 || busy || Boolean(passage); // then what is being read says it
    toPicks.hidden = picks.hidden && all < 2;
    setText(toPicks, t(!picks.hidden ? 'picked' : n ? 'pick' : 'see'));
    line.setAttribute('aria-live', busy && stepped ? 'off' : 'polite');
    const now = progress || t('busy');
    setText(line, busy ? `${now.replace(/…$/, '')}${zh ? '。' : '. '}${stepped && left ? `${left} · ${t('closes')}` : t('closing')}` : said || (passage ? passage.along || '' : hint));
    setText(go, !passage && goText || t('go'));
    line.hidden = !line.textContent;
    const reminds = resumed && Boolean(said);
    root.classList.toggle('is-resumed', reminds);
    const next = (reminds || busy) && !asked ? mine : many; // next to what it is about
    if (line.nextElementSibling !== next) next.before(line);
    drawRows(reminds ? saidThere : busy ? now : said);
    setText(wait, left && `${left} · `);
    after.hidden = !(busy && root.classList.contains('is-told'));
    opens.style.visibility = site().url ? '' : 'hidden';
    setText(opens, busy ? t('opening', { site: site().name }) : t('site'));
    if (busy) opens.removeAttribute('aria-hidden'); else opens.setAttribute('aria-hidden', 'true'); // the button next to it says it otherwise
    setText(current, nameOf(chosen) || t('copyOnly'));
    then.hidden = busy || !site().url;
    pick.setAttribute('aria-label', site().url ? `${t('site')} ${current.textContent} ${t('then')}` : current.textContent);
    for (const button of sites.children) button.setAttribute('aria-pressed', String(button.dataset.site === chosen));
    root.classList.toggle('is-busy', busy);
    const stops = busy && Boolean(onCancel);
    stop.hidden = !stops;
    pick.hidden = stops;
    own.readOnly = busy;
    root.classList.toggle('is-own', busy && !asked);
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
    const next = passage ? passage.kind : others().length ? { paper: 'papers', article: 'papers' }[base] || 'posts' : base;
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
      if (keeps && !passage) button.setAttribute('aria-pressed', 'false'); // about a passage it acts at once
      return button;
    });
    asks.replaceChildren(...buttons);
  }

  const ready = chrome.storage.local.get({ [KEY]: '' }).then((saved) => {
    if (AI_SITES[saved?.[KEY]]) chosen = saved[KEY];
    draw();
    onSite();
  }).catch(() => {});
  // Chosen in the popup, on another page or in the other box on this one: the same everywhere
  chrome.storage.onChanged?.addListener((changes, area) => {
    const next = area === 'local' && changes[KEY]?.newValue;
    if (!AI_SITES[next] || next === chosen) return;
    chosen = next;
    draw();
    onSite();
  });
  draw();

  return {
    root, own, site, ready,
    /** @param {{ text: string, kind: 'passage'|'foreign', along?: string }|null} next along: what goes with it. What is selected on the page; null: the question is about all of it */
    setPassage,
    passage: () => passage,
    /** here: the text is right next to the box */
    setTip({ here = false } = {}) { setText(tip, t(here ? 'tipHere' : 'tip')); draw(); },
    /** @param {keyof typeof ASKS} next */
    setKind(next) { if (next !== base) { base = next; draw(); } },
    /** @param {{ key: string, title: string, by?: string, what?: string }[]} notes the other notes that can come along */
    setOthers(notes) {
      near = notes.map((note) => {
        const box = h('input', { type: 'checkbox', onchange: choose });
        const more = [note.by, note.what].filter(Boolean).join(' · '); // two answers to one question share a title: this part always shows
        const name = [note.title, more].filter(Boolean).join(' · ');
        return { note, box, name, row: h('label', { class: 'check', title: name }, box, h('span', { text: note.title }), more && h('small', { text: more })) };
      });
      if (!picks.hidden) picking(false);
      together.checked = false;
      picks.replaceChildren(...near.map((x) => x.row));
      draw();
    },
    others,
    /** A question from before that never got asked: one click, or Enter, goes on with it. null takes the reminder back */
    resume(left, { focus = false } = {}) {
      if (busy) return;
      if (!left) { if (resumed) { said = ''; asked = ''; resumed = false; draw(); } return; }
      resumed = true;
      const back = near.filter((x) => left.others?.includes(x.note.key));
      for (const x of back) x.box.checked = true;
      together.checked = others().length > 0;
      drawKind();
      const why = t({ typed: 'leftTyped', unread: 'leftUnread', partly: 'leftPartly' }[left.why] || 'leftCut');
      const button = buttons.find((x) => x.dataset.ask === left.preset);
      asked = button ? left.preset : '';
      if (!button) { own.value = left.question; go.hidden = !left.question.trim(); }
      said = button ? t('goOnNamed', { why, name: PRESETS[left.preset][zh ? 'zh' : 'en'] }) : t('goOnOwn', { why });
      saidThere = t('goOn', { why });
      draw();
      if (!button && focus && [null, document.body].includes(document.activeElement)) own.focus(); // Enter goes on with it
    },
    /** @param {string} text such as "first 20 answers"; empty: all of it */
    setScope(text) { if (scope.textContent === text) return; setText(scope, text); draw(); },
    /** Which ready-made question is chosen, or none */
    mark(preset = '') { if (!passage) buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.ask === preset))); },
    setBusy(on) { if (busy === on) return; busy = on; resumed = false; said = ''; progress = ''; stepped = false; draw(); },
    /** How far reading the one note is; reading several counts notes instead */
    step(text) {
      if (progress && !stepped) return;
      stepped = Boolean(text);
      progress = text;
      draw();
    },
    /** How long it will still take, when that is known */
    left(text) { left = text; draw(); },
    /** How far reading several notes is; step: how far one that takes long is */
    reading(done, total, step = '') { stepped = false; progress = t(step ? 'readingStep' : 'reading', { done, total, step }); draw(); },
    /** calm: it was not done, and nothing is wrong */
    say(text, { calm = false } = {}) { said = text; root.classList.toggle('is-calm', calm); draw(); },
  };
}
