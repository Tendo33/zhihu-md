// 第三轮 B（主管决定 + 设计定稿）：按规则保留在线链接的图片单独计数（kept），不算「N 张图片未能下载」
import assert from 'node:assert/strict';
import { applyImageResults } from '../lib/image-pack.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG = new TextEncoder().encode('<svg/>');
const imgs = (n) => Array.from({ length: n }, (_, i) => ({ url: `https://pic1.zhimg.com/v2-${i}.png`, filename: `img_${i}.png` }));
const md = (list) => list.map((im) => `![](images/${im.filename})`).join('\n');

// 计数拆分
{
  const a = imgs(3);
  const onlyKept = applyImageResults(md(a), a, [{ ok: true, data: PNG }, { ok: false, kept: true }, { ok: true, data: SVG, contentType: 'image/svg+xml' }]);
  assert.deepEqual([onlyKept.failed, onlyKept.kept], [0, 2], '只有保留');
  const onlyFailed = applyImageResults(md(a), a, [{ ok: true, data: PNG }, { ok: false }, { ok: false }]);
  assert.deepEqual([onlyFailed.failed, onlyFailed.kept], [2, 0], '只有失败');
  const both = applyImageResults(md(a), a, [{ ok: false }, { ok: false, kept: true }, { ok: true, data: SVG }]);
  assert.deepEqual([both.failed, both.kept], [1, 2], '两者都有');
  assert.ok(!both.content.includes('](images/'), '失败和保留都回退在线链接');
}

console.log('image kept tests passed');
