import { createLogger } from '../lib/logger.js';
import { capAnswerCount, normalizeAnswerCount, MAX_ANSWER_LIMIT, MIN_ANSWER_NOTE } from '../lib/answer-limit.js';
import { normalizeImageDir } from '../lib/image-pack.js';
import {
  applyThemePreference,
  buildFrontMatter,
  normalizeCommentCount,
  normalizeFilenameTemplate,
  normalizeFrontMatterStyle,
  normalizeMinVoteCount,
  normalizeThemePreference,
  renderFilename,
} from '../lib/export-options.js';
import { DEFAULT_SYNC_SETTINGS, RESETTABLE_SYNC_KEYS } from '../lib/settings.js';
import { createMcpSettingsController } from '../lib/mcp-panel.js';
import { loadSaveOptions, saveSaveOptions } from '../lib/save-options.js';
import { createSavePanel } from '../lib/save-panel.js';
import { createResetCard, createSettingsTabs, initSegmentedIndicators, saveFieldsOnLeave } from '../lib/settings-page.js';
import { LANGUAGE_KEY, applyLanguage, loadLocale, normalizeLanguage, uiLanguage } from '../lib/locale.js';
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

const savePanel = createSavePanel({
  root: () => document.getElementById('save-panel'),
  lang: uiLanguage,
  example: 'Inbox/Zhihu',
  load: loadSaveOptions,
  save: async (patch) => {
    await saveSaveOptions(patch);
    showStatus(savedText());
  },
});

const mcpPanel = createMcpSettingsController({
  doc: document,
  lang: uiLanguage,
  send: (action, extra) => Promise.resolve(chrome.runtime?.sendMessage?.({ action, ...extra })),
  messages: () => ({
    portErr: msg('optMcpPortErr', '端口需在 1024–65535 之间，已重置为 17389'),
    subdirErr: msg('optMcpVaultSubdirErr', '请填写不含 .. 的相对路径（最多 120 字符）'),
    tokenErr: msg('optMcpTokenErr', '密钥需为 16–128 位字母、数字、- 或 _，已保留原来的密钥。'),
  }),
  setNote: announceNote,
  onSaved: () => showStatus(savedText()),
  onSaveFailed: () => showStatus(saveFailedText(), true),
  onLoadError: (e) => Logger.warn('MCP 设置读取失败', e && e.message),
  onCopied: () => showStatus(msg('optCopied', '✓ 已复制')),
  onCopyFailed: () => showStatus(msg('optCopyFailed', '无法写入剪贴板'), true),
});

const syncSegmentedIndicators = initSegmentedIndicators(document);
document.addEventListener('DOMContentLoaded', () => setTimeout(syncSegmentedIndicators, 0));

function restoreOptions() {
  chrome.storage.sync.get({ ...DEFAULT_SYNC_SETTINGS }, (items) => {
    if (storageFailed()) return;
    Logger.info('已读取设置:', items);
    document.getElementById('showFloatingBall').checked = items.showFloatingBall;
    const themePref = applyThemePreference(items.themePreference);
    const themeRadio = document.querySelector(`input[name="themePreference"][value="${themePref}"]`);
    if (themeRadio) themeRadio.checked = true;
    const languageRadio = document.querySelector(`input[name="language"][value="${normalizeLanguage(items[LANGUAGE_KEY])}"]`);
    if (languageRadio) languageRadio.checked = true;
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
  mcpPanel.load();
  if (document.getElementById('save-panel')) savePanel.render().catch((e) => Logger.warn('保存去处没能显示', e && e.message));
}

// --- Sidebar tabs ---
createSettingsTabs({
  onShow: (tab) => {
    if (tab === 'advanced') mcpPanel.refresh();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncSegmentedIndicators);
    else syncSegmentedIndicators();
  },
});

// Event bindings
if (document.readyState === 'interactive' || document.readyState === 'complete') restoreOptions();
else document.addEventListener('DOMContentLoaded', restoreOptions);
document.querySelectorAll('input[name="language"]').forEach((r) => {
  r.addEventListener('change', async () => {
    try {
      await applyLanguage(r.value); // 写进 storage.local 后，loadLocale 的 onChange 会重画页面文字
      await chrome.storage.sync.set({ [LANGUAGE_KEY]: r.value });
      showStatus(savedText());
    } catch (e) {
      Logger.warn('界面语言没能换成', e && e.message);
      showStatus(saveFailedText(), true);
    }
  });
});
document.getElementById('open-guide')?.addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('welcome/welcome.html') }));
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

mcpPanel.bind();
saveFieldsOnLeave();

/** 恢复默认：只动格式、页面和高级选项；保存去处、配对密钥和导出记录留着 */
async function resetOptions() {
  await chrome.storage.sync.remove([...RESETTABLE_SYNC_KEYS]);
  await applyLanguage('auto');
  imageDirDirty = false;
  setImageDirFeedback('', true);
  document.getElementById('filenameTemplate')?.classList.remove('is-invalid');
  const tplNote = document.getElementById('note-filenameTemplate');
  if (tplNote) announceNote(tplNote, '');
  const countNote = document.getElementById('note-maxAnswerCount');
  if (countNote) announceNote(countNote, '');
  restoreOptions();
}
const resetCard = createResetCard({ root: () => document.getElementById('reset-card'), lang: uiLanguage, reset: resetOptions, onDone: (text) => showStatus(text) });

function renderTexts() {
  applyI18n(OPTIONS_I18N);
  if (document.getElementById('reset-card')) resetCard.render();
}
loadLocale({
  onChange: () => {
    renderTexts();
    savePanel.render().catch(() => {});
    mcpPanel.rerender();
    mcpPanel.refresh();
    syncSegmentedIndicators();
  },
}).then(renderTexts);
updateLivePreviews();
mcpPanel.updateConfigPreview();

try {
  const versionEl = document.getElementById('app-version');
  if (versionEl && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }
} catch { /* 非扩展环境忽略 */ }
