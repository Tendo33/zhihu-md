import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { checkUrlType, detectPageTypeFromPathname, hasExportableContent } from '../lib/page-detector.js';
import { PinExporter } from '../content/modules/exporters/pin.js';
import { CollectionExporter, buildSplitCollectionFiles, fetchCollectionOrColumnItems } from '../content/modules/exporters/collection.js';

// Page detector for new page types
assert.equal(detectPageTypeFromPathname('/pin/1842399123'), 'pin');
assert.equal(detectPageTypeFromPathname('/collection/78901234'), 'collection');
assert.equal(detectPageTypeFromPathname('/column/c_123456789'), 'column-list');
assert.equal(detectPageTypeFromPathname('/people/alice/posts'), 'column-list');
assert.equal(detectPageTypeFromPathname('/people/alice'), null);

assert.equal(checkUrlType('https://www.zhihu.com/pin/1842399123').isPin, true);
assert.equal(checkUrlType('https://www.zhihu.com/collection/78901234').isCollection, true);
assert.equal(checkUrlType('https://www.zhihu.com/column/c_123456789').isColumnList, true);

// PinExporter DOM test
{
  const { document, window } = parseHTML(`
    <html><body>
      <div class="PinItem">
        <div class="AuthorInfo">
          <a class="UserLink-link" href="https://www.zhihu.com/people/pin-author"><span class="AuthorInfo-name">想法作者</span></a>
        </div>
        <div class="ContentItem-time">发布于 2026-12-01 18:30</div>
        <div class="PinItem-content">
          <div class="RichText ztext"><p>今天测试一条 <b>知乎想法</b> 导出！</p></div>
        </div>
        <div class="PinItem-content-images">
          <img data-original="https://pic1.zhimg.com/v2-pin-test_r.jpg" alt="配图" />
        </div>
      </div>
    </body></html>
  `);
  globalThis.document = document;
  globalThis.window = { ...window, location: { href: 'https://www.zhihu.com/pin/1842399123', pathname: '/pin/1842399123' } };

  assert.equal(hasExportableContent(document, 'pin'), true);
  const info = PinExporter.getPinInfo(document);
  assert.equal(info.success, true);
  assert.equal(info.data.type, 'pin');
  assert.equal(info.data.author, '想法作者');

  const exported = await PinExporter.exportPin(true, { frontMatterStyle: 'obsidian', filenameTemplate: '{type}_{author}' });
  assert.equal(exported.success, true);
  assert.equal(exported.data.filename, 'pin_想法作者.md');
  assert.match(exported.data.content, /author_url: "https:\/\/www\.zhihu\.com\/people\/pin-author"/);
  assert.match(exported.data.content, /source: "zhihu"/);
  assert.match(exported.data.content, /\*\*知乎想法\*\*/);
  assert.equal(exported.data.images.length, 1);
  assert.match(exported.data.images[0].url, /https:\/\/pic1\.zhimg\.com\/v2-pin-test\.jpg/);
}

// 想法里的链接卡片放在正文 .RichText 外面；页面根节点还包着评论区
{
  const card = (href, title) => `<a class="LinkCard new" href="${href}"><span class="LinkCard-image"><img src="https://picx.zhimg.com/cover.jpg"></span><span class="LinkCard-contents"><span class="LinkCard-title two-line">${title}</span><span class="LinkCard-desc">5 赞同 · 0 评论</span></span></a>`;
  const exportPin = (text, outside = '', comments = '') => {
    const { document, window } = parseHTML(`<html><body><div class="PinDetail">
      <div class="ContentItem PinItem">
        <div class="AuthorInfo"><span class="AuthorInfo-name">作者</span></div>
        <div class="RichContent"><div class="RichContent-inner"><span class="RichText ztext">${text}</span></div><div>${outside}</div></div>
      </div>
      <div class="Comments-container">${comments}</div>
    </div></body></html>`);
    globalThis.document = document;
    globalThis.window = { ...window, location: { href: 'https://www.zhihu.com/pin/1', pathname: '/pin/1' } };
    return PinExporter.exportPin(false, {});
  };
  const question = card('https://www.zhihu.com/question/1', '被引用的问题');

  const withText = await exportPin('一段文字', question, card('https://www.zhihu.com/question/2', '评论里的卡片'));
  assert.match(withText.data.content, /一段文字\n\n\[被引用的问题\]\(https:\/\/www\.zhihu\.com\/question\/1\)/);
  assert.doesNotMatch(withText.data.content, /评论里的卡片|cover\.jpg/);

  const cardOnly = await exportPin('', question);
  assert.equal(cardOnly.success, true);
  assert.equal(cardOnly.data.title, '作者的想法：被引用的问题');
  assert.match(cardOnly.data.content, /\[被引用的问题\]\(/);

  const inline = await exportPin(`前文${question}`);
  assert.equal(inline.data.content.split('](https://www.zhihu.com/question/1)').length - 1, 1);

  const empty = await exportPin('', '', '<p>只有评论</p>');
  assert.equal(empty.success, false);
  assert.equal(empty.reason, 'not_loaded');
}

// Collection API fetcher test
{
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      data: [
        {
          content: {
            id: 42,
            type: 'article',
            title: '收藏的精选文章',
            author: { name: '专栏作者', url_token: 'col-author', type: 'people' },
            updated: 1730000000,
            content: '<p>文章正文段落</p>',
          },
        },
        {
          content: {
            id: 99,
            type: 'answer',
            question: { id: 88, title: '某个经典问题' },
            author: { name: '答主', url_token: 'ans-author', type: 'people' },
            updated_time: 1730001000,
            excerpt: '这是一段回答摘要',
          },
        },
      ],
      paging: { is_end: true },
    }),
  });
  const res = await fetchCollectionOrColumnItems({ kind: 'collection', id: '78901234', targetCount: 10, fetchImpl: mockFetch });
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].url, 'https://zhuanlan.zhihu.com/p/42');
  assert.equal(res.items[1].url, 'https://www.zhihu.com/question/88/answer/99');
  assert.equal(res.isEnd, true);
}

// CollectionExporter DOM fallback test
{
  const { document, window } = parseHTML(`
    <html><body>
      <h1 class="CollectionDetailPageHeader-title">AI 工程收藏夹</h1>
      <span class="CollectionDetailPageHeader-creatorName">收藏家</span>
      <div class="CollectionDetailPageItem">
        <h2 class="ContentItem-title"><a href="https://zhuanlan.zhihu.com/p/1001">Agent 架构笔记</a></h2>
        <div class="AuthorInfo"><a href="https://www.zhihu.com/people/dev"><span class="AuthorInfo-name">开发者</span></a></div>
        <div class="RichText"><p>内容摘要</p></div>
      </div>
    </body></html>
  `);
  globalThis.document = document;
  globalThis.window = { ...window, location: { href: 'https://www.zhihu.com/people/dev/posts', pathname: '/people/dev/posts' } };

  const info = CollectionExporter.getInfo('column-list', document);
  assert.equal(info.success, true);
  assert.equal(info.data.title, 'AI 工程收藏夹');

  const exported = await CollectionExporter.exportCollection('column-list');
  assert.equal(exported.success, true);
  assert.equal(exported.data.count, 1);
  assert.match(exported.data.content, /Agent 架构笔记/);
  assert.match(exported.data.content, /内容摘要/);

  // Split per-item export (INDEX.md + 01-xxx.md)
  const splitExported = await CollectionExporter.exportCollection('column-list', {
    splitCollectionExport: true,
    frontMatterStyle: 'obsidian',
  });
  assert.equal(splitExported.success, true);
  assert.equal(splitExported.data.folderName, 'AI 工程收藏夹');
  assert.equal(splitExported.data.splitFiles.length, 2);
  assert.equal(splitExported.data.splitFiles[0].filename, 'INDEX.md');
  assert.equal(splitExported.data.splitFiles[1].filename, '01-Agent 架构笔记.md');
  assert.match(splitExported.data.splitFiles[0].content, /01-Agent%20/);
  assert.match(splitExported.data.splitFiles[1].content, /source: "zhihu"/);

  const bundle = buildSplitCollectionFiles({
    title: '测试合集',
    author: '作者',
    sourceUrl: 'https://www.zhihu.com/collection/1',
    pageType: 'collection',
    items: [
      { title: '同标题', author: 'A', bodyMd: '正文1' },
      { title: '同标题', author: 'B', bodyMd: '正文2' },
    ],
  });
  assert.equal(bundle.files.length, 3);
  assert.equal(bundle.files[1].filename, '01-同标题.md');
  assert.equal(bundle.files[2].filename, '02-同标题.md');
}

console.log('new pages (pin, collection, column-list) tests passed');
