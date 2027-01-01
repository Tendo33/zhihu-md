/**
 * 注入页面向用户的文字：走 _locales（见 lib/locale.js），取不到时回退到中文（与 zh_CN/messages.json 一致，测试会比对）。
 */
import { getMessage } from './locale.js';

export const ZH_FALLBACK = {
  ballLoadingContent: "正在加载内容…",
  scopeFirstAnswers: "前 $1 条回答",
  scopeFirstAnswersOne: "前 $1 条回答",
  scopeAllAnswers: "全部 $1 条回答",
  scopeAllAnswersOne: "全部 $1 条回答",
  scopeFirstItems: "前 $1 条",
  scopeFirstItemsOne: "前 $1 条",
  scopeAllItems: "全部 $1 条",
  scopeAllItemsOne: "全部 $1 条",
  scopeLiked: "前 $1 条 $2 赞以上的回答",
  scopeOf: "$1，共 $2 条",
  readScope: "正在读$1",
  readLiked: "已看过 $1 条，在挑 $2 赞以上的",
  readOf: "已取到 $1/$2 条",
  readSome: "已取到 $1 条",
  ballExportingHot: "正在导出热榜…",
  ballExporting: "正在保存…",
  ballCopying: "正在复制…",
  ballExported: "已保存",
  ballCopied: "已复制",
  ballCopiedSelection: "已复制选中内容",
  ballNoSelection: "没有选中内容。先选中一段文字，再复制",
  ballPartial: "部分导出：已导出 $1/$2 条，$3 条未能加载",
  partialNetwork: "中途连不上知乎。检查网络，恢复后再导出一次",
  partialSecurity: "知乎限制了访问。在知乎页面完成验证，或等几分钟，再导出一次",
  partialSignIn: "去登录",
  partialAgain: "重新取内容，另存一份",
  partialLogin: "后面的内容要登录知乎才能看。登录后再导出一次",
  partialUnavailable: "知乎中途出错，没有返回后面的内容。稍后再导出一次",
  partialItems: "没取全的条目在文件里有标注。稍后再导出一次",
  ballPaused: "停在第 $1 条，再导出一次会接着取",
  ballTruncated: "已保存前 $1 条",
  ballTruncatedOne: "已保存前 $1 条",
  ballImagesFailed: "$1 张图片未能下载，已保留在线链接",
  ballImagesFailedOne: "$1 张图片未能下载，已保留在线链接",
  ballImagesFailedKept: "$1 张图片未能下载，$2 张不支持保存，均已保留在线链接",
  ballImagesFailedKeptOne: "$1 张图片未能下载，$2 张不支持保存，均已保留在线链接",
  ballImagesKept: "$1 张图片保留为在线链接",
  ballImagesKeptOne: "$1 张图片保留为在线链接",
  ballImagesKeptReason: "图片格式或来源不支持保存到本地",
  ballReasonSep: "。",
  failSecurityCheck: "被知乎限流或需要验证：请在知乎页面完成验证，或稍等几分钟后刷新再导出",
  failLoginRequired: "需要登录知乎才能查看这部分内容，请登录后重新导出",
  failNotLoaded: "页面未加载完，请等几秒或刷新页面后再试",
  failNotFound: "知乎上没有这个页面：可能已被删除，或网址不对",
  failNeedsRefresh: "这个页面是在安装或更新扩展之前打开的：刷新一次即可导出",
  failNoNewItems: "没有新内容：上次导出后这里没有新增条目；关闭「只导新增」可重新导出全部",
  failIncompleteCheck: "没能查完：还没翻到底就中断了，后面可能还有新条目；请稍等几分钟再试",
  failNetwork: "没连上知乎：请检查网络，恢复后再试",
  failClipboard: "无法写入剪贴板：别关这个小窗，再试一次，或改用「导出 Markdown」",
  failExportUnknown: "导出失败，请刷新知乎页面后重试",
  failCopyUnknown: "复制失败，请刷新知乎页面后重试",
};

const fill = (text, subs) => String(text).replace(/\$(\d)/g, (_, i) => String(subs[i - 1] ?? ''));

/** @param {string} key  @param {...(string|number)} subs  $1..$n 替换值 */
export function t(key, ...subs) {
  return getMessage(key, subs) || fill(ZH_FALLBACK[key] ?? key, subs);
}

/** 带数量的条目：数量为 1 且有 `${key}One` 时用单数（英文 1 image / N images；中文两条相同） */
export function tn(key, n, ...rest) {
  return Number(n) === 1 && Object.hasOwn(ZH_FALLBACK, `${key}One`) ? t(`${key}One`, n, ...rest) : t(key, n, ...rest);
}
