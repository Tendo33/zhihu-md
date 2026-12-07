import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import {
  extractCommentsFromDom,
  fetchTopComments,
  formatCommentsMarkdown,
  htmlCommentToText,
  parseCommentTarget,
} from '../content/modules/comments.js';

// Target parsing
assert.deepEqual(parseCommentTarget('/p/123456', 'column'), { resourceType: 'articles', resourceId: '123456' });
assert.deepEqual(parseCommentTarget('/question/111/answer/987654', 'answer'), { resourceType: 'answers', resourceId: '987654' });
assert.deepEqual(parseCommentTarget('/pin/555666', 'pin'), { resourceType: 'pins', resourceId: '555666' });
assert.equal(parseCommentTarget('/hot', 'hot'), null);

// HTML comment cleaning
assert.equal(
  htmlCommentToText('<p>写得很好！参考 <a href="https://example.com/a">这篇</a><br/>赞</p>'),
  '写得很好！参考 [这篇](https://example.com/a)\n赞'
);

// Fetch v5 comments with child replies
const mockFetch = async (url) => {
  assert.match(url, /comment_v5\/articles\/123\/root_comments/);
  return {
    ok: true,
    json: async () => ({
      data: [
        {
          id: 'c1',
          author: { member: { name: '热评网友', url_token: 'hot-user', type: 'people' } },
          content: '<p>补充一个细节 &amp; 案例</p>',
          like_count: 128,
          created_time: 1730000000,
          child_comments: [
            {
              author: { member: { name: '作者本人' } },
              reply_to_author: { member: { name: '热评网友' } },
              content: '<p>感谢补充！</p>',
              like_count: 12,
            },
          ],
        },
      ],
      paging: { is_end: true },
    }),
  };
};

const comments = await fetchTopComments({ resourceType: 'articles', resourceId: '123', limit: 10, fetchImpl: mockFetch });
assert.equal(comments.length, 1);
assert.equal(comments[0].author, '热评网友');
assert.equal(comments[0].authorUrl, 'https://www.zhihu.com/people/hot-user');
assert.equal(comments[0].likes, 128);
assert.equal(comments[0].childComments.length, 1);

const md = formatCommentsMarkdown(comments);
assert.match(md, /## 精选评论（1 条）/);
assert.match(md, /\[热评网友\]\(https:\/\/www\.zhihu\.com\/people\/hot-user\) · 👍 128/);
assert.match(md, /补充一个细节 & 案例/);
assert.match(md, /> \*\*作者本人\*\* 回复 \*\*热评网友\*\*（👍 12）：感谢补充！/);

// Graceful degradation on API failure without DOM
const failFetch = async () => ({ ok: false, status: 403 });
const empty = await fetchTopComments({ resourceType: 'answers', resourceId: '999', fetchImpl: failFetch });
assert.deepEqual(empty, []);
assert.equal(formatCommentsMarkdown([]), '');

// DOM fallback when Zhihu comment_v5 API returns 403/40362
const { document: domDoc } = parseHTML(`
  <div class="Comments-container">
    <div data-id="dom-1">
      <a href="/people/alice"><img src="avatar.png" /></a>
      <a class="UserLink-link" href="https://www.zhihu.com/people/alice">Alice</a>
      <div class="CommentContent"><p>API 被拦截时也能从 DOM 兜底提取！</p></div>
      <span class="CommentTime">2026-12-06</span>
      <button aria-label="赞同">1.2万</button>
    </div>
    <div data-id="dom-2">
      <a href="/org/zhihu-team">知乎官方</a>
      <div class="CommentContent"><p>第二条热评</p></div>
      <button class="LikeButton">42</button>
    </div>
  </div>
`);
const domOnly = extractCommentsFromDom(domDoc, 10);
assert.equal(domOnly.length, 2);
assert.equal(domOnly[0].author, 'Alice');
assert.equal(domOnly[0].authorUrl, 'https://www.zhihu.com/people/alice');
assert.equal(domOnly[0].likes, 12000);
assert.equal(domOnly[0].createdTime, '2026-12-06');
assert.equal(domOnly[1].authorUrl, 'https://www.zhihu.com/org/zhihu-team');
assert.equal(domOnly[1].likes, 42);

const fallbackRows = await fetchTopComments({
  resourceType: 'articles',
  resourceId: '123',
  limit: 10,
  fetchImpl: failFetch,
  doc: domDoc,
});
assert.equal(fallbackRows.length, 2);
assert.match(formatCommentsMarkdown(fallbackRows), /\[Alice\]\(https:\/\/www\.zhihu\.com\/people\/alice\) · 👍 12000 · 2026-12-06/);

console.log('comments tests passed');
