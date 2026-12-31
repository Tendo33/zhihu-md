/**
 * 悬浮球的组合文案（图片说明、失败原因），按界面语言取 _locales。
 * 中文与 lib/image-pack.js、lib/failure-reason.js 的弹窗文案一致；弹窗本身不在这里改（ZR-05 范围）。
 */
import { t, tn } from './content-i18n.js';
import { describeFailure } from './failure-text.js';
import { PARTIAL_KEY } from './partial-export.js';
import { uiLanguage } from './locale.js';
import { saveErrorText } from './save-panel.js';

const FAIL_KEY = {
  security_check: 'failSecurityCheck',
  login_required: 'failLoginRequired',
  not_loaded: 'failNotLoaded',
  needs_refresh: 'failNeedsRefresh',
  no_new_items: 'failNoNewItems',
  incomplete_check: 'failIncompleteCheck',
  clipboard: 'failClipboard',
  network: 'failNetwork',
};

/** 有多少张图片没存到本地、为什么；都存下来了返回空串 */
export function ballImageText(failed, kept) {
  if (failed > 0 && kept > 0) return tn('ballImagesFailedKept', failed, kept);
  if (failed > 0) return tn('ballImagesFailed', failed);
  if (kept > 0) return tn('ballImagesKept', kept) + t('ballReasonSep') + t('ballImagesKeptReason');
  return '';
}

/** 只取到一部分：为什么、接下来怎么办（弹窗、悬浮球、预览页共用） */
export const partialHint = ({ reason, failedPage }) => t(PARTIAL_KEY[reason] || (failedPage ? 'partialUnavailable' : 'partialItems'));

/** 没取全怎么补（remedy.js）：都可以重新取一遍；要登录的先去登录 */
export const partialFix = ({ reason }) => ({
  again: true,
  ...(reason === 'login_required' ? { link: { id: 'login', label: t('partialSignIn'), href: 'https://www.zhihu.com/signin' } } : {}),
});

/** 失败原因：沿用 describeFailure 的判定，文字按界面语言取 */
export function ballFailureText(error, action = 'export') {
  // 没存进去：说清楚原因和去哪里恢复（页面里弹不出文件夹权限的询问框）
  const saving = saveErrorText(uiLanguage(), error?.reason, error?.folder, { onPage: true });
  if (saving) return saving.join(t('ballReasonSep'));
  if (error?.reason === 'paused') return t('ballPaused', error.done) + t('ballReasonSep') + t(FAIL_KEY[error.cause] || 'failNotLoaded');
  const { reason } = describeFailure(error, action);
  if (FAIL_KEY[reason]) return t(FAIL_KEY[reason]);
  return t(action === 'copy' ? 'failCopyUnknown' : 'failExportUnknown');
}
