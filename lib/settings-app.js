/**
 * The settings page of every to-Markdown extension: a list of sections on the left, one column of rows on the right.
 * Rows are described as data, drawn here, and saved the moment they change. An extension adds only what is its own.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { canPickFolder, folderStatus, forgetFolder, pickFolder, unlockFolder } from './folder-store.js';
import { createMcpSettingsController } from './mcp-panel.js';
import { saveText, wantsImages } from './save-panel.js';
import { ask, h, icon, setState, setText } from './ui-dom.js';

const TEXT = {
  zh: {
    settings: '设置', auto: '改动自动保存', saved: '已保存', failed: '没存上，请再试一次', copied: '已复制', copyFailed: '没能写入剪贴板',
    save: '保存', format: '格式', page: '页面与外观', pdf: 'PDF 与密钥', advanced: '高级', about: '关于',
    saveLead: '选一次去处，以后点一下就存好。', formatLead: '每篇笔记里写什么。', pageLead: '语言、外观和网页上的按钮。', advancedLead: '连接本机的 AI 工具，或恢复默认设置。',
    noFolder: '还没有选笔记文件夹', noFolderDesc: '现在存进浏览器的下载文件夹。选好笔记库里的一个文件夹，以后点一下就把 .md 和图片直接写进去。',
    folderReady: '点一下「保存」，.md 和图片就写进这个文件夹。',
    vaultGroup: '没有选文件夹时，交给 Obsidian',
    filename: '文件名', presets: '常用：', example: '预览', filenameDesc: '可以用 {vars}。', filenameSlash: '文件名里不能有 / 或 \\', filenameLong: '最多 120 个字符',
    properties: '开头的笔记属性', propertiesDesc: '「加 Obsidian 标签」会多写标签、别名和保存时间，在 Obsidian 里能按标签找到。导出和复制都会带上。', standard: '标准', obsidian: '加 Obsidian 标签',
    tags: '自定义标签', tagsDesc: '用逗号分隔，可以不填。', bibtex: '文末附上 BibTeX', bibtexDesc: '方便放进文献管理软件。',
    language: '界面语言', browser: '跟随浏览器', theme: '外观', system: '跟随系统', light: '浅色', dark: '深色',
    mcp: '连接本机的 AI 工具', mcpDesc: '让 Claude Code、Cursor、Claude Desktop 通过这个扩展读取和保存网页（MCP）。不用这类工具就不必开。只和本机 127.0.0.1 通信。',
    reconnect: '重新连接', port: '端口', portDesc: '1024–65535，默认 {port}。', portErr: '要在 1024–65535 之间，已改回 {port}',
    subdir: '存进知识库的哪个文件夹', subdirDesc: '相对知识库根目录，可以不填。', subdirErr: '写相对路径，不能有 ..，最多 120 个字符',
    token: '配对密钥', tokenDesc: '只存在这台电脑上。第一个扩展粘贴 `npx to-md-mcp init` 给出的密钥；其他扩展在已连接的那个里点「允许」就行。',
    tokenErr: '16–128 位字母、数字、- 或 _；已保留原来的密钥', copy: '复制', regen: '重新生成',
    config: 'AI 工具的配置', configDesc: '粘贴到工具的 MCP 配置里。一份配置三个扩展都能用。', copyConfig: '复制配置',
    reset: '恢复默认设置', resetDesc: '格式、页面和高级选项改回刚安装时的样子。保存去处、API 密钥、配对密钥和导出记录都保留。', resetDo: '恢复默认', resetAsk: '恢复默认设置？', resetDone: '已恢复默认设置', cancel: '取消',
    guide: '使用引导', guideDesc: '再看一遍怎么问 AI、怎么保存、怎么选保存去处。', guideOpen: '打开引导',
    source: '源代码', issues: '反馈问题', privacy: '隐私说明', changelog: '更新日志', series: '同系列', show: '显示', hide: '隐藏', sections: '设置分组', newTab: '（在新标签页打开）',
  },
  en: {
    settings: 'Settings', auto: 'Changes save automatically', saved: 'Saved', failed: 'Not saved. Try again', copied: 'Copied', copyFailed: 'Couldn’t reach the clipboard',
    save: 'Saving', format: 'Format', page: 'Page & appearance', pdf: 'PDF & keys', advanced: 'Advanced', about: 'About',
    saveLead: 'Choose once where notes go. After that, one click saves.', formatLead: 'What goes into each note.', pageLead: 'Language, appearance and the buttons on web pages.', advancedLead: 'Connect local AI tools, or restore the defaults.',
    noFolder: 'No notes folder yet', noFolderDesc: 'Notes go to your Downloads folder for now. Choose a folder in your notes, and one click writes the .md and its images straight into it.',
    folderReady: 'One click on Save writes the .md and its images into this folder.',
    vaultGroup: 'Without a folder, hand notes to Obsidian',
    filename: 'File name', presets: 'Use one:', example: 'Preview', filenameDesc: 'You can use {vars}.', filenameSlash: 'A file name can’t contain / or \\', filenameLong: '120 characters at most',
    properties: 'Properties at the top', propertiesDesc: 'With Obsidian tags, notes also carry tags, aliases and the time they were saved, so Obsidian can find them by tag. In exports and copies.', standard: 'Standard', obsidian: 'With Obsidian tags',
    tags: 'Your own tags', tagsDesc: 'Separated by commas. Optional.', bibtex: 'BibTeX at the end', bibtexDesc: 'Handy for reference managers.',
    language: 'Language', browser: 'Browser', theme: 'Appearance', system: 'System', light: 'Light', dark: 'Dark',
    mcp: 'Connect local AI tools', mcpDesc: 'Lets Claude Code, Cursor and Claude Desktop read and save web pages through this extension (MCP). Leave it off if you don’t use them. Talks to 127.0.0.1 on this computer only.',
    reconnect: 'Reconnect', port: 'Port', portDesc: '1024–65535. The default is {port}.', portErr: 'Must be 1024–65535. Set back to {port}',
    subdir: 'Folder inside the vault', subdirDesc: 'Relative to the vault’s root. Optional.', subdirErr: 'Use a relative path without .., 120 characters at most',
    token: 'Pairing key', tokenDesc: 'Stays on this computer. Paste the key from `npx to-md-mcp init` into the first extension; for the others, select Allow in the one already connected.',
    tokenErr: '16–128 letters, digits, - or _. Kept the previous key', copy: 'Copy', regen: 'New key',
    config: 'Configuration for your AI tool', configDesc: 'Paste it into the tool’s MCP settings. One configuration serves all three extensions.', copyConfig: 'Copy configuration',
    reset: 'Restore defaults', resetDesc: 'Puts the format, page and advanced options back to how they were after installing. Where notes go, API keys, the pairing key and your export history are kept.', resetDo: 'Restore defaults', resetAsk: 'Restore default settings?', resetDone: 'Defaults restored', cancel: 'Cancel',
    guide: 'Getting started', guideDesc: 'See again how to ask an AI, save, and choose where notes go.', guideOpen: 'Open guide',
    source: 'Source code', issues: 'Report an issue', privacy: 'Privacy', changelog: 'Changelog', series: 'Same series', show: 'Show', hide: 'Hide', sections: 'Settings sections', newTab: '(opens in a new tab)',
  },
};

const SERIES = {
  arxiv: ['arXiv to Markdown', 'https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd'],
  zhihu: ['Zhihu to Markdown', 'https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh'],
  journal: ['Journal to Markdown', 'https://github.com/Tendo33/journal-md'],
};
/** Addresses used before the sections were regrouped; bookmarks and older links still open the right one */
const OLD_SECTIONS = { general: 'page', export: 'save', mcp: 'advanced' };
const SAID_MS = 2200;

const put = (text, vars) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key] ?? all);
/** `code` in a text becomes a code element */
const rich = (text) => String(text).split('`').map((part, i) => (i % 2 ? h('code', { text: part }) : part));
/** A link that opens in a new tab */
export const outLink = (href, text, newTab = '') => h('a', { class: 'link', href, target: '_blank', rel: 'noopener noreferrer' }, text, icon('external', 13), newTab && h('span', { class: 'sr-only', text: newTab }));

/**
 * @typedef {object} Row
 * @property {string} id also the name in `values` unless `key` is given
 * @property {'switch'|'text'|'number'|'choice'|'pick'|'secret'|'button'|'node'} kind
 * @property {string} label
 * @property {string} [desc] `code` is allowed
 * @property {(value: any) => { value?: any, note?: string, error?: string }} [parse] cleans what was typed
 * @property {(value: any) => Promise<void>} [set] instead of site.save({ [key]: value })
 * @property {(values: object) => boolean} [when] usable only then
 * @property {[string, string][]} [options] for choice; pick takes { value, title, desc, tag }[]
 * @property {string[]} [presets] @property {(raw: string, values: object) => string} [preview]
 *
 * @param {object} site
 * @param {'arxiv'|'zhihu'|'journal'} site.brand
 * @param {string} site.icon
 * @param {() => Promise<'zh'|'en'>|'zh'|'en'} site.lang read again after the language changes
 * @param {() => Promise<object>} site.values language, themePreference, saveImages, obsidianVault, obsidianFolder, filenameTemplate, frontMatterStyle, customTags and the extension's own
 * @param {(patch: object) => Promise<void>} site.save
 * @param {(theme: string) => void} site.applyTheme
 * @param {{ vars: string[], presets: string[], fallback: string, normalize: Function, render: (template: string) => string }} site.filename
 * @param {(values: object) => string} site.frontMatter an example of the properties block
 * @param {string} site.vaultExample
 * @param {{ port: number, example: string, send: Function }} site.mcp
 * @param {() => Promise<void>} site.reset
 * @param {string} site.guide path of the welcome page
 * @param {{ repo: string, privacy?: string }} site.about
 * @param {(ui: object) => Record<string, { lead?: string, groups?: object[], rows?: Row[] }>} site.own rows of this extension per section
 */
export async function startSettings(site) {
  const doc = document;
  const view = doc.defaultView;
  const [name] = SERIES[site.brand];
  let t;
  let s;
  let values;
  let draft; // values plus what is being typed, for the examples
  let drawn = []; // { row, root, fill, sync }
  let mcp = null;
  let current = 'save';

  // ---------- saying what happened ----------
  const live = h('p', { class: 'sr-only', role: 'status' });
  const state = h('span', { id: 'save-state', class: 'state' });
  let saidTimer;
  /** Next to the section list, and next to the row that was changed */
  function say(text, { bad = false, root } = {}) {
    clearTimeout(saidTimer);
    doc.querySelectorAll('.said').forEach((x) => x.remove());
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = text; });
    state.replaceChildren(icon(bad ? 'alert' : 'check', 14), text);
    state.className = `state ${bad ? 'bad' : 'good'}`;
    root?.querySelector('.words > :first-child')?.append(h('span', { class: `said ${bad ? 'bad' : 'good'}`, 'aria-hidden': 'true', text }));
    saidTimer = setTimeout(() => {
      doc.querySelectorAll('.said').forEach((x) => x.remove());
      idle();
    }, SAID_MS);
  }
  const idle = () => { state.className = 'state'; state.replaceChildren(t.auto); };

  // ---------- rows ----------
  const describedBy = (row, ...more) => [row.desc && `desc-${row.id}`, `note-${row.id}`, ...more].filter(Boolean).join(' ');

  const CONTROLS = {
    switch(row, commit) {
      const box = h('input', { type: 'checkbox', role: 'switch', id: row.id, 'aria-describedby': describedBy(row), onchange: () => commit(box.checked) });
      return { node: box, fill: (value) => { box.checked = Boolean(value); }, input: box };
    },
    text(row, commit, changed) {
      const input = h('input', {
        type: 'text', id: row.id, class: 'field', placeholder: row.placeholder, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': describedBy(row),
        oninput: () => changed(input.value), onchange: () => commit(input.value),
      });
      return { node: input, fill: (value) => { input.value = value ?? ''; }, input };
    },
    number(row, commit, changed) {
      const input = h('input', { type: 'number', id: row.id, class: 'field', min: row.min, max: row.max, inputmode: 'numeric', autocomplete: 'off', 'aria-describedby': describedBy(row), oninput: () => changed(input.value), onchange: () => commit(input.value) });
      return { node: h('span', { class: 'number' }, input, row.unit && h('span', { text: row.unit })), fill: (value) => { input.value = value ?? ''; }, input };
    },
    choice(row, commit) {
      const radios = row.options.map(([value, text]) => [h('input', { type: 'radio', name: row.id, value, onchange: () => commit(value) }), text]);
      return {
        node: h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': `label-${row.id}`, 'aria-describedby': describedBy(row) }, radios.map(([radio, text]) => h('label', {}, radio, text))),
        fill: (value) => radios.forEach(([radio]) => { radio.checked = radio.value === value; }),
      };
    },
    pick(row, commit) {
      const radios = row.options.map((x) => ({ ...x, radio: h('input', { type: 'radio', name: row.id, value: x.value, 'aria-describedby': `about-${row.id}-${x.value}`, onchange: () => commit(x.value) }) }));
      return {
        node: h('div', { class: 'pick', role: 'radiogroup', 'aria-labelledby': `label-${row.id}` }, radios.map((x) => h('label', {}, x.radio,
          h('span', {}, h('b', {}, x.title, x.tag && h('small', { text: x.tag })), h('span', { id: `about-${row.id}-${x.value}`, text: x.desc }))))),
        fill: (value) => radios.forEach(({ radio }) => { radio.checked = radio.value === value; }),
      };
    },
    /** A key: hidden until asked for, with a way to try it out */
    secret(row, commit) {
      const input = h('input', { type: 'password', id: row.id, class: 'field code', autocomplete: 'off', spellcheck: 'false', placeholder: row.placeholder, 'aria-describedby': describedBy(row), oninput: () => tell(row, ''), onchange: () => commit(input.value.trim()) });
      const eye = h('button', {
        class: 'link link-quiet', id: `show-${row.id}`, 'aria-pressed': 'false', text: t.show, 'aria-controls': row.id,
        onclick: () => {
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          eye.setAttribute('aria-pressed', String(show));
          eye.textContent = show ? t.hide : t.show;
        },
      });
      const test = h('button', {
        class: 'btn', id: `test-${row.id}`, text: row.testLabel,
        async onclick() {
          tell(row, row.testing);
          const { ok, text } = await row.test(input.value.trim());
          tell(row, text, ok ? 'good' : 'bad');
        },
      });
      return { node: h('div', { class: 'secret' }, h('span', { class: 'with-eye' }, input, eye), test, row.link), fill: (value) => { input.value = value ?? ''; }, input };
    },
    button: (row) => ({ node: h('button', { id: row.id, class: 'btn', text: row.button, onclick: row.run }) }),
    node: (row) => ({ node: row.node }),
  };

  function tell(row, text, tone = '') {
    const note = doc.getElementById(`note-${row.id}`);
    note.className = `note ${tone}`;
    note.textContent = '';
    note.pending = text;
    if (text) requestAnimationFrame(() => { note.textContent = note.pending; }); // the same words again are still read out
  }

  function draw(row) {
    const key = row.key || row.id;
    const root = h('div', { class: `row is-${row.kind}`, id: `row-${row.id}` });
    const preview = row.preview && h('output', { class: 'preview', id: `preview-${row.id}`, 'aria-label': t.example });
    const changed = (value) => { draft[key] = value; showExamples(); };
    const commit = async (value) => {
      changed(value);
      const got = row.parse ? row.parse(value) : { value };
      setState(control.input, 'aria-invalid', got.error);
      if (got.error) { tell(row, got.error, 'bad'); return; }
      try {
        if (row.set) await row.set(got.value); else await site.save({ [key]: got.value });
      } catch (error) {
        tell(row, `${t.failed}${error?.message ? ` (${error.message})` : ''}`, 'bad');
        say(t.failed, { bad: true });
        return;
      }
      values[key] = got.value;
      if (row.kind === 'text' || row.kind === 'number') control.fill(got.value);
      tell(row, got.note || '', 'warn');
      changed(got.value);
      sync();
      say(t.saved, { root });
      await row.after?.(got.value);
    };
    const control = CONTROLS[row.kind](row, commit, changed);
    const group = !control.input;
    root.append(
      h('div', { class: 'words' }, h(group ? 'div' : 'label', { class: 'label', id: `label-${row.id}`, for: group ? null : row.id, text: row.label }),
        row.desc && h('p', { id: `desc-${row.id}` }, rich(row.desc))),
      h('div', { class: 'control' }, control.node, h('p', { class: 'note', id: `note-${row.id}`, role: 'status' })),
      row.presets && h('div', { class: 'presets' }, h('span', { text: t.presets }), row.presets.map((text) => h('button', { class: 'code', text, onclick: () => { control.fill(text); commit(text); } }))) || '',
      preview ? h('div', { class: 'example' }, h('span', { 'aria-hidden': 'true', text: t.example }), preview) : '',
    );
    drawn.push({
      row,
      root,
      key,
      refused: () => Boolean(control.input?.hasAttribute('aria-invalid')),
      fill: () => {
        control.fill?.(values[key]);
        changed(values[key]);
        if (control.input?.hasAttribute('aria-invalid')) { setState(control.input, 'aria-invalid', false); tell(row, ''); } // the refused text is gone, so is the reason
      },
      sync: () => {
        const off = Boolean(row.when) && !row.when(values);
        root.classList.toggle('is-off', off);
        root.querySelectorAll('input, button').forEach((x) => { x.disabled = off; });
      },
      example: () => { if (preview) setText(preview, row.preview(draft[key], draft)); },
    });
    return root;
  }
  const showExamples = () => drawn.forEach((x) => x.example());
  const sync = () => drawn.forEach((x) => x.sync());
  const group = ({ title, lead, id, rows = [], node }) => h('section', { class: 'group', id }, title && h('h3', { text: title }), lead && h('p', { class: 'lead' }, rich(lead)), rows.filter(Boolean).map(draw), node);

  // ---------- sections ----------
  /** Where notes go: the one thing on this page worth setting up */
  function destination() {
    const root = h('section', { id: 'destination', class: 'group destination', 'aria-live': 'polite' });
    async function show(focus) {
      const folder = await folderStatus().catch(() => ({ state: 'none', name: '' }));
      const supported = canPickFolder(view) || folder.state !== 'none';
      const note = h('p', { class: 'note bad', id: 'note-saveFolder', role: 'status' });
      const button = (act, main, run) => h('button', { class: `btn ${main ? 'btn-main' : ''}`, 'data-act': act, text: s(act), onclick: run });
      const redraw = async (to) => { await show(to); fillImages(); };
      const choose = async () => {
        try {
          if (!(await pickFolder(view))) return;
          if (!values.saveImages) { await site.save({ saveImages: true }); values.saveImages = true; } // notes in a folder come with their images
          await redraw('change');
          say(t.saved);
        } catch {
          note.textContent = s('pickFailed');
        }
      };
      const buttons = {
        none: () => [button('pick', true, choose)],
        ready: () => [button('change', false, choose), button('forget', false, async () => { await forgetFolder(); await redraw('pick'); say(t.saved); })],
        locked: () => [button('unlock', true, async () => { await unlockFolder().catch(() => false); await redraw('change'); }), button('change', false, choose)],
      };
      const words = !supported ? s('folderUnsupported') : { none: t.noFolderDesc, ready: t.folderReady, locked: s('folderLocked', folder) }[folder.state];
      root.dataset.state = supported ? folder.state : 'unsupported';
      root.replaceChildren(icon('folder', 26), h('div', {},
        h('h3', { text: folder.name || t.noFolder }), h('p', { class: folder.state === 'locked' ? 'warn' : '', text: words }),
        supported && h('div', { class: 'acts' }, buttons[folder.state]()), note));
      folderKind = folder.state === 'none' ? '' : 'folder';
      if (focus) root.querySelector(`[data-act="${focus}"]`)?.focus();
    }
    show().then(() => fillImages());
    return root;
  }
  let folderKind = '';
  const fillImages = () => { const box = doc.getElementById('saveImages'); if (box) box.checked = wantsImages(values.saveImages, { kind: folderKind }); };

  function mcpGroup() {
    const note = (id) => h('p', { class: 'note bad', id: `note-${id}`, role: 'status' });
    const row = (id, label, desc, ...control) => h('div', { class: 'row', id: `row-${id}` },
      h('div', { class: 'words' }, h('label', { class: 'label', for: id, text: label }), h('p', { id: `desc-${id}` }, rich(desc))), h('div', { class: 'control' }, control, note(id)));
    const field = (id, props) => h('input', { id, class: 'field', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': `desc-${id} note-${id}`, ...props });
    const enabled = h('input', { type: 'checkbox', role: 'switch', id: 'mcpEnabled', 'aria-describedby': 'desc-mcpEnabled', onchange: () => showMore() });
    const more = h('div', { id: 'mcp-more', hidden: true },
      h('div', { id: 'mcp-status-banner', class: 'link-state', 'data-state': 'disabled' },
        h('div', { role: 'status' }, h('b', { id: 'mcp-status-title' }), h('span', { id: 'mcp-status-desc' })), h('button', { id: 'mcp-reconnect-btn', class: 'btn btn-small', text: t.reconnect })),
      h('div', { id: 'mcp-pairing', class: 'pairing hidden', role: 'status' }),
      row('mcpToken', t.token, t.tokenDesc, h('div', { class: 'acts' }, field('mcpToken', { type: 'text', maxlength: 128, class: 'field code' }),
        h('button', { id: 'mcp-copy-token', class: 'btn btn-small', text: t.copy }), h('button', { id: 'mcp-regen-token', class: 'btn btn-small', text: t.regen }))),
      h('div', { id: 'mcp-config-card', class: 'row is-node' },
        h('div', { class: 'words' }, h('div', { class: 'label', text: t.config }), h('p', { text: t.configDesc })), h('div', { class: 'control' }, h('button', { id: 'mcp-copy-config', class: 'btn', text: t.copyConfig })),
        h('pre', { class: 'preview', tabindex: 0 }, h('code', { id: 'mcp-config-json' }))),
      row('mcpVaultSubdir', t.subdir, t.subdirDesc, field('mcpVaultSubdir', { type: 'text', placeholder: site.mcp.example })),
      row('mcpPort', t.port, put(t.portDesc, site.mcp), h('span', { class: 'number' }, field('mcpPort', { type: 'number', min: 1024, max: 65535, inputmode: 'numeric' }))));
    const showMore = () => { more.hidden = !enabled.checked; };
    const root = h('section', { class: 'group', id: 'mcp' }, h('div', { class: 'row is-switch' },
      h('div', { class: 'words' }, h('label', { class: 'label', for: 'mcpEnabled', text: t.mcp }), h('p', { id: 'desc-mcpEnabled', text: t.mcpDesc })), h('div', { class: 'control' }, enabled)), more);
    return { root, showMore };
  }

  function connect(showMore) {
    mcp?.dispose();
    mcp = createMcpSettingsController({
      doc,
      lang: () => doc.documentElement.lang,
      send: site.mcp.send,
      messages: () => ({ portErr: put(t.portErr, site.mcp), subdirErr: t.subdirErr, tokenErr: t.tokenErr }),
      onSaved: () => say(t.saved),
      onSaveFailed: () => say(t.failed, { bad: true }),
      onCopied: () => say(t.copied),
      onCopyFailed: () => say(t.copyFailed, { bad: true }),
    });
    mcp.bind();
    mcp.load().then(showMore, () => {});
  }

  function sections(more) {
    const own = site.own({ say, tell, lang: doc.documentElement.lang === 'en' ? 'en' : 'zh', outLink: (href, text) => outLink(href, text, t.newTab), redraw: render });
    const { filename, about } = site;
    const base = {
      save: [
        { node: destination() },
        { rows: [
          { id: 'saveImages', kind: 'switch', label: s('images'), desc: s('imagesDesc') },
          {
            id: 'filenameTemplate', kind: 'text', label: t.filename, desc: put(t.filenameDesc, { vars: filename.vars.map((x) => `\`{${x}}\``).join(' ') }), presets: filename.presets, preview: (raw) => filename.render(String(raw || '').trim() || filename.fallback),
            parse(raw) {
              const { error, template } = filename.normalize(String(raw).trim() || filename.fallback);
              return error ? { error: error === 'slash' ? t.filenameSlash : t.filenameLong } : { value: template };
            },
          },
        ] },
        { title: t.vaultGroup, rows: [
          { id: 'obsidianVault', kind: 'text', label: s('vault'), desc: s('vaultDesc'), placeholder: 'My Vault', parse: (raw) => ({ value: raw.trim() }) },
          { id: 'obsidianFolder', kind: 'text', label: s('vaultFolder'), desc: s('vaultFolderDesc', { example: site.vaultExample }), placeholder: site.vaultExample, parse: (raw) => ({ value: raw.trim() }) },
        ] },
      ],
      format: [{ rows: [
        { id: 'customTags', kind: 'text', label: t.tags, desc: t.tagsDesc, placeholder: 'reading, AI', parse: (raw) => ({ value: raw.trim() }) },
        { id: 'frontMatterStyle', kind: 'choice', label: t.properties, desc: t.propertiesDesc, options: [['standard', t.standard], ['obsidian', t.obsidian]], preview: (_raw, all) => site.frontMatter(all) },
        'appendBibtex' in values && { id: 'appendBibtex', kind: 'switch', label: t.bibtex, desc: t.bibtexDesc },
      ] }],
      page: [{ rows: [
        { id: 'language', kind: 'choice', label: t.language, options: [['auto', t.browser], ['zh', '中文'], ['en', 'English']], after: render },
        { id: 'themePreference', kind: 'choice', label: t.theme, options: [['auto', t.system], ['light', t.light], ['dark', t.dark]], after: site.applyTheme },
      ] }],
      advanced: [{ node: more }],
      about: [{ rows: [{ id: 'open-guide', kind: 'button', label: t.guide, desc: t.guideDesc, button: t.guideOpen, run: () => chrome.tabs.create({ url: chrome.runtime.getURL(site.guide) }) }] }],
    };
    const last = {
      advanced: [{ rows: [{
        id: 'reset-settings', kind: 'button', label: t.reset, desc: t.resetDesc, button: t.resetDo,
        async run() {
          if (!(await ask({ title: t.resetAsk, text: t.resetDesc, yes: t.resetDo, no: t.cancel }))) return;
          await site.reset();
          await render();
          say(t.resetDone);
        },
      }] }],
      about: [{ node: h('div', { class: 'links' },
        about.privacy && h('p', { class: 'lines', text: about.privacy }),
        h('p', {}, outLink(about.repo, t.source, t.newTab), outLink(`${about.repo}/issues`, t.issues, t.newTab), outLink(`${about.repo}/blob/main/PRIVACY.md`, t.privacy, t.newTab), outLink(`${about.repo}/blob/main/CHANGELOG.md`, t.changelog, t.newTab)),
        h('p', {}, h('span', { text: t.series }), Object.entries(SERIES).filter(([brand]) => brand !== site.brand).map(([, [text, href]]) => outLink(href, text, t.newTab))),
        h('p', { text: `${name} v${chrome.runtime.getManifest().version} · © 2025–2026 SimonSun` })) }],
    };
    return ['save', 'format', 'page', 'pdf', 'advanced', 'about'].filter((id) => base[id] || own[id]).map((id) => {
      const mine = own[id] || {};
      return { id, title: t[id], lead: mine.lead ?? t[`${id}Lead`], groups: [mine.first && { rows: mine.first }, ...(base[id] || []), mine.rows && { rows: mine.rows }, ...(mine.groups || []), ...(last[id] || [])].filter(Boolean) };
    });
  }

  // ---------- moving between sections ----------
  function open(id, { push = true } = {}) {
    current = id;
    doc.querySelectorAll('[data-tab]').forEach((tab) => {
      const on = tab.dataset.tab === id;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    doc.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== id;
      panel.classList.toggle('is-active', !panel.hidden);
    });
    if (push) view.history.replaceState(null, '', `#${id}`);
    if (id === 'advanced') mcp?.refresh();
  }

  /** The address can name a section, an old section, or a field to jump to */
  function fromHash() {
    const hash = view.location.hash.slice(1);
    const id = OLD_SECTIONS[hash] || hash;
    if (doc.querySelector(`[data-panel="${CSS.escape(id)}"]`)) { open(id, { push: false }); return; }
    const field = id ? doc.getElementById(id) : null;
    const panel = field?.closest('[data-panel]');
    open(panel?.dataset.panel || 'save', { push: false });
    if (!panel) return;
    field.scrollIntoView({ block: 'center' });
    field.focus();
  }

  function onKey(event) {
    const tabs = [...doc.querySelectorAll('[data-tab]')];
    const at = tabs.indexOf(event.target);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    open(next.dataset.tab);
    next.focus();
  }

  // ---------- the whole page ----------
  async function render() {
    const [lang, stored] = await Promise.all([site.lang(), site.values()]);
    values = stored;
    draft = { ...stored };
    t = lang === 'zh' ? TEXT.zh : TEXT.en;
    s = saveText(lang);
    drawn = [];
    doc.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    doc.title = `${name} · ${t.settings}`;
    site.applyTheme(values.themePreference);
    const { activeElement: was } = doc;
    const back = was?.id ? `#${CSS.escape(was.id)}` : was?.name ? `[name="${was.name}"][value="${was.value}"]` : '';
    const { root: more, showMore } = mcpGroup();
    const all = sections(more);
    idle();
    doc.body.replaceChildren(h('div', { class: 'shell' },
      h('header', { class: 'side' },
        h('div', { class: 'brand' }, h('img', { src: site.icon, alt: '', width: 28, height: 28 }), h('h1', {}, name, h('small', { text: `${t.settings} · v${chrome.runtime.getManifest().version}` }))),
        h('nav', { role: 'tablist', 'aria-label': t.sections, 'aria-orientation': 'vertical', onkeydown: onKey }, all.map((x) => h('button', { role: 'tab', id: `tab-${x.id}`, 'data-tab': x.id, 'aria-controls': `panel-${x.id}`, text: x.title, onclick: () => open(x.id) }))),
        state),
      h('main', {}, all.map((x) => h('section', { role: 'tabpanel', id: `panel-${x.id}`, 'data-panel': x.id, 'aria-labelledby': `tab-${x.id}` },
        h('h2', { text: x.title }), x.lead && h('p', { class: 'lead', text: x.lead }), x.groups.map(group)))),
      live));
    drawn.forEach((x) => x.fill());
    sync();
    connect(showMore);
    open(current, { push: false });
    if (back) doc.querySelector(back)?.focus();
  }

  await render();
  fromHash();
  view.addEventListener('hashchange', fromHash);
  saveFieldsOnLeave(doc);
  // changed somewhere else (the popup, "hide this button" on a page): show what is stored now
  chrome.storage.onChanged.addListener(async (_changes, area) => {
    if (area !== 'sync') return;
    const before = values;
    values = await site.values();
    draft = { ...values };
    // a field being typed in, or one whose text was just refused, keeps what the user wrote
    drawn.forEach((x) => { if (!x.root.contains(doc.activeElement) && !(x.refused() && before[x.key] === values[x.key])) x.fill(); });
    fillImages();
    sync();
  });
  return { render, say };
}

const TEXT_FIELD = 'input:not([type="checkbox"]):not([type="radio"]), textarea';

/**
 * Text fields save on `change`, which browsers skip when the tab is closed while the cursor is still in the field.
 * Fire it for them: right after a paste (an API key is complete by then), and when the page is hidden or closed.
 */
export function saveFieldsOnLeave(doc = document) {
  let unsaved = null;
  const commit = () => {
    const field = unsaved;
    unsaved = null;
    field?.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  };
  doc.addEventListener('input', (event) => {
    if (!event.target.matches?.(TEXT_FIELD)) return;
    unsaved = event.target;
    // A space at either end means more is coming ("My " before "Vault"); saving would trim it out of the field
    if (event.inputType === 'insertFromPaste' && unsaved.value === unsaved.value.trim()) commit();
  });
  doc.addEventListener('change', (event) => { if (event.target === unsaved) unsaved = null; }, true);
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') commit(); });
}
