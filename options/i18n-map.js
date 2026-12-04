// 设置页静态文字：[选择器, _locales 键] 换文字，[选择器, 键, 属性名] 换属性。
// HTML 里的中文就是兜底，必须与 zh_CN/messages.json 逐字一致（scripts/test-page-i18n.js 会比对）。
export const OPTIONS_I18N = [
  ['title', 'optTitle'],
  ['.brand-sub', 'optHeaderSub'],
  ['#sec-page', 'optSecPage'],
  ['#sec-export', 'optSecExport'],
  ['#label-showFloatingBall', 'optFloatingBallLabel'],
  ['#desc-showFloatingBall', 'optFloatingBallDesc'],
  ['#label-maxAnswerCount', 'optMaxCountLabel'],
  ['#desc-maxAnswerCount', 'optMaxCountDesc'],
  ['.num-unit', 'optUnitItems'],
  ['#label-downloadImages', 'optDownloadImagesLabel'],
  ['#desc-downloadImages', 'optDownloadImagesDesc'],
  ['#label-imageDir', 'optImageDirLabel'],
  ['#desc-imageDir', 'optImageDirDesc'],
  ['#footer-privacy', 'optFooterPrivacy'],
  ['.sp-links', 'optLinksAria', 'aria-label'],
  ['#link-issues', 'optLinkIssues'],
  ['#link-privacy', 'optLinkPrivacy'],
  ['#link-changelog', 'optLinkChangelog'],
  ['.series > span', 'optSeries'],
];
