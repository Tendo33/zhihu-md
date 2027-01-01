/**
 * Question Page Exporter Module
 * Handles export for multiple answers on question pages
 */

import { capAnswerCount } from '../../../lib/answer-limit.js';
import { stopIfCanceled } from '../../../lib/cancel.js';
import {
  DEFAULT_FILENAME_TEMPLATE,
  buildFrontMatter,
  normalizeFrontMatterStyle,
  normalizeMinVoteCount,
  renderFilename,
  yamlQuote,
} from '../../../lib/export-options.js';
import { failureResult } from '../../../lib/failure-reason.js';
import { loadExportSettings } from '../../../lib/settings.js';
import { partialHint, partialText } from '../../../lib/partial-export.js';
import { parseHtmlInert } from '../../../lib/safe-dom.js';
import { ArticleExporter } from './article.js';
import { cleanFilename } from '../constants.js';
import { PageDetector } from '../detector.js';
import { createTurndownService, tidyMarkdown } from '../turndown-rules.js';
import {
  answerIdFromItem,
  authorHomeLine,
  authorUrlFromApi,
  cleanText,
  fetchAnswerRecord,
  findAuthorName,
  findAuthorUrl,
  findExpandButton,
  formatUnixTime,
  pageQuestionFeeds,
  parseZhihuTime,
} from '../zhihu-dom.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** 让出主线程。不用 setTimeout：标签页切到后台后它每次要等约 1 秒，回答多时会慢很多 */
const yieldToPage = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});
const UNLIMITED_CAP = 1000;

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

export const QuestionExporter = {
  readAnswer(answerItem) {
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
  },

  renderAnswer(record, questionId, turndownService) {
    const clonedContent = ArticleExporter.preprocessContainer(record.contentEl);
    return {
      id: record.id,
      author: record.author,
      authorUrl: record.authorUrl || '',
      createdTime: record.createdTime,
      editedTime: record.editedTime,
      voteCount: Number(record.voteCount) || 0,
      url: answerUrl(questionId, record.id),
      content: turndownService.turndown(clonedContent),
    };
  },

  /** 页面上没有主页链接时，用接口里的 url_token 补上。已有的页面链接优先。 */
  attachAuthorUrl(record, authorUrl) {
    if (!record || record.authorUrl || !authorUrl) return record;
    return { ...record, authorUrl };
  },

  getPageDeclaredAnswerCount() {
    const candidates = [
      '.QuestionAnswers-answers h4',
      '.List-headerText',
      '.QuestionAnswerStatus',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el) {
        const match = el.textContent.match(/(\d[\d,]*)\s*个回答/);
        if (match) return parseInt(match[1].replace(/,/g, ''), 10);
      }
    }
    for (const heading of document.querySelectorAll('h4')) {
      const match = heading.textContent.match(/(\d[\d,]*)\s*个回答/);
      if (match) return parseInt(match[1].replace(/,/g, ''), 10);
    }
    return 0;
  },

  /** 弹窗用：问题没有作者，另给页面上写的回答总数（读不到为 0） */
  getInfo() {
    const info = ArticleExporter.getArticleInfo();
    if (!info.success) return info;
    return { ...info, data: { ...info.data, author: '', answerCount: this.getPageDeclaredAnswerCount() } };
  },

  async expandQuestionDetail() {
    const rich = document.querySelector('.QuestionRichText');
    if (!rich) return null;
    const button = findExpandButton(rich);
    if (button && rich.classList.contains('QuestionRichText--collapsed')) {
      button.click();
      const start = Date.now();
      const before = cleanText(rich).length;
      while (Date.now() - start < 2500) {
        const opened = !rich.classList.contains('QuestionRichText--collapsed');
        if (opened && cleanText(rich).length > before) break;
        await sleep(100);
      }
    }
    return rich;
  },

  async expandVisibleAnswers() {
    const pending = [];
    for (const item of document.querySelectorAll('.AnswerItem')) {
      const button = findExpandButton(item);
      const content = item.querySelector('.RichText, .RichContent-inner');
      if (!button || !content) continue;
      const before = cleanText(content).length;
      try {
        button.click();
      } catch {
        continue;
      }
      pending.push({ content, before });
    }
    if (pending.length === 0) return;
    const start = Date.now();
    while (Date.now() - start < 1200) {
      const waiting = pending.some(({ content, before }) => cleanText(content).length <= before + 20);
      if (!waiting) break;
      await sleep(100);
    }
  },

  async exportMultipleAnswers(downloadImages = false, overrides = {}, onProgress = () => {}, signal = undefined) {
    const pageType = PageDetector.detectPageType();
    if (pageType !== 'question') {
      return ArticleExporter.exportMarkdown(downloadImages, overrides);
    }

    try {
      const exportOpts = await loadExportSettings(overrides);
      const maxAnswerCount = capAnswerCount(exportOpts.maxAnswerCount); // 旧值或同步来的大数字也截到 1000
      const imageDir = exportOpts.imageDir;

      const questionId = window.location.pathname.match(/\/question\/(\d+)/)?.[1] || '';
      const minVoteCount = normalizeMinVoteCount(exportOpts.minVoteCount);
      const declared = this.getPageDeclaredAnswerCount();
      const targetCount = maxAnswerCount === 0
        ? Math.min(declared > 0 ? declared : UNLIMITED_CAP, UNLIMITED_CAP)
        : maxAnswerCount;
      const fetchTargetCount = minVoteCount > 0
        ? Math.min(Math.max(targetCount * 3, 60), UNLIMITED_CAP)
        : targetCount;

      // 有赞数门槛时要多看几倍才挑得够，只能说看过多少
      const tell = (done) => !signal?.aborted && onProgress({
        stage: 'items', done, answers: true, limit: targetCount, known: declared, min: minVoteCount,
        total: declared && !minVoteCount ? Math.max(done, Math.min(declared, targetCount)) : 0,
      });
      tell(0);
      const [detailEl, feedState] = await Promise.all([
        this.expandQuestionDetail().then(async (detail) => {
          await this.expandVisibleAnswers();
          return detail;
        }),
        questionId && targetCount > 0
          ? pageQuestionFeeds({
            questionId,
            targetCount: fetchTargetCount,
            signal,
            onPage: tell,
          })
          : { rows: [], isEnd: true },
      ]);

      stopIfCanceled(signal); // 用户取消了：没人等这份内容，不再往下取
      const turndownService = createTurndownService(downloadImages, imageDir);
      const domById = new Map();
      for (const item of document.querySelectorAll('.AnswerItem')) {
        const record = this.readAnswer(item);
        if (record) domById.set(record.id, record);
      }

      const title = ArticleExporter.getTitle('question') || '未知问题';
      const date = new Date().toISOString().split('T')[0];
      let detailMarkdown = '';
      if (detailEl) {
        const clone = detailEl.cloneNode(true);
        clone.querySelectorAll('button, svg').forEach((el) => el.remove());
        detailMarkdown = turndownService.turndown(ArticleExporter.preprocessContainer(clone));
      }

      let answers = [];
      if (questionId && targetCount > 0) {
        const seen = new Set();
        // Fetch missing bodies concurrently, then render in feed order so image
        // filenames and Markdown are independent of network completion order.
        const rows = feedState.rows;
        const batchSize = 8;
        for (let i = 0; i < rows.length && answers.length < targetCount; i += batchSize) {
          stopIfCanceled(signal);
          const batch = rows.slice(i, i + batchSize);
          const sources = await Promise.all(batch.map(resolveFeedSource));
          let sliceStarted = performance.now();
          for (const [index, target] of batch.entries()) {
            if (performance.now() - sliceStarted >= 8) {
              await yieldToPage();
              sliceStarted = performance.now();
            }
            const record = this.renderFeedRecord(target, sources[index], questionId, turndownService, domById);
            if (!record || seen.has(record.id)) continue;
            seen.add(record.id);
            if (minVoteCount > 0 && (Number(record.voteCount) || 0) < minVoteCount) continue;
            answers.push(record);
            if (answers.length >= targetCount) break;
          }
        }
        if (!feedState.isEnd && answers.length > 0 && answers.length < targetCount) {
          for (const record of domById.values()) {
            if (seen.has(record.id)) continue;
            seen.add(record.id);
            if (minVoteCount > 0 && (Number(record.voteCount) || 0) < minVoteCount) continue;
            answers.push(this.renderAnswer(record, questionId, turndownService));
            if (answers.length >= targetCount) break;
          }
        }
      }

      if (answers.length === 0) {
        const domRecords = [...domById.values()];
        const filteredDom = minVoteCount > 0
          ? domRecords.filter((r) => (Number(r.voteCount) || 0) >= minVoteCount)
          : domRecords;
        answers = (filteredDom.length > 0 ? filteredDom : domRecords)
          .slice(0, targetCount)
          .map((record) => this.renderAnswer(record, questionId, turndownService));
      }
      const truncated = Boolean(questionId) && !feedState.isEnd && answers.length > 0;
      // 发版 QA ZR-02：分页接口中途失败且没凑够条数 → 部分失败，正文末尾写明，UI 不显示成功
      const pagesMissing = truncated && feedState.failedPage > 0 && answers.length < targetCount
        ? { exported: answers.length, total: declared > answers.length ? Math.min(declared, targetCount) : targetCount, failedPage: feedState.failedPage, reason: feedState.failedReason }
        : null;

      if (answers.length === 0) {
        return failureResult();
      }
      // 单独取全文失败的回答只有开头，也算没导全
      const cut = answers.filter((answer) => answer.cut).length;
      const partial = cut > 0
        ? { total: answers.length, ...pagesMissing, exported: answers.length - cut }
        : pagesMissing;

      const useCustomFm = normalizeFrontMatterStyle(exportOpts.frontMatterStyle) === 'obsidian' || Boolean(exportOpts.customTags);
      let markdown = useCustomFm
        ? `${buildFrontMatter({
          title,
          url: window.location.href,
          date,
          type: 'question',
          extra: { answer_count: answers.length, ...(truncated ? { truncated: true } : {}) },
        }, exportOpts)}# ${title}\n\n`
        : `---
title: ${yamlQuote(title)}
url: ${yamlQuote(window.location.href)}
date: ${date}
answer_count: ${answers.length}${truncated ? '\ntruncated: true' : ''}
---

# ${title}

`;
      if (detailMarkdown.trim()) {
        markdown += `## 问题描述

${detailMarkdown}

`;
      }

      answers.forEach((answer) => {
        // 标题写作者和赞同数，大纲里就能挑回答
        markdown += `---

## ${answer.author}${answer.voteCount > 0 ? ` · ${answer.voteCount} 赞同` : ''}

**作者**: ${answer.author}`;
        if (answer.authorUrl) markdown += authorHomeLine(answer.authorUrl);
        if (answer.createdTime) markdown += `  \n**创建于**: ${answer.createdTime}`;
        if (answer.editedTime) markdown += `  \n**编辑于**: ${answer.editedTime}`;
        if (answer.url) markdown += `  \n**链接**: [查看回答](${answer.url})`;
        markdown += `

${answer.content}

${answer.cut ? `> 这个回答只取到了开头，[查看全文](${answer.url})。\n\n` : ''}`;
      });

      if (partial) {
        markdown += `---

> 部分导出：${partialText(partial)}。${partialHint(partial)}。
`;
      }

      markdown = tidyMarkdown(markdown);
      const images = downloadImages && turndownService.imageCollector
        ? turndownService.imageCollector.images
        : [];
      const customTpl = exportOpts.filenameTemplate && exportOpts.filenameTemplate !== DEFAULT_FILENAME_TEMPLATE;
      const filename = customTpl
        ? renderFilename(exportOpts.filenameTemplate, { title, author: 'zhihu', type: 'question' })
        : `${cleanFilename(title)} 多回答.md`;

      return {
        success: true,
        data: {
          content: markdown,
          filename,
          title,
          author: '知乎',
          type: 'question',
          images,
          downloadImages: downloadImages && images.length > 0,
          imageDir,
          ...(partial ? { partial } : {}),
          ...(truncated ? { truncated: { exported: answers.length, total: declared, limit: targetCount, reason: 'limit' } } : {}),
        }
      };
    } catch (error) {
      return { success: false, error: '导出失败: ' + error.message };
    }
  },

  async recordFromFeed(target, questionId, turndownService, domById) {
    const source = await resolveFeedSource(target);
    return this.renderFeedRecord(target, source, questionId, turndownService, domById);
  },

  renderFeedRecord(target, source, questionId, turndownService, domById) {
    const id = String(target.id);
    const dom = domById.get(id);
    // 页面作者块没有链接时，用这条回答接口里的 url_token。选正文之前就算好，避免页面正文更长时把主页丢掉。
    const authorUrl = dom?.authorUrl || authorUrlFromApi(source.author) || '';
    // perf：API 正文只解析一次；只有页面上也有这条回答时才需要比较两边的可见文本长度
    let holder = null;
    if (source.content) {
      holder = parseHtmlInert(source.content);
    }
    const domTextLen = dom ? cleanText(dom.contentEl).length : 0;
    const voteCount = Number(source.voteup_count ?? target.voteup_count ?? dom?.voteCount ?? 0) || 0;
    // Visible text, not innerHTML: lazy-image attributes make a short answer look complete.
    if (dom && domTextLen > 0 && domTextLen >= (holder ? cleanText(holder).length : 0)) {
      const rendered = this.attachAuthorUrl(this.renderAnswer(dom, questionId, turndownService), authorUrl);
      return { ...rendered, voteCount: Math.max(voteCount, rendered.voteCount || 0) };
    }
    if (!source.content && !source.excerpt) {
      if (!dom) return null;
      const rendered = this.attachAuthorUrl(this.renderAnswer(dom, questionId, turndownService), authorUrl);
      return { ...rendered, voteCount: Math.max(voteCount, rendered.voteCount || 0) };
    }

    if (!holder) {
      holder = document.createElement('div');
      const paragraph = document.createElement('p');
      paragraph.textContent = source.excerpt || '';
      holder.appendChild(paragraph);
    }
    const prepared = ArticleExporter.preprocessContainer(holder);
    const createdTime = formatUnixTime(source.created_time);
    const editedTime = source.updated_time && source.updated_time !== source.created_time
      ? formatUnixTime(source.updated_time)
      : '';
    return {
      id,
      author: source.author?.name || dom?.author || '匿名用户',
      authorUrl,
      createdTime: createdTime || dom?.createdTime || '',
      editedTime: editedTime || dom?.editedTime || '',
      voteCount,
      url: answerUrl(questionId, id),
      content: turndownService.turndown(prepared),
      ...(source.cut ? { cut: true } : {}),
    };
  },
};

async function resolveFeedSource(target) {
  if (target.content_need_truncated || !target.content) {
    const full = await fetchAnswerRecord(String(target.id));
    if (full?.content) return full;
    return { ...target, cut: true }; // 只有开头或摘要
  }
  return target;
}

function answerUrl(questionId, answerId) {
  if (!questionId || !answerId) return '';
  return `https://www.zhihu.com/question/${questionId}/answer/${answerId}`;
}
