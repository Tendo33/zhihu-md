/**
 * Turndown Rules Module
 * Custom Turndown rules for converting Zhihu HTML to Markdown
 */

import TurndownService from '../../lib/turndown.min.js';
import { tidyMarkdown } from '../../lib/tidy-markdown.js';
import { DEFAULT_IMAGE_DIR, markdownImageUrl, normalizeImageDir } from '../../lib/image-pack.js';

/**
 * Configure Turndown with custom rules for Zhihu.
 * When downloadImages is true, collected image metadata is available via
 * turndownService.imageCollector.images after conversion.
 * @param {boolean} downloadImages - Whether to use local image paths
 * @returns {TurndownService}
 */
// batch8 ZB7-01：解开 link.zhihu.com 跳转后要重新序列化成合法 URL（空格、<、> 等保持百分号编码），
// 否则 `[卡片](https://a/b c?r=<x>)` 在 Markdown 里不是链接，<x> 还会变成 raw HTML。
// 只接受 http / https：跳转目标是别的协议（javascript:、data: 等）时退回原来的 link.zhihu.com 地址；
// 原始链接本身不是 http(s) 或解析不了时返回 ''，调用方只保留文字、不输出链接。
function toHttpUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    // 审查 P2：WHATWG 序列化不编码 ( )，不成对的括号会截断 Markdown 链接 `[t](https://a.com/b)c)`；
    // 拼进 Markdown 前统一编码成 %28 / %29（等价 URL，浏览器照常打开）
    return url.href.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
  } catch {
    return '';
  }
}

// 审查 P3①（lead 决定）：mailto: 保留为链接；#锚点在导出文件里没有意义，有意只留文字（走下面的 '' 分支）。
// ZB8-01（lead 决定）：tel: 和 mailto: 一样保留为链接。
// 只放行原链接本身是 mailto: / tel:；link.zhihu.com 的跳转目标仍然只接受 http(s)。
const OPAQUE_LINK_PROTOCOLS = new Set(['mailto:', 'tel:']);
function toOpaqueUrl(value) {
  try {
    const url = new URL(value);
    if (!OPAQUE_LINK_PROTOCOLS.has(url.protocol) || !url.pathname) return '';
    // 不透明路径里空格、<、>、括号等不会被自动编码，这里补上，保证 Markdown 链接不被截断、不变成 raw HTML
    return url.href.replace(/[\s()<>"]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  } catch {
    return '';
  }
}

export function normalizeZhihuHref(href = '') {
  let value = String(href).trim();
  if (/^(mailto|tel):/i.test(value)) return toOpaqueUrl(value);
  if (value.startsWith('//')) value = 'https:' + value;
  else if (value.startsWith('/')) value = 'https://www.zhihu.com' + value;
  const original = toHttpUrl(value);
  if (!original) return '';
  if (/^https?:\/\/link\.zhihu\.com\//.test(original)) {
    // 知乎有时把排版标签写进网址：https://<i>docs</i>.pytorch.org，不去掉就打不开
    const target = new URL(original).searchParams.get('target')?.replace(/^[^?#]*/, (path) => path.replace(/<(i|em)>([^<>]*)<\/\1>/g, '$2'));
    return (target && toHttpUrl(target.trim())) || original;
  }
  return original;
}

// 代码块外：去掉只含空白的行（连续 <br> 产生），压缩多余空行；代码块原样保留

/** 去掉首尾空白。结尾的控制空格「\ 」去掉空格后只剩反斜杠，会把收尾的 $ 转义掉，一起去掉；\\ 是换行，不动 */
const trimTex = (tex) => tex.trim().replace(/(?<!\\)((?:\\\\)*)\\(?:\s+\\)*$/, '$1').trimEnd();

export function createTurndownService(downloadImages = false, imageDir = DEFAULT_IMAGE_DIR) {
  const turndownService = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-'
  });

  // batch7 ZB6-03：正文里像 HTML 标签的「<T>」「<div>」「</x>」「<!--」「<?php」在支持 HTML 的渲染器（GitHub / Typora / Obsidian）
  // 会被当成标签吞掉；< 后紧跟字母、/、!、? 时写成 \<。turndown 只对非代码文本节点调用 escape，
  // 代码块、行内代码不经过这里；公式由单独规则输出，也不经过这里。> 不动（行首 > 仍由 turndown 转义，不重新引入 ZB5-03 去掉的 \>）。
  const baseEscape = turndownService.escape.bind(turndownService);
  turndownService.escape = (text) => baseEscape(text).replace(/<(?=[A-Za-z/!?])/g, '\\<');

  // Attach a per-instance image collector when download mode is enabled
  const dir = normalizeImageDir(imageDir).dir;
  const collector = downloadImages
    ? { images: [], addImage(url, filename) { this.images.push({ url, filename }); return `${dir}/${filename}`; } }
    : null;
  turndownService.imageCollector = collector;

  // Rule: Math formulas - extract LaTeX from data-tex attribute.
  // Display math used to live in .ztext-math-container. It is now a paragraph
  // whose only child is the formula.
  turndownService.addRule('zhihuMath', {
    filter: function(node) {
      return node.nodeType === 1 && node.hasAttribute('data-tex') &&
        (node.classList.contains('ztext-math') || node.children.length === 0);
    },
    replacement: function(content, node) {
      // $ 紧挨空白时 Obsidian 不当成公式；内容全是空白就不输出 $$
      return formulaMarkdown(node, trimTex(node.getAttribute('data-tex') || '') || trimTex(content), node.getAttribute('data-eeimg') === '2');
    }
  });

  // Rule: High-resolution images (with optional download support)
  turndownService.addRule('zhihuImage', {
    filter: 'img',
    replacement: function(content, node) {
      const src = node.getAttribute('data-original') ||
                  node.getAttribute('data-actualsrc') ||
                  node.getAttribute('data-src') ||
                  node.getAttribute('src');
      
      if (!src || src.startsWith('data:')) return '';
      
      const alt = node.getAttribute('alt') || '图片';
      let cleanSrc = src;
      if (cleanSrc.includes('zhimg.com')) {
        cleanSrc = cleanSrc.replace(/_\w+\./, '.');
      }
      
      // If download mode is enabled, collect image and use local path
      if (downloadImages && collector) {
        const urlParts = cleanSrc.split('/');
        let filename = urlParts[urlParts.length - 1].split('?')[0];
        const ext = filename.includes('.') ? '' : '.jpg';
        const index = collector.images.length + 1;
        filename = `img_${index.toString().padStart(3, '0')}_${filename}${ext}`;
        const localPath = collector.addImage(cleanSrc, filename);
        return `![${alt}](${localPath})`;
      }
      
      // QA P2Z-01：不打包图片时同样把 // 开头的地址补成 https://
      return `![${alt}](${markdownImageUrl(cleanSrc)})`;
    }
  });

  // 接口返回的正文里公式是图片，页面渲染后才换成 .ztext-math：还原成 LaTeX（后加的规则先匹配）
  turndownService.addRule('zhihuEquationImage', {
    filter: (node) => node.nodeName === 'IMG' && Boolean(equationTex(node)),
    replacement: (content, node) => formulaMarkdown(node, equationTex(node), node.getAttribute('eeimg') === '2')
  });

  // Rule: Code blocks with language detection
  turndownService.addRule('zhihuCodeBlock', {
    filter: function(node) {
      return node.nodeName === 'PRE' || 
             (node.nodeName === 'DIV' && node.classList.contains('highlight'));
    },
    replacement: function(content, node) {
      let language = '';

      const codeElement = node.querySelector('code') || node;
      
      const classes = Array.from(codeElement.classList || []);
      for (const cls of classes) {
        if (cls.startsWith('language-')) {
          language = cls.replace('language-', '');
          break;
        }
        if (cls.startsWith('lang-')) {
          language = cls.replace('lang-', '');
          break;
        }
      }

      const code = codeElement.textContent || '';
      
      return `\n\n\`\`\`${language}\n${code.trim()}\n\`\`\`\n\n`;
    }
  });

  // Rule: Link cards - convert to simple links
  turndownService.addRule('zhihuLinkCard', {
    filter: function(node) {
      return node.classList && 
             (node.classList.contains('LinkCard') || 
              node.classList.contains('RichText-LinkCardContainer'));
    },
    replacement: function(content, node) {
      const link = node.nodeName === 'A' ? node : node.querySelector('a');
      if (!link) return '';
      
      const href = link.getAttribute('href') || '';
      // 审查 P3：卡片标题直接拼进 [..]，要和正文一样过 escape（含 <T> 转义、*、[ ] 等）
      const title = turndownService.escape(linkCardTitle(node, link));
      
      const cleanHref = normalizeZhihuHref(href);
      // batch8 ZB7-02：卡片是块级内容，前后各留空行，相邻两张卡片不会粘成一行
      if (!cleanHref) return `\n\n${title}\n\n`;

      return `\n\n[${title}](${cleanHref})\n\n`;
    }
  });

  // Rule: Blockquotes
  turndownService.addRule('zhihuBlockquote', {
    filter: 'blockquote',
    replacement: function(content) {
      const lines = content.trim().split('\n');
      return '\n\n' + lines.map(line => `> ${line}`).join('\n') + '\n\n';
    }
  });

  // Rule: Video placeholders
  turndownService.addRule('zhihuVideo', {
    filter: function(node) {
      return node.nodeName === 'VIDEO' || (node.classList && node.classList.contains('VideoCard'));
    },
    replacement: function(content, node) {
      if (node.nodeName === 'VIDEO') {
        const src = node.getAttribute('src') || node.querySelector('source')?.getAttribute('src') || '';
        return src ? `\n\n[视频](${src})\n\n` : '';
      }
      const link = node.querySelector('a');
      const href = link?.getAttribute('href') || '';
      return href ? `[视频](${href})` : '';
    }
  });

  // Rule: Tables
  turndownService.addRule('zhihuTable', {
    filter: 'table',
    replacement: function (content, node) {
      const convertCell = (cell) => {
        const html = cell.innerHTML || '';
        if (html.includes('<table')) {
          return '[Nested Table]';
        }
        let text = turndownService.turndown(cell);
        text = text.replace(/\|/g, '\\|');
        text = text.replace(/\n/g, '<br>');
        return text.trim();
      };

      const rows = Array.from(node.rows || node.querySelectorAll('tr'));
      if (rows.length === 0) return '';

      let markdown = '\n\n';

      const headerRow = rows[0];
      const headerCells = headerRow.cells || headerRow.querySelectorAll('th, td');
      const headers = Array.from(headerCells).map(convertCell);
      markdown += '| ' + headers.join(' | ') + ' |\n';
      markdown += '| ' + headers.map(() => '---').join(' | ') + ' |\n';

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const cells = Array.from(row.cells || row.querySelectorAll('th, td'));
        const rowData = headers.map((_, index) => {
          const cell = cells[index];
          return cell ? convertCell(cell) : '';
        });
        markdown += '| ' + rowData.join(' | ') + ' |\n';
      }

      return markdown + '\n';
    }
  });

  // Rule: Basic Formatting
  turndownService.addRule('zhihuFormat', {
    filter: ['b', 'strong', 'i', 'em', 'u', 's', 'del'],
    replacement: function (content, node) {
      const tag = node.nodeName.toLowerCase();
      if (!content.trim()) return content;
      // 标题本身已是粗体，去掉多余的 ** 包裹
      if ((tag === 'b' || tag === 'strong') && node.closest?.('h1, h2, h3, h4, h5, h6')) return content;
      if (tag === 'b' || tag === 'strong') return emphasize('**', content, node);
      if (tag === 'i' || tag === 'em') return emphasize('*', content, node);
      if (tag === 'u') return `<u>${content}</u>`;
      if (tag === 's' || tag === 'del') return emphasize('~~', content, node);
      return content;
    }
  });

  // Rule: Line Breaks
  turndownService.addRule('zhihuBr', {
    filter: 'br',
    replacement: function () {
      return '  \n';
    }
  });

  // Rule: Horizontal Rule
  turndownService.addRule('zhihuHr', {
    filter: 'hr',
    replacement: function () {
      return '\n\n---\n\n';
    }
  });

  // 知乎参考脚注：<sup data-draft-type="reference" data-text data-url data-numero>
  // 注意：这套 DOM 结构（属性名、参考列表 class）是按知乎编辑器输出推测的，
  // 目前没有真实样本核对，测试用的是手写 fixture（tests/fixtures/footnote.html）；
  // 拿到带参考脚注的真实回答后要按实际结构校正这里和 zhihuReferenceList。
  // 转成 GFM 脚注 [^n]，定义追加在本次转换结果末尾。编号在同一个 service 内递增，
  // 问题页多个回答共用一个 service 时不会撞号。
  const footnotes = { next: 1, pending: [], seen: new Map() };
  turndownService.addRule('zhihuReference', {
    filter: (node) => node.nodeName === 'SUP' && node.getAttribute('data-draft-type') === 'reference',
    replacement: (content, node) => {
      const text = (node.getAttribute('data-text') || '').trim();
      const url = normalizeZhihuHref(node.getAttribute('data-url') || '');
      if (!text && !url) return content;
      const key = `${text}\u0000${url}`;
      let id = footnotes.seen.get(key);
      if (!id) {
        id = footnotes.next++;
        footnotes.seen.set(key, id);
        footnotes.pending.push(`[^${id}]: ${[text, url].filter(Boolean).join(' ')}`);
      }
      return `[^${id}]`;
    }
  });
  // 页面自带的参考文献列表与脚注定义重复，去掉
  turndownService.addRule('zhihuReferenceList', {
    filter: (node) => /\b(ReferenceList|RichText-references)\b/.test(node.getAttribute?.('class') || ''),
    replacement: () => ''
  });

  // 普通上下标保留为 HTML，避免 x<sup>2</sup> 变成 x2
  turndownService.addRule('zhihuSupSub', {
    filter: (node) => (node.nodeName === 'SUP' || node.nodeName === 'SUB')
      && node.getAttribute('data-draft-type') !== 'reference',
    replacement: (content, node) => {
      const tag = node.nodeName.toLowerCase();
      return content.trim() ? `<${tag}>${content}</${tag}>` : '';
    }
  });
  const turndown = turndownService.turndown.bind(turndownService);
  turndownService.turndown = (input) => {
    footnotes.pending = [];
    footnotes.seen = new Map();
    const markdown = tidyMarkdown(turndown(input));
    if (!footnotes.pending.length) return markdown;
    return `${markdown}\n\n${footnotes.pending.join('\n')}`;
  };

  // 普通链接：解开 link.zhihu.com 跳转，补全协议相对 / 站内相对地址
  turndownService.addRule('zhihuLink', {
    // LinkCard 本身就是 <a class="LinkCard">，交给 zhihuLinkCard（后加的规则优先，这里要显式让出）
    filter: (node) => node.nodeName === 'A' && node.getAttribute('href') && !node.classList?.contains('LinkCard'),
    replacement: (content, node) => {
      const href = normalizeZhihuHref(node.getAttribute('href'));
      if (!content.trim()) return '';
      if (!href) return content;
      const title = node.getAttribute('title');
      return `[${content}](${href}${title ? ` "${title.replace(/"/g, '\\"')}"` : ''})`;
    }
  });

  // 知乎用 <p class="ztext-empty-paragraph"><br></p> 做空行，直接丢掉，避免输出只有空格的行
  turndownService.addRule('zhihuEmptyParagraph', {
    filter: (node) => node.nodeName === 'P' && /\bztext-empty-paragraph\b/.test(node.getAttribute('class') || ''),
    replacement: () => '\n\n'
  });

  // 段落末尾的 <br> 不产生硬换行（否则会留下行尾两个空格）
  turndownService.addRule('zhihuTrailingBreak', {
    filter: (node) => {
      if (node.nodeName !== 'BR') return false;
      let next = node.nextSibling;
      while (next) {
        if (next.nodeType === 1 || (next.nodeType === 3 && next.textContent.trim())) return false;
        next = next.nextSibling;
      }
      return true;
    },
    replacement: () => ''
  });

  // 标题里不转义有序列表前缀：「## 1. 先记结论」在 ATX 标题里不会被当成列表。
  // turndown 的 escape 对所有文本节点生效，这里只把标题开头的「1\\. 」还原，其余转义（- + 1) 等）不动。
  turndownService.addRule('zhihuHeading', {
    filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    replacement: (content, node) => {
      const level = Number(node.nodeName.charAt(1));
      // batch7：标题本身是链接时（「## [1\\. 链接](x)」）也还原；前缀允许 [ 以及 [ 前后的加粗/斜体标记
      const text = content.replace(/^(\s*(?:\*\*|__|[*_])?\[?(?:\*\*|__|[*_])?)(\d+)\\\. /, '$1$2. ');
      return `\n\n${'#'.repeat(level)} ${text}\n\n`;
    }
  });

  return turndownService;
}

// ---- 粗体、斜体紧挨文字 ----
// CommonMark 里「标点 + ** + 文字」不能结束粗体（**注意：**先 会露出星号），这时在外侧补一个空格。
const PUNCT_START = /^[\p{P}\p{S}]/u;
const PUNCT_END = /[\p{P}\p{S}]$/u;
const PASS_THROUGH = new Set(['SPAN', 'FONT', 'ABBR']);
const EMPHASIS = new Set(['STRONG', 'B', 'EM', 'I']);

/** node 输出的第一段（side 为 firstChild）或最后一段（lastChild）文字；链接、公式、图片等输出以标点开头和结尾，记作 '*' */
function edgeText(node, side, marker) {
  if (node.nodeType === 3) return node.nodeValue;
  if (node.nodeType !== 1) return '';
  if (node.nodeName === 'BR') return ' ';
  // 相邻的 * 和 ** 会连成一串，要看里面的文字
  const transparent = PASS_THROUGH.has(node.nodeName)
    || (node.nodeName === 'A' && !node.hasAttribute('href'))
    || (marker[0] === '*' && EMPHASIS.has(node.nodeName));
  if (node.hasAttribute('data-tex') || !transparent) return '*';
  const next = side === 'firstChild' ? 'nextSibling' : 'previousSibling';
  for (let c = node[side]; c; c = c[next]) {
    const text = edgeText(c, side, marker);
    if (text) return text;
  }
  return '';
}

/** 紧挨着 node 的那段输出文字；没有（段落边缘、外层还是强调标记）时返回 '' */
function adjacentText(node, sibling, marker) {
  const side = sibling === 'nextSibling' ? 'firstChild' : 'lastChild';
  for (let n = node; n; n = n.parentNode) {
    for (let s = n[sibling]; s; s = s[sibling]) {
      const text = edgeText(s, side, marker);
      if (text) return text;
    }
    if (!PASS_THROUGH.has(n.parentNode?.nodeName)) return '';
  }
  return '';
}

const WORD_START = /^[^\s\p{P}\p{S}]/u;
const WORD_END = /[^\s\p{P}\p{S}]$/u;

function emphasize(marker, content, node) {
  // 内层的 * 和外层连成一串（***词***），判断时跳过
  const inner = marker[0] === '*' ? content.replace(/^\*+|(?<!\\)\*+$/g, '') : content;
  const own = node.textContent; // 自带的首尾空白 turndown 会移到标记外面
  const before = adjacentText(node, 'previousSibling', marker).replace(PUNCT_END, '*');
  const after = adjacentText(node, 'nextSibling', marker).replace(PUNCT_START, '*');
  const open = PUNCT_START.test(inner) && !/^\s/.test(own) && WORD_END.test(before) ? ' ' : '';
  const close = PUNCT_END.test(inner) && !/\s$/.test(own) && WORD_START.test(after) ? ' ' : '';
  return `${open}${marker}${content}${marker}${close}`;
}

function equationTex(node) {
  const query = (node.getAttribute('src') || '').split('zhihu.com/equation?')[1];
  return query ? (new URLSearchParams(query).get('tex') || '').trim() : '';
}

/**
 * 知乎编辑器用末尾的两个反斜杠标记「独占一行」，页面也按独立公式显示；奇数个的最后一个是控制空格。
 * 表格和标题里放不下独立公式，这个标记只去掉，仍写成行内。
 */
function formulaMarkdown(node, source, asDisplay = false) {
  const marked = /(?<!\\)(?:\\\\)+$/.test(source);
  const tex = trimTex(marked ? source.slice(0, -2) : source);
  if (!tex) return '';
  const roomy = !node.closest('td, th, h1, h2, h3, h4, h5, h6');
  if (isDisplayMath(node) || (roomy && (asDisplay || marked))) return `\n\n$$${tex}$$\n\n`;
  // 紧挨着的两个行内公式要隔开：$a$$b$ 中间的 $$ 会被当成独立公式的开头
  const next = node.nextSibling;
  const touching = next?.nodeType === 1 && (next.hasAttribute('data-tex') || (next.nodeName === 'IMG' && Boolean(equationTex(next))));
  return `$${tex}$${touching ? ' ' : ''}`;
}

function isDisplayMath(node) {
  if (node.parentElement?.classList?.contains('ztext-math-container') || node.closest('.ztext-math-container')) {
    return true;
  }
  const parent = node.parentElement;
  if (!parent || !/^(P|DIV|FIGURE)$/.test(parent.nodeName)) return false;
  for (const child of parent.childNodes) {
    if (child === node) continue;
    if (child.nodeType === 3 && child.textContent.trim()) return false;
    if (child.nodeType === 1) return false;
  }
  return true;
}

function linkCardTitle(node, link) {
  const visible = node.querySelector('.LinkCard-title')?.textContent?.trim();
  if (visible) return visible;
  const candidates = [
    link.getAttribute('data-text'),
    node.querySelector('.LinkCard-title')?.getAttribute('data-text'),
    link.getAttribute('title'),
    link.textContent
  ];
  for (const candidate of candidates) {
    const text = String(candidate || '').trim();
    if (text && text !== 'true') return text;
  }
  return '链接';
}

export { tidyMarkdown };
