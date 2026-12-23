/**
 * Single Source of Truth for zhihu-md sync settings (`chrome.storage.sync`).
 * Centralizes schema defaults, safe callback/Promise reads (for both browser MV3 and Node test mocks),
 * and normalized export-option loading shared across exporters, popup, options, and welcome pages.
 */
import { DEFAULT_EXPORT_OPTIONS, DEFAULT_THEME_PREFERENCE } from './export-options.js';
import { DEFAULT_IMAGE_DIR, normalizeImageDir } from './image-pack.js';
import { LANGUAGE_KEY } from './locale.js';

export const DEFAULT_MAX_ANSWER_COUNT = 20;

export const DEFAULT_SYNC_SETTINGS = Object.freeze({
  ...DEFAULT_EXPORT_OPTIONS,
  downloadImages: null,
  showFloatingBall: true,
  themePreference: DEFAULT_THEME_PREFERENCE,
  maxAnswerCount: DEFAULT_MAX_ANSWER_COUNT,
  imageDir: DEFAULT_IMAGE_DIR,
  obsidianVault: '',
  obsidianFolder: '',
  [LANGUAGE_KEY]: 'auto',
});

/** Keys cleared by the Options page "Reset to defaults" button (preserves save destination & MCP pairing). */
export const RESETTABLE_SYNC_KEYS = Object.freeze([
  'showFloatingBall',
  'themePreference',
  'maxAnswerCount',
  'imageDir',
  LANGUAGE_KEY,
  ...Object.keys(DEFAULT_EXPORT_OPTIONS),
]);

/**
 * Read from chrome.storage.sync supporting both callback-based mocks and Promise-returning MV3 APIs.
 * Falls back cleanly to defaults when running in Node tests or when storage is unavailable.
 */
export async function loadSyncSettings(defaults = DEFAULT_SYNC_SETTINGS, area = globalThis.chrome?.storage?.sync) {
  const isKeyQuery = Array.isArray(defaults) || typeof defaults === 'string' || defaults == null;
  if (!area || typeof area.get !== 'function') {
    return isKeyQuery ? {} : { ...defaults };
  }
  try {
    const result = await new Promise((resolve) => {
      let settled = false;
      const done = (value) => {
        void globalThis.chrome?.runtime?.lastError;
        if (settled) return;
        settled = true;
        resolve(value || {});
      };
      const maybePromise = area.get(defaults, done);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(done, () => done({}));
      }
    });
    return isKeyQuery ? result : { ...defaults, ...result };
  } catch {
    return isKeyQuery ? {} : { ...defaults };
  }
}

/**
 * Load export & image settings for content-script exporters with optional per-call overrides.
 * Ignores undefined override fields (and null maxAnswerCount) so stored preferences are never clobbered.
 */
export async function loadExportSettings(overrides = {}, area = globalThis.chrome?.storage?.sync) {
  const base = {
    ...DEFAULT_EXPORT_OPTIONS,
    maxAnswerCount: DEFAULT_MAX_ANSWER_COUNT,
    imageDir: DEFAULT_IMAGE_DIR,
  };
  const stored = await loadSyncSettings(base, area);
  const cleanOverrides = {};
  if (overrides && typeof overrides === 'object') {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) continue;
      if (key === 'maxAnswerCount' && value === null) continue;
      if (key === 'imageDir' && !value) continue;
      cleanOverrides[key] = value;
    }
  }
  const merged = { ...base, ...stored, ...cleanOverrides };
  merged.imageDir = normalizeImageDir(merged.imageDir).dir;
  return merged;
}
