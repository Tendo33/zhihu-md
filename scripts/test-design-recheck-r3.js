// 设计复验：限流提示按钮不溢出、设置页用 v3 tokens、限流文案不重复
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const popup = read('popup/popup.css');
assert.match(popup, /\.alert\s*\{\s*flex-wrap:\s*wrap;\s*\}/, 'N1：提示框允许换行');
assert.match(popup, /\.alert \.x\s*\{[^}]*max-width:\s*100%/, 'N1：按钮区不超过整行');
assert.match(popup, /\.alert \.x \.btn\s*\{[^}]*max-width:\s*100%/, 'N1：按钮本身不超过整行');
const opt = read('options/options.css');
assert.ok(!/rgba\(12,\s*74,\s*110/.test(opt), 'S1：不再有旧天蓝色调阴影');
assert.ok(read('options/options.html').includes('../lib/ui-v3.css'), 'S1：设置页使用 ui-v3.css');
const js = read('popup/popup.js');
const nr = js.match(/function showNotReady\([^)]*\) \{([\s\S]*?)\n\}/)[1];
assert.ok(!/setExportActionsEnabled\(false, text\)/.test(nr), 'S2：不可导出原因只在提示框里出现一次');
assert.match(nr, /setExportActionsEnabled\(false, msg\('popHintNotReady', '暂不可导出，原因见下方提示'\)\)/);
console.log('design-recheck-r3 tests passed');
