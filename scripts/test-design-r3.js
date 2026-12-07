// v3 设计验收：ui-v3 tokens、语义危险色、悬浮球单焦点环与字形、提示框 border-box
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('options/options.html');
const opt = read('options/options.css');
const ui = read('lib/ui-v3.css');
const content = read('content/content.css');
const popup = read('popup/popup.css');

assert.match(html, /<html[^>]*data-brand="zhihu"/);
assert.ok(!html.includes('shared.css'), '设置页不再引用旧的 lib/shared.css');
assert.ok(!fs.existsSync(new URL('../lib/shared.css', import.meta.url)), 'lib/shared.css 已删除');
assert.ok(!read('scripts/build.js').includes('shared.css'), 'build 不再复制 shared.css');
{
  const at = (s) => html.indexOf(s);
  assert.ok(at('../lib/ui-v3.css') > 0 && at('href="options.css"') > at('../lib/ui-v3.css'), '样式顺序：ui-v3 → options');
}
for (const legacy of ['--bg-card', '--bg-primary', '--bg-secondary', '--bg-hover', '--text-primary', '--text-secondary', '--text-tertiary', '--border-subtle', '--switch-off', '--duration-', '--ease-smooth', '--radius-', '--accent', '--blue']) {
  assert.ok(!opt.includes(legacy), `设置页不再使用旧 shared.css 的 ${legacy}`);
}
assert.match(ui, /--danger:\s*#b91c1c;/);
const fv = content.match(/#zhihu-md-floating-ball:focus-visible \{([^}]*)\}/)[1];
assert.match(fv, /outline: 2px solid var\(--focus-ring\) !important;/);
assert.ok(!/box-shadow/.test(fv), '聚焦不叠加投影');
assert.match(fv, /outline-offset: 2px !important;/);
assert.ok(!/color-mix/.test(fv), '单层焦点环：不再有 color-mix 外圈');
const err = content.match(/#zhihu-md-floating-ball\.error \.tooltip,\n#zhihu-md-floating-ball\.warning \.tooltip \{([^}]*)\}/)[1];
assert.match(err, /box-sizing: border-box;/);
assert.match(popup, /\.row small \{[^}]*font-size: var\(--fs-2?xs\)/);
const tip = content.match(/(?:^|\n)#zhihu-md-floating-ball \.tooltip \{([^}]*)\}/g);
assert.equal(tip.length, 1, '提示框基础规则只有一份');
console.log('design-r3 css tests passed');
