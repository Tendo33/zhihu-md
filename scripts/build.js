import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseTargetArgs } from './parse-target.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 目标浏览器：默认 chrome（Chrome / Edge，产出 dist/）；--target=firefox 或 --target firefox 产出 dist-firefox/。
// --target 写错（空值、缺值、未知值）时报错退出，不再静默打 Chrome 包。
// Chrome 对 MV3 的 background.scripts 报「requires manifest version of 2 or lower」，
// 所以 Chrome 包去掉 scripts，也不带 browser_specific_settings。
// Firefox 包只用 background.scripts，并保留 gecko 设置。与 journal-md 相同。
const parsed = parseTargetArgs(process.argv.slice(2));
if (parsed.error) {
  console.error(`build 失败：${parsed.error}`);
  process.exit(1);
}
const { target } = parsed;
const out = path.join(root, target === 'firefox' ? 'dist-firefox' : 'dist');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const entryPoints = {
  'content/content': 'content/content.js',
  'popup/popup': 'popup/main.js',
  'background/background': 'background/background.js',
  'options/options': 'options/options.js',
  'welcome/welcome': 'welcome/welcome.js',
  'preview/preview': 'preview/preview.js',
};
if (target === 'chrome') {
  entryPoints['offscreen/offscreen'] = 'offscreen/offscreen.js';
}

const contentCss = fs.readFileSync(path.join(root, 'content/content.css'), 'utf8');

await esbuild.build({
  absWorkingDir: root,
  entryPoints,
  bundle: true,
  format: 'iife',
  target: ['chrome109'],
  outdir: out,
  define: {
    __ZHIHU_MD_CONTENT_CSS__: JSON.stringify(contentCss),
  },
  legalComments: 'none',
  minify: true, // R3 perf：内容脚本每个知乎页面都注入

  logLevel: 'info',
});

function copyFile(rel) {
  const dest = path.join(out, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(root, rel), dest);
}

copyFile('popup/popup.css');
copyFile('popup/popup.html');
copyFile('options/options.css');
copyFile('options/options.html');
copyFile('welcome/welcome.html');
copyFile('preview/preview.html');
copyFile('lib/preview.css');
if (target === 'chrome') {
  copyFile('offscreen/offscreen.html');
}
copyFile('lib/ui-v3.css');
// The source manifest references unbundled modules, so it is named
// manifest.src.json to stop Chrome from loading the repo root by mistake.
fs.copyFileSync(path.join(root, 'manifest.src.json'), path.join(out, 'manifest.json'));
// 商店多语言：name / description 用 __MSG_*__，_locales 必须打进 dist 和 zip
fs.cpSync(path.join(root, '_locales'), path.join(out, '_locales'), { recursive: true });
copyFile('README.md');
copyFile('PRIVACY.md');

// R3 perf：只复制 manifest 引用的图标（icons/icon.png 102 KB 未被引用）
const srcManifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.src.json'), 'utf8'));
const usedIcons = new Set([
  ...Object.values(srcManifest.icons || {}),
  ...Object.values(srcManifest.action?.default_icon || {}),
]);
for (const name of fs.readdirSync(path.join(root, 'icons'))) {
  const rel = path.join('icons', name);
  if (usedIcons.has(rel.split(path.sep).join('/'))) copyFile(rel);
}

function useBundledScript(html, scriptName) {
  const withoutScripts = html.replace(/\s*<script\s+src="[^"]+"><\/script>/g, '');
  return withoutScripts.replace('</body>', `  <script src="${scriptName}"></script>\n</body>`);
}

const popupHtmlPath = path.join(out, 'popup/popup.html');
fs.writeFileSync(popupHtmlPath, useBundledScript(fs.readFileSync(popupHtmlPath, 'utf8'), 'popup.js'));
const optionsHtmlPath = path.join(out, 'options/options.html');
fs.writeFileSync(optionsHtmlPath, useBundledScript(fs.readFileSync(optionsHtmlPath, 'utf8'), 'options.js'));

const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
manifest.background.service_worker = 'background/background.js';
manifest.content_scripts[0].js = ['content/content.js'];
if (target === 'chrome') {
  delete manifest.background.scripts;
  delete manifest.browser_specific_settings;
} else {
  delete manifest.background.service_worker;
  delete manifest.minimum_chrome_version;
  // Firefox 的默认策略带 upgrade-insecure-requests，会把连本地 MCP 的 ws://127.0.0.1 改成 wss:// 而连不上，所以写明不带它的策略
  manifest.content_security_policy = { extension_pages: "script-src 'self'" };
  if (Array.isArray(manifest.permissions)) {
    manifest.permissions = manifest.permissions.filter((p) => p !== 'offscreen');
  }
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

console.log(`built ${out} (target: ${target})`);
