/**
 * Popup v2（Round 3 C-2 / Z3-3）
 * 结构：顶栏 → 当前页卡片（状态徽标、标题、类型 · 作者、进度）→ 内联 alert → 主按钮整行 + 次按钮 → 最近导出 3 条 → 底栏（快捷键、版本）
 */

import { createLogger } from '../lib/logger.js';
import { checkUrlType } from '../lib/page-detector.js';
import { copyTextLater } from '../lib/clipboard.js';
import { describeFailure, ExportFailure } from '../lib/failure-text.js';
import { shortcutGuide } from '../lib/shortcut-guide.js';
import { RECENT_KEY, clearRecent, recordRecent } from '../lib/recent-exports.js';
import { applyI18n, msg } from '../lib/page-i18n.js';
import { POPUP_I18N } from './i18n-map.js';
import { failText, partialHint, partialText, truncatedText, imageFailText, imageFailedKeptText, imageKeptText, imagePartialLine, keptReason, keptReasonSep, reasonColon, relativeTime } from './popup-text.js';
import { applyThemePreference, estimateMarkdownStats, formatTokenCount } from '../lib/export-options.js';
import { svgIcon } from '../lib/safe-dom.js';
import { mcpStatusText } from '../lib/mcp-panel.js';
import { splitFilename } from '../lib/filename-split.js';

const Logger = createLogger('[Zhihu-MD Popup]');

const $ = (id) => document.getElementById(id);
const statusBadge = $('page-status');
const statusText = statusBadge.querySelector('.status-text');
const articleInfo = $('article-info');
const articleTitle = $('article-title');
const articleType = $('article-type');
const articleAuthor = $('article-author');
const authorWrap = $('article-author-wrap');
const errorMessage = $('error-message');
const actionFeedback = $('action-feedback');
const actionOk = $('action-ok');
const actionInfo = $('action-info');
const progress = $('progress');
const refreshBtn = $('refresh-btn');
const openBtn = $('open-btn');
const feedbackOpen = $('feedback-open'); // 设计复核 935b5b5：部分导出时「打开」放在琥珀提示里
const exportBtn = $('export-btn');
const copyBtn = $('copy-btn');
const vaultBtn = $('vault-btn');
const settingsBtn = $('settings-btn');
const mcpPill = $('mcp-pill');
const quickBar = $('quick-bar');
const quickImagesBtn = $('quick-images');
const quickCommentsBtn = $('quick-comments');
const quickObsidianBtn = $('quick-obsidian');
const quickSplitBtn = $('quick-split');
const quickIncrementalBtn = $('quick-incremental');
const exportLabel = exportBtn.querySelector('.label');
const copyLabel = copyBtn.querySelector('.label');
const vaultLabel = vaultBtn ? vaultBtn.querySelector('.label') : null;

// 文字走 _locales（chrome.i18n），取不到时回退中文（与 zh_CN/messages.json 一致）
const PRIMARY = msg('popExport', '导出 Markdown');
const COPY = msg('popCopy', '复制 Markdown');
const TYPE_LABEL = {
  column: [msg('popBadgeColumn', '知乎专栏'), msg('popLabelColumn', '专栏文章')],
  answer: [msg('popBadgeAnswer', '知乎回答'), msg('popLabelAnswer', '回答')],
  question: [msg('popBadgeQuestion', '知乎问题'), msg('popLabelQuestion', '问题')],
  pin: [msg('popBadgePin', '知乎想法'), msg('popLabelPin', '想法')],
  collection: [msg('popBadgeCollection', '知乎收藏'), msg('popLabelCollection', '收藏夹')],
  'column-list': [msg('popBadgeColumnList', '专栏目录'), msg('popLabelColumnList', '文章列表')],
  home: [msg('popBadgeHome', '知乎首页'), msg('popLabelHome', '首页推荐')],
  follow: [msg('popBadgeFollow', '知乎关注'), msg('popLabelFollow', '关注动态')],
  hot: [msg('popBadgeHot', '知乎热榜'), msg('popLabelHot', '热榜')],
};
let pageBadge = msg('popBadgePage', '知乎页面');
let currentPageType = null;
let lastDownloadId = null;
let retryMode = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function safeSendMessage(tabId, message, maxRetries = 2, delay = 500) {
  let lastError;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      if (i > 0) await sleep(delay);
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (error) {
      lastError = error;
      if (error.message && error.message.includes('Could not establish connection')) continue;
      throw error;
    }
  }
  throw lastError;
}

/** 徽标：idle（页面类型）/ run / ok / err */
function updateStatus(type, text) {
  statusBadge.className = `badge ${type}`;
  setStatusText(statusText, text); // 设计验收建议：徽标也走 .nw，词组不拆
}

function hideAlerts() {
  for (const el of [actionFeedback, actionOk, actionInfo]) el.classList.add('hidden');
  setImageLine('ok-kept', '');
  $('info-kept').textContent = '';
  $('info-kept').classList.add('hidden');
  $('info-text').removeAttribute('title');
  setImageLine('feedback-img', '');
}

/** 第三轮设计：「已保存」文件名单行，中间省略保住后缀；DOM 文字和 title 都是全名 */
function setSavedFilename(name) {
  const el = $('ok-file');
  const full = String(name || '');
  const [stem, suffix] = splitFilename(full);
  const a = document.createElement('span');
  a.className = 'fn-stem';
  a.textContent = stem;
  const b = document.createElement('span');
  b.className = 'fn-suffix';
  b.textContent = suffix;
  el.replaceChildren(a, b);
  el.title = full;
}

/**
 * 设计 R05 / R09：中文状态文案里不能从中间断开的词组和“数字+量词”。
 * 320 宽时「条未能加/载」被拆到两行；这些片段包进 .nw（white-space:nowrap），textContent 不变。
 * 设计定稿分词规格（2026-10-29）：长串在前，逗号随前一段，只在逗号后折行；覆盖 PM 合并句和「文件已保存，可稍后重新导出」。
 */
const NOWRAP_RE = /\d+ 张图片未能下载，|\d+ 张不支持保存，|均已保留在线链接|文件已保存，|可稍后重新导出|第 \d+ 页|\d+(?:\/\d+)? (?:张图片|条|张)|未能加载|未能下载|加载失败|未加载完|在线链接|重新导出|刷新页面|知乎页面|几分钟后|剪贴板|登录|验证|限流/g;
function noWrapNodes(text) {
  const out = [];
  const s = String(text ?? '');
  let last = 0;
  for (const m of s.matchAll(NOWRAP_RE)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const span = document.createElement('span');
    span.className = 'nw';
    span.textContent = m[0];
    out.push(span);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function setStatusText(el, text) {
  el.replaceChildren(...noWrapNodes(text));
}

/** 第三轮 B：次级说明行；kept 时 title 和读屏文字补上原因 */
function setImageLine(id, text, withReason = false) {
  const el = $(id);
  if (!el) return;
  el.replaceChildren();
  el.classList.toggle('hidden', !text);
  el.removeAttribute('title');
  if (!text) return;
  el.append(...noWrapNodes(text));
  if (withReason) {
    el.title = `${text}${reasonColon()}${keptReason()}`;
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = `${keptReasonSep()}${keptReason()}`;
    el.append(sr);
  }
}

const IMAGE_CAPABLE_TYPES = new Set(['column', 'answer', 'question', 'pin']);
const COMMENT_CAPABLE_TYPES = new Set(['column', 'answer', 'pin']);
const SPLIT_CAPABLE_TYPES = new Set(['collection', 'column-list']);

function syncQuickBarVisibility(type) {
  if (!quickBar) return;
  const showImg = IMAGE_CAPABLE_TYPES.has(type);
  const showCmt = COMMENT_CAPABLE_TYPES.has(type);
  const showSplit = SPLIT_CAPABLE_TYPES.has(type);
  if (quickImagesBtn) quickImagesBtn.classList.toggle('hidden', !showImg);
  if (quickCommentsBtn) quickCommentsBtn.classList.toggle('hidden', !showCmt);
  if (quickSplitBtn) quickSplitBtn.classList.toggle('hidden', !showSplit);
  if (quickIncrementalBtn) quickIncrementalBtn.classList.toggle('hidden', !showSplit);
  quickBar.classList.toggle('hidden', !type);
}

function showArticleInfo(info) {
  currentPageType = info.type;
  const [badge, label] = TYPE_LABEL[info.type] || [msg('popBadgePage', '知乎页面'), msg('popLabelPage', '页面')];
  pageBadge = badge;
  updateStatus('idle', badge);
  articleTitle.textContent = info.title || msg('popNoTitle', '（无标题）');
  articleTitle.setAttribute('title', articleTitle.textContent); // 单行省略：title 写完整标题
  articleType.textContent = label;
  articleAuthor.textContent = info.author || msg('popUnknownAuthor', '未知作者');
  authorWrap.classList.toggle('hidden', !info.author);
  articleInfo.classList.remove('hidden');
  errorMessage.classList.add('hidden');
  syncQuickBarVisibility(info.type);
  setExportActionsEnabled(true);
}

/** 非知乎页、不支持的知乎页：空状态卡，按钮置灰 */
function showUnsupported(desc) {
  currentPageType = null;
  articleInfo.classList.add('hidden');
  if (quickBar) quickBar.classList.add('hidden');
  errorMessage.querySelector('.empty-desc').textContent = desc || msg('popUnsupportedDesc', '请打开知乎的问题、回答、专栏文章、想法、收藏夹、首页、关注或热榜页');
  errorMessage.classList.remove('hidden');
  updateStatus('idle', msg('popStatusUnsupported', '不支持此页面'));
  setExportActionsEnabled(false, msg('popUnsupportedTitle', '这个页面不支持导出'));
}

/** 内容脚本还没就绪：info alert，按钮置灰，可刷新 */
function showNotReady(tab, text, showRefresh) {
  articleTitle.textContent = (tab && tab.title) || msg('popBadgePage', '知乎页面');
  articleTitle.setAttribute('title', articleTitle.textContent); // 单行省略：title 写完整标题
  updateStatus('idle', msg('popStatusUnavailable', '不可用'));
  setStatusText($('info-text'), text);
  refreshBtn.classList.toggle('hidden', !showRefresh);
  actionInfo.classList.remove('hidden');
  setRecentRows(2);
  // 设计复验 S2：原因已在下方状态区提示框里显示（#info-text），按钮的描述不再重复同一句
  setExportActionsEnabled(false, msg('popHintNotReady', '暂不可导出，原因见下方提示'));
}

/** 页面加载中：不给刷新按钮，加载完自动重新检测 */
let waitingTabId = null;
function waitForPage(tab, text) {
  showNotReady(tab, text, false);
  waitingTabId = tab.id;
}
chrome.tabs.onUpdated?.addListener((tabId, info) => {
  if (tabId !== waitingTabId || info.status !== 'complete') return;
  waitingTabId = null;
  hideAlerts();
  detectPage();
});

/** popup 里主按钮就是「重试」，下一步写短一点（与样稿一致） */
const popupHint = (reason) => (reason === 'security_check' ? msg('popHintSecurity', '在知乎页面完成验证后点「重试」') : '');

/** 失败原因：判定沿用 describeFailure，文字按界面语言取（中文与 describeFailure 的原文一致） */
function describeLocalized(error, action) {
  const { reason } = describeFailure(error, action);
  return { reason, text: failText(error, action) };
}

/** 标题和下一步：中文在「：」处分开，英文在第一个句号或冒号处分开；没有分隔符时整句是标题 */
function splitFeedback(text) {
  const m = /^(.*?)(?:[：:]\s*|\.\s+)(.*)$/s.exec(text);
  return m ? [m[1], m[2]] : [text, ''];
}

/** Z3-3：失败用内联 alert（原因 + 下一步），主按钮变成「重试」 */
function setFeedbackTone(tone) {
  // 设计 M1：部分导出是警告（琥珀色、三角、status/polite），其余失败是错误（红色、叹号、alert）
  const warn = tone === 'warn';
  if (!warn && feedbackOpen) feedbackOpen.classList.add('hidden');
  actionFeedback.className = `alert ${warn ? 'warn' : 'err'}${actionFeedback.classList.contains('hidden') ? ' hidden' : ''}`;
  actionFeedback.setAttribute('role', warn ? 'status' : 'alert');
  const icon = svgIcon(warn ? 'warn' : 'alert');
  icon.id = 'feedback-icon';
  $('feedback-icon').replaceWith(icon);
}

function showActionFeedback(feedback) {
  setFeedbackTone('err');
  if (!feedback) {
    actionFeedback.classList.add('hidden');
    delete actionFeedback.dataset.reason;
    $('feedback-title').textContent = '';
    $('feedback-hint').textContent = '';
    setRecentRows(3);
    return;
  }
  const [title, hint] = splitFeedback(feedback.text);
  setStatusText($('feedback-title'), title);
  setStatusText($('feedback-hint'), popupHint(feedback.reason) || hint);
  actionFeedback.dataset.reason = feedback.reason;
  actionFeedback.classList.remove('hidden');
  setRecentRows(2);
}

function setExportActionsEnabled(enabled, reason = '') {
  exportBtn.disabled = !enabled;
  copyBtn.disabled = !enabled;
  if (vaultBtn) vaultBtn.disabled = !enabled;
  const hint = $('action-hint');
  hint.textContent = enabled ? '' : reason;
}

function setRunning(running, text = msg('popExporting', '正在导出…')) {
  exportBtn.querySelector('.btn-icon').classList.toggle('hidden', running);
  exportBtn.querySelector('.spinner').classList.toggle('hidden', !running);
  if (running) {
    exportBtn.setAttribute('aria-busy', 'true');
    exportLabel.textContent = msg('popExporting', '正在导出…');
    updateStatus('run', msg('popStatusExporting', '正在导出'));
    $('progress-text').textContent = text;
    // 设计 R05：进度那行文字隐藏，读屏从 progressbar 的 aria-valuetext 拿到同一句
    progress.querySelector('[role=progressbar]').setAttribute('aria-valuetext', text);
    progress.classList.remove('hidden');
    setExportActionsEnabled(false, msg('popHintExporting', '正在导出，请稍候'));
  } else {
    exportBtn.removeAttribute('aria-busy');
    progress.querySelector('[role=progressbar]').removeAttribute('aria-valuetext');
    progress.classList.add('hidden');
  }
}

function setRetry(on) {
  retryMode = on;
  exportLabel.textContent = on ? msg('popRetry', '重试') : PRIMARY;
}

/** 发版审计 N4：出错或未就绪时提示框更高，最近导出收到 2 行，320/360 宽不出内滚动 */
let recentRows = 3;
function setRecentRows(n) {
  if (recentRows === n) return;
  recentRows = n;
  renderRecent().catch(() => {});
}

async function renderRecent() {
  if (!chrome.storage || !chrome.storage.local) return;
  const got = await chrome.storage.local.get({ [RECENT_KEY]: [] });
  const items = (got[RECENT_KEY] || []).slice(0, recentRows);
  const box = $('recent');
  const list = $('recent-list');
  list.textContent = '';
  if (!items.length) { box.classList.add('hidden'); return; }
  const now = Date.now();
  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'row';
    const b = document.createElement('span');
    b.className = `badge ${it.ok ? 'ok' : 'err'}`;
    b.setAttribute('aria-label', it.ok ? msg('popOk', '成功') : msg('popFailed', '失败'));
    b.setAttribute('role', 'img');
    b.append(svgIcon(it.ok ? 'check' : 'alert'));
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = it.title;
    n.title = it.title;
    const t = document.createElement('small');
    t.textContent = relativeTime(it.ts, now);
    row.append(b, n, t);
    // 有文件就让它可点：在系统文件管理器里定位刚保存的 .md / .zip
    if (it.downloadId != null && chrome.downloads && chrome.downloads.show) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'row-open';
      open.title = msg('popShowInFolder', '在文件夹中显示');
      open.setAttribute('aria-label', msg('popShowInFolderNamed', '在文件夹中显示：$1', it.title));
      open.append(svgIcon('folder'));
      open.addEventListener('click', () => chrome.downloads.show(it.downloadId));
      row.append(open);
    }
    list.append(row);
  }
  box.classList.remove('hidden');
}

// Z3-03：快捷键没注册上（被其他扩展/浏览器占用）时给出「去设置」引导
function renderShortcut(cmds) {
  const g = shortcutGuide(cmds, 'export-page', navigator.userAgent);
  const kbd = $('shortcut-kbd');
  const box = $('shortcut-guide');
  if (g.set) {
    kbd.textContent = g.shortcut;
    kbd.classList.remove('hidden');
    $('shortcut-prefix').classList.remove('hidden');
    box.classList.add('hidden');
    box.replaceChildren();
    return;
  }
  kbd.classList.add('hidden');
  $('shortcut-prefix').classList.add('hidden'); // 「快捷键未设置」已含前缀，省出 320px 宽度
  const label = document.createElement('span');
  label.className = 'sc-label';
  label.textContent = g.label;
  const sep = document.createElement('span');
  sep.className = 'sc-sep';
  sep.setAttribute('aria-hidden', 'true');
  sep.textContent = '·';
  box.replaceChildren(label, sep);
  if (g.url) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'shortcut-setup';
    btn.className = 'sc-link';
    btn.textContent = g.button;
    btn.addEventListener('click', () => {
      // chrome:// / edge:// 页面只能用 tabs.create 打开，且不需要 tabs 权限
      chrome.tabs.create({ url: g.url }).catch(() => {});
    });
    box.append(btn);
  } else {
    const hint = document.createElement('span');
    hint.className = 'sc-hint';
    hint.textContent = g.hint;
    box.append(hint);
  }
  box.classList.remove('hidden');
}

function renderFooter() {
  try {
    const v = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : '';
    $('footer-version').textContent = v ? `v${v}` : '';
  } catch { /* 测试环境 */ }
  if (chrome.commands && chrome.commands.getAll) {
    chrome.commands.getAll().then((cmds) => {
      renderShortcut(cmds);
    }).catch(() => {});
  }
}

/** Vault connected → the vault is where this user saves, so it becomes the primary action and Export steps down. */
function setVaultFirst(on) {
  const exportBtn = $('export-btn');
  const acts = exportBtn?.closest('.acts');
  acts?.classList.toggle('vault-first', on);
  // 真移动 DOM 而不是 CSS order，让 Tab 与读屏顺序跟视觉一致；位置已对就不动
  if (acts && vaultBtn) {
    if (on && acts.firstElementChild !== vaultBtn) acts.prepend(vaultBtn);
    else if (!on && acts.lastElementChild !== vaultBtn) acts.append(vaultBtn);
  }
  exportBtn?.classList.toggle('btn-primary', !on);
  exportBtn?.classList.toggle('btn-secondary', on);
  vaultBtn?.classList.toggle('btn-primary', on);
  vaultBtn?.classList.toggle('btn-secondary', !on);
}

function refreshMcpStatus() {
  if (!mcpPill || !chrome.runtime?.sendMessage) return;
  try {
    Promise.resolve(chrome.runtime.sendMessage({ action: 'mcpGetStatus' }))
      .then((res) => {
        const st = res?.status?.state || 'disabled';
        mcpPill.dataset.state = st;
        const vaultReady = st === 'connected' && Boolean(res?.status?.vaultEnabled);
        if (vaultBtn) {
          vaultBtn.classList.toggle('hidden', !vaultReady);
          if (vaultReady && res?.status?.vaultDirName) {
            vaultBtn.title = msg('popVaultSaveTo', '直接保存到 $1', res.status.vaultDirName);
          }
          setVaultFirst(vaultReady);
        }
        const label = `MCP · ${mcpStatusText(res?.status, chrome.i18n?.getUILanguage?.() || 'zh-CN').title}`;
        mcpPill.title = label;
        mcpPill.setAttribute('aria-label', label);
      })
      .catch(() => {});
  } catch { /* mock env */ }
}

function syncQuickToggles() {
  if (!chrome.storage?.sync?.get) return;
  try {
    chrome.storage.sync.get({
      downloadImages: false,
      includeComments: false,
      splitCollectionExport: false,
      incrementalSync: false,
      frontMatterStyle: 'standard',
      themePreference: 'auto',
    }, (s) => {
      if (quickImagesBtn) quickImagesBtn.setAttribute('aria-pressed', s.downloadImages ? 'true' : 'false');
      if (quickCommentsBtn) quickCommentsBtn.setAttribute('aria-pressed', s.includeComments ? 'true' : 'false');
      if (quickSplitBtn) quickSplitBtn.setAttribute('aria-pressed', s.splitCollectionExport ? 'true' : 'false');
      if (quickIncrementalBtn) quickIncrementalBtn.setAttribute('aria-pressed', s.incrementalSync ? 'true' : 'false');
      if (quickObsidianBtn) quickObsidianBtn.setAttribute('aria-pressed', s.frontMatterStyle === 'obsidian' ? 'true' : 'false');
      applyThemePreference(s.themePreference);
    });
  } catch { /* mock env */ }
}

async function init() {
  applyI18n(POPUP_I18N);
  renderFooter();
  refreshMcpStatus();
  syncQuickToggles();
  renderRecent().catch(() => {});
  await detectPage();
}

/** 判断当前标签页能不能导出；页面刷新或加载完后会再跑一次 */
async function detectPage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) { showUnsupported(); return; }
    const f = checkUrlType(tab.url);
    if (!f || !f.isZhihu) { showUnsupported(); return; }
    let type = f.pageType || null;
    if (!type) {
      if (f.isColumn) type = 'column';
      else if (f.isAnswer) type = 'answer';
      else if (f.isQuestion) type = 'question';
      else if (f.isPin) type = 'pin';
      else if (f.isCollection) type = 'collection';
      else if (f.isColumnList) type = 'column-list';
      else if (f.isHome) type = 'home';
      else if (f.isFollow) type = 'follow';
      else if (f.isHot) type = 'hot';
    }
    if (!type) { showUnsupported(); return; }

    try {
      const response = await safeSendMessage(tab.id, { action: 'getArticleInfo' });
      if (response && response.success) {
        showArticleInfo({ title: response.data.title, author: response.data.author, type });
      } else {
        throw new ExportFailure(response);
      }
    } catch (msgError) {
      Logger.warn('getArticleInfo failed:', msgError);
      const [now = tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (now.status === 'loading') {
        waitForPage(now, msg('popLoadingInfo', '页面还在加载，加载完即可导出'));
        return;
      }
      showNotReady(tab, describeLocalized(msgError, 'export').text, true);
    }
  } catch (error) {
    Logger.error('Init Error:', error);
    showUnsupported(msg('popUnknownError', '未知错误'));
  }
}

function incrementalNote({ added = 0, skipped = 0 } = {}) {
  return msg('popIncrementalNote', `新增 ${added} 条，已跳过 ${skipped} 条导出过的`, String(added), String(skipped));
}

function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ downloadImages: false, maxAnswerCount: 20, includeComments: false, splitCollectionExport: false, incrementalSync: false }, resolve);
  });
}

async function handleExport() {
  hideAlerts();
  showActionFeedback(null);
  setRetry(false);
  const settings = await getSettings();
  const useImages = Boolean(settings.downloadImages) && IMAGE_CAPABLE_TYPES.has(currentPageType || 'column');
  setRunning(true, useImages ? msg('popExportingImages', '正在导出并打包图片…') : msg('popExporting', '正在导出…'));
  const title = articleTitle.textContent;
  let sentToBackground = false;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await safeSendMessage(tab.id, {
      action: 'exportMarkdown',
      downloadImages: settings.downloadImages,
      options: {
        includeComments: Boolean(settings.includeComments),
        splitCollectionExport: Boolean(settings.splitCollectionExport),
        incrementalSync: Boolean(settings.incrementalSync),
      },
    });
    if (!response || !response.success) throw new ExportFailure(response);
    const downloadMsg = { action: 'download', filename: response.data.filename, content: response.data.content, title };
    if (response.data.syncCommit) downloadMsg.syncCommit = response.data.syncCommit;
    if (Array.isArray(response.data.splitFiles) && response.data.splitFiles.length > 0) {
      downloadMsg.splitFiles = response.data.splitFiles;
      downloadMsg.folderName = response.data.folderName;
    } else if (response.data.images && response.data.images.length > 0) {
      downloadMsg.images = response.data.images;
      downloadMsg.downloadImages = true;
      downloadMsg.imageDir = response.data.imageDir;
    }
    sentToBackground = true; // 之后的失败由 background 记录
    const res = await chrome.runtime.sendMessage(downloadMsg);
    if (res && res.success === false) throw new Error(res.error || msg('popDownloadFailed', '下载失败'));
    lastDownloadId = res && res.downloadId != null ? res.downloadId : null;
    setRunning(false);
    if (response.data.partial) {
      // 发版 QA ZR-02 / 设计 M1：文件已保存但不完整 → 警告样式「部分导出」，同时给出「打开」
      updateStatus('warn', msg('popStatusPartial', '部分导出'));
      showActionFeedback({ text: partialText(response.data.partial), reason: 'partial' });
      setFeedbackTone('warn');
      setStatusText($('feedback-title'), partialText(response.data.partial));
      setStatusText($('feedback-hint'), partialHint(response.data.partial));
      // 设计复核 935b5b5：不再显示绿色「已保存」框，「打开」挪进琥珀提示
      feedbackOpen.classList.toggle('hidden', lastDownloadId == null);
      {
        const f = (res && res.failedImages) || 0;
        const k = (res && res.keptImages) || 0;
        if (f > 0 && k > 0) {
          // PM 定稿 2026-10-29：整句上屏（{f} 张图片未能下载，{k} 张不支持保存，均已保留在线链接），不再用 .sr-only 和 title
          setImageLine('feedback-img', imageFailedKeptText(f, k));
        } else {
          setImageLine('feedback-img', imagePartialLine(f, k), f === 0 && k > 0);
        }
        // 设计复核 32569cb：部分导出缩为 1 行；设计定稿 2026-10-29：f>0 且 k>0 时合并句两行化，再缩到 0 行，320 宽不出内滚动（实测原为 5px）
        setRecentRows(f > 0 && k > 0 ? 0 : 1);
      }
      exportLabel.textContent = PRIMARY;
      setExportActionsEnabled(true);
      renderRecent().catch(() => {});
      return;
    }
    updateStatus('ok', msg('popStatusDone', '已完成'));
    setSavedFilename((res && res.filename) || response.data.filename);
    openBtn.classList.toggle('hidden', lastDownloadId == null);
    actionOk.classList.remove('hidden');
    const keptImages = (res && res.keptImages) || 0;
    // 提示区可能同时有两种情况：图片没打进包里（数据缺失）、没取完（到上限或超时）。
    // 第一行放更严重的图片问题，第二行放「没取完」，两条都别被对方吞掉。
    const infoFirst = res && res.failedImages > 0
      ? (keptImages > 0 ? imageFailedKeptText(res.failedImages, keptImages) : imageFailText(res.failedImages))
      : '';
    let infoSecond = '';
    if (response.data.truncated) infoSecond = truncatedText(response.data.truncated);
    if (infoFirst || infoSecond) {
      setStatusText($('info-text'), infoFirst || infoSecond);
      setStatusText($('info-more'), infoFirst && infoSecond ? infoSecond : '');
      $('info-more').classList.toggle('hidden', !(infoFirst && infoSecond));
      $('info-kept').textContent = '';
      $('info-kept').classList.add('hidden');
      $('info-text').removeAttribute('title');
      $('refresh-btn').classList.add('hidden');
      actionInfo.classList.remove('hidden');
      // 提示行越多，最近导出留的行越少，保证 320 宽不出内滚动；只有「没取完」一条时给 2 行
      const both = !!infoFirst && !!infoSecond;
      setRecentRows(both ? 1 : infoFirst ? (keptImages > 0 ? 1 : 2) : 2);
    }
    if (!infoFirst && keptImages > 0) {
      // 只有按规则保留的图片 → 仍是成功，「已保存」下加一行次级说明
      setImageLine('ok-kept', imageKeptText(keptImages), true);
      setRecentRows(2); // 设计复核 4193502 F1：多一行次级说明时最近导出同样缩为 2 行
    } else if (!infoFirst && response.data.incremental) {
      setImageLine('ok-kept', incrementalNote(response.data.incremental));
      setRecentRows(2);
    }
    exportLabel.textContent = PRIMARY;
    setExportActionsEnabled(true);
  } catch (error) {
    Logger.error('Export Error:', error);
    setRunning(false);
    updateStatus('err', msg('popFailed', '失败'));
    const fb = describeLocalized(error, 'export');
    showActionFeedback(fb);
    if (fb.reason === 'no_new_items') {
      // 没有新增不是故障：琥珀提示，不把主按钮变成「重试」
      updateStatus('warn', msg('popStatusDone', '已完成'));
      setFeedbackTone('warn');
      setRetry(false); // 按钮文字从「正在导出…」恢复
    } else {
      setRetry(true);
    }
    setExportActionsEnabled(true);
    if (!sentToBackground && fb.reason !== 'no_new_items') recordRecent(chrome.storage, { title, ok: false }).then(renderRecent).catch(() => {});
  }
  renderRecent().catch(() => {});
}

function handleCopy() {
  hideAlerts();
  showActionFeedback(null);
  setExportActionsEnabled(false, msg('popHintCopying', '正在复制'));
  copyLabel.textContent = msg('popCopying', '正在复制…');
  let copiedContent = '';
  const pending = copyTextLater(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await safeSendMessage(tab.id, { action: 'exportMarkdown', downloadImages: false });
    if (!response || !response.success) throw new ExportFailure(response);
    copiedContent = response.data.content || '';
    return copiedContent;
  });
  pending.then(() => {
    copyLabel.textContent = msg('popCopied', '已复制');
    const tokenHint = copiedContent ? ` · ${formatTokenCount(estimateMarkdownStats(copiedContent).estimatedTokens)}` : '';
    updateStatus('ok', `${msg('popCopied', '已复制')}${tokenHint}`);
  }).catch((error) => {
    Logger.error('Copy Error:', error);
    copyLabel.textContent = COPY;
    updateStatus('err', msg('popFailed', '失败'));
    showActionFeedback(describeLocalized(error, 'copy'));
  }).finally(() => {
    setExportActionsEnabled(true);
    setTimeout(() => {
      copyLabel.textContent = COPY;
      if (statusBadge.classList.contains('ok')) updateStatus('idle', pageBadge);
    }, 1600);
  });
}

settingsBtn.addEventListener('click', () => {
  if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
  else window.open(chrome.runtime.getURL('options/options.html'));
});
if (mcpPill) {
  mcpPill.addEventListener('click', () => {
    const url = chrome.runtime?.getURL ? chrome.runtime.getURL('options/options.html#mcp') : 'options/options.html#mcp';
    if (chrome.tabs?.create) chrome.tabs.create({ url });
    else if (chrome.runtime?.openOptionsPage) chrome.runtime.openOptionsPage();
  });
}
function bindQuickToggle(btn, key) {
  if (!btn) return;
  btn.addEventListener('click', () => {
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    if (chrome.storage?.sync?.set) {
      chrome.storage.sync.set({ [key]: next });
    }
  });
}
async function handleVaultSave() {
  hideAlerts();
  showActionFeedback(null);
  const settings = await getSettings();
  const useImages = Boolean(settings.downloadImages) && IMAGE_CAPABLE_TYPES.has(currentPageType || 'column');
  setRunning(true, msg('popVaultSaving', '正在直存知识库…'));
  if (vaultLabel) vaultLabel.textContent = msg('popVaultSaving', '正在直存知识库…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await safeSendMessage(tab.id, {
      action: 'exportMarkdown',
      downloadImages: useImages,
      options: {
        includeComments: Boolean(settings.includeComments),
        splitCollectionExport: Boolean(settings.splitCollectionExport),
        incrementalSync: Boolean(settings.incrementalSync),
      },
    });
    if (!response || !response.success) throw new ExportFailure(response);
    const res = await chrome.runtime.sendMessage({
      action: 'mcpSaveToVault',
      data: response.data,
      downloadImages: useImages,
    });
    if (!res || res.success === false) throw new Error(res?.error || msg('popVaultFailed', '直存知识库失败'));
    lastDownloadId = null;
    setRunning(false);
    updateStatus('ok', msg('popStatusDone', '已完成'));
    const displayPath = res.vaultDirName ? `${res.vaultDirName}/${res.relativePath}` : (res.relativePath || response.data.filename);
    setSavedFilename(displayPath);
    openBtn.classList.add('hidden');
    actionOk.classList.remove('hidden');
    if (response.data.incremental) {
      setImageLine('ok-kept', incrementalNote(response.data.incremental));
      setRecentRows(2);
    }
    if (vaultLabel) vaultLabel.textContent = msg('popVaultBtn', '直存知识库');
    exportLabel.textContent = retryMode ? msg('popRetry', '重试') : PRIMARY;
    setExportActionsEnabled(true);
  } catch (error) {
    Logger.error('Vault Save Error:', error);
    setRunning(false);
    if (vaultLabel) vaultLabel.textContent = msg('popVaultBtn', '直存知识库');
    exportLabel.textContent = retryMode ? msg('popRetry', '重试') : PRIMARY;
    const fb = describeLocalized(error, 'export');
    showActionFeedback(fb);
    if (fb.reason === 'no_new_items') {
      updateStatus('warn', msg('popStatusDone', '已完成'));
      setFeedbackTone('warn');
    } else {
      updateStatus('err', msg('popFailed', '失败'));
    }
    setExportActionsEnabled(true);
  }
  renderRecent().catch(() => {});
}

bindQuickToggle(quickImagesBtn, 'downloadImages');
bindQuickToggle(quickCommentsBtn, 'includeComments');
bindQuickToggle(quickSplitBtn, 'splitCollectionExport');
bindQuickToggle(quickIncrementalBtn, 'incrementalSync');
if (vaultBtn) vaultBtn.addEventListener('click', handleVaultSave);
if (quickObsidianBtn) {
  quickObsidianBtn.addEventListener('click', () => {
    const next = quickObsidianBtn.getAttribute('aria-pressed') !== 'true';
    quickObsidianBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    if (chrome.storage?.sync?.set) {
      chrome.storage.sync.set({ frontMatterStyle: next ? 'obsidian' : 'standard' });
    }
  });
}
if (chrome.storage?.onChanged?.addListener) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (changes.themePreference) applyThemePreference(changes.themePreference.newValue);
    if (changes.frontMatterStyle && quickObsidianBtn) {
      quickObsidianBtn.setAttribute('aria-pressed', changes.frontMatterStyle.newValue === 'obsidian' ? 'true' : 'false');
    }
    if (changes.downloadImages && quickImagesBtn) {
      quickImagesBtn.setAttribute('aria-pressed', changes.downloadImages.newValue ? 'true' : 'false');
    }
    if (changes.includeComments && quickCommentsBtn) {
      quickCommentsBtn.setAttribute('aria-pressed', changes.includeComments.newValue ? 'true' : 'false');
    }
    if (changes.incrementalSync && quickIncrementalBtn) {
      quickIncrementalBtn.setAttribute('aria-pressed', changes.incrementalSync.newValue ? 'true' : 'false');
    }
  });
}
exportBtn.addEventListener('click', handleExport);
copyBtn.addEventListener('click', handleCopy);
const recentClearBtn = $('recent-clear');
if (recentClearBtn) {
  recentClearBtn.addEventListener('click', () => {
    clearRecent(chrome.storage).then(renderRecent).catch(() => {});
  });
}
function openLastDownload() {
  if (lastDownloadId != null && chrome.downloads && chrome.downloads.show) chrome.downloads.show(lastDownloadId);
}
openBtn.addEventListener('click', openLastDownload);
feedbackOpen.addEventListener('click', openLastDownload);
refreshBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  waitForPage(tab, msg('popRefreshing', '正在刷新页面，完成后就能导出'));
  await chrome.tabs.reload(tab.id);
});

export const __test = { get retryMode() { return retryMode; } };
init();
