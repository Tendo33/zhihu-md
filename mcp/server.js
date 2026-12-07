/**
 * Zhihu-MD Model Context Protocol (MCP) Server
 *
 * Implements JSON-RPC 2.0 over stdio (MCP spec 2024-11-05) so Claude Code,
 * Cursor, Claude Desktop, and other AI agents can directly read and save
 * Zhihu content via the authenticated local browser extension bridge.
 */

import { saveMarkdownToDisk } from './file-writer.js';
import { convertZhihuHtml } from './html-converter.js';

export const MCP_SPEC_VERSION = '2024-11-05';
export const SERVER_INFO = Object.freeze({
  name: 'zhihu-md-mcp',
  version: '2.0.0',
});

export const MCP_TOOLS = [
  {
    name: 'zhihu_save_url',
    description: 'Fetch a Zhihu page (column article, answer, question, pin, collection, column directory, or hot list) through the authenticated Zhihu-MD browser extension and save it as Markdown (with optional local images) to output_dir.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Zhihu URL to export (e.g. https://zhuanlan.zhihu.com/p/123456 or https://www.zhihu.com/question/123/answer/456)' },
        output_dir: { type: 'string', description: 'Local directory where the .md file (and optional images folder) will be written' },
        download_images: { type: 'boolean', description: 'Download Zhihu images into a local subfolder alongside the Markdown file (default: false)' },
        image_dir: { type: 'string', description: 'Subfolder name for downloaded images (default: images)' },
        max_answers: { type: 'integer', description: 'Maximum answers/items to export for question, collection, or column directory pages (1-1000)' },
        include_comments: { type: 'boolean', description: 'Append top Zhihu comments to exported article/answer/pin (default: false)' },
        max_comments: { type: 'integer', description: 'Maximum top comments to append when include_comments is true (1-100)' },
        filename_template: { type: 'string', description: 'Optional filename template using {title}, {author}, {date}, {type}' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset: standard or obsidian' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
      required: ['url', 'output_dir'],
    },
  },
  {
    name: 'zhihu_read_url',
    description: 'Fetch a Zhihu page through the authenticated Zhihu-MD browser extension and return its Markdown content (with YAML Front Matter) directly to the agent without writing to disk.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Zhihu URL to read' },
        max_answers: { type: 'integer', description: 'Maximum answers/items for question, collection, or column directory pages' },
        include_comments: { type: 'boolean', description: 'Include top comments section (default: false)' },
        max_comments: { type: 'integer', description: 'Maximum top comments (1-100)' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset' },
      },
      required: ['url'],
    },
  },
  {
    name: 'zhihu_save_active_tab',
    description: 'Export the Zhihu page currently open in the user\'s active browser tab. If output_dir is provided, writes the Markdown (and optional images) to disk; otherwise returns the Markdown content directly.',
    inputSchema: {
      type: 'object',
      properties: {
        output_dir: { type: 'string', description: 'Optional local directory to save the exported Markdown file' },
        download_images: { type: 'boolean', description: 'Download images locally when saving to output_dir (default: false)' },
        image_dir: { type: 'string', description: 'Subfolder name for images (default: images)' },
        include_comments: { type: 'boolean', description: 'Append top comments (default: false)' },
        max_comments: { type: 'integer', description: 'Maximum top comments (1-100)' },
        filename_template: { type: 'string', description: 'Optional filename template' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
    },
  },
  {
    name: 'zhihu_convert_html',
    description: 'Convert raw Zhihu HTML offline using Zhihu-MD\'s Turndown rules (LaTeX math, code blocks, tables, link unwrapping, Front Matter). Works even without the browser extension connected. Optionally writes to output_dir.',
    inputSchema: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'Raw HTML content of a Zhihu page or article fragment' },
        url: { type: 'string', description: 'Source Zhihu URL (helps detect page type and populate Front Matter)' },
        title: { type: 'string', description: 'Optional override title' },
        author: { type: 'string', description: 'Optional override author' },
        output_dir: { type: 'string', description: 'Optional local directory to save the converted Markdown file' },
        filename_template: { type: 'string', description: 'Optional filename template' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        overwrite: { type: 'boolean', description: 'Overwrite existing file if present (default: true)' },
      },
      required: ['html'],
    },
  },
];

function extractBridgeOptions(args = {}) {
  const options = {};
  if (args.max_answers != null) options.maxAnswerCount = args.max_answers;
  if (args.include_comments != null) options.includeComments = Boolean(args.include_comments);
  if (args.max_comments != null) options.maxComments = args.max_comments;
  if (args.filename_template) options.filenameTemplate = args.filename_template;
  if (args.front_matter_style) options.frontMatterStyle = args.front_matter_style;
  if (args.custom_tags != null) options.customTags = args.custom_tags;
  if (args.image_dir) options.imageDir = args.image_dir;
  return options;
}

/**
 * Create an MCP JSON-RPC request handler wired to a WebSocket bridge instance.
 */
export function createMcpServer({ bridge }) {
  async function executeTool(name, args = {}) {
    if (name === 'zhihu_save_url') {
      const exported = await bridge.call('export_url', {
        url: args.url,
        downloadImages: Boolean(args.download_images),
        options: extractBridgeOptions(args),
      });
      const saved = await saveMarkdownToDisk({
        outputDir: args.output_dir,
        filename: exported.filename,
        content: exported.content,
        images: exported.images || [],
        imageDir: exported.imageDir || args.image_dir,
        overwrite: args.overwrite !== false,
      });
      const summary = {
        saved: true,
        markdown_path: saved.markdownPath,
        image_dir_path: saved.imageDirPath,
        saved_images: saved.savedImages.length,
        failed_images: exported.failedImages || 0,
        kept_images: exported.keptImages || 0,
        title: exported.title,
        author: exported.author,
        type: exported.type,
        url: exported.url,
        characters: exported.content.length,
        truncated: exported.truncated || null,
        partial: exported.partial || null,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
      };
    }

    if (name === 'zhihu_read_url') {
      const exported = await bridge.call('export_url', {
        url: args.url,
        downloadImages: false,
        options: extractBridgeOptions(args),
      });
      return {
        content: [{ type: 'text', text: exported.content }],
      };
    }

    if (name === 'zhihu_save_active_tab') {
      const wantSave = Boolean(args.output_dir);
      const exported = await bridge.call('export_active_tab', {
        downloadImages: wantSave && Boolean(args.download_images),
        options: extractBridgeOptions(args),
      });
      if (wantSave) {
        const saved = await saveMarkdownToDisk({
          outputDir: args.output_dir,
          filename: exported.filename,
          content: exported.content,
          images: exported.images || [],
          imageDir: exported.imageDir || args.image_dir,
          overwrite: args.overwrite !== false,
        });
        const summary = {
          saved: true,
          markdown_path: saved.markdownPath,
          image_dir_path: saved.imageDirPath,
          saved_images: saved.savedImages.length,
          title: exported.title,
          author: exported.author,
          type: exported.type,
          url: exported.url,
          characters: exported.content.length,
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
        };
      }
      return {
        content: [{ type: 'text', text: exported.content }],
      };
    }

    if (name === 'zhihu_convert_html') {
      const converted = convertZhihuHtml({
        html: args.html,
        url: args.url,
        title: args.title,
        author: args.author,
        frontMatterStyle: args.front_matter_style,
        customTags: args.custom_tags,
        filenameTemplate: args.filename_template,
      });
      if (args.output_dir) {
        const saved = await saveMarkdownToDisk({
          outputDir: args.output_dir,
          filename: converted.filename,
          content: converted.content,
          overwrite: args.overwrite !== false,
        });
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              saved: true,
              markdown_path: saved.markdownPath,
              title: converted.title,
              author: converted.author,
              type: converted.type,
              characters: converted.content.length,
            }, null, 2),
          }],
        };
      }
      return {
        content: [{ type: 'text', text: converted.content }],
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  }

  /**
   * Handle a single JSON-RPC 2.0 request object.
   * Returns a response object, or null for notifications.
   * @param {object} request
   * @returns {Promise<object|null>}
   */
  async function handleJsonRpc(request) {
    if (!request || typeof request !== 'object') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }
    const { id, method, params } = request;
    const isNotification = id === undefined;

    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_SPEC_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      }

      if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
        return null;
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        };
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const result = await executeTool(toolName, toolArgs);
          return { jsonrpc: '2.0', id, result };
        } catch (toolErr) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: toolErr?.message || String(toolErr) }],
            },
          };
        }
      }

      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      if (isNotification) return null;
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err?.message || 'Internal error' },
      };
    }
  }

  /**
   * Attach newline-delimited JSON-RPC transport to readable/writable streams (stdio).
   */
  function attachStdio(input = process.stdin, output = process.stdout) {
    let buffer = '';
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          output.write(JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          }) + '\n');
          continue;
        }
        handleJsonRpc(parsed).then((response) => {
          if (response) output.write(JSON.stringify(response) + '\n');
        });
      }
    });
  }

  return {
    handleJsonRpc,
    executeTool,
    attachStdio,
  };
}
