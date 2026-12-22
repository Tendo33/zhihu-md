/**
 * 弹窗里按界面语言取文字的组合文案；取不到译文时回退中文，与 lib/ 里的中文版本逐字一致（测试会比对）。
 * 图片和失败原因复用悬浮球的 _locales 条目（ballImages* / fail*），部分导出、条数上限和相对时间用 pop* 条目。
 */
import { msg } from '../lib/page-i18n.js';
import { relativeTimeParts } from '../lib/recent-exports.js';
import { t, tn } from '../content/modules/i18n.js';
import { ballFailureText } from '../content/modules/ball-text.js';

/** 失败原因：判定沿用 describeFailure，文字按界面语言取 */
export const failText = ballFailureText;

export function partialText({ exported, total }) {
  return msg('popPartialText', '已导出 $1/$2 条，$3 条未能加载', exported, total, total - exported);
}

export function partialHint({ failedPage }) {
  return msg('popPartialHint', '第 $1 页起加载失败，文件已保存，可稍后重新导出', failedPage);
}

export function truncatedText({ exported, total = 0, limit, reason = 'limit' }) {
  if (total > exported) return msg('popTruncOf', '这次导出了前 $1 条，共 $2 条', exported, total);
  if (reason === 'stopped') return msg('popTruncStopped', '只存了已取到的 $1 条，后面还有', exported);
  if (reason === 'timeout') return msg('popTruncTimeout', '已导出前 $1 条，滚动加载超时，可能还有更多；可稍后重新导出。', exported);
  if (limit > 0) return msg('popTruncLimit', '已导出前 $1 条，已达「最多导出条数」$2；需要更多可在设置里调高上限。', exported, limit);
  return msg('popTruncUnknown', '已导出前 $1 条，未取完；需要更多可在设置里调高上限。', exported);
}

export const imageFailText = (n) => tn('ballImagesFailed', n);
export const imageKeptText = (m) => tn('ballImagesKept', m);
export const imageFailedKeptText = (failed, kept) => tn('ballImagesFailedKept', failed, kept);

/** ZR-02 部分导出琥珀提示里的次级行；没有图片问题返回空串 */
export function imagePartialLine(failed, kept) {
  if (failed > 0 && kept > 0) return imageFailedKeptText(failed, kept);
  if (failed > 0) return imageFailText(failed);
  if (kept > 0) return imageKeptText(kept);
  return '';
}

/** 保留在线链接的原因，以及它和上一句之间的分隔（读屏用句号，title 用冒号） */
export const keptReason = () => t('ballImagesKeptReason');
export const keptReasonSep = () => t('ballReasonSep');
export const reasonColon = () => msg('popReasonColon', '：');

export function relativeTime(ts, now = Date.now()) {
  const { unit, n } = relativeTimeParts(ts, now);
  switch (unit) {
    case 'now': return msg('popTimeNow', '刚刚');
    case 'minutes': return msg('popTimeMinutes', '$1 分钟前', n);
    case 'hours': return msg('popTimeHours', '$1 小时前', n);
    case 'yesterday': return msg('popTimeYesterday', '昨天');
    default: return msg('popTimeDays', '$1 天前', n);
  }
}
