/** 导出正文收尾用的两个小函数；页面脚本和后台都用 */

/** 去掉只有空白的行、压缩连续空行；代码块原样保留 */
export function tidyMarkdown(markdown) {
  return markdown.split(/(^```[^\n]*\n[\s\S]*?^```$)/m).map((part, i) => (i % 2
    ? part
    : part.replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n'))).join('');
}

export function authorHomeLine(url) {
  if (!url) return '';
  return `  \n**作者主页**: [查看主页](${url})`;
}
