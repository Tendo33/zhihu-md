// 悬浮球 v3 深色取值与对比度验证：知乎夜间模式和系统深色保持一致，且通过 WCAG AA 对比度检查
import assert from 'assert';
import fs from 'fs';
const css = fs.readFileSync(new URL('../content/content.css', import.meta.url), 'utf8');

function block(re, label) {
  const m = css.match(re);
  assert.ok(m, `content.css 缺少 ${label}`);
  const vars = {};
  for (const [, k, v] of m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[k] = v.trim();
  return vars;
}
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
};
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0')).join('');

const base = block(/#zhihu-md-floating-ball \{([^}]*)\}/, '#zhihu-md-floating-ball 基础 token');
const zhihuDark = block(/:host\(\[data-theme="dark"\]\) #zhihu-md-floating-ball \{([^}]*)\}/, '知乎夜间模式下的球与提示框 token');
const sysDark = block(/@media \(prefers-color-scheme: dark\) \{\s*:host\(:not\(\[data-theme="light"\]\)\) #zhihu-md-floating-ball \{([^}]*)\}/, '系统深色下的球与提示框 token');

for (const [sel, v] of [['#zhihu-md-floating-ball:hover \\{', '--ball-bg-hover'], ['#zhihu-md-floating-ball:active \\{', '--ball-bg-active']]) {
  assert.match(css, new RegExp(sel + '[^}]*background: var\\(' + v + '\\)'), `${sel} 要用 ${v}`);
}
assert.match(css, /background: var\(--ball-bg\);/, '球底色要用 --ball-bg');

for (const [name, d] of [['知乎夜间模式', zhihuDark], ['系统深色', sysDark]]) {
  assert.strictEqual(d['--ball-fg'].toLowerCase(), '#ffffff', `${name}：球上图标白色`);
  for (const k of ['--ball-bg', '--ball-bg-hover', '--ball-bg-active']) {
    for (const page of ['#191b1f', '#121212']) {
      assert.ok(ratio(d[k], page) >= 3.0, `${name} ${k} ${d[k]} 对 ${page} 只有 ${ratio(d[k], page).toFixed(2)}`);
    }
    assert.ok(ratio(d[k], '#ffffff') >= 4.2, `${name} ${k} 白字对比度不足`);
  }
  assert.ok(lum(d['--ball-bg-hover']) > lum(d['--ball-bg']), `${name}：深色下悬停比静止更亮`);
}

for (const k of ['--ball-bg', '--ball-bg-hover', '--ball-bg-active', '--ball-fg', '--bg-secondary', '--text-primary', '--accent', '--focus-ring', '--success', '--error', '--warning', '--warning-text']) {
  assert.strictEqual(zhihuDark[k], sysDark[k], `${k} 两种深色判定不一致`);
}

assert.ok(lum(base['--accent-hover']) < lum(base['--accent']), '亮色悬停为加深');

for (const page of ['#191b1f', '#121212']) {
  const bg = mix(sysDark['--bg-secondary'], page, 0.92);
  assert.ok(ratio(sysDark['--text-primary'], bg) >= 4.5, `深色提示框文字对比度 ${ratio(sysDark['--text-primary'], bg).toFixed(2)}`);
  for (const k of ['--error', '--warning-text']) {
    assert.ok(ratio(sysDark[k], bg) >= 4.5, `系统深色 ${k} 提示框文字对比度不足`);
  }
}
assert.ok(ratio(base['--text-primary'], mix(base['--bg-secondary'], '#ffffff', 0.92)) >= 4.5, '亮色提示框文字对比度');
for (const k of ['--error', '--success']) {
  assert.ok(ratio(sysDark['--accent-inverse'], sysDark[k]) >= 4.5, `系统深色 ${k} 球底上的图标对比度不足 4.5`);
}
console.log('ball dark token tests passed');
