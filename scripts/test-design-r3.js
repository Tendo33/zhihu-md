// 设计验收 R3（zhihu）：设置页用 ui-v2 / series tokens、--danger #b42318、悬浮球单焦点环与 700/14 字形、行内时间 12px、Z2-01 气泡 border-box
// 前端打磨：旧的 lib/shared.css 已移除（设置页只用 ui-v2.css + series.css）；原来桥接 shared.css 同名 token 的断言，改为断言设置页不再用这些旧 token。
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('options/options.html');
const opt = read('options/options.css');
const ui = read('lib/ui-v2.css');
const content = read('content/content.css');
const popup = read('popup/popup.css');

assert.match(html, /<html[^>]*data-brand="zhihu"/);
assert.ok(!html.includes('shared.css'), '设置页不再引用旧的 lib/shared.css');
assert.ok(!fs.existsSync(new URL('../lib/shared.css', import.meta.url)), 'lib/shared.css 已删除');
assert.ok(!read('scripts/build.js').includes('shared.css'), 'build 不再复制 shared.css');
{
  const at = (s) => html.indexOf(s);
  assert.ok(at('../lib/ui-v2.css') > 0 && at('../lib/series.css') > at('../lib/ui-v2.css') && at('href="options.css"') > at('../lib/series.css'), '样式顺序：ui-v2 → series → options');
}
assert.match(opt, /--focus-ring: var\(--focus\);/, '焦点环 token 指向 --focus');
for (const legacy of ['--bg-card', '--bg-primary', '--bg-secondary', '--bg-hover', '--text-primary', '--text-secondary', '--text-tertiary', '--border-subtle', '--switch-off', '--duration-', '--ease-smooth', '--radius-', '--accent', '--blue']) {
  assert.ok(!opt.includes(legacy), `设置页不再使用旧 shared.css 的 ${legacy}`);
}
for (const hex of ['#f0f9ff', '#0c4a6e', '#0f172a']) assert.ok(![html, opt].some((s) => s.toLowerCase().includes(hex)), hex);
assert.match(ui, /--danger:#b42318;/);
const fv = content.match(/#zhihu-md-floating-ball:focus-visible \{([^}]*)\}/)[1];
assert.match(fv, /outline: 2px solid var\(--focus-ring\) !important;/);
assert.ok(!/box-shadow/.test(fv), 'L-07：聚焦不叠加投影');
assert.match(fv, /outline-offset: 2px !important;/);
assert.ok(!/color-mix/.test(fv), '单层焦点环：不再有 color-mix 外圈');
assert.match(content, /font: 700 14px\/1 system-ui, [^;]*"Noto Sans", sans-serif;/);
const err = content.match(/#zhihu-md-floating-ball\.error \.tooltip,\n#zhihu-md-floating-ball\.warning \.tooltip \{([^}]*)\}/)[1];
assert.match(err, /box-sizing: border-box;/);
assert.match(popup, /\.row small \{[^}]*font-size: var\(--fs-xs\)/);
// 前端打磨：末尾的 v2.1 视觉精修覆盖块已删除，不再盖住 v3 的提示框圆角 / 阴影，球底也不再有光泽渐变
assert.ok(!/v2\.1/.test(content), 'content.css 不再有 v2.1 视觉精修覆盖块');
assert.ok(!/background-image: linear-gradient/.test(content), '球底是纯色，没有光泽渐变');
{
  // 只数顶格的基础规则；prefers-reduced-motion 里缩进的同名选择器不算
  const tip = content.match(/(?:^|\n)#zhihu-md-floating-ball \.tooltip \{([^}]*)\}/g);
  assert.equal(tip.length, 1, '提示框基础规则只有一份');
  assert.match(tip[0], /border-radius: 10px;/, 'v3 提示框圆角 10px');
}
console.log('design-r3 css tests passed');
