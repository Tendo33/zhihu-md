# zhihu-md

Browser extension (Chrome/Edge MV3 + Firefox) that exports Zhihu articles, answers, questions, pins, collections, feeds, and the hot list into clean Markdown with LaTeX math and local image packaging.

## Architecture & Enforced Layer Boundaries

Import direction is strictly enforced by `eslint.config.js` (`no-restricted-imports`):

- `lib/` — Shared domain & infrastructure layer (`page-detector.js`, `export-options.js`, `locale.js`, `page-i18n.js`, `content-i18n.js`, `ball-text.js`, `failure-reason.js`, `failure-text.js`, `image-pack.js`, `sync-ledger.js`, `zip.js`, `safe-dom.js`, etc.) + byte-synced copies from `to-md-mcp/shared/`. Must **not** import `background/`, `content/`, `popup/`, `options/`, `welcome/`, or `offscreen/`.
- `background/` — Service worker / event page (`background.js`, `page-exporter.js`, `collection-job.js`, `collection-store.js`, `image-download.js`, `context-menu.js`, `mcp-bridge.js`). Imports only `lib/` and siblings.
- `content/` — Page injection, floating ball, Turndown rules, and per-page exporters (`content/modules/exporters/*`). Imports only `lib/` and siblings.
- `popup/`, `options/`, `welcome/`, `offscreen/` — Extension UI & offscreen entrypoints (`popup/main.js`, `popup/popup.js`, `popup/limit-row.js`, `options/options.js`; the shells are the shared `lib/popup-app.js` and `lib/settings-app.js`). Must **not** import `background/` or `content/`.

## Cross-Repo Contracts (Single Source of Truth)

- **Shared modules (`to-md-mcp/shared/`)**: Do **not** hand-edit copies of `mcp-protocol.js`, `mcp-connection.js`, `mcp-panel.js`, `folder-store.js`, `obsidian-uri.js`, `export-jobs.js`, `save-panel.js`, `recent-exports.js`, `toolbar.js`, `ui-dom.js`, `page-ui.js`, `popup-app.js`, `settings-app.js`, `preview-page.js`, `note-parts.js`, `note-ask.js`, `ask-box.js`, `ask-many.js`, `note-render.js`, `diagnostics.js`, `welcome.js`, `blob-download.js`, `offscreen-download.js`, `clipboard.js`, `sender-guards.js`, `fetch-timeout.js`, or the shared stylesheets (`ui.css`, `popup.css`, `settings.css`, `preview.css`, `welcome.css`) in `lib/`. Edit in `../to-md-mcp/shared/`, then run `npm run sync:shared` and `npm run check:parity` in `../to-md-mcp`. Per-extension identity lives only in `lib/mcp-identity.js`.
- **Offline conversion bundle**: `../to-md-mcp/scripts/cores/zhihu.js` imports `lib/page-detector.js`, `lib/export-options.js`, `content/modules/constants.js`, `content/modules/turndown-rules.js`, and `content/modules/zhihu-dom.js`. After changing those, run `npm run build:cores` and `npm run check:parity` in `../to-md-mcp`.
- **MCP RPC (`17389`)**: `export_url`, `export_active_tab`, `get_active_tab_info` (`background/mcp-bridge.js`).

## Commands

```bash
npm run lint                  # ESLint (including layer boundary checks)
npm run build                 # Chrome/Edge esbuild bundle -> dist/
npm run build:firefox         # Firefox esbuild bundle -> dist-firefox/
npm run verify:dist:chrome    # Verify Chrome manifest, permissions & assets
npm run verify:dist:firefox   # Verify Firefox manifest, permissions & assets
npm test                      # Parallel Node test runner (scripts/run-tests.js)
npm run check:keys            # Verify no literal API keys or tokens
```
