# 架构总览

## 模块分层与依赖约束

仓库由 1 个共享基础层（`lib/`）与 6 个彼此隔离的运行入口层组成，单向依赖由 `eslint.config.js`（`no-restricted-imports` + `no-unused-vars: error`）与 `scripts/test-architecture-boundaries.js`（基于 `espree` AST）强制执行：

```text
                        lib/ (共享基础层 + to-md-mcp/shared 同步模块)
                                     ↑
  ┌───────────┬───────────┬──────────┼──────────┬───────────┐
popup/    options/    welcome/   content/   background/  offscreen/
```

1. **共享基础层 `lib/`**：
   - `settings.js`：`chrome.storage.sync` 设置默认值、可重置键集合与统一读取入口（`DEFAULT_SYNC_SETTINGS`、`RESETTABLE_SYNC_KEYS`、`loadSyncSettings`、`loadExportSettings`）
   - `export-options.js`：文件名模板、Front Matter（含权威 `yamlQuote`）、主题与导出参数归一化
   - `page-detector.js`、`locale.js`、`page-i18n.js`、`content-i18n.js`、`ball-text.js`、`failure-reason.js`、`failure-text.js`、`image-pack.js`、`sync-ledger.js`、`zip.js`、`safe-dom.js`
   - 从 `to-md-mcp/shared/` 字节同步的跨端共享模块（`mcp-protocol.js`、`mcp-connection.js`、`mcp-panel.js`、`folder-store.js`、`obsidian-uri.js`、`export-jobs.js`、`cancel.js`、`remedy.js`、`save-panel.js`、`recent-exports.js`、`popup-app.js`、`settings-app.js`、`preview-page.js`、`page-ui.js`、`ui-dom.js`、`toolbar.js`、`diagnostics.js`、`welcome.js`、`blob-download.js`、`offscreen-download.js`、`clipboard.js`、`sender-guards.js`、`ui.css`、`popup.css`、`settings.css`、`preview.css`、`welcome.css`）
2. **前台交互层 `popup/`、`options/`、`welcome/`**：
   - `popup/popup.js`：页面检测、任务状态协调与主导出触发
   - `popup/main.js`：入口，交给共用的 `lib/popup-app.js`
   - `popup/limit-row.js`：条数设置；`popup/popup-text.js`：知乎自己的文案
   - `options/options.js`：设置页（同步设置读写基于 `lib/settings.js`，骨架是共用的 `lib/settings-app.js`）
3. **内容抓取层 `content/`**：
   - `content/content.js`：注入调度、消息监听与悬浮球挂载恢复
   - `content/modules/exporters/`：`article.js`、`question.js`、`pin.js`、`collection.js`、`feed.js`、`hot.js`（全部通过 `lib/settings.js` 的 `loadExportSettings` 读取配置，AST 守卫禁止直接调用 `chrome.storage.sync.get`）
   - `content/modules/zhihu-dom.js`、`turndown-rules.js`、`floating-ball.js`
4. **后台与离屏层 `background/`、`offscreen/`**：
   - `background/background.js`、`page-exporter.js`、`collection-job.js`、`image-download.js`、`context-menu.js`、`mcp-bridge.js`
   - `offscreen/offscreen.js`：Chromium 离屏 `<a download>` 下载桥接

## 持久化数据

### `chrome.storage.sync`（权威默认项定义在 `lib/settings.js`）

- 界面与交互：`showFloatingBall`、`themePreference`、`language`
- 导出与格式：`maxAnswerCount`、`minVoteCount`、`downloadImages`、`imageDir`、`filenameTemplate`、`frontMatterStyle`、`customTags`、`includeComments`、`maxComments`、`splitCollectionExport`、`incrementalSync`
- Obsidian 目标：`obsidianVault`、`obsidianFolder`

### `chrome.storage.local`

- 悬浮球位置：`floatingBallPosition`
- MCP 连接配置（设备本机）：`mcpEnabled`、`mcpPort`、`mcpToken`、`mcpVaultSubdir`
- 后台导出任务、最近导出记录与增量同步账本
