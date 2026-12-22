// popup / 设置页 i18n：HTML 里的中文兜底、代码里 msg() 的中文兜底都和 zh_CN/messages.json 逐字一致；两种语言键齐全，英文不含中文；中文界面文案不变
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { POPUP_I18N } from '../popup/i18n-map.js';
import { OPTIONS_I18N } from '../options/i18n-map.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const zh = JSON.parse(read('_locales/zh_CN/messages.json'));
const en = JSON.parse(read('_locales/en/messages.json'));
// 汉字、假名、谚文，加常见全角标点；用 Unicode 脚本属性写，源码里不出现全角空格之类的不规则空白
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}，。：；、「」（）]/u;
// 命名占位符 → 兜底里的 $n 写法
const render = (m) => m.message.replace(/\$(\w+)\$/g, (_, n) => m.placeholders?.[n.toLowerCase()]?.content ?? '');
// 按 chrome.i18n 规则渲染
const getFrom = (msgs) => (key, subs = []) => {
  const m = msgs[key];
  if (!m) return '';
  return m.message.replace(/\$(\w+)\$/g, (_, n) => (m.placeholders?.[n.toLowerCase()]?.content || '').replace(/\$(\d)/g, (__, i) => subs[i - 1] ?? ''));
};

const PAGE_KEYS = Object.keys(zh).filter((k) => /^(pop|opt)[A-Z]/.test(k));
assert.ok(PAGE_KEYS.length > 90, `popup / 设置页的文案条目不少于 90 条（现有 ${PAGE_KEYS.length}）`);
for (const k of PAGE_KEYS) {
  assert.ok(en[k], `${k} 英文要有`);
  assert.ok(!CJK.test(en[k].message), `${k} 英文含中文：${en[k].message}`);
  assert.ok(zh[k].description && en[k].description, `${k} 要有 description`);
}

// 静态文字：HTML 里的中文就是兜底，要和 zh_CN 一致
const used = new Set();
for (const [page, file, map] of [['popup', 'popup/popup.html', POPUP_I18N], ['options', 'options/options.html', OPTIONS_I18N]]) {
  const doc = parseHTML(read(file)).document;
  for (const [sel, key, attr] of map) {
    used.add(key);
    assert.ok(zh[key] && en[key], `${page} ${key} 两种语言都要有`);
    const el = doc.querySelector(sel);
    assert.ok(el, `${page} 找不到 ${sel}`);
    const got = attr ? el.getAttribute(attr) : el.textContent.trim();
    assert.equal(got, zh[key].message, `${page} ${sel} 的中文兜底要和 zh_CN 的 ${key} 一致`);
  }
}

// 动态文字：msg('key', '中文兜底') 的兜底要和 zh_CN 一致
const SRC = ['popup/popup.js', 'popup/popup-text.js', 'popup/batch.js', 'options/options.js', 'lib/shortcut-guide.js'];
const CALL = /\bmsgn?\(\s*'(\w+)'\s*,\s*(?:[\w.]+\s*,\s*)?'([^'\n]*)'/g;
let checked = 0;
for (const f of SRC) {
  const text = read(f);
  for (const [, key, fallback] of text.matchAll(CALL)) {
    assert.ok(zh[key] && en[key], `${f}: ${key} 两种语言都要有`);
    assert.equal(fallback, render(zh[key]), `${f}: ${key} 的中文兜底要和 zh_CN 一致`);
    checked++;
  }
  for (const k of PAGE_KEYS) if (text.includes(`'${k}'`)) used.add(k);
}
assert.ok(checked > 50, `至少核对 50 处 msg() 兜底（实际 ${checked}）`);
for (const k of PAGE_KEYS) assert.ok(used.has(k), `${k} 没有被任何页面使用，删掉或接上`);

// 条数上限提示：answer-limit.js 的中文原文与 zh_CN 一致（设置页按界面语言换文案）
{
  const { MIN_ANSWER_NOTE, normalizeAnswerCount } = await import('../lib/answer-limit.js');
  assert.equal(MIN_ANSWER_NOTE, zh.optCountMin.message);
  assert.equal(normalizeAnswerCount('1001').note, render(zh.optCountOver).replace('$1', '1000'));
}

// 行为：中文界面和没有 chrome.i18n 时，popup 的组合文案与 lib/ 里的中文版本逐字一致
{
  const { partialText: libPartialText, partialHint: libPartialHint, truncatedText: libTruncatedText } = await import('../lib/partial-export.js');
  const img = await import('../lib/image-pack.js');
  const { relativeTime: libRelative } = await import('../lib/recent-exports.js');
  const pt = await import('../popup/popup-text.js');
  const now = new Date(2026, 10, 15, 15, 0, 0).getTime();
  const stamps = [now - 5e3, now - 5 * 60e3, now - 2 * 3600e3, new Date(2026, 10, 14, 12).getTime(), new Date(2026, 10, 10, 12).getTime()];
  for (const mock of [undefined, { i18n: { getMessage: getFrom(zh) } }]) {
    if (mock) globalThis.chrome = mock; else delete globalThis.chrome;
    const tag = mock ? '中文界面' : '无 chrome.i18n';
    assert.equal(pt.partialText({ exported: 3, total: 10 }), libPartialText({ exported: 3, total: 10 }), `${tag} partialText`);
    assert.equal(pt.partialHint({ failedPage: 2 }), libPartialHint({ failedPage: 2 }), `${tag} partialHint`);
    for (const t of [{ exported: 20, limit: 20 }, { exported: 20, limit: 0 }, { exported: 30, limit: 0, reason: 'timeout' }]) {
      assert.equal(pt.truncatedText(t), libTruncatedText(t), `${tag} truncatedText ${JSON.stringify(t)}`);
    }
    for (const n of [1, 2, 7]) {
      assert.equal(pt.imageFailText(n), img.imageFailText(n), `${tag} imageFailText ${n}`);
      assert.equal(pt.imageKeptText(n), img.imageKeptText(n), `${tag} imageKeptText ${n}`);
      assert.equal(pt.imageFailedKeptText(n, 3), img.imageFailedKeptText(n, 3), `${tag} imageFailedKeptText ${n}`);
      assert.equal(pt.imagePartialLine(n, 0), img.imagePartialLine(n, 0));
      assert.equal(pt.imagePartialLine(0, n), img.imagePartialLine(0, n));
    }
    assert.equal(pt.keptReason(), img.IMAGE_KEPT_REASON, `${tag} keptReason`);
    assert.equal(pt.keptReasonSep(), img.IMAGE_KEPT_REASON_SEP, `${tag} keptReasonSep`);
    for (const ts of stamps) assert.equal(pt.relativeTime(ts, now), libRelative(ts, now), `${tag} relativeTime`);
  }
  // 英文界面：不含中文，并且单复数、相对时间正确
  globalThis.chrome = { i18n: { getMessage: getFrom(en) } };
  assert.deepEqual(stamps.map((ts) => pt.relativeTime(ts, now)), ['Just now', '5 min ago', '2 h ago', 'Yesterday', '5 d ago']);
  assert.equal(pt.partialText({ exported: 3, total: 10 }), '3/10 items exported, 7 couldn\'t load');
  assert.equal(pt.imageFailText(1), '1 image couldn\'t be downloaded; online link kept');
  assert.equal(pt.imageKeptText(3), '3 images kept as online links');
  for (const s of [pt.partialHint({ failedPage: 2 }), pt.truncatedText({ exported: 20, limit: 20 }), pt.truncatedText({ exported: 20, limit: 0 }), pt.truncatedText({ exported: 20, limit: 0, reason: 'timeout' }), pt.keptReason(), pt.reasonColon()]) {
    assert.ok(!CJK.test(s), `英文界面含中文：${s}`);
  }
  delete globalThis.chrome;
}
console.log('page i18n tests passed');
