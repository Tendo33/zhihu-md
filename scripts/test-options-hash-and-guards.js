// 只有扩展自己的页面能决定配对；网页里的脚本和别的扩展不行
import assert from 'node:assert/strict';

// background mcpDecidePairing must accept Chrome/Firefox extension pages and reject content scripts / foreign IDs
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

console.log('mcpDecidePairing sender guard: ok');
process.exit(0);
