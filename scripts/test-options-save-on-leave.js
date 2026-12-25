// 设置页：填完输入框直接关标签页，内容也要保存；贴进来的内容立刻保存，改完又离开的不重复保存
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const html = fs.readFileSync(new URL('../options/options.html', import.meta.url), 'utf8');
const { document, window } = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
Object.defineProperty(window, 'location', { configurable: true, value: { hash: '' } });
Object.defineProperty(document, 'readyState', { configurable: true, value: 'complete' });
const writes = [];
const read = (keys) => (keys && typeof keys === 'object' && !Array.isArray(keys) ? { ...keys } : {});
const area = { get: (keys, cb) => (cb ? cb(read(keys)) : Promise.resolve(read(keys))), set: (values, cb) => { writes.push(values); cb?.(); return Promise.resolve(); }, remove: async () => {} };
Object.assign(globalThis, {
  window, document, requestAnimationFrame: (fn) => fn(),
  chrome: { runtime: { getManifest: () => ({ version: '0' }), getURL: (p) => p, sendMessage: async () => ({}) }, storage: { sync: area, local: area, onChanged: { addListener() {} } } },
});
await import('../options/options.js');
const settle = () => new Promise((resolve) => { setTimeout(resolve, 30); });
await settle();

function type(id, value, inputType = 'insertText') {
  const field = document.getElementById(id);
  field.value = value;
  field.dispatchEvent(Object.assign(new window.Event('input', { bubbles: true }), { inputType }));
  return field;
}
async function hide() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new window.Event('visibilitychange'));
  await settle();
}

for (const [id, value, stored] of [['obsidianVault', '我的笔记', '我的笔记'], ['customTags', '阅读', '阅读'], ['maxAnswerCount', '50', 50], ['imageDir', '配图', '配图']]) {
  writes.length = 0;
  type(id, value);
  assert.equal(writes.length, 0, `${id}：还在输入时不保存`);
  await hide();
  assert.equal(writes[0]?.[id], stored, `${id}：关掉页面时保存`);
}

writes.length = 0;
type('obsidianVault', '贴进来的', 'insertFromPaste');
assert.equal(writes[0]?.obsidianVault, '贴进来的');

// 粘贴的内容以空格结尾：不改写输入框，接着打字不会粘在一起
writes.length = 0;
assert.equal(type('obsidianVault', 'My ', 'insertFromPaste').value, 'My ');
type('obsidianVault', 'My Vault');
await hide();
assert.equal(writes.at(-1).obsidianVault, 'My Vault');

writes.length = 0;
type('customTags', '已保存').dispatchEvent(new window.Event('change', { bubbles: true }));
await hide();
assert.equal(writes.length, 1);

console.log('options save on leave tests passed');
process.exit(0);
