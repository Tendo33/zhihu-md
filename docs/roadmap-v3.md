# 「to Markdown」系列 v3.x 后续迭代规划路线图

> 适用仓库：**`Tendo33/zhihu-md`** · **`Tendo33/arxiv-md`** · **`Tendo33/journal-md`**  
> 基线提交（2026-12-06）：
> - `zhihu-md` @ `0afe5eb`（MCP 默认端口 `17389`）
> - `arxiv-md` @ `05bdeb3`（MCP 默认端口 `17390`）
> - `journal-md` @ `6d0a1ad`（MCP 默认端口 `17391`）

---

## 一、已完成基线（v3.0）

三款扩展均已完成以下核心升级（**零新增浏览器权限**，全部单测 / ESLint / Chrome & Firefox 双端构建通过）：

- **v3 现代化视觉（Linear / Raycast 风格）**：独立 `ui-v3.css` 设计系统（浅/深色 WCAG AA 校验通过）、重构 Popup（新增 MCP 状态胶囊）、236px 双栏侧边设置页（带实时文件名与 Front Matter 预览）、页内悬浮球/按钮精修。
- **输出定制**：自定义文件名模板（`{title}` / `{author}` / `{date}` / `{id}` / `{doi}` / `{journal}` / `{type}`）+ **Standard / Obsidian** 两套 YAML Front Matter 预设 + 自定义标签。
- **知乎专项扩展**：新增想法 `/pin`、收藏夹 `/collection`、专栏目录 `/column` & `/people/*/posts` 导出器，以及可选精选热评附带。
- **本地 MCP 桥接与服务**：零依赖 RFC 6455 回环 WebSocket（`127.0.0.1` + 32 位 Hex Pairing Token 鉴权）+ 独立 Node.js MCP Server（各 4 个标准 MCP Tools，含离线转换工具）。

---

## 二、后续迭代总览

```mermaid
flowchart LR
    P1["Phase 1\n三端视觉与交互 100% 对齐"] --> P2["Phase 2\n高价值核心新功能"]
    P2 --> P3["Phase 3\n分发推广与工程自动化"]

    P1 -.-> A1["ui-v3.css 字节同源\nPopup 368px / 快捷胶囊 / 最近导出\n主题与语言手动切换\nv3 商店截图重拍"]
    P2 -.-> A2["Bridge 直写 Obsidian Vault\n统一聚合 to-md-mcp 路由\n批量导出与按篇拆分\nJournal BibTeX / Zotero"]
    P3 -.-> A3["npm 发布 npx 一键启动 MCP\n三仓库 Token 同步检查\nChrome/Firefox 发版升级"]
```

---

## 三、Phase 1：三端前端视觉与操作 100% 拉齐（高优先 · 低风险）

目标：消除三仓库在细节上的轻微漂移，确保从任何一款切换到另一款都拥有**完全一致的肌肉记忆与像素级视觉统一**。

### 1.1 `ui-v3.css` 三仓库字节同源化
- **现状问题**：三仓库的 `ui-v3.css` 存在小幅分叉（`arxiv-md` 的 `--focus: #2563eb` / `--shadow-3`；`journal-md` 的深色 `--brand-on: #041d1c` / `.hidden, [hidden]`）。
- **改造内容**：
  - 合并吸收三方最优项，形成一份统一的权威 `ui-v3.css`（保留 `:root` 默认 arXiv 绯红、`[data-brand="zhihu"]` 电光蓝、`[data-brand="journal"]` 青绿三套品牌覆盖）。
  - 同步写入三仓库：`zhihu-md/lib/ui-v3.css`、`arxiv-md/src/ui/shared/ui-v3.css`、`journal-md/src/ui/shared/ui-v3.css`。
  - 在测试脚本中校验关键 Token 对比度（全部文本 ≥ 4.5:1、控件轨道与焦点环 ≥ 3.0:1）。

### 1.2 Popup 尺寸、快捷选项胶囊与「最近导出」三端拉齐
- **弹窗宽度统一**：将 `arxiv-md` 的 Popup 宽度从 `360px`（`min-width: 360px`）对齐到 `368px`（`min-width: 320px`），与 `zhihu-md` / `journal-md` 保持完全一致。
- **快捷选项胶囊（Quick Bar）补齐**：
  - `zhihu-md`：已有「打包图片」「附带热评」，可增加「Obsidian 格式」快捷切换。
  - `journal-md`：新增「图片打包 ZIP」「Obsidian 格式」两个快捷胶囊。
  - `arxiv-md`：新增「Obsidian 格式」「优先 HTML / PDF」快捷胶囊。
- **最近导出列表补齐**：
  - 为 `journal-md` Popup 增加与 `zhihu-md` 相同的最近 3 条导出记录 +「在文件夹中显示」快捷按钮。
  - 为 `arxiv-md` Popup 补充单篇 HTML 导出的最近记录入口（与 PDF 任务列表共存或合并展示）。

### 1.3 主题与语言手动切换
- **主题偏好（三仓库统一）**：在设置页「页面与交互」增加分段控件：**跟随系统 / 浅色 / 深色**（写入 `chrome.storage.sync`，渲染时给 `<html>` 设置 `data-theme="light|dark"` 或移除属性），Popup 与设置页实时同步生效。
- **界面语言切换**：将 `arxiv-md` 已有的手动语言切换（自动 / 中文 / English）同步至 `zhihu-md` 与 `journal-md` 设置页。

### 1.4 自动重拍 v3 高清文档与商店截图
- 使用 Playwright 自动化脚本为三个仓库重新生成浅色 / 深色模式下的：
  - `hero-light.png` / `hero-dark.png`
  - `popup.png`（含 MCP 状态胶囊与快捷选项）
  - `settings.png`（双栏工作区 + 实时预览 + MCP 配置页）
  - `page-entry.png`（v3 悬浮球 / 页内按钮）

> **Phase 1 验收标准**：三份 `ui-v3.css` 字节完全一致；三款扩展 Popup 宽度均为 `368px` 且均有快捷开关胶囊；三款设置页均支持手动切换浅/深色主题；所有新旧测试与双端构建全绿。

---

## 四、Phase 2：高价值核心新功能（高优先 · 高回报）

### 2.1 通过本地 Bridge 直接写入 Obsidian Vault / 指定本地目录（告别 ZIP 解压）
> [!TIP]
> 这是对个人知识库用户（Obsidian / Logseq / Notion 本地同步）体感提升最大的功能，且**完全复用现有的零权限本地 WebSocket Bridge**。

- **痛点**：浏览器受限于 `chrome.downloads` 沙箱，只能存到默认下载目录，且含图片必须打包为 `.zip`，用户每次都要手动解压并拖进笔记库。
- **设计方案**：
  - 在本机 `mcp/bin.js`（可作为轻量常驻守护进程或由 Agent 启动）增加配置项 `ZHIHU_MD_DEFAULT_DIR` / `default_output_dir`（或在设置页绑定本机允许写入的目录白名单）。
  - 扩展 Popup 与悬浮球检测到本机 Bridge 已连接时，自动提供 **「直存知识库」** 模式（或一键按钮）：
    - 点击保存 → 扩展将 Markdown + `images` base64 经 `ws://127.0.0.1` 发给本机 Bridge → `file-writer.js` 直接落盘 `*.md` 与未压缩 `images/` 到 Vault 指定子目录（如 `Inbox/Zhihu/`、`Papers/arXiv/`、`Papers/Journal/`）！
  - **安全边界**：本机服务端只允许写入用户预先配置在环境变量/配置文件里的白名单目录，杜绝任意路径写入风险。

### 2.2 统一聚合 MCP Server（`to-md-mcp` 超级路由层）
- **痛点**：当前三个仓库各有一个 `mcp/bin.js`（端口 `17389` / `17390` / `17391`），用户在 Claude Code / Cursor 中需要维护 3 段 MCP 配置。
- **设计方案**：新建统一聚合入口（可独立仓库 `Tendo33/to-md-mcp` 或放在工作区根目录）：
  ```mermaid
  flowchart LR
      Agent["AI Agent\n(Claude Code / Cursor)"] -->|"单一 MCP 配置"| Router["to-md-mcp\n统一路由服务"]
      Router -->|"*.zhihu.com\nws://127.0.0.1:17389"| Z["zhihu-md 扩展"]
      Router -->|"arxiv.org / ar5iv\nws://127.0.0.1:17390"| A["arxiv-md 扩展"]
      Router -->|"Nature / PMC / PubMed / Springer...\nws://127.0.0.1:17391"| J["journal-md 扩展"]
  ```
  - 暴露极简的 4 个统一工具，Agent 无需关心底层是哪个扩展：
    - `save_url(url, output_dir, ...)`：按域名自动路由到对应扩展抓取并落盘
    - `read_url(url, ...)`：按域名自动路由并返回 Markdown
    - `save_active_tab(output_dir, ...)`：自动询问已连接扩展当前激活标签页，命中即导出
    - `bridge_status()`：一眼查看三个扩展哪个在线、版本号及支持能力

### 2.3 批量导出与拆分导出能力
- **`zhihu-md`**：
  - 收藏夹（`/collection/*`）与专栏目录（`/column/*`）新增 **「按篇拆分导出」**：将每篇内容保存为独立 `.md` 文件（浏览器模式打包成多文件 ZIP，Bridge 模式直接写入同名子文件夹）。
  - 问题页新增 **「最低赞同数过滤」** 选项（例如仅导出 ≥ 500 赞的高赞回答），避免长问题被低质水帖淹没。
- **`arxiv-md`**：
  - 支持在 arXiv 列表页（`/list/*`）与搜索页（`/search/*`）注入批量勾选条，一键队列导出多篇论文。
  - MCP 新增 `arxiv_batch_save(ids[], output_dir, ...)` 批量保存工具。
- **`journal-md`**：
  - 支持在 PubMed / Europe PMC 搜索结果页批量导出多篇文献。
  - MCP 新增 `journal_batch_save(dois[], output_dir, ...)` 按 DOI 列表批量拉取并保存 OA 全文。

### 2.4 学术工作流增强（`journal-md` BibTeX + Zotero Citekey）
- **`journal-md` 补齐 BibTeX**：基于已有 JATS / CrossRef / DOI 元数据生成标准 `@article{...}` BibTeX 块，支持弹窗一键「复制 BibTeX」及在 Markdown 末尾可选附带 `## BibTeX` 代码块（与 `arxiv-md` 能力对齐）。
- **Zotero / 学术命名占位符**：为 `arxiv-md` 和 `journal-md` 的文件名模板新增 `{citekey}`（如 `vaswani2017attention`）与 `{year}`，无缝对接 Zotero + Obsidian 文献管理流。

### 2.5 导出前轻量预览与局部裁剪（可选进阶）
- 利用 Chrome Side Panel（或弹窗内预览抽屉），支持导出前查看章节大纲并勾选跳过不需要的章节（如参考文献、致谢、知乎附录），以及查看预估字数 / Token 数（方便喂给 LLM 上下文）。

---

## 五、Phase 3：工程自动化、npm 分发与正式发版

### 3.1 npm 一键分发 MCP Server
- 将 `zhihu-md-mcp`、`arxiv-md-mcp`、`journal-md-mcp`（或聚合包 `to-md-mcp`）发布到 npm，支持零克隆接入：
  ```json
  {
    "mcpServers": {
      "to-md": {
        "command": "npx",
        "args": ["-y", "to-md-mcp"],
        "env": { "TO_MD_TOKEN": "..." }
      }
    }
  }
  ```
- 提供 `npx to-md-mcp init` 交互式引导命令：自动生成 Token、写入 `~/.to-md-mcp.json` 并输出 Claude Code / Cursor 配置片段。

### 3.2 跨仓库一致性防漂移脚本
- 添加轻量检查脚本（可在 CI 中运行）：
  - 校验三仓库 `ui-v3.css` 哈希完全一致；
  - 校验三仓库 `mcp/ws-frame.js` 协议实现同步；
  - 校验三仓库均维持 **零新增高危权限** 与 `check-no-keys` 通过。

### 3.3 发版准备清单（v1.5.0 / v2.0.0）
- [ ] 更新三仓库 `CHANGELOG.md`、`README_en.md`、`PRIVACY.md`（补充说明可选的本机 `127.0.0.1` 回环 MCP 桥接默认关闭且数据永不出本机）
- [ ] 同步版本号：`package.json` + `manifest.src.json` / `src/manifest.json`
- [ ] 更新三仓库 `docs/store/` 商店描述文案与新版 v3 截图
- [ ] 运行 `npm run package` 生成 Chrome / Firefox 双端 ZIP 与 `SHA256SUMS.txt`
- [ ] 推送分支 / 创建 PR 并打 `v*` Release Tag

---

## 六、推荐执行优先级

| 顺序 | 任务 | 预计工作量 | 收益 |
| :---: | :--- | :---: | :--- |
| **1** | Phase 1.1–1.3：三端 `ui-v3.css` 字节同源 + 368px 弹窗/快捷胶囊/主题切换完全对齐 | 小–中 | 消除跨插件割裂感，打牢设计底座 |
| **2** | Phase 2.1：Bridge 直写 Obsidian Vault / 本地目录 | 中 | 解决日常手动解 ZIP 的最大痛点 |
| **3** | Phase 2.2：统一聚合 `to-md-mcp`（1 个配置管 3 个插件） | 中 | Agent 接入成本降到最低 |
| **4** | Phase 2.3–2.4：批量导出/按篇拆分 + Journal BibTeX + Zotero `{citekey}` | 中 | 深度研究与知识库构建闭环 |
| **5** | Phase 1.4 + Phase 3：重拍 v3 截图 + npm 发布 + 双商店发版 | 小–中 | 开源与商店分发转化率最大化 |
