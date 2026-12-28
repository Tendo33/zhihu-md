// 注入页 i18n：悬浮球 tooltip、读屏名称、状态和失败文案都走 _locales；en 下不能出现中文，zh_CN 文案不变
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const zh = JSON.parse(read('_locales/zh_CN/messages.json'));
const en = JSON.parse(read('_locales/en/messages.json'));
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/u;

// 两种语言条目完全一致
assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'zh_CN 和 en 的 key 必须一致');

// 审查 P3-1：同一 key 在 zh_CN 和 en 里占位符的集合和出现顺序都一致，且每个占位符映射到同一个 $n。
// 目前没有因语序需要调换顺序的条目；以后真要调换，改成只比对集合，并在这里写明是哪个 key、为什么。
const phOrder = (m) => [...m.message.matchAll(/\$(\w+)\$/g)].map(([, n]) => `${n.toLowerCase()}=${(m.placeholders || {})[n.toLowerCase()]?.content}`);
for (const k of Object.keys(zh)) {
  assert.deepEqual(phOrder(en[k]), phOrder(zh[k]), `${k} 的占位符顺序/编号 zh_CN 与 en 不一致`);
  assert.deepEqual(Object.keys(en[k].placeholders || {}).sort(), Object.keys(zh[k].placeholders || {}).sort(), `${k} 的占位符集合不一致`);
}

// 按 chrome.i18n 规则（命名占位符 → $n）渲染
function getMessageFrom(msgs) {
  return (key, subs = []) => {
    const m = msgs[key]; if (!m) return '';
    const ph = m.placeholders || {};
    return m.message.replace(/\$(\w+)\$/g, (_, name) => (ph[name.toLowerCase()]?.content || '').replace(/\$(\d)/g, (__, i) => subs[i - 1] ?? ''));
  };
}

const { t, ZH_FALLBACK } = await import('../lib/content-i18n.js');
// 中文回退与 zh_CN/messages.json 逐条一致；每个 key 两种语言都有
const zhGet = getMessageFrom(zh);
// 审查 P3-3：悬浮球新增条目的 description 用英文（给译者看），两份 locale 一致
for (const k of Object.keys(ZH_FALLBACK)) {
  for (const [loc, m] of [['en', en], ['zh_CN', zh]]) assert.ok(m[k].description && !CJK.test(m[k].description), `${loc} ${k} 的 description 不是英文`);
  assert.equal(en[k].description, zh[k].description, `${k} 的 description 两份 locale 不一致`);
}

for (const k of Object.keys(ZH_FALLBACK)) {
  assert.ok(zh[k] && en[k], `${k} 两种语言都要有`);
  assert.equal(zhGet(k, ['$1', '$2', '$3']), ZH_FALLBACK[k], `${k} 中文回退要和 zh_CN 一致`);
}
// getMessage 返回空 / 抛错时回退中文
globalThis.chrome = { i18n: { getMessage: () => '' } };
assert.equal(t('ballExported'), '已保存');
globalThis.chrome = { i18n: { getMessage: () => { throw new Error('x'); } } };
assert.equal(t('ballPartial', 1, 3, 2), '部分导出：已导出 1/3 条，2 条未能加载');

// 英文：不含中文，占位符没有错位，分得清单数和复数
globalThis.chrome = { i18n: { getMessage: getMessageFrom(en) } };
for (const k of Object.keys(ZH_FALLBACK)) assert.ok(!CJK.test(t(k, 1, 2, 3)), `en 下 ${k} 含中文：${t(k, 1, 2, 3)}`);
assert.equal(t('ballPartial', 3, 10, 7), "Partial export: 3/10 items exported, 7 couldn't load");
const { ballImageText } = await import('../lib/ball-text.js');
assert.equal(ballImageText(1, 0), "1 image couldn't be downloaded; online link kept");
assert.equal(ballImageText(2, 0), "2 images couldn't be downloaded; online links kept");
assert.equal(ballImageText(2, 1), "2\u00a0images couldn't be downloaded, 1\u00a0can't be saved locally; online links kept");
assert.equal(ballImageText(0, 1), "1 image kept as an online link. The format or source can't be saved locally");
assert.equal(ballImageText(0, 0), '');

// 注入页的模块里不写死中文（悬浮球的各种状态见 test-ball）
const INTERNAL = /new Error\(|Logger\.|console\./;
for (const f of ['content/modules/floating-ball.js', 'lib/ball-text.js', 'content/content.js']) {
  read(f).split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/^\s*(\/\*\*?|\*).*$/, '');
    const lits = [...code.matchAll(/'([^'\n]*)'|`([^`\n]*)`|"([^"\n]*)"/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    if (lits.some((x) => CJK.test(x)) && !INTERNAL.test(code)) assert.fail(`${f}:${i + 1} 写死中文：${line.trim()}`);
  });
}
console.log('content i18n tests passed');
