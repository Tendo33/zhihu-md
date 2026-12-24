// 架构防回归守卫（基于 espree AST 解析）：零循环依赖、严格单向分层、零未解析导入、零孤立源码模块、导出器设置唯一真源
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import { loadExportSettings, loadSyncSettings } from '../lib/settings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIRS = ['background', 'content', 'lib', 'options', 'popup', 'preview', 'welcome', 'offscreen'];
const ENTRYPOINTS = new Set([
  'background/background.js',
  'content/content.js',
  'popup/main.js',
  'options/options.js',
  'welcome/welcome.js',
  'preview/preview.js',
  'offscreen/offscreen.js',
]);

function walkJs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, out);
    else if (ent.name.endsWith('.js') && !ent.name.endsWith('.min.js')) out.push(full);
  }
  return out;
}

function parseAst(code) {
  return espree.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
}

function extractImportSpecifiers(code) {
  const ast = parseAst(code);
  const specs = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (
      (node.type === 'ImportDeclaration' ||
        node.type === 'ExportNamedDeclaration' ||
        node.type === 'ExportAllDeclaration') &&
      node.source &&
      typeof node.source.value === 'string'
    ) {
      specs.push(node.source.value);
    } else if (
      node.type === 'ImportExpression' &&
      node.source &&
      node.source.type === 'Literal' &&
      typeof node.source.value === 'string'
    ) {
      specs.push(node.source.value);
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'range') continue;
      const val = node[key];
      if (Array.isArray(val)) val.forEach(visit);
      else if (val && typeof val.type === 'string') visit(val);
    }
  }
  visit(ast);
  return specs;
}

/** AST 检测是否直接调用了 chrome.storage.sync.get（覆盖可选属性链与可选调用 ?.()） */
function hasDirectSyncStorageGet(code) {
  const ast = parseAst(code);
  const unwrap = (n) => (n && n.type === 'ChainExpression' ? n.expression : n);
  const propName = (m) => {
    if (!m || m.type !== 'MemberExpression') return null;
    if (!m.computed && m.property?.type === 'Identifier') return m.property.name;
    if (m.computed && m.property?.type === 'Literal') return String(m.property.value);
    return null;
  };
  let found = false;
  function visit(node) {
    if (found || !node || typeof node !== 'object') return;
    const target = unwrap(node);
    if (target.type === 'CallExpression') {
      const mGet = unwrap(target.callee);
      if (propName(mGet) === 'get') {
        const mSync = unwrap(mGet.object);
        if (propName(mSync) === 'sync') {
          const mStorage = unwrap(mSync.object);
          if (propName(mStorage) === 'storage') {
            found = true;
            return;
          }
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'range') continue;
      const val = node[key];
      if (Array.isArray(val)) val.forEach(visit);
      else if (val && typeof val.type === 'string') visit(val);
    }
  }
  visit(ast);
  return found;
}

// 0. Self-test AST extractors
assert.deepEqual(
  extractImportSpecifiers([
    "// import './commented.js';",
    'export const A = "1";',
    "import('./dynamic.js');",
    "import './side.js';",
    "import{b}from'./tight.js';",
    "export { c } from './reexport.js';",
  ].join('\n')),
  ['./dynamic.js', './side.js', './tight.js', './reexport.js'],
);
assert.equal(hasDirectSyncStorageGet('chrome.storage.sync.get({})'), true);
assert.equal(hasDirectSyncStorageGet('chrome?.storage?.sync?.get?.({})'), true);
assert.equal(hasDirectSyncStorageGet('globalThis.chrome.storage.sync.get?.({})'), true);
assert.equal(hasDirectSyncStorageGet('// chrome.storage.sync.get({})'), false);

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const cand of [base, `${base}.js`]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return path.relative(ROOT, cand).split(path.sep).join('/');
    }
  }
  return `UNRESOLVED:${spec}`;
}

const files = SOURCE_DIRS.flatMap((d) => walkJs(path.join(ROOT, d)));
const adj = new Map();
const indeg = new Map();
const unresolved = [];

for (const f of files) {
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  if (!indeg.has(rel)) indeg.set(rel, 0);
  const deps = new Set();
  const src = fs.readFileSync(f, 'utf8');
  for (const spec of extractImportSpecifiers(src)) {
    const target = resolveImport(f, spec);
    if (!target) continue;
    if (target.startsWith('UNRESOLVED:')) unresolved.push(`${rel} -> ${target}`);
    else {
      deps.add(target);
      indeg.set(target, (indeg.get(target) || 0) + 1);
    }
  }
  adj.set(rel, [...deps]);
}

// 1. No unresolved imports
assert.deepEqual(unresolved, [], `Unresolved imports:\n${unresolved.join('\n')}`);

// 2. No circular dependencies
const visited = new Set();
const stack = new Set();
const cycles = [];
function dfs(u, trail) {
  visited.add(u);
  stack.add(u);
  for (const v of adj.get(u) || []) {
    if (stack.has(v)) cycles.push(trail.slice(trail.indexOf(v)).concat(v).join(' -> '));
    else if (!visited.has(v)) dfs(v, trail.concat(v));
  }
  stack.delete(u);
}
for (const u of adj.keys()) {
  if (!visited.has(u)) dfs(u, [u]);
}
assert.deepEqual(cycles, [], `Circular dependencies:\n${cycles.join('\n')}`);

// 3. Strict layer boundaries: all entry shells can only depend on lib, and lib cannot depend on any shell
const violations = [];
for (const [from, targets] of adj.entries()) {
  const layerA = from.split('/')[0];
  for (const to of targets) {
    const layerB = to.split('/')[0];
    if (layerA === layerB) continue;
    if (layerB !== 'lib') {
      violations.push(`[${layerA} -> ${layerB}] ${from} -> ${to}`);
    }
  }
}
assert.deepEqual(violations, [], `Layer boundary violations:\n${violations.join('\n')}`);

// 4. No orphan source modules
const orphans = [...indeg.entries()]
  .filter(([rel, deg]) => deg === 0 && !ENTRYPOINTS.has(rel))
  .map(([rel]) => rel);
assert.deepEqual(orphans, [], `Orphan source modules:\n${orphans.join('\n')}`);

// 5. Exporters must use lib/settings.js SSOT instead of raw chrome.storage.sync.get
const exporterDir = path.join(ROOT, 'content/modules/exporters');
const rawStorageExporters = walkJs(exporterDir)
  .filter((f) => hasDirectSyncStorageGet(fs.readFileSync(f, 'utf8')))
  .map((f) => path.relative(ROOT, f));
assert.deepEqual(rawStorageExporters, [], `Exporters bypassing lib/settings.js:\n${rawStorageExporters.join('\n')}`);

// 6. Verify lib/settings.js preserves stored settings when overrides pass undefined/null
{
  const fakeArea = {
    get: (_defaults, cb) => cb({
      maxAnswerCount: 50,
      filenameTemplate: '{author}-{title}',
      imageDir: 'assets',
      includeComments: true,
    }),
  };
  const loaded = await loadExportSettings(
    { maxAnswerCount: undefined, filenameTemplate: undefined, imageDir: '' },
    fakeArea,
  );
  assert.equal(loaded.maxAnswerCount, 50);
  assert.equal(loaded.filenameTemplate, '{author}-{title}');
  assert.equal(loaded.imageDir, 'assets');
  assert.equal(loaded.includeComments, true);

  const nullCount = await loadExportSettings({ maxAnswerCount: null }, fakeArea);
  assert.equal(nullCount.maxAnswerCount, 50);

  const strQuery = await loadSyncSettings('language', { get: (_k, cb) => cb({ language: 'en' }) });
  assert.deepEqual(strQuery, { language: 'en' });
}

console.log(`architecture boundaries OK (${files.length} modules verified via espree AST)`);
