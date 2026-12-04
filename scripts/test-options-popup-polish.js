// 前端打磨：设置页「图片文件夹」随「下载图片到本地」启用 / 停用；popup「在文件夹中显示」的命中区和紧凑图标按钮
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const optHtml = read('options/options.html');

// 静态结构：从属行默认停用，输入框带 disabled，紧跟在「下载图片到本地」后面
{
  const { document } = parseHTML(optHtml);
  const row = document.getElementById('row-imageDir');
  assert.ok(row && row.classList.contains('option-item--sub') && row.classList.contains('is-disabled'), '图片文件夹行是从属行，默认停用');
  assert.equal(document.getElementById('imageDir').hasAttribute('disabled'), true, '输入框默认 disabled');
  assert.ok(row.previousElementSibling.querySelector('#downloadImages'), '从属行紧跟在「下载图片到本地」后面');
}

async function load(stored, tag) {
  const { window, document } = parseHTML(optHtml.replace(/<script[\s\S]*?<\/script>/g, ''));
  globalThis.window = window; globalThis.document = document;
  let store = { showFloatingBall: true, maxAnswerCount: 20, downloadImages: false, imageDir: 'images', ...stored };
  globalThis.chrome = { storage: { sync: { get: (d, cb) => cb({ ...d, ...store }), set: (o, cb) => { store = { ...store, ...o }; cb && cb(); } } } };
  await import(`../options/options.js?state-${tag}`);
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const $ = (id) => document.getElementById(id);
  return { window, row: $('row-imageDir'), dir: $('imageDir'), box: $('downloadImages') };
}

// 读取到「关闭」：禁用；勾选后可编辑，取消后再次禁用
{
  const { window, row, dir, box } = await load({ downloadImages: false }, 'off');
  assert.equal(dir.hasAttribute('disabled'), true, '关闭时输入框禁用');
  assert.ok(row.classList.contains('is-disabled'), '关闭时整行标记 is-disabled');
  box.checked = true; box.dispatchEvent(new window.Event('change'));
  assert.equal(dir.hasAttribute('disabled'), false, '打开后可编辑');
  assert.ok(!row.classList.contains('is-disabled'));
  box.checked = false; box.dispatchEvent(new window.Event('change'));
  assert.equal(dir.hasAttribute('disabled'), true, '再次关闭后禁用');
  assert.ok(row.classList.contains('is-disabled'));
}
// 读取到「开启」：直接可编辑
{
  const { row, dir } = await load({ downloadImages: true }, 'on');
  assert.equal(dir.hasAttribute('disabled'), false, '已开启时读取后启用');
  assert.ok(!row.classList.contains('is-disabled'));
}

// 样式：停用行只降标题颜色（整行 opacity 会让说明文字对比度不足 AA），输入框停用有灰底
{
  const css = read('options/options.css');
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, ''); // 注释里解释「为什么不用 opacity」，不能算样式声明
  assert.ok(!/is-disabled[^{]*\{[^}]*opacity/.test(noComments), '停用行不用 opacity');
  assert.match(css, /\.text-input:disabled/);
}

// popup：行内「在文件夹中显示」命中区 32×32（= ui-v2 --hit-min），已保存 / 部分导出里的是紧凑图标按钮
{
  const css = read('popup/popup.css');
  assert.match(read('lib/ui-v2.css'), /--hit-min:32px/);
  assert.match(css, /\.row-open \{[^}]*width: 32px; height: 32px;/, 'row-open 命中区 32×32');
  assert.match(css, /\.btn-open \{[^}]*width: 28px;/, '图标按钮 28 宽，不挤已保存的文件名');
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
