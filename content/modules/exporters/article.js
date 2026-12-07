/**
 * Article Exporter Module
 * Handles export for single column articles and answers
 */

import {
  DEFAULT_EXPORT_OPTIONS,
  buildFrontMatter,
  renderFilename,
} from '../../../lib/export-options.js';
import { failureResult } from '../../../lib/failure-reason.js';
import { DEFAULT_IMAGE_DIR, normalizeImageDir } from '../../../lib/image-pack.js';
import { parseHtmlInert } from '../../../lib/safe-dom.js';
import { CONSTANTS, querySelectorAny } from '../constants.js';
import { PageDetector } from '../detector.js';
import { createTurndownService, tidyMarkdown } from '../turndown-rules.js';
import { fetchTopComments, formatCommentsMarkdown, parseCommentTarget } from '../comments.js';
import {
  authorUrlFromApi,
  fetchAnswerRecord,
  findAnswerItem,
  findAuthorName,
  findAuthorUrl,
  formatUnixTime,
  parseZhihuTime,
} from '../zhihu-dom.js';

export const ArticleExporter = {
  /**
   * Get article content container based on page type
   * @param {string} pageType 
   * @returns {Element|null}
   */
  getContentContainer(pageType) {
    if (pageType === 'column') {
      return querySelectorAny(document, CONSTANTS.SELECTORS.COLUMN_CONTAINER);
    } else if (pageType === 'answer') {
      const answerId = window.location.pathname.match(/\/answer\/(\d+)/)?.[1] || '';
      const answerElement = findAnswerItem(document, answerId);
      if (!answerElement) return null;
      return querySelectorAny(answerElement, ['.RichText.ztext', '.RichText']);
    } else if (pageType === 'question') {
      return querySelectorAny(document, CONSTANTS.SELECTORS.ANSWER_CONTAINER);
    }
    
    return null;
  },

  /**
   * Get article title
   * @param {string} pageType 
   * @returns {string}
   */
  getTitle(pageType) {
    if (pageType === 'column') {
      return querySelectorAny(document, CONSTANTS.SELECTORS.TITLE.COLUMN)?.textContent?.trim() || document.querySelector('meta[property="og:title"]')?.content?.trim();
    } else if (pageType === 'answer' || pageType === 'question') {
      return querySelectorAny(document, CONSTANTS.SELECTORS.TITLE.ANSWER)?.textContent?.trim() || document.querySelector('meta[property="og:title"]')?.content?.trim();
    }
    return document.title;
  },

  /**
   * Get author name
   * @param {string} pageType 
   * @returns {string|null}
   */
  getAuthor(pageType) {
    if (pageType === 'column') {
      return querySelectorAny(document, CONSTANTS.SELECTORS.AUTHOR.COLUMN)?.textContent?.trim();
    } else if (pageType === 'answer' || pageType === 'question') {
      const answerId = pageType === 'answer' ? window.location.pathname.match(/\/answer\/(\d+)/)?.[1] : '';
      const answerItem = findAnswerItem(document, answerId);
      return findAuthorName(answerItem) || null;
    }
    return null;
  },

  /**
   * 作者主页。专栏页的选择器经常只命中名字 span，链接在作者块里的兄弟节点上。
   * @param {string} pageType
   * @returns {string}
   */
  getAuthorUrl(pageType) {
    if (pageType === 'column') {
      const nameEl = querySelectorAny(document, CONSTANTS.SELECTORS.AUTHOR.COLUMN);
      return findAuthorUrl(nameEl);
    }
    if (pageType === 'answer' || pageType === 'question') {
      const answerId = pageType === 'answer' ? window.location.pathname.match(/\/answer\/(\d+)/)?.[1] : '';
      return findAuthorUrl(findAnswerItem(document, answerId));
    }
    return '';
  },

  /**
   * Extract time info from page
   * @param {string} pageType 
   * @returns {{createdTime: string, editedTime: string}}
   */
  getTimeInfo(pageType) {
    let createdTime = '';
    let editedTime = '';

    if (pageType === 'column') {
      const timeEl = querySelectorAny(document, ['.Post-Header .ContentItem-time', '.ContentItem-time']);
      return parseZhihuTime(timeEl?.textContent || '');
    }
    if (pageType === 'answer') {
      const answerId = window.location.pathname.match(/\/answer\/(\d+)/)?.[1] || '';
      const answerItem = findAnswerItem(document, answerId);
      const timeEl = answerItem?.querySelector('.ContentItem-time');
      return parseZhihuTime(timeEl?.textContent || '');
    }

    return { createdTime, editedTime };
  },

  /**
   * Generate YAML front matter
   * @param {string} title 
   * @param {string} author 
   * @param {string} url 
   * @param {string} createdTime 
   * @param {string} editedTime
   * @param {string} authorUrl
   * @returns {string}
   */
  generateFrontMatter(title, author, url, createdTime = '', editedTime = '', authorUrl = '', options = {}) {
    return buildFrontMatter({
      title,
      author,
      authorUrl,
      url,
      createdTime,
      editedTime,
      type: options.type || 'article',
    }, options);
  },

  /**
   * Pre-process container: remove unwanted elements and duplicates
   * @param {Element} container 
   * @returns {Element}
   */
  preprocessContainer(container) {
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

    // batch6 ZB5-03：把相邻文本节点合并。回答页（React 渲染、API 正文）里「<尖括号>」常被拆成「<」「尖括号」「>」几个文本节点，
    // turndown 按文本节点转义，行首的「>」会变成「\>」；合并后与专栏页一致，导出「<尖括号>」。
    clonedContainer.normalize();
    return clonedContainer;
  },

  /** ZIP 图片目录。旧数据或非法值按 images。 */
  async getImageDir() {
    try {
      const settings = await new Promise((resolve) => {
        chrome.storage.sync.get({ imageDir: DEFAULT_IMAGE_DIR }, resolve);
      });
      return normalizeImageDir(settings.imageDir).dir;
    } catch {
      return DEFAULT_IMAGE_DIR;
    }
  },

  /** 读取输出定制与评论配置，允许调用方（如 MCP / 弹窗快捷开关）按次覆盖 */
  async getExportOptions(overrides = {}) {
    let stored = {};
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        stored = await new Promise((resolve) => {
          chrome.storage.sync.get({
            ...DEFAULT_EXPORT_OPTIONS,
            imageDir: DEFAULT_IMAGE_DIR,
          }, resolve);
        });
      }
    } catch { /* 测试环境回退默认值 */ }
    return {
      ...DEFAULT_EXPORT_OPTIONS,
      imageDir: DEFAULT_IMAGE_DIR,
      ...stored,
      ...overrides,
    };
  },

  /**
   * Get article info (for popup display)
   * @returns {Object}
   */
  getArticleInfo() {
    const pageType = PageDetector.detectPageType();
    if (!pageType) {
      return { success: false, error: '不是有效的知乎文章页面' };
    }

    // For home, follow, hot pages
    if (pageType === 'home' || pageType === 'follow' || pageType === 'hot') {
      const titles = {
        home: '知乎首页推荐',
        follow: '知乎关注动态',
        hot: '知乎热榜'
      };

      return {
        success: true,
        data: {
          title: titles[pageType],
          author: '知乎',
          type: pageType
        }
      };
    }

    const title = this.getTitle(pageType);
    const author = this.getAuthor(pageType);
    const container = this.getContentContainer(pageType);

    if (!container) {
      return failureResult();
    }

    return {
      success: true,
      data: {
        title: title || '未知标题',
        author: author || '未知作者',
        type: pageType
      }
    };
  },

  /**
   * Export article as Markdown
   * @param {boolean} downloadImages - Whether to download images locally
   * @param {object} [overrides] - Optional per-export overrides (filenameTemplate, frontMatterStyle, customTags, includeComments, maxComments, imageDir)
   * @returns {Object}
   */
  async exportMarkdown(downloadImages = false, overrides = {}) {
    const pageType = PageDetector.detectPageType();
    if (!pageType) {
      return { success: false, error: '不是有效的知乎文章页面' };
    }

    const sourceUrl = window.location.href;
    const title = this.getTitle(pageType);
    let author = this.getAuthor(pageType);
    let authorUrl = this.getAuthorUrl(pageType);
    let container = this.getContentContainer(pageType);
    let { createdTime, editedTime } = this.getTimeInfo(pageType);

    if (!container && pageType === 'answer') {
      const answerId = window.location.pathname.match(/\/answer\/(\d+)/)?.[1] || '';
      const record = await fetchAnswerRecord(answerId);
      if (record?.content) {
        container = parseHtmlInert(record.content);
        author = record.author?.name || author;
        authorUrl = authorUrl || authorUrlFromApi(record.author);
        createdTime = formatUnixTime(record.created_time);
        editedTime = record.updated_time && record.updated_time !== record.created_time
          ? formatUnixTime(record.updated_time)
          : '';
      }
    }

    if (!container) {
      return failureResult();
    }

    try {
      const opts = await this.getExportOptions(overrides);
      const imageDir = downloadImages ? normalizeImageDir(opts.imageDir).dir : DEFAULT_IMAGE_DIR;
      const clonedContainer = this.preprocessContainer(container);
      const turndownService = createTurndownService(downloadImages, imageDir);

      let body = turndownService.turndown(clonedContainer);

      if (opts.includeComments) {
        const target = parseCommentTarget(window.location.pathname, pageType);
        if (target) {
          const comments = await fetchTopComments({
            ...target,
            limit: opts.maxComments,
          });
          body += formatCommentsMarkdown(comments);
        }
      }

      const frontMatter = this.generateFrontMatter(title, author, sourceUrl, createdTime, editedTime, authorUrl, {
        ...opts,
        type: pageType,
      });
      let markdown = frontMatter + body;
      markdown = tidyMarkdown(markdown);

      const filename = renderFilename(opts.filenameTemplate, {
        title: title || 'zhihu-article',
        author: author || '未知',
        type: pageType,
      });

      const images = downloadImages && turndownService.imageCollector
        ? turndownService.imageCollector.images
        : [];

      return {
        success: true,
        data: {
          content: markdown,
          filename: filename,
          title: title || '未知标题',
          author: author || '未知作者',
          type: pageType,
          images: images,
          downloadImages: downloadImages,
          imageDir
        }
      };
    } catch (error) {
      return { success: false, error: '导出过程中发生错误: ' + error.message };
    }
  }
};

