/**
 * Collection & Column Directory Exporter Module
 * Handles Zhihu Collections (/collection/<id>) and Column/Author post directories (/column/<id>, /people/<id>/posts).
 */

import { capAnswerCount } from '../../../lib/answer-limit.js';
import { DEFAULT_EXPORT_OPTIONS } from '../../../lib/export-options.js';
import { buildSplitCollectionFiles, composeCollection, pageUrl } from '../../../lib/collection-doc.js';
import { normalizeImageDir } from '../../../lib/image-pack.js';
import { FAILURE_MESSAGES, failureResult } from '../../../lib/failure-reason.js';
import { MAX_KEYS_PER_SOURCE, filterNewItems, ledgerSource, readLedgerEntry } from '../../../lib/sync-ledger.js';
import { parseHtmlInert } from '../../../lib/safe-dom.js';
import { CONSTANTS, normalizeUrl } from '../constants.js';
import { createTurndownService } from '../turndown-rules.js';
import {
  authorUrlFromApi,
  cleanText,
  findAuthorName,
  findAuthorUrl,
  findFeedLink,
  findFeedTimeText,
  findFeedTitle,
  formatUnixTime,
} from '../zhihu-dom.js';

const UNLIMITED_CAP = 1000;
const MAX_PAGES = 100; // 专栏接口每页最多给 10 条
// 增量导出要翻过已导出的条目才能看到后面的新条目，页数上限按账本容量放宽
const MAX_INCREMENTAL_PAGES = MAX_KEYS_PER_SOURCE / 10;

/**
 * Parse API rows for a collection (/api/v4/collections/{id}/items) or column (/api/v4/columns/{id}/items).
 * Exported for pure Node unit testing.
 */
export async function fetchCollectionOrColumnItems({ kind, id, targetCount, fetchImpl = fetch, isKnown = null }) {
  if (!id) return { items: [], isEnd: true, failedPage: 0, skipped: 0 };
  let url = pageUrl(kind, id);
  const items = [];
  const seen = new Set();
  const seenUrls = new Set();
  let pages = 0;
  let isEnd = false;
  let failedPage = 0;
  // 「只导新增」：已导出过的条目边翻页边跳过、不占条数上限，否则新条目一多就会被截掉且永远补不回来
  let skipped = 0;

  const maxPages = isKnown ? MAX_INCREMENTAL_PAGES : MAX_PAGES;
  while (items.length < targetCount && url && pages < maxPages) {
    if (seenUrls.has(url)) break;
    seenUrls.add(url);
    pages += 1;
    let res;
    try {
      res = await fetchImpl(url, { credentials: 'include' });
    } catch {
      failedPage = pages;
      break;
    }
    if (!res?.ok || typeof res.json !== 'function') {
      failedPage = pages;
      break;
    }
    let json;
    try {
      json = await res.json();
    } catch {
      failedPage = pages;
      break;
    }
    if (!json || !Array.isArray(json.data) || needsLogin(json)) {
      failedPage = pages;
      break;
    }
    let leftInPage = false;
    for (const [rowIndex, row] of json.data.entries()) {
      const item = readRow(row);
      const key = item && (item.url || item.id);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (isKnown && isKnown(key)) {
        skipped += 1;
        continue;
      }
      items.push(item);
      if (items.length >= targetCount) {
        leftInPage = rowIndex < json.data.length - 1;
        break;
      }
    }
    if (json.paging?.is_end || !json.paging?.next) {
      // 这一页因为到了条数上限没取完，就还不算到底
      isEnd = !leftInPage;
      break;
    }
    url = json.paging.next;
  }

  return { items, isEnd, failedPage, skipped };
}

/** 没登录时只给第一页，后面的页状态正常但内容是空的，不能当作到底 */
const needsLogin = (json) => Boolean(json.need_force_login) && !json.data.length;

/** 接口的一行 → 条目；正文是 HTML */
function readRow(row) {
  // 收藏夹的条目包在 content 里；专栏的一行就是文章本身，content 是正文 HTML
  const target = row?.content && typeof row.content === 'object' ? row.content : row;
  if (!target || typeof target !== 'object') return null;
  return {
    id: String(target.id || ''),
    type: target.type || 'article',
    title: target.question?.title || target.title || '无标题',
    url: normalizeItemUrl(target),
    author: target.author?.name || '匿名用户',
    authorUrl: authorUrlFromApi(target.author),
    time: formatUnixTime(target.updated || target.updated_time || target.created || target.created_time),
    html: target.content || target.excerpt || '',
  };
}

function toMarkdown(source, turndownService) {
  return source ? turndownService.turndown(typeof source === 'string' ? parseHtmlInert(source) : source).trim() : '';
}

function normalizeItemUrl(target) {
  if (target.url && /^https?:\/\/(www|zhuanlan)\.zhihu\.com\//.test(target.url) && !target.url.includes('/api/')) {
    return target.url;
  }
  if (target.type === 'article' && target.id) {
    return `https://zhuanlan.zhihu.com/p/${target.id}`;
  }
  if (target.type === 'answer' && target.question?.id && target.id) {
    return `https://www.zhihu.com/question/${target.question.id}/answer/${target.id}`;
  }
  if (target.type === 'pin' && target.id) {
    return `https://www.zhihu.com/pin/${target.id}`;
  }
  return '';
}

function extractDomItems(doc, limit) {
  const selectors = '.CollectionDetailPageItem, .ArticleItem, .ContentItem, .List-item';
  const nodes = [...doc.querySelectorAll(selectors)].filter((el) => !el.parentElement?.closest(selectors));
  const items = [];
  const seen = new Set();

  for (const node of nodes) {
    if (items.length >= limit) break;
    const title = findFeedTitle(node);
    const linkEl = findFeedLink(node);
    const url = normalizeUrl(linkEl?.getAttribute('href') || '');
    const key = url || title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const contentEl = node.querySelector('.RichText, .RichContent-inner');
    items.push({
      id: '',
      type: 'item',
      title: title || '无标题',
      url,
      author: findAuthorName(node) || '匿名用户',
      authorUrl: findAuthorUrl(node),
      time: findFeedTimeText(node),
      contentEl: contentEl ? contentEl.cloneNode(true) : null,
      html: '',
    });
  }
  return items;
}

function readCollectionTitle(doc, pageType) {
  const selectors = pageType === 'collection'
    ? ['.CollectionDetailPageHeader-title', 'h1', 'title']
    : ['.ColumnPageHeader-Title', '.ProfileHeader-name', 'h1', 'title'];
  for (const sel of selectors) {
    const text = cleanText(doc.querySelector(sel));
    if (text) return text.replace(/\s*[-–—]\s*知乎.*$/, '').trim();
  }
  return pageType === 'collection' ? '知乎收藏夹' : '知乎专栏目录';
}

function readCollectionAuthor(doc) {
  const el = doc.querySelector('.CollectionDetailPageHeader-creatorName, .ColumnPageHeader-AuthorName, .ProfileHeader-name, .AuthorInfo-name');
  return cleanText(el) || '知乎';
}

export { buildSplitCollectionFiles };

export const CollectionExporter = {
  getInfo(pageType, doc = document) {
    const title = readCollectionTitle(doc, pageType);
    const author = readCollectionAuthor(doc);
    return {
      success: true,
      data: {
        title,
        author,
        type: pageType,
      },
    };
  },

  async getSettings(overrides = {}) {
    let stored = {};
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        stored = await new Promise((resolve) => {
          chrome.storage.sync.get({
            ...DEFAULT_EXPORT_OPTIONS,
            maxAnswerCount: CONSTANTS.DEFAULTS.MAX_ANSWER_COUNT,
          }, resolve);
        });
      }
    } catch { /* fallback */ }
    return {
      ...DEFAULT_EXPORT_OPTIONS,
      maxAnswerCount: CONSTANTS.DEFAULTS.MAX_ANSWER_COUNT,
      ...stored,
      ...overrides,
    };
  },

  /** 收藏夹 / 专栏的编号；作者文章列表没有对应接口，返回 null */
  getList(pageType) {
    const { pathname } = window.location;
    const id = pageType === 'collection' ? pathname.match(/\/collection\/(\d+)/)?.[1] : pathname.match(/\/column\/([^/]+)/)?.[1];
    return id ? { kind: pageType === 'collection' ? 'collection' : 'column', id } : null;
  },

  /**
   * 后台的分页任务要一页：请求必须从知乎页面里发（带登录状态），HTML 也要在页面里转成 Markdown。
   * 图片一律写成本地路径并列出地址，存不存由后台决定。
   * @param {{ url?: string, countOnly?: boolean, imageDir?: string }} request 不带 url 时取第一页，并附上列表的标题、作者
   */
  async fetchPage(pageType, { url = '', countOnly = false, imageDir } = {}) {
    const list = this.getList(pageType);
    if (!url && !list) return { success: false, reason: 'no_list_api' };
    let res;
    try {
      // 接口给的下一页有时是 http，页面里会被拦；也只认知乎自己的接口地址
      const target = new URL((url || pageUrl(list.kind, list.id)).replace(/^http:/, 'https:'));
      if (target.origin !== 'https://www.zhihu.com' || !target.pathname.startsWith('/api/')) return { success: false, reason: 'list_api' };
      res = await fetch(target.href, { credentials: 'include' });
    } catch {
      return { success: false, reason: 'network' };
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.data)) {
      if (res.status === 401) return { success: false, reason: 'login_required' };
      if (res.status === 403 || res.status === 429 || String(json?.error?.code) === '40362') return { success: false, reason: 'security_check' };
      return { success: false, reason: res.status >= 500 ? 'network' : 'list_api' };
    }
    if (needsLogin(json)) return { success: false, reason: 'login_required' };
    const total = Number(json.paging?.totals) || 0;
    const meta = url ? {} : {
      meta: {
        title: readCollectionTitle(document, pageType), author: readCollectionAuthor(document), sourceUrl: window.location.href, pageType,
        source: ledgerSource(list.kind, list.id),
      },
    };
    if (countOnly) return { success: true, total, ...meta };
    return {
      success: true,
      total,
      ...meta,
      next: json.paging?.is_end ? '' : json.paging?.next || '',
      items: json.data.map(readRow).filter(Boolean).map(({ html, ...item }) => {
        const turndownService = createTurndownService(true, imageDir);
        const { dir } = normalizeImageDir(imageDir);
        let bodyMd = toMarkdown(html, turndownService);
        // 每条都从 image_1 编号，合进一篇会重名：加上条目编号
        const images = turndownService.imageCollector.images.map(({ url: src, filename }) => {
          const unique = `${item.id || 'item'}-${filename}`;
          bodyMd = bodyMd.replaceAll(`](${dir}/${filename})`, `](${dir}/${unique})`);
          return { url: src, filename: unique };
        });
        return { ...item, bodyMd, images };
      }),
    };
  },

  async exportCollection(pageType, overrides = {}) {
    try {
      const opts = await this.getSettings(overrides);
      const rawLimit = capAnswerCount(opts.maxAnswerCount);
      const targetCount = rawLimit === 0 ? UNLIMITED_CAP : rawLimit;

      const list = this.getList(pageType);

      let items = [];
      let truncated = null;
      let partial = null;

      // 「只导新增」只认调用方显式传入的开关（popup / 悬浮球导出），复制和 Agent 导出不受已保存开关影响
      const source = ledgerSource(list?.kind, list?.id);
      const incrementalOn = overrides.incrementalSync === true && Boolean(source);
      let known = null;
      let skippedKnown = 0;
      let scannedToEnd = false;
      if (incrementalOn) {
        const entry = await readLedgerEntry(globalThis.chrome?.storage?.local, source);
        known = new Set(Array.isArray(entry?.keys) ? entry.keys : []);
      }

      if (list) {
        const apiResult = await fetchCollectionOrColumnItems({
          ...list,
          targetCount,
          isKnown: known ? (key) => known.has(key) : null,
        });
        items = apiResult.items;
        skippedKnown = apiResult.skipped || 0;
        scannedToEnd = apiResult.isEnd;
        if (apiResult.failedPage > 0 && items.length > 0) {
          partial = { exported: items.length, total: targetCount, failedPage: apiResult.failedPage };
        } else if (!apiResult.isEnd && items.length >= targetCount) {
          truncated = { exported: items.length, reason: 'limit', limit: rawLimit || UNLIMITED_CAP };
        }
      }

      // API 只是把旧条目全跳过了，不算失败，也不该退回 DOM 再导一遍
      if (items.length === 0 && skippedKnown === 0) {
        // 增量时先过滤再截断，否则已导出的条目会占掉上限、挤掉页面上的新条目
        items = extractDomItems(document, known ? Infinity : targetCount);
        if (known) {
          const { fresh, skipped } = filterNewItems(items, { keys: [...known] });
          items = fresh.slice(0, targetCount);
          skippedKnown += skipped;
        }
      }

      if (incrementalOn && items.length === 0 && skippedKnown > 0) {
        // 只有翻到底才能说「没有新内容」；请求中途失败或到了页数上限时，后面可能还有
        const reason = scannedToEnd ? 'no_new_items' : 'incomplete_check';
        return { success: false, reason, error: FAILURE_MESSAGES[reason] };
      }

      if (items.length === 0) {
        return failureResult();
      }

      const turndownService = createTurndownService(false);
      return {
        success: true,
        data: {
          ...composeCollection({
            title: readCollectionTitle(document, pageType),
            author: readCollectionAuthor(document),
            sourceUrl: window.location.href,
            pageType,
            items: items.map(({ contentEl, html, ...item }) => ({ ...item, bodyMd: toMarkdown(contentEl || html, turndownService) })),
            opts,
            source,
            incremental: incrementalOn ? { added: items.length, skipped: skippedKnown } : null,
            truncated,
            partial,
          }),
          downloadImages: false,
        },
      };
    } catch (error) {
      return { success: false, error: '导出列表时发生错误: ' + error.message };
    }
  },
};
