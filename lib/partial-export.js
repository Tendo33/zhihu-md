/** 发版 QA ZR-02 / 设计 M1：批量导出部分成功（警告，不是错误）的统一文案；悬浮球和文件末尾前面加 PARTIAL_PREFIX */
export const PARTIAL_PREFIX = '部分导出：';
export function partialText({ exported, total }) {
  return `已导出 ${exported}/${total} 条，${total - exported} 条未能加载`;
}

export function partialHint({ failedPage }) {
  return `${failedPage ? `第 ${failedPage} 页起加载失败，` : ''}文件已保存，可稍后重新导出`;
}

/**
 * 到了「最多导出条数」或信息流滚动超时：文件已保存但没取完。
 * 不是失败，也不该悄悄结束——在弹窗里说清导出了多少、去哪里调高上限。
 */
export function truncatedText({ exported, limit, reason = 'limit' }) {
  // 超时是「还有内容但没等到」，和「按你设置的数量停住」不是一回事
  if (reason === 'timeout') return `已导出前 ${exported} 条，滚动加载超时，可能还有更多；可稍后重新导出。`;
  const byLimit = limit > 0 ? `已达「最多导出条数」${limit}` : '未取完';
  return `已导出前 ${exported} 条，${byLimit}；需要更多可在设置里调高上限。`;
}
