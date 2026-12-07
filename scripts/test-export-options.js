import assert from 'node:assert/strict';
import {
  DEFAULT_FILENAME_TEMPLATE,
  buildFrontMatter,
  normalizeCommentCount,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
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

console.log('export-options tests passed');
