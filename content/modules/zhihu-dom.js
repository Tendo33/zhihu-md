/**
 * Helpers for the Zhihu DOM that the extension actually sees.
 * Kept free of chrome.* so the fixtures can run in Node.
 */

import { apiFailureReason } from '../../lib/failure-reason.js';
import { fetchWithTimeout } from '../../lib/fetch-timeout.js';
import { normalizeUrl } from './constants.js';

export function cleanText(node) {
  return String(node?.textContent || '')
    .replace(/\u200b|\u200c|\u200d|\ufeff/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Absolute stamps keep the clock and drop the location.
 * Relative labels such as 昨天 stay as text so the time line is not blank.
 */
export function parseZhihuTime(text) {
  const source = String(text || '')
    .replace(/\u200b|\u200c|\u200d|\ufeff/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const created = source.match(/发布于\s*(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?/);
  const edited = source.match(/编辑于\s*(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?/);
  const join = (match) => {
    if (!match) return '';
    return match[2] ? `${match[1]} ${match[2]}` : match[1];
  };
  const createdTime = join(created);
  const editedTime = join(edited);
  if (createdTime || editedTime) return { createdTime, editedTime };
  const fallback = source
    .replace(/\s*[・·]\s*\S.*$/, '')
    .replace(/\s+IP\s*属地.*$/, '')
    .replace(/^发布于\s*/, '')
    .trim();
  return { createdTime: fallback, editedTime: '' };
}

export function formatUnixTime(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return '';
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return '';
  // The site prints China time. The browser zone would disagree with the page.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value || '';
  const hour = pick('hour') === '24' ? '00' : pick('hour');
  return `${pick('year')}-${pick('month')}-${pick('day')} ${hour}:${pick('minute')}`;
}

/**
 * The avatar link is an empty a.UserLink-link and comes before the name.
 * A combined querySelector would return that empty link.
 */
export function findAuthorName(root) {
  if (!root) return '';
  const named = cleanText(root.querySelector('.AuthorInfo-name'));
  if (named) return named;
  const link = [...root.querySelectorAll('a.UserLink-link, .AuthorInfo a')].find((el) => cleanText(el));
  return cleanText(link);
}

const PROFILE_HOSTS = new Set(['www.zhihu.com', 'zhihu.com']);

/**
 * 只接受知乎用户或机构主页，并收成不带查询参数的 https 地址。
 * 外链即使路径里有 /people/ 也不算。token 里不能有会拆开 Markdown 链接的字符。
 */
export function authorUrlFromHref(href) {
  const raw = String(href || '').trim();
  if (!raw || /^(?:javascript|data|vbscript):/i.test(raw)) return '';
  let url;
  try {
    url = new URL(raw, 'https://www.zhihu.com');
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  if (!PROFILE_HOSTS.has(url.hostname.toLowerCase())) return '';
  const match = url.pathname.match(/^\/(people|org)\/([^/]+)/);
  if (!match) return '';
  return canonicalProfileUrl(match[1], match[2]);
}

/** 回答接口的 author 只有 url_token，主页要自己拼。 */
export function authorUrlFromApi(author) {
  const token = String(author?.url_token || '').trim();
  if (!token) return '';
  const kind = author?.type === 'org' || author?.user_type === 'organization' ? 'org' : 'people';
  return canonicalProfileUrl(kind, token);
}

function canonicalProfileUrl(kind, token) {
  let decoded;
  try {
    decoded = decodeURIComponent(token);
  } catch {
    return '';
  }
  decoded = decoded.trim();
  if (!decoded || decoded === '.' || decoded === '..' || /[\s/?#\\()]/.test(decoded)) return '';
  return `https://www.zhihu.com/${kind}/${encodeURIComponent(decoded)}`;
}

/**
 * 作者主页。头像链接常常是空的 a，名字本身有时才是链接；机构号走 /org/。
 * 传入的如果只是名字节点，会升到作者块（或它的父元素）再找，不会搜整页。
 * 正文里的 @ 提及不算。没有链接时返回空串，调用方不要写出空字段。
 */
export function findAuthorUrl(root) {
  if (!root || (typeof root.querySelectorAll !== 'function' && typeof root.closest !== 'function')) return '';
  const scope = authorScope(root);
  if (!scope || typeof scope.querySelectorAll !== 'function') return '';
  const anchors = [...scope.querySelectorAll('a[href]')];
  if (typeof root.matches === 'function' && root.matches('a[href]') && !anchors.includes(root)) anchors.unshift(root);
  for (const anchor of anchors) {
    if (typeof anchor.closest === 'function' && anchor.closest('.RichText, .RichContent-inner')) continue;
    const url = authorUrlFromHref(anchor.getAttribute('href'));
    if (url) return url;
  }
  return '';
}

function authorScope(root) {
  const closest = typeof root.closest === 'function' ? root.closest('.AuthorInfo, .Post-Author') : null;
  if (closest) return closest;
  // 节点本身就是主页链接时停在这里。再升一层会升到 body，把页面上别的作者链进来。
  if (typeof root.matches === 'function' && root.matches('a[href]')) return root;
  // 名字 span 旁边的头像链接不在 span 里面。只升一层，避免从专栏页搜到正文。
  if (typeof root.matches === 'function' && root.matches('.AuthorInfo-name, .UserLink-link') && root.parentElement) {
    return root.parentElement;
  }
  if (typeof root.querySelector === 'function') {
    const nested = root.querySelector('.AuthorInfo, .Post-Author');
    if (nested) return nested;
  }
  return root;
}

/** 列表里的作者主页。链接文字固定，作者名里的 ] 不会把链接拆开。 */
export { authorHomeLine } from '../../lib/tidy-markdown.js';

function digits(value) {
  const text = String(value ?? '').trim();
  return /^\d+$/.test(text) ? text : '';
}

function answerIdFromHref(href) {
  return String(href || '').match(/\/answer\/(\d+)/)?.[1] || '';
}

function answerIdFromScope(scope) {
  if (!scope?.querySelectorAll) return '';
  for (const anchor of scope.querySelectorAll('a[href*="/answer/"]')) {
    const id = answerIdFromHref(anchor.getAttribute('href'));
    if (id) return id;
  }
  return '';
}

function answerIdFromZop(raw) {
  if (!raw) return '';
  try {
    return digits(JSON.parse(raw)?.itemId);
  } catch {
    return '';
  }
}

export function answerIdFromItem(item) {
  if (!item) return '';
  const named = digits(item.getAttribute?.('name'))
    || digits(item.getAttribute?.('data-za-detail-view-id'))
    || answerIdFromZop(item.getAttribute?.('data-zop'));
  if (named) return named;
  const timed = answerIdFromScope(item.querySelector?.('.ContentItem-time'));
  if (timed) return timed;
  const action = answerIdFromScope(item.querySelector?.('.ContentItem-actions'));
  if (action) return action;
  if (!item.querySelectorAll) return '';
  for (const anchor of item.querySelectorAll('a[href*="/answer/"]')) {
    if (anchor.closest?.('.RichText, .RichContent-inner')) continue;
    const id = answerIdFromHref(anchor.getAttribute('href'));
    if (id) return id;
  }
  return '';
}

export function findAnswerItem(root, answerId) {
  if (!root) return null;
  if (answerId) {
    const byName = root.querySelector(`[name="${answerId}"]`);
    if (byName) return byName.closest?.('.AnswerItem') || byName;
    const byLink = [...root.querySelectorAll('.AnswerItem')].find((item) => answerIdFromItem(item) === answerId);
    if (byLink) return byLink;
    return root.querySelector(`[data-za-detail-view-id="${answerId}"]`);
  }
  return root.querySelector('.AnswerItem');
}

export function findExpandButton(root) {
  if (!root) return null;
  return [...root.querySelectorAll('button')].find((button) => {
    const text = (button.textContent || '').replace(/\s+/g, '');
    if (!text || text.includes('收起') || text.includes('评论')) return false;
    return text.includes('阅读全文') || text.includes('显示全部') || text.includes('展开');
  }) || null;
}

export function findFeedTitle(root) {
  const metaName = root.querySelector('.ContentItem-title meta[itemprop="name"], h2 meta[itemprop="name"]')?.getAttribute('content')?.trim();
  if (metaName) return metaName;
  const link = [...root.querySelectorAll('.ContentItem-title a, h2 a')].find((anchor) => {
    const text = cleanText(anchor);
    return text && text !== '直达问题';
  });
  if (link) return cleanText(link);
  const titled = root.querySelector('a[title][href*="/question/"], a[title][href*="/p/"], a[title][href*="/pin/"]');
  const title = titled?.getAttribute('title')?.trim();
  if (title) return title;
  return cleanText(root.querySelector('.ContentItem-title, h2')).replace(/直达问题$/, '').trim();
}

function linkOutsideBody(root, pattern) {
  return [...root.querySelectorAll('a[href]')].find((anchor) => {
    if (anchor.closest('.RichText, .RichContent-inner')) return false;
    return pattern.test(anchor.getAttribute('href') || '');
  }) || null;
}

export function findFeedTimeText(root) {
  if (!root) return '';
  const stamped = [...root.querySelectorAll('.ContentItem-time')].map((node) => cleanText(node)).find(Boolean);
  if (stamped) return stamped;
  const sourceLines = [...root.querySelectorAll('.FeedSource-firstline')];
  for (const line of sourceLines) {
    const direct = [...line.childNodes].map((node) => timeStamp(cleanText(node))).find(Boolean);
    if (direct) return direct;
    const mixed = timeStamp(cleanText(line));
    if (mixed) return mixed;
  }
  return '';
}

function timeStamp(text) {
  if (!text) return '';
  const match = text.match(/(刚刚|\d+\s*分钟前|\d+\s*小时前|\d+\s*天前|昨天(?:\s*\d{2}:\d{2})?|\d{4}-\d{2}-\d{2}(?:\s*\d{2}:\d{2})?)/);
  if (!match) return '';
  return match[1].replace(/\s+/g, ' ');
}

export function findFeedLink(root) {
  if (!root) return null;
  const titleLink = [...root.querySelectorAll('.ContentItem-title a[href], h2 a[href], a.ContentItem-title[href]')].find((anchor) => {
    const text = cleanText(anchor);
    return text && text !== '直达问题';
  });
  if (titleLink) return titleLink;
  return linkOutsideBody(root, /\/answer\//)
    || linkOutsideBody(root, /\/p\//)
    || linkOutsideBody(root, /\/pin\//)
    || linkOutsideBody(root, /\/question\//);
}

function isZhihuHttpsUrl(value) {
  try {
    const parsed = new URL(value, 'https://www.zhihu.com');
    return parsed.protocol === 'https:' && /(^|\.)zhihu\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

function hotMetrics(item) {
  const metricsEl = item.querySelector('.HotItem-metrics');
  if (!metricsEl) return '';
  const clone = metricsEl.cloneNode(true);
  clone.querySelectorAll('button, a').forEach((el) => el.remove());
  return cleanText(clone).replace(/\u200b|\u200c|\u200d|\ufeff/g, '').replace(/分享/g, '').trim();
}

export function extractHotItem(item, index) {
  const titleEl = item.querySelector('.HotItem-title, h2');
  const linkEl = item.querySelector('a[href*="/question/"]') || item.querySelector('a[href]');
  const title = cleanText(titleEl) || linkEl?.getAttribute('title')?.trim() || '';
  const rank = cleanText(item.querySelector('.HotItem-rank')) || String(index + 1);
  return {
    rank,
    title,
    url: normalizeUrl(linkEl?.getAttribute('href') || ''),
    metrics: hotMetrics(item),
  };
}

export function extractHotItems(root) {
  const sections = [...root.querySelectorAll('.HotItem')].filter((el) => !el.parentElement?.closest('.HotItem'));
  const items = [];
  const seen = new Set();
  sections.forEach((section, index) => {
    const item = extractHotItem(section, items.length || index);
    const key = item.url || item.title;
    if (!item.title || !key || seen.has(key)) return;
    seen.add(key);
    item.rank = cleanText(section.querySelector('.HotItem-rank')) || String(items.length + 1);
    items.push(item);
  });
  return items;
}

export function extractHotFallback(root) {
  const items = [];
  const seen = new Set();
  for (const link of root.querySelectorAll('a[href*="/question/"]')) {
    const url = normalizeUrl(link.getAttribute('href') || '');
    if (!url || seen.has(url)) continue;
    const title = link.getAttribute('title')?.trim() || cleanText(link.querySelector('h2, .HotItem-title'));
    if (!title || title.length < 4) continue;
    seen.add(url);
    items.push({ rank: String(items.length + 1), title, url, metrics: '' });
  }
  return items;
}

/** 知乎接口正常在一两秒内回应 */
export const API_RESPONSE_MS = 15000;

const FEED_INCLUDE = 'data[*].content,excerpt,author,author.url_token,author.type,created_time,updated_time,id,content_need_truncated';

/**
 * Question pages render the first screen only. Scrolling the window does not
 * append the rest; the next page is paging.next on /api/v4/questions/{id}/feeds.
 */
export async function pageQuestionFeeds({ questionId, targetCount, fetchImpl = fetch, onPage = () => {}, signal }) {
  const include = encodeURIComponent(FEED_INCLUDE);
  let url = `https://www.zhihu.com/api/v4/questions/${questionId}/feeds?limit=20&offset=0&order=default&platform=desktop&include=${include}`;
  const rows = [];
  const seen = new Set();
  const seenUrls = new Set();
  let pages = 0;
  let isEnd = false;
  // 发版 QA ZR-02：接口失败（网络错误 / 非 2xx / 不是 JSON）时记下失败的页码，供导出器提示「部分失败」
  let failedPage = 0;
  let failedReason = '';

  while (rows.length < targetCount && url && pages < 60 && !signal?.aborted) {
    if (!isZhihuHttpsUrl(url) || seenUrls.has(url)) break;
    seenUrls.add(url);
    pages += 1;
    let response;
    try {
      response = await fetchWithTimeout(url, { credentials: 'include' }, { fetchImpl, responseMs: API_RESPONSE_MS });
    } catch {
      failedPage = pages;
      failedReason = 'network';
      break;
    }
    const json = await response?.json?.().catch(() => null);
    if (!response?.ok || !json || typeof json !== 'object' || json.error) {
      failedPage = pages;
      failedReason = apiFailureReason(response?.status, json);
      break;
    }
    for (const row of json.data || []) {
      const target = row?.target;
      if (!target?.id) continue;
      const id = String(target.id);
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push(target);
      if (rows.length >= targetCount) break;
    }
    onPage(rows.length);
    const next = json.paging?.next;
    if (json.paging?.is_end || !next) {
      isEnd = true;
      break;
    }
    if (!isZhihuHttpsUrl(next)) break;
    url = next;
  }
  return { rows, isEnd, failedPage, failedReason };
}

export async function fetchAnswerRecord(answerId, fetchImpl = fetch) {
  if (!answerId) return null;
  try {
    const response = await fetchWithTimeout(
      `https://www.zhihu.com/api/v4/answers/${answerId}?include=content,excerpt,author,author.url_token,author.type,created_time,updated_time`,
      { credentials: 'include' },
      { fetchImpl, responseMs: API_RESPONSE_MS }
    );
    if (!response?.ok) return null;
    const json = await response.json();
    if (!json || json.error || !json.content) return null;
    return json;
  } catch {
    return null;
  }
}
