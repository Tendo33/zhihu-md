// Regression tests: options.html#mcp hash init without TDZ crash + background mcpDecidePairing sender guard
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const html = fs.readFileSync(new URL('../options/options.html', import.meta.url), 'utf8');

// 1. Opening options.html#mcp when readyState is already 'complete' must not throw TDZ ReferenceError
{
  const page = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  Object.defineProperty(page.window, 'location', {
    configurable: true,
    value: { hash: '#mcp' },
  });
  Object.defineProperty(page.document, 'readyState', {
    configurable: true,
    value: 'complete',
  });
  globalThis.window = page.window;
  globalThis.document = page.document;
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.chrome = {
    runtime: {
      id: 'zhihu-test-ext',
      getManifest: () => ({ version: '1.7.0' }),
      getURL: (p) => `chrome-extension://zhihu-test-ext/${p}`,
      sendMessage: async () => ({ status: { state: 'disabled' } }),
    },
    storage: {
      sync: { get: (d, cb) => cb({ ...d }), set: (o, cb) => { cb && cb(); } },
      local: { get: (d, cb) => cb({ ...d }), set: (o, cb) => { cb && cb(); } },
    },
  };
  await import('../options/options.js?hash-mcp-regression');
  const advancedPanel = page.document.querySelector('.panel[data-panel="advanced"]');
  assert.equal(advancedPanel?.classList.contains('is-active'), true, '#mcp should activate advanced panel cleanly');
}

// 2. background mcpDecidePairing must accept Chrome/Firefox extension pages and reject content scripts / foreign IDs
{
  let onMessageHandler = null;
  const runtimeId = 'zhihu-md@tendo33';
  const ffBase = 'moz-extension://11111111-2222-3333-4444-555555555555/';
  globalThis.chrome = {
    runtime: {
      id: runtimeId,
      getURL: (p) => `${ffBase}${p}`,
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener(fn) { onMessageHandler = fn; } },
    },
    storage: {
      sync: { get: async () => ({}) },
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener() {} },
    },
    tabs: { query: async () => [], sendMessage: async () => ({}) },
    commands: { onCommand: { addListener() {} } },
    contextMenus: { create() {}, removeAll(cb) { cb && cb(); }, onClicked: { addListener() {} } },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
    downloads: { onCreated: { addListener() {} }, onChanged: { addListener() {} } },
  };
  await import('../background/background.js?sender-guard-regression');
  assert.equal(typeof onMessageHandler, 'function');

  const sendPairing = (sender) => {
    let responded = false;
    onMessageHandler({ action: 'mcpDecidePairing', ids: ['peer-1'], approve: true }, sender, () => { responded = true; });
    return responded;
  };

  assert.equal(sendPairing({ id: runtimeId, url: `chrome-extension://${runtimeId}/options/options.html` }), true, 'Chrome extension page allowed');
  assert.equal(sendPairing({ id: runtimeId, url: `${ffBase}options/options.html`, tab: { id: 7 } }), true, 'Firefox extension page allowed');
  assert.equal(sendPairing({ id: runtimeId, url: 'https://www.zhihu.com/question/123', tab: { id: 1 } }), false, 'web content script rejected');
  assert.equal(sendPairing({ id: 'other-ext', url: `${ffBase}options/options.html` }), false, 'foreign extension id rejected');
  assert.equal(sendPairing({ id: runtimeId, url: 'chrome-extension://other-ext/options/options.html' }), false, 'foreign chrome-extension url rejected');
}

console.log('options hash & mcpDecidePairing sender guard: ok');
process.exit(0);
