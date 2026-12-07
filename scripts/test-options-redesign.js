// 设置页 v3（Linear / Raycast 双栏工作区）：语义无障碍、开关单旋钮、数字框、说明文案、0 哨兵值、保存交互
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { descText } from './options-desc-text.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('options/options.html');
const css = read('options/options.css');
const ui = read('lib/ui-v3.css');
const rule = (sel) => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : null;
};

// 1. 开关单旋钮：仅由 ui-v3.css 的 .switch .slider::after 渲染
assert.ok(!/\.slider:before/.test(css), '不再有 .slider:before');
assert.match(ui, /\.switch \.slider::after\s*\{[\s\S]*?width:\s*18px;\s*height:\s*18px;/);
assert.match(ui, /\.switch input:checked \+ \.slider::after\s*\{\s*transform:\s*translateX\(16px\);/);
assert.ok(!/prefers-color-scheme/.test(css), '设置页深色主题统一交给 ui-v3.css tokens');

// 2. 双栏工作区与 open_in_tab
assert.match(rule('.opt-shell'), /grid-template-columns:\s*236px 1fr;/);
assert.match(rule('.option-item'), /align-items:\s*center;/);
assert.ok(!/position:\s*fixed/.test(css), '没有 fixed 浮层');
const mf = JSON.parse(read('manifest.src.json'));
assert.equal(mf.options_ui.open_in_tab, true, 'open_in_tab 保持 true');

// 3. 保存提示与版本号 + 警示行无障碍关联
assert.match(html, /<span id="status" class="status-msg" role="status" aria-live="polite" aria-atomic="true"><\/span>/);
assert.match(html, /<span id="app-version" class="chip">v<\/span>/);
assert.match(html, /<div class="field-note" id="note-maxAnswerCount" role="status" aria-live="polite"><\/div>/);
assert.match(html, /aria-describedby="desc-maxAnswerCount note-maxAnswerCount"/);
assert.match(rule('.field-note'), /color:\s*var\(--warning\);/);
assert.match(read('options/options.js'), /\}, 2500\);/, '2.5 秒后淡出');

// 4. 数字框 & 标题 & 说明文案
assert.match(html, /id="label-maxAnswerCount"[^>]*>最多导出条数</);
assert.ok(!html.includes('最大下载回答数'));
assert.match(html, /<div class="num">\s*<input type="number" id="maxAnswerCount"[^>]*class="field number-input"[^>]*>\s*<span class="num-unit" aria-hidden="true">条<\/span>\s*<\/div>/);
const n = rule('.number-input');
assert.match(n, /width:\s*88px;/);
assert.match(n, /text-align:\s*right;/);
assert.match(n, /appearance:\s*textfield;/);
assert.match(n, /-moz-appearance:\s*textfield;/);

assert.equal(descText(html, 'showFloatingBall'), '在知乎首页、关注、热榜、问题、回答、专栏、想法与收藏夹页显示悬浮球：点击下载，右键复制。');
assert.equal(descText(html, 'maxAnswerCount'), '问题页的回答、收藏夹、专栏目录，以及首页、关注信息流都按这个数量导出。填 0 表示尽量全部导出（最多 1000 条）；没导完时文件会标注已截断。');
assert.equal(descText(html, 'downloadImages'), '把文中图片一起保存，导出为含 .md 和图片文件夹的 ZIP 包；关闭时图片保留在线链接。');
assert.equal(descText(html, 'imageDir'), '下载图片到本地时，图片放在 ZIP 里的这个文件夹中。默认是 images。只能用文字、数字、下划线、短横线和点。');

// 5. 语义无障碍（label for / role=switch / 原生 checkbox 不写 aria-checked）与真实交互
for (const k of ['showFloatingBall', 'maxAnswerCount', 'downloadImages', 'imageDir', 'includeComments', 'maxComments', 'filenameTemplate', 'mcpEnabled', 'mcpPort', 'mcpToken']) {
  assert.match(html, new RegExp(`<label class="option-label" id="label-${k}" for="${k}">`), `${k} 用 <label for>`);
}
assert.ok(!html.includes('<label class="switch">'), '开关外层不再是 label');
assert.ok(!html.includes('aria-checked'), '原生 checkbox 不写 aria-checked');

{
  const page = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  globalThis.window = page.window;
  globalThis.document = page.document;
  let store = { showFloatingBall: true, maxAnswerCount: 20, downloadImages: false };
  globalThis.chrome = {
    storage: {
      sync: { get: (d, cb) => cb({ ...d, ...store }), set: (o, cb) => { store = { ...store, ...o }; cb && cb(); } },
      local: { get: (d, cb) => cb({ ...d }), set: (o, cb) => { cb && cb(); } },
    },
  };
  await import('../options/options.js?v3-m7');
  page.document.dispatchEvent(new page.window.Event('DOMContentLoaded'));
  const ball = page.document.getElementById('showFloatingBall');
  const img = page.document.getElementById('downloadImages');
  assert.equal(ball.checked, true);
  assert.equal(img.checked, false);
  img.checked = true;
  img.dispatchEvent(new page.window.Event('change'));
  assert.equal(store.downloadImages, true);
  assert.equal(page.document.getElementById('status').textContent, '✓ 已保存');
}

// 6. 0 哨兵值语义保持不变
{
  const { normalizeAnswerCount, MIN_ANSWER_NOTE } = await import('../lib/answer-limit.js');
  assert.deepEqual(normalizeAnswerCount('0'), { value: 0, note: '' });
  for (const v of ['-1', '0.5']) assert.deepEqual(normalizeAnswerCount(v), { value: 1, note: MIN_ANSWER_NOTE });
  const feed = read('content/modules/exporters/feed.js');
  assert.match(feed, /maxItemCount === 0 \? MAX_ANSWER_LIMIT : maxItemCount/);
}

console.log('options v3 redesign tests passed');
