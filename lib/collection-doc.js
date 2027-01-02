/**
 * 收藏夹、专栏目录、作者文章：接口返回的一页怎么读、取到的条目怎么排成 Markdown。
 * 页面脚本（复制、Agent 导出）和后台的分页任务共用；不碰 DOM。
 */
import { buildFrontMatter, renderFilename, sanitizeFilenameSegment } from './export-options.js';
import { ledgerItemKey } from './sync-ledger.js';
import { authorHomeLine, tidyMarkdown } from './tidy-markdown.js';

export const PAGE_SIZE = 20;

function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const LIST_PATHS = { collection: 'collections', column: 'columns' };

export function pageUrl(kind, id, offset = 0) {
  const page = `offset=${offset}&limit=${PAGE_SIZE}`;
  // 作者的文章列表默认只给摘要，要写明带正文
  if (kind === 'people') return `https://www.zhihu.com/api/v4/members/${encodeURIComponent(id)}/articles?include=data[*].content,created,updated&${page}&sort_by=created`;
  return `https://www.zhihu.com/api/v4/${LIST_PATHS[kind]}/${encodeURIComponent(id)}/items?${page}`;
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
    files.push({ filename: fileName, content, ...(item.images?.length ? { images: item.images } : {}) });
    const authorNote = item.author ? ` — ${item.author}` : '';
    indexLines.push(`${index + 1}. [${item.title || fileName}](./${encodeURI(fileName)})${authorNote}`);
  });

  files.unshift({ filename: 'INDEX.md', content: `${indexLines.join('\n')}\n` });
  return { folderName, files };
}

/** 写在只有开头的条目后面 */
export const onlyTheStart = (url) => `\n\n> 这一条只取到了开头，${url ? `[查看全文](${url})` : '请到知乎查看全文'}。`;

/** 每条内容的脚注都从 [^1] 编起，合成一篇会撞号：按全文重新编号。代码里的 [^1] 不动 */
function createFootnoteNumbering() {
  let next = 1;
  return (bodyMd) => {
    const parts = bodyMd.split(/(^```[^\n]*\n[\s\S]*?^```$|`[^`\n]+`)/m);
    const ids = new Map();
    parts.forEach((part, i) => {
      if (i % 2) return;
      for (const [, id] of part.matchAll(/^\[\^(\d+)\]:/gm)) if (!ids.has(id)) ids.set(id, next++);
    });
    if (!ids.size) return bodyMd;
    return parts.map((part, i) => (i % 2 ? part : part.replace(/\[\^(\d+)\]/g, (mark, id) => (ids.has(id) ? `[^${ids.get(id)}]` : mark)))).join('');
  };
}

/**
 * @param {object[]} items { id, type, title, url, author, authorUrl, time, bodyMd, images? }
 * @returns 和其他页面类型的导出结果同一形状
 */
export function composeCollection({ title: baseTitle, author, sourceUrl, pageType, items, opts, source = '', incremental = null, truncated = null, partial = null }) {
  const unread = items.filter((item) => item.unread).length; // 没取到正文的：提示用户，也不记账（留空位，预览里挑着存时靠位置对应）
  const missed = unread ? `，另有 ${unread} 条没取到正文` : '';
  const title = incremental ? `${baseTitle} - 新增 ${localDate()}` : baseTitle;
  let markdown = buildFrontMatter({
    title,
    author,
    url: sourceUrl,
    type: pageType,
    extra: {
      type: pageType,
      count: items.length,
      ...(truncated ? { truncated: true } : {}),
      ...(incremental ? { incremental: true } : {}),
    },
  }, opts);

  markdown += `# ${title}\n\n`;
  markdown += incremental
    ? `> 新增 ${items.length - unread} 条内容${missed}（已跳过 ${incremental.skipped} 条之前导出过的）\n\n---\n\n`
    : `> 共导出 ${items.length - unread} 条内容${missed}\n\n---\n\n`;
  const numberFootnotes = createFootnoteNumbering();
  items.forEach((item, index) => {
    markdown += `## ${index + 1}. ${item.title}\n\n`;
    if (item.url) markdown += `**链接**: ${item.url}  \n`;
    markdown += `**作者**: ${item.author}`;
    markdown += authorHomeLine(item.authorUrl);
    if (item.time) markdown += `  \n**时间**: ${item.time}`;
    markdown += '\n\n';
    if (item.bodyMd) markdown += `${numberFootnotes(item.bodyMd)}\n\n`;
    markdown += '---\n\n';
  });

  const splitBundle = opts.splitCollectionExport
    ? buildSplitCollectionFiles({ title, author, sourceUrl, pageType, items, opts })
    : null;
  return {
    content: tidyMarkdown(markdown),
    filename: renderFilename(opts.filenameTemplate, { title, author, type: pageType }),
    title,
    author,
    type: pageType,
    count: items.length,
    images: items.flatMap((item) => item.images || []),
    ...(splitBundle ? { splitFiles: splitBundle.files, folderName: splitBundle.folderName } : {}),
    ...(incremental ? { incremental } : {}),
    ...(source ? { syncCommit: { source, title: baseTitle, keys: items.map((item) => (item.unread ? '' : ledgerItemKey(item))) } } : {}),
    ...(truncated ? { truncated } : {}),
    ...(partial || unread ? { partial: { total: items.length, ...partial, exported: (partial?.exported ?? items.length) - unread } } : {}),
  };
}
