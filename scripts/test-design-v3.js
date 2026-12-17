/**
 * v3 Design System verification (Linear / Raycast refined utility aesthetic).
 * Mathematically verifies WCAG AA contrast (>= 4.5:1 text, >= 3:1 controls) for both Light & Dark,
 * checks v3 layout structure for Popup & 2-column Options, and checks MCP UI hooks.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseTokens, ratio, resolve } from './contrast.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ui = read('lib/ui-v3.css');
const popHtml = read('popup/popup.html');
const popCss = read('popup/popup.css');
const optHtml = read('options/options.html');
const optCss = read('options/options.css');
const contentCss = read('content/content.css');

// 1. HTML links ui-v3.css cleanly (no legacy ui-v2.css or series.css)
assert.match(popHtml, /href="\.\.\/lib\/ui-v3\.css"/);
assert.doesNotMatch(popHtml, /ui-v2\.css|series\.css/);
assert.match(optHtml, /href="\.\.\/lib\/ui-v3\.css"/);
assert.doesNotMatch(optHtml, /ui-v2\.css|series\.css/);

// 2. Popup v3 structure: MCP live indicator pill, quick toggle chips, actions
assert.match(popHtml, /id="mcp-pill"/);
assert.match(popHtml, /id="quick-images"/);
assert.match(popHtml, /id="quick-comments"/);
assert.match(popCss, /\.mcp-pill\[data-state="connected"\]/);
assert.match(popCss, /\.chip-toggle\[aria-pressed="true"\]/);

// 3. Options v3 structure: 2-column sidebar workspace + 4 panels + live previews + MCP config
assert.match(optHtml, /class="opt-sidebar"/);
assert.match(optHtml, /data-tab="general"/);
assert.match(optHtml, /data-tab="export"/);
assert.match(optHtml, /data-tab="mcp"/);
assert.match(optHtml, /data-tab="about"/);
assert.match(optHtml, /id="filename-preview"/);
assert.match(optHtml, /id="frontmatter-preview"/);
assert.match(optHtml, /id="mcp-config-json"/);
assert.match(optCss, /grid-template-columns:\s*236px 1fr/);

// 4. WCAG AA contrast verification for Light & Dark themes (Zhihu brand)
const pick = (sel) => parseTokens(ui, (s) => s === sel);
const light = { ...pick(':root'), ...pick('[data-brand="zhihu"]') };
const dark = { ...light, ...pick('[data-theme="dark"]'), ...pick('[data-theme="dark"][data-brand="zhihu"]') };

const textPairs = [
  ['--text', '--surface'],
  ['--text-2', '--surface'],
  ['--text', '--surface-2'],
  ['--text-2', '--surface-2'],
  ['--brand-on', '--brand'],
  ['--brand-text', '--surface'],
  ['--success', '--success-bg'],
  ['--warning', '--warning-bg'],
  ['--danger', '--danger-bg'],
  ['--info', '--info-bg'],
];

for (const [mode, tokens] of [['light', light], ['dark', dark]]) {
  for (const [fg, bg] of textPairs) {
    const r = ratio(resolve(`var(${fg})`, tokens), resolve(`var(${bg})`, tokens));
    assert.ok(r >= 4.5, `ui-v3 ${mode} ${fg} on ${bg}: ${r.toFixed(2)} < 4.5`);
  }
  // Switch off track non-text contrast >= 3:1 against surface
  const sw = ratio(resolve('var(--text-disabled)', tokens), resolve('var(--surface)', tokens));
  assert.ok(sw >= 3.0, `ui-v3 ${mode} switch-off track/surface: ${sw.toFixed(2)} < 3.0`);
}

// 5. Floating ball v3 dark-mode high-contrast cobalt button + white glyph >= 4.5 (Shadow DOM)
const ballDark = parseTokens(contentCss, (s) => s.includes(':host([data-theme="dark"]) #zhihu-md-floating-ball'));
const ballFgRatio = ratio(resolve('var(--ball-fg)', ballDark), resolve('var(--ball-bg)', ballDark));
assert.ok(ballFgRatio >= 4.5, `floating ball dark contrast ${ballFgRatio.toFixed(2)} < 4.5`);

console.log(`design-v3 tests passed (light ${textPairs.length} pairs >= 4.5, dark ${textPairs.length} pairs >= 4.5, ball dark ${ballFgRatio.toFixed(2)}:1)`);
