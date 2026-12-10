import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import {
  DEFAULT_FILENAME_TEMPLATE,
  applyThemePreference,
  buildFrontMatter,
  estimateMarkdownStats,
  formatTokenCount,
  normalizeCommentCount,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  normalizeMinVoteCount,
  normalizeThemePreference,
  parseCustomTags,
  renderFilename,
} from '../lib/export-options.js';

// Filename template validation & rendering
assert.equal(normalizeFilenameTemplate('').template, DEFAULT_FILENAME_TEMPLATE);
assert.equal(normalizeFilenameTemplate('foo/bar').error, 'slash');
assert.equal(normalizeFilenameTemplate('foo\\bar').error, 'slash');
assert.equal(normalizeFilenameTemplate('a'.repeat(121)).error, 'too_long');
assert.equal(normalizeFilenameTemplate('{date}-{title}').error, '');

const fn1 = renderFilename('{date}-{author}-{title}', {
  title: '如何用 Markdown 整理笔记?',
  author: '张三',
  date: '2026-12-06',
  type: 'column',
});
assert.equal(fn1, '2026-12-06-张三-如何用_Markdown_整理笔记.md');

// Never double-suffix .md
const fn2 = renderFilename('{title}.md', { title: 'Test Post' });
assert.equal(fn2, 'Test_Post.md');

// Type placeholder
const fn3 = renderFilename('{type}_{title}', { title: '想法测试', type: 'pin' });
assert.equal(fn3, 'pin_想法测试.md');

// Custom tags parsing
assert.deepEqual(parseCustomTags('#AI, reading，tech, AI,  deep learning '), ['AI', 'reading', 'tech', 'deep-learning']);

// Comment count normalization
assert.equal(normalizeCommentCount(0), 20);
assert.equal(normalizeCommentCount(-5), 20);
assert.equal(normalizeCommentCount(150), 100);
assert.equal(normalizeCommentCount('15'), 15);

// Front Matter: standard vs obsidian
assert.equal(normalizeFrontMatterStyle('obsidian'), 'obsidian');
assert.equal(normalizeFrontMatterStyle('unknown'), 'standard');

const stdFm = buildFrontMatter({
  title: '标准测试',
  author: '作者A',
  authorUrl: 'https://www.zhihu.com/people/a',
  url: 'https://zhuanlan.zhihu.com/p/1',
  createdTime: '2026-10-01 10:00',
  date: '2026-12-06',
  type: 'column',
}, { frontMatterStyle: 'standard' });
assert.match(stdFm, /^---\ntitle: "标准测试"/);
assert.match(stdFm, /author_url: "https:\/\/www\.zhihu\.com\/people\/a"/);
assert.doesNotMatch(stdFm, /saved_at:/);
assert.doesNotMatch(stdFm, /aliases:/);

const obsFm = buildFrontMatter({
  title: 'Obsidian 测试',
  author: '作者B',
  url: 'https://zhuanlan.zhihu.com/p/2',
  date: '2026-12-06',
  type: 'column',
}, { frontMatterStyle: 'obsidian', customTags: 'notes, knowledge' });
assert.match(obsFm, /source: "zhihu"/);
assert.match(obsFm, /saved_at: "/);
assert.match(obsFm, /tags:\n {2}- "zhihu"\n {2}- "column"\n {2}- "notes"\n {2}- "knowledge"/);
assert.match(obsFm, /aliases:\n {2}- "Obsidian 测试"/);

// Minimum vote filter & theme preference
assert.equal(normalizeMinVoteCount(0), 0);
assert.equal(normalizeMinVoteCount(-10), 0);
assert.equal(normalizeMinVoteCount('500'), 500);
assert.equal(normalizeMinVoteCount(99999999), 1000000);
assert.equal(normalizeThemePreference('dark'), 'dark');
assert.equal(normalizeThemePreference('light'), 'light');
assert.equal(normalizeThemePreference('invalid'), 'auto');
{
  const { document: themeDoc } = parseHTML('<html data-brand="zhihu"><body></body></html>');
  applyThemePreference('dark', themeDoc);
  assert.equal(themeDoc.documentElement.getAttribute('data-theme'), 'dark');
  applyThemePreference('light', themeDoc);
  assert.equal(themeDoc.documentElement.getAttribute('data-theme'), 'light');
  applyThemePreference('auto', themeDoc);
  assert.equal(themeDoc.documentElement.getAttribute('data-theme'), null);
}

// Markdown token & reading time estimator
{
  const stats = estimateMarkdownStats('Hello world 知乎高赞技术回答内容');
  assert.ok(stats.words >= 10);
  assert.ok(stats.estimatedTokens >= 10);
  assert.ok(stats.readingMinutes >= 1);
  assert.equal(formatTokenCount(4200), '~4.2k tokens');
  assert.equal(formatTokenCount(15000), '~15k tokens');
}

console.log('export-options tests passed');
