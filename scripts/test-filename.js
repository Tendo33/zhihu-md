import assert from 'assert';
import { normalizeUrl, querySelectorAny } from '../content/modules/constants.js';
import { ArticleExporter } from '../content/modules/exporters/article.js';
import { sanitizeFilenameSegment } from '../lib/export-options.js';
import { composeQuestion } from '../lib/question-doc.js';

assert.strictEqual(sanitizeFilenameSegment('a\u0001b:c/d'), 'a b c d');
// Firefox 的 downloads.download 遇到看不见的格式字符会整个拒绝下载，Chrome 不会
for (const [title, expected] of [
  ['a\u200bb', 'ab'], ['co\u00adop', 'coop'], ['\u200e标题\u200f', '标题'], ['\u{1F468}\u200d\u{1F4BB} می\u200cروم', '\u{1F468}\u200d\u{1F4BB} می\u200cروم'],
  ['x\ud83d y', 'x y'], ['a\u0085b', 'ab'], ['\u{1F600} 你好？', '\u{1F600} 你好？'], ['\u200b', ''],
]) assert.strictEqual(sanitizeFilenameSegment(title), expected);
assert.strictEqual(composeQuestion({ title: '\u200b ', url: '', answers: [] }).filename, 'zhihu-article 多回答.md');
assert.strictEqual(normalizeUrl('/question/1'), 'https://www.zhihu.com/question/1');
assert.strictEqual(normalizeUrl('//pic.zhimg.com/a.jpg'), 'https://pic.zhimg.com/a.jpg');

const parent = {
  querySelector(selector) {
    if (selector === '.second') return { found: true };
    return null;
  }
};
assert.deepStrictEqual(querySelectorAny(parent, ['.missing', '.second']), { found: true });
assert.strictEqual(querySelectorAny(parent, ['.missing']), null);

const frontMatter = ArticleExporter.generateFrontMatter('Say "hi"', '作者', 'https://zhuanlan.zhihu.com/p/1', '2020-01-01', '');
assert.match(frontMatter, /title: "Say \\"hi\\""/);
assert.match(frontMatter, /authors: \["作者"\]/);
assert.match(frontMatter, /url: "https:\/\/zhuanlan\.zhihu\.com\/p\/1"/);
assert.match(frontMatter, /created: "2020-01-01"/);
assert.doesNotMatch(frontMatter, /edited:/);
assert.doesNotMatch(frontMatter, /author_url:/);
const withAuthor = ArticleExporter.generateFrontMatter('标题', '匿名用户', 'https://www.zhihu.com/question/1/answer/2', '', '', 'https://www.zhihu.com/people/alice');
assert.match(withAuthor, /authors: \["匿名用户"\]\nauthor_url: "https:\/\/www\.zhihu\.com\/people\/alice"\ndate: /);
assert.doesNotMatch(ArticleExporter.generateFrontMatter('标题', '匿名', 'https://www.zhihu.com/q/1', '', '', ''), /author_url:/);

console.log('filename and front matter assertions passed');
