// 弹窗测试用的 chrome 桩：补上弹窗需要的接口，并让 exportPage 走「向标签页取内容 → 交给测试给的后台结果」。
// 传入的 runtime.sendMessage 只需要返回保存结果，例如 { success: true, downloadId: 9, filename: 'q.md' }。
export function withExportPage(chrome) {
  const save = chrome.runtime.sendMessage;
  const { sync } = chrome.storage;
  const get = sync.get;
  sync.get = (query, cb) => {
    if (cb) return get(query, cb);
    return new Promise((resolve) => { get(query, resolve); });
  };
  chrome.storage.onChanged ||= { addListener() {}, removeListener() {} };
  chrome.runtime.sendMessage = async (message) => {
    if (message.action === 'mcpGetStatus') return { success: true, status: { state: 'disabled' } };
    if (message.action !== 'exportPage') return save(message);
    const page = await chrome.tabs.sendMessage(message.tabId, { action: 'exportMarkdown' });
    if (!page?.success) return { success: false, code: page?.reason || 'failed', error: page?.error };
    const { filename, partial, truncated, incremental } = page.data;
    return { success: true, filename, partial, truncated, incremental, ...await save(message) };
  };
  return chrome;
}
