/**
 * Site identity for the shared to-Markdown MCP bridge modules.
 *
 * mcp-protocol.js and mcp-connection.js are byte-identical across zhihu-md, arxiv-md
 * and journal-md (enforced by to-md-mcp/scripts/check-parity.js). Everything that
 * differs between the three extensions lives here, so this is the only MCP module
 * that is expected to differ.
 */

export const MCP_IDENTITY = Object.freeze({
  slug: 'zhihu-md',
  defaultPort: 17389,
  envPrefix: 'ZHIHU_MD',
  capabilities: Object.freeze(['export_url', 'export_active_tab', 'get_active_tab_info']),
  defaultFilename: 'zhihu-article.md',
  offscreenPath: 'offscreen/offscreen.html',
});
