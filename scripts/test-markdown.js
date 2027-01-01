import assert from 'assert';
import { parseHTML } from 'linkedom';
import { createTurndownService } from '../content/modules/turndown-rules.js';

const html = `
<article>
  <p>公式 <span class="ztext-math" data-tex="E=mc^2">E</span> 在句中。</p>
  <div class="ztext-math-container"><span class="ztext-math" data-tex="a+b">a+b</span></div>
  <pre><code class="language-python">print(1)</code></pre>
  <table><thead><tr><th>列</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>
  <div class="LinkCard"><a href="https://example.com/post"><span class="LinkCard-title">卡片</span></a></div>
</article>
`;

const parsed = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
globalThis.window = parsed.window;
globalThis.document = parsed.document;
const markdown = createTurndownService(false).turndown(parsed.document.querySelector('article'));

assert.match(markdown, /\$E=mc\^2\$/);
assert.match(markdown, /\$\$\s*a\+b\s*\$\$/);
assert.match(markdown, /```python[\s\S]*print\(1\)[\s\S]*```/);
assert.match(markdown, /\| 列 \|/);
assert.match(markdown, /\[卡片\]\(https:\/\/example.com\/post\)/);

const current = parseHTML(`<!doctype html><html><body><article>
  <p><span class="ztext-math" data-tex="a+b">a+b</span></p>
  <p>行内 <span class="ztext-math" data-tex="x">x</span> 结束</p>
  <div class="RichText-LinkCardContainer"><a href="https://kexue.fm/archives/11910" data-text="排序不等式"><span class="LinkCard-title loading" data-text="true"></span></a></div>
  <video src="https://vdn.example.com/a.mp4"></video>
  <img src="data:image/svg+xml;utf8,&lt;svg&gt;&lt;/svg&gt;" data-original="https://picx.zhimg.com/v2-hash_r.jpg" alt="图">
  <img src="data:image/svg+xml;utf8,&lt;svg&gt;&lt;/svg&gt;" alt="占位">
</article></body></html>`);
const currentMarkdown = createTurndownService(false).turndown(current.document.querySelector('article'));
assert.match(currentMarkdown, /\$\$\s*a\+b\s*\$\$/);
assert.match(currentMarkdown, /行内 \$x\$ 结束/);
assert.match(currentMarkdown, /\[排序不等式\]\(https:\/\/kexue\.fm\/archives\/11910\)/);
assert.match(currentMarkdown, /\[视频\]\(https:\/\/vdn\.example\.com\/a\.mp4\)/);
assert.match(currentMarkdown, /!\[[^\]]*\]\(https:\/\/picx\.zhimg\.com\/v2-hash\.jpg/);
assert.doesNotMatch(currentMarkdown, /data:image/);

const withImages = createTurndownService(true);
withImages.turndown(parseHTML('<!doctype html><html><body><img src="https://pic.zhimg.com/a.jpg" alt="图"></body></html>').document.body);
assert.strictEqual(withImages.imageCollector.images.length, 1);
assert.match(withImages.imageCollector.images[0].filename, /\.jpg$/);

// 结尾的控制空格不能把收尾的 $ 转义掉
for (const [tex, expected] of [['a\\ ', '$a$'], ['a\\ \\ ', '$a$']]) {
  const { document } = parseHTML(`<!doctype html><html><body><p>式 <span class="ztext-math" data-tex="${tex}">a</span> 为</p></body></html>`);
  assert.equal(createTurndownService(false).turndown(document.body).trim(), `式 ${expected} 为`);
}
{
  const { document } = parseHTML('<!doctype html><html><body><p>式 <img eeimg="1" src="https://www.zhihu.com/equation?tex=a%5C+" alt="a\\ "> 为</p></body></html>');
  assert.equal(createTurndownService(false).turndown(document.body).trim(), '式 $a$ 为');
  const withTex = (tex) => {
    document.querySelector('img').setAttribute('src', `https://www.zhihu.com/equation?tex=${tex}`);
    return createTurndownService(false).turndown(document.body).trim();
  };
  assert.equal(withTex('a%5C%5C%5C+'), '式 $a\\\\$ 为', '换行加控制空格，不是「独占一行」的标记');
  assert.match(withTex('a%5C%5C'), /\$\$a\$\$/);
  assert.match(withTex('%5C+'), /^式\s+为$/, '空公式整个去掉');
}

// 末尾的两个反斜杠是「独占一行」：页面把它显示成独立公式（29 条全是 mode=display）
{
  const span = (tex, eeimg = 1) => `<span class="ztext-math" data-eeimg="${eeimg}" data-tex="${tex}"><span>x</span></span>`;
  const convert = (body) => createTurndownService(false).turndown(parseHTML(`<!doctype html><html><body>${body}</body></html>`).document.body).trim();
  assert.equal(convert(`<p>${span('a \\\\')}${span('b \\\\')}</p>`), '$$a$$\n\n$$b$$');
  assert.equal(convert(`<p>有 ${span('c', 2)} 时</p>`).replace(/\s+/g, ' '), '有 $$c$$ 时');
  assert.equal(convert(`<p>有 ${span('a')}${span('b')} 时</p>`), '有 $a$ $b$ 时', '紧挨着的行内公式要隔开');
  assert.match(convert(`<table><tr><th>名</th></tr><tr><td>式 ${span('a \\\\')} 和</td></tr></table>`), /式 \$a\$ 和/, '表格里仍是行内');
}

console.log('markdown fixture assertions passed');
