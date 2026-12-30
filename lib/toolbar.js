/**
 * What the toolbar icon and the right-click menu say, the same in every to-Markdown extension.
 * Each state has its own sign, so the badge still reads without colour.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
export const BADGE = {
  running: { text: '…', color: '#3f4550', textColor: '#ffffff' },
  success: { text: '✓', color: '#1d6b3f', textColor: '#ffffff' },
  warning: { text: '!', color: '#f3b33d', textColor: '#2b1b00' },
  error: { text: '×', color: '#a8261c', textColor: '#ffffff' },
};

/** `state` is a key of BADGE; anything else clears the badge. Never throws: the tab may be gone */
export async function paintBadge(action, tabId, state) {
  if (!action) return;
  const badge = BADGE[state];
  const at = tabId == null ? {} : { tabId };
  try {
    if (badge) {
      await action.setBadgeBackgroundColor({ ...at, color: badge.color });
      await action.setBadgeTextColor?.({ ...at, color: badge.textColor });
    }
    await action.setBadgeText({ ...at, text: badge ? badge.text : '' });
  } catch { /* the tab was closed */ }
}

/** The keys now set for a command, '' when there are none */
export async function shortcutOf(commands, name) {
  try { return (await commands.getAll()).find((c) => c.name === name)?.shortcut || ''; } catch { return ''; }
}

export function withShortcut(title, shortcut) {
  if (!shortcut) return title;
  return /[\u4e00-\u9fff]/.test(title) ? `${title}（${shortcut}）` : `${title} (${shortcut})`;
}
