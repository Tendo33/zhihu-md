# Changelog

## [Unreleased]

### 修复
- 复制时只取到一部分回答，现在会说明取到几条、为什么、怎么补。以前只显示「已复制」。
- 开了「按篇拆分」时，预览单篇专栏文章不再误提示「预览里会存成一篇」。

### 新增
- 打开 AI 网站之前就写明要自己粘贴：弹窗和页面的「问 AI」那一行现在是「复制并打开 … 再粘贴」。
- 没问成的问题，回来还在：关掉弹窗、去登录或刷新页面以后，点一下就能接着问；自己写了一半的也还在，按回车接着问。只放在浏览器内存里，半小时后忘掉。
- 结果卡片不再盖住圆按钮旁边的问题。
- 只取到一部分回答时，直接给出办法：「重新取一遍」；要登录才能看的，还有「去登录」。弹窗、页面和预览页都有。
- 保存、复制和问 AI 时可以取消，弹窗和页面上都有「取消」。点了马上停，不会存下文件，也不会改剪贴板，接着就能重新来。已经开始写文件，或浏览器在问存到哪里时，就没有「取消」了。收藏夹取内容时，弹窗里仍然是「暂停」。
- 不用开弹窗，在页面上就能问 AI：鼠标指到悬浮球，再指到「问 AI」，问题就列出来；点一个，问题和内容一起复制好，并打开你选的 AI 网站。也可以自己写问题。内容没取全时先说缺什么，再由你决定要不要打开。不需要新权限。
- 复制和问 AI 时也写明取到了几条，比如「已取到 33/86 条」。以前只有导出时能看到。
- 打开着的几篇可以一起问：弹窗里勾一下「连同打开的另外 N 篇一起问」，再点一个问题，就合成一份复制好，每篇编号并写明标题和作者。回答、问题、专栏文章和想法都行，可以去掉不要的。有一篇没读到，会先说是哪篇、为什么。
- 弹窗里可以直接问 AI：点一个问题，就把问题和内容一起复制好，并打开你选的 AI 网站（ChatGPT、Claude、Gemini、DeepSeek、Kimi、豆包，也可以只复制）。由你粘贴和发送，插件不往那个网站填东西。
- 预览页可以选一个要问 AI 的问题，也可以自己写：「复制去问 AI」会把问题放在内容前面一起复制。长文按自己写的问题挑相关章节，并写明没带上哪些；多条回答和收藏夹不删减。全部在浏览器里完成，不选问题时和以前一样。

### 变更
- 正在备好问题时，弹窗和页面卡片都写明接下来会打开哪个网站。点了就会关掉弹窗、让提问或复制白做的入口，做完之前先不让点。页面上只有卡片在转圈，圆按钮不再跟着转。
- 预览页没勾的内容不再满屏划掉。没勾的也能点开先看，觉得有用再点「带上」，不用先勾上。最上面写明已选多少、全部多少，比如「已选 2/20 个回答 · ~6.9k tokens（全部 ~32k）」。英文界面的按钮改成 “View & pick answers” 和 “Save images”。
- 弹窗重新排过：问 AI 的每个问题占一行，写明会得到什么，不滚动就能看全；导出选项挪到导出按钮下面。
- 等待时，进度写在你点的那个按钮或问题上，也会说明能不能关掉弹窗。
- 只取到一部分时说清原因和怎么补：断网、被限制访问、要登录，还是知乎自己出错。以前只说「第 1 页起加载失败，可稍后重新导出」。弹窗、悬浮球、预览页和文件末尾的说法一致。

### 修复
- 知乎上独占一行的公式，导出后也独占一行。以前同一段里连着几条时会挤在一行，Obsidian 里显示错乱。
- 紧挨着的两个公式不再粘在一起。

### Fixed
- Preview page: choosing a question no longer ticks every answer or item again after you picked a few.

## [1.10.0] - 2026-12-30

### 变更
- 全部界面重做：弹窗、悬浮球和它的提示、设置、预览、欢迎页、系统通知和工具栏角标。设置、导出记录和「只导新增」记录都保留，导出的 Markdown 不变。
- 弹窗只有一个大按钮，点完在原位变成进度，再变成结果。复制、预览、图片开关就在它下面，没有藏深。
- 悬浮球的习惯不变：点一下导出，右键复制，可拖动、靠边、记住位置。隐藏后能马上恢复，也不再盖住知乎自己的按钮。
- 预览页可以用 Ctrl/⌘+S 保存。

## [1.9.1] - 2026-12-28

### 修复
- 「只导新增」不再漏记或误记：装了自动清理下载记录的扩展、保存窗口开着时后台被停掉，存好的内容都会记上；以前记成 `http://` 的链接也认得出；没取到正文的那条不再当成已导出，下次会再取。
- 结尾是控制空格（`\ `）的公式能正常显示，不会再把后面的文字一起吞进公式。
- 「只导新增」：保存窗口开了超过 4 分钟才选位置时，文件存好了却没记下来，下次会把同样的内容再导一遍。现在存好就会记上；最后点了取消的不记，下次还能导。
- 浏览器的保存窗口开着时，悬浮球和弹窗会提示去选位置，以前一直停在「正在加载内容…」。窗口开了 4 分钟还没选时，不再显示成失败，也不给「重试」，免得多导一份。
- 文件真正存好后才提示「已保存」。浏览器开着「下载前询问每个文件的保存位置」时，以前保存窗口还没点就提示成功，点了取消或磁盘已满也一样。现在这几种情况各有提示。
- 加粗、斜体、删除线以标点开头或结尾、又紧挨文字时（如 `**注意：**先`、`**《书名》**的`），导出后会露出星号。现在会补一个空格，能正常显示。
- 导出想法时，正文下面的链接卡片（引用的文章、问题等）会丢。现在会保留标题和链接；只有卡片的想法用卡片标题命名。
- 想法没取到任何内容时，以前会导出一个空文件并显示成功，现在会提示失败原因。
- 知乎一直不响应时，导出不再一直转圈：评论取不到就先导出正文，问题页先导出页面上已有的回答，收藏夹和专栏提示网络问题。
- 问题页里有的回答取不到全文时，以前只导出开头却显示完成。现在在那条回答下面写明并附上原文链接，同时提示「部分导出」。
- 收藏夹里只要有一条想法，整个收藏夹就导不出来。现在想法会和其他条目一起导出，文字、链接和图片都在，标题用作者和开头的文字。
- 某一条内容转换出错时，不再让整个收藏夹或专栏失败：在那一条下面写明没取到正文，其余照常导出。
- 收藏夹或专栏合成一个文件时，几篇文章的脚注都叫 `[^1]`，点开会跳到别人的注释。现在全文统一编号。
- 设置页填完就关掉标签页，内容不再丢失。以前输入框（Obsidian 库名、标签、文件名模板、导出条数等）要先点一下别处才会保存。粘贴的内容会立刻保存。
- 公式首尾带空格或换行时，Obsidian 等软件不当成公式、直接露出源码。现在会去掉首尾空白。
- Firefox 现在能连上本地 MCP 服务。以前 Firefox 的默认策略会把 `ws://127.0.0.1` 改成 `wss://`，一直连不上；后台页闲置 30 秒也会被关掉。
- 标题里有看不见的字符（零宽空格、软连字符）时，文件名会去掉它们。以前 Firefox 会拒绝这种文件名，导致什么也没保存。组合 emoji 和波斯文的连接符只在 Firefox 下载时去掉。
- 往设置页输入框里粘贴以空格结尾的内容（如 `My `）再接着打字，空格不再被去掉。
- 作者文章页（`/people/…/posts`）现在导出每篇的全文，能翻页、暂停和「只导新增」。以前每篇只有开头一段加「阅读全文」四个字，却提示导出成功。万一接口用不了、只能取到开头，会在那一条下面写明并附上链接，同时提示「部分导出」。

## [1.9.0] - 2026-12-24

### 新增
- **先看再存**：弹窗里点「先看内容，挑章节」，整篇内容（含公式、表格和图片）在新标签页里打开。不需要的回答或章节取消勾选，token 数随时更新，然后只复制或保存选中的部分。问题页按答主勾选，收藏夹按条目勾选。
- **问题页导出前先看有多少个回答**：弹窗写明共多少个回答、这次导多少个，可以当场改，也可以点「全部」（最多 1000 个）。取回答时显示取到第几个，没导完时写明共多少个。

### 修复
- 问题页的弹窗不再显示「未知作者」。
- 导出问题时切到别的标签页，不再明显变慢。

### 安全
- 升级扩展内置的 HTML 解析依赖（`domutils` 4.1），修复已公开的安全漏洞。功能没有变化。
- 预览里显示公式用的 `katex` 升到 0.19，避开一条低危安全公告。公式显示没有变化。

## [1.8.0] - 2026-12-23

### 新增
- **一键存进笔记文件夹**：在设置里选一次文件夹，之后弹窗、悬浮球、快捷键和右键菜单都把 `.md` 和图片直接写进去。权限被浏览器收回时，弹窗里点一下恢复；写不进去会说明原因，不会悄悄改成下载。
- **存入 Obsidian**：浏览器不支持选文件夹时，填好库名就能一键新建笔记。
- **收藏夹、专栏导出前先看条数**：弹窗写明共多少条、这次导多少条，可以当场改。导出时显示进度，能暂停；断网、限流或登录失效时停下来保留进度，恢复后点「继续」接着取，也可以先存已取到的部分。
- **收藏夹、专栏支持带图**：和单篇一样用「图片存到本地」开关。
- **首次使用引导**：安装后打开一页，带你打开示例页、导出一次、选好保存去处；之后可以从「设置 › 关于」再打开。
- **界面语言**：可选跟随浏览器、中文或 English，弹窗、设置页、悬浮球和右键菜单一起切换。
- **复制诊断信息**：导出失败时可以复制一段文字用来反馈，只有扩展版本、页面类型、错误码、路径和耗时，不含标题、链接、正文或密钥。
- **关掉弹窗也会继续**：导出在后台进行，重新打开弹窗能看到进度和结果。

### 改进
- **一个「图片存到本地」开关**：存文件夹时默认带图，下载时打成 ZIP，复制始终保留在线链接。原来的「下载图片到本地」设置会沿用。
- 问题页的回答标题改为「作者 · 赞同数」，在大纲里能直接认出是谁的回答。
- **设置页重新分组**：保存、格式、页面与外观、高级、关于，三款扩展一致；MCP 等专业选项移到「高级」，没启用 MCP 时弹窗不再显示它。
- **恢复默认**：只重置选项，不动笔记文件夹、Obsidian 库、配对密钥和导出记录。
- **作者字段统一成 `authors` 列表**：原来是 `author` 文本。用 Dataview 等按 `author` 查询的，要改成 `authors`；已导出的文件不受影响。
- **文件名保留空格**：不再换成下划线，ZIP 也按标题命名。以前导出过的文章再次导出会生成新名字的文件，不会覆盖旧文件。
- 弹窗里只改文件属性的「Obsidian」改名「Obsidian 属性」。
- **安装前已打开的页面**：弹窗直接说明「刷新一次即可导出」并给出刷新按钮；刷新后弹窗自动重新识别，不用再点一次扩展图标。
- **MCP 配对一次就够**：设置页不再自己生成一把对不上的密钥。第一个扩展粘贴 `npx to-md-mcp init` 给出的密钥，另外两个会显示 6 位配对代码，在已连接的扩展里核对后点「允许」即可（需要 to-md-mcp 0.3 以上；旧版仍可手动粘贴）。密钥不一致时明确提示「服务在运行，但密钥不一致」，并给出修复按钮。

### 修复
- 专栏目录按接口逐篇导出正文；此前认不出接口返回的文章，只能导出页面上已显示的部分。
- 没登录时知乎只给专栏的第一页，现在会停下来提示登录并保留进度，不再当成全部导出。
- 收藏夹、专栏和自动补取的回答里，公式不再导出成图片，恢复为 LaTeX。
- 英文设置页的 MCP 端口说明不再显示中文。

### 内部
- 收藏夹、专栏改由后台逐页取，已取到的条目暂存在 IndexedDB，保存成功后删除，最多留 7 天。
- 删除仓库内的 `mcp/`，由 `to-md-mcp` 取代，迁移方法见 README。
- **单向分层与设置唯一真源归一**：建立 `lib/settings.js` 统一管理 `chrome.storage.sync` 默认值与导出器选项加载，抽出弹窗复制/Obsidian 交接模块（`popup/copy-actions.js`），与 `arxiv-md` / `journal-md` 统一共享基础设施并通过 `eslint` 分层规则与 AST 架构边界测试（`scripts/test-architecture-boundaries.js`）防回归。

## [1.7.0] - 2026-12-22

### 新增
- **收藏夹 / 专栏「只导新增」**：收藏夹和专栏页的快捷栏新增「只导新增」开关。开启后只导出上次成功保存之后新增的条目，标题带「新增 日期」，弹窗提示「新增 N 条，已跳过 M 条导出过的」；没有新内容时给出琥珀色提示而不是报错。已导出记录保存在本机 `chrome.storage.local`（每个来源最多 10000 条、最多 50 个来源、合计最多 10 万条），只有文件真正下载完成或直存成功后才记账，失败或在另存为对话框里取消的导出下次还会再导；新条目多于条数上限时，剩下的下次接着导；翻页中途失败或没能翻到底时会提示「没能查完」，不会误报没有新内容。复制和 Agent 导出不受这个开关影响。

### 改进
- **直存优先**：本地 Vault 可用时「直存知识库」成为弹窗主按钮，「导出 Markdown」降为次按钮；按钮真实移动 DOM，Tab 与读屏顺序和视觉一致。直存按钮的配色从绿色改回品牌色。
- **英文快捷开关更短**：英文界面的快捷开关改为「Images」「Comments」，完整说明放进 tooltip，避免 320 宽下换行。

### 修复
- 直存知识库后，「导出 Markdown」按钮的文字不再停在「正在导出…」。

### 内部
- MCP 桥接的连接层抽到与 arxiv-md / journal-md 字节一致的 `lib/mcp-connection.js`、`lib/mcp-protocol.js`，站点差异集中在 `lib/mcp-identity.js`。随之统一的英文报错文案：「Local MCP server is not connected」「…not enabled on the local MCP server」「Failed to save to vault」。直存等待上限为 60 秒。

## [1.6.3] - 2026-12-17

### 改进与清理
- **悬浮球 Shadow DOM 隔离**：页面内悬浮球与读屏播报区迁入开放 Shadow DOM（`#zhihu-md-ball-host` + `:host { all: initial }`），通过 `MutationObserver` 同步知乎 `data-theme`，彻底隔离知乎宿主页面样式与全局 `:focus { outline: none !important }` 重置，不再向知乎页面注入全局 CSS。
- **设置页与无障碍优化**：对齐侧栏标签与右侧主标题（「页面与交互」「导出与格式」），侧栏底部补齐「改动自动保存」提示；三仓共享的 `ui-v3.css` 扩大开关点击热区至 `46×34px`（满足 WCAG 2.2 AA `≥24×24px`）；窄屏横向导航栏隐藏原生滚动条并增加右侧渐隐提示；移除静态设置卡片冗余阴影。
- **工程清理与商店素材刷新**：删除不再引用的废弃样式 `ui-v2.css`、`series.css`；刷新 README 与 Chrome Web Store 截图至当前 v3 界面。

## [1.6.2] - 2026-12-15

### 修复与改进
- **配对 Token 可粘贴**：设置页的 Pairing Token 不再只读，可以直接粘贴 `npx to-md-mcp init` 生成的共享 Token；格式不对（需 16–128 位字母、数字、`-` 或 `_`）时保留原 Token 并就地提示。修复了按 `to-md-mcp` 文档操作却无法完成配对的问题。
- **接入说明改为统一 MCP**：设置页的 MCP 说明、错误提示与「复制配置」改为 `npx -y to-md-mcp`（共享 `TO_MD_TOKEN`），不再引导克隆仓库运行 `mcp/bin.js`。
- **设置页重复字段**：「知识库子目录」此前在「导出」面板里多渲染了几份、且共用同一个元素 id，在某些位置填写不会被保存。现在只保留 Agent / MCP 面板中的一份，并加了禁止重复 id 的测试。
- **文档截图更新**：README 的弹窗与设置页截图换成当前 v1.6 界面。

## [1.6.1] - 2026-12-14

### 修复与改进
- **MCP 桥接加固**：为 `export_url` 中的 `tabs.query` 增加通配符与异常兜底，防止含查询参数或特殊字符的链接触发 `Invalid url pattern` 中断导出；将首次断线重连退避从 `2000ms` 降至 `500ms`，加速 `to-md-mcp` Broker 故障转移恢复。
- **依赖安全**：修复 `css-what` 安全告警（`npm audit` 零高危/中危漏洞）。

## [1.6.0] - 2026-12-12

### 新增
- **知识库子目录与批量 MCP 工具**：直存知识库支持自定义子目录（`vaultSubdir`）、最近导出记录一键清空、导出结果预估 LLM Token 统计，以及 `zhihu_batch_save`（含 `split_export` 按篇拆分并发落盘）。
- **统一路由接入**：支持通过零依赖统一包 `npx -y to-md-mcp`（[Tendo33/to-md-mcp](https://github.com/Tendo33/to-md-mcp)）一条配置接管知乎、arXiv 与期刊三款扩展。

### 改进
- **WCAG 320px 回流与零警告检查**：弹窗窄屏布局优化，ESLint 全仓零警告；全套单元测试升级为并发运行器（`scripts/run-tests.js`），反馈速度提升显著。
- **桥接健壮性与隐私说明**：加固 `mcp/ws-bridge.js` 超时与优雅停机连接清理，并在 `PRIVACY.md` 补充可选 `127.0.0.1:17389` 本地桥接说明。

## [1.5.0] - 2026-12-07

### 新增

- **v3 界面重构与苹果级统一动效体系**：全新 `ui-v3.css` 视觉语言（浅色/深色手动切换 + 跟随系统），弹窗新增快捷选项栏（打包图片、含精选评论、按篇拆分、Obsidian 格式），设置页升级为双栏侧边导航，统一按压/回弹、开关拉伸、分段滑动指示条、浮球防抖与 `prefers-reduced-motion` 适配。
- **Agent / MCP 本地桥接与直存知识库（Direct Vault Save）**：零额外浏览器权限，通过本机 `ws://127.0.0.1` + 32 位 Pairing Token 供 Claude Code / Cursor / Claude Desktop 读取或保存知乎内容；服务端配置 `--vault-dir` 或 `ZHIHU_MD_VAULT_DIR` / `TO_MD_VAULT_DIR` 后，弹窗支持一键直存 Markdown 与未压缩图片到知识库目录（严格防路径穿越）。
- **自定义输出格式与页面扩展**：支持自定义文件名模板、Obsidian YAML Front Matter 与自定义标签、问题页最低赞同数过滤、精选评论导出（含 DOM 兜底）、想法 `/pin/*`、收藏夹 `/collection/*`、专栏目录 `/column/*` 导出，以及收藏夹/专栏按篇拆分导出（`INDEX.md` + `01-*.md`）。

### 改进

- **核心管线提速**：MCP WebSocket 帧解析器升级为零拷贝 $O(N)$ 分片队列 + 32-bit 字级 XOR（8 MB 负载提速 ~89×）；ZIP 打包升级 Slice-by-8 CRC-32；图片下载升级为 URL 去重 + 6 并发有界池 + 45 秒总预算超时保护。
- 工程工具链升级：迁移至 ESLint v10 Flat Config，更新双主题 README 展示。

### 修复

- 修复知乎评论 API 403/404 时的 DOM 兜底采集，修复窄弹窗溢出问题。

## [1.4.1] - 2026-12-04

### 修复

- 修复 Chrome / Edge 下当浏览器中安装了其他监听 `downloads.onDeterminingFilename` 的扩展时，导出文件名被重置为 `下载.md`（或 `download.md`）的问题：改用本地离屏页的 Blob 下载链接保留原始标题文件名，同时保持弹窗「在文件夹中显示」功能可用。
- 修复文章标题中包含 `.md` 时打包图片 ZIP 文件名被误替换的问题。
- 修复暗色模式下的文字与控件对比度，移除旧版 `shared.css`。

### 改进

- 弹窗与设置页支持中英文界面多语言。
- 问题页回答抓取并行化，精简并提速 ZIP 导出流程。

## [1.4.0] - 2026-12-01

### 新增

- 单篇导出能确定作者主页时，Front Matter 增加 `author_url`。问题页、首页推荐和关注动态在每条内容下多一行「作者主页」。匿名用户没有主页时不写。回答链接失效后，还可以从作者主页找回内容。
- 设置页可以指定 ZIP 里的图片文件夹名，默认仍是 `images`。Markdown 里的图片路径和压缩包里的目录用同一个名字。复制导出、信息流和热榜不受影响。

## [1.3.1] - 2026-11-29

### 修复

- 弹窗页脚：快捷键一段不再被压缩。快捷键设得很长时，只截右侧「右键菜单也能导出」的尾巴，版本号保持完整。

## [1.3.0] - 2026-11-29

### 改进

- 「最近导出」里成功下载过的文件现在可以在记录行尾直接打开所在的文件夹，不用再回到下载目录里找。
- 问题页和首页 / 关注信息流到了「最多导出条数」或超时没取完时，弹窗会说明已导出多少条、去哪里调高上限；不再只在文件开头写 `truncated: true`。

## [1.2.1] - 2026-11-13

### 改进

- 界面刷新（与 arXiv to Markdown、Journal to Markdown 同一套视觉）：弹窗改成一张白纸，当前页面是一块浅色面板，「最近导出」是细线容器；次按钮改为无边浅色块，主按钮纯色，开关、分段选择、数字框统一为 8–14px 圆角。设置页分组改为细线容器。知乎页面上的悬浮球提示框同步换成 10px 圆角和新中性色。浅色 / 深色都重新校对了对比度。
- Chrome / Edge 包不再带 `browser_specific_settings`；Firefox 包只留 `background.scripts`，并声明 Firefox 140 及以上。与 arXiv to Markdown、Journal to Markdown 相同。
- `npm run package` 同时打出 Chrome / Edge 与 Firefox 两个 zip（`build/zhihu-md-v<version>-chrome.zip`、`-firefox.zip`）和 `build/SHA256SUMS.txt`。发版只在 `v*` 标签上运行，并核对标签与 `package.json`、`manifest.src.json` 的版本。

## [1.2.0] - 2026-11-03

### 改进

- 视觉：主按钮改为纯色；关闭态开关改为描边轨道加小旋钮（深色模式下焦点环对比度达标）；弹窗里的置灰按钮更轻；空状态图标改为「此页不可用」；设置说明文字 13px。
- 设置页改用「to Markdown」系列统一外壳（与 arXiv to Markdown、Journal to Markdown 相同）：页头为图标、产品名、「设置」和版本号；设置分成「页面」「导出」两组卡片；页脚加上隐私一句话、GitHub / 反馈问题 / 隐私说明 / 更新日志链接和同系列入口。新增三仓库同源的 `lib/series.css`。
- 弹窗：无法读取当前标签页地址时，空状态也提示去哪些知乎页面导出，不再只写「无法访问当前页面」。
- 商店简短说明改写；新增 `docs/store-listing.md`。
- npm 包名与仓库名统一为 `zhihu-md`，`npm run package` 生成 `build/zhihu-md-v<version>.zip`。
- README 加上同系列一节；设置页截图更新。

## [1.1.10] - 2026-11-01

### 改进

- 权限全部在安装或更新时一次授予，使用时不再有任何确认或授权请求；不声明可选权限。
- 新增知乎图床主机权限 `https://*.zhimg.com/*`，开启「下载图片到本地」时后台能稳定取到图片打包，不再依赖图床返回跨域响应头。从旧版本更新时，浏览器会提示一次新增的站点访问权限。没有新增其他域名。
- 界面文案统一：不支持的页面会列出全部可导出页面（问题、回答、专栏文章、首页、关注、热榜）；设置项改名为「悬浮球」「最多导出条数」，说明更短；「复制中…」改为「正在复制…」，中文引号统一用「」。

## [1.1.9] - 2026-10-30

### 改进

- 界面视觉精修：弹窗主按钮、卡片、提示条、快捷键标签的阴影和描边更细致；当前页面卡片带品牌色浅底和状态圆点。
- 设置页页眉加上扩展图标和名称，卡片圆角、阴影和页脚底色更柔和。
- 悬浮导出球加上顶部高光和柔和的品牌色投影（深色下仍为中性投影），提示框投影更有层次。

## [1.1.8] - 2026-10-29

### 新增

- 商店名称和简介支持中英文。

### 修复

- 以 `//` 开头的图片在 Markdown 里写成 `https://` 地址（包括开启「下载图片」后没能下载或按规则保留在线链接的图片），本地打开 .md 时不再变成 file:// 断链。
- 部分导出时，悬浮导出球的读屏文字也会说明有多少张图片没能下载、多少张保留为在线链接，和弹窗提示一致。
- 图片没能下载时的提示统一改为「N 张图片未能下载，已保留在线链接」（弹窗、悬浮导出球和读屏文字一致）；部分导出的读屏文字里，导出概况和图片情况之间改用「；」分隔。
- 知乎图床（zhimg.com）的 http 图片写进 Markdown 时改用 `https://`；其他网站的 http 图片地址保持不变。
- 「最大下载条数」按说明最多 1000 条：设置页输入框限制为 1000，保存时超过 1000 的数字改成 1000；以前保存过或从其他设备同步来的更大数字，导出时也按 1000 条算。填 0 表示上限内不限：问题页和信息流都最多 1000 条。设置页输入超过 1000 时，保存后提示「超过上限，已保存为 1000」；输入负数或小于 1 的小数时保存为 1，并提示「需为 0 或正整数，已保存为 1」。
- 首页推荐和关注动态导出时，如果滚动停在上限、滚动超时，或页面上的卡片超过上限被截掉，文首和问题页一样写 `truncated: true`；只有连续 3 轮没有新卡片且全部导出时才不写。
- Chrome / Edge 包的 manifest 不再带 `background.scripts`，Chrome 扩展页不再提示「'background.scripts' requires manifest version of 2 or lower」。Firefox 包另用 `npm run build:firefox` 构建到 `dist-firefox/`，保留 `background.scripts`。

### 改进

- 右键菜单和快捷键说明的中文统一为「导出本页为 Markdown」「复制本页为 Markdown」，知乎链接上的菜单改为「导出链接的知乎页面为 Markdown」；英文版改为「Export this page as Markdown」「Export linked Zhihu page as Markdown」。
- 设置页按设计稿重做：开关只显示一个圆钮，标题改为「最大下载条数」并加单位「条」，三项说明换成新文案；保存后在页脚显示「✓ 已保存」；标签可点击，开关对读屏软件报为「开关」。
- 悬浮导出球的悬停提示框上下内边距由 5px 改为 6px，符合界面 2 的倍数间距规范。
- 英文界面下，悬浮导出球的悬停提示、读屏文字、进度和成功/失败提示改为英文（如「Click to export · Right-click to copy」）；中文界面文案不变。
- 深色模式下（知乎夜间模式或系统深色）悬浮导出球改用 #1a6ae0 底色白色图标，悬停提示框改为深底浅字，在深色页面上更清晰。

## [1.1.7] - 2026-10-29

### 新增

- 右键菜单：在专栏文章、问题 / 回答、热榜、关注页和首页右键可「导出本页为 Markdown」「复制本页 Markdown」，选中文字可「复制选中内容为 Markdown」；在任意网站右键指向知乎问题、回答或专栏文章的链接，可「打开并导出这个知乎链接」。
- 快捷键导出当前页。新安装默认 `Alt+Shift+K`（macOS 为 `Option+Shift+K`）；Windows / Linux 上 Chrome 把 `Alt+Shift+Z` 留给了标签组，旧快捷键注册不上。已安装用户保留原有快捷键，以弹窗底栏显示为准。
- 没有分配快捷键时，弹窗底栏显示「快捷键未设置 · 去设置」，点击打开浏览器的快捷键设置页（Firefox 显示文字提示）。
- 弹窗显示最近 3 条导出记录。

### 改进

- 弹窗改版：当前页卡片、导出 / 复制按钮、出错时直接显示原因并可重试。
- 导出失败时说明具体原因：页面还没加载完、需要登录、需要安全验证或被知乎限流。
- 悬浮导出球改为 M↓ 图标加进度环，导出中、成功、失败一眼可分；支持键盘操作和读屏。
- 导出过程统一显示「正在导出…」；设置项更名为「悬浮导出球」并写明出现位置；设置页数字输入框加了可见边框；支持深色模式。
- 批量导出问题回答时，如果中途有一页加载失败，会提示「已导出 N/M 条，部分失败」，文件末尾也会注明内容不完整，不再显示成「已导出」。
- 开启「下载图片」时，下载失败的图片在 Markdown 里保留原始在线链接，不再留下打不开的 images/ 路径，并提示「N 张图片下载失败，已保留在线链接」；打包的图片按实际格式命名（例如 .jpg 链接实际是 PNG 时存为 .png）。SVG、ico、无法识别格式和非知乎图床（zhimg.com）的图片不打包，保留在线链接，单独提示「N 张图片保留为在线链接」，不算下载失败；http 和 // 开头的知乎老图改用 https 下载。部分导出时「打开」按钮放在警告提示里。
- 最近导出里同一标题只保留最新一条；出错提示显示时最近导出缩为 2 条。

### 变更

- 最低支持版本提高到 Chrome 121（为支持 Firefox 加入了 MV3 `background.scripts`，Chrome 121 之前会报错）。Chrome 111–120 将无法安装或更新到此版本。

### 修复

- 知乎跳转链接（link.zhihu.com）还原成真实地址；带括号的链接、mailto: 和 tel: 链接导出后可以正常点击。
- 链接卡片各占一段，卡片标题里的 `<`、`*`、`[` 等字符原样保留。
- 正文里像 `<标签>` 这样的文字在 Markdown 预览里不再被吞掉；标题开头的「1.」不再被多余转义。
- 回答页和专栏页对尖括号文字的处理一致；空段落、代码块空行、协议相对链接等格式问题已修正，支持参考文献脚注。
- 热榜导出的 front matter `url` 与其他导出器一样加了引号。

## [1.1.6] - 2026-10-10

### Fixed

- Hot-list export keeps one row per item. The title no longer includes the excerpt, and the heat metric no longer includes the share control.
- Question export loads later answers from the Zhihu question feed API. A partial file sets `truncated: true`. A limit of 0 downloads as many answers as the page declares, up to 1000.
- Answer export uses the answer's own id and author. An empty avatar link is not the author name, and a cited answer is not the item itself.
- Feed cards expand only 阅读全文, 展开, or 显示全部. Titles come from the card heading, and relative times such as 昨天 and 3 小时前 are kept.
- Display math, link-card titles, raw video elements, and lazy images follow the current article markup.

### Changed
- On a question page the preview button says you pick answers, on a collection or column it says items, and the preview counts them that way: “3 of 20 answers” instead of “3 of 30 parts”.
- Asking about several open tabs is said plainly: “Include 2 other tabs”, with a link that shows which ones before you tick anything. When there is only one, its title is shown.

- Front matter quotes `title`, `url`, `author`, `created`, and `edited`.
- Question downloads pack images when local image download is enabled. Copy still keeps remote image URLs.
- Question subpaths such as `/question/.../log` are not treated as question pages.

## [1.1.5] - 2026-09-28

### Fixed

- The action popup stays 360px wide. Viewport units made Chrome collapse it into a strip, so the title, status, and buttons wrapped.

## [1.1.4] - 2026-09-28

### Changed

- `npm run build` writes the unpacked extension to `dist/`. `npm run package` writes `build/zhihu-to-markdown-v<version>.zip`.
- A `v*` tag publishes that zip with the same GitHub Release workflow as arXiv to Markdown.
- The docs index follows the same order: usage, architecture, one click, then build and release.

## [1.1.3] - 2026-09-28

### Added

- Copy Markdown from the popup, or by right-clicking the floating button. Clicking the button still downloads.
- Copy keeps working after the button has been dragged, and after a long question or feed export.

### Changed

- Content script, popup, options, and background are bundled. Load `dist/` after `npm run build`. The store zip is `build/zhihu-to-markdown-v<version>.zip`.
- The floating button only watches direct children of `document.body`.

### Fixed

- Page detection rejects lookalike hosts, and answer export targets the answer in the URL.
