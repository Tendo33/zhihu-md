/**
 * The page opened once after installing: open an example, save it, choose where notes go.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { JOBS_KEY } from './export-jobs.js';
import { canPickFolder, folderStatus, pickFolder, unlockFolder } from './folder-store.js';
import { saveText } from './save-panel.js';
import { saveFieldsOnLeave } from './settings-app.js';
import { h, icon, setState, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    page: '{name} 使用引导', title: '存下你的第一篇笔记', intro: '三步，大约一分钟。跳过也行，以后能从设置的「关于」里再打开。',
    step1: '打开示例页', open: '打开示例', again: '再打开一次',
    step2: '在那一页点扩展图标', step2Desc: '图标在浏览器工具栏里；看不到的话，先点拼图按钮把它固定出来。再点里面那个最大的按钮。', shortcut: '也可以直接按',
    waiting: '保存后，这里会马上显示结果。', running: '正在保存…', done: '存好了：{file}', failed: '这次没存成。点扩展图标，里面写了原因和下一步。',
    step3: '选好以后存到哪', step3Desc: '选笔记库里的一个文件夹，以后点一下就直接写进去。不选也可以，文件会进下载文件夹。',
    chosen: '以后点「{button}」就存到这里。', obsidian: '不能选文件夹，或者想交给 Obsidian',
    finish: '都好了。打开任意支持的页面，点一下就存。', settings: '打开设置',
  },
  en: {
    page: 'Get started with {name}', title: 'Save your first note', intro: 'Three steps, about a minute. You can skip this and open it again from About in Settings.',
    step1: 'Open an example page', open: 'Open the example', again: 'Open it again',
    step2: 'Select the extension’s icon there', step2Desc: 'It’s in the browser toolbar. If you can’t see it, pin it from the puzzle-piece menu first. Then select the large button in the popup.', shortcut: 'Or simply press',
    waiting: 'The result shows up here right after you save.', running: 'Saving…', done: 'Saved: {file}', failed: 'That one wasn’t saved. The extension’s popup says why and what to do next.',
    step3: 'Choose where notes go from now on', step3Desc: 'Choose a folder in your notes, and one click writes straight into it. If you skip this, files go to your Downloads folder.',
    chosen: 'From now on, “{button}” saves here.', obsidian: 'No folder access, or prefer Obsidian',
    finish: 'All set. Open any supported page and save it with one click.', settings: 'Open settings',
  },
};

/**
 * @param {object} site
 * @param {string} site.lang
 * @param {string} site.name extension name
 * @param {string} site.icon
 * @param {{ url: string, desc: string }} site.example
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
    const now = [1, 2, 3].find((each) => !done.has(each));
    steps.forEach((item, i) => {
      item.classList.toggle('is-done', done.has(i + 1));
      setState(item, 'aria-current', i + 1 === now);
      item.querySelector('.num').replaceChildren(done.has(i + 1) ? icon('check', 16) : String(i + 1));
      item.querySelectorAll('[data-main]').forEach((button) => button.classList.toggle('btn-main', i + 1 === now));
    });
    finish.hidden = done.size < 3;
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
    step(2, h('p', { text: t('step2Desc') }), shortcut && h('p', {}, t('shortcut'), ' ', h('kbd', { text: shortcut })), result),
    step(3, h('p', { text: supported ? t('step3Desc') : s('folderUnsupported') }), supported && pick, problem, chosen,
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
    mark(3, Boolean(button));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[JOBS_KEY]) return;
    const job = Object.values(changes[JOBS_KEY].newValue || {}).filter((j) => j.startedAt >= openedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!job || (done.has(2) && job.state !== 'done')) return;
    result.className = `result ${{ done: 'good', failed: 'bad' }[job.state] || ''}`;
    setText(result, t({ running: 'running', done: 'done', failed: 'failed' }[job.state] || 'waiting', { file: job.result?.filename }));
    if (job.state === 'done') { mark(1); mark(2); }
  });

  document.body.replaceChildren(h('main', {},
    h('header', {}, h('img', { src: logo, alt: '', width: 48, height: 48 }), h('h1', { text: t('title') }), h('p', { text: t('intro') })),
    h('ol', {}, steps), finish));
  saveFieldsOnLeave();
  mark(1, false);
  await showChoice();
}
