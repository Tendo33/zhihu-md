// 界面文字：代码里 msg() / t() 的中文兜底和 zh_CN/messages.json 逐字一致；没有没人用的条目；组合文案的中英文
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CJK, getMessageFrom, read } from './lib/page.js';

const zh = JSON.parse(read('_locales/zh_CN/messages.json'));
const en = JSON.parse(read('_locales/en/messages.json'));
/** 占位符按 $1..$n 写出来，和代码里的兜底同一种写法 */
const plain = (key) => getMessageFrom('zh')(key, ['$1', '$2', '$3', '$4']);

const sources = ['background', 'content', 'lib', 'options', 'popup', 'preview', 'welcome'].flatMap((dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true })
  .filter((file) => file.endsWith('.js') && !file.endsWith('.min.js')).map((file) => `${dir}/${file}`));
const code = Object.fromEntries(sources.map((file) => [file, read(file)]));

let checked = 0;
for (const [file, text] of Object.entries(code)) {
  for (const [, key, fallback] of text.matchAll(/\[?\b(?:msg\()?\s*'((?:pop|opt|wel)[A-Z]\w*)'\s*,\s*'([^'\n]*)'/g)) {
    if (!CJK.test(fallback)) continue;
    assert.ok(zh[key] && en[key], `${file}: ${key} 两种语言都要有`);
    assert.equal(fallback, plain(key), `${file}: ${key} 的中文兜底要和 zh_CN 一致`);
    checked += 1;
  }
}
assert.ok(checked > 50, `至少核对 50 处兜底（实际 ${checked}）`);

const everything = Object.values(code).join('\n') + read('manifest.src.json');
for (const key of Object.keys(zh)) {
  assert.ok(everything.includes(key) || (key.endsWith('One') && everything.includes(key.slice(0, -3))), `${key} 没有被任何地方使用，删掉或接上`);
  assert.ok(!CJK.test(en[key]?.message ?? '中'), `${key} 的英文缺失或含中文：${en[key]?.message}`);
}

// 组合文案：没有 chrome.i18n 时用中文兜底，和中文界面一样
const { MIN_ANSWER_NOTE, normalizeAnswerCount } = await import('../lib/answer-limit.js');
assert.equal(MIN_ANSWER_NOTE, zh.optCountMin.message);
assert.equal(normalizeAnswerCount('1001').note, getMessageFrom('zh')('optCountOver', ['1000']));
const say = await import('../popup/popup-text.js');
const all = () => [
  say.partialText({ exported: 3, total: 10 }), say.partialHint({ failedPage: 2 }), say.partialHint({}), ...['network', 'security_check', 'login_required', 'unavailable'].map((reason) => say.partialHint({ failedPage: 2, reason })),
  ...[{ exported: 20, limit: 20 }, { exported: 20, limit: 0 }, { exported: 30, limit: 0, reason: 'timeout' }, { exported: 5, reason: 'stopped' }, { exported: 5, total: 9 }].map(say.truncatedText),
  say.imagesText(1), say.imagesText(2, 3), say.imagesText(0, 5),
  ...['user', 'network', 'security_check', 'login_required', 'page_closed'].flatMap((reason) => say.pausedText({ done: 3, total: 9, reason })), say.pausedText({ done: 3 })[0],
  say.readingText({ done: 3, total: 9 }), say.readingText({ done: 3 }), say.readingText({ done: 0, limit: 20, answers: true }), say.readingText({ done: 40, limit: 20, min: 100, answers: true }),
  ...[{ limit: 20 }, { limit: 1 }, { limit: 20, total: 9 }, { limit: 20, total: 1 }, { limit: 20, min: 100 }].flatMap((x) => [say.scopeText(x), say.scopeText({ ...x, answers: true })]),
];
delete globalThis.chrome;
const fallback = all();
globalThis.chrome = { i18n: { getMessage: getMessageFrom('zh') } };
assert.deepEqual(all(), fallback);
assert.equal(fallback[0], '已导出 3/10 条，7 条未能加载');
globalThis.chrome = { i18n: { getMessage: getMessageFrom('en'), getUILanguage: () => 'en' } };
for (const text of all()) assert.ok(text && !CJK.test(text), `英文界面含中文：${text}`);
assert.equal(say.scopeText({ limit: 20, total: 9, answers: true }), 'all 9 answers');
assert.equal(say.scopeText({ limit: 20, total: 61, answers: true }), 'first 20 answers');
assert.equal(all()[0], "3/10 items exported, 7 couldn't load");
assert.equal(say.imagesText(1), "1 image couldn't be downloaded; online link kept");
assert.equal(say.imagesText(0, 3), "3 images kept as online links. The format or source can't be saved locally");
console.log('page i18n tests passed');
