/**
 * Zhihu-MD Model Context Protocol (MCP) Server
 *
 * Implements JSON-RPC 2.0 over stdio (MCP spec 2024-11-05) so Claude Code,
 * Cursor, Claude Desktop, and other AI agents can directly read and save
 * Zhihu content via the authenticated local browser extension bridge.
 */

import { saveMarkdownToDisk, saveSplitFilesToDisk } from './file-writer.js';
import { convertZhihuHtml } from './html-converter.js';
import { estimateMarkdownStats } from '../lib/export-options.js';

export const MCP_SPEC_VERSION = '2024-11-05';
export const SERVER_INFO = Object.freeze({
  name: 'zhihu-md-mcp',
  version: '1.5.0',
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
        min_vote_count: { type: 'integer', description: 'Skip question answers below this upvote threshold (0 = no filter)' },
        split_export: { type: 'boolean', description: 'Split collection/column directory exports into one .md per item plus INDEX.md (default: false)' },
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
        min_vote_count: { type: 'integer', description: 'Skip question answers below this upvote threshold (0 = no filter)' },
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
  {
    name: 'zhihu_batch_save',
    description: 'Fetch and save multiple Zhihu URLs to output_dir with bounded concurrency and per-URL error isolation.',
    inputSchema: {
      type: 'object',
      properties: {
        urls: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of Zhihu URLs to save (max 25 per call)',
        },
        output_dir: { type: 'string', description: 'Local directory where the .md files will be written' },
        concurrency: { type: 'integer', description: 'Parallel exports (1-3, default: 2)' },
        download_images: { type: 'boolean', description: 'Download images locally alongside Markdown (default: false)' },
        image_dir: { type: 'string', description: 'Subfolder name for images (default: images)' },
        max_answers: { type: 'integer', description: 'Maximum answers/items for multi-item pages' },
        min_vote_count: { type: 'integer', description: 'Minimum upvote threshold for question answers' },
        split_export: { type: 'boolean', description: 'Split collection/column directory exports into one .md per item plus INDEX.md (default: false)' },
        include_comments: { type: 'boolean', description: 'Include top comments (default: false)' },
        max_comments: { type: 'integer', description: 'Maximum top comments (1-100)' },
        filename_template: { type: 'string', description: 'Optional filename template' },
        front_matter_style: { type: 'string', enum: ['standard', 'obsidian'], description: 'YAML Front Matter preset' },
        custom_tags: { type: 'string', description: 'Optional comma-separated YAML tags' },
        overwrite: { type: 'boolean', description: 'Overwrite existing files if present (default: true)' },
      },
      required: ['urls', 'output_dir'],
    },
  },
  {
    name: 'zhihu_bridge_status',
    description: 'Inspect the local Zhihu-MD browser extension bridge connection status, extension version, capabilities, and Direct Vault Save state.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

function extractBridgeOptions(args = {}) {
  const options = {};
  if (args.max_answers != null) options.maxAnswerCount = args.max_answers;
  if (args.min_vote_count != null) options.minVoteCount = args.min_vote_count;
  if (args.split_export != null) options.splitCollectionExport = Boolean(args.split_export);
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
      if (Array.isArray(exported.splitFiles) && exported.splitFiles.length > 0) {
        const splitSaved = await saveSplitFilesToDisk({
          outputDir: args.output_dir,
          subdir: exported.folderName || '',
          files: exported.splitFiles,
          overwrite: args.overwrite !== false,
        });
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              saved: true,
              split: true,
              output_dir: splitSaved.targetDir,
              saved_files: splitSaved.savedFiles.length,
              files: splitSaved.savedFiles,
              title: exported.title,
              author: exported.author,
              type: exported.type,
              url: exported.url,
              estimated_tokens: splitSaved.estimatedTokens,
            }, null, 2),
          }],
        };
      }
      const saved = await saveMarkdownToDisk({
        outputDir: args.output_dir,
        filename: exported.filename,
        content: exported.content,
        images: exported.images || [],
        imageDir: exported.imageDir || args.image_dir,
        overwrite: args.overwrite !== false,
      });
      const stats = estimateMarkdownStats(exported.content);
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
        estimated_tokens: stats.estimatedTokens,
        reading_minutes: stats.readingMinutes,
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
        const stats = estimateMarkdownStats(exported.content);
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
          estimated_tokens: stats.estimatedTokens,
          reading_minutes: stats.readingMinutes,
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
              estimated_tokens: saved.estimatedTokens,
              reading_minutes: saved.readingMinutes,
            }, null, 2),
          }],
        };
      }
      return {
        content: [{ type: 'text', text: converted.content }],
      };
    }

    if (name === 'zhihu_batch_save') {
      const list = Array.isArray(args.urls) ? args.urls.filter(Boolean).slice(0, 25) : [];
      if (!list.length) throw new Error('urls must be a non-empty array of Zhihu URLs');
      if (!args.output_dir) throw new Error('output_dir is required');
      const concurrency = Math.max(1, Math.min(3, Number(args.concurrency) || 2));
      const bridgeOpts = extractBridgeOptions(args);
      const results = new Array(list.length);
      let cursor = 0;

      const worker = async () => {
        while (cursor < list.length) {
          const idx = cursor++;
          const url = String(list[idx]);
          try {
            const exported = await bridge.call('export_url', {
              url,
              downloadImages: Boolean(args.download_images),
              options: bridgeOpts,
            });
            if (Array.isArray(exported.splitFiles) && exported.splitFiles.length > 0) {
              const splitSaved = await saveSplitFilesToDisk({
                outputDir: args.output_dir,
                subdir: exported.folderName || '',
                files: exported.splitFiles,
                overwrite: args.overwrite !== false,
              });
              results[idx] = {
                url,
                ok: true,
                split: true,
                output_dir: splitSaved.targetDir,
                saved_files: splitSaved.savedFiles.length,
                title: exported.title,
                author: exported.author,
                estimated_tokens: splitSaved.estimatedTokens,
              };
            } else {
              const saved = await saveMarkdownToDisk({
                outputDir: args.output_dir,
                filename: exported.filename,
                content: exported.content,
                images: exported.images || [],
                imageDir: exported.imageDir || args.image_dir,
                overwrite: args.overwrite !== false,
              });
              results[idx] = {
                url,
                ok: true,
                markdown_path: saved.markdownPath,
                saved_images: saved.savedImages.length,
                title: exported.title,
                author: exported.author,
                characters: exported.content.length,
                estimated_tokens: saved.estimatedTokens,
                reading_minutes: saved.readingMinutes,
              };
            }
          } catch (err) {
            results[idx] = {
              url,
              ok: false,
              error: err?.message || String(err),
            };
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
      const succeeded = results.filter((r) => r.ok);
      const failed = results.filter((r) => !r.ok);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            total: list.length,
            succeeded: succeeded.length,
            failed: failed.length,
            total_estimated_tokens: succeeded.reduce((acc, r) => acc + (r.estimated_tokens || 0), 0),
            results,
          }, null, 2),
        }],
      };
    }

    if (name === 'zhihu_bridge_status') {
      const status = typeof bridge.getStatus === 'function'
        ? bridge.getStatus()
        : {
          service: 'zhihu-md-mcp-bridge',
          connected: typeof bridge.isConnected === 'function' ? bridge.isConnected() : false,
          address: typeof bridge.getAddress === 'function' ? bridge.getAddress() : null,
          extension: typeof bridge.getExtensionInfo === 'function' ? bridge.getExtensionInfo() : null,
        };
      return {
        content: [{ type: 'text', text: JSON.stringify(status, null, 2) }],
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
    const safeWrite = (obj) => {
      try {
        output.write(JSON.stringify(obj) + '\n');
      } catch { /* ignore broken pipe */ }
    };
    const processLine = (raw) => {
      const line = raw.trim();
      if (!line) return;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        safeWrite({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        });
        return;
      }
      handleJsonRpc(parsed)
        .then((response) => {
          if (response) safeWrite(response);
        })
        .catch(() => { /* never crash stdio loop */ });
    };
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const raw = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        processLine(raw);
      }
    });
    input.on('end', () => {
      if (buffer.trim()) {
        const tail = buffer;
        buffer = '';
        processLine(tail);
      }
    });
  }

  return {
    handleJsonRpc,
    executeTool,
    attachStdio,
  };
}
