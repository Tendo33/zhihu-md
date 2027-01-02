# Chrome 应用商店上架文案

「to Markdown」系列三款插件（arXiv to Markdown / Zhihu to Markdown / Journal to Markdown）用同一套结构写商店文案：名称 → 简短说明 → 详细说明（一句话、能做什么、怎么用、隐私、同系列）。改动时三份一起改。

- 名称、简短说明和扩展包里的 `_locales/*/messages.json`（`extDescription`）保持一致，简短说明不超过 132 个字符。
- 详细说明只写扩展实际做到的事；隐私段与 [PRIVACY.md](../PRIVACY.md) 一致。

## 基本信息

| 项 | 内容 |
| --- | --- |
| 名称 | Zhihu to Markdown（所有语言相同，不翻译） |
| 类别 | 工具（Tools） |
| 语言 | 中文（简体）、English |
| 主页 | https://github.com/Tendo33/zhihu-md |
| 支持 | https://github.com/Tendo33/zhihu-md/issues |
| 隐私政策 | https://github.com/Tendo33/zhihu-md/blob/main/PRIVACY.md |

## 简短说明

**中文**

> 一键把知乎文章、回答、问题和热榜存为 Markdown，或连同问题一起复制给 AI。公式、代码、图片原样保留。

**English**

> Save Zhihu articles, answers, questions and the hot list as Markdown, or copy them with a question for your AI. Math, code intact.

## 详细说明（中文）

```text
把知乎上值得留下的内容一键存为干净的 Markdown，直接放进 Obsidian、Notion、Typora，或交给 AI 阅读。

能做什么
• 带着问题去问 AI：点「讲清楚」「哪里可能错」，问题页还能问「分歧在哪」，也可以自己写。正文和问题一起复制好，再打开你选的 AI 网站，粘贴就能问。不需要 API Key。
• 选中一段，只问这段：在网页或预览页选中文字再提问，它所在的部分会一起带上。
• 先看再存：在新标签页看排好版的内容，去掉不要的回答或小节，再复制或保存。
• 专栏、回答一键导出：生成带 YAML 头信息（标题、作者、链接、时间）的 Markdown 文件。
• 问题页批量导出：按顺序导出多个回答，默认 20 条，最多 1000 条。
• 收藏夹和专栏只导新增：打开「只导新增」后，再次导出会跳过之前导出过的条目，并显示新增和跳过的条数。
• 收藏夹和专栏可暂停、可续传：导出前可改条数，断网或被限流时保留进度，恢复后接着取。
• 首页推荐、关注动态、热榜：整理成清单，热榜带排名和热度。
• 格式完整：标题层级、列表、引用；公式转 $…$ / $$…$$；代码块保留并识别语言；表格转 Markdown。
• 直接存进笔记库：选一次笔记文件夹，之后点一下就写入 .md 和图片；也可以填 Obsidian 库名，一键新建笔记。
• 图片存到本地：和正文一起保存；直接下载时打成 ZIP。图片文件夹默认是 images，可在设置里改名。
• 复制 Markdown：弹窗、悬浮球右键、右键菜单都能复制，也可以只复制选中的内容。
• 页面悬浮球：可拖拽、靠边停靠、记住位置，可在设置里关闭。
• 最近导出记录，刚保存的文件一键在文件夹中显示。
• 首次安装有引导：打开示例页、导出、选好保存去处。
• 中英文界面，跟随系统浅色 / 深色。

怎么用
1. 打开知乎的专栏文章、回答、问题、首页、关注或热榜页。
2. 点页面右下角的悬浮球，或点工具栏图标后选「导出 Markdown」；快捷键 Alt+Shift+K。
3. 想直接粘贴到编辑器，选「复制 Markdown」。

隐私
• 问 AI 时，内容只复制到你的剪贴板，由你自己粘贴和发送；扩展不会把内容发给 AI 网站。
• 没有自己的服务器，没有统计或埋点。
• 页面内容只在你的浏览器里转换，不上传给开发者或第三方。
• 「只导新增」用来比对的导出记录只保存在本机。
• 只处理你打开的页面；不绕过登录或付费限制，默认不抓评论区。

同系列
• arXiv to Markdown：arXiv 论文存为 Markdown，PDF 按标题命名。
• Journal to Markdown：期刊论文全文存为 Markdown。

需要 Chrome 121 或更高版本。

开源（MIT）：github.com/Tendo33/zhihu-md
```

## 详细说明（English）

```text
Save the Zhihu content worth keeping as clean Markdown in one click — ready for Obsidian, Notion, Typora, or your AI assistant.

What it does
• Ask your AI about it: click "Explain it" or "What's wrong?", or "Disagreements" on a question page, or write your own question. The text is copied with the question, and the AI site you chose opens: paste and ask. No API key.
• Ask about one passage: select it on the page or in the preview. The part around it goes along.
• Look before you save: read everything in a new tab, untick answers or sections, then copy or save.
• Articles and answers: one Markdown file with YAML front matter (title, author, link, date).
• Question pages: export many answers in order — 20 by default, up to 1,000.
• New items only: for collections and columns, turn on "New only" and later exports skip what you already exported, showing how many were added and skipped.
• Pause and continue: see and change how many items a collection or column export will take. If the network drops or Zhihu limits you, progress is kept so you can continue later.
• Home feed, Following and the hot list: saved as tidy lists; the hot list keeps rank and heat.
• Formatting intact: headings, lists and quotes; math as $…$ / $$…$$; code blocks with language; tables as Markdown.
• Save straight into your notes: pick a folder once, then one click writes the .md file and its images there. Or enter your Obsidian vault name and create the note in one click.
• Save images locally: images are kept with the note, or packed in a ZIP when you download. The image folder defaults to images and can be renamed in settings.
• Copy Markdown from the popup, the floating ball (right-click) or the context menu — or copy just your selection.
• Floating ball: drag it, dock it to an edge, it remembers where you left it; can be turned off.
• Recent exports, with one click to show the file in its folder.
• A short first-use guide: open a sample page, export it, choose where notes go.
• English and Chinese interface; follows your light or dark theme.

How to use
1. Open a Zhihu article, answer, question, home feed, Following or hot list page.
2. Click the floating ball, or click the toolbar icon and choose Export Markdown. Shortcut: Alt+Shift+K.
3. To paste straight into an editor, choose Copy Markdown.

Privacy
• Ask AI only copies text to your clipboard. Pasting and sending are up to you; the extension sends nothing to AI sites.
• No servers of our own, no analytics.
• Pages are converted in your browser and never uploaded to the developer or any third party.
• The export history used by "New only" stays on your device.
• Only the pages you open are processed; login and paywalls are never bypassed, and comments are not collected.

Also in the series
• arXiv to Markdown — save arXiv papers as Markdown, PDFs named by title.
• Journal to Markdown — save full-text journal articles as Markdown.

Requires Chrome 121 or later.

Open source (MIT): github.com/Tendo33/zhihu-md
```

## 图片素材（中文，可直接上传）

> 截图和宣传图已按 2027-01-03 的界面重拍，图里的版本号还是上一版，发新版后再截一次弹窗。图和文案都还没有提交商店。

全部由真实扩展界面截取后合成，三款插件同一版式。生成方式：在浏览器里加载发布版界面，填入演示数据后截取弹窗、网页按钮、预览页等界面；导出的 Markdown 来自真实导出结果（知乎页面为演示页，内容不来自真实用户）。

| 文件 | 尺寸 | 内容 |
| --- | --- | --- |
| `docs/store/screenshot-1.png` | 1280×800 | 存进笔记，或带去问 AI（弹窗） |
| `docs/store/screenshot-2.png` | 1280×800 | 带着问题去问 AI（预览页，四条示例回答） |
| `docs/store/screenshot-3.png` | 1280×800 | 选中一段，只问这段（预览页，深色） |
| `docs/store/screenshot-4.png` | 1280×800 | 公式、代码、表格原样保留（网页和导出的 Markdown 对照） |
| `docs/store/screenshot-5.png` | 1280×800 | 收藏夹随时暂停、随时继续（弹窗的两种状态） |
| `docs/store/promo-small-440x280.png` | 440×280 | 小型宣传图块（必填） |
| `docs/store/promo-marquee-1400x560.png` | 1400×560 | 顶部宣传图块（可选） |
| `docs/store/description.zh.txt` | — | 中文详细说明，粘贴到「说明」 |

## 单一用途说明

> 把用户正在浏览的知乎页面（文章、回答、问题、信息流、热榜）转换为 Markdown，下载到本地或复制到剪贴板。

Converts the Zhihu page the user is viewing (article, answer, question, feed or hot list) into Markdown, saved locally or copied to the clipboard.

## 权限理由

各权限的用途见 [README 权限说明](../README.md#权限说明)。提交审核时按该表逐项填写。
