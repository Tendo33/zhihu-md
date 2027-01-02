/**
 * 页面上已有的内容怎么读：回答、收藏夹和专栏的条目。
 * 插件里读当前页面，to-md-mcp 里读存下来的 HTML，同一份代码；不用 chrome.*，也不用全局的 document。
 */
import { CONSTANTS, normalizeUrl } from './constants.js';
import {
  answerIdFromItem,
  cleanText,
  findAuthorName,
  findAuthorUrl,
  findExpandButton,
  findFeedLink,
  findFeedTimeText,
  findFeedTitle,
  parseZhihuTime,
} from './zhihu-dom.js';

/**
 * Pre-process container: remove unwanted elements and duplicates
 * @param {Element} container 
 * @returns {Element}
 */
export function preprocessContainer(container) {
  const clonedContainer = container.cloneNode(true);
  
  // Remove unwanted elements
  CONSTANTS.SELECTORS.UNWANTED.forEach(selector => {
    clonedContainer.querySelectorAll(selector).forEach(el => el.remove());
  });

  // Remove noscript tags
  clonedContainer.querySelectorAll('noscript').forEach(el => el.remove());

  // Remove duplicate images
  const seenImageSources = new Set();
  const allImages = clonedContainer.querySelectorAll('img');
  
  allImages.forEach(img => {
    const src = img.getAttribute('data-original') ||
                img.getAttribute('data-actualsrc') ||
                img.getAttribute('data-src') ||
                img.getAttribute('src') || '';
    
    const baseUrl = src.replace(/_\d+w\./, '.').replace(/_[a-z]+\./, '.').split('?')[0];
    
    if (seenImageSources.has(baseUrl)) {
      img.remove();
    } else {
      seenImageSources.add(baseUrl);
    }
  });

  // 页面把 @某人 包在 div 里，当成段落会把一句话断成三截
  clonedContainer.querySelectorAll('div > a.UserLink-link').forEach((link) => {
    if (link.parentElement.children.length === 1) link.parentElement.replaceWith(link);
  });

  // batch6 ZB5-03：把相邻文本节点合并。回答页（React 渲染、API 正文）里「<尖括号>」常被拆成「<」「尖括号」「>」几个文本节点，
  // turndown 按文本节点转义，行首的「>」会变成「\>」；合并后与专栏页一致，导出「<尖括号>」。
  clonedContainer.normalize();
  return clonedContainer;
}

export function parseDomVoteCount(answerItem) {
  if (!answerItem || typeof answerItem.querySelector !== 'function') return 0;
  const metaEl = answerItem.querySelector('meta[itemprop="upvoteCount"]');
  if (metaEl) {
    const n = Number(metaEl.getAttribute('content'));
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  const btn = answerItem.querySelector('.VoteButton--up, button[aria-label*="赞同"]');
  const raw = String(btn?.textContent || btn?.getAttribute('aria-label') || '').replace(/,/g, '');
  const m = raw.match(/(\d+(?:\.\d+)?)\s*([kKwW万])?/);
  if (!m) return 0;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return 0;
  if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') return Math.round(num * 10000);
  if (m[2] === 'k' || m[2] === 'K') return Math.round(num * 1000);
  return Math.round(num);
}

export function readAnswer(answerItem) {
  const contentEl = answerItem.querySelector('.RichText.ztext, .RichText');
  const id = answerIdFromItem(answerItem);
  if (!contentEl || !id) return null;
  const times = parseZhihuTime(answerItem.querySelector('.ContentItem-time')?.textContent || '');
  return {
    id,
    author: findAuthorName(answerItem) || '匿名用户',
    authorUrl: findAuthorUrl(answerItem),
    createdTime: times.createdTime,
    editedTime: times.editedTime,
    voteCount: parseDomVoteCount(answerItem),
    contentEl,
  };
}

/** 列表里的想法没有标题，链接也不在卡片上 */
function pinOf(node) {
  let id = '';
  try { id = JSON.parse(node.querySelector('.PinItem')?.getAttribute('data-zop') || '{}').itemId || ''; } catch { /* 没有编号就没有链接 */ }
  return /^\d+$/.test(id) ? { title: `${findAuthorName(node) || '匿名用户'}的想法`, url: `https://www.zhihu.com/pin/${id}` } : null;
}

export function extractDomItems(doc, limit) {
  const selectors = '.CollectionDetailPageItem, .ArticleItem, .ContentItem, .List-item';
  const nodes = [...doc.querySelectorAll(selectors)].filter((el) => !el.parentElement?.closest(selectors));
  const items = [];
  const seen = new Set();

  for (const node of nodes) {
    if (items.length >= limit) break;
    const pin = pinOf(node);
    const title = pin?.title || findFeedTitle(node);
    const url = pin?.url || normalizeUrl(findFeedLink(node)?.getAttribute('href') || '');
    const key = url || title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const contentEl = node.querySelector('.RichText, .RichContent-inner')?.cloneNode(true) || null;
    contentEl?.querySelectorAll('a[href^="zhihu://pin/feedaction"]').forEach((el) => el.remove()); // 想法末尾的「收起」
    const more = findExpandButton(node); // 有「阅读全文」就说明页面上只有开头
    if (more) findExpandButton(contentEl)?.remove();
    items.push({
      id: '',
      type: 'item',
      title: title || '无标题',
      url,
      author: findAuthorName(node) || '匿名用户',
      authorUrl: findAuthorUrl(node),
      time: findFeedTimeText(node),
      contentEl,
      html: '',
      ...(more ? { cut: true } : {}),
    });
  }
  return items;
}

export function readCollectionTitle(doc, pageType) {
  const selectors = pageType === 'collection'
    ? ['.CollectionDetailPageHeader-title', 'h1', 'title']
    : ['.ColumnPageHeader-Title', '.ProfileHeader-name', 'h1', 'title'];
  for (const sel of selectors) {
    const text = cleanText(doc.querySelector(sel));
    if (text) return text.replace(/\s*[-–—]\s*知乎.*$/, '').trim();
  }
  return pageType === 'collection' ? '知乎收藏夹' : '知乎专栏目录';
}

export function readCollectionAuthor(doc) {
  const el = doc.querySelector('.CollectionDetailPageHeader-creatorName, .ColumnPageHeader-AuthorName, .ProfileHeader-name, .AuthorInfo-name');
  return cleanText(el) || '知乎';
}
