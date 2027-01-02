<div align="center">

<img src="docs/assets/hero.webp" alt="Zhihu to Markdown" width="100%" />

<br />

<h3>Save Zhihu content worth keeping as clean Markdown, or take it to your AI with a question. Math, code and images come along.</h3>

<p>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/chrome-web-store/v/heeilejdelmogpbnbbhdokgfabmhkenh?style=flat&label=Chrome%20Web%20Store&labelColor=0D1117&color=3B82F6&logo=googlechrome&logoColor=E5E7EB" alt="Chrome Web Store" /></a>
  <a href="https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh"><img src="https://img.shields.io/badge/Chrome-121%2B-1F2937?style=flat&labelColor=0D1117&logo=googlechrome&logoColor=E5E7EB" alt="Chrome 121+" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero%20Server-1F2937?style=flat&labelColor=0D1117" alt="Privacy Zero Server" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1F2937?style=flat&labelColor=0D1117" alt="MIT License" /></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a> &nbsp;·&nbsp;
  <a href="#gallery">Gallery</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#reference">Reference</a>
</p>

<sub><a href="README.md">简体中文</a> &nbsp;/&nbsp; <strong>English</strong></sub>

<br />
<br />

<img src="docs/assets/showcase.en.webp" alt="Zhihu to Markdown Showcase" width="100%" />

<sub>Extension popup and floating ball on a Zhihu column page (the article is a demo page, not real Zhihu content; English and Chinese built in, follows your light or dark theme)</sub>

</div>

---

## What you paste when you ask an AI

Ask “Explain it” on a Zhihu article, and this is what goes into the AI (shortened here):

<!-- ask-sample -->
```text
Explain this in plain words: the conclusion first, then the reasons.

---

# CS231n课程笔记翻译：线性分类笔记（中） …
## 多类支持向量机损失 Multiclass Support Vector Machine Loss …
$$\displaystyle L_i=\sum_{j\not=y_i}max(0,s_j-s_{y_i}+\Delta)$$ …
## 实际考虑 …
```
<!-- /ask-sample -->

Formulas and code are kept. If you leave out answers or sections, the end says which.

---

## Highlights

- **Take It to Your AI With a Question** — Click a ready-made question (“Explain it”, “What’s wrong?”, and “Disagreements” on question pages) or write your own. Content and question are copied together and the AI site you chose opens: paste and ask. On question pages all the answers you take come along, and what you untick is named. Several tabs can be compared at once. No API key, and the extension never sends anything for you.
- **Nine Zhihu Page Types** — Exports column articles, single answers, question threads, ideas (pins), collections, column and author article lists, home feed, Following feed, and Hot list—producing YAML front matter Markdown for articles and answers, and structured list documents for feeds and hot rankings.
- **Look Before You Save** — "View & pick answers" in the popup opens the rendered page in a new tab. Untick the answers or sections you don't need, open anything left out to read it first, watch the word count, then copy or save just that selection.
- **Bulk Question Export** — Continues fetching answers through Zhihu's answer API using your current login (20 by default, up to 1000; numbers above 1000 count as 1000). Adds `truncated: true` and a popup notice if stopped early. Never bypasses login or paywalls, and skips comments.
- **New Items Only for Collections & Columns** — Turn on **New only** in the popup and later exports skip everything you already exported, save just the new items, and show how many were added and skipped. The export history stays on your device.
- **Pause and Continue Long Exports** — Collections and columns show how many items there are and how many this export will take, and you can change it on the spot. Pause at any time; if the network drops or Zhihu limits you, progress is kept and you can continue later. Images can be saved too.
- **Formatting, Math & Author Metadata** — Preserves headings, lists, blockquotes, math as `$...$` / `$$...$$`, fenced code blocks with language detection, Markdown tables, link cards downgraded to plain links, and `author_url` for non-anonymous authors.
- **Local images** — Turn on "Save images locally" to keep images next to the note (folder defaults to `images/`, configurable); downloads become a ZIP.
- **Save straight into your notes** — Pick your notes folder once in Settings; after that, **Save to …** writes the `.md` file and its images (in `images/`) there. If the browser withdraws access, one click in the popup restores it. Browsers that can't write to a folder, such as Firefox, can use **Save to Obsidian** instead (enter your vault name), with a ZIP download for images.
- **Floating Ball, Clipboard & Recent Exports** — Draggable floating ball snaps to edges and remembers its position (can be disabled). Copy full pages or selected text from the popup, floating ball right-click, or context menu; recent exports in the popup reveal saved files in your file manager in one click.
- **Agent / MCP Local Bridge (Optional, Zero Extra Permissions)** — Disabled by default; connects to loopback `ws://127.0.0.1:17389` with a Pairing Token. Use the unified [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) router (`npx -y to-md-mcp`, manages Zhihu + arXiv + Journal in one MCP config) so Claude Code, Cursor, and Claude Desktop can read Zhihu pages or save directly to your Obsidian Vault.
- **Local Processing, Zero Runtime Prompts** — No backend and no analytics. All conversion runs inside your browser; all permissions are granted once at install or update with zero runtime permission prompts. Supports light and dark themes.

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

| Entry point | What it does |
| --- | --- |
| **Toolbar popup** | Page type, title, author; Export / Copy Markdown; recent exports |
| **Floating ball** | Left-click downloads, right-click copies; preferred for question, feed, and hot pages |
| **Shortcut** | Exports the current page. Defaults to `Alt+Shift+K` (`Option+Shift+K` on macOS); the popup footer shows the one in effect. Change it at `chrome://extensions/shortcuts` |
| **Context menu** | "Export this page as Markdown", "Copy this page as Markdown"; on selected text, "Copy selection as Markdown"; on a Zhihu link, "Export linked Zhihu page as Markdown" |

> [!TIP]
> Long exports started from the popup (such as bulk question exports) require the popup to stay open until the download begins. Starting from the **floating ball** has no such constraint.

---

## Gallery

<div align="center">

<img src="docs/screenshots/ask.en.png" alt="Preview page: choosing a question ticks the parts to bring" width="820" />

<sub><strong>Look first, then ask AI</strong> — Choose a question, tick the answers to bring, then copy them for your AI (demo content, not from real users)</sub>

<br />
<br />

<img src="docs/screenshots/page-entry.png" alt="Floating ball at the bottom right" width="820" />

<sub><strong>Floating ball</strong> — draggable edge-snapping button; left-click downloads, right-click copies</sub>

<br />
<br />

<img src="docs/screenshots/markdown-output.png" alt="Exported Markdown file" width="820" />

<sub><strong>Exported Markdown</strong> — YAML front matter, math, fenced code, and tables preserved</sub>

<br />
<br />

<img src="docs/screenshots/popup.en.png" alt="Toolbar popup" width="360" />

<sub><strong>Toolbar popup</strong> — Save and copy in the upper half, ask AI in the lower half</sub>

<br />
<br />

<img src="docs/screenshots/settings.png" alt="Settings page" width="760" />

<sub><strong>Settings page</strong> — pick your notes folder once, then save notes and images in one click</sub>

</div>

---

## Architecture

An export flows from the active Zhihu page to disk or clipboard entirely through local extension modules:

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#111827', 'primaryTextColor': '#F3F4F6', 'primaryBorderColor': '#374151', 'lineColor': '#6B7280', 'secondaryColor': '#1F2937', 'tertiaryColor': '#0D1117', 'fontFamily': 'ui-sans-serif, system-ui, sans-serif'}}}%%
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

    classDef surface fill:#111827,stroke:#374151,color:#F3F4F6,stroke-width:1.2px
    classDef accent fill:#3B82F6,stroke:#3B82F6,color:#FFFFFF,stroke-width:1.2px
    class A,B,C,D,E,F,H,I,J,K surface
    class G accent
```

> [!IMPORTANT]
> **Zero-server privacy guarantee**: No backend and no analytics. Page content is converted locally in your browser and never uploaded to the developer or third parties—communicating only with Zhihu and its image CDN (`zhimg.com`, when image bundling is enabled). See Privacy Boundary below and [PRIVACY.md](./PRIVACY.md).

---

### Moving from the bundled `mcp/`

`mcp/bin.js` is gone from this repository. [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) does everything it did, with no clone needed:

1. In your AI client's config, replace `"command": "node", "args": ["…/zhihu-md/mcp/bin.js"]` with `"command": "npx", "args": ["-y", "to-md-mcp"]`.
2. `ZHIHU_MD_PORT` and `ZHIHU_MD_TOKEN` still work, so the key in the extension stays as it is.
3. Tools lost their prefix: `zhihu_save_url` → `save_url`, `zhihu_read_url` → `read_url`, `zhihu_save_active_tab` → `save_active_tab`, `zhihu_batch_save` → `batch_save`, `zhihu_convert_html` → `convert_offline` (`html` is now `content`, with `format: "zhihu_html"`), `zhihu_bridge_status` → `bridge_status`.

## Reference

### Privacy Boundary

- No backend and no analytics. Page content is converted in your browser and never uploaded to the developer or third parties. The extension only talks to Zhihu and its image CDN (`zhimg.com`, only when bundling images).
- Settings are stored in `chrome.storage.sync` and sync with your browser account when browser sync is on (settings only, never page content); the ball position and recent exports stay strictly on-device in `chrome.storage.local`.
- Full policy in [PRIVACY.md](./PRIVACY.md).

### Development & Packaging

```bash
npm install
npm run build     # unpacked extension in dist/
npm run lint
npm test
npm run package   # build/zhihu-md-v<version>-chrome.zip, -firefox.zip, and SHA256SUMS.txt
```

Developer docs (Chinese): [Documentation Index](./docs/index.md) · [Architecture](./docs/architecture.md) · [Export Pipeline](./docs/request-lifecycle.md) · [Development &amp; Maintenance](./docs/development.md).

<details>
<summary><strong>Settings &amp; Permissions Reference</strong></summary>

#### Settings

| Setting | Description | Default |
| --- | --- | --- |
| Floating ball | Show the floating ball | On |
| Max items | Limit for question pages and feeds. Max 1000; larger numbers count as 1000. 0 means no limit within the cap: as many answers as the question page lists, or scroll until no new cards on feeds, up to 1000 either way; files that stop early get `truncated: true` | 20 |
| Notes folder | Pick it once; the popup, floating ball and shortcut then write the `.md` and images there | Not set |
| Language | Follow browser / 中文 / English | Follow browser |
| Save images locally | Save images with the note, or pack them in a ZIP when downloading (folder defaults to `images/`); copy, feed, and hot exports keep online images | On for a folder, off for downloads |

"Restore defaults" resets options only; it keeps your notes folder, Obsidian vault, pairing key and export history. After a failed export, "Copy diagnostics" in the popup copies only the extension version, page type, error code, route and duration.

Settings live in `chrome.storage.sync` (synced with your browser account when browser sync is on); the ball position and recent exports live in `chrome.storage.local`.

#### Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Read the Zhihu page you are on |
| `clipboardWrite` | Put Markdown on the clipboard when you choose Copy |
| `contextMenus` | Right-click menu items |
| `downloads` | Save Markdown or ZIP files |
| `offscreen` | Trigger local Blob downloads in Chrome / Edge so other extensions cannot reset exported filenames to `download.md` |
| `storage` | Settings, ball position and recent exports |
| `*.zhihu.com` | Run on Zhihu pages; call Zhihu's answer API for question pages |
| `https://*.zhimg.com` | Zhihu's image CDN; download images when "Save images locally" is on |

All permissions are granted once at install or update time; the extension never asks for confirmation or extra permissions while you use it.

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

---

## The "to Markdown" Series

Three browser extensions sharing one visual language and export workflow across arXiv preprints, Zhihu, and journal full text:

| Extension | Scope | Get it |
| --- | --- | --- |
| [arXiv to Markdown](https://github.com/Tendo33/arxiv-md) | arXiv papers (abstract, PDF, and HTML pages) | [Chrome Web Store](https://chromewebstore.google.com/detail/arxiv-to-markdown/pphdggfbjddgdljndgdablkhbdpbfnbd) |
| **Zhihu to Markdown** | Zhihu articles, answers, questions, feeds, and hot list | [Chrome Web Store](https://chromewebstore.google.com/detail/zhihu-md/heeilejdelmogpbnbbhdokgfabmhkenh) |
| [Journal to Markdown](https://github.com/Tendo33/journal-md) | PMC, PubMed, Springer, Nature, Frontiers, MDPI, PLOS, eLife &amp; 6 more | [Chrome Web Store](https://chromewebstore.google.com/detail/journal-to-markdown/dkkgncllehhjdfhmelmlpgnpopmgaggo) |

---

<div align="center">
  <sub><a href="./CHANGELOG.md">Changelog</a> &nbsp;·&nbsp; <a href="./PRIVACY.md">Privacy Policy</a> &nbsp;·&nbsp; <a href="./LICENSE">MIT License</a> &nbsp;·&nbsp; Built by <a href="https://github.com/Tendo33">Simon Sun (Tendo33)</a></sub>
</div>
