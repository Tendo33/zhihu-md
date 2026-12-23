/**
 * 弹窗复制与 Obsidian URI 交接动作。
 */
import { copyTextLater } from '../lib/clipboard.js';
import { ExportFailure } from '../lib/failure-text.js';
import { msg } from '../lib/page-i18n.js';
import { estimateMarkdownStats, formatTokenCount } from '../lib/export-options.js';
import { buildObsidianNewUri } from '../lib/obsidian-uri.js';

async function openExternalUri(tabId, uri, doc = globalThis.document) {
  try {
    await chrome.tabs.update(tabId, { url: uri });
    return;
  } catch (tabErr) {
    // Firefox WebExtensions rejects custom protocol schemes (obsidian://) in tabs.update
    if (doc && typeof doc.createElement === 'function' && doc.body) {
      const a = doc.createElement('a');
      a.href = uri;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      doc.body.appendChild(a);
      try {
        a.click();
        return;
      } finally {
        a.remove();
      }
    }
    throw tabErr;
  }
}

export function createPopupCopyActions({
  Logger,
  COPY,
  vaultBtn,
  openBtn,
  actionOk,
  copyLabel,
  statusBadge,
  batch,
  shared,
  getState,
  setStartedAt,
  setLastDownloadId,
  setFailure,
  safeSendMessage,
  hideAlerts,
  showActionFeedback,
  setRetry,
  setRunning,
  updateStatus,
  setSavedFilename,
  setImageLine,
  setRecentRows,
  showExportFailure,
  setExportActionsEnabled,
  describeLocalized,
}) {
  let copyResetTimer = null;

  /** 存入 Obsidian（不需要本地服务）：取正文 → 写剪贴板 → obsidian://new?clipboard，由 Obsidian 建笔记 */
  function handleObsidianSave() {
    hideAlerts();
    showActionFeedback(null);
    setRetry(null);
    setRunning(vaultBtn);
    setStartedAt(Date.now());
    const { currentTab, obsidian } = getState();
    let data = null;
    const copied = copyTextLater(async () => {
      const response = await safeSendMessage(currentTab.id, { action: 'exportMarkdown', downloadImages: false, ...(batch.active ? { options: { maxAnswerCount: batch.value() } } : {}) });
      if (!response?.success) throw new ExportFailure(response);
      data = response.data;
      return data.content;
    });
    copied.then(async () => {
      const note = buildObsidianNewUri({ ...obsidian, filename: data.filename });
      if (!note) throw Object.assign(new Error('Obsidian vault not configured'), { reason: 'obsidian' });
      // 外部协议在当前标签页打开：浏览器只弹「打开 Obsidian？」，不会离开知乎页面
      await openExternalUri(currentTab.id, note.uri, globalThis.document);
      return note;
    }).then((note) => {
      setRunning(null);
      setRetry(null);
      updateStatus('ok', shared('obsidianSent'));
      setSavedFilename(`${obsidian.vault}/${note.path}.md`);
      setLastDownloadId(null);
      openBtn.classList.add('hidden');
      actionOk.querySelector('b').textContent = shared('obsidianSent');
      // 浏览器不告诉扩展 Obsidian 有没有接住链接，所以给出手动粘贴的退路
      setImageLine('ok-kept', shared('obsidianSentHint'));
      actionOk.classList.remove('hidden');
      setRecentRows(2);
    }).catch((error) => {
      Logger.error('Obsidian Error:', error);
      setRunning(null);
      // 正文没取到时说取不到的原因；取到了就是没能交给 Obsidian
      showExportFailure(data ? { code: 'obsidian' } : { code: error?.reason, error: error?.message }, handleObsidianSave);
    }).finally(() => setExportActionsEnabled(true));
  }

  function handleCopy() {
    if (copyResetTimer !== null) {
      clearTimeout(copyResetTimer);
      copyResetTimer = null;
    }
    hideAlerts();
    showActionFeedback(null);
    setRetry(null);
    setExportActionsEnabled(false, msg('popHintCopying', '正在复制'));
    copyLabel.textContent = msg('popCopying', '正在复制…');
    let copiedContent = '';
    const startedAt = Date.now();
    setStartedAt(startedAt);
    const pending = copyTextLater(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const response = await safeSendMessage(tab.id, { action: 'exportMarkdown', downloadImages: false, ...(batch.active ? { options: { maxAnswerCount: batch.value() } } : {}) });
      if (!response || !response.success) throw new ExportFailure(response);
      copiedContent = response.data.content || '';
      return copiedContent;
    });
    pending.then(() => {
      setRetry(null);
      copyLabel.textContent = msg('popCopied', '已复制');
      const tokenHint = copiedContent ? ` · ${formatTokenCount(estimateMarkdownStats(copiedContent).estimatedTokens)}` : '';
      updateStatus('ok', `${msg('popCopied', '已复制')}${tokenHint}`);
    }).catch((error) => {
      Logger.error('Copy Error:', error);
      copyLabel.textContent = COPY;
      updateStatus('err', msg('popFailed', '失败'));
      const shown = describeLocalized(error, 'copy');
      const { currentPageType } = getState();
      setFailure({ page: currentPageType, code: error?.reason || shown.reason, route: 'copy', ms: Date.now() - startedAt });
      showActionFeedback(shown);
      setRetry(handleCopy);
    }).finally(() => {
      setExportActionsEnabled(true);
      copyResetTimer = setTimeout(() => {
        copyResetTimer = null;
        copyLabel.textContent = COPY;
        const { pageBadge } = getState();
        if (statusBadge.classList.contains('ok')) updateStatus('idle', pageBadge);
      }, 1600);
    });
  }

  return { handleObsidianSave, handleCopy };
}
