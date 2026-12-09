/**
 * Shared protocol constants and helpers for the local Zhihu-MD MCP Bridge.
 * Pure ESM (works in browser extension & Node.js MCP server).
 * Strictly loopback-only (127.0.0.1) — never transmits data off the local machine.
 */

export const DEFAULT_MCP_PORT = 17389;
export const MIN_MCP_PORT = 1024;
export const MAX_MCP_PORT = 65535;
export const MCP_HEARTBEAT_MS = 20000;
export const MCP_PROTOCOL_VERSION = '1.0.0';

export const MCP_STORAGE_KEYS = Object.freeze({
  enabled: 'mcpEnabled',
  port: 'mcpPort',
  token: 'mcpToken',
  vaultSubdir: 'mcpVaultSubdir',
});

export const MCP_STORAGE_DEFAULTS = Object.freeze({
  mcpEnabled: false,
  mcpPort: DEFAULT_MCP_PORT,
  mcpToken: '',
  mcpVaultSubdir: '',
});

/**
 * Validate and normalize an optional relative subdirectory inside the configured Vault root.
 * Prevents path traversal (..) and strips illegal filesystem characters.
 * @param {string} raw
 * @returns {{ subdir: string, error: string }}
 */
export function normalizeVaultSubdir(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return { subdir: '', error: '' };
  if (str.length > 120) return { subdir: '', error: 'too_long' };
  if (/^[\\/]/.test(str) || /^[a-zA-Z]:/.test(str)) {
    return { subdir: '', error: 'absolute' };
  }
  const segments = str.split(/[\\/]+/).filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..')) {
    return { subdir: '', error: 'traversal' };
  }
  const clean = segments
    .map((s) => s
      // eslint-disable-next-line no-control-regex -- Strip ASCII control characters from subdir segments
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[<>:"|?*]/g, '_')
      .trim())
    .filter(Boolean);
  return { subdir: clean.join('/'), error: '' };
}

/**
 * Validate and normalize a local TCP port (1024..65535).
 * @param {number|string} raw
 * @returns {{ port: number, error: string }}
 */
export function normalizeMcpPort(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return { port: DEFAULT_MCP_PORT, error: '' };
  if (!/^\d+$/.test(str)) return { port: DEFAULT_MCP_PORT, error: 'invalid' };
  const n = Number(str);
  if (!Number.isInteger(n) || n < MIN_MCP_PORT || n > MAX_MCP_PORT) {
    return { port: DEFAULT_MCP_PORT, error: 'range' };
  }
  return { port: n, error: '' };
}

/**
 * Strictly construct a loopback WebSocket URL. External hosts are impossible by construction.
 * @param {number|string} port
 * @returns {string}
 */
export function buildLoopbackWsUrl(port) {
  const { port: valid } = normalizeMcpPort(port);
  return `ws://127.0.0.1:${valid}`;
}

/**
 * Generate a 32-character hex pairing token using Web Crypto (browser or Node 19+).
 * @returns {string}
 */
export function generateMcpToken() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Build a ready-to-paste MCP server configuration snippet for Claude Code / Cursor / Claude Desktop.
 * @param {{ port?: number, token?: string, scriptPath?: string }} [opts]
 * @returns {string}
 */
export function buildMcpClientConfig({ port = DEFAULT_MCP_PORT, token = '', scriptPath = '/path/to/zhihu-md/mcp/bin.js' } = {}) {
  const { port: validPort } = normalizeMcpPort(port);
  const config = {
    mcpServers: {
      'zhihu-md': {
        command: 'node',
        args: [scriptPath],
        env: {
          ZHIHU_MD_PORT: String(validPort),
          ZHIHU_MD_TOKEN: token || '<PASTE_TOKEN_FROM_SETTINGS>',
        },
      },
    },
  };
  return JSON.stringify(config, null, 2);
}
