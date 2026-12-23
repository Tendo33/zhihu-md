/**
 * Clipboard helpers with textarea execCommand fallback, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */

/**
 * Write text to the clipboard, falling back to a hidden textarea + execCommand('copy')
 * when the async Clipboard API is unavailable or rejected. Returns whether the write succeeded.
 * @param {string} text
 * @param {Document} [doc]
 * @returns {Promise<boolean>}
 */
export async function writeClipboard(text, doc = globalThis.document) {
  const value = String(text ?? '');
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Async clipboard API may reject on unfocused or policy-restricted pages; fall back below.
  }
  if (!doc || typeof doc.createElement !== 'function') return false;
  const host = doc.body || doc.documentElement;
  if (!host) return false;
  const active = doc.activeElement;
  const area = doc.createElement('textarea');
  try {
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.left = '-1000px';
    area.style.opacity = '0';
    host.appendChild(area);
    area.focus?.({ preventScroll: true });
    if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, area.value.length);
    else area.select?.();
    return Boolean(doc.execCommand?.('copy'));
  } catch {
    return false;
  } finally {
    area.remove?.();
    try { active?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
  }
}

/**
 * Write text to the clipboard and throw if both APIs fail.
 * @param {string} text
 * @param {Document} [doc]
 */
export async function copyText(text, doc = globalThis.document) {
  if (!(await writeClipboard(text, doc))) throw new Error('copy failed');
}

/**
 * Keep user activation alive while text is produced asynchronously via ClipboardItem.
 * @param {() => string|Promise<string>} produceText
 * @param {Document} [doc]
 */
export function copyTextLater(produceText, doc = globalThis.document) {
  const textPromise = Promise.resolve().then(produceText).then((text) => String(text ?? ''));
  textPromise.catch(() => {});
  if (typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
    return (async () => {
      try {
        const blobPromise = textPromise.then((text) => new Blob([text], { type: 'text/plain' }));
        blobPromise.catch(() => {});
        const item = new ClipboardItem({ 'text/plain': blobPromise });
        await navigator.clipboard.write([item]);
        return;
      } catch {
        // ClipboardItem or clipboard.write failed (or produceText rejected); await textPromise
        // so produceText failures propagate directly, otherwise fall back to copyText.
      }
      const text = await textPromise;
      await copyText(text, doc);
    })();
  }
  return textPromise.then((text) => copyText(text, doc));
}
