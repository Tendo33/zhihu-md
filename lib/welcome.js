/**
 * The page opened once after installing: open an example, ask an AI about it, save it, choose where notes go.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { JOBS_KEY } from './export-jobs.js';
import { AI_SITES } from './ai-sites.js';
import { ASKED_KEY } from './first-asks.js';
import { canPickFolder, folderStatus, pickFolder, unlockFolder } from './folder-store.js';
import { KEY as SITE_KEY } from './ask-box.js';
import { sampleView } from './ask-sample.js';
import { saveText } from './save-panel.js';
import { saveFieldsOnLeave } from './settings-app.js';
import { h, icon, setState, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    page: '{name} 使用引导', title: '把文章交给 AI，或存成笔记', intro: '四步，大约两分钟。跳过也行，以后能从设置的「关于」里再打开。',
    step1: '打开示例页', open: '打开示例', again: '再打开一次',
    step2: '在那一页点扩展图标，问一次 AI', step2Icon: '图标在浏览器工具栏里；看不到的话，先点拼图按钮把它固定出来。', step2Desc: '在「问 AI」下面点一个问题：问题和正文一起复制好，你选的 AI 也打开了，粘贴就能问。',
    site: '你常用哪个 AI', siteOther: '别的，只复制', passage: '只想问一段？先在网页上选中它，再点图标。', asked: '问题和正文已复制，到 AI 里粘贴就能问。', askedPassage: '选中的那段和问题已复制，到 AI 里粘贴就能问。',
    step3: '存成一篇笔记', step3Desc: '回到那一页，再点图标，点里面最大的按钮。', shortcut: '也可以直接按',
    waiting: '保存后，这里会马上显示结果。', running: '正在保存…', done: '存好了：{file}', failed: '这次没存成。点扩展图标，里面写了原因和下一步。',
    step4: '选好以后存到哪', step4Desc: '选笔记库里的一个文件夹，以后点一下就直接写进去。不选也可以，文件会进下载文件夹。',
    chosen: '以后点「{button}」就存到这里。', obsidian: '不能选文件夹，或者想交给 Obsidian',
    finish: '都好了。打开任意支持的页面，点图标就能问 AI、存笔记。', settings: '打开设置',
  },
  en: {
    page: 'Get started with {name}', title: 'Ask an AI, or keep a note', intro: 'Four steps, about two minutes. You can skip this and open it again from About in Settings.',
    step1: 'Open an example page', open: 'Open the example', again: 'Open it again',
    step2: 'Select the extension’s icon there and ask an AI', step2Icon: 'The icon is in the browser toolbar. If you can’t see it, pin it from the puzzle-piece menu first.', step2Desc: 'Choose a question under “Ask AI”: the question and the text are copied together and your AI opens, ready for you to paste.',
    site: 'Which AI do you use?', siteOther: 'Another, just copy', passage: 'Just one passage? Select it on the page first, then the icon.', asked: 'The question and the text are copied. Paste them into your AI.', askedPassage: 'The question and your passage are copied. Paste them into your AI.',
    step3: 'Save it as a note', step3Desc: 'Back on that page, select the icon again, then the large button.', shortcut: 'Or simply press',
    waiting: 'The result shows up here right after you save.', running: 'Saving…', done: 'Saved: {file}', failed: 'That one wasn’t saved. The extension’s popup says why and what to do next.',
    step4: 'Choose where notes go from now on', step4Desc: 'Choose a folder in your notes, and one click writes straight into it. If you skip this, files go to your Downloads folder.',
    chosen: 'From now on, “{button}” saves here.', obsidian: 'No folder access, or prefer Obsidian',
    finish: 'All set. On any supported page, the icon asks an AI or saves a note.', settings: 'Open settings',
  },
};

/**
 * @param {object} site
 * @param {string} site.lang
 * @param {string} site.name extension name
 * @param {string} site.icon
 * @param {{ url: string, desc: string, sample?: object }} site.example sample: see ask-sample.js
 * @param {string} [site.shortcut] keys of the export command, if it has any
 * @param {string} site.folderExample
 * @param {() => Promise<{ saveImages?: boolean, obsidianVault?: string, obsidianFolder?: string }>} site.load
 * @param {(patch: object) => Promise<void>} site.save
 */
export async function renderWelcome({ lang, name, icon: logo, example, shortcut = '', folderExample, load, save }) {
  const table = String(lang).toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en;
  const t = (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const s = saveText(lang);
  const openedAt = Date.now();
  const done = new Set();
  document.title = t('page', { name });

  /** The first step still to do carries the page's one coloured button */
  function mark(n, on = true) {
    if (on) done.add(n); else done.delete(n);
    const now = [1, 2, 3, 4].find((each) => !done.has(each));
    steps.forEach((item, i) => {
      item.classList.toggle('is-done', done.has(i + 1));
      setState(item, 'aria-current', i + 1 === now);
      item.querySelector('.num').replaceChildren(done.has(i + 1) ? icon('check', 16) : String(i + 1));
      item.querySelectorAll('[data-main]').forEach((button) => button.classList.toggle('btn-main', i + 1 === now));
    });
    finish.hidden = !(done.has(3) && done.has(4)); // nobody has to ask an AI
  }
  const step = (n, ...body) => h('li', { id: `step-${n}` }, h('span', { class: 'num', 'aria-hidden': 'true' }), h('div', {}, h('h2', { text: t(`step${n}`) }), body));

  const open = h('button', {
    id: 'open', class: 'btn', 'data-main': true, text: t('open'),
    async onclick() {
      await chrome.tabs.create({ url: example.url });
      setText(open, t('again'));
      mark(1);
    },
  });
  /** The same choice as in the ask box, made before it is needed */
  const zh = table === TEXT.zh;
  let chosenSite = zh ? 'deepseek' : 'chatgpt';
  const sites = h('div', { id: 'sites', class: 'sites', role: 'group', 'aria-labelledby': 'sites-label' }, Object.entries(AI_SITES).map(([id, site]) => h('button', { type: 'button', 'data-site': id, text: (zh && site.zh) || site.name || t('siteOther'), onclick: () => { chrome.storage.local.set({ [SITE_KEY]: id }).catch(() => {}); showSite(id); } })));
  function showSite(id) {
    if (AI_SITES[id]) chosenSite = id;
    for (const button of sites.children) button.setAttribute('aria-pressed', String(button.dataset.site === chosenSite));
  }
  const asked = h('p', { id: 'asked', class: 'result good', role: 'status' });
  const result = h('p', { id: 'result', class: 'result', role: 'status', text: t('waiting') });
  const chosen = h('p', { id: 'chosen', class: 'result', role: 'status' });
  const problem = h('p', { class: 'result bad', role: 'status' });
  const pick = h('button', { id: 'pick', class: 'btn', 'data-main': true, onclick: choose });
  const field = (id, label, placeholder) => h('label', {}, h('span', { text: label }), h('input', { id, class: 'field', placeholder, spellcheck: 'false', autocomplete: 'off', onchange: async (event) => { await save({ [id]: event.target.value.trim() }); await showChoice(); } }));
  const vault = field('obsidianVault', s('vault'), 'Notes');
  const folder = field('obsidianFolder', s('vaultFolder'), folderExample);
  const supported = canPickFolder();
  const finish = h('p', { id: 'finish', role: 'status', hidden: true }, t('finish'), ' ', h('button', { class: 'link', text: t('settings'), onclick: () => chrome.runtime.openOptionsPage() }));
  const steps = [
    step(1, h('p', { text: example.desc }), open),
    step(2, h('p', { text: t('step2Icon') }), h('p', { text: t('step2Desc') }), h('p', { id: 'sites-label', class: 'label', text: t('site') }), sites, h('p', { class: 'tip', text: t('passage') }), asked, example.sample && sampleView(example.sample, lang)),
    step(3, h('p', { text: t('step3Desc') }), shortcut && h('p', {}, t('shortcut'), ' ', h('kbd', { text: shortcut })), result),
    step(4, h('p', { text: supported ? t('step4Desc') : s('folderUnsupported') }), supported && pick, problem, chosen,
      h('details', { open: !supported }, h('summary', {}, icon('chevron', 14), t('obsidian')), h('p', { text: s('vaultDesc') }), h('div', { class: 'fields' }, vault, folder))),
  ];

  let status = { state: 'none', name: '' };
  async function choose() {
    problem.textContent = '';
    try {
      if (status.state === 'locked') await unlockFolder();
      else if (!(await pickFolder())) return;
      else if (!(await load()).saveImages) await save({ saveImages: true }); // notes in a folder come with their images
      await showChoice();
    } catch {
      problem.textContent = s('pickFailed');
    }
  }
  async function showChoice() {
    const [found, values] = await Promise.all([folderStatus().catch(() => ({ state: 'none' })), load()]);
    status = found;
    const button = found.state !== 'none' ? s('saveTo', found) : values.obsidianVault ? s('saveToObsidian') : '';
    setText(chosen, button ? t('chosen', { button }) : '');
    chosen.classList.toggle('good', Boolean(button));
    setText(pick, s({ none: 'pick', ready: 'change', locked: 'unlock' }[found.state]));
    vault.querySelector('input').value = values.obsidianVault || '';
    folder.querySelector('input').value = values.obsidianFolder || '';
    mark(4, Boolean(button));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[SITE_KEY]) showSite(changes[SITE_KEY].newValue);
    const { note = 0, passage = 0 } = changes[ASKED_KEY]?.newValue || {};
    if (Math.max(note, passage) >= openedAt) { setText(asked, t(passage > note ? 'askedPassage' : 'asked')); mark(1); mark(2); }
    if (!changes[JOBS_KEY]) return;
    const job = Object.values(changes[JOBS_KEY].newValue || {}).filter((j) => j.startedAt >= openedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!job || (done.has(3) && job.state !== 'done')) return;
    result.className = `result ${{ done: 'good', failed: 'bad' }[job.state] || ''}`;
    setText(result, t({ running: 'running', done: 'done', failed: 'failed' }[job.state] || 'waiting', { file: job.result?.filename }));
    if (job.state === 'done') { mark(1); mark(3); }
  });

  document.body.replaceChildren(h('main', {},
    h('header', {}, h('img', { src: logo, alt: '', width: 48, height: 48 }), h('h1', { text: t('title') }), h('p', { text: t('intro') })),
    h('ol', {}, steps), finish));
  saveFieldsOnLeave();
  mark(1, false);
  showSite((await chrome.storage.local.get({ [SITE_KEY]: '' }).catch(() => null))?.[SITE_KEY]);
  await showChoice();
}
