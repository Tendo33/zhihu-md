/**
 * 弹窗里按界面语言取文字的组合文案；取不到译文时回退中文。
 * 图片和失败原因复用悬浮球的 _locales 条目（ballImages* / fail*），部分导出、条数上限和暂停用 pop* 条目。
 */
import { msg } from '../lib/page-i18n.js';
import { t, tn } from '../lib/content-i18n.js';
import { ballFailureText } from '../lib/ball-text.js';
import { sentence } from '../lib/ui-dom.js';
import { describeFailure } from '../lib/failure-text.js';

export function partialText({ exported, total }) {
  return msg('popPartialText', '已导出 $1/$2 条，$3 条未能加载', exported, total, total - exported);
}

export function partialHint({ failedPage }) {
  if (!failedPage) return msg('popPartialHintRetry', '文件已保存，可稍后重新导出');
  return msg('popPartialHint', '第 $1 页起加载失败，文件已保存，可稍后重新导出', failedPage);
}

export function truncatedText({ exported, total = 0, limit, reason = 'limit' }) {
  if (total > exported) return msg('popTruncOf', '这次导出了前 $1 条，共 $2 条', exported, total);
  if (reason === 'stopped') return msg('popTruncStopped', '只存了已取到的 $1 条，后面还有', exported);
  if (reason === 'timeout') return msg('popTruncTimeout', '已导出前 $1 条，滚动加载超时，可能还有更多；可稍后重新导出。', exported);
  if (limit > 0) return msg('popTruncLimit', '已导出前 $1 条，已达「最多导出条数」$2；需要更多可在设置里调高上限。', exported, limit);
  return msg('popTruncUnknown', '已导出前 $1 条，未取完；需要更多可在设置里调高上限。', exported);
}

/** 没存到本地的图片；没有图片问题返回空串 */
export function imagesText(failed = 0, kept = 0) {
  if (failed > 0) return kept > 0 ? tn('ballImagesFailedKept', failed, kept) : tn('ballImagesFailed', failed);
  return kept > 0 ? `${tn('ballImagesKept', kept)}${t('ballReasonSep')}${t('ballImagesKeptReason')}` : '';
}

/** 失败的原因和下一步。判定沿用 describeFailure，文字按界面语言取 */
export function failure(error, action = 'export') {
  const { reason } = describeFailure(error, action);
  const { title, hint } = sentence(ballFailureText(error, action));
  return { code: error?.reason || reason, title, hint: reason === 'security_check' ? msg('popHintSecurity', '在知乎页面完成验证后点「重试」') : hint, refresh: reason === 'needs_refresh' || reason === 'not_loaded' };
}

const PAUSE_HINT = {
  user: ['popPausedUser', '进度保留 7 天，点「继续」接着取'],
  network: ['popPausedNetwork', '网络断开了，恢复后点「继续」'],
  security_check: ['popPausedSecurity', '知乎要求验证：在页面完成验证，或等几分钟再点「继续」'],
  login_required: ['popPausedLogin', '登录已失效：在知乎页面登录后点「继续」'],
  page_closed: ['popPausedPage', '知乎页面刷新或关闭了：等页面加载好再点「继续」'],
};

/** @returns {[string, string]} 标题、下一步 */
export function pausedText({ done, total, reason }) {
  const title = total ? msg('popPausedTitle', '已暂停，取到 $1/$2 条', done, total) : msg('popPausedTitleOpen', '已暂停，取到 $1 条', done);
  return [title, msg(...(PAUSE_HINT[reason] || PAUSE_HINT.user))];
}

export const itemsProgressText = ({ done, total }) => (total
  ? msg('popItemsProgress', '已取到 $1/$2 条', done, total)
  : msg('popItemsProgressOpen', '已取到 $1 条', done));
