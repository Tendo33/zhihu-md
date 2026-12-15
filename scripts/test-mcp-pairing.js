// 配对 Token 可粘贴（与 `npx to-md-mcp init` 的共享 Token 对齐）+ 设置页给出统一 to-md-mcp 配置
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MCP_PORT,
  buildUnifiedMcpClientConfig,
  normalizeMcpToken,
  resolveMcpTokenInput,
} from '../lib/mcp-protocol.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

assert.deepEqual(normalizeMcpToken('  0123456789abcdef0123456789abcdef  '), { token: '0123456789abcdef0123456789abcdef', error: '' });
assert.deepEqual(normalizeMcpToken('custom_Token-1234'), { token: 'custom_Token-1234', error: '' });
assert.equal(normalizeMcpToken('').error, 'empty');
assert.equal(normalizeMcpToken('short').error, 'invalid');
assert.equal(normalizeMcpToken('has space in the middle 1234').error, 'invalid');
assert.equal(normalizeMcpToken('x'.repeat(129)).error, 'invalid');

const pasted = 'abcdefabcdefabcdefabcdefabcdefab';
assert.deepEqual(resolveMcpTokenInput({ raw: pasted }), { token: pasted, invalid: false });
assert.deepEqual(resolveMcpTokenInput({ raw: 'bad token' }), { token: '', invalid: true });
assert.deepEqual(resolveMcpTokenInput({ raw: '', enabled: false }), { token: '', invalid: false });
assert.match(resolveMcpTokenInput({ raw: '', enabled: true }).token, /^[0-9a-f]{32}$/);
const regen = resolveMcpTokenInput({ raw: pasted, regen: true });
assert.equal(regen.invalid, false);
assert.match(regen.token, /^[0-9a-f]{32}$/);
assert.notEqual(regen.token, pasted);

assert.deepEqual(JSON.parse(buildUnifiedMcpClientConfig({ port: DEFAULT_MCP_PORT, token: pasted })), {
  mcpServers: { 'to-md': { command: 'npx', args: ['-y', 'to-md-mcp'], env: { TO_MD_TOKEN: pasted } } },
});
assert.deepEqual(JSON.parse(buildUnifiedMcpClientConfig({ port: 18000, token: pasted })).mcpServers['to-md'].env, { TO_MD_TOKEN: pasted, ZHIHU_MD_PORT: '18000' });
assert.equal(JSON.parse(buildUnifiedMcpClientConfig()).mcpServers['to-md'].env.TO_MD_TOKEN, '<PASTE_TOKEN_FROM_SETTINGS>');

const html = fs.readFileSync(path.join(root, 'options/options.html'), 'utf8');
const input = html.match(/<input[^>]*id="mcpToken"[^>]*>/)[0];
assert.doesNotMatch(input, /\breadonly\b/);
assert.doesNotMatch(html, /mcp\/bin\.js/);
for (const loc of ['en', 'zh_CN']) {
  const m = JSON.parse(fs.readFileSync(path.join(root, `_locales/${loc}/messages.json`), 'utf8'));
  for (const k of ['optMcpEnabledDesc', 'optMcpTokenDesc', 'optMcpTokenErr', 'optMcpConfigSub']) assert.ok(m[k]?.message, `${loc} ${k}`);
  assert.doesNotMatch(m.optMcpStateErrorDesc.message, /mcp\/bin\.js/);
}
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], 'options.html has duplicated element ids');
console.log('mcp pairing: ok');
