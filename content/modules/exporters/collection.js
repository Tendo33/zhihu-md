/**
 * Collection & Column Directory Exporter Module
 * Handles Zhihu Collections (/collection/<id>) and Column/Author post directories (/column/<id>, /people/<id>/posts).
 */

import { capAnswerCount } from '../../../lib/answer-limit.js';
import {
  DEFAULT_EXPORT_OPTIONS,
  buildFrontMatter,
  renderFilename,
  sanitizeFilenameSegment,
} from '../../../lib/export-options.js';
import { FAILURE_MESSAGES, failureResult } from '../../../lib/failure-reason.js';
import { MAX_KEYS_PER_SOURCE, filterNewItems, ledgerItemKey, ledgerSource, readLedgerEntry } from '../../../lib/sync-ledger.js';
import { parseHtmlInert } from '../../../lib/safe-dom.js';
import { CONSTANTS, normalizeUrl } from '../constants.js';
import { createTurndownService, tidyMarkdown } from '../turndown-rules.js';
import {
  authorHomeLine,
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
const MAX_PAGES = 50;
// 增量导出要翻过已导出的条目才能看到后面的新条目，页数上限按账本容量（每页 20 条）放宽
const MAX_INCREMENTAL_PAGES = MAX_KEYS_PER_SOURCE / 20;

function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Parse API rows for a collection (/api/v4/collections/{id}/items) or column (/api/v4/columns/{id}/items).
 * Exported for pure Node unit testing.
 */
export async function fetchCollectionOrColumnItems({ kind, id, targetCount, fetchImpl = fetch, isKnown = null }) {
  if (!id) return { items: [], isEnd: true, failedPage: 0, skipped: 0 };
  const baseUrl = kind === 'collection'
    ? `https://www.zhihu.com/api/v4/collections/${encodeURIComponent(id)}/items?offset=0&limit=20`
    : `https://www.zhihu.com/api/v4/columns/${encodeURIComponent(id)}/items?offset=0&limit=20`;

  let url = baseUrl;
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
    if (!json || !Array.isArray(json.data)) {
      failedPage = pages;
      break;
    }
    let leftInPage = false;
    for (const [rowIndex, row] of json.data.entries()) {
      const target = row?.content || row;
      if (!target || typeof target !== 'object') continue;
      const itemId = String(target.id || '');
      const itemUrl = normalizeItemUrl(target);
      const key = itemUrl || itemId;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (isKnown && isKnown(key)) {
        skipped += 1;
        continue;
      }
      items.push({
        id: itemId,
        type: target.type || 'article',
        title: target.question?.title || target.title || '无标题',
        url: itemUrl,
        author: target.author?.name || '匿名用户',
        authorUrl: authorUrlFromApi(target.author),
        time: formatUnixTime(target.updated || target.updated_time || target.created || target.created_time),
        html: target.content || target.excerpt || '',
      });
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

/**
 * Build individual Markdown files (01-title.md, ..., plus INDEX.md) for split collection/column export.
 * Pure helper exported for Node unit testing.
 */
export function buildSplitCollectionFiles({ title, author, sourceUrl, pageType, items, opts = {} }) {
  const folderName = sanitizeFilenameSegment(title || (pageType === 'collection' ? 'zhihu-collection' : 'zhihu-column'), 80) || 'zhihu-collection';
  const files = [];
  const usedNames = new Set(['INDEX.md']);
  const indexLines = [
    buildFrontMatter({
      title: title || folderName,
      author: author || '知乎',
      url: sourceUrl || '',
      type: pageType || 'collection',
      extra: { count: items.length, split: true },
    }, opts).trimEnd(),
    '',
    `# ${title || folderName}`,
    '',
    `> 共拆分导出 ${items.length} 篇独立文档`,
    '',
  ];

  const pad = String(Math.max(items.length, 10)).length;
  items.forEach((item, index) => {
    const seq = String(index + 1).padStart(pad, '0');
    const stem = sanitizeFilenameSegment(item.title || `item-${seq}`, 72) || `item-${seq}`;
    let fileName = `${seq}-${stem}.md`;
    let suffix = 1;
    while (usedNames.has(fileName)) {
      fileName = `${seq}-${stem}_${suffix++}.md`;
    }
    usedNames.add(fileName);

    const itemFm = buildFrontMatter({
      title: item.title || '无标题',
      author: item.author || '匿名用户',
      authorUrl: item.authorUrl || '',
      url: item.url || sourceUrl || '',
      createdTime: item.time || '',
      type: item.type || 'article',
    }, opts);
    const body = String(item.bodyMd || '').trim();
    const content = tidyMarkdown(`${itemFm}# ${item.title || '无标题'}\n\n${body ? `${body}\n` : ''}`);
    files.push({ filename: fileName, content });
    const authorNote = item.author ? ` — ${item.author}` : '';
    indexLines.push(`${index + 1}. [${item.title || fileName}](./${encodeURI(fileName)})${authorNote}`);
  });

  files.unshift({ filename: 'INDEX.md', content: `${indexLines.join('\n')}\n` });
  return { folderName, files };
}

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

  async exportCollection(pageType, overrides = {}) {
    try {
      const opts = await this.getSettings(overrides);
      const rawLimit = capAnswerCount(opts.maxAnswerCount);
      const targetCount = rawLimit === 0 ? UNLIMITED_CAP : rawLimit;

      const pathname = window.location.pathname;
      const collectionId = pageType === 'collection' ? pathname.match(/\/collection\/(\d+)/)?.[1] : '';
      const columnId = pageType === 'column-list' ? pathname.match(/\/column\/([^/]+)/)?.[1] : '';

      let items = [];
      let truncated = null;
      let partial = null;

      // 「只导新增」只认调用方显式传入的开关（popup / 悬浮球导出），复制和 Agent 导出不受已保存开关影响
      const source = ledgerSource(collectionId ? 'collection' : columnId ? 'column' : '', collectionId || columnId);
      const incrementalOn = overrides.incrementalSync === true && Boolean(source);
      let known = null;
      let skippedKnown = 0;
      let scannedToEnd = false;
      if (incrementalOn) {
        const entry = await readLedgerEntry(globalThis.chrome?.storage?.local, source);
        known = new Set(Array.isArray(entry?.keys) ? entry.keys : []);
      }

      if (collectionId || columnId) {
        const apiResult = await fetchCollectionOrColumnItems({
          kind: collectionId ? 'collection' : 'column',
          id: collectionId || columnId,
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

      const incremental = incrementalOn ? { added: items.length, skipped: skippedKnown } : null;

      const baseTitle = readCollectionTitle(document, pageType);
      const title = incremental ? `${baseTitle} - 新增 ${localDate()}` : baseTitle;
      const author = readCollectionAuthor(document);
      const sourceUrl = window.location.href;
      const turndownService = createTurndownService(false);

      const extra = {
        type: pageType,
        count: items.length,
      };
      if (truncated) extra.truncated = true;
      if (incremental) extra.incremental = true;

      let markdown = buildFrontMatter({
        title,
        author,
        url: sourceUrl,
        type: pageType,
        extra,
      }, opts);

      markdown += `# ${title}\n\n`;
      markdown += incremental
        ? `> 新增 ${items.length} 条内容（已跳过 ${incremental.skipped} 条之前导出过的）\n\n---\n\n`
        : `> 共导出 ${items.length} 条内容\n\n---\n\n`;

      const renderedItems = items.map((item) => {
        let bodyMd = '';
        if (item.contentEl || item.html) {
          const parsed = item.contentEl || parseHtmlInert(item.html);
          bodyMd = turndownService.turndown(parsed).trim();
        }
        return { ...item, bodyMd };
      });

      renderedItems.forEach((item, index) => {
        markdown += `## ${index + 1}. ${item.title}\n\n`;
        if (item.url) markdown += `**链接**: ${item.url}  \n`;
        markdown += `**作者**: ${item.author}`;
        markdown += authorHomeLine(item.authorUrl);
        if (item.time) markdown += `  \n**时间**: ${item.time}`;
        markdown += '\n\n';
        if (item.bodyMd) markdown += `${item.bodyMd}\n\n`;
        markdown += '---\n\n';
      });

      markdown = tidyMarkdown(markdown);
      const filename = renderFilename(opts.filenameTemplate, {
        title,
        author,
        type: pageType,
      });

      const splitBundle = opts.splitCollectionExport
        ? buildSplitCollectionFiles({ title, author, sourceUrl, pageType, items: renderedItems, opts })
        : null;

      return {
        success: true,
        data: {
          content: markdown,
          filename,
          title,
          author,
          type: pageType,
          count: items.length,
          images: [],
          downloadImages: false,
          ...(splitBundle ? { splitFiles: splitBundle.files, folderName: splitBundle.folderName } : {}),
          ...(incremental ? { incremental } : {}),
          ...(source ? { syncCommit: { source, title: baseTitle, keys: items.map(ledgerItemKey).filter(Boolean) } } : {}),
          ...(truncated ? { truncated } : {}),
          ...(partial ? { partial } : {}),
        },
      };
    } catch (error) {
      return { success: false, error: '导出列表时发生错误: ' + error.message };
    }
  },
};
