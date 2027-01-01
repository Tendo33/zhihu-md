// 知乎接口不响应或只给开头时：导出不能一直等，也不能把截断的回答当成全文
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

globalThis.chrome = { storage: { sync: { get: (defaults, cb) => cb({ ...defaults, maxAnswerCount: 5, includeComments: true }) } } };
function setPage(url, body) {
  const { window, document } = parseHTML(`<!doctype html><html><body>${body}</body></html>`);
  const location = new URL(url);
  Object.defineProperty(window, 'location', { value: location, configurable: true });
  globalThis.window = window;
  globalThis.document = document;
  Object.defineProperty(globalThis, 'location', { value: location, configurable: true, writable: true });
}
const { ArticleExporter } = await import('../content/modules/exporters/article.js');
const { QuestionExporter } = await import('../content/modules/exporters/question.js');

// 时钟加快 1000 倍：15 秒的时限在测试里是 15 毫秒
const realSetTimeout = globalThis.setTimeout;
const hang = (url, init) => new Promise((resolve, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal.reason));
});
async function whenHung(run) {
  globalThis.fetch = hang;
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms / 1000, ...args);
  try {
    return await Promise.race([run(), new Promise((resolve) => { realSetTimeout(() => resolve('hung'), 1500); })]);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
}

setPage('https://zhuanlan.zhihu.com/p/1', '<h1 class="Post-Title">题</h1><div class="Post-RichText"><p>正文还在</p></div>');
const article = await whenHung(() => ArticleExporter.exportMarkdown(false));
assert.equal(article.success, true, '评论接口不响应时照常导出正文');
assert.match(article.data.content, /正文还在/);

const QUESTION = '<h1 class="QuestionHeader-title">问</h1>';
setPage('https://www.zhihu.com/question/1', `${QUESTION}<div class="AnswerItem" name="1"><div class="RichText ztext"><p>页面上的回答</p></div></div>`);
const question = await whenHung(() => QuestionExporter.exportMultipleAnswers(false));
assert.equal(question.success, true, '列表接口不响应时导出页面上已有的回答');
assert.match(question.data.content, /页面上的回答/);
assert.equal(question.data.partial.exported, 1);

// 列表接口只给了开头，单独取全文又失败
const row = (id, extra) => ({ target: { id, author: { name: `答主${id}` }, ...extra } });
const feed = (rows) => ({ ok: true, json: async () => ({ data: rows, paging: { is_end: true } }) });
const rows = [
  row(1, { content: '<p>完整的回答</p>' }),
  row(2, { content: '<p>被截断的开头</p>', content_need_truncated: true }),
  row(3, { excerpt: '只有摘要' }),
];
globalThis.fetch = async (url) => (String(url).includes('/feeds') ? feed(rows) : { ok: false, status: 403 });
setPage('https://www.zhihu.com/question/1', QUESTION);
const cut = await QuestionExporter.exportMultipleAnswers(false);
assert.equal(cut.success, true);
assert.deepEqual(cut.data.partial, { exported: 1, total: 3 });
assert.match(cut.data.content, /被截断的开头\n\n> 这个回答只取到了开头，\[查看全文\]\(https:\/\/www\.zhihu\.com\/question\/1\/answer\/2\)。/);
assert.equal(cut.data.content.match(/只取到了开头/g).length, 2);
assert.match(cut.data.content, /部分导出：已导出 1\/3 条，2 条未能加载。没取全的条目在文件里有标注。稍后再导出一次。/);

// 全文取到了就不提示
globalThis.fetch = async (url) => (String(url).includes('/feeds') ? feed(rows) : { ok: true, json: async () => ({ content: '<p>取到的全文</p>' }) });
const whole = await QuestionExporter.exportMultipleAnswers(false);
assert.equal(whole.data.partial, undefined);
assert.doesNotMatch(whole.data.content, /只取到了开头/);

console.log('slow network tests passed');
process.exit(0);
