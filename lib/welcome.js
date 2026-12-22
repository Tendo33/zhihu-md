/**
 * The page opened once after installing: open an example, export it, choose where notes go.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { JOBS_KEY } from './export-jobs.js';
import { folderStatus } from './folder-store.js';
import { createSavePanel, saveText } from './save-panel.js';

const TEXT = {
  zh: {
    page: '{name} 使用引导',
    title: '三步存下第一篇笔记',
    intro: '大约一分钟。跳过也可以，以后能从设置的「关于」里再打开。',
    step1: '打开示例页',
    open: '打开示例',
    again: '再打开一次',
    step2: '导出',
    step2Desc: '在示例页上点浏览器工具栏里的扩展图标，再点「导出 Markdown」。看不到图标时，先点工具栏的拼图按钮把它固定出来。',
    shortcut: '也可以直接按 {keys}。',
    waiting: '导出后这里会显示结果。',
    running: '正在导出…',
    done: '导出成功：{file}',
    failed: '这次没有导出成功。扩展弹窗里写了原因和下一步。',
    step3: '选择保存去处',
    step3Desc: '可选。不选的话，文件存到浏览器的下载文件夹。',
    chosen: '以后点「{button}」就会存到这里。',
    finish: '三步都完成了',
    finishDesc: '打开任意支持的页面，用同样的方法导出。',
    settings: '打开设置',
  },
  en: {
    page: 'Get started with {name}',
    title: 'Save your first note in three steps',
    intro: 'Takes about a minute. You can skip it and open it again from About in Settings.',
    step1: 'Open an example page',
    open: 'Open the example',
    again: 'Open it again',
    step2: 'Export it',
    step2Desc: 'On the example page, select the extension’s icon in the browser toolbar, then Export Markdown. If you can’t see the icon, pin it from the puzzle-piece menu first.',
    shortcut: 'Or press {keys}.',
    waiting: 'The result will show up here.',
    running: 'Exporting…',
    done: 'Exported: {file}',
    failed: 'That export didn’t work. The extension’s popup says why and what to do next.',
    step3: 'Choose where notes go',
    step3Desc: 'Optional. Otherwise files go to your browser’s downloads folder.',
    chosen: 'From now on, “{button}” saves here.',
    finish: 'All three steps are done',
    finishDesc: 'Open any supported page and export it the same way.',
    settings: 'Open settings',
  },
};

/**
 * @param {object} deps
 * @param {Element} deps.root
 * @param {string} deps.lang
 * @param {string} deps.name extension name
 * @param {string} deps.icon
 * @param {{ url: string, desc: string }} deps.example
 * @param {string} [deps.shortcut] keys of the export command, if it has any
 * @param {string} deps.folderExample see createSavePanel()
 * @param {() => Promise<object>} deps.load see createSavePanel()
 * @param {(patch: object) => Promise<void>} deps.save see createSavePanel()
 */
export function renderWelcome({ root, lang, name, icon, example, shortcut = '', folderExample, load, save }) {
  const doc = root.ownerDocument;
  const table = String(lang).toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en;
  const t = (key, vars = {}) => table[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const node = (tag, className = '', text = '') => {
    const made = doc.createElement(tag);
    if (className) made.className = className;
    if (text) made.textContent = text;
    return made;
  };
  const openedAt = Date.now();
  const done = new Set();
  doc.title = t('page', { name });

  const finish = node('section', 'grp guide-finish hidden');
  const steps = [1, 2, 3].map((n) => {
    const item = node('li', 'grp guide-step');
    const body = node('div', 'guide-body');
    const title = node('h2', '', t(`step${n}`));
    body.append(title);
    item.append(Object.assign(node('span', 'guide-num', String(n)), { ariaHidden: 'true' }), body);
    return { item, body, title };
  });
  function setDone(n, on = true) {
    if (on) done.add(n); else done.delete(n);
    steps[n - 1].item.classList.toggle('is-done', on);
    finish.classList.toggle('hidden', done.size < 3);
  }

  const open = Object.assign(node('button', 'btn btn-primary btn-xs', t('open')), { type: 'button' });
  open.addEventListener('click', async () => {
    await chrome.tabs.create({ url: example.url });
    open.textContent = t('again');
    open.classList.replace('btn-primary', 'btn-secondary');
    setDone(1);
  });
  steps[0].body.append(node('p', '', example.desc), open);

  const result = Object.assign(node('p', 'guide-result', t('waiting')), { role: 'status' });
  steps[1].body.append(node('p', '', shortcut ? `${t('step2Desc')}${table === TEXT.zh ? '' : ' '}${t('shortcut', { keys: shortcut })}` : t('step2Desc')), result);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[JOBS_KEY]) return;
    const job = Object.values(changes[JOBS_KEY].newValue || {}).filter((j) => j.startedAt >= openedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!job || (done.has(2) && job.state !== 'done')) return;
    result.dataset.state = job.state;
    result.textContent = t({ running: 'running', done: 'done', failed: 'failed' }[job.state] || 'waiting', { file: job.result?.filename });
    if (job.state === 'done') { setDone(1); setDone(2); }
  });

  const chosen = Object.assign(node('p', 'guide-result'), { role: 'status' });
  const panel = node('div', 'guide-save');
  steps[2].body.append(node('p', '', t('step3Desc')), panel, chosen);
  async function showChoice() {
    const [folder, values] = await Promise.all([folderStatus().catch(() => ({ state: 'none' })), load()]);
    const button = folder.state !== 'none' ? saveText(lang)('saveTo', folder) : values.obsidianVault ? saveText(lang)('saveToObsidian') : '';
    chosen.textContent = button ? t('chosen', { button }) : '';
    chosen.dataset.state = button ? 'done' : '';
    setDone(3, Boolean(button));
  }
  const savePanel = createSavePanel({ root: () => panel, lang: () => lang, example: folderExample, load, save: async (patch) => { await save(patch); await showChoice(); }, onFolder: showChoice });

  const settings = Object.assign(node('button', 'btn btn-secondary btn-xs', t('settings')), { type: 'button' });
  settings.addEventListener('click', () => chrome.runtime.openOptionsPage());
  finish.append(node('h2', '', t('finish')), node('p', '', t('finishDesc')), settings);
  finish.setAttribute('role', 'status');

  const header = node('header', 'guide-hd');
  const logo = Object.assign(node('img', 'brand-logo'), { src: icon, alt: '', width: 40, height: 40 });
  const heading = node('div');
  heading.append(node('p', 'guide-name', name), node('h1', '', t('title')), node('p', '', t('intro')));
  header.append(logo, heading);
  const list = node('ol', 'guide-steps');
  list.append(...steps.map((s) => s.item));
  root.replaceChildren(header, list, finish);
  return Promise.all([savePanel.render(), showChoice()]);
}
