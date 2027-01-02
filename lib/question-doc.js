/** 一个问题和它的回答怎么排成 Markdown。插件导出问题页、to-md-mcp 转换存下来的问题页共用；不碰 DOM。 */
import { DEFAULT_FILENAME_TEMPLATE, buildFrontMatter, normalizeFrontMatterStyle, renderFilename, sanitizeFilenameSegment, yamlQuote } from './export-options.js';
import { authorHomeLine, tidyMarkdown } from './tidy-markdown.js';

const filled = (template, title) => (template && template !== DEFAULT_FILENAME_TEMPLATE
  ? renderFilename(template, { title, author: 'zhihu', type: 'question' })
  : `${sanitizeFilenameSegment(title) || 'zhihu-article'} 多回答.md`);

function frontMatter({ title, url, date, count, truncated, opts }) {
  if (normalizeFrontMatterStyle(opts.frontMatterStyle) === 'obsidian' || opts.customTags) {
    return buildFrontMatter({ title, url, date, type: 'question', extra: { answer_count: count, ...(truncated ? { truncated: true } : {}) } }, opts);
  }
  return `---
title: ${yamlQuote(title)}
url: ${yamlQuote(url)}
date: ${date}
answer_count: ${count}${truncated ? '\ntruncated: true' : ''}
---

`;
}

/**
 * @param {{ title: string, url: string, detailMarkdown?: string, truncated?: boolean, note?: string, includeMetadata?: boolean, opts?: object,
 *   answers: { author: string, authorUrl?: string, createdTime?: string, editedTime?: string, voteCount?: number, url?: string, content: string, cut?: boolean }[] }} question
 *   cut：这个回答只有开头；note：写在末尾的一句，说明哪里没取全
 */
export function composeQuestion({ title, url, detailMarkdown = '', answers, truncated = false, note = '', includeMetadata = true, opts = {} }) {
  const date = new Date().toISOString().split('T')[0];
  let markdown = `${includeMetadata ? frontMatter({ title, url, date, count: answers.length, truncated, opts }) : ''}# ${title}\n\n`;
  if (detailMarkdown.trim()) markdown += `## 问题描述\n\n${detailMarkdown}\n\n`;
  for (const answer of answers) {
    // 标题写作者和赞同数，大纲里就能挑回答
    markdown += `---\n\n## ${answer.author}${answer.voteCount > 0 ? ` · ${answer.voteCount} 赞同` : ''}\n\n**作者**: ${answer.author}`;
    if (answer.authorUrl) markdown += authorHomeLine(answer.authorUrl);
    if (answer.createdTime) markdown += `  \n**创建于**: ${answer.createdTime}`;
    if (answer.editedTime) markdown += `  \n**编辑于**: ${answer.editedTime}`;
    if (answer.url) markdown += `  \n**链接**: [查看回答](${answer.url})`;
    markdown += `\n\n${answer.content}\n\n${answer.cut ? `> 这个回答只取到了开头，[查看全文](${answer.url})。\n\n` : ''}`;
  }
  if (note) markdown += `---\n\n> ${note}\n`;
  return { content: tidyMarkdown(markdown), filename: filled(opts.filenameTemplate, title) };
}
