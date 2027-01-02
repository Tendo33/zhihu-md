/**
 * 知乎页面上的悬浮球：点一下导出，右键复制，可以拖动。
 * 按钮和结果卡片的样子、拖动、贴边都在共用的 lib/page-ui.js；这里只管导出什么、说什么。
 */

import { ArticleExporter } from './exporters/article.js';
import { FeedExporter } from './exporters/feed.js';
import { HotExporter } from './exporters/hot.js';
import { QuestionExporter } from './exporters/question.js';
import { PinExporter } from './exporters/pin.js';
import { CollectionExporter } from './exporters/collection.js';
import { PageDetector } from './detector.js';
import { itemLimit } from '../../lib/answer-limit.js';
import { CANCEL_EXPORT, canceledError, isCanceled, orStopped } from '../../lib/cancel.js';
import { copyText, copyTextLater } from '../../lib/clipboard.js';
import { elementToMarkdown, selectionToMarkdown } from './selection-md.js';
import { findAuthorName } from './zhihu-dom.js';
import { t, tn } from '../../lib/content-i18n.js';
import { ballFailureText, ballImageText, partialFix, partialHint, readingText, scopeText } from '../../lib/ball-text.js';
import { uiLanguage } from '../../lib/locale.js';
import { askKind, isEntry } from '../../lib/note-kind.js';
import { createPageAsk } from '../../lib/page-ask.js';
import { mountPageButton, pageText } from '../../lib/page-ui.js';
import { isSavePending, saveText } from '../../lib/save-panel.js';
import { loadSyncSettings } from '../../lib/settings.js';
import { sentence } from '../../lib/ui-dom.js';

export const BALL_HOST_ID = 'zhihu-md-ball-host';

/** 选中的这段在哪条回答、哪篇文章里：直接取页面上这一条，不用把整页的回答都取一遍 */
export function aroundSelection({ node }) {
  const body = node?.closest('.RichText');
  if (!body) return { title: ArticleExporter.getTitle(PageDetector.detectPageType()) || document.title }; // 跨了几条回答，或者选在正文外面
  const item = body.closest('.AnswerItem, .ArticleItem, .PinItem, .ContentItem, .Post-Main, .Post-content') || body;
  const name = item.querySelector('.ContentItem-title, .Post-Title')?.textContent.trim() || ArticleExporter.getTitle(PageDetector.detectPageType()) || document.title;
  const link = item.querySelector('.ContentItem-time a[href], .ContentItem-title a[href]')?.href.replace(/^http:/, 'https:');
  return { title: name, by: findAuthorName(item), ...(link && { url: link }), section: { whole: true, text: elementToMarkdown(body) } };
}
/** 要一页页往下取的页面：等得久，先说在加载内容 */
const LONG_PAGES = ['question', 'home', 'follow', 'collection', 'column-list'];
/** 没存成但不是故障：没有新内容、用户自己停的、还在等选位置 */
/** 取到了多少，知道总数时是 0 到 1 */
const share = ({ done, total }) => (total ? Math.min(1, done / total) : undefined);
const CALM = ['no_new_items', 'paused', 'download_pending'];

export const FloatingBall = {
  ui: null,
  /** 用户在设置或球上选的；关掉以后只剩结果卡片，快捷键和右键菜单仍然有反馈 */
  wanted: true,
  /** 正在经后台保存；复制不走后台，不会等保存窗口 */
  exporting: false,

  mount() {
    const lang = uiLanguage();
    if (this.ui?.host.isConnected) return this.ui;
    this.ui?.remove();
    this.ui = mountPageButton({
      id: BALL_HOST_ID,
      brand: 'zhihu',
      lang,
      onSave: () => this.save(),
      onCopy: () => this.copyPage(),
      ask: this.asker(),
      onHide: () => chrome.storage.sync.set({ showFloatingBall: false }),
      onShow: () => chrome.storage.sync.set({ showFloatingBall: true }),
      place: {
        load: async () => (await chrome.storage.local.get('floatingBallPosition')).floatingBallPosition,
        save: (floatingBallPosition) => chrome.storage.local.set({ floatingBallPosition }),
      },
    });
    this.ui.setHidden(!this.wanted || !PageDetector.isValidArticlePage()); // 别的页面只说结果，不放球
    return this.ui;
  },

  /** 设置里开关了悬浮球 */
  setWanted(on) {
    this.wanted = on;
    if (on) this.init(); else this.ui?.setHidden(true);
  },

  working(title, cancel, progress, rest) {
    this.mount().show({ tone: 'working', title, cancel, progress, rest });
  },
  canceled(what) {
    this.mount().show({ tone: 'info', title: saveText(uiLanguage())(what) });
  },
  succeeded(title, text = '', more = '') {
    this.mount().show({ tone: 'good', title, text, more });
  },
  failed(error, action, retry) {
    const { title, hint } = sentence(ballFailureText(error, action));
    const reason = error?.reason;
    const calm = CALM.includes(reason);
    this.mount().show({
      tone: isSavePending(reason) ? 'info' : calm ? 'warn' : 'bad', title, text: hint, stay: true,
      actions: retry && !calm && reason !== 'needs_refresh' ? [{ label: pageText(uiLanguage()).retry, run: retry }] : [],
    });
  },

  /** 后台在等用户选保存位置；弹窗发起的导出不在球上显示 */
  showSaving() {
    if (this.exporting) this.working(saveText(uiLanguage())('saving_progress'));
  },

  /** 后台报来取到第几条；存图和等选位置时已经不是这句 */
  showReading(progress) {
    if (this.exporting && progress) this.working(readingText(progress), this.cancelExport, share(progress), progress.rest);
  },
  cancelExport() { chrome.runtime.sendMessage({ action: CANCEL_EXPORT }).catch(() => {}); },

  /** 点球、快捷键：后台回头向本页取内容再保存；设了笔记文件夹就存进去，否则下载 */
  async save() {
    if (this.mount().busy) return;
    const page = PageDetector.detectPageType();
    this.working(t(page === 'hot' ? 'ballExportingHot' : LONG_PAGES.includes(page) ? 'ballLoadingContent' : 'ballExporting'), this.cancelExport);
    this.exporting = true;
    try {
      const res = await chrome.runtime.sendMessage({ action: 'exportPage' });
      if (!res?.success) throw Object.assign(new Error(res?.error || ''), { reason: res?.code, cause: res?.reason, done: res?.done, folder: res?.folder });
      const { partial, truncated, filename = '', failedImages = 0, keptImages = 0 } = res;
      const images = ballImageText(failedImages, keptImages);
      if (partial) {
        const { exported, total } = partial;
        const { title, hint } = sentence(t('ballPartial', exported, total, total - exported));
        this.ui.show({ tone: 'warn', title, text: `${hint}${t('ballReasonSep')}${partialHint(partial)}`, more: [filename, images].filter(Boolean).join(' · '), stay: true, actions: [{ label: t('partialAgain'), main: true, run: () => { this.save(); } }] });
      } else {
        this.succeeded(truncated ? tn('ballTruncated', truncated.exported) : t('ballExported'), filename, images);
      }
    } catch (error) {
      if (error.reason === 'canceled') this.canceled('canceled');
      else this.failed(error, 'export', () => this.save());
    } finally {
      this.exporting = false;
    }
  },

  /** 本页的 Markdown，按页面类型取；取不到就抛出原因 */
  async readPage(signal, onProgress = () => {}) {
    const page = PageDetector.detectPageType();
    let result;
    if (page === 'question') result = await QuestionExporter.exportMultipleAnswers(false, {}, onProgress, signal);
    else if (page === 'pin') result = await PinExporter.exportPin(false);
    else if (page === 'collection' || page === 'column-list') result = await CollectionExporter.exportCollection(page, {}, onProgress);
    else if (page === 'home' || page === 'follow') result = await FeedExporter.exportFeedItems(page, onProgress);
    else if (page === 'hot') result = await HotExporter.exportHotList();
    else result = await ArticleExporter.exportMarkdown(false);
    if (!result?.success) throw Object.assign(new Error(result?.error || '复制失败'), { reason: result?.reason });
    return result.data;
  },

  /** 右键球、右键菜单：复制整页 */
  copyPage() {
    if (this.mount().busy) return undefined;
    const stop = new AbortController();
    const cancel = () => stop.abort(canceledError());
    this.working(t('ballCopying'), cancel);
    const step = (progress) => { if (!stop.signal.aborted) this.working(readingText(progress), cancel, share(progress)); };
    const pending = copyTextLater(async () => (await orStopped(this.readPage(stop.signal, step), stop.signal)).content);
    return pending.then(() => this.succeeded(t('ballCopied')), (error) => {
      if (isCanceled(error)) { this.canceled('canceledCopy'); return; }
      console.error('[Zhihu-MD] copy failed', error);
      this.failed(error, 'copy', () => this.copyPage());
    });
  },

  /** 一页很长时，问的是其中多少条；单篇的不用说 */
  async scope() {
    const page = PageDetector.detectPageType();
    if (!LONG_PAGES.includes(page)) return '';
    const { maxAnswerCount, minVoteCount } = await loadSyncSettings({ maxAnswerCount: 20, minVoteCount: 0 });
    const answers = page === 'question';
    const limit = itemLimit(maxAnswerCount);
    const total = answers ? QuestionExporter.getPageDeclaredAnswerCount() : 0;
    const text = scopeText({ limit, answers, total, min: answers ? Number(minVoteCount) || 0 : 0 });
    return total > limit ? t('scopeOf', text, total) : text;
  },

  /** 球旁边的「问 AI」：问题和正文一起复制，再打开选好的 AI 网站 */
  asker() {
    return createPageAsk({
      kind: () => askKind(PageDetector.detectPageType()),
      isEntry,
      busy: () => this.ui.busy,
      scope: () => this.scope(),
      around: aroundSelection,
      read: async ({ signal, tell }) => {
        const { content, partial } = await this.readPage(signal, (progress) => tell(readingText(progress), share(progress)));
        return { markdown: content, lacking: partial ? [`${t('ballPartial', partial.exported, partial.total, partial.total - partial.exported)}${t('ballReasonSep')}${partialHint(partial)}`] : [], fix: partial && partialFix(partial) };
      },
      show: (state) => this.mount().show(state),
      fail: (error, again) => {
        console.error('[Zhihu-MD] ask failed', error);
        this.failed(error, 'copy', () => { again(); });
      },
    });
  },

  /** 右键菜单：问选中的这段 */
  askSelection(text) {
    return Boolean(this.mount().askAbout(text));
  },

  /** 右键菜单：复制选中的部分 */
  async copySelection(selection = window.getSelection()) {
    const markdown = selectionToMarkdown(selection);
    if (!markdown) {
      const { title, hint } = sentence(t('ballNoSelection'));
      this.mount().show({ tone: 'warn', title, text: hint });
      return false;
    }
    try {
      await copyText(markdown);
      this.succeeded(t('ballCopiedSelection'));
      return true;
    } catch (error) {
      this.failed(error, 'copy');
      return false;
    }
  },

  init(attempt = 0) {
    clearTimeout(this._contentRetryTimer);
    // 错误页、JSON 和安全验证页没有正文：等一等，仍然没有就不放
    if (!PageDetector.isValidArticlePage() || !PageDetector.hasContent()) {
      // 导出中途换了页面：只收起球，结果要说完，也不能再导一次
      if (this.ui?.card.state) this.ui.setHidden(true); else this.remove();
      if (PageDetector.isValidArticlePage() && attempt < 10) this._contentRetryTimer = setTimeout(() => this.init(attempt + 1), 1000);
      return;
    }
    chrome.storage.sync.get({ showFloatingBall: true }, ({ showFloatingBall }) => {
      this.wanted = Boolean(showFloatingBall);
      if (this.wanted) this.mount().setHidden(false); else this.ui?.setHidden(true);
    });
  },

  remove() {
    this.ui?.remove();
    this.ui = null;
  },
};
