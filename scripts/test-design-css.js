// Round 2 设计验收建议 1-5：开关品牌色、关闭态轨道、单一焦点环、深色阴影、tooltip 窄屏宽度
// 前端打磨：设置页不再引用旧的 lib/shared.css，也不再自带开关 / 容器样式；开关和分组卡片的外观由 ui-v2.css + series.css 提供。
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const opt = read('options/options.css');
const content = read('content/content.css');
const ui = read('lib/ui-v2.css');
const series = read('lib/series.css');
// 打开态品牌色（--select 在知乎品牌下就是 --brand）；关闭态是灰色实心轨道 + 白旋钮，没有旧 shared.css 的天蓝填充和内描边
assert.match(ui, /\.switch input:checked\+span\{background:var\(--brand\)\}/);
assert.match(series, /\.switch input:checked\+span\{background:var\(--select\);box-shadow:none\}/);
assert.match(series, /\.switch input:not\(:checked\)\+span\{background:var\(--text-disabled\);box-shadow:none\}/);
assert.ok(!/--switch-off/.test(opt), '设置页不再用旧 --switch-off');
assert.ok(!/\.slider \{[^}]*(background|box-shadow)/.test(opt), '设置页不再覆盖开关轨道的底色和描边');
assert.ok(!/focus-visible \+ \.slider \{\s*box-shadow/.test(opt), 'no double focus ring');
assert.match(opt, /\.switch input:focus-visible \+ \.slider \{ outline: 2px solid var\(--focus-ring\); outline-offset: 2px; \}/);
assert.ok(!/\.container\b/.test(opt), '设置页不再有 .container 规则：分组卡片无阴影由 series.css 的 .sp .grp 负责');
assert.match(series, /\.sp \.grp\{box-shadow:none/);
assert.match(content, /max-width: min\(280px, calc\(100vw - 96px\)\)/);
console.log('design css tests passed');

// 关闭态轨道（--text-disabled）对卡片底色的非文本对比度 ≥3:1（WCAG 1.4.11），浅色和深色都量
{
  const { parseTokens, resolve, ratio } = await import('./contrast.js');
  const pick = (sel) => ({ ...parseTokens(ui, (s) => s === sel), ...parseTokens(series, (s) => s === sel) });
  const L = pick(':root');
  const D = { ...L, ...pick('[data-theme=dark]') };
  for (const [n, v] of [['light', L], ['dark', D]]) {
    const r = ratio(resolve('var(--text-disabled)', v), resolve('var(--surface)', v));
    assert.ok(r >= 3, `${n} switch-off 轨道对卡片 ${r.toFixed(2)} < 3`);
    console.log(`switch-off ${n}: track/card ${r.toFixed(2)}`);
  }
}
