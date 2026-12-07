#!/usr/bin/env node
/**
 * CLI entrypoint for the Zhihu-MD local MCP Server.
 *
 * Usage:
 *   ZHIHU_MD_TOKEN=<token> node mcp/bin.js
 *   node mcp/bin.js --port 17389 --token <token>
 *   node mcp/bin.js --print-config --token <token>
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MCP_PORT, buildMcpClientConfig, normalizeMcpPort } from '../lib/mcp-protocol.js';
import { createWsBridgeServer } from './ws-bridge.js';
import { createMcpServer } from './server.js';

function parseArgs(argv) {
  const out = {
    port: process.env.ZHIHU_MD_PORT || DEFAULT_MCP_PORT,
    token: process.env.ZHIHU_MD_TOKEN || '',
    vaultDir: process.env.ZHIHU_MD_VAULT_DIR || process.env.TO_MD_VAULT_DIR || '',
    printConfig: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--print-config') out.printConfig = true;
    else if (a === '--port' && argv[i + 1]) out.port = argv[++i];
    else if (a.startsWith('--port=')) out.port = a.slice(7);
    else if (a === '--token' && argv[i + 1]) out.token = argv[++i];
    else if (a.startsWith('--token=')) out.token = a.slice(8);
    else if (a === '--vault-dir' && argv[i + 1]) out.vaultDir = argv[++i];
    else if (a.startsWith('--vault-dir=')) out.vaultDir = a.slice(12);
  }
  out.port = normalizeMcpPort(out.port).port;
  return out;
}

const args = parseArgs(process.argv.slice(2));
const scriptPath = path.resolve(fileURLToPath(import.meta.url));

if (args.printConfig) {
  process.stdout.write(buildMcpClientConfig({
    port: args.port,
    token: args.token,
    scriptPath,
  }) + '\n');
  process.exit(0);
}

const logger = {
  info: (...parts) => process.stderr.write(`[zhihu-md-mcp] ${parts.join(' ')}\n`),
  warn: (...parts) => process.stderr.write(`[zhihu-md-mcp WARN] ${parts.join(' ')}\n`),
  error: (...parts) => process.stderr.write(`[zhihu-md-mcp ERROR] ${parts.join(' ')}\n`),
};

const bridge = createWsBridgeServer({
  port: args.port,
  token: args.token,
  vaultDir: args.vaultDir,
  logger,
});

const mcp = createMcpServer({ bridge });

try {
  const addr = await bridge.start();
  logger.info(`Local WebSocket bridge listening on ws://${addr.host}:${addr.port}`);
  if (args.vaultDir) {
    logger.info(`Direct Vault Save enabled -> ${path.resolve(args.vaultDir)}`);
  }
  if (!args.token) {
    logger.warn('ZHIHU_MD_TOKEN is empty; set a pairing token from extension Settings for authentication.');
  }
} catch (err) {
  logger.error(`Failed to start local bridge on port ${args.port}: ${err.message}`);
  process.exit(1);
}

mcp.attachStdio(process.stdin, process.stdout);

const shutdown = async () => {
  await bridge.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
