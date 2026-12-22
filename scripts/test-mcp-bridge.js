import assert from 'node:assert/strict';
import {
  DEFAULT_MCP_PORT,
  buildLoopbackWsUrl,
  generateMcpToken,
  normalizeMcpPort,
  normalizeVaultSubdir,
} from '../lib/mcp-protocol.js';
import { createMcpBridge } from '../background/mcp-bridge.js';

// 1. Protocol & loopback safety tests
assert.equal(normalizeMcpPort('').port, DEFAULT_MCP_PORT);
assert.equal(normalizeMcpPort('18000').port, 18000);
assert.equal(normalizeMcpPort('80').error, 'range');
assert.equal(normalizeMcpPort('abc').error, 'invalid');
assert.equal(buildLoopbackWsUrl(18000), 'ws://127.0.0.1:18000');
const token = generateMcpToken();
assert.match(token, /^[0-9a-f]{32}$/);

// 2. 请求映射：当前标签页就地导出；给网址时开后台标签页、下载图片、用完关掉
{
  const opened = [];
  const closed = [];
  const { handleRpc } = createMcpBridge({
    tabs: {
      query: async (q) => (q.active ? [{ id: 101, url: 'https://zhuanlan.zhihu.com/p/777', title: '当前文章' }] : []),
      sendMessage: async (_tabId, msg) => (msg.action === 'exportMarkdown' ? {
        success: true,
        data: {
          filename: 'MCP_测试文章.md', title: 'MCP 测试文章', author: '作者', type: 'column', content: '![图](images/img_001.jpg)\n',
          images: msg.downloadImages ? [{ url: 'https://pic1.zhimg.com/v2-a.jpg', filename: 'img_001.jpg' }] : [], imageDir: 'images',
        },
      } : { success: false }),
      remove: async (id) => { closed.push(id); },
    },
    openAndWaitFn: async (props) => { opened.push(props.url); return { id: 202 }; },
    downloadImagesFn: async () => [{ ok: true, data: new Uint8Array([0xff, 0xd8, 0xff]), contentType: 'image/jpeg' }],
  });
  const active = await handleRpc('export_active_tab', {});
  assert.equal(active.title, 'MCP 测试文章');
  assert.deepEqual([opened, closed], [[], []]);
  const saved = await handleRpc('export_url', { url: 'https://zhuanlan.zhihu.com/p/888', downloadImages: true });
  assert.equal(saved.images.length, 1);
  assert.deepEqual([opened, closed], [['https://zhuanlan.zhihu.com/p/888'], [202]]);
  await assert.rejects(handleRpc('export_url', { url: 'https://example.com/not-zhihu' }));
}

// 3. Vault 子目录校验；重复启动只挂一个 storage 监听
assert.deepEqual(normalizeVaultSubdir('Inbox/Zhihu'), { subdir: 'Inbox/Zhihu', error: '' });
assert.equal(normalizeVaultSubdir('../escape').error, 'traversal');
assert.equal(normalizeVaultSubdir('/etc/passwd').error, 'absolute');
let listenerCount = 0;
const dedupBridge = createMcpBridge({
  storage: {
    local: { get: async () => ({ mcpEnabled: false }) },
    onChanged: { addListener: () => { listenerCount += 1; } },
  },
});
await dedupBridge.start();
await dedupBridge.start();
assert.equal(listenerCount, 1);
dedupBridge.stop();

console.log('MCP bridge tests passed');
