/**
 * Z1-01：popup 导出/复制失败时给出具体原因，而不是只写“导出失败”“复制失败”。
 * 复用 failure-reason.js 的三条提示（security_check 已包含 40362 限流文案）。
 */
import { FAILURE_MESSAGES } from './failure-reason.js';

const KNOWN = new Set(Object.values(FAILURE_MESSAGES));
// 页面里没有内容脚本：页面早于扩展安装 / 更新就打开了，等多久都不会好，只能刷新
const NO_RECEIVER = /Could not establish connection|Receiving end does not exist/i;
// 导出途中页面跳转或刷新
const PORT_CLOSED = /message port closed|message channel closed/i;

export class ExportFailure extends Error {
  constructor(response) {
    super(response?.error || '');
    this.reason = response?.reason || null;
  }
}

/** @returns {{ reason: string, text: string }} */
export function describeFailure(error, action = 'export') {
  const reason = error && error.reason;
  if (reason && FAILURE_MESSAGES[reason]) return { reason, text: FAILURE_MESSAGES[reason] };
  const message = (error && error.message) || '';
  if (KNOWN.has(message)) {
    const code = Object.keys(FAILURE_MESSAGES).find((k) => FAILURE_MESSAGES[k] === message);
    return { reason: code, text: message };
  }
  if (NO_RECEIVER.test(message)) return { reason: 'needs_refresh', text: FAILURE_MESSAGES.needs_refresh };
  if (PORT_CLOSED.test(message)) return { reason: 'not_loaded', text: FAILURE_MESSAGES.not_loaded };
  if (action === 'copy' && /clipboard|NotAllowedError|Document is not focused/i.test(message)) {
    return { reason: 'clipboard', text: '无法写入剪贴板：请保持弹窗打开后重试，或改用「导出 Markdown」' };
  }
  return { reason: 'unknown', text: `${action === 'copy' ? '复制' : '导出'}失败，请刷新知乎页面后重试` };
}
