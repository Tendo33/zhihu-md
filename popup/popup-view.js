/**
 * Pure DOM presentation helpers for the Zhihu-MD popup:
 * non-breaking Chinese phrases, middle-ellipsis filename display, secondary image lines,
 * feedback alert tone, primary/vault button ordering, and shortcut/version footer.
 */
import { shortcutGuide } from '../lib/shortcut-guide.js';
import { svgIcon } from '../lib/safe-dom.js';
import { splitFilename } from '../lib/filename-split.js';
import { keptReason, keptReasonSep, reasonColon } from './popup-text.js';

/**
 * 设计 R05 / R09：中文状态文案里不能从中间断开的词组和“数字+量词”。
 * 320 宽时「条未能加/载」被拆到两行；这些片段包进 .nw（white-space:nowrap），textContent 不变。
 */
const NOWRAP_RE = /\d+ 张图片未能下载，|\d+ 张不支持保存，|均已保留在线链接|文件已保存，|可稍后重新导出|第 \d+ 页|\d+(?:\/\d+)? (?:张图片|条|张)|未能加载|未能下载|加载失败|未加载完|在线链接|重新导出|刷新页面|知乎页面|几分钟后|剪贴板|登录|验证|限流/g;

export function noWrapNodes(text, doc = document) {
  const out = [];
  const s = String(text ?? '');
  let last = 0;
  for (const m of s.matchAll(NOWRAP_RE)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const span = doc.createElement('span');
    span.className = 'nw';
    span.textContent = m[0];
    out.push(span);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function setStatusText(el, text) {
  el.replaceChildren(...noWrapNodes(text, el.ownerDocument || document));
}

/** 第三轮设计：「已保存」文件名单行，中间省略保住后缀；DOM 文字和 title 都是全名 */
export function setSavedFilename(el, name) {
  const doc = el.ownerDocument || document;
  const full = String(name || '');
  const [stem, suffix] = splitFilename(full);
  const a = doc.createElement('span');
  a.className = 'fn-stem';
  a.textContent = stem;
  const b = doc.createElement('span');
  b.className = 'fn-suffix';
  b.textContent = suffix;
  el.replaceChildren(a, b);
  el.title = full;
}

/** 第三轮 B：次级说明行；kept 时 title 和读屏文字补上原因 */
export function setImageLine(el, text, withReason = false) {
  if (!el) return;
  const doc = el.ownerDocument || document;
  el.replaceChildren();
  el.classList.toggle('hidden', !text);
  el.removeAttribute('title');
  if (!text) return;
  el.append(...noWrapNodes(text, doc));
  if (withReason) {
    el.title = `${text}${reasonColon()}${keptReason()}`;
    const sr = doc.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = `${keptReasonSep()}${keptReason()}`;
    el.append(sr);
  }
}

/** 标题和下一步：中文在「：」处分开，英文在第一个句号或冒号处分开；没有分隔符时整句是标题 */
export function splitFeedback(text) {
  const m = /^(.*?)(?:[：:]\s*|\.\s+)(.*)$/s.exec(text);
  return m ? [m[1], m[2]] : [text, ''];
}

/** Z3-3：失败用内联 alert（原因 + 下一步），部分导出用琥珀 warn/status */
export function setFeedbackTone(tone, { actionFeedback, feedbackOpen, settingsLink, feedbackDiag, feedbackIcon }) {
  const warn = tone === 'warn';
  if (!warn && feedbackOpen) feedbackOpen.classList.add('hidden');
  settingsLink.classList.add('hidden');
  feedbackDiag.classList.toggle('hidden', warn);
  actionFeedback.className = `alert ${warn ? 'warn' : 'err'}${actionFeedback.classList.contains('hidden') ? ' hidden' : ''}`;
  actionFeedback.setAttribute('role', warn ? 'status' : 'alert');
  const icon = svgIcon(warn ? 'warn' : 'alert');
  icon.id = 'feedback-icon';
  feedbackIcon.replaceWith(icon);
}

/** 设了保存去处，它就是主操作，「导出 Markdown」退到第二 */
export function setVaultFirst(on, { exportBtn, vaultBtn }) {
  const acts = exportBtn.closest('.acts');
  acts?.classList.toggle('vault-first', on);
  if (acts) {
    if (on && acts.firstElementChild !== vaultBtn) acts.prepend(vaultBtn);
    else if (!on && acts.lastElementChild !== vaultBtn) acts.append(vaultBtn);
  }
  exportBtn.classList.toggle('btn-primary', !on);
  exportBtn.classList.toggle('btn-secondary', on);
  vaultBtn.classList.toggle('btn-primary', on);
  vaultBtn.classList.toggle('btn-secondary', !on);
}

/** Z3-03：快捷键没注册上（被其他扩展/浏览器占用）时给出「去设置」引导 */
export function renderShortcut(cmds, { kbd, prefix, box, doc = document }) {
  const g = shortcutGuide(cmds, 'export-page', navigator.userAgent);
  if (g.set) {
    kbd.textContent = g.shortcut;
    kbd.classList.remove('hidden');
    prefix.classList.remove('hidden');
    box.classList.add('hidden');
    box.replaceChildren();
    return;
  }
  kbd.classList.add('hidden');
  prefix.classList.add('hidden');
  const label = doc.createElement('span');
  label.className = 'sc-label';
  label.textContent = g.label;
  const sep = doc.createElement('span');
  sep.className = 'sc-sep';
  sep.setAttribute('aria-hidden', 'true');
  sep.textContent = '·';
  box.replaceChildren(label, sep);
  if (g.url) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = 'shortcut-setup';
    btn.className = 'sc-link';
    btn.textContent = g.button;
    btn.addEventListener('click', () => {
      chrome.tabs.create({ url: g.url }).catch(() => {});
    });
    box.append(btn);
  } else {
    const hint = doc.createElement('span');
    hint.className = 'sc-hint';
    hint.textContent = g.hint;
    box.append(hint);
  }
  box.classList.remove('hidden');
}

export function renderFooter({ versionEl, kbd, prefix, box }) {
  try {
    const v = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : '';
    versionEl.textContent = v ? `v${v}` : '';
  } catch { /* 测试环境 */ }
  if (chrome.commands && chrome.commands.getAll) {
    chrome.commands.getAll().then((cmds) => {
      renderShortcut(cmds, { kbd, prefix, box });
    }).catch(() => {});
  }
}
