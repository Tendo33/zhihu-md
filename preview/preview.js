// 先看再存：弹窗里点「先看内容，挑章节」打开；正文向原来的知乎页面要，和「复制 Markdown」是同一份
import { applyThemePreference, estimateMarkdownStats, formatTokenCount } from '../lib/export-options.js';
import { ballFailureText } from '../lib/ball-text.js';
import { applyImageResults } from '../lib/image-pack.js';
import { loadLocale, uiLanguage } from '../lib/locale.js';
import { createNoteRenderer } from '../lib/note-render.js';
import { previewSource, renderPreview } from '../lib/preview-page.js';
import { saveTarget, saveText, wantsImages } from '../lib/save-panel.js';
import { loadSyncSettings } from '../lib/settings.js';

/** 多回答、收藏夹、专栏：每条内容自成一段，正文里的标题不会把它截断 */
const isEntry = (body) => /^\s*(\*\*链接\*\*.*\n)?\*\*作者\*\*/.test(body);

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
    render: createNoteRenderer(),
    countTokens: (text) => estimateMarkdownStats(text).estimatedTokens,
    formatTokens: formatTokenCount,
    isEntry,
    async load() {
      const { id, query } = await previewSource();
      const limit = Number(query.get('limit'));
      const res = await chrome.tabs.sendMessage(id, { action: 'exportMarkdown', downloadImages: true, options: limit ? { maxAnswerCount: limit } : {} }).catch((error) => ({ error: error.message }));
      if (!res?.success) throw new Error(ballFailureText(res, 'export'));
      page = res.data;
      const { images = [] } = page;
      return { markdown: applyImageResults(page.content, images, images.map(() => ({ ok: false, kept: true })), page.imageDir).content, filename: page.filename };
    },
    async target() {
      const [res, { obsidianVault, obsidianFolder }] = await Promise.all([chrome.runtime.sendMessage({ action: 'mcpGetStatus' }).catch(() => null), loadSyncSettings({ obsidianVault: '', obsidianFolder: '' })]);
      return { ...await saveTarget({ mcpStatus: res?.status, obsidianVault }), vault: obsidianVault, folder: obsidianFolder };
    },
    async save(pick, kind) {
      const { downloadImages } = await loadSyncSettings({ downloadImages: null });
      const content = pick(page.content);
      const { images = [], filename, imageDir, title } = page;
      const note = { content, filename, imageDir, title, images: images.filter((image) => content.includes(image.filename)), saveImages: wantsImages(downloadImages, { kind }) };
      const res = await chrome.runtime.sendMessage({ action: 'saveNote', note, target: kind });
      if (!res?.success) throw Object.assign(new Error(res?.error), { code: res?.code, folder: res?.folder });
      return { path: res.filename, note: res.failedImages ? saveText(lang)('imagesFailed', { failed: res.failedImages }) : '' };
    },
  });
}

main();
