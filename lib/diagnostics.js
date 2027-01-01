/**
 * "Copy diagnostics" for a failed export, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Holds the extension version, page type, error code, route and duration and nothing else, so it can be pasted
 * into a public issue. Values that don't look like a short identifier (an address, a title, a message) are dropped.
 */

const TEXT = {
  zh: { copy: '复制出错信息', copied: '已复制', failed: '没能复制', title: '只包含扩展版本、页面类型、错误码、路径和耗时' },
  en: { copy: 'Copy error details', copied: 'Copied', failed: 'Couldn’t copy', title: 'Only the extension version, page type, error code, route and duration' },
};

const word = (value) => (/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(String(value ?? '')) ? String(value) : 'unknown');

/** @param {{ app: string, version?: string, page?: string, code?: string, route?: string, ms?: number }} facts */
export function diagnosticsText({ app, version = chrome.runtime.getManifest().version, page, code, route, ms }) {
  return [
    `${app} ${version}`,
    `page: ${word(page)}`,
    `code: ${word(code)}`,
    `route: ${word(route)}`,
    `time: ${Number.isFinite(ms) && ms >= 0 ? `${(ms / 1000).toFixed(1)}s` : 'unknown'}`,
  ].join('\n');
}

/**
 * Turns a button into "Copy diagnostics".
 * @param {HTMLButtonElement} button
 * @param {() => string} lang
 * @param {() => object} facts the failure on screen right now, as for diagnosticsText()
 * @returns {() => void} call after the language changes
 */
export function bindDiagnostics(button, lang, facts) {
  const text = () => (String(lang() || '').toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en);
  const label = () => {
    button.textContent = text().copy;
    button.title = text().title;
  };
  button.addEventListener('click', async () => {
    let done = 'copied';
    try { await navigator.clipboard.writeText(diagnosticsText(facts())); } catch { done = 'failed'; }
    button.textContent = text()[done];
    setTimeout(label, 1600);
  });
  label();
  return label;
}
