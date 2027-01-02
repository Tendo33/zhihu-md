/**
 * Background service worker for Zhihu-md extension
 * Handles file downloads and image packaging
 */

import { createLogger } from '../lib/logger.js';
import { recordRecent } from '../lib/recent-exports.js';
import { createLedgerRecorder } from '../lib/sync-ledger.js';
import { CANCEL_EXPORT } from '../lib/cancel.js';
import { shareWithPages } from '../lib/unasked.js';
import { createJobRunner } from '../lib/export-jobs.js';
import { createMenus, handleMenuClick, openAndWait, showLinkFailure } from './context-menu.js';
import { createBlobDownloader, downloadViaApi, savedName, waitForDownload } from '../lib/blob-download.js';
import { isExtensionPageSender, isTrustedHostSender } from '../lib/sender-guards.js';
import { OPEN_AI_SITE, TAB_OPEN, aiTabOpen, openAiSiteFor } from '../lib/ai-sites.js';
import { downloadImages } from './image-download.js';
import { createMcpBridge } from './mcp-bridge.js';
import { createPageExporter } from './page-exporter.js';
import { LANGUAGE_KEY, applyLanguage, loadLocale } from '../lib/locale.js';
import { createCollectionJob } from './collection-job.js';
import { collectionStore } from './collection-store.js';

const Logger = createLogger('[Zhihu-MD Background]');
const downloader = createBlobDownloader({ logger: Logger });
const ledgerRecorder = createLedgerRecorder({
  area: chrome.storage?.local,
  downloads: chrome.downloads,
  onError: (e) => Logger.warn('记录已导出条目失败', e),
});
ledgerRecorder.resume();
const mcpBridge = createMcpBridge({
  logger: Logger,
  openAndWaitFn: (props) => openAndWait(chrome.tabs, props),
  // Agent 的一次请求有时限，图片没下完就保留在线链接
  downloadImagesFn: (images) => downloadImages(images, { deadlineMs: 45000 }),
});
mcpBridge.start().catch?.((e) => Logger.warn('MCP Bridge 启动跳过', e && e.message));

const collection = createCollectionJob({ tabs: chrome.tabs, store: collectionStore, localArea: chrome.storage?.local });
if (globalThis.indexedDB) collectionStore.prune().catch(() => {});
const exporter = createPageExporter({
  collection,
  jobs: createJobRunner(),
  tabs: chrome.tabs,
  storage: chrome.storage,
  vault: mcpBridge,
  downloadBlob: async (blob, filename, { onStarted, onWaiting }) => {
    const safeName = filename || 'zhihu-article.md';
    const downloadId = await downloader.downloadBlob(blob, safeName, () => downloadViaApi(blob, safeName), { waitForSave: false });
    onStarted(downloadId);
    await waitForDownload(downloadId, { onWaiting });
    return { downloadId, filename: await savedName(downloadId, safeName) };
  },
  downloadImages,
  onFinished({ title, ok, result, syncCommit }) {
    recordRecent(chrome.storage, { title, ok, downloadId: result?.downloadId }).catch((e) => Logger.warn('记录最近导出失败', e));
    // 「只导新增」：存进文件夹或 Vault 的已经存好，直接记账；下载的由 recordDownload 等真正存好
    if (ok && syncCommit && result.target !== 'download') ledgerRecorder.record(syncCommit);
  },
  recordDownload: (commit, downloadId) => ledgerRecorder.record(commit, downloadId),
});

const isZhihuHost = (hostname) => hostname === 'zhihu.com' || hostname.endsWith('.zhihu.com');

// Listen for export and bridge status requests
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  Logger.info('收到消息:', message);
  const runtimeId = chrome.runtime?.id;
  const fromExtensionPage = isExtensionPageSender(sender, runtimeId);
  const fromTrustedSender = fromExtensionPage || isTrustedHostSender(sender, runtimeId, isZhihuHost);

  if (message.action === 'exportPage') {
    if (!fromTrustedSender) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    // 弹窗带 tabId；悬浮球、快捷键和右键菜单从页面里发来，用发送者的标签页（且不允许网页指定任意 target:'mcp'）
    const tab = sender?.tab;
    const target = fromExtensionPage ? message.target : undefined;
    exporter.exportPage({ tabId: tab?.id ?? message.tabId, url: tab?.url || message.url, title: message.title, target, options: message.options })
      .then(sendResponse);
    return true;
  } else if (message.action === CANCEL_EXPORT) {
    // 页面只能停自己的，弹窗按地址说停哪一页
    const canceled = fromTrustedSender && exporter.cancel(fromExtensionPage ? { url: message.url } : { tab: sender.tab?.id });
    sendResponse({ success: fromTrustedSender, canceled });
    return false;
  } else if (message.action === 'exportProgress') {
    if (fromTrustedSender) exporter.reportProgress(sender?.tab?.id, message.progress);
    return false;
  } else if (message.action === 'readNote') {
    if (!fromExtensionPage) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    exporter.readNote(message, (progress) => { chrome.runtime.sendMessage({ action: 'readNoteProgress', tabId: message.tabId, progress }).catch(() => {}); }).then(sendResponse);
    return true;
  } else if (message.action === 'saveNote') {
    if (!fromExtensionPage) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    exporter.saveNote(message.note, message.target).then(sendResponse);
    return true;
  } else if (message.action === TAB_OPEN) {
    if (!fromTrustedSender) {
      sendResponse({ open: false });
      return false;
    }
    aiTabOpen(message.tab).then(sendResponse);
    return true;
  } else if (message.action === OPEN_AI_SITE) {
    if (!fromTrustedSender) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    openAiSiteFor(message.site, sender.tab, message.files, message).then(sendResponse);
    return true;
  } else if (message.action === 'pauseExport') {
    if (!fromTrustedSender) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    collection.pause(message.url);
    sendResponse({ success: true });
    return false;
  } else if (message.action === 'mcpGetStatus') {
    if (!fromExtensionPage) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    sendResponse({ success: true, status: mcpBridge.getStatus() });
    return false;
  } else if (message.action === 'mcpReconnect') {
    if (!fromExtensionPage) {
      sendResponse({ success: false, error: 'Untrusted sender' });
      return false;
    }
    mcpBridge.start()
      .then((status) => sendResponse({ success: true, status }))
      .catch((error) => sendResponse({ success: false, error: error?.message || 'Reconnect failed' }));
    return true;
  } else if (message.action === 'mcpDecidePairing') {
    // 放行别的扩展等于交出密钥：只接受本扩展自己的页面，内容脚本不行
    if (!fromExtensionPage) return false;
    mcpBridge.decidePairing(message.ids, message.approve === true);
    sendResponse({ success: true });
    return false;
  } else {
    Logger.warn('未知的消息类型:', message.action);
  }
});

// Round 3：快捷键导出本页（manifest commands.export-page，默认 Alt+Shift+K；不需要权限）
if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command !== 'export-page') return;
    triggerExportInTab(tab).catch((e) => Logger.warn('快捷键导出未送达', e && e.message));
  });
}

export async function triggerExportInTab(tab) {
  const target = tab && tab.id != null ? tab : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!target || target.id == null) return { success: false };
  return chrome.tabs.sendMessage(target.id, { action: 'triggerExport' });
}

// Round 3 C-3：右键菜单
if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    handleMenuClick(info, tab, {
      tabs: chrome.tabs,
      openAndWait: (props) => openAndWait(chrome.tabs, props),
      notifyFailure: (tabId) => showLinkFailure(chrome.action, tabId),
    })
      .catch((e) => Logger.warn('右键菜单操作未送达', e && e.message));
  });
}

// 界面语言：安装、更新和浏览器启动时按设置备好文字；改了语言，右键菜单跟着换
loadLocale({ onChange: () => chrome.contextMenus && createMenus(chrome.contextMenus) });
async function prepareLanguage() {
  try {
    const { [LANGUAGE_KEY]: choice } = await chrome.storage.sync.get(LANGUAGE_KEY);
    await applyLanguage(choice);
  } catch (e) {
    Logger.warn('界面语言没能准备好', e && e.message);
  }
}
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await prepareLanguage();
  if (chrome.contextMenus) createMenus(chrome.contextMenus);
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome/welcome.html') });
});
shareWithPages();
chrome.runtime.onStartup?.addListener(async () => {
  await prepareLanguage();
  if (chrome.contextMenus) createMenus(chrome.contextMenus); // 快捷键可能改过
});
