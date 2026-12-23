/**
 * Defensive sender checks for background runtime messages, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Accepts Chrome (`chrome-extension://<id>/`) and Firefox (`moz-extension://<uuid>/`)
 * extension page prefixes via runtime.getURL('').
 */

function runtimeBaseUrl() {
  try {
    const rt = globalThis.chrome && globalThis.chrome.runtime;
    return rt && typeof rt.getURL === 'function' ? rt.getURL('') : '';
  } catch {
    return '';
  }
}

/**
 * Valid URL prefixes for this extension's own pages.
 * @param {string} runtimeId
 * @param {string} [baseUrl]
 * @returns {string[]}
 */
export function extensionPagePrefixes(runtimeId, baseUrl = runtimeBaseUrl()) {
  if (typeof runtimeId !== 'string' || !runtimeId) return [];
  const out = [`chrome-extension://${runtimeId}/`];
  if (typeof baseUrl === 'string' && /^moz-extension:\/\/[a-z0-9_-]+\/$/i.test(baseUrl) && !out.includes(baseUrl)) {
    out.push(baseUrl);
  }
  return out;
}

/**
 * Whether `url` belongs to one of this extension's own pages.
 */
export function isExtensionPageUrl(url, runtimeId, baseUrl) {
  return typeof url === 'string' && extensionPagePrefixes(runtimeId, baseUrl).some((p) => url.startsWith(p));
}

/**
 * Check that `sender` belongs to this extension and comes from either an extension page
 * or an HTTPS page whose hostname satisfies `isAllowedHost`.
 * Inspects `sender.url` first (actual frame), falling back to `sender.tab.url`.
 * @param {object} sender
 * @param {string} runtimeId
 * @param {(hostname: string) => boolean} isAllowedHost
 * @param {string} [baseUrl]
 */
export function isTrustedHostSender(sender, runtimeId, isAllowedHost, baseUrl) {
  if (!sender || typeof runtimeId !== 'string' || !runtimeId || sender.id !== runtimeId) return false;
  const url = sender.url || (sender.tab && sender.tab.url) || '';
  if (!url) return !sender.tab;
  if (isExtensionPageUrl(url, runtimeId, baseUrl)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(isAllowedHost(parsed.hostname));
  } catch {
    return false;
  }
}

/**
 * Check that `sender` is an extension page (popup or tab-opened settings/options page),
 * never a web content script. Pass `{ allowTab: false }` to reject senders carrying `sender.tab`.
 * @param {object} sender
 * @param {string} runtimeId
 * @param {string} [baseUrl]
 * @param {{ allowTab?: boolean }} [options]
 */
export function isExtensionPageSender(sender, runtimeId, baseUrl, { allowTab = true } = {}) {
  if (!sender || typeof runtimeId !== 'string' || !runtimeId || sender.id !== runtimeId) return false;
  if (!allowTab && sender.tab) return false;
  if (typeof sender.frameId === 'number' && sender.frameId !== 0) return false;
  return isExtensionPageUrl(sender.url, runtimeId, baseUrl);
}
