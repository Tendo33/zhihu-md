<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
  <img alt="Zhihu to Markdown" src="docs/assets/hero-light.svg" width="100%">
</picture>

<br/>

<p><strong>把知乎专栏文章、回答、问题、信息流和热榜一键保存为干净的 Markdown。</strong></p>

<p>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/chrome-web-store/v/heeilejdelmogpbnbbhdokgfabmhkenh?style=flat-square&label=Chrome%20Web%20Store&labelColor=18181B&color=2563EB&logo=googlechrome&logoColor=E4E4E7" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/badge/Chrome-121%2B-27272A?style=flat-square&labelColor=18181B&logo=googlechrome&logoColor=E4E4E7" alt="Chrome 121+" /></a>
  <a href="manifest.src.json"><img src="https://img.shields.io/badge/Manifest-V3-27272A?style=flat-square&labelColor=18181B" alt="Manifest V3" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-27272A?style=flat-square&labelColor=18181B" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-27272A?style=flat-square&labelColor=18181B" alt="MIT License" /></a>
</p>

<p>
  <a href="#快速开始">快速开始</a> &nbsp;&middot;&nbsp;
  <a href="#核心能力">核心能力</a> &nbsp;&middot;&nbsp;
  <a href="#界面预览">界面预览</a> &nbsp;&middot;&nbsp;
  <a href="#导出架构">导出架构</a> &nbsp;&middot;&nbsp;
  <a href="#参考文档">参考文档</a>
</p>

<sub><strong>简体中文</strong> &nbsp;·&nbsp; <a href="README_en.md">English</a></sub>

</div>

> [!NOTE]
> **「to Markdown」系列**：[arXiv to Markdown](https://github.com/Tendo33/arxiv-md) · **Zhihu to Markdown** · [Journal to Markdown](https://github.com/Tendo33/journal-md) — 三款扩展共享同一套界面与导出习惯，分别覆盖 arXiv 预印本、知乎与期刊论文全文。

---

## 界面预览

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/hero-light.png">
  <img src="docs/screenshots/hero-light.png" width="860" alt="知乎专栏页上的扩展弹窗">
</picture>

<sub>知乎专栏页上的扩展弹窗与页面悬浮球（截图中的文章为演示页，非真实知乎内容）</sub>

</div>

<br/>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/page-entry.png" alt="页面右下角的悬浮球" />
      <br/>
      <sub><strong>页面悬浮球</strong> — 可拖拽、靠边停靠，左键下载、右键复制</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/markdown-output.png" alt="导出的 Markdown 文件" />
      <br/>
      <sub><strong>导出产物</strong> — 保留 Front Matter、公式、代码块与表格</sub>
    </td>
  </tr>
</table>

---

## 核心能力

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 · 覆盖六类知乎页面</h3>
      支持专栏文章、单条回答、问题页、首页推荐、关注动态与热榜。单篇输出带 YAML Front Matter 的 Markdown 文件，信息流与热榜整理为结构化条目清单。
    </td>
    <td width="50%" valign="top">
      <h3>02 · 问题页分页批量拉取</h3>
      通过知乎回答接口继续向后补取未展开回答，默认 20 条，最高支持 1000 条（填更大数值按 1000 条算）；提前截断时自动写入 <code>truncated: true</code> 并在弹窗提示调整方式。不绕过登录或付费限制，默认不抓评论区。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>03 · 排版、公式与作者信息保留</h3>
      完整保留标题层级、列表、引用；数学公式转为 <code>$...$</code> / <code>$$...$$</code>；代码块保留并尝试识别语言；表格转为 Markdown 表格；链接卡片降级为普通链接；非匿名作者写入 <code>author_url</code> 或主页链接。
    </td>
    <td width="50%" valign="top">
      <h3>04 · 可选本地图片 ZIP 打包</h3>
      开启「下载图片到本地」后，专栏、回答与问题页的下载导出自动打包为含图片目录的 ZIP（默认 <code>images/</code>，可在设置里自定义目录名），离线归档不再怕外链失效。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>05 · 悬浮球、剪贴板与最近导出</h3>
      页面右下角提供可拖拽、记忆位置的悬浮球（支持关闭）；弹窗、悬浮球右键与右键菜单均支持一键复制 Markdown 或仅复制选中内容；弹窗记录最近导出，支持一键在文件夹中定位文件。
    </td>
    <td width="50%" valign="top">
      <h3>06 · 本地转换与零运行时弹窗</h3>
      无后端、无统计埋点，所有转换均在浏览器本地完成；所有权限在安装或更新时一次授予，日常使用不再弹出二次确认或授权窗口，原生适配浅色与深色模式。
    </td>
  </tr>
</table>

### 支持的页面

| 页面 | URL 示例 | 输出形态 |
| --- | --- | --- |
| 专栏文章 | `https://zhuanlan.zhihu.com/p/...` | 单个 Markdown（或含图片 ZIP） |
| 单条回答 | `https://www.zhihu.com/question/.../answer/...` | 单个 Markdown（或含图片 ZIP） |
| 问题页 | `https://www.zhihu.com/question/...` | 多个回答按顺序分节（或含图片 ZIP） |
| 首页推荐 | `https://www.zhihu.com/` | 信息流条目清单 |
| 关注动态 | `https://www.zhihu.com/follow` | 信息流条目清单 |
| 热榜 | `https://www.zhihu.com/hot` | 排名、标题、链接、热度 |

不是爬虫：只处理你打开的知乎页面，以及用你当前的登录状态向知乎自己的接口补取的、页面上还没显示的回答；不绕过登录或付费限制，默认不抓评论区。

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

<table>
  <tr>
    <td width="64%" valign="top">

| 入口 | 说明 |
| --- | --- |
| **工具栏弹窗** | 显示页面类型、标题、作者；提供「导出 Markdown」「复制 Markdown」及最近导出列表 |
| **页面悬浮球** | 左键下载，右键复制；问题页、信息流、热榜等长导出优先推荐 |
| **快捷键** | 导出本页。默认 `Alt+Shift+K`（macOS 为 `Option+Shift+K`），以弹窗底栏显示的为准；可在 `chrome://extensions/shortcuts` 修改 |
| **右键菜单** | 「导出本页为 Markdown」「复制本页为 Markdown」；选中文字时「复制选中内容为 Markdown」；知乎链接上「导出链接指向的知乎页面为 Markdown」 |

    </td>
    <td width="36%" align="center" valign="middle">
      <img src="docs/screenshots/popup.png" width="300" alt="工具栏弹窗" />
      <br/>
      <sub>工具栏弹窗与最近导出</sub>
    </td>
  </tr>
</table>

> [!TIP]
> 弹窗触发的长导出（如问题页批量拉取）需要保持弹窗打开直到下载开始；使用页面右下角的**悬浮球**导出没有此限制。

---

## 导出架构

一次导出从当前知乎页面到落盘 `.md` / `.zip` 或剪贴板，全程仅经过扩展内部的本地模块：

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#18181B', 'primaryTextColor': '#F4F4F5', 'primaryBorderColor': '#3F3F46', 'lineColor': '#71717A', 'secondaryColor': '#27272A', 'tertiaryColor': '#09090B', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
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

    classDef surface fill:#18181B,stroke:#3F3F46,color:#F4F4F5,stroke-width:1.2px
    classDef accent fill:#2563EB,stroke:#2563EB,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,H,I,J,K surface
    class G accent
```

> [!IMPORTANT]
> **零服务器与隐私保证**：扩展没有自己的服务器，也没有统计或埋点。页面内容只在你的浏览器本地转换，不上传给开发者或第三方，仅访问知乎及（开启打包图片时的）知乎图床 `zhimg.com`。详见下方「隐私说明」与 [PRIVACY.md](./PRIVACY.md)。

---

## 参考文档

<details>
<summary><strong>设置项说明（Settings）</strong></summary>

<br/>

<div align="center">
  <img src="docs/screenshots/settings.png" width="720" alt="设置页" />
</div>

<br/>

| 设置项 | 说明 | 默认 |
| --- | --- | --- |
| 悬浮球 | 是否显示页面右下角悬浮球 | 开启 |
| 最多导出条数 | 问题页和信息流的条数上限。最多 1000，填更大的数按 1000 算。0 表示上限内不限：问题页按页面显示的回答总数取，信息流滚到没有新卡片为止，都最多 1000 条；没下完时文首写 `truncated: true` | 20 |
| 下载图片到本地 | 专栏、回答、问题页的下载导出打包为 ZIP（默认图片目录 `images/`，可自定义目录名）；复制、信息流和热榜仍用远程图片 | 关闭 |

设置保存在 `chrome.storage.sync`（开启浏览器同步时会随你的浏览器账号同步），悬浮球位置和最近导出记录保存在 `chrome.storage.local`。

</details>

<details>
<summary><strong>权限说明（Permissions）</strong></summary>

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 读取你当前打开的知乎页面 |
| `clipboardWrite` | 你选择「复制」时把 Markdown 写入剪贴板 |
| `contextMenus` | 提供右键菜单入口 |
| `downloads` | 把 Markdown 或 ZIP 保存到本地 |
| `offscreen` | Chrome / Edge 下通过本地离屏页触发 Blob 下载，避免其他扩展覆盖导出文件名（变成 `下载.md`） |
| `storage` | 保存设置、悬浮球位置和最近导出记录 |
| `*.zhihu.com` | 在知乎页面运行；问题页批量导出时请求知乎回答接口 |
| `https://*.zhimg.com` | 知乎图片 CDN；开启「下载图片到本地」时下载文中图片打包 |

所有权限都在安装或更新时一次授予，使用时不会再弹出确认或授权请求。

</details>

<details>
<summary><strong>隐私说明（Privacy Details）</strong></summary>

- 扩展没有自己的服务器，没有统计或埋点。页面内容只在你的浏览器里转换，不上传给开发者或第三方；只访问知乎及其图片 CDN（`zhimg.com`，仅在打包图片时）。
- 设置存在 `chrome.storage.sync`，开启浏览器同步时会随你的浏览器账号同步，只有设置，不含页面内容。
- 完整声明见 [PRIVACY.md](./PRIVACY.md)。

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

<details>
<summary><strong>本地开发与构建（Development）</strong></summary>

```bash
npm install
npm run build     # 输出未打包扩展到 dist/
npm run lint
npm test
npm run package   # build/zhihu-md-v<version>-chrome.zip 与 -firefox.zip，外加 SHA256SUMS.txt
```

更多工程文档：[文档总览](./docs/index.md) · [架构设计](./docs/architecture.md) · [导出链路](./docs/request-lifecycle.md) · [开发维护](./docs/development.md)。

</details>

---

## 「to Markdown」系列

| 扩展 | 适用场景 | 获取方式 |
| --- | --- | --- |
| [arXiv to Markdown](https://github.com/Tendo33/arxiv-md) | arXiv 论文（摘要页、PDF、HTML） | [Chrome 应用商店](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| **Zhihu to Markdown** | 知乎专栏文章、回答、问题、信息流、热榜 | [Chrome 应用商店](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC、PubMed、Springer、Nature、Frontiers、MDPI、PLOS、eLife 等 14 平台 | [GitHub Releases](https://github.com/Tendo33/journal-md/releases) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">更新日志</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">隐私声明</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
