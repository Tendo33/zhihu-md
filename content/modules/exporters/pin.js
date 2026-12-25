/**
 * Pin Exporter Module
 * Handles export for Zhihu Pins (知乎想法: /pin/<id>)
 */

import {
  buildFrontMatter,
  renderFilename,
} from '../../../lib/export-options.js';
import { failureResult } from '../../../lib/failure-reason.js';
import { DEFAULT_IMAGE_DIR } from '../../../lib/image-pack.js';
import { loadExportSettings } from '../../../lib/settings.js';
import { ArticleExporter } from './article.js';
import { createTurndownService, tidyMarkdown } from '../turndown-rules.js';
import {
  cleanText,
  findAuthorName,
  findAuthorUrl,
  parseZhihuTime,
} from '../zhihu-dom.js';
import { fetchTopComments, formatCommentsMarkdown, parseCommentTarget } from '../comments.js';

function getPinRoot(doc = document) {
  return doc.querySelector('.PinItem, .PinDetail, .ContentItem') || doc.body;
}

function getPinContentContainer(root) {
  if (!root) return null;
  return root.querySelector('.PinItem-content-originpin .RichText, .PinItem-content .RichText, .RichText.ztext, .RichText');
}

/** 链接卡片放在正文 .RichText 外面；root 还包着评论区，评论里的卡片不算 */
function getPinLinkCards(root) {
  return [...root.querySelectorAll('.LinkCard')]
    .filter((card) => !card.closest('.RichText, .Comments-container'));
}

function buildPinTitle(root, contentEl) {
  const author = findAuthorName(root);
  // 只有卡片、没有文字的想法，用卡片标题
  const text = cleanText(contentEl) || cleanText(getPinLinkCards(root)[0]?.querySelector('.LinkCard-title'));
  const raw = text.slice(0, 36);
  if (raw) {
    const suffix = text.length > 36 ? '…' : '';
    return author ? `${author}的想法：${raw}${suffix}` : `${raw}${suffix}`;
  }
  return author ? `${author}的想法` : '知乎想法';
}

export const PinExporter = {
  getPinInfo(doc = document) {
    const root = getPinRoot(doc);
    const contentEl = getPinContentContainer(root);
    if (!contentEl) return failureResult();
    const author = findAuthorName(root) || '未知作者';
    return {
      success: true,
      data: {
        title: buildPinTitle(root, contentEl),
        author,
        type: 'pin',
      },
    };
  },

  async getExportOptions(overrides = {}) {
    return loadExportSettings(overrides);
  },

  async exportPin(downloadImages = false, overrides = {}) {
    const root = getPinRoot(document);
    const contentEl = getPinContentContainer(root);
    if (!contentEl) {
      return failureResult();
    }

    try {
      const opts = await this.getExportOptions(overrides);
      const imageDir = downloadImages ? opts.imageDir : DEFAULT_IMAGE_DIR;
      const author = findAuthorName(root) || '未知';
      const authorUrl = findAuthorUrl(root);
      const title = buildPinTitle(root, contentEl);
      const timeEl = root.querySelector('.ContentItem-time, .PinItem-time');
      const { createdTime, editedTime } = parseZhihuTime(timeEl?.textContent || '');
      const sourceUrl = window.location.href;

      const turndownService = createTurndownService(downloadImages, imageDir);
      const cloned = ArticleExporter.preprocessContainer(contentEl);
      let body = turndownService.turndown(cloned);

      // Pin image grid (.PinItem-content-images / .Image-Wrapper) often sits outside .RichText
      const extraImgs = [...root.querySelectorAll('.PinItem-content-images img, .PinItem-images img, .PinDetail-images img')];
      if (extraImgs.length > 0) {
        const seen = new Set([...cloned.querySelectorAll('img')].map((i) => i.getAttribute('data-original') || i.getAttribute('src') || ''));
        const galleryLines = [];
        for (const img of extraImgs) {
          const src = img.getAttribute('data-original') || img.getAttribute('data-actualsrc') || img.getAttribute('src') || '';
          if (!src || seen.has(src)) continue;
          seen.add(src);
          const wrap = document.createElement('div');
          wrap.appendChild(img.cloneNode(true));
          const md = turndownService.turndown(wrap);
          if (md) galleryLines.push(md);
        }
        if (galleryLines.length > 0) {
          body += `\n\n${galleryLines.join('\n\n')}`;
        }
      }

      for (const card of getPinLinkCards(root)) {
        const wrap = document.createElement('div');
        wrap.appendChild(card.cloneNode(true));
        body += `\n\n${turndownService.turndown(wrap)}`;
      }

      // 什么都没取到就报失败，不给一个空文件
      if (!body.trim()) return failureResult();

      // Optional top comments
      if (opts.includeComments) {
        const target = parseCommentTarget(window.location.pathname, 'pin');
        if (target) {
          const comments = await fetchTopComments({
            ...target,
            limit: opts.maxComments,
          });
          body += formatCommentsMarkdown(comments);
        }
      }

      const frontMatter = buildFrontMatter({
        title,
        author,
        authorUrl,
        url: sourceUrl,
        createdTime,
        editedTime,
        type: 'pin',
      }, opts);

      const markdown = tidyMarkdown(`${frontMatter}${body}`);
      const filename = renderFilename(opts.filenameTemplate, {
        title,
        author,
        type: 'pin',
      });
      const images = downloadImages && turndownService.imageCollector
        ? turndownService.imageCollector.images
        : [];

      return {
        success: true,
        data: {
          content: markdown,
          filename,
          title,
          author,
          type: 'pin',
          images,
          downloadImages,
          imageDir,
        },
      };
    } catch (error) {
      return { success: false, error: '导出想法时发生错误: ' + error.message };
    }
  },
};
