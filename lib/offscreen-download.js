/**
 * Offscreen document listener for Chromium blob downloads, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Clicking an <a download="..."> element sets Blink's suggested filename before
 * Chrome's downloads.onDeterminingFilename pipeline runs, so other extensions
 * listening to onDeterminingFilename cannot reset the name to "download.md" / "下载.md".
 */
import { MCP_IDENTITY } from './mcp-identity.js';

export function initOffscreenDownload(channelName = `${MCP_IDENTITY.slug}-download`) {
  const channel = new BroadcastChannel(channelName);

  channel.onmessage = (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') {
      channel.postMessage({ type: 'ready' });
      return;
    }

    if (msg.type === 'download') {
      if (!msg.blob || !msg.filename) {
        channel.postMessage({ type: 'error', id: msg.id, message: 'Missing blob or filename' });
        return;
      }
      let blobUrl;
      try {
        blobUrl = URL.createObjectURL(msg.blob);
      } catch (error) {
        channel.postMessage({ type: 'error', id: msg.id, message: error?.message || 'Failed to create blob URL' });
        return;
      }

      let anchor;
      try {
        anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = msg.filename;
        const host = document.body || document.documentElement;
        if (!host) throw new Error('Offscreen document has no root element');
        host.appendChild(anchor);
      } catch (error) {
        try { URL.revokeObjectURL(blobUrl); } catch { /* ignore */ }
        channel.postMessage({ type: 'error', id: msg.id, message: error?.message || 'Failed to trigger offscreen download' });
        return;
      }

      channel.postMessage({ type: 'blobUrl', id: msg.id, blobUrl });
      try {
        anchor.click();
      } finally {
        anchor.remove?.();
      }
      return;
    }

    if (msg.type === 'revoke' && typeof msg.blobUrl === 'string') {
      try { URL.revokeObjectURL(msg.blobUrl); } catch { /* ignore */ }
    }
  };

  channel.postMessage({ type: 'ready' });
  return channel;
}
