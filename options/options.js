import { createLogger } from '../lib/logger.js';
import { capAnswerCount, normalizeAnswerCount, MAX_ANSWER_LIMIT, MIN_ANSWER_NOTE } from '../lib/answer-limit.js';
import { DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import {
  DEFAULT_EXPORT_OPTIONS,
  applyThemePreference,
  buildFrontMatter,
  normalizeCommentCount,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  normalizeMinVoteCount,
  normalizeThemePreference,
  renderFilename,
} from '../lib/export-options.js';
import {
  MCP_STORAGE_DEFAULTS,
  buildUnifiedMcpClientConfig,
  normalizeMcpPort,
  normalizeMcpToken,
  resolveMcpTokenInput,
  normalizeVaultSubdir,
} from '../lib/mcp-protocol.js';
import { createMcpPanel, mcpStatusText } from '../lib/mcp-panel.js';
import { createSavePanel } from '../lib/save-panel.js';
import { applyI18n, msg } from '../lib/page-i18n.js';
import { OPTIONS_I18N } from './i18n-map.js';

const Logger = createLogger('[Zhihu-MD Options]');

const IMAGE_DIR_ERRORS = {
  too_long: () => msg('optImageDirErrTooLong', '最多 32 个字符'),
  charset: () => msg('optImageDirErrCharset', '只能用文字、数字、下划线、短横线和点'),
  dots: () => msg('optImageDirErrDots', '不能以点开头或结尾'),
  reserved: () => msg('optImageDirErrReserved', '是系统保留名，请换一个'),
};
const imageDirNote = (error) => {
  if (!error) return '';
  const reason = IMAGE_DIR_ERRORS[error] ? IMAGE_DIR_ERRORS[error]() : msg('optImageDirErrOther', '请换一个');
  return msg('optImageDirNotAllowed', '不允许使用：$1', reason);
};
function localizeCountNote(note) {
  if (!note) return '';
  if (note === MIN_ANSWER_NOTE) return msg('optCountMin', MIN_ANSWER_NOTE);
  return msg('optCountOver', '超过上限，已保存为 $1', MAX_ANSWER_LIMIT);
}
const savedText = () => msg('optSaved', '✓ 已保存');
const saveFailedText = () => msg('optSaveFailed', '未能保存，请再试一次');
const imageDirNotSavedText = () => msg('optImageDirNotSaved', '图片文件夹名未保存');

function syncCommentsState() {
  const input = document.getElementById('maxComments');
  if (!input) return;
  const enabled = Boolean(document.getElementById('includeComments')?.checked);
  input.disabled = !enabled;
  document.getElementById('row-maxComments')?.classList.toggle('is-disabled', !enabled);
}

// 每个提示各用一套定时器。同一帧里更新两条提示时不能互相取消。
const noteTimers = new WeakMap();

function cancelNote(note) {
  const pending = noteTimers.get(note);
  if (!pending) return;
  clearTimeout(pending.timer);
  if (pending.frame != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pending.frame);
  noteTimers.delete(note);
}

/**
 * 同一条提示连续出现时读屏也要再播报：先清空，下一帧再写入。
 */
export function announceNote(note, text) {
  note.textContent = '';
  cancelNote(note);
  if (!text) return;
  const write = () => {
    note.textContent = text;
    noteTimers.delete(note);
  };
  if (typeof requestAnimationFrame === 'function') noteTimers.set(note, { frame: requestAnimationFrame(write) });
  else noteTimers.set(note, { timer: setTimeout(write, 16) });
}

function showStatus(text, warn = false) {
  const status = document.getElementById('status');
  if (!status) return;
  status.textContent = text;
  status.classList.toggle('is-warn', warn);
  status.classList.add('show');
  clearTimeout(showStatus.hideTimer);
  showStatus.hideTimer = setTimeout(() => {
    status.classList.remove('show');
  }, 2500);
}

function storageFailed() {
  return Boolean(chrome.runtime?.lastError);
}

function getSelectedFrontMatterStyle() {
  const checked = document.querySelector('input[name="frontMatterStyle"]:checked');
  return normalizeFrontMatterStyle(checked?.value);
}

function getSelectedThemePreference() {
  const checked = document.querySelector('input[name="themePreference"]:checked');
  return normalizeThemePreference(checked?.value);
}

function updateLivePreviews() {
  const fnEl = document.getElementById('filename-preview');
  const tplInput = document.getElementById('filenameTemplate');
  if (fnEl && tplInput) {
    fnEl.textContent = renderFilename(tplInput.value, {
      title: '如何用 Markdown 整理阅读笔记',
      author: '示例作者',
      type: 'column',
    });
  }

  const fmEl = document.getElementById('frontmatter-preview');
  if (fmEl) {
    const style = getSelectedFrontMatterStyle();
    const customTags = document.getElementById('customTags')?.value || '';
    fmEl.textContent = buildFrontMatter({
      title: '如何用 Markdown 整理阅读笔记',
      author: '示例作者',
      authorUrl: 'https://www.zhihu.com/people/example',
      url: 'https://zhuanlan.zhihu.com/p/123456',
      createdTime: '2026-10-20 09:30',
      type: 'column',
    }, { frontMatterStyle: style, customTags }).trim();
  }
}

function updateMcpConfigPreview() {
  const codeEl = document.getElementById('mcp-config-json');
  if (!codeEl) return;
  const port = normalizeMcpPort(document.getElementById('mcpPort')?.value).port;
  const { token } = normalizeMcpToken(document.getElementById('mcpToken')?.value);
  codeEl.textContent = buildUnifiedMcpClientConfig({ port, token });
}

function saveOptions() {
  const showFloatingBall = document.getElementById('showFloatingBall').checked;
  const themePreference = getSelectedThemePreference();
  const { value: validCount, note: countNote } = normalizeAnswerCount(document.getElementById('maxAnswerCount').value);
  const minVoteCount = normalizeMinVoteCount(document.getElementById('minVoteCount')?.value);
  const splitCollectionExport = Boolean(document.getElementById('splitCollectionExport')?.checked);
  const includeComments = Boolean(document.getElementById('includeComments')?.checked);
  const maxComments = normalizeCommentCount(document.getElementById('maxComments')?.value);
  const frontMatterStyle = getSelectedFrontMatterStyle();
  const customTags = String(document.getElementById('customTags')?.value || '').trim();

  document.getElementById('maxAnswerCount').value = validCount;
  const minVoteEl = document.getElementById('minVoteCount');
  if (minVoteEl) minVoteEl.value = minVoteCount;
  const maxCmtEl = document.getElementById('maxComments');
  if (maxCmtEl) maxCmtEl.value = maxComments;
  applyThemePreference(themePreference);
  syncCommentsState();
  updateLivePreviews();

  // 不写 imageDir 与 filenameTemplate（独立校验保存）
  chrome.storage.sync.set({
    showFloatingBall,
    themePreference,
    maxAnswerCount: validCount,
    minVoteCount,
    splitCollectionExport,
    includeComments,
    maxComments,
    frontMatterStyle,
    customTags,
  }, () => {
    if (storageFailed()) {
      showStatus(saveFailedText(), true);
      return;
    }
    Logger.info('设置已保存:', { showFloatingBall, maxAnswerCount: validCount, includeComments, maxComments, frontMatterStyle });
    const note = document.getElementById('note-maxAnswerCount');
    if (note) announceNote(note, localizeCountNote(countNote));
    showStatus(savedText());
  });
}

function saveFilenameTemplate() {
  const input = document.getElementById('filenameTemplate');
  const note = document.getElementById('note-filenameTemplate');
  if (!input) return;
  const res = normalizeFilenameTemplate(input.value);
  if (res.error) {
    const errText = res.error === 'slash'
      ? msg('optTplErrSlash', '文件名模板不能包含路径分隔符')
      : msg('optTplErrTooLong', '模板最多 120 个字符');
    if (note) announceNote(note, errText);
    input.classList.add('is-invalid');
    showStatus(errText, true);
    return;
  }
  input.classList.remove('is-invalid');
  if (note) announceNote(note, '');
  input.value = res.template;
  updateLivePreviews();
  chrome.storage.sync.set({ filenameTemplate: res.template }, () => {
    if (storageFailed()) { showStatus(saveFailedText(), true); return; }
    showStatus(savedText());
  });
}

// 读取完成前用户已经改过文件夹，就不能再用存储里的旧值盖掉。
let imageDirDirty = false;
let imageDirBlurred = false;

function setImageDirFeedback(message, committed = false) {
  if (committed) imageDirBlurred = true;
  const input = document.getElementById('imageDir');
  const note = document.getElementById('note-imageDir');
  if (!input || !note) return;
  const text = imageDirBlurred ? message : '';
  announceNote(note, text);
  const invalid = Boolean(text);
  input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  input.classList.toggle('is-invalid', invalid);
  const errorId = input.dataset.error;
  const ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
  if (invalid && errorId) ids.push(errorId);
  input.setAttribute('aria-describedby', ids.join(' '));
}

function validateImageDir() {
  imageDirDirty = true;
  const input = document.getElementById('imageDir');
  if (!input || !imageDirBlurred) return;
  setImageDirFeedback(imageDirNote(normalizeImageDir(input.value).error));
}

function saveImageDir() {
  const input = document.getElementById('imageDir');
  if (!input) return;
  imageDirDirty = true;
  const submitted = input.value;
  const imageDir = normalizeImageDir(submitted);
  if (imageDir.error) {
    setImageDirFeedback(imageDirNote(imageDir.error), true);
    showStatus(imageDirNotSavedText(), true);
    return;
  }
  setImageDirFeedback('', true);
  chrome.storage.sync.set({ imageDir: imageDir.dir }, () => {
    if (input.value !== submitted) return;
    if (storageFailed()) {
      setImageDirFeedback(saveFailedText(), true);
      showStatus(imageDirNotSavedText(), true);
      return;
    }
    input.value = imageDir.dir;
    setImageDirFeedback('', true);
    Logger.info('图片文件夹已保存:', imageDir.dir);
    showStatus(savedText());
  });
}

// --- MCP Local Bridge settings (stored in chrome.storage.local, never synced across devices) ---
const uiLang = () => chrome.i18n?.getUILanguage?.() || 'zh-CN';

// 「保存去处」用三个插件共用的卡片；图片开关沿用本插件原来的设置名 downloadImages
const savePanel = createSavePanel({
  root: () => document.getElementById('save-panel'),
  lang: uiLang,
  example: 'Inbox/Zhihu',
  load: async () => {
    const { downloadImages, ...rest } = await chrome.storage.sync.get(['downloadImages', 'obsidianVault', 'obsidianFolder']);
    return { ...rest, saveImages: downloadImages };
  },
  save: async ({ saveImages, ...rest }) => {
    await chrome.storage.sync.set({ ...rest, ...(saveImages === undefined ? {} : { downloadImages: saveImages }) });
    showStatus(savedText());
  },
});

function renderMcpStatus(status) {
  const st = status?.state || 'disabled';
  const { title, desc } = mcpStatusText(status, uiLang());
  document.getElementById('mcp-status-banner').dataset.state = st;
  document.getElementById('sidebar-mcp-dot').dataset.state = st;
  document.getElementById('mcp-status-title').textContent = title;
  document.getElementById('mcp-status-desc').textContent = desc;
  // 服务已经配好、只差配对时，再复制一份配置只会把密钥弄乱
  const unpaired = status?.errorCode === 'token_mismatch' || status?.errorCode === 'token_missing';
  document.getElementById('mcp-config-card').classList.toggle('hidden', unpaired);
  document.getElementById('mcp-regen-token').classList.toggle('hidden', unpaired || st === 'connected');
}

const mcpPanel = createMcpPanel({
  root: () => document.getElementById('mcp-pairing'),
  lang: uiLang,
  send: (action, extra) => Promise.resolve(chrome.runtime?.sendMessage?.({ action, ...extra })),
  onStatus: renderMcpStatus,
  onPaired: () => restoreMcpOptions(),
  focusToken: () => { const input = document.getElementById('mcpToken'); input.focus(); input.select(); },
  isVisible: () => !document.hidden && document.getElementById('panel-mcp').classList.contains('is-active'),
});

function saveMcpOptions({ regenToken = false } = {}) {
  if (!chrome.storage?.local?.set) return;
  const enabled = Boolean(document.getElementById('mcpEnabled')?.checked);
  const portInput = document.getElementById('mcpPort');
  const portNote = document.getElementById('note-mcpPort');
  const tokenInput = document.getElementById('mcpToken');
  const subdirInput = document.getElementById('mcpVaultSubdir');
  const subdirNote = document.getElementById('note-mcpVaultSubdir');
  const parsedPort = normalizeMcpPort(portInput?.value);

  if (parsedPort.error) {
    if (portNote) announceNote(portNote, msg('optMcpPortErr', '端口需在 1024–65535 之间，已重置为 17389'));
  } else if (portNote) {
    announceNote(portNote, '');
  }
  if (portInput) portInput.value = parsedPort.port;

  const parsedSubdir = normalizeVaultSubdir(subdirInput?.value);
  if (subdirNote) {
    announceNote(subdirNote, parsedSubdir.error ? msg('optMcpVaultSubdirErr', '请填写不含 .. 的相对路径（最多 120 字符）') : '');
  }
  if (subdirInput) {
    subdirInput.classList.toggle('is-invalid', Boolean(parsedSubdir.error));
    if (!parsedSubdir.error) subdirInput.value = parsedSubdir.subdir;
  }

  // 可粘贴 `npx to-md-mcp init` 生成的共享 Token；格式不对时保留原 Token 并提示
  const { token, invalid: tokenInvalid } = resolveMcpTokenInput({ raw: tokenInput?.value, regen: regenToken });
  const tokenNote = document.getElementById('note-mcpToken');
  if (tokenNote) announceNote(tokenNote, tokenInvalid ? msg('optMcpTokenErr', '密钥需为 16–128 位字母、数字、- 或 _，已保留原来的密钥。') : '');
  if (tokenInput) {
    tokenInput.classList.toggle('is-invalid', tokenInvalid);
    if (!tokenInvalid) tokenInput.value = token;
  }

  updateMcpConfigPreview();
  chrome.storage.local.set({
    mcpEnabled: enabled,
    mcpPort: parsedPort.port,
    ...(tokenInvalid ? {} : { mcpToken: token }),
    ...(parsedSubdir.error ? {} : { mcpVaultSubdir: parsedSubdir.subdir }),
  }, () => {
    if (storageFailed()) { showStatus(saveFailedText(), true); return; }
    showStatus(savedText());
    setTimeout(mcpPanel.refresh, 250);
  });
}

function restoreMcpOptions() {
  if (!chrome.storage?.local?.get) {
    updateMcpConfigPreview();
    return;
  }
  chrome.storage.local.get({ ...MCP_STORAGE_DEFAULTS }, (items) => {
    if (storageFailed()) return;
    const enabledEl = document.getElementById('mcpEnabled');
    const portEl = document.getElementById('mcpPort');
    const tokenEl = document.getElementById('mcpToken');
    const subdirEl = document.getElementById('mcpVaultSubdir');
    if (enabledEl) enabledEl.checked = Boolean(items.mcpEnabled);
    if (portEl) portEl.value = normalizeMcpPort(items.mcpPort).port;
    if (subdirEl) subdirEl.value = normalizeVaultSubdir(items.mcpVaultSubdir).subdir;
    if (tokenEl) tokenEl.value = items.mcpToken || '';
    updateMcpConfigPreview();
    mcpPanel.refresh();
  });
}

function restoreOptions() {
  chrome.storage.sync.get({
    showFloatingBall: true,
    themePreference: 'auto',
    maxAnswerCount: 20,
    imageDir: DEFAULT_IMAGE_DIR,
    ...DEFAULT_EXPORT_OPTIONS,
  }, (items) => {
    if (storageFailed()) return;
    Logger.info('已读取设置:', items);
    document.getElementById('showFloatingBall').checked = items.showFloatingBall;
    const themePref = applyThemePreference(items.themePreference);
    const themeRadio = document.querySelector(`input[name="themePreference"][value="${themePref}"]`);
    if (themeRadio) themeRadio.checked = true;
    document.getElementById('maxAnswerCount').value = capAnswerCount(items.maxAnswerCount);
    const minVoteEl = document.getElementById('minVoteCount');
    if (minVoteEl) minVoteEl.value = normalizeMinVoteCount(items.minVoteCount);
    const splitEl = document.getElementById('splitCollectionExport');
    if (splitEl) splitEl.checked = Boolean(items.splitCollectionExport);
    const incCmt = document.getElementById('includeComments');
    if (incCmt) incCmt.checked = Boolean(items.includeComments);
    const maxCmt = document.getElementById('maxComments');
    if (maxCmt) maxCmt.value = normalizeCommentCount(items.maxComments);
    const tplEl = document.getElementById('filenameTemplate');
    if (tplEl) tplEl.value = normalizeFilenameTemplate(items.filenameTemplate).template;
    const tagsEl = document.getElementById('customTags');
    if (tagsEl) tagsEl.value = String(items.customTags || '');
    const style = normalizeFrontMatterStyle(items.frontMatterStyle);
    const radio = document.querySelector(`input[name="frontMatterStyle"][value="${style}"]`);
    if (radio) radio.checked = true;

      syncCommentsState();
    updateLivePreviews();
    syncSegmentedIndicators();

    const dirInput = document.getElementById('imageDir');
    if (dirInput && !imageDirDirty) {
      const normalized = normalizeImageDir(items.imageDir);
      if (!normalized.error) {
        dirInput.value = normalized.dir;
      } else {
        dirInput.value = String(items.imageDir ?? '');
        setImageDirFeedback(imageDirNote(normalized.error), true);
      }
    }
  });
  restoreMcpOptions();
  if (document.getElementById('save-panel')) savePanel.render().catch((e) => Logger.warn('保存去处没能显示', e && e.message));
}

// --- Sidebar tab switching + WAI-ARIA keyboard nav + hash deep-linking ---
function activateTab(tabName) {
  const valid = ['general', 'export', 'mcp', 'about'];
  const target = valid.includes(tabName) ? tabName : 'general';
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.tab === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.setAttribute('tabindex', active ? '0' : '-1');
  });
  document.querySelectorAll('.panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.dataset.panel === target);
  });
  if (target === 'mcp') mcpPanel.refresh();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(syncSegmentedIndicators);
  } else {
    syncSegmentedIndicators();
  }
}

const navTabs = Array.from(document.querySelectorAll('.nav-item'));
navTabs.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    activateTab(tab);
    try { history.replaceState(null, '', `#${tab}`); } catch { /* ignore */ }
  });
  btn.addEventListener('keydown', (e) => {
    let nextIdx = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % navTabs.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (idx - 1 + navTabs.length) % navTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = navTabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const targetBtn = navTabs[nextIdx];
      activateTab(targetBtn.dataset.tab);
      targetBtn.focus();
      try { history.replaceState(null, '', `#${targetBtn.dataset.tab}`); } catch { /* ignore */ }
    }
  });
});

function initHashTab() {
  const hash = String(globalThis.window?.location?.hash || '').replace(/^#/, '');
  if (hash) activateTab(hash);
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('hashchange', initHashTab);
}
initHashTab();

// Event bindings
document.addEventListener('DOMContentLoaded', restoreOptions);
document.getElementById('showFloatingBall')?.addEventListener('change', saveOptions);
document.querySelectorAll('input[name="themePreference"]').forEach((r) => {
  r.addEventListener('change', saveOptions);
});
document.getElementById('maxAnswerCount')?.addEventListener('change', saveOptions);
document.getElementById('minVoteCount')?.addEventListener('change', saveOptions);
document.getElementById('splitCollectionExport')?.addEventListener('change', saveOptions);
document.getElementById('includeComments')?.addEventListener('change', saveOptions);
document.getElementById('maxComments')?.addEventListener('change', saveOptions);
document.getElementById('customTags')?.addEventListener('input', updateLivePreviews);
document.getElementById('customTags')?.addEventListener('change', saveOptions);
document.querySelectorAll('input[name="frontMatterStyle"]').forEach((r) => {
  r.addEventListener('change', saveOptions);
});

const tplInput = document.getElementById('filenameTemplate');
if (tplInput) {
  tplInput.addEventListener('input', updateLivePreviews);
  tplInput.addEventListener('change', saveFilenameTemplate);
}
document.querySelectorAll('.preset-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!tplInput) return;
    tplInput.value = btn.dataset.tpl || '{title}';
    saveFilenameTemplate();
  });
});

const imageDirInput = document.getElementById('imageDir');
if (imageDirInput) {
  imageDirInput.addEventListener('input', validateImageDir);
  imageDirInput.addEventListener('change', saveImageDir);
}

// MCP Bridge controls
document.getElementById('mcpEnabled')?.addEventListener('change', () => saveMcpOptions());
document.getElementById('mcpPort')?.addEventListener('change', () => saveMcpOptions());
document.getElementById('mcpVaultSubdir')?.addEventListener('change', () => saveMcpOptions());
document.getElementById('mcpToken')?.addEventListener('change', () => saveMcpOptions());
document.getElementById('mcp-regen-token')?.addEventListener('click', () => saveMcpOptions({ regenToken: true }));
document.getElementById('mcp-copy-token')?.addEventListener('click', async () => {
  const val = document.getElementById('mcpToken')?.value || '';
  if (!val) return;
  try {
    await navigator.clipboard.writeText(val);
    showStatus(msg('optCopied', '✓ 已复制'));
  } catch {
    showStatus(msg('optCopyFailed', '无法写入剪贴板'), true);
  }
});
document.getElementById('mcp-copy-config')?.addEventListener('click', async () => {
  // 还没有密钥就先生成一把：带占位符的配置粘贴过去也用不了
  if (!document.getElementById('mcpToken')?.value.trim()) saveMcpOptions({ regenToken: true });
  const text = document.getElementById('mcp-config-json')?.textContent || '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showStatus(msg('optCopied', '✓ 已复制'));
  } catch {
    showStatus(msg('optCopyFailed', '无法写入剪贴板'), true);
  }
});
document.getElementById('mcp-reconnect-btn')?.addEventListener('click', mcpPanel.reconnect);

function syncSegmentedIndicators() {
  document.querySelectorAll('.segmented').forEach((group) => {
    const checked = group.querySelector('input:checked');
    const label = checked?.closest('label');
    if (!label || !label.offsetWidth) return;
    group.style.setProperty('--seg-x', `${label.offsetLeft}px`);
    group.style.setProperty('--seg-w', `${label.offsetWidth}px`);
    group.classList.add('has-indicator');
  });
}

function initSegmentedIndicators() {
  const groups = document.querySelectorAll('.segmented');
  if (!groups.length) return;
  groups.forEach((group) => {
    group.addEventListener('change', syncSegmentedIndicators);
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncSegmentedIndicators).observe(group);
    }
  });
  syncSegmentedIndicators();
  document.fonts?.ready?.then(syncSegmentedIndicators).catch?.(() => {});
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', syncSegmentedIndicators);
  }
  document.addEventListener('DOMContentLoaded', () => setTimeout(syncSegmentedIndicators, 0));
}

applyI18n(OPTIONS_I18N);
updateLivePreviews();
updateMcpConfigPreview();
initSegmentedIndicators();

try {
  const versionEl = document.getElementById('app-version');
  if (versionEl && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }
} catch { /* 非扩展环境忽略 */ }
