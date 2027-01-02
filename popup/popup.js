/** 弹窗：知乎这边的事——认页面、向页面要正文、选条数、暂停和继续。界面和保存流程在共用的 popup-app.js */
import { itemLimit } from '../lib/answer-limit.js';
import { askToRead, isCanceled } from '../lib/cancel.js';
import { createLogger } from '../lib/logger.js';
import { applyThemePreference, estimateMarkdownStats } from '../lib/export-options.js';
import { ExportFailure } from '../lib/failure-text.js';
import { uiLanguage } from '../lib/locale.js';
import { checkUrlType } from '../lib/page-detector.js';
import { askKind, isEntry } from '../lib/note-kind.js';
import { msg } from '../lib/page-i18n.js';
import { startPopup } from '../lib/popup-app.js';
import { saveErrorText, saveText } from '../lib/save-panel.js';
import { loadSyncSettings } from '../lib/settings.js';
import { createLimitRow } from './limit-row.js';
import { failure, imagesText, partialFix, partialHint, partialText, pausedText, readingText, scopeText, truncatedText } from './popup-text.js';

const Logger = createLogger('[Zhihu-MD Popup]');
const RETRY_DELAY_MS = 500;

const LABELS = {
  column: ['popLabelColumn', '专栏文章'],
  answer: ['popLabelAnswer', '回答'],
  question: ['popLabelQuestion', '问题'],
  pin: ['popLabelPin', '想法'],
  collection: ['popLabelCollection', '收藏夹'],
  'column-list': ['popLabelColumnList', '文章列表'],
  home: ['popLabelHome', '首页推荐'],
  follow: ['popLabelFollow', '关注动态'],
  hot: ['popLabelHot', '热榜'],
};
const PLAIN = new Set(['pin', 'hot']); // 没有章节可挑
const WITH_IMAGES = new Set(['column', 'answer', 'question', 'pin', 'collection', 'column-list']);
const WITH_COMMENTS = new Set(['column', 'answer', 'pin']);
const LISTS = new Set(['collection', 'column-list']); // 能按篇拆分、只导新增、暂停
const TOGETHER = new Set(['column', 'answer', 'question', 'pin']); // 能几篇一起问
const FEEDS = new Set(['home', 'follow']); // 条数按设置里的来
const COUNTED = new Set(['question', ...LISTS]);

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** 内容脚本可能还没就绪，连不上时再等两次 */
async function askPage(tabId, message) {
  for (let left = 2; ; left -= 1) {
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (error) {
      if (!left || !error.message?.includes('Could not establish connection')) throw error;
      await sleep(RETRY_DELAY_MS);
    }
  }
}

const limit = createLimitRow();
let pausing = false;
let scope = () => {};

const settingToggle = (id, key, label, title, on, changed) => ({
  id, label, title, on, changed,
  get: async () => Boolean((await loadSyncSettings({ [key]: false }))[key]),
  set: (value) => chrome.storage.sync.set({ [key]: value }),
});
const isList = ({ type }) => LISTS.has(type);

/** 收藏夹、专栏停在半路：主按钮变成「继续」，也可以先存一部分或重来 */
function paused(result, app) {
  pausing = false;
  if (result.limit) limit.value = result.limit; // 继续时按暂停前选的条数，不是设置里的默认值
  const [title, hint] = pausedText(result);
  return {
    ok: false, code: 'paused', tone: 'warn', title, hint, retry: () => app.main(), retryLabel: msg('popResume', '继续'),
    actions: [
      result.done > 0 && { id: 'finish', label: msg('popSaveSoFar', '先存这 $1 条', result.done), run: () => app.main({}, { finish: true }) },
      { id: 'restart', label: msg('popRestart', '重新开始'), run: () => app.main({}, { restart: true }) },
    ].filter(Boolean),
  };
}

function outcome(res, app) {
  pausing = false;
  if (res?.success) {
    const images = imagesText(res.failedImages, res.keptImages);
    if (res.partial) return { ok: true, tone: 'warn', lost: true, title: partialText(res.partial), filename: res.filename, downloadId: res.downloadId, notes: [partialHint(res.partial), images].filter(Boolean), actions: [partialFix(res.partial).link].filter(Boolean) };
    return {
      ok: true, filename: res.filename, downloadId: res.downloadId, tone: res.failedImages || res.truncated ? 'warn' : 'good',
      lost: Boolean(res.failedImages || res.truncated?.reason === 'timeout'), // 到了条数上限的，再存也还是这么多
      notes: [
        images,
        res.truncated && truncatedText(res.truncated),
        res.incremental && msg('popIncrementalNote', '新增 $1 条，已跳过 $2 条导出过的', res.incremental.added || 0, res.incremental.skipped || 0),
      ].filter(Boolean),
    };
  }
  if (res?.code === 'paused') return paused(res, app);
  if (saveErrorText(uiLanguage(), res?.code)) return { ok: false, code: res.code, folder: res.folder };
  const failed = failure({ reason: res?.code, message: res?.error });
  // 没有新增不是故障
  return { ok: false, ...failed, ...(failed.code === 'no_new_items' ? { tone: 'warn', retry: false } : {}) };
}

async function main() {
  const lang = /^zh/i.test(uiLanguage()) ? 'zh' : 'en';
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  applyThemePreference((await loadSyncSettings({ themePreference: 'auto' })).themePreference);
  const s = saveText(lang);
  const nothing = { kind: 'none', title: msg('popUnsupportedTitle', '这个页面不支持导出'), text: msg('popUnsupportedDesc', '请打开知乎的问题、回答、专栏文章、想法、收藏夹、首页、关注或热榜页') };

  await startPopup({
    app: 'zhihu-md',
    name: 'Zhihu to Markdown',
    icon: '../icons/icon48.png',
    lang,
    command: 'export-page',
    pages: { settings: 'options/options.html', save: 'options/options.html#save', mcp: 'options/options.html#mcp', preview: 'preview/preview.html' },
    mcpMessage: { action: 'mcpGetStatus' },
    async obsidian() {
      const { obsidianVault, obsidianFolder } = await loadSyncSettings({ obsidianVault: '', obsidianFolder: '' });
      return { vault: obsidianVault, folder: obsidianFolder };
    },
    words: (markdown) => estimateMarkdownStats(markdown).words,
    images: {
      get: async () => (await loadSyncSettings({ downloadImages: null })).downloadImages,
      set: (on) => chrome.storage.sync.set({ downloadImages: on }),
    },
    toggles: [
      settingToggle('comments', 'includeComments', msg('popQuickComments', '附带热评'), msg('popQuickCommentsTitle', '在文末附上热门评论'), ({ type }) => WITH_COMMENTS.has(type)),
      settingToggle('new-only', 'incrementalSync', msg('popQuickIncremental', '只导新增'), msg('popQuickIncrementalTitle', '只导出上次之后新增的条目'), isList, (on) => limit.setOnlyNew(on)),
      settingToggle('split', 'splitCollectionExport', msg('popQuickSplit', '按篇拆分'), '', isList),
      {
        id: 'obsidian', label: s('properties'), brief: s('propertiesBrief'), title: s('propertiesTitle'),
        get: async () => (await loadSyncSettings({ frontMatterStyle: 'standard' })).frontMatterStyle === 'obsidian',
        set: (on) => chrome.storage.sync.set({ frontMatterStyle: on ? 'obsidian' : 'standard' }),
      },
    ],
    askKind: ({ type }) => askKind(type),
    isEntry,
    /** 首页、热榜和收藏夹是一长串，不和别的合在一起；同一问题下的两个回答标题一样，要带上作者 */
    async sibling(tab) {
      const { isZhihu, pageType } = checkUrlType(tab?.url);
      if (!isZhihu || !TOGETHER.has(pageType)) return null;
      const info = await chrome.tabs.sendMessage(tab.id, { action: 'getArticleInfo' }).catch(() => null); // 还没醒的标签页先用它自己的标题
      const { title, author } = (info?.success && info.data) || {};
      const { pathname } = new URL(tab.url);
      return { key: pathname.replace(/\/+$/, ''), title: title || String(tab.title || '').replace(/^\(\d[^)]*\)\s*/, '').replace(/ - 知乎$/, ''), by: pageType === 'question' ? '' : author, what: msg(...LABELS[pageType]) };
    },
    async detect(tab) {
      limit.close();
      const found = tab?.url && checkUrlType(tab.url);
      const type = found?.isZhihu && found.pageType;
      if (!type) return nothing;
      try {
        const res = await askPage(tab.id, { action: 'getArticleInfo' });
        if (!res?.success) throw new ExportFailure(res);
        const { title, author, answerCount } = res.data;
        if (COUNTED.has(type)) limit.open(type, answerCount, (message) => askPage(tab.id, message)).catch(() => {});
        if (FEEDS.has(type)) loadSyncSettings({ maxAnswerCount: 20 }).then((x) => scope(scopeText({ limit: itemLimit(x.maxAnswerCount) }))).catch(() => {});
        return { kind: 'note', type, title: title || msg('popNoTitle', '（无标题）'), facts: [[author, msg(...LABELS[type])]], images: WITH_IMAGES.has(type), plain: PLAIN.has(type), openMore: LISTS.has(type) };
      } catch (error) {
        Logger.warn('getArticleInfo failed:', error);
        const now = await chrome.tabs.get(tab.id).catch(() => tab);
        // 页面还在加载：不给刷新按钮，加载完自己重新认
        if (now.status === 'loading') return { kind: 'none', type, title: msg('popLoadingInfo', '页面还在加载，加载完即可导出'), wait: true };
        const { code, title, hint } = failure(error);
        return { kind: 'none', type, title, text: hint, ...(code === 'not_found' ? { actions: [{ id: 'home', label: msg('popMissingHome', '去知乎首页搜索'), href: 'https://www.zhihu.com/' }] } : { code, refresh: true }) }; // 删掉的页面，刷新也不会有
      }
    },
    controls: (app) => { limit.onChange(app.scope); scope = app.scope; return limit.root; },
    hasControls: ({ type }) => COUNTED.has(type),
    async save(target, options, app) {
      pausing = false;
      return outcome(await chrome.runtime.sendMessage({
        action: 'exportPage', tabId: app.tab.id, url: app.tab.url, title: app.page.title, target,
        options: { ...options, ...(limit.value ? { limit: limit.value } : {}) },
      }), app);
    },
    async read(app) {
      try {
        const res = await askToRead((message) => askPage(app.tab.id, message), { action: 'exportMarkdown', downloadImages: false, ...(!app.other && limit.value ? { options: { maxAnswerCount: limit.value } } : {}) }, app.signal);
        if (!res?.success) throw new ExportFailure(res);
        const { content, filename, partial } = res.data;
        return { ok: true, markdown: content || '', filename, notes: partial ? [partialText(partial), partialHint(partial)] : [], fix: partial && partialFix(partial) };
      } catch (error) {
        if (isCanceled(error)) throw error;
        Logger.warn('exportMarkdown failed:', error);
        return { ok: false, ...failure(error, 'copy') };
      }
    },
    fromJob: (job, app) => outcome(job.state === 'done' ? { ...job.result, success: true } : job.state === 'paused' ? { code: 'paused', ...job.result } : { ...job.error, error: job.error.message }, app),
    progress(progress, app) {
      if (progress.stage !== 'items') return null; // 取完条目后的存图、写文件不能暂停
      if (progress.limit || progress.total) limit.value = progress.limit || progress.total; // 弹窗重开时显示这次选的条数，不是设置里的默认值
      return {
        label: readingText(progress),
        value: progress.total ? progress.done / progress.total : null,
        say: msg('popExporting', '正在导出…'),
        actions: LISTS.has(app.type) ? [{
          id: 'pause', label: pausing ? msg('popPausing', '正在暂停…') : msg('popPause', '暂停'), busy: pausing,
          run() {
            pausing = true;
            app.show({ running: { ...app.state.running, actions: [{ id: 'pause', label: msg('popPausing', '正在暂停…'), busy: true }] } });
            chrome.runtime.sendMessage({ action: 'pauseExport', url: app.tab.url }).catch(() => {});
          },
        }] : [],
      };
    },
    /** 复制和提问时没有导出记录可看，直接听页面脚本报的条数 */
    steps(app, tell) {
      const { id } = app.tab;
      const hear = (message, sender) => {
        if (message?.action !== 'exportProgress' || sender?.tab?.id !== id || !message.progress) return;
        const label = readingText(message.progress);
        tell({ label, short: label, say: msg('popExporting', '正在导出…'), value: message.progress.total ? message.progress.done / message.progress.total : null });
      };
      chrome.runtime.onMessage.addListener(hear);
      return () => chrome.runtime.onMessage.removeListener(hear);
    },
    previewParams: () => (limit.value ? { limit: limit.value } : {}),
  });
}

main().catch((error) => Logger.error('popup failed:', error));
