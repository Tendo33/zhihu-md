/**
 * Offline Zhihu HTML -> Markdown converter for the MCP server (`zhihu_convert_html`).
 * Reuses the exact same turndown-rules, zhihu-dom, page-detector, and export-options
 * modules as the browser extension via linkedom.
 */

import { parseHTML } from 'linkedom';
import { checkUrlType } from '../lib/page-detector.js';
import { buildFrontMatter, renderFilename } from '../lib/export-options.js';
import { CONSTANTS, querySelectorAny } from '../content/modules/constants.js';
import { createTurndownService, tidyMarkdown } from '../content/modules/turndown-rules.js';
import {
  cleanText,
  findAnswerItem,
  findAuthorName,
  findAuthorUrl,
  parseZhihuTime,
} from '../content/modules/zhihu-dom.js';

/**
 * Convert raw Zhihu HTML into structured Markdown with YAML Front Matter.
 * @param {{
 *   html: string,
 *   url?: string,
 *   title?: string,
 *   author?: string,
 *   frontMatterStyle?: 'standard'|'obsidian',
 *   customTags?: string,
 *   filenameTemplate?: string
 * }} input
 */
export function convertZhihuHtml({
  html,
  url = '',
  title: overrideTitle = '',
  author: overrideAuthor = '',
  frontMatterStyle = 'standard',
  customTags = '',
  filenameTemplate = '{title}',
}) {
  if (!html || typeof html !== 'string') {
    throw new Error('html must be a non-empty string');
  }

  const { document } = parseHTML(html);
  const flags = url ? checkUrlType(url) : { pageType: null };
  const pageType = flags.pageType || (document.querySelector('.Post-RichText') ? 'column' : document.querySelector('.AnswerItem') ? 'answer' : 'article');

  let container = null;
  if (pageType === 'column') {
    container = querySelectorAny(document, CONSTANTS.SELECTORS.COLUMN_CONTAINER);
  } else if (pageType === 'answer') {
    const answerId = url.match(/\/answer\/(\d+)/)?.[1] || '';
    const item = findAnswerItem(document, answerId);
    container = item ? querySelectorAny(item, ['.RichText.ztext', '.RichText']) : querySelectorAny(document, CONSTANTS.SELECTORS.ANSWER_CONTAINER);
  } else if (pageType === 'pin') {
    container = document.querySelector('.PinItem-content .RichText, .RichText.ztext, .RichText');
  }
  if (!container) {
    container = document.querySelector('.RichText.ztext, .RichText, article, main') || document.body;
  }

  const clone = container.cloneNode(true);
  CONSTANTS.SELECTORS.UNWANTED.forEach((sel) => {
    clone.querySelectorAll(sel).forEach((el) => el.remove());
  });
  clone.querySelectorAll('noscript').forEach((el) => el.remove());

  const detectedTitle = pageType === 'column'
    ? cleanText(querySelectorAny(document, CONSTANTS.SELECTORS.TITLE.COLUMN))
    : cleanText(querySelectorAny(document, CONSTANTS.SELECTORS.TITLE.ANSWER));
  const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() || '';
  const title = overrideTitle || detectedTitle || ogTitle || cleanText(document.querySelector('title')) || '知乎内容';

  const authorEl = pageType === 'column'
    ? querySelectorAny(document, CONSTANTS.SELECTORS.AUTHOR.COLUMN)
    : findAnswerItem(document, url.match(/\/answer\/(\d+)/)?.[1] || '') || document;
  const author = overrideAuthor || (pageType === 'column' ? cleanText(authorEl) : findAuthorName(authorEl)) || '未知';
  const authorUrl = findAuthorUrl(authorEl);
  const timeText = document.querySelector('.ContentItem-time')?.textContent || '';
  const { createdTime, editedTime } = parseZhihuTime(timeText);

  const turndown = createTurndownService(false);
  const body = turndown.turndown(clone);
  const frontMatter = buildFrontMatter({
    title,
    author,
    authorUrl,
    url,
    createdTime,
    editedTime,
    type: pageType,
  }, { frontMatterStyle, customTags });

  const content = tidyMarkdown(`${frontMatter}${body}`);
  const filename = renderFilename(filenameTemplate, { title, author, type: pageType });

  return {
    title,
    author,
    authorUrl,
    type: pageType,
    filename,
    content,
  };
}
