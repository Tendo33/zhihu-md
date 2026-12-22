// 前端打磨：popup「在文件夹中显示」的命中区和紧凑图标按钮
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
// 样式：停用行只降标题颜色（整行 opacity 会让说明文字对比度不足 AA），输入框停用有灰底
{
  const css = read('options/options.css');
  const ui = read('lib/ui-v3.css');
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/is-disabled[^{]*\{[^}]*opacity/.test(noComments), '停用行不用 opacity');
  assert.match(ui, /\.field:disabled/);
}

// popup：行内「在文件夹中显示」命中区与紧凑图标按钮
{
  const css = read('popup/popup.css');
  assert.match(read('lib/ui-v3.css'), /--hit-min:\s*32px/);
  assert.match(read('lib/ui-v3.css'), /\.row-open\s*\{[^}]*width:\s*(?:30|32)px;\s*height:\s*(?:30|32)px;/, 'row-open 命中区');
  assert.match(css, /\.btn-open\s*\{[^}]*width:\s*28px;/, '图标按钮 28 宽，不挤已保存的文件名');
  const doc = parseHTML(read('popup/popup.html')).document;
  for (const id of ['open-btn', 'feedback-open']) {
    const b = doc.getElementById(id);
    assert.ok(b.classList.contains('btn-open'), `${id} 是紧凑按钮`);
    assert.equal(b.textContent.trim(), '', `${id} 只有图标，没有可见文字`);
    assert.equal(b.getAttribute('aria-label'), '在文件夹中显示');
    assert.equal(b.getAttribute('title'), '在文件夹中显示');
    assert.ok(b.querySelector('svg[aria-hidden="true"]'), `${id} 的图标是装饰性的`);
  }
}
console.log('options / popup polish tests passed');
