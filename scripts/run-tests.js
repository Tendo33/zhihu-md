/**
 * Parallel test runner for all `scripts/test-*.js` unit suites.
 * Usage:
 *   node scripts/run-tests.js            # run all tests concurrently
 *   node scripts/run-tests.js mcp zip    # run only test scripts matching substrings
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPTS_DIR, '..');

const filters = process.argv.slice(2).map((s) => s.toLowerCase()).filter(Boolean);
const allTests = fs.readdirSync(SCRIPTS_DIR)
  .filter((f) => f.startsWith('test-') && f.endsWith('.js'))
  .sort();

const selected = filters.length > 0
  ? allTests.filter((f) => filters.some((k) => f.toLowerCase().includes(k)))
  : allTests;

if (selected.length === 0) {
  console.error(`No test scripts matched filters: ${filters.join(', ')}`);
  process.exit(1);
}

const concurrency = Math.max(2, Math.min(8, os.cpus().length || 4));
const startedAt = Date.now();
const failures = [];
let passed = 0;
let cursor = 0;

function runOne(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(SCRIPTS_DIR, file)], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    child.on('close', (code) => {
      if (code === 0) {
        passed += 1;
        if (out) {
          for (const line of out.split(/\r?\n/)) {
            if (line.startsWith('rendered check:')) console.log(line);
          }
        }
      } else {
        failures.push({ file, code, out: out.trim(), err: err.trim() });
      }
      resolve();
    });
  });
}

async function worker() {
  while (cursor < selected.length) {
    const idx = cursor++;
    await runOne(selected[idx]);
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, worker));

const elapsedMs = Date.now() - startedAt;
if (failures.length > 0) {
  for (const f of failures) {
    console.error(`\n[FAIL] ${f.file} (exit ${f.code})`);
    if (f.out) console.error(f.out);
    if (f.err) console.error(f.err);
  }
  console.error(`\n${failures.length}/${selected.length} test scripts failed in ${elapsedMs}ms`);
  process.exit(1);
}

console.log(`All ${passed} test scripts passed in ${elapsedMs}ms (concurrency=${concurrency})`);
