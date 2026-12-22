// 收藏夹的一页：页面里取接口、转 Markdown、列出图片
import assert from 'node:assert/strict';
import { DOMParser, parseHTML } from 'linkedom';

const { document, window } = parseHTML('<html><body><h1 class="CollectionDetailPageHeader-title">长文</h1></body></html>');
Object.assign(globalThis, { document, DOMParser, Node: window.Node, chrome: undefined, window: { DOMParser, location: new URL('https://www.zhihu.com/collection/9') } });
const { CollectionExporter } = await import('../content/modules/exporters/collection.js');
const { composeCollection } = await import('../lib/collection-doc.js');

const html = (pic) => `<h2>小节</h2><p>质能方程 <img eeimg="1" src="https://www.zhihu.com/equation?tex=E%3Dmc%5E2" alt="E=mc^2">，见 <a href="https://link.zhihu.com/?target=https%3A//example.com/a">原文</a>。</p><p>于是 <img eeimg="1" src="//www.zhihu.com/equation?tex=%5Csum_i+x_i%5C%5C"> 成立</p><figure><img src="https://pic1.zhimg.com/v2-${pic}_720w.jpg" data-original="https://pic1.zhimg.com/v2-${pic}_r.jpg"/><figcaption>图注</figcaption></figure><pre><code class="language-js">const a = 1;</code></pre>`;
const row = (id, title) => ({ content: { type: 'answer', id, question: { id: 7, title }, author: { name: '甲', url_token: 'jia' }, created_time: 1700000000, content: html(id) } });
let reply;
const asked = [];
globalThis.fetch = async (url) => { asked.push(url); if (reply === 'down') throw new TypeError('Failed to fetch'); return { ok: reply.status === 200, status: reply.status, json: async () => reply.body }; };

reply = { status: 200, body: { data: [row(11, '问题一'), row(12, '问题二')], paging: { totals: 41, is_end: false, next: 'http://www.zhihu.com/api/v4/collections/9/items?offset=20&limit=20' } } };
const page = await CollectionExporter.fetchPage('collection', { imageDir: 'images' });
assert.deepEqual([page.success, page.total, page.meta.title, page.meta.source], [true, 41, '长文', 'collection:9']);
// 两篇的图片不能重名，正文链接要跟着改
assert.equal(new Set(page.items.flatMap((i) => i.images.map((x) => x.filename))).size, 2);
const doc = composeCollection({ ...page.meta, items: page.items, opts: {} });
for (const image of doc.images) assert.ok(doc.content.includes(`](images/${image.filename})`), image.filename);
// 接口里的公式是图片，要还原成 LaTeX
assert.match(doc.content, /质能方程 \$E=mc\^2\$，/);
assert.match(doc.content, /于是\s+\$\$\\sum_i x_i\$\$\s+成立/);
if (process.env.SHOW) console.log(doc.content);

// 下一页的 http 地址换成 https；不是知乎接口的地址不请求
await CollectionExporter.fetchPage('collection', { url: page.next, imageDir: 'images' });
assert.equal(asked.at(-1), 'https://www.zhihu.com/api/v4/collections/9/items?offset=20&limit=20');
const before = asked.length;
assert.equal((await CollectionExporter.fetchPage('collection', { url: 'https://example.com/api/x' })).reason, 'list_api');
assert.equal(asked.length, before);

// 专栏的一行就是文章本身，content 是正文 HTML（收藏夹的条目则包在 content 里）
globalThis.window.location = new URL('https://www.zhihu.com/column/c_1');
reply = { status: 200, body: { data: [{ type: 'article', id: 665, title: '专栏文章', url: 'https://zhuanlan.zhihu.com/p/665', author: { name: '乙', url_token: 'yi' }, updated: 1699378227, content: '<p>正文</p>' }], paging: { totals: 1204, is_end: false, next: 'http://www.zhihu.com/api/v4/columns/c_1/items?limit=10&offset=10' } } };
const column = await CollectionExporter.fetchPage('column-list', { imageDir: 'images' });
assert.deepEqual(column.items.map((i) => [i.title, i.url, i.author, i.bodyMd]), [['专栏文章', 'https://zhuanlan.zhihu.com/p/665', '乙', '正文']]);
// 没登录时第二页是空的，不能当作到底
reply = { status: 200, body: { data: [], need_force_login: true, paging: { totals: 1204, is_end: false, next: column.next } } };
assert.equal((await CollectionExporter.fetchPage('column-list', { url: column.next })).reason, 'login_required');
globalThis.window.location = new URL('https://www.zhihu.com/collection/9');

// 停下来的原因要分得清
for (const [r, reason] of [['down', 'network'], [{ status: 502, body: null }, 'network'], [{ status: 401, body: {} }, 'login_required'], [{ status: 403, body: {} }, 'security_check'], [{ status: 429, body: {} }, 'security_check'], [{ status: 200, body: { error: { code: 40362 } } }, 'security_check'], [{ status: 404, body: {} }, 'list_api']]) {
  reply = r;
  assert.equal((await CollectionExporter.fetchPage('collection', {})).reason, reason);
}
console.log('collection page tests passed');
