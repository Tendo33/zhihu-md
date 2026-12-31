// 先看再存：弹窗里点「先看内容，挑章节」打开；内容由后台读取，和「导出 Markdown」走同一条路
import { applyThemePreference, estimateMarkdownStats, formatTokenCount } from '../lib/export-options.js';
import { ballFailureText, partialHint } from '../lib/ball-text.js';
import { PARTIAL_KEY } from '../lib/partial-export.js';
import { applyImageResults } from '../lib/image-pack.js';
import { loadLocale, uiLanguage } from '../lib/locale.js';
import { createNoteRenderer } from '../lib/note-render.js';
import { msg } from '../lib/page-i18n.js';
import { sentence } from '../lib/ui-dom.js';
import { previewSource, previewText, renderPreview } from '../lib/preview-page.js';
import { saveTarget, saveText, wantsImages } from '../lib/save-panel.js';
import { loadSyncSettings } from '../lib/settings.js';
import { savedKeys } from '../lib/sync-ledger.js';

/** 多回答、收藏夹、专栏：每条内容自成一段，正文里的标题不会把它截断 */
const isEntry = (body) => /^\s*(\*\*链接\*\*.*\n)?\*\*作者\*\*/.test(body);

/** 少存了几条，文首写的条数也跟着改 */
const recount = (text, entries) => text
  .replace(/^((?:answer_|item_)?count: )\d+$/m, `$1${entries}`)
  .replace(/^(> 共导出 |> 新增 )\d+( 条)/m, `$1${entries}$2`);

async function main() {
  const [{ themePreference }] = await Promise.all([loadSyncSettings({ themePreference: 'auto' }), loadLocale()]);
  const lang = uiLanguage();
  applyThemePreference(themePreference);
  document.documentElement.lang = lang;
  let page; // 页面给的导出结果；content 里是本地图片路径
  await renderPreview({
    root: document.getElementById('preview'),
    lang,
    icon: '../icons/icon128.png',
    kind: 'post',
    render: createNoteRenderer(),
    countTokens: (text) => estimateMarkdownStats(text).estimatedTokens,
    formatTokens: formatTokenCount,
    isEntry,
    recount,
    async load(progress) {
      const { id, query } = await previewSource();
      const limit = Number(query.get('limit'));
      const listen = (message) => { if (message?.action === 'readNoteProgress' && message.tabId === id) progress(message.progress); };
      chrome.runtime.onMessage.addListener(listen);
      const res = await chrome.runtime.sendMessage({ action: 'readNote', tabId: id, url: query.get('url'), options: limit ? { limit } : {} })
        .catch((error) => ({ error: error.message })).finally(() => chrome.runtime.onMessage.removeListener(listen));
      if (!res?.success) throw new Error(ballFailureText(res, 'export'));
      page = res.data;
      const { images = [], partial, truncated, title, filename } = page;
      const { splitCollectionExport } = await loadSyncSettings({ splitCollectionExport: false });
      const t = previewText(lang);
      const isList = ['collection', 'column-list'].includes(page.type); // 'column' 是单篇专栏文章
      return {
        markdown: applyImageResults(page.content, images, images.map(() => ({ ok: false, kept: true })), page.imageDir).content,
        filename,
        title,
        kind: isList ? 'list' : page.type === 'question' ? 'answers' : 'post',
        scope: !partial && truncated?.total > truncated?.exported ? t('scope', { n: truncated.exported, total: truncated.total }) : '',
        warning: [
          PARTIAL_KEY[partial?.reason] && `${sentence(partialHint(partial)).title}${lang === 'zh' ? '。' : '.'}`,
          partial && t('partial', { n: partial.exported, total: partial.total }),
          splitCollectionExport && isList && msg('pvNoSplit', '预览里会存成一篇。要按篇拆分，请从弹窗导出。'),
        ].filter(Boolean).join(' '),
      };
    },
    async target() {
      const [res, { obsidianVault, obsidianFolder }] = await Promise.all([chrome.runtime.sendMessage({ action: 'mcpGetStatus' }).catch(() => null), loadSyncSettings({ obsidianVault: '', obsidianFolder: '' })]);
      return { ...await saveTarget({ mcpStatus: res?.status, obsidianVault }), vault: obsidianVault, folder: obsidianFolder };
    },
    async save(pick, kind, _shown, entries) {
      const { downloadImages } = await loadSyncSettings({ downloadImages: null });
      const content = pick(page.content);
      const { images = [], filename, imageDir, title, syncCommit } = page;
      const saved = syncCommit && { ...syncCommit, keys: savedKeys(syncCommit.keys, entries, content === page.content) };
      const note = { content, filename, imageDir, title, syncCommit: saved, images: images.filter((image) => content.includes(image.filename)), saveImages: wantsImages(downloadImages, { kind }) };
      const res = await chrome.runtime.sendMessage({ action: 'saveNote', note, target: kind });
      if (!res?.success) throw Object.assign(new Error(res?.error), { code: res?.code, folder: res?.folder });
      return { path: res.filename, note: res.failedImages ? saveText(lang)('imagesFailed', { failed: res.failedImages }) : '' };
    },
  });
}

main();
