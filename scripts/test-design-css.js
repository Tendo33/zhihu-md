// v3 设计样式校验：开关品牌色、关闭态轨道对比度 ≥3:1、单一焦点环、tooltip 窄屏宽度
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const opt = read('options/options.css');
const content = read('content/content.css');
const ui = read('lib/ui-v3.css');

assert.match(ui, /\.switch input:checked \+ \.slider\s*\{\s*background:\s*var\(--select\);/);
assert.match(ui, /\.switch \.slider\s*\{[\s\S]*?background:\s*var\(--text-disabled\);/);
assert.ok(!/--switch-off/.test(opt), '设置页不再用旧 --switch-off');
assert.ok(!/focus-visible \+ \.slider \{\s*box-shadow/.test(opt), 'no double focus ring');
assert.match(ui, /\.switch input:focus-visible \+ \.slider\s*\{\s*outline:\s*2px solid var\(--focus\);\s*outline-offset:\s*2px;/);
assert.match(content, /max-width:\s*min\(280px, calc\(100vw - 96px\)\)/);
console.log('design css tests passed');

// 关闭态轨道（--text-disabled）对卡片底色的非文本对比度 ≥3:1（WCAG 1.4.11），浅色和深色都量
{
  const { parseTokens, resolve, ratio } = await import('./contrast.js');
  const pick = (sel) => parseTokens(ui, (s) => s === sel);
  const L = { ...pick(':root'), ...pick('[data-brand="zhihu"]') };
  const D = { ...L, ...pick('[data-theme="dark"]'), ...pick('[data-theme="dark"][data-brand="zhihu"]') };
  for (const [n, v] of [['light', L], ['dark', D]]) {
    const r = ratio(resolve('var(--text-disabled)', v), resolve('var(--surface)', v));
    assert.ok(r >= 3, `${n} switch-off 轨道对卡片 ${r.toFixed(2)} < 3`);
    console.log(`switch-off ${n}: track/card ${r.toFixed(2)}`);
  }
}
