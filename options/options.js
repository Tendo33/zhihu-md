import { createLogger } from '../lib/logger.js';
import { capAnswerCount, normalizeAnswerCount, MAX_ANSWER_LIMIT, MIN_ANSWER_NOTE } from '../lib/answer-limit.js';
import { DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import { applyI18n, msg } from '../lib/page-i18n.js';
import { OPTIONS_I18N } from './i18n-map.js';

const Logger = createLogger('[Zhihu-MD Options]');

// 文字走 _locales（chrome.i18n），取不到时回退中文（与 zh_CN/messages.json 一致）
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
/** answer-limit.js 返回的是中文提示；按界面语言换成对应文案（中文界面与原文一致） */
function localizeCountNote(note) {
  if (!note) return '';
  if (note === MIN_ANSWER_NOTE) return msg('optCountMin', MIN_ANSWER_NOTE);
  return msg('optCountOver', '超过上限，已保存为 $1', MAX_ANSWER_LIMIT);
}
const savedText = () => msg('optSaved', '✓ 已保存');
const saveFailedText = () => msg('optSaveFailed', '未能保存，请再试一次');
const imageDirNotSavedText = () => msg('optImageDirNotSaved', '图片文件夹名未保存');

/** 「图片文件夹」只在开启「下载图片到本地」时才有用：关闭时整行变淡、输入框禁用 */
function syncImageDirState() {
  const input = document.getElementById('imageDir');
  if (!input) return;
  const enabled = Boolean(document.getElementById('downloadImages')?.checked);
  input.disabled = !enabled;
  document.getElementById('row-imageDir')?.classList.toggle('is-disabled', !enabled);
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
 * 设计复核 S6：同一条提示连续出现时读屏也要再播报。
 * 先清空，下一帧再写入，live region 才会认为内容变了。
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

function saveOptions() {
  const showFloatingBall = document.getElementById('showFloatingBall').checked;
  const { value: validCount, note: countNote } = normalizeAnswerCount(document.getElementById('maxAnswerCount').value);
  const downloadImages = document.getElementById('downloadImages').checked;

  document.getElementById('maxAnswerCount').value = validCount;
  syncImageDirState();

  // 不写 imageDir。另一个设置页里改过文件夹后，这里的旧输入框不能把它盖回去。
  chrome.storage.sync.set({
    showFloatingBall: showFloatingBall,
    maxAnswerCount: validCount,
    downloadImages: downloadImages
  }, () => {
    if (storageFailed()) {
      showStatus(saveFailedText(), true);
      return;
    }
    Logger.info('设置已保存:', { showFloatingBall, maxAnswerCount: validCount, downloadImages });
    // 设计 M3：页脚左侧「✓ 已保存」，2.5 秒后淡出；被上限或下限改值时在数字框下方留一行警示，保留到下次修改
    const note = document.getElementById('note-maxAnswerCount');
    if (note) announceNote(note, localizeCountNote(countNote));
    showStatus(savedText());
  });
}

// 读取完成前用户已经改过文件夹，就不能再用存储里的旧值盖掉。
let imageDirDirty = false;
// 第一次离开输入框之前不报错。报过错之后，改对了立刻消掉。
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

function restoreOptions() {
  chrome.storage.sync.get({
    showFloatingBall: true,
    maxAnswerCount: 20,
    downloadImages: false,
    imageDir: DEFAULT_IMAGE_DIR
  }, (items) => {
    if (storageFailed()) return;
    Logger.info('已读取设置:', items);
    document.getElementById('showFloatingBall').checked = items.showFloatingBall;
    document.getElementById('maxAnswerCount').value = capAnswerCount(items.maxAnswerCount);
    document.getElementById('downloadImages').checked = items.downloadImages;
    syncImageDirState();
    const dirInput = document.getElementById('imageDir');
    if (!dirInput || imageDirDirty) return;
    const normalized = normalizeImageDir(items.imageDir);
    if (!normalized.error) {
      dirInput.value = normalized.dir;
      return;
    }
    dirInput.value = String(items.imageDir ?? '');
    setImageDirFeedback(imageDirNote(normalized.error), true);
  });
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
    // 失焦之后又改过：这次回调是旧值的，不能把新的提示清掉。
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

document.addEventListener('DOMContentLoaded', restoreOptions);
document.getElementById('showFloatingBall').addEventListener('change', saveOptions);
document.getElementById('maxAnswerCount').addEventListener('change', saveOptions);
document.getElementById('downloadImages').addEventListener('change', saveOptions);
const imageDirInput = document.getElementById('imageDir');
if (imageDirInput) {
  imageDirInput.addEventListener('input', validateImageDir);
  imageDirInput.addEventListener('change', saveImageDir);
}


applyI18n(OPTIONS_I18N);

// Z11：版本号从 manifest 读取，不再写死
try {
  const versionEl = document.getElementById('app-version');
  if (versionEl && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }
} catch { /* 非扩展环境忽略 */ }
