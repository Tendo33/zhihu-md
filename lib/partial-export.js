/** 发版 QA ZR-02 / 设计 M1：批量导出部分成功（警告，不是错误）写进文件的文案；界面上的在 ball-text.js，两边说法一致 */
import { ZH_FALLBACK } from './content-i18n.js';

export const PARTIAL_KEY = {
  network: 'partialNetwork',
  security_check: 'partialSecurity',
  login_required: 'partialLogin',
  unavailable: 'partialUnavailable',
};

export function partialText({ exported, total }) {
  return `已导出 ${exported}/${total} 条，${total - exported} 条未能加载`;
}

/** 为什么没取全、接下来怎么办 */
export function partialHint({ reason, failedPage }) {
  return ZH_FALLBACK[PARTIAL_KEY[reason] || (failedPage ? 'partialUnavailable' : 'partialItems')];
}
