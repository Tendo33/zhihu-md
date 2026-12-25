// CommonMark 不把「标点 + ** + 文字」当成粗体结尾：<b>《书名》</b>的 要输出 **《书名》** 的，否则会露出星号
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createTurndownService } from '../content/modules/turndown-rules.js';

function md(body) {
  const parsed = parseHTML(`<!doctype html><html><body><article>${body}</article></body></html>`);
  globalThis.window = parsed.window;
  globalThis.document = parsed.document;
  return createTurndownService(false).turndown(parsed.document.querySelector('article'));
}

// 补一个空格
assert.equal(md('<p><b>注意：</b>先备份</p>'), '**注意：** 先备份');
assert.equal(md('<p>专栏<b>《书名》</b>的内容</p>'), '专栏 **《书名》** 的内容');
assert.equal(md('<p>见<i>（附录）</i>和<s>旧版。</s>新版</p>'), '见 *（附录）* 和~~旧版。~~ 新版');
assert.equal(md('<p><span><b>注意：</b></span>先备份</p>'), '**注意：** 先备份');
assert.equal(md('<p><b><i>《书》</i></b>的</p>'), '***《书》*** 的');
assert.equal(md('<p><b><a href="https://a.com/">链接</a></b>的</p>'), '**[链接](https://a.com/)** 的');
assert.equal(md('<p><b>注意：</b><abbr>先</abbr>备份</p>'), '**注意：** 先备份');
assert.equal(md('<p><b>注意：</b><a>先</a>备份</p>'), '**注意：** 先备份');
assert.equal(md('<p><b>注意：</b><i>先</i>备份</p>'), '**注意：** *先*备份');
assert.equal(md('<p>见<b>书</b><i>《甲》</i></p>'), '见**书** *《甲》*');

// 本来就能渲染的保持原样
assert.equal(md('<p>前<b><i>词</i></b>后</p>'), '前***词***后');
assert.equal(md('<p>前<i><b>词</b></i>后</p>'), '前***词***后');
assert.equal(md('<p><b>注意：</b><span><a href="https://a.com/">链接</a></span></p>'), '**注意：**[链接](https://a.com/)');
assert.equal(md('<p><span><a href="https://a.com/">链接</a></span><b>《书》</b></p>'), '[链接](https://a.com/)**《书》**');
assert.equal(md('<p>更好的<b>外推性</b>，目前</p>'), '更好的**外推性**，目前');
assert.equal(md('<p><b>注意：</b>，后面</p>'), '**注意：**，后面');
assert.equal(md('<p><b>注意：</b> 先备份</p>'), '**注意：** 先备份');
assert.equal(md('<p><b>整段都是粗体。</b></p><p>下一段</p>'), '**整段都是粗体。**\n\n下一段');
assert.equal(md('<p><b>注意：</b><br>先备份</p>'), '**注意：**  \n先备份');
assert.equal(md('<p><b>设：</b><span class="ztext-math" data-tex="x">x</span> 为</p>'), '**设：**$x$ 为');

// 公式首尾有空白时，$ 紧挨空白，Obsidian 不当成公式（question/41252833、zhuanlan p/25110450）
const formula = (tex) => `<span class="ztext-math" data-tex="${tex}">x</span>`;
assert.equal(md(`<p>其中${formula('\\alpha\n')}可学</p>`), '其中$\\alpha$可学');
assert.equal(md(`<p>KL = ${formula(' \\sum_k p_k')} 即</p>`), 'KL = $\\sum_k p_k$ 即');
assert.equal(md(`<p>${formula(' a = b ')}</p>`), '$$a = b$$');
assert.equal(md(`<p>甲${formula(' ')}乙</p>`), '甲$x$乙');
assert.equal(md('<p>甲<span class="ztext-math" data-tex=" "> </span>乙</p>'), '甲 乙');

console.log('emphasis tests passed');
