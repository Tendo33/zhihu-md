// web-ext UNSAFE_VAR_ASSIGNMENT：外部 HTML 解析到惰性文档
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
const { parseHtmlInert } = await import('../lib/safe-dom.js');

const h = parseHtmlInert('<p>你好<img src="x" onerror="alert(1)"></p><script>bad()</script>');
assert.notEqual(h.ownerDocument, document, '外部 HTML 不进当前页面文档');
assert.equal(h.querySelector('p').textContent, '你好');
assert.equal(parseHtmlInert('').childNodes.length, 0);

console.log('safe dom tests passed');
