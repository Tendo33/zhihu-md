/**
 * Hand a note to Obsidian without any local service, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The Markdown goes through the clipboard and `obsidian://new?…&clipboard`, not a content= parameter:
 * a whole paper is far longer than a URL may be.
 */
import { safeSegment } from './folder-store.js';

/** Vault-relative folder without empty, "." or ".." segments */
export function normalizeObsidianFolder(folder) {
  return String(folder ?? '').split(/[\\/]+/).map((seg) => safeSegment(seg)).filter(Boolean).join('/');
}

export function obsidianNoteName(filename, fallback = 'note') {
  return safeSegment(String(filename ?? '').replace(/\.md$/i, ''), fallback);
}

/**
 * @param {{ vault: string, folder?: string, filename?: string }} target
 * @returns {{ uri: string, path: string } | null} null when no vault name is set
 */
export function buildObsidianNewUri({ vault, folder = '', filename = '' }) {
  const name = String(vault ?? '').trim();
  if (!name) return null;
  const path = [normalizeObsidianFolder(folder), obsidianNoteName(filename)].filter(Boolean).join('/');
  return {
    uri: `obsidian://new?vault=${encodeURIComponent(name)}&file=${encodeURIComponent(path)}&clipboard`,
    path,
  };
}
