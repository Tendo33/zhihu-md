<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
  <img alt="Zhihu to Markdown" src="docs/assets/hero-light.svg" width="100%">
</picture>

<br/>

<p><strong>Save Zhihu articles, answers, questions, feeds, and the hot list as clean Markdown in one click.</strong></p>

<p>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/chrome-web-store/v/heeilejdelmogpbnbbhdokgfabmhkenh?style=flat-square&label=Chrome%20Web%20Store&labelColor=18181B&color=2563EB&logo=googlechrome&logoColor=E4E4E7" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/badge/Chrome-121%2B-27272A?style=flat-square&labelColor=18181B&logo=googlechrome&logoColor=E4E4E7" alt="Chrome 121+" /></a>
  <a href="manifest.src.json"><img src="https://img.shields.io/badge/Manifest-V3-27272A?style=flat-square&labelColor=18181B" alt="Manifest V3" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-27272A?style=flat-square&labelColor=18181B" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-27272A?style=flat-square&labelColor=18181B" alt="MIT License" /></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;&middot;&nbsp;
  <a href="#capabilities">Capabilities</a> &nbsp;&middot;&nbsp;
  <a href="#preview">Preview</a> &nbsp;&middot;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&middot;&nbsp;
  <a href="#reference">Reference</a>
</p>

<sub><a href="README.md">简体中文</a> &nbsp;·&nbsp; <strong>English</strong></sub>

</div>

> [!NOTE]
> **The "to Markdown" Series**: [arXiv to Markdown](https://github.com/Tendo33/arxiv-md) · **Zhihu to Markdown** · [Journal to Markdown](https://github.com/Tendo33/journal-md) — three browser extensions sharing one interface and export workflow across arXiv preprints, Zhihu, and journal full text.

---

## Preview

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/hero-light.png">
  <img src="docs/screenshots/hero-light.png" width="860" alt="Extension popup on a Zhihu column page">
</picture>

<sub>Extension popup on a Zhihu column page (the UI is in Chinese only; the article shown in screenshots is a demo page, not real Zhihu content)</sub>

</div>

<br/>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/page-entry.png" alt="Floating ball at the bottom right" />
      <br/>
      <sub><strong>Floating ball</strong> — draggable edge-snapping button; left-click downloads, right-click copies</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/markdown-output.png" alt="Exported Markdown file" />
      <br/>
      <sub><strong>Exported Markdown</strong> — YAML front matter, math, fenced code, and tables preserved</sub>
    </td>
  </tr>
</table>

---

## Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>01 · Six Zhihu Page Types</h3>
      Exports column articles, single answers, question threads, home feed, Following feed, and Hot list—producing YAML front matter Markdown for articles/answers and structured list documents for feeds and hot rankings.
    </td>
    <td width="50%" valign="top">
      <h3>02 · Bulk Question Export</h3>
      Continues fetching answers through Zhihu's answer API using your current login (20 by default, up to 1000; numbers above 1000 count as 1000). Adds <code>truncated: true</code> and a popup notice if stopped early. Never bypasses login or paywalls, and skips comments.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>03 · Formatting, Math &amp; Author Metadata</h3>
      Preserves headings, lists, blockquotes, math as <code>$...$</code> / <code>$$...$$</code>, fenced code blocks with language detection, Markdown tables, link cards downgraded to plain links, and <code>author_url</code> for non-anonymous authors.
    </td>
    <td width="50%" valign="top">
      <h3>04 · Optional Image ZIP Bundling</h3>
      Enable "下载图片到本地" (Download images locally) to package column, answer, and question downloads into a ZIP with an image folder (defaults to <code>images/</code>, configurable in Settings).
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>05 · Floating Ball, Clipboard &amp; Recent Exports</h3>
      Draggable floating ball snaps to edges and remembers its position (can be disabled). Copy full pages or selected text from the popup, floating ball right-click, or context menu; recent exports in the popup open saved files in your file manager in one click.
    </td>
    <td width="50%" valign="top">
      <h3>06 · Local Processing, Zero Runtime Prompts</h3>
      No backend and no analytics. All conversion runs inside your browser; permissions are granted once at install or update with no runtime permission prompts. Supports light and dark themes.
    </td>
  </tr>
</table>

### Supported Pages

| Page | Example URL | Result |
| --- | --- | --- |
| Column article | `https://zhuanlan.zhihu.com/p/...` | One Markdown file (or ZIP) |
| Single answer | `https://www.zhihu.com/question/.../answer/...` | One Markdown file (or ZIP) |
| Question | `https://www.zhihu.com/question/...` | Many answers, one section each (or ZIP) |
| Home feed | `https://www.zhihu.com/` | Feed list |
| Following | `https://www.zhihu.com/follow` | Feed list |
| Hot list | `https://www.zhihu.com/hot` | Rank, title, link, heat |

Not a crawler: it only handles the Zhihu page you opened, plus answers not yet shown on the page that it fetches from Zhihu's own API with your current login. It does not bypass login or paywalls, and skips comments.

---

## Quick Start

### Install

- **Chrome**: install from the [Chrome Web Store](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh). Requires Chrome 121+.
- **Edge / Firefox**: planned, not yet listed.
- **Load from source**:

```bash
git clone https://github.com/Tendo33/zhihu-md.git
cd zhihu-md
npm install
npm run build
```

Open `chrome://extensions`, enable Developer mode, click **Load unpacked**, and select `dist/`.

### Usage

1. Open a supported Zhihu page.
2. Click the floating ball at the bottom right, or click the toolbar icon and choose **导出 Markdown** (Export Markdown).
3. To paste directly into an editor or AI chat, choose **复制 Markdown** (Copy Markdown) or right-click the floating ball.

<table>
  <tr>
    <td width="64%" valign="top">

| Entry point | What it does |
| --- | --- |
| **Toolbar popup** | Page type, title, author; Export / Copy Markdown; recent exports |
| **Floating ball** | Left-click downloads, right-click copies; preferred for question, feed, and hot pages |
| **Shortcut** | Exports the current page. Defaults to `Alt+Shift+K` (`Option+Shift+K` on macOS); the popup footer shows the one in effect. Change it at `chrome://extensions/shortcuts` |
| **Context menu** | "Export this page as Markdown", "Copy this page as Markdown"; on selected text, "Copy selection as Markdown"; on a Zhihu link, "Export linked Zhihu page as Markdown" |

    </td>
    <td width="36%" align="center" valign="middle">
      <img src="docs/screenshots/popup.png" width="300" alt="Toolbar popup" />
      <br/>
      <sub>Toolbar popup &amp; recent exports</sub>
    </td>
  </tr>
</table>

> [!TIP]
> Long exports started from the popup (such as bulk question exports) require the popup to stay open until the download begins. Starting from the **floating ball** has no such constraint.

---

## Architecture

An export flows from the active Zhihu page to disk or clipboard entirely through local extension modules:

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#18181B', 'primaryTextColor': '#F4F4F5', 'primaryBorderColor': '#3F3F46', 'lineColor': '#71717A', 'secondaryColor': '#27272A', 'tertiaryColor': '#09090B', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
flowchart LR
    A["Zhihu Page (Column / Answer / Question / Feed / Hot)"] --> B["Content Script Page Detector"]
    B --> C{"Page Type"}
    C -->|Column / Single Answer| D["Parse Article DOM"]
    C -->|Question| E["Fetch via Answer API (20 default, 1000 max)"]
    C -->|Feed / Hot List| F["Collect Structured Entries"]
    D --> G["Local Markdown Converter (Front Matter / Math / Code / Tables)"]
    E --> G
    F --> G
    G --> H{"Output"}
    H -->|Download + Bundle Images| I["Fetch zhimg.com into ZIP with images/"]
    H -->|Download File| J["Single .md File"]
    H -->|Copy| K["Write to Clipboard"]

    classDef surface fill:#18181B,stroke:#3F3F46,color:#F4F4F5,stroke-width:1.2px
    classDef accent fill:#2563EB,stroke:#2563EB,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,H,I,J,K surface
    class G accent
```

> [!IMPORTANT]
> **Zero-server privacy guarantee**: No backend and no analytics. Page content is converted locally in your browser and never uploaded to the developer or third parties—communicating only with Zhihu and its image CDN (`zhimg.com`, when image bundling is enabled). See Privacy Details below and [PRIVACY.md](./PRIVACY.md).

---

## Reference

<details>
<summary><strong>Settings Reference</strong></summary>

<br/>

<div align="center">
  <img src="docs/screenshots/settings.png" width="720" alt="Settings page" />
</div>

<br/>

| Setting | Description | Default |
| --- | --- | --- |
| 悬浮球 (floating button) | Show the floating ball | On |
| 最多导出条数 (max items) | Limit for question pages and feeds. Max 1000; larger numbers count as 1000. 0 means no limit within the cap: as many answers as the question page lists, or scroll until no new cards on feeds, up to 1000 either way; files that stop early get `truncated: true` | 20 |
| 下载图片到本地 (download images) | Bundle images into a ZIP for column, answer, and question downloads (folder defaults to `images/`, customizable); copy, feed, and hot exports keep remote images | Off |

Settings live in `chrome.storage.sync` (synced with your browser account when browser sync is on); the ball position and recent exports live in `chrome.storage.local`.

</details>

<details>
<summary><strong>Permissions</strong></summary>

| Permission | Why |
| --- | --- |
| `activeTab` | Read the Zhihu page you are on |
| `clipboardWrite` | Put Markdown on the clipboard when you choose Copy |
| `contextMenus` | Right-click menu items |
| `downloads` | Save Markdown or ZIP files |
| `offscreen` | Trigger local Blob downloads in Chrome / Edge so other extensions cannot reset exported filenames to `download.md` |
| `storage` | Settings, ball position and recent exports |
| `*.zhihu.com` | Run on Zhihu pages; call Zhihu's answer API for question pages |
| `https://*.zhimg.com` | Zhihu's image CDN; download images when "download images" bundling is on |

All permissions are granted once at install or update time; the extension never asks for confirmation or extra permissions while you use it.

</details>

<details>
<summary><strong>Privacy Details</strong></summary>

- No backend and no analytics. Page content is converted in your browser and never uploaded to the developer or third parties. The extension only talks to Zhihu and its image CDN (`zhimg.com`, only when bundling images).
- Settings are stored in `chrome.storage.sync` and sync with your browser account when browser sync is on. That covers settings only, never page content.
- Full policy in [PRIVACY.md](./PRIVACY.md).

</details>

<details>
<summary><strong>FAQ</strong></summary>

**Can it export paid, folded or collapsed content?**
Only if the page already shows it. Nothing is bypassed.

**Why are some answers missing on a question page?**
The max-items limit (20 by default). Set 0 for up to 1000; numbers above 1000 count as 1000. If the API fails, only answers already on the page are kept.

**The shortcut does nothing.**
Check `chrome://extensions/shortcuts`.

**Exports broke after a Zhihu redesign.**
Bulk exports depend on page structure. Please open an issue with the page type and URL.

More in [docs/troubleshooting.md](./docs/troubleshooting.md).

</details>

<details>
<summary><strong>Development &amp; Packaging</strong></summary>

```bash
npm install
npm run build     # unpacked extension in dist/
npm run lint
npm test
npm run package   # build/zhihu-md-v<version>-chrome.zip, -firefox.zip, and SHA256SUMS.txt
```

Developer docs (Chinese): [Documentation Index](./docs/index.md) · [Architecture](./docs/architecture.md) · [Export Pipeline](./docs/request-lifecycle.md) · [Development &amp; Maintenance](./docs/development.md).

</details>

---

## The "to Markdown" Series

| Extension | Scope | Get it |
| --- | --- | --- |
| [arXiv to Markdown](https://github.com/Tendo33/arxiv-md) | arXiv papers (abstract, PDF, and HTML pages) | [Chrome Web Store](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| **Zhihu to Markdown** | Zhihu articles, answers, questions, feeds, and hot list | [Chrome Web Store](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC, PubMed, Springer, Nature, Frontiers, MDPI, PLOS, eLife &amp; 6 more | [GitHub Releases](https://github.com/Tendo33/journal-md/releases) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">Changelog</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">Privacy Policy</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
