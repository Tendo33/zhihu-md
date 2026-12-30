/**
 * 不用 innerHTML 解析外部 HTML（web-ext UNSAFE_VAR_ASSIGNMENT）。
 * parseHtmlInert：知乎 API 返回的回答正文属于外部数据，用 DOMParser 解析到一个惰性文档里，
 * 不挂到当前页面：不会执行脚本、不会触发内联事件、也不会加载图片。
 */
export function parseHtmlInert(html) {
  const doc = new window.DOMParser().parseFromString(
    `<!doctype html><html><head></head><body>${html || ''}</body></html>`, 'text/html');
  const holder = doc.createElement('div');
  for (const n of Array.from(doc.body.childNodes)) holder.appendChild(n);
  return holder;
}
