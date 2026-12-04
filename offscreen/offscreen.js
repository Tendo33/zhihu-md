/**
 * Offscreen document for Chromium blob downloads.
 * Clicking an <a download="..."> element sets Blink's suggested filename before
 * Chrome's downloads.onDeterminingFilename pipeline runs, so other extensions
 * listening to onDeterminingFilename cannot reset the name to "下载.md" / "download.md".
 */

const CHANNEL_NAME = 'zhihu-md-download';
const channel = new BroadcastChannel(CHANNEL_NAME);

channel.onmessage = (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'ping') {
    channel.postMessage({ type: 'ready' });
    return;
  }

  if (msg.type === 'download' && msg.blob && msg.filename) {
    let blobUrl;
    try {
      blobUrl = URL.createObjectURL(msg.blob);
    } catch (error) {
      channel.postMessage({ type: 'error', id: msg.id, message: error?.message || 'Failed to create blob URL' });
      return;
    }

    channel.postMessage({ type: 'blobUrl', id: msg.id, blobUrl });

    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = msg.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }

  if (msg.type === 'revoke' && typeof msg.blobUrl === 'string') {
    URL.revokeObjectURL(msg.blobUrl);
  }
};

channel.postMessage({ type: 'ready' });
