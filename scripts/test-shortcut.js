// Round 3：快捷键 export-page → 当前标签页 triggerExport → 悬浮球流程（无需新权限）
import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.src.json', import.meta.url), 'utf8'));
assert.equal(manifest.commands['export-page'].suggested_key.default, 'Alt+Shift+K');
assert.equal(manifest.commands['export-page'].suggested_key.mac, 'Alt+Shift+K');
assert.ok(!JSON.stringify(manifest.commands).includes('Alt+Shift+Z'), 'Alt+Shift+Z 在 Win/Linux 被 Chrome 标签组占用');
assert.ok(!manifest.permissions.includes('commands'), 'commands 不是权限');
assert.equal(manifest.minimum_chrome_version, '121', 'MV3 background.scripts（Firefox 支持）需要 Chrome 121+；也覆盖 color-mix 的 111+');

const L = {}; const sent = [];
const ev = (n) => ({ addListener: (fn) => { L[n] = fn; } });
globalThis.chrome = {
  runtime: { onMessage: ev('msg'), onInstalled: ev('inst'), id: 'me' },
  commands: { onCommand: ev('cmd') },
  tabs: { query: async () => [{ id: 4 }], sendMessage: async (id, m) => { sent.push([id, m.action]); return { success: true }; } },
  downloads: { download: async () => 1 },
  storage: { local: { get: async (d) => d, set: async () => {} }, sync: { get: (d, cb) => cb(d) } },
};
await import('../background/background.js');
assert.equal(typeof L.cmd, 'function', 'onCommand 已注册');
L.cmd('export-page', { id: 9 });
L.cmd('other', { id: 9 });
await new Promise((r) => setTimeout(r, 5));
L.cmd('export-page', undefined); // 没带 tab 时查当前标签页
await new Promise((r) => setTimeout(r, 5));
assert.deepEqual(sent, [[9, 'triggerExport'], [4, 'triggerExport']]);

console.log('shortcut tests passed');
