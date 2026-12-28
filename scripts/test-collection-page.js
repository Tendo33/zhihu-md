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

// 作者文章页：页面上只有开头，要走接口取全文（结构取自真实接口，文字已替换）
globalThis.window.location = new URL('https://www.zhihu.com/people/yi-er/posts');
reply = { status: 200, body: { data: [{ type: 'article', id: 777, title: '作者文章', url: 'http://zhuanlan.zhihu.com/p/777', author: { name: '乙', url_token: 'yi-er' }, updated: 1699378227, excerpt: '开头…', content: '<p>开头</p><p>后面的全文</p><figure><noscript><img src="https://picx.zhimg.com/v2-cc_720w.jpg" data-original="https://picx.zhimg.com/v2-cc_r.jpg"></noscript><img src="data:image/svg+xml;utf8,&lt;svg&gt;" class="lazy" data-original="https://picx.zhimg.com/v2-cc_r.jpg"></figure><figure><noscript><img src="https://picx.zhimg.com/v2-dd_r.jpg"></noscript></figure>' }], paging: { totals: 13, is_end: true, next: 'http://www.zhihu.com/api/v4/members/yi-er/articles?offset=20' } } };
const posts = await CollectionExporter.fetchPage('column-list', { imageDir: 'images' });
assert.equal(posts.success, true, posts.reason);
assert.match(asked.at(-1), /^https:\/\/www\.zhihu\.com\/api\/v4\/members\/yi-er\/articles\?include=data\[\*\]\.content/);
assert.deepEqual([posts.total, posts.meta.source, posts.items[0].url, posts.next], [13, 'people:yi-er', 'https://zhuanlan.zhihu.com/p/777', '']);
assert.match(posts.items[0].bodyMd, /^开头\n\n后面的全文\n/);
// 同一张图在 <noscript> 和懒加载里各有一份，只留一张；只写在 <noscript> 里的不能丢
assert.deepEqual(posts.items[0].images.map((x) => x.url), ['https://picx.zhimg.com/v2-cc.jpg', 'https://picx.zhimg.com/v2-dd.jpg']);
assert.equal(posts.items[0].bodyMd.match(/!\[/g).length, 2);
// 复制和 Agent 导出也拿全文
assert.match((await CollectionExporter.exportCollection('column-list')).data.content, /后面的全文/);
// 接口用不了，只剩页面上的开头：写明没取全，算部分导出，不记进「已导出」
document.body.insertAdjacentHTML('beforeend', '<div class="ArticleItem"><h2 class="ContentItem-title"><a href="//zhuanlan.zhihu.com/p/777">作者文章</a></h2><div class="RichContent is-collapsed"><div class="RichContent-inner"><span class="RichText">开头…</span><button class="Button ContentItem-more">阅读全文\u200b</button></div></div></div>');
reply = { status: 404, body: {} };
const start = await CollectionExporter.exportCollection('column-list', { incrementalSync: true });
assert.match(start.data.content, /开头…\n\n> 这一条只取到了开头，\[查看全文\]\(https:\/\/zhuanlan\.zhihu\.com\/p\/777\)。/);
assert.doesNotMatch(start.data.content, /阅读全文/);
assert.deepEqual([start.data.partial, start.data.syncCommit], [{ exported: 0, total: 1 }, undefined]);
document.querySelector('.ArticleItem').remove();
globalThis.window.location = new URL('https://www.zhihu.com/collection/9');

// 停下来的原因要分得清
for (const [r, reason] of [['down', 'network'], [{ status: 502, body: null }, 'network'], [{ status: 401, body: {} }, 'login_required'], [{ status: 403, body: {} }, 'security_check'], [{ status: 429, body: {} }, 'security_check'], [{ status: 200, body: { error: { code: 40362 } } }, 'security_check'], [{ status: 404, body: {} }, 'list_api']]) {
  reply = r;
  assert.equal((await CollectionExporter.fetchPage('collection', {})).reason, reason);
}
// 收藏夹里的想法：正文是一块块的数组，不是 HTML 字符串（结构取自真实接口，文字已替换）
const pinRow = (id, blocks, extra = {}) => ({ content: { type: 'pin', id, url: `https://www.zhihu.com/pin/${id}?native=0`, author: { name: '丙', url_token: 'bing' }, created: 1700000000, excerpt_title: '第一段文字，后面…', content: blocks, ...extra } });
const pinText = { type: 'text', title: '', own_text: '<p>第一段文字。</p><p>第二段</p>', content: '<p>第一段文字。</p><p>第二段，见 <a href="https://example.com/a">原文</a></p><br><a href="zhihu://pin/feedaction/fold/">收起</a>', fold_content: '第一段…<br/><a href="zhihu://pin/feedaction/unfold/">展开</a>' };
const pinImage = { type: 'image', url: 'https://pic3.zhimg.com/100/v2-aa_720w.jpg', original_url: 'https://picx.zhimg.com/v2-aa.png?source=e3d01f54' };
reply = { status: 200, body: { data: [
  row(11, '问题一'),
  pinRow('21', [pinText, pinImage]),
  pinRow('22', [{ ...pinText, title: '自带标题' }, { type: 'link', url: 'https://www.zhihu.com/question/5', title: '引用的 <问题>' }, { type: 'poll' }]),
], paging: { totals: 3, is_end: true } } };
const pins = await CollectionExporter.fetchPage('collection', { imageDir: 'images' });
assert.equal(pins.items.length, 3);
assert.deepEqual(pins.items.slice(1).map((i) => [i.title, i.url]), [['丙的想法：第一段文字，后面…', 'https://www.zhihu.com/pin/21'], ['自带标题', 'https://www.zhihu.com/pin/22']]);
assert.match(pins.items[1].bodyMd, /^第一段文字。\n\n第二段，见 \[原文\]\(https:\/\/example\.com\/a\)\n\n!\[[^\]]*\]\(images\/21-img_001_v2-aa\.png\)$/);
assert.equal(pins.items[1].images.length, 1);
assert.match(pins.items[2].bodyMd, /第二段[^\n]*\n\n\[引用的 .*问题.*\]\(https:\/\/www\.zhihu\.com\/question\/5\)$/);
// 复制和 Agent 导出走另一条路
const copied = await CollectionExporter.exportCollection('collection');
assert.equal(copied.success, true, copied.error);
assert.match(copied.data.content, /## 2\. 丙的想法：第一段文字/);
assert.match(copied.data.content, /!\[[^\]]*\]\(https:\/\/picx\.zhimg\.com\/v2-aa/);

// 认不出的正文只影响这一条，并写明没取到
reply = { status: 200, body: { data: [row(11, '问题一'), { content: { type: 'zvideo', id: 31, title: '一个视频', url: 'https://www.zhihu.com/zvideo/31', content: { video: 1 } } }], paging: { totals: 2, is_end: true } } };
const odd = await CollectionExporter.fetchPage('collection', { imageDir: 'images' });
assert.equal(odd.items.length, 2);
assert.match(odd.items[1].bodyMd, /没取到正文/);
assert.deepEqual(odd.items.map((i) => Boolean(i.unread)), [false, true]); // 没取到的不能记成已导出

// 几条内容都有脚注：合成一篇后编号不能撞；代码里的 [^1] 不动；拆成单篇时各自从 1 开始
{
  const items = [
    { title: 'A', bodyMd: '甲[^1]乙[^2]再引[^1]\n\n[^1]: 甲注\n[^2]: 乙注' },
    { title: 'B', bodyMd: '丙[^1]，正则 `[^1]`\n\n```js\n/[^1]/\n```\n\n[^1]: 丙注' },
    { title: 'C', bodyMd: '没有定义的 [^1]' },
  ];
  const merged = composeCollection({ title: '合集', author: '甲', pageType: 'collection', items, opts: { splitCollectionExport: true } });
  assert.match(merged.content, /甲\[\^1\]乙\[\^2\]再引\[\^1\]\n\n\[\^1\]: 甲注\n\[\^2\]: 乙注/);
  assert.match(merged.content, /丙\[\^3\]，正则 `\[\^1\]`\n\n```js\n\/\[\^1\]\/\n```\n\n\[\^3\]: 丙注/);
  assert.match(merged.content, /没有定义的 \[\^1\]/);
  assert.match(merged.splitFiles[2].content, /丙\[\^1\][\s\S]*\[\^1\]: 丙注/);
}
console.log('collection page tests passed');
