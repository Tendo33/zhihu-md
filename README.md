<div align="center">

<img src="docs/assets/hero.webp" alt="Zhihu to Markdown" width="100%" />

<br />

<h3>看到值得留下的知乎内容，一键存成干净的 Markdown，或者带着问题直接去问 AI。公式、代码和图片都在。</h3>

<p>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/chrome-web-store/v/heeilejdelmogpbnbbhdokgfabmhkenh?style=flat&label=Chrome%20Web%20Store&labelColor=0D1117&color=3B82F6&logo=googlechrome&logoColor=E5E7EB" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/badge/Chrome-121%2B-1F2937?style=flat&labelColor=0D1117&logo=googlechrome&logoColor=E5E7EB" alt="Chrome 121+" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-1F2937?style=flat&labelColor=0D1117" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1F2937?style=flat&labelColor=0D1117" alt="MIT License" /></a>
</p>

<p>
  <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
  <a href="#核心亮点">核心亮点</a> &nbsp;·&nbsp;
  <a href="#界面预览">界面预览</a> &nbsp;·&nbsp;
  <a href="#导出架构">导出架构</a> &nbsp;·&nbsp;
  <a href="#参考文档">参考文档</a>
</p>

<sub><strong>简体中文</strong> &nbsp;/&nbsp; <a href="README_en.md">English</a></sub>

<br />
<br />

<img src="docs/assets/showcase.webp" alt="Zhihu to Markdown Showcase" width="100%" />

<sub>知乎专栏页上的扩展弹窗与右下角悬浮球（截图中的文章为演示页，非真实知乎内容；界面随系统自动适配浅色与深色模式）</sub>

</div>

---

## 问 AI 时，粘贴出来是这样

在一篇知乎文章上点「讲清楚」，粘贴到 AI 里的内容（中间省略了）：

<!-- ask-sample -->
```text
用我能听懂的话把内容讲清楚，先说结论，再说理由。

---

# CS231n课程笔记翻译：线性分类笔记（中） ……
## 多类支持向量机损失 Multiclass Support Vector Machine Loss ……
$$\displaystyle L_i=\sum_{j\not=y_i}max(0,s_j-s_{y_i}+\Delta)$$ ……
## 实际考虑 ……
```
<!-- /ask-sample -->

公式、代码都在；去掉了哪些回答或小节，末尾会写明。

---

## 核心亮点

- **带着问题去问 AI** — 点一个现成的问题（「讲清楚」「哪里可能错」，问题页还有「分歧在哪」），或自己写一个，内容和问题就一起复制好，并打开你选的 AI 网站，粘贴就能问。问题页带上你取的全部回答，去掉的会写明，也能几个标签页一起比较。不需要 API Key，扩展不会替你发送。
- **覆盖九类知乎页面** — 支持专栏文章、单条回答、问题页、知乎想法、收藏夹、专栏目录/作者文章、首页推荐、关注动态与热榜。单篇输出带 YAML Front Matter 的 Markdown 文件，列表与热榜整理为结构化条目清单。
- **问题页与列表分页批量拉取** — 通过知乎接口继续向后补取未展开回答或收藏夹/专栏条目，默认 20 条，最高支持 1000 条（填更大数值按 1000 条算）；提前截断时自动写入 `truncated: true` 并在弹窗提示调整方式。不绕过登录或付费限制。
- **先看再存，只留需要的部分** — 弹窗里点「先看内容，挑回答」（文章页是「挑章节」），在新标签页看完整内容（公式、表格、图片都渲染好），取消勾选不要的回答、条目或小节，再复制或保存；字数实时更新。
- **收藏夹与专栏可暂停、可续传** — 导出前显示共多少条、这次导多少条，可当场修改；途中能暂停，断网或被限流时保留进度，恢复后接着取，图片也能一起存下。
- **收藏夹与专栏只导新增** — 打开弹窗「更多」里的「只导新增」后，再次导出会跳过之前导出过的条目，只保存新内容，并显示新增与跳过的条数；导出记录只存在本机。
- **输出定制与可选热评** — 支持自定义文件名模板（`{title}` / `{author}` / `{date}` / `{type}`）与 **标准 / Obsidian** 两套 YAML Front Matter 预设（实时预览）；单篇导出支持可选附带按热度排序的精选热评（默认关闭）。
- **Agent / MCP 本地桥接** — 内置零新增权限的本地 WebSocket 桥接（`ws://127.0.0.1:17389` + Pairing Token 鉴权），使用统一路由包 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp)（`npx -y to-md-mcp`，一条配置同时接管知乎/arXiv/期刊三插件，零 clone 接入），让 Claude Code、Cursor、Claude Desktop 直接复用浏览器登录态读取知乎内容或直存 Obsidian Vault。
- **排版、公式与图片保留** — 完整保留标题层级、列表、引用、LaTeX 公式（`$...$` / `$$...$$`）、代码块与语言标记、Markdown 表格、作者主页 `author_url`；开启「图片存到本地」后图片随正文保存，下载时打成 ZIP（图片目录默认 `images/`）。
- **直接存进笔记库** — 在设置里选一次笔记文件夹，之后点「保存到 …」就把 `.md` 和图片写进去，图片放在 `images/`。浏览器收回权限时，弹窗里点一下即可恢复。Firefox 等不支持直接写文件夹的浏览器可以填 Obsidian 库名，用「存入 Obsidian」新建笔记，图片改用 ZIP 下载。
- **一个主按钮，结果就在原位** — 弹窗打开就是这一页的笔记，点完按钮原地变成进度和结果；浅色/深色均满足 WCAG AA 对比度；无后端、无统计埋点，所有权限安装时一次授予。

### 支持的页面

| 页面 | URL 示例 | 输出形态 |
| --- | --- | --- |
| 专栏文章 | `https://zhuanlan.zhihu.com/p/...` | 单个 Markdown（或含图片 ZIP） |
| 单条回答 | `https://www.zhihu.com/question/.../answer/...` | 单个 Markdown（或含图片 ZIP） |
| 问题页 | `https://www.zhihu.com/question/...` | 多个回答按顺序分节（或含图片 ZIP） |
| 知乎想法 | `https://www.zhihu.com/pin/...` | 单个 Markdown（或含配图 ZIP） |
| 知乎收藏夹 | `https://www.zhihu.com/collection/...` | 收藏条目批量 Markdown |
| 专栏目录 / 作者文章 | `https://www.zhihu.com/column/...`、`/people/.../posts` | 文章列表批量 Markdown |
| 首页推荐 | `https://www.zhihu.com/` | 信息流条目清单 |
| 关注动态 | `https://www.zhihu.com/follow` | 信息流条目清单 |
| 热榜 | `https://www.zhihu.com/hot` | 排名、标题、链接、热度 |

不是爬虫：只处理你打开的知乎页面，以及用你当前的登录状态向知乎自己的接口补取的内容；不绕过登录或付费限制，默认不抓评论区。

---

## 快速开始

### 安装

- **Chrome**：从 [Chrome 应用商店](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) 安装，需要 Chrome 121 或更高版本。
- **Edge / Firefox**：计划中，尚未上架。
- **从源码构建加载**：

```bash
git clone https://github.com/Tendo33/zhihu-md.git
cd zhihu-md
npm install
npm run build
```

打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择生成的 `dist/` 目录。

### 使用方式

1. 打开任意支持的知乎页面。
2. 点击页面右下角的悬浮球，或点击工具栏图标后选择「导出 Markdown」。
3. 想直接粘贴进笔记或 AI 对话，选择「复制 Markdown」或右键悬浮球即可。

| 入口 | 说明 |
| --- | --- |
| **工具栏弹窗** | 显示页面类型、标题、作者；提供「导出 Markdown」「复制 Markdown」及最近导出列表 |
| **页面悬浮球** | 左键下载，右键复制；问题页、信息流、热榜等长导出优先推荐 |
| **快捷键** | 导出本页。默认 `Alt+Shift+K`（macOS 为 `Option+Shift+K`），以弹窗底栏显示的为准；可在 `chrome://extensions/shortcuts` 修改 |
| **右键菜单** | 「导出本页为 Markdown」「复制本页为 Markdown」；选中文字时「复制选中内容为 Markdown」；知乎链接上「导出链接指向的知乎页面为 Markdown」 |

> [!TIP]
> 弹窗触发的长导出（如问题页批量拉取）需要保持弹窗打开直到下载开始；使用页面右下角的**悬浮球**导出没有此限制。

---

## 界面预览

<div align="center">

<img src="docs/screenshots/ask.png" alt="预览页：选好问题后自动勾选要带的部分" width="820" />

<sub><strong>先看内容，再问 AI</strong> — 选一个问题，勾好要带的回答，再复制给 AI（演示内容，不来自真实用户）</sub>

<br />
<br />

<img src="docs/screenshots/page-entry.png" alt="页面右下角的悬浮球" width="820" />

<sub><strong>页面悬浮球</strong> — 可拖拽、靠边停靠，左键直接下载、右键一键复制，指到「问 AI」就能提问</sub>

<br />
<br />

<img src="docs/screenshots/markdown-output.png" alt="导出的 Markdown 文件" width="820" />

<sub><strong>导出产物</strong> — 保留 Front Matter、LaTeX 公式、代码块与表格</sub>

<br />
<br />

<img src="docs/screenshots/popup.png" alt="工具栏弹窗" width="360" />

<sub><strong>工具栏弹窗</strong> — 上半部分保存和复制，下半部分问 AI</sub>

<br />
<br />

<img src="docs/screenshots/settings.png" alt="设置页" width="760" />

<sub><strong>设置页</strong> — 选好笔记文件夹，之后一次点击就把正文和图片存进去</sub>

</div>

---

## 导出架构

一次导出从当前知乎页面到落盘 `.md` / `.zip` 或剪贴板，全程仅经过扩展内部的本地模块：

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#111827', 'primaryTextColor': '#F3F4F6', 'primaryBorderColor': '#374151', 'lineColor': '#6B7280', 'secondaryColor': '#1F2937', 'tertiaryColor': '#0D1117', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["知乎页面 (专栏 / 回答 / 问题 / 信息流 / 热榜)"] --> B["内容脚本识别页面类型"]
    B --> C{"页面类型"}
    C -->|专栏 / 单条回答| D["解析正文 DOM"]
    C -->|问题页| E["回答接口补充 (默认 20，上限 1000)"]
    C -->|信息流 / 热榜| F["整理条目清单"]
    D --> G["本地转 Markdown (Front Matter / 公式 / 代码 / 表格)"]
    E --> G
    F --> G
    G --> H{"输出方式"}
    H -->|下载并打包图片| I["抓取 zhimg.com 生成含 images/ 的 ZIP"]
    H -->|下载单文件| J["单个 .md 文件"]
    H -->|复制| K["写入系统剪贴板"]

    classDef surface fill:#111827,stroke:#374151,color:#F3F4F6,stroke-width:1.2px
    classDef accent fill:#3B82F6,stroke:#3B82F6,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,H,I,J,K surface
    class G accent
```

> [!IMPORTANT]
> **零服务器与隐私保证**：扩展没有自己的服务器，也没有统计或埋点。页面内容只在你的浏览器本地转换，不上传给开发者或第三方，仅访问知乎及（开启「图片存到本地」时的）知乎图床 `zhimg.com`。详见下方「隐私边界」与 [PRIVACY.md](./PRIVACY.md)。

---

### 从仓库内 `mcp/` 迁移

仓库自带的 `mcp/bin.js` 已删除，能力全部由 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) 提供，不需要再克隆仓库：

1. 把 AI 客户端配置里的 `"command": "node", "args": ["…/zhihu-md/mcp/bin.js"]` 换成 `"command": "npx", "args": ["-y", "to-md-mcp"]`。
2. 原来的 `ZHIHU_MD_PORT` / `ZHIHU_MD_TOKEN` 环境变量继续有效，扩展里的密钥不用改。
3. 工具名去掉了前缀：`zhihu_save_url` → `save_url`，`zhihu_read_url` → `read_url`，`zhihu_save_active_tab` → `save_active_tab`，`zhihu_batch_save` → `batch_save`，`zhihu_convert_html` → `convert_offline`（`html` 改叫 `content`，并加 `format: "zhihu_html"`），`zhihu_bridge_status` → `bridge_status`。

## 参考文档

### 隐私边界

- 扩展没有自己的服务器，没有统计或埋点。页面内容只在你的浏览器里转换，不上传给开发者或第三方；只访问知乎及其图片 CDN（`zhimg.com`，仅在打包图片时）。
- 设置存在 `chrome.storage.sync`，开启浏览器同步时会随你的浏览器账号同步，只有设置，不含页面内容；悬浮球位置和最近导出记录仅保存在本机 `chrome.storage.local`。
- 完整声明见 [PRIVACY.md](./PRIVACY.md)。

### 本地开发与构建

```bash
npm install
npm run build     # 输出未打包扩展到 dist/
npm run lint
npm test
npm run package   # build/zhihu-md-v<version>-chrome.zip 与 -firefox.zip，外加 SHA256SUMS.txt
```

工程文档：[文档总览](./docs/index.md) · [架构设计](./docs/architecture.md) · [导出链路](./docs/request-lifecycle.md) · [开发维护](./docs/development.md)。

<details>
<summary><strong>设置项与权限明细（Settings &amp; Permissions）</strong></summary>

#### 设置项

| 设置项 | 说明 | 默认 |
| --- | --- | --- |
| 悬浮球 | 是否显示页面右下角悬浮球 | 开启 |
| 最多导出条数 | 问题页和信息流的条数上限。最多 1000，填更大的数按 1000 算。0 表示上限内不限：问题页按页面显示的回答总数取，信息流滚到没有新卡片为止，都最多 1000 条；没下完时文首写 `truncated: true` | 20 |
| 笔记文件夹 | 选一次后，弹窗、悬浮球和快捷键都直接写入 `.md` 和图片 | 未选择 |
| 界面语言 | 跟随浏览器 / 中文 / English | 跟随浏览器 |
| 图片存到本地 | 存文件夹时一起保存图片，下载时打成 ZIP（图片目录默认 `images/`，可改名）；复制、信息流和热榜仍用在线图片 | 存文件夹时开启，下载时关闭 |

「恢复默认」只重置选项，不动笔记文件夹、Obsidian 库、配对密钥和导出记录。导出失败时可在弹窗里「复制诊断信息」，内容只有扩展版本、页面类型、错误码、路径和耗时。

设置保存在 `chrome.storage.sync`（开启浏览器同步时会随你的浏览器账号同步），悬浮球位置和最近导出记录保存在 `chrome.storage.local`。

#### 权限说明

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 读取你当前打开的知乎页面 |
| `clipboardWrite` | 你选择「复制」时把 Markdown 写入剪贴板 |
| `contextMenus` | 提供右键菜单入口 |
| `downloads` | 把 Markdown 或 ZIP 保存到本地 |
| `offscreen` | Chrome / Edge 下通过本地离屏页触发 Blob 下载，避免其他扩展覆盖导出文件名（变成 `下载.md`） |
| `storage` | 保存设置、悬浮球位置和最近导出记录 |
| `*.zhihu.com` | 在知乎页面运行；问题页批量导出时请求知乎回答接口 |
| `https://*.zhimg.com` | 知乎图片 CDN；开启「图片存到本地」时下载文中图片 |

所有权限都在安装或更新时一次授予，使用时不会再弹出确认或授权请求。

</details>

<details>
<summary><strong>常见问题（FAQ）</strong></summary>

**付费、折叠或未展开的内容能导出吗？**
取决于当前页面是否已显示。扩展不绕过任何限制。

**问题页为什么没有全部回答？**
受设置里「最多导出条数」限制（默认 20）。设为 0 时最多 1000 条；接口失败时只保留页面上已出现的回答。

**快捷键不起作用？**
到 `chrome://extensions/shortcuts` 检查 Zhihu to Markdown 是否已分配快捷键。

**知乎改版后导出出错？**
批量导出依赖页面结构，请提 Issue，附上页面类型和 URL。

更多排查见 [docs/troubleshooting.md](./docs/troubleshooting.md)。

</details>

---

## 「to Markdown」系列

三款扩展共享同一套界面语言与导出习惯，分别覆盖 arXiv 预印本、知乎与期刊论文全文：

| 扩展 | 适用场景 | 获取方式 |
| --- | --- | --- |
| [arXiv to Markdown](https://github.com/Tendo33/arxiv-md) | arXiv 论文（摘要页、PDF、HTML） | [Chrome 应用商店](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| **Zhihu to Markdown** | 知乎专栏文章、回答、问题、信息流、热榜 | [Chrome 应用商店](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC、PubMed、Springer、Nature、Frontiers、MDPI、PLOS、eLife 等 14 平台 | [Chrome 应用商店](https://chromewebstore.google.com/detail/journal-to-markdown/dkkgncllehhjdfhmelmlpgnpopmgaggo) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">更新日志</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">隐私声明</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
