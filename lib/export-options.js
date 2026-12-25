/**
 * Output customization helpers shared by extension exporters, options UI, and MCP server.
 * Pure ESM (no chrome.* dependency) so Node tests and MCP tools can import directly.
 */

export const DEFAULT_FILENAME_TEMPLATE = '{title}';
export const DEFAULT_FRONT_MATTER_STYLE = 'standard'; // 'standard' | 'obsidian'
export const DEFAULT_INCLUDE_COMMENTS = false;
export const DEFAULT_MAX_COMMENTS = 20;
export const MAX_COMMENTS_LIMIT = 100;
export const DEFAULT_MIN_VOTE_COUNT = 0;
export const MAX_MIN_VOTE_COUNT = 1000000;
export const DEFAULT_SPLIT_COLLECTION_EXPORT = false;
export const DEFAULT_THEME_PREFERENCE = 'auto'; // 'auto' | 'light' | 'dark'

export const DEFAULT_EXPORT_OPTIONS = Object.freeze({
  filenameTemplate: DEFAULT_FILENAME_TEMPLATE,
  frontMatterStyle: DEFAULT_FRONT_MATTER_STYLE,
  customTags: '',
  includeComments: DEFAULT_INCLUDE_COMMENTS,
  maxComments: DEFAULT_MAX_COMMENTS,
  minVoteCount: DEFAULT_MIN_VOTE_COUNT,
  splitCollectionExport: DEFAULT_SPLIT_COLLECTION_EXPORT,
  incrementalSync: false,
});

/**
 * Estimate word count, LLM token count (~1.5 tokens/CJK char, ~1 token/4 Latin chars),
 * and reading time for a Markdown document in a single O(N) pass.
 * @param {string} markdown
 * @returns {{ chars: number, words: number, estimatedTokens: number, readingMinutes: number }}
 */
export function estimateMarkdownStats(markdown) {
  const text = String(markdown || '');
  const chars = text.length;
  if (!chars) return { chars: 0, words: 0, estimatedTokens: 0, readingMinutes: 0 };
  let cjk = 0;
  let nonCjkNonSpace = 0;
  let latinWords = 0;
  let inWord = false;
  for (let i = 0; i < chars; i += 1) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff)
      || (code >= 0x3400 && code <= 0x4dbf)
      || (code >= 0x3040 && code <= 0x30ff)
      || (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk += 1;
      inWord = false;
    } else if (code <= 32) {
      inWord = false;
    } else {
      nonCjkNonSpace += 1;
      const isAlphaNum = (code >= 48 && code <= 57)
        || (code >= 65 && code <= 90)
        || (code >= 97 && code <= 122)
        || code >= 0x00c0;
      if (isAlphaNum) {
        if (!inWord) {
          latinWords += 1;
          inWord = true;
        }
      } else {
        inWord = false;
      }
    }
  }
  const words = cjk + latinWords;
  const estimatedTokens = Math.max(1, Math.round(cjk * 1.5 + nonCjkNonSpace / 4));
  const readingMinutes = Math.max(1, Math.ceil(cjk / 400 + latinWords / 220));
  return { chars, words, estimatedTokens, readingMinutes };
}

/**
 * Format an estimated token count into a compact label (e.g. "~4.2k tokens").
 * @param {number} tokens
 * @returns {string}
 */
export function formatTokenCount(tokens) {
  const n = Number(tokens) || 0;
  if (n >= 10000) return `~${Math.round(n / 1000)}k tokens`;
  if (n >= 1000) return `~${(n / 1000).toFixed(1).replace(/\.0$/, '')}k tokens`;
  return `~${n} tokens`;
}

const FILENAME_TEMPLATE_MAX_LEN = 120;

/**
 * Clean a filename segment: characters the filesystem refuses become spaces, everything else stays as written.
 * All three extensions name files this way.
 * @param {string} value
 * @param {number} [maxLen=100]
 * @returns {string}
 */
export function sanitizeFilenameSegment(value, maxLen = 100) {
  const cleaned = String(value ?? '')
    // 零宽空格、软连字符、残缺的代理项看不见，Firefox 还会因此拒绝整个下载。组合 emoji 和波斯文要用的 U+200C/U+200D 留着，Firefox 下载时由 downloadFilename 去掉
    .replace(/(?![\u200c\u200d])[\p{Cf}\p{Cs}\u0080-\u009f]/gu, '')
    // eslint-disable-next-line no-control-regex -- control characters are illegal in filenames
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+/, '');
  return Array.from(cleaned).slice(0, maxLen).join('').replace(/[\s.]+$/, '');
}

/**
 * Normalize a user-supplied filename template.
 * @param {string} raw
 * @returns {{ template: string, error: string }}
 */
export function normalizeFilenameTemplate(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { template: DEFAULT_FILENAME_TEMPLATE, error: '' };
  if (trimmed.length > FILENAME_TEMPLATE_MAX_LEN) {
    return { template: DEFAULT_FILENAME_TEMPLATE, error: 'too_long' };
  }
  if (/[/\\]/.test(trimmed)) {
    return { template: DEFAULT_FILENAME_TEMPLATE, error: 'slash' };
  }
  return { template: trimmed, error: '' };
}

/**
 * Render an output `.md` filename from a template and page metadata.
 * Supported placeholders: {title}, {author}, {date}, {type}.
 * @param {string} template
 * @param {{ title?: string, author?: string, date?: string, type?: string }} [meta]
 * @returns {string}
 */
export function renderFilename(template, meta = {}) {
  const { template: safeTemplate } = normalizeFilenameTemplate(template);
  const dateStr = meta.date || new Date().toISOString().split('T')[0];
  const replacements = {
    title: sanitizeFilenameSegment(meta.title || 'zhihu-article', 90) || 'zhihu-article',
    author: sanitizeFilenameSegment(meta.author || 'unknown', 40) || 'unknown',
    date: sanitizeFilenameSegment(dateStr, 20) || dateStr,
    type: sanitizeFilenameSegment(meta.type || 'article', 24) || 'article',
  };

  let rendered = safeTemplate.replace(/\{(title|author|date|type)\}/gi, (_, key) => {
    return replacements[key.toLowerCase()] || '';
  });

  // Strip trailing .md if user wrote `{title}.md` so we never double-suffix
  rendered = rendered.replace(/\.md$/i, '');
  const cleaned = sanitizeFilenameSegment(rendered, 100) || replacements.title;
  return `${cleaned}.md`;
}

/**
 * Normalize Front Matter style.
 * @param {string} value
 * @returns {'standard'|'obsidian'}
 */
export function normalizeFrontMatterStyle(value) {
  return value === 'obsidian' ? 'obsidian' : 'standard';
}

/**
 * Parse comma-separated custom tags into a clean deduplicated string array.
 * @param {string|string[]} raw
 * @returns {string[]}
 */
export function parseCustomTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,，\n]/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = String(item ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '-');
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Normalize comment count limit (1..100).
 * @param {number|string} raw
 * @returns {number}
 */
export function normalizeCommentCount(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX_COMMENTS;
  return Math.min(MAX_COMMENTS_LIMIT, Math.floor(n));
}

/**
 * Normalize minimum upvote filter for question answers (0 = no filter).
 * @param {number|string} raw
 * @returns {number}
 */
export function normalizeMinVoteCount(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_MIN_VOTE_COUNT;
  return Math.min(MAX_MIN_VOTE_COUNT, Math.floor(n));
}

/**
 * Normalize UI theme preference ('auto' | 'light' | 'dark').
 * @param {string} raw
 * @returns {'auto'|'light'|'dark'}
 */
export function normalizeThemePreference(raw) {
  if (raw === 'light' || raw === 'dark') return raw;
  return DEFAULT_THEME_PREFERENCE;
}

/**
 * Apply theme preference to a document root via data-theme attribute.
 * @param {string} raw
 * @param {Document|null} [doc]
 * @returns {'auto'|'light'|'dark'}
 */
export function applyThemePreference(raw, doc = typeof document !== 'undefined' ? document : null) {
  const pref = normalizeThemePreference(raw);
  const root = doc?.documentElement;
  if (root) {
    if (pref === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', pref);
  }
  return pref;
}

export function yamlQuote(value) {
  const text = String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
  return `"${text}"`;
}

/**
 * Build YAML Front Matter block supporting both Standard (backward-compatible) and Obsidian presets.
 * @param {object} meta
 * @param {string} meta.title
 * @param {string} [meta.author]
 * @param {string} [meta.authorUrl]
 * @param {string} meta.url
 * @param {string} [meta.createdTime]
 * @param {string} [meta.editedTime]
 * @param {string} [meta.type]
 * @param {string} [meta.date]
 * @param {Record<string, string|number|boolean>} [meta.extra]
 * @param {object} [options]
 * @param {'standard'|'obsidian'} [options.frontMatterStyle='standard']
 * @param {string|string[]} [options.customTags='']
 * @returns {string}
 */
export function buildFrontMatter(meta = {}, options = {}) {
  const style = normalizeFrontMatterStyle(options.frontMatterStyle);
  const date = meta.date || new Date().toISOString().split('T')[0];
  const lines = ['---'];

  lines.push(`title: ${yamlQuote(meta.title || '未知标题')}`);
  lines.push(`url: ${yamlQuote(meta.url || '')}`);
  if (meta.author !== undefined) {
    lines.push(`authors: [${yamlQuote(meta.author || '未知')}]`);
  }
  if (meta.authorUrl) {
    lines.push(`author_url: ${yamlQuote(meta.authorUrl)}`);
  }
  lines.push(`date: ${date}`);
  if (meta.createdTime) {
    lines.push(`created: ${yamlQuote(meta.createdTime)}`);
  }
  if (meta.editedTime) {
    lines.push(`edited: ${yamlQuote(meta.editedTime)}`);
  }

  if (meta.extra && typeof meta.extra === 'object') {
    for (const [k, v] of Object.entries(meta.extra)) {
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'boolean' || typeof v === 'number') {
        lines.push(`${k}: ${v}`);
      } else {
        lines.push(`${k}: ${yamlQuote(v)}`);
      }
    }
  }

  const extraTags = parseCustomTags(options.customTags);
  if (style === 'obsidian') {
    const tags = parseCustomTags(['zhihu', meta.type || 'article', ...extraTags]);
    lines.push('source: "zhihu"');
    lines.push(`saved_at: ${yamlQuote(new Date().toISOString())}`);
    if (tags.length > 0) {
      lines.push('tags:');
      for (const t of tags) lines.push(`  - ${yamlQuote(t)}`);
    }
    if (meta.title) {
      lines.push('aliases:');
      lines.push(`  - ${yamlQuote(meta.title)}`);
    }
  } else if (extraTags.length > 0) {
    lines.push('tags:');
    for (const t of extraTags) lines.push(`  - ${yamlQuote(t)}`);
  }

  lines.push('---', '', '');
  return lines.join('\n');
}
