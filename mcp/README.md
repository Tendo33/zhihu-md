# Zhihu to Markdown MCP Server

> [!TIP]
> **推荐使用 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp)。** `npx -y to-md-mcp` 一条配置同时接管知乎、arXiv 与期刊三款扩展，无需克隆仓库。先运行 `npx to-md-mcp init`，再把它打印的 Token 粘贴到扩展「设置 → Agent / MCP 桥接 → Pairing Token」。下面的独立服务仍然可用。

让 Claude Code、Cursor、Claude Desktop 等 AI Agent 通过已登录的本地 **Zhihu to Markdown** 浏览器扩展直接读取知乎页面，或将 Markdown 与图片（未压缩，直接可用）落盘到指定目录。

## 工作原理

```
AI Agent (Claude Code / Cursor / Claude Desktop)
    ↕ MCP (JSON-RPC 2.0 over stdio)
本地 MCP Server (`node mcp/bin.js`)
    ↕ 本地 WebSocket (`ws://127.0.0.1:17389` + Pairing Token 鉴权)
Chrome / Firefox 扩展 (`Zhihu to Markdown`)
    ↕ 复用浏览器登录态 + 完整导出规则
直接写入指定本地目录 (`*.md` + `images/`)
```

- **零额外扩展权限**：不申请 `nativeMessaging` 或全站权限，仅在设置页手动开启后连接本机回环地址 `127.0.0.1`。
- **隐私安全**：只监听 `127.0.0.1`，校验扩展 Origin 与 Pairing Token，所有内容仅在本机流转。

## 快速配置

### 方式 A：推荐 — 统一路由 `to-md-mcp`（免 clone，一条配置接管三款插件）

使用统一零依赖包 [`to-md-mcp`](https://github.com/Tendo33/to-md-mcp) 同时桥接 `zhihu-md`（17389）、`arxiv-md`（17390）与 `journal-md`（17391）：

```bash
npx to-md-mcp init
```

然后在 Claude Code / Cursor / Claude Desktop 中添加：

```json
{
  "mcpServers": {
    "to-md": {
      "command": "npx",
      "args": ["-y", "to-md-mcp"]
    }
  }
}
```

### 方式 B：仅单独使用本仓库 `mcp/bin.js`

1. 打开浏览器扩展的 **设置 → Agent / MCP 桥接**。
2. 打开 **启用本地 MCP 桥接** 开关，记下端口（默认 `17389`）与自动生成的 Pairing Token（或点击「一键复制 MCP 配置」）。
3. 将配置添加到你的 Agent 客户端（如 `.mcp.json` / `~/.cursor/mcp.json` / `claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "zhihu-md": {
      "command": "node",
      "args": ["/绝对路径/zhihu-md/mcp/bin.js"],
      "env": {
        "ZHIHU_MD_PORT": "17389",
        "ZHIHU_MD_TOKEN": "从扩展设置页复制的Token"
      }
    }
  }
}
```

也可以运行下面命令直接打印带当前绝对路径的配置：

```bash
node mcp/bin.js --print-config --token <你的Token>
```

## 提供的 MCP Tools

| Tool | 说明 | 依赖扩展 |
| --- | --- | --- |
| `zhihu_save_url` | 给定知乎链接（专栏/回答/问题/想法/收藏夹/专栏目录/热榜），保存 `.md` 与可选本地图片到 `output_dir` | 是 |
| `zhihu_read_url` | 读取知乎链接并直接返回带 Front Matter 的 Markdown 给 Agent 分析/总结 | 是 |
| `zhihu_save_active_tab` | 读取或保存浏览器当前激活的知乎标签页（“把我正看的这篇知乎存进笔记”） | 是 |
| `zhihu_convert_html` | 纯离线将知乎 HTML 转换为标准 Markdown（复用扩展同源 Turndown 规则），可选落盘 | 否（离线可用） |
