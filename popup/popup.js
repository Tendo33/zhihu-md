/**
 * Popup v2（Round 3 C-2 / Z3-3）
 * 结构：顶栏 → 当前页卡片（状态徽标、标题、类型 · 作者、进度）→ 内联 alert → 主按钮整行 + 次按钮 → 最近导出 3 条 → 底栏（快捷键、版本）
 */

import { createLogger } from '../lib/logger.js';
import { checkUrlType } from '../lib/page-detector.js';
import { copyTextLater } from '../lib/clipboard.js';
import { describeFailure, ExportFailure } from '../lib/failure-text.js';
import { shortcutGuide } from '../lib/shortcut-guide.js';
import { RECENT_KEY, clearRecent } from '../lib/recent-exports.js';
import { applyI18n, msg } from '../lib/page-i18n.js';
import { POPUP_I18N } from './i18n-map.js';
import { failText, partialHint, partialText, truncatedText, imageFailText, imageFailedKeptText, imageKeptText, imagePartialLine, keptReason, keptReasonSep, reasonColon, relativeTime } from './popup-text.js';
import { applyThemePreference, estimateMarkdownStats, formatTokenCount } from '../lib/export-options.js';
import { svgIcon } from '../lib/safe-dom.js';
import { mcpStatusText } from '../lib/mcp-panel.js';
import { splitFilename } from '../lib/filename-split.js';
import { unlockFolder } from '../lib/folder-store.js';
import { watchJob } from '../lib/export-jobs.js';
import { createBatch, itemsProgressText, pausedText } from './batch.js';
import { buildObsidianNewUri } from '../lib/obsidian-uri.js';
import { needsSettings, saveButtonText, saveErrorText, saveTarget, saveText, wantsImages } from '../lib/save-panel.js';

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
const vaultLabel = vaultBtn.querySelector('.label');
const settingsLink = $('feedback-settings');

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
let currentTab = null;
/** 失败后主按钮变成「重试」，点它就重跑这个动作；开始新动作时清掉 */
let retryAction = null;
/** 保存按钮的去处：folder 笔记文件夹 / mcp 本地服务 / obsidian 链接；kind 为空时不显示 */
let target = { kind: '', name: '' };
let obsidian = { vault: '', folder: '' };
let savedImages; // 用户自己设过「图片存到本地」没有
let ownRequest = false; // 正在等本弹窗发起的导出：结果由它自己显示，不看后台登记的
let runningBtn = null;
const JOB_SHOWN_MS = 10 * 60 * 1000;
const uiLang = () => chrome.i18n?.getUILanguage?.() || 'zh-CN';
const shared = (key, vars) => saveText(uiLang())(key, vars);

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
  actionOk.querySelector('b').textContent = msg('popSaved', '已保存');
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

const IMAGE_CAPABLE_TYPES = new Set(['column', 'answer', 'question', 'pin', 'collection', 'column-list']);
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
  if (SPLIT_CAPABLE_TYPES.has(info.type) && !batch.active) batch.show((message) => safeSendMessage(currentTab.id, message)).catch(() => {});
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
  settingsLink.classList.add('hidden');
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
  const [title, hint] = feedback.parts || splitFeedback(feedback.text);
  setStatusText($('feedback-title'), title);
  setStatusText($('feedback-hint'), popupHint(feedback.reason) || hint);
  actionFeedback.dataset.reason = feedback.reason;
  actionFeedback.classList.remove('hidden');
  setRecentRows(2);
}

function setExportActionsEnabled(enabled, reason = '') {
  exportBtn.disabled = !enabled;
  copyBtn.disabled = !enabled;
  vaultBtn.disabled = !enabled;
  const hint = $('action-hint');
  hint.textContent = enabled ? '' : reason;
}

function setRunning(running) {
  if (running) {
    runningBtn = running;
    updateStatus('run', msg('popStatusExporting', '正在导出'));
    progress.classList.remove('hidden');
    batch.setState('running');
    showProgress(null);
    setExportActionsEnabled(false, msg('popHintExporting', '正在导出，请稍候'));
  } else {
    batch.setState('setup');
    progress.querySelector('[role=progressbar]').removeAttribute('aria-valuetext');
    progress.classList.add('hidden');
  }
  runningBtn?.querySelector('.btn-icon').classList.toggle('hidden', Boolean(running));
  runningBtn?.querySelector('.spinner').classList.toggle('hidden', !running);
  if (running) runningBtn.setAttribute('aria-busy', 'true');
  else runningBtn?.removeAttribute('aria-busy');
  if (running === exportBtn) exportLabel.textContent = msg('popExporting', '正在导出…');
  if (!running) runningBtn = null;
}

/** 图片和条目有总数，写「正在下载图片 3/9」；其余阶段没有真实进度，只走不确定动画 */
function showProgress(state) {
  batch.progress(state);
  const items = state?.stage === 'items';
  const counted = state?.total > 0;
  const text = items ? itemsProgressText(state) : counted ? shared('images_progress', state) : msg('popExporting', '正在导出…');
  // 条目进度写在条数那一行，徽标不重复
  updateStatus('run', counted && !items ? text : msg('popStatusExporting', '正在导出'));
  $('progress-text').textContent = text;
  // 设计 R05：进度那行文字隐藏，读屏从 progressbar 的 aria-valuetext 拿到同一句
  const bar = progress.querySelector('[role=progressbar]');
  bar.setAttribute('aria-valuetext', text);
  bar.classList.toggle('indeterminate', !counted);
  bar.querySelector('i').style.width = counted ? `${Math.round((state.done / state.total) * 100)}%` : '';
}

const primaryBtn = () => (target.kind ? vaultBtn : exportBtn);

/** 失败后主按钮写「重试」，暂停后写「继续」；没有可重试的动作时恢复原来的名字 */
function setRetry(action, label = msg('popRetry', '重试')) {
  retryAction = action || null;
  exportLabel.textContent = PRIMARY;
  vaultLabel.textContent = saveButtonText(uiLang(), target).label;
  if (retryAction) primaryBtn().querySelector('.label').textContent = label;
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

/** 设了保存去处，它就是主操作，「导出 Markdown」退到第二 */
function setVaultFirst(on) {
  const acts = exportBtn.closest('.acts');
  acts?.classList.toggle('vault-first', on);
  // 真移动 DOM 而不是 CSS order，让 Tab 与读屏顺序跟视觉一致；位置已对就不动
  if (acts) {
    if (on && acts.firstElementChild !== vaultBtn) acts.prepend(vaultBtn);
    else if (!on && acts.lastElementChild !== vaultBtn) acts.append(vaultBtn);
  }
  exportBtn.classList.toggle('btn-primary', !on);
  exportBtn.classList.toggle('btn-secondary', on);
  vaultBtn.classList.toggle('btn-primary', on);
  vaultBtn.classList.toggle('btn-secondary', !on);
}

function renderTarget() {
  vaultBtn.classList.toggle('hidden', !target.kind);
  vaultBtn.title = saveButtonText(uiLang(), target).title;
  setVaultFirst(Boolean(target.kind));
  setRetry(retryAction);
  renderImagesToggle();
}

function renderImagesToggle() {
  quickImagesBtn.setAttribute('aria-pressed', String(wantsImages(savedImages, target)));
}

/** 查清楚保存到哪里：笔记文件夹 → 本地服务 → Obsidian；都没有就只有「导出」 */
async function loadTarget() {
  const { obsidianVault, obsidianFolder } = await chrome.storage.sync.get({ obsidianVault: '', obsidianFolder: '' }) || {};
  obsidian = { vault: obsidianVault, folder: obsidianFolder };
  let mcpStatus = null;
  try {
    mcpStatus = (await chrome.runtime.sendMessage({ action: 'mcpGetStatus' }))?.status || null;
  } catch { /* 后台还没起来 */ }
  mcpPill.dataset.state = mcpStatus?.state || 'disabled';
  const label = `MCP · ${mcpStatusText(mcpStatus, uiLang()).title}`;
  mcpPill.title = label;
  mcpPill.setAttribute('aria-label', label);
  target = await saveTarget({ mcpStatus, obsidianVault });
  renderTarget();
}

function syncQuickToggles() {
  if (!chrome.storage?.sync?.get) return;
  try {
    chrome.storage.sync.get({
      downloadImages: null,
      includeComments: false,
      splitCollectionExport: false,
      incrementalSync: false,
      frontMatterStyle: 'standard',
      themePreference: 'auto',
    }, (s) => {
      savedImages = s.downloadImages;
      renderImagesToggle();
      if (quickCommentsBtn) quickCommentsBtn.setAttribute('aria-pressed', s.includeComments ? 'true' : 'false');
      if (quickSplitBtn) quickSplitBtn.setAttribute('aria-pressed', s.splitCollectionExport ? 'true' : 'false');
      if (quickIncrementalBtn) quickIncrementalBtn.setAttribute('aria-pressed', s.incrementalSync ? 'true' : 'false');
      batch.setIncremental(Boolean(s.incrementalSync));
      if (quickObsidianBtn) quickObsidianBtn.setAttribute('aria-pressed', s.frontMatterStyle === 'obsidian' ? 'true' : 'false');
      applyThemePreference(s.themePreference);
    });
  } catch { /* mock env */ }
}

async function init() {
  applyI18n(POPUP_I18N);
  $('quick-images-label').textContent = shared('withImages');
  quickImagesBtn.title = shared('withImagesTitle');
  $('quick-obsidian-label').textContent = shared('properties');
  $('quick-obsidian').title = shared('propertiesTitle');
  settingsLink.textContent = shared('openSettings');
  renderFooter();
  syncQuickToggles();
  renderRecent().catch(() => {});
  await Promise.all([detectPage(), loadTarget().catch((e) => Logger.warn('保存去处读取失败', e))]);
  if (currentPageType && currentTab) watchJob(currentTab.url, renderJob); // 先知道主按钮是哪个，再显示正在跑的导出
}

/** 判断当前标签页能不能导出；页面刷新或加载完后会再跑一次 */
async function detectPage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) { showUnsupported(); return; }
    currentTab = tab;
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

/** 让后台导出本页；弹窗中途关掉不影响，结果由 renderJob 补上 */
async function requestExport(btn, to, options = {}) {
  hideAlerts();
  showActionFeedback(null);
  setRetry(null);
  setRunning(btn);
  ownRequest = true;
  let res;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    res = await chrome.runtime.sendMessage({ action: 'exportPage', tabId: tab.id, url: tab.url, title: articleTitle.textContent, target: to, options: { ...options, ...(batch.active ? { limit: batch.value() } : {}) } });
  } catch (error) {
    Logger.error('Export Error:', error);
    res = { success: false, error: error?.message };
  }
  ownRequest = false;
  setRunning(null);
  setRetry(null);
  if (res?.success) showExported(res);
  else if (res?.code === 'paused') showPaused(res);
  else showExportFailure(res || {}, () => requestExport(btn, to));
  setExportActionsEnabled(true);
}

const handleExport = (options) => requestExport(exportBtn, 'download', options);

async function handleSave(options) {
  if (target.kind === 'obsidian') { handleObsidianSave(); return; }
  // 恢复文件夹权限必须在点击里直接发起
  if (target.locked && !(await unlockFolder().catch(() => false))) {
    hideAlerts();
    showExportFailure({ code: 'folder_locked', folder: target.name }, () => handleSave(options));
    return;
  }
  target.locked = false;
  await requestExport(vaultBtn, target.kind, options);
}

/** 后台登记的导出：本弹窗打开之前发起的，也能看到进度和结果 */
function renderJob(job) {
  if (job.state === 'running') {
    if (!ownRequest && !runningBtn) {
      hideAlerts();
      showActionFeedback(null);
      setRunning(target.kind && target.kind !== 'obsidian' ? vaultBtn : exportBtn);
    }
    if (runningBtn) showProgress(job.progress);
    return;
  }
  if (ownRequest) return;
  if (runningBtn) { setRunning(null); setRetry(null); setExportActionsEnabled(true); }
  if (job.state === 'paused') { showPaused(job.result); return; }
  if (Date.now() - job.finishedAt > JOB_SHOWN_MS) return;
  if (job.state === 'done') showExported(job.result);
  else showExportFailure({ ...job.error, error: job.error.message }, () => (target.kind ? handleSave() : handleExport()));
}

/** 收藏夹、专栏停在半路：说明原因，主按钮变成「继续」 */
function showPaused(result) {
  updateStatus('warn', msg('popStatusPaused', '已暂停'));
  showActionFeedback({ reason: 'paused', parts: pausedText(result) });
  setFeedbackTone('warn');
  batch.setState('paused', result);
  setRetry(() => (target.kind ? handleSave() : handleExport()), msg('popResume', '继续'));
}

const batch = createBatch({
  onPause: () => chrome.runtime.sendMessage({ action: 'pauseExport', url: currentTab.url }).catch(() => {}),
  onFinish: () => (target.kind ? handleSave({ finish: true }) : handleExport({ finish: true })),
  onRestart: () => (target.kind ? handleSave({ restart: true }) : handleExport({ restart: true })),
});

function showExported(res) {
  lastDownloadId = res.downloadId ?? null;
  const failed = res.failedImages || 0;
  const kept = res.keptImages || 0;
  if (res.partial) {
    // 发版 QA ZR-02 / 设计 M1：文件已保存但不完整 → 警告样式「部分导出」，同时给出「打开」
    updateStatus('warn', msg('popStatusPartial', '部分导出'));
    showActionFeedback({ text: partialText(res.partial), reason: 'partial' });
    setFeedbackTone('warn');
    setStatusText($('feedback-title'), partialText(res.partial));
    setStatusText($('feedback-hint'), partialHint(res.partial));
    // 设计复核 935b5b5：不再显示绿色「已保存」框，「打开」挪进琥珀提示
    feedbackOpen.classList.toggle('hidden', lastDownloadId == null);
    // PM 定稿 2026-10-29：两种情况都有时整句上屏，不再用 .sr-only 和 title
    if (failed > 0 && kept > 0) setImageLine('feedback-img', imageFailedKeptText(failed, kept));
    else setImageLine('feedback-img', imagePartialLine(failed, kept), failed === 0 && kept > 0);
    // 设计复核 32569cb：部分导出缩为 1 行；两种图片情况都有时缩到 0 行，320 宽不出内滚动
    setRecentRows(failed > 0 && kept > 0 ? 0 : 1);
    renderRecent().catch(() => {});
    return;
  }
  updateStatus('ok', msg('popStatusDone', '已完成'));
  setSavedFilename(res.filename);
  openBtn.classList.toggle('hidden', lastDownloadId == null);
  actionOk.classList.remove('hidden');
  // 提示区可能同时有两种情况：图片没存下来（数据缺失）、没取完（到上限或超时）。
  // 第一行放更严重的图片问题，第二行放「没取完」，两条都别被对方吞掉。
  const imageIssue = failed > 0 ? (kept > 0 ? imageFailedKeptText(failed, kept) : imageFailText(failed)) : '';
  const cutShort = res.truncated ? truncatedText(res.truncated) : '';
  if (imageIssue || cutShort) {
    const both = imageIssue && cutShort;
    setStatusText($('info-text'), imageIssue || cutShort);
    setStatusText($('info-more'), both ? cutShort : '');
    $('info-more').classList.toggle('hidden', !both);
    refreshBtn.classList.add('hidden');
    actionInfo.classList.remove('hidden');
    // 提示行越多，最近导出留的行越少，保证 320 宽不出内滚动；只有「没取完」一条时给 2 行
    setRecentRows(both ? 1 : imageIssue ? (kept > 0 ? 1 : 2) : 2);
  }
  if (!imageIssue && kept > 0) {
    // 只有按规则保留的图片 → 仍是成功，「已保存」下加一行次级说明
    setImageLine('ok-kept', imageKeptText(kept), true);
    setRecentRows(2); // 设计复核 4193502 F1：多一行次级说明时最近导出同样缩为 2 行
  } else if (!imageIssue && res.incremental) {
    setImageLine('ok-kept', incrementalNote(res.incremental));
    setRecentRows(2);
  }
  renderRecent().catch(() => {});
}

function showExportFailure({ code, error, folder }, retry) {
  const parts = saveErrorText(uiLang(), code, folder);
  const failure = parts ? { reason: code, parts } : describeLocalized({ reason: code, message: error }, 'export');
  showActionFeedback(failure);
  if (failure.reason === 'no_new_items') {
    // 没有新增不是故障：琥珀提示，不把主按钮变成「重试」
    updateStatus('warn', msg('popStatusDone', '已完成'));
    setFeedbackTone('warn');
  } else {
    updateStatus('err', msg('popFailed', '失败'));
    setRetry(needsSettings(code) ? null : retry);
    // 权限要在能弹询问框的页面里恢复；弹窗弹不出来时，设置页是退路
    settingsLink.classList.toggle('hidden', !(needsSettings(code) || code === 'folder_locked'));
  }
  renderRecent().catch(() => {});
}

/** 存入 Obsidian（不需要本地服务）：取正文 → 写剪贴板 → obsidian://new?clipboard，由 Obsidian 建笔记 */
function handleObsidianSave() {
  hideAlerts();
  showActionFeedback(null);
  setRetry(null);
  setRunning(vaultBtn);
  let data = null;
  const copied = copyTextLater(async () => {
    const response = await safeSendMessage(currentTab.id, { action: 'exportMarkdown', downloadImages: false, ...(batch.active ? { options: { maxAnswerCount: batch.value() } } : {}) });
    if (!response?.success) throw new ExportFailure(response);
    data = response.data;
    return data.content;
  });
  copied.then(async () => {
    const note = buildObsidianNewUri({ ...obsidian, filename: data.filename });
    // 外部协议在当前标签页打开：浏览器只弹「打开 Obsidian？」，不会离开知乎页面
    await chrome.tabs.update(currentTab.id, { url: note.uri });
    return note;
  }).then((note) => {
    setRunning(null);
    setRetry(null);
    updateStatus('ok', shared('obsidianSent'));
    setSavedFilename(`${obsidian.vault}/${note.path}.md`);
    lastDownloadId = null;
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
  hideAlerts();
  showActionFeedback(null);
  setExportActionsEnabled(false, msg('popHintCopying', '正在复制'));
  copyLabel.textContent = msg('popCopying', '正在复制…');
  let copiedContent = '';
  const pending = copyTextLater(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const response = await safeSendMessage(tab.id, { action: 'exportMarkdown', downloadImages: false, ...(batch.active ? { options: { maxAnswerCount: batch.value() } } : {}) });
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
quickImagesBtn.addEventListener('click', () => {
  savedImages = !wantsImages(savedImages, target);
  renderImagesToggle();
  chrome.storage.sync.set({ downloadImages: savedImages });
});
bindQuickToggle(quickCommentsBtn, 'includeComments');
bindQuickToggle(quickSplitBtn, 'splitCollectionExport');
bindQuickToggle(quickIncrementalBtn, 'incrementalSync');
quickIncrementalBtn.addEventListener('click', () => batch.setIncremental(quickIncrementalBtn.getAttribute('aria-pressed') === 'true'));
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
    if (changes.downloadImages) {
      savedImages = changes.downloadImages.newValue;
      renderImagesToggle();
    }
    if (changes.obsidianVault || changes.obsidianFolder) loadTarget().catch(() => {});
    if (changes.includeComments && quickCommentsBtn) {
      quickCommentsBtn.setAttribute('aria-pressed', changes.includeComments.newValue ? 'true' : 'false');
    }
    if (changes.incrementalSync && quickIncrementalBtn) {
      quickIncrementalBtn.setAttribute('aria-pressed', changes.incrementalSync.newValue ? 'true' : 'false');
    }
  });
}
const runPrimary = (btn, action) => (btn === primaryBtn() && retryAction ? retryAction : action)();
exportBtn.addEventListener('click', () => runPrimary(exportBtn, handleExport));
vaultBtn.addEventListener('click', () => runPrimary(vaultBtn, handleSave));
settingsLink.addEventListener('click', () => settingsBtn.click());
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

init();
