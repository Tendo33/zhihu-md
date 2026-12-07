/**
 * Optional top comments fetcher & Markdown formatter for Zhihu articles, answers, and pins.
 * Pure fetch-injectable module (no chrome.* dependency) so unit tests run cleanly in Node.
 */

import { DEFAULT_MAX_COMMENTS, normalizeCommentCount } from '../../lib/export-options.js';
import { authorUrlFromApi, formatUnixTime } from './zhihu-dom.js';

const RESOURCE_MAP = {
  column: 'articles',
  article: 'articles',
  articles: 'articles',
  answer: 'answers',
  answers: 'answers',
  pin: 'pins',
  pins: 'pins',
};

/**
 * Extract resource type & numeric ID from a Zhihu pathname.
 * @param {string} pathname
 * @param {string} pageType
 * @returns {{ resourceType: string, resourceId: string } | null}
 */
export function parseCommentTarget(pathname, pageType) {
  const path = String(pathname || '');
  if (pageType === 'column') {
    const id = path.match(/\/p\/(\d+)/)?.[1];
    return id ? { resourceType: 'articles', resourceId: id } : null;
  }
  if (pageType === 'answer') {
    const id = path.match(/\/answer\/(\d+)/)?.[1];
    return id ? { resourceType: 'answers', resourceId: id } : null;
  }
  if (pageType === 'pin') {
    const id = path.match(/\/pin\/(\d+)/)?.[1];
    return id ? { resourceType: 'pins', resourceId: id } : null;
  }
  return null;
}

/**
 * Strip basic HTML from Zhihu comment content into clean inline Markdown text.
 * @param {string} html
 * @returns {string}
 */
export function htmlCommentToText(html) {
  if (!html) return '';
  let text = String(html);
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n');
  text = text.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const cleanLabel = label.replace(/<[^>]+>/g, '').trim();
    if (!cleanLabel) return '';
    if (/^https?:\/\//i.test(href)) return `[${cleanLabel}](${href})`;
    return cleanLabel;
  });
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function normalizeCommentRow(row) {
  if (!row || typeof row !== 'object') return null;
  const member = row.author?.member || row.author || {};
  const author = String(member.name || row.author_name || '知乎用户').trim();
  const authorUrl = authorUrlFromApi(member);
  const content = htmlCommentToText(row.content || '');
  if (!content) return null;
  const likes = Number(row.like_count ?? row.vote_count ?? 0) || 0;
  const createdTime = formatUnixTime(row.created_time);
  const childComments = Array.isArray(row.child_comments)
    ? row.child_comments
      .map((child) => {
        const cm = child?.author?.member || child?.author || {};
        const replyTo = child?.reply_to_author?.member?.name || child?.reply_to_author?.name || '';
        const text = htmlCommentToText(child?.content || '');
        if (!text) return null;
        return {
          author: String(cm.name || '知乎用户').trim(),
          replyTo: String(replyTo || '').trim(),
          content: text,
          likes: Number(child?.like_count ?? child?.vote_count ?? 0) || 0,
        };
      })
      .filter(Boolean)
    : [];
  return {
    id: String(row.id || ''),
    author,
    authorUrl,
    content,
    likes,
    createdTime,
    childComments,
  };
}

/**
 * Fetch top root comments for an article, answer, or pin.
 * Gracefully returns [] if Zhihu returns an error or empty list.
 * @param {{ resourceType: string, resourceId: string, limit?: number, fetchImpl?: typeof fetch }} params
 * @returns {Promise<Array>}
 */
export async function fetchTopComments({ resourceType, resourceId, limit = DEFAULT_MAX_COMMENTS, fetchImpl = fetch }) {
  const apiType = RESOURCE_MAP[resourceType];
  if (!apiType || !resourceId) return [];
  const cap = normalizeCommentCount(limit);
  const rows = [];
  const seen = new Set();

  const endpoints = [
    `https://www.zhihu.com/api/v4/comment_v5/${apiType}/${resourceId}/root_comments?order_by=score&limit=${Math.min(cap, 20)}`,
    `https://www.zhihu.com/api/v4/${apiType}/${resourceId}/root_comments?order=normal&limit=${Math.min(cap, 20)}&offset=0&status=open`,
  ];

  for (const startUrl of endpoints) {
    let url = startUrl;
    let pages = 0;
    let endpointOk = false;

    while (url && rows.length < cap && pages < 6) {
      pages += 1;
      let res;
      try {
        res = await fetchImpl(url, { credentials: 'include' });
      } catch {
        break;
      }
      if (!res?.ok || typeof res.json !== 'function') break;
      let json;
      try {
        json = await res.json();
      } catch {
        break;
      }
      if (!json || !Array.isArray(json.data)) break;
      endpointOk = true;
      for (const item of json.data) {
        const normalized = normalizeCommentRow(item);
        if (!normalized) continue;
        const key = normalized.id || `${normalized.author}:${normalized.content.slice(0, 40)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(normalized);
        if (rows.length >= cap) break;
      }
      if (json.paging?.is_end || !json.paging?.next) break;
      url = json.paging.next;
    }

    if (endpointOk) break;
  }

  return rows;
}

/**
 * Format normalized comments into a clean Markdown appendix section.
 * @param {Array} comments
 * @returns {string}
 */
export function formatCommentsMarkdown(comments) {
  if (!Array.isArray(comments) || comments.length === 0) return '';
  const blocks = [`\n\n---\n\n## 精选评论（${comments.length} 条）\n`];
  comments.forEach((c, idx) => {
    const authorPart = c.authorUrl ? `[${c.author}](${c.authorUrl})` : `**${c.author}**`;
    const meta = [authorPart];
    if (c.likes > 0) meta.push(`👍 ${c.likes}`);
    if (c.createdTime) meta.push(c.createdTime);
    blocks.push(`### ${idx + 1}. ${meta.join(' · ')}\n`);
    blocks.push(`${c.content}\n`);
    if (c.childComments && c.childComments.length > 0) {
      for (const child of c.childComments.slice(0, 3)) {
        const prefix = child.replyTo ? `**${child.author}** 回复 **${child.replyTo}**` : `**${child.author}**`;
        const likes = child.likes > 0 ? `（👍 ${child.likes}）` : '';
        blocks.push(`> ${prefix}${likes}：${child.content.replace(/\n+/g, ' ')}\n`);
      }
    }
  });
  return blocks.join('\n');
}
