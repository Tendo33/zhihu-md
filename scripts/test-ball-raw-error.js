// 审查 e2fa5da P3：导出的 reason 分支、result.error 抛出分支、catch 分支，以及复制的两个 catch，
// 都只显示通用文案。原始错误用一个独特的中文串，断言它不出现在 tooltip、aria-label、live region 里，
// 能杀死「直接显示原始错误」的变异。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const RAW = '原始错误⚑RAWX-1729';
const en = JSON.parse(fs.readFileSync(new URL('../_locales/en/messages.json', import.meta.url), 'utf8'));
const getMessage = (key, subs = []) => { const m = en[key]; if (!m) return ''; const ph = m.placeholders || {}; return m.message.replace(/\$(\w+)\$/g, (_, n) => (ph[n.toLowerCase()]?.content || '').replace(/\$(\d)/g, (__, i) => subs[i - 1] ?? '')); };
const { window, document } = parseHTML('<!doctype html><html><body><p id="sel">hello selection</p></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.chrome = { i18n: { getMessage }, storage: {}, runtime: { sendMessage: async () => ({}) } };
globalThis.setTimeout = () => 0;
const rawErr = () => Object.assign(new Error(RAW), { name: RAW });
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => { throw rawErr(); }, write: async () => { throw rawErr(); } } }, configurable: true });
document.execCommand = () => { throw rawErr(); };
// linkedom 没有 setSelectionRange；补上，让失败确实来自剪贴板（原始错误），不是测试环境
for (const k of ['setSelectionRange', 'focus']) window.HTMLTextAreaElement.prototype[k] ||= () => {};

const { FloatingBall } = await import('../content/modules/floating-ball.js');
const { ArticleExporter } = await import('../content/modules/exporters/article.js');
const { PageDetector } = await import('../content/modules/detector.js');
PageDetector.detectPageType = () => 'article';
console.error = () => {};
const ball = FloatingBall.createFloatingBall();
const shown = () => [ball.querySelector('.tooltip').textContent, ball.getAttribute('aria-label') || '', FloatingBall.getLiveRegion()?.textContent || ''];
const check = (name, want) => {
  const s = shown();
  for (const x of s) {
    assert.ok(!x.includes(RAW) && !x.includes('RAWX') && !x.includes('原始错误'), `${name}：出现了原始错误 ${x}`);
  }
  assert.ok(ball.classList.contains('error'), `${name}：不是错误态`);
  if (want) assert.equal(s[0], want, `${name}：tooltip`);
  assert.ok(s[2].includes(s[0]), `${name}：live region 要播报同一条通用文案`);
};

const reply = (fn) => { globalThis.chrome.runtime.sendMessage = fn; };
// 1) 有原因的失败
reply(async () => ({ success: false, code: 'login_required', error: RAW }));
FloatingBall.busy = false; await FloatingBall.handleBallClick(ball);
check('export reason', getMessage('failLoginRequired'));
// 2) 没有原因、只有原始错误
reply(async () => ({ success: false, code: 'failed', error: RAW }));
FloatingBall.busy = false; await FloatingBall.handleBallClick(ball);
check('export error', 'Export failed. Refresh the Zhihu page and try again');
// 3) 后台没有应答
reply(async () => { throw rawErr(); });
FloatingBall.busy = false; await FloatingBall.handleBallClick(ball);
check('export throw', 'Export failed. Refresh the Zhihu page and try again');
// 保存窗口开着时球上说明在等什么；一直没选位置是提醒，不叫人重新导出；没有导出时忽略这条消息
{
  const { uiLanguage } = await import('../lib/locale.js');
  const { saveErrorText, saveText } = await import('../lib/save-panel.js');
  const lang = uiLanguage();
  let waited;
  reply(async () => { FloatingBall.showSaving(); [waited] = shown(); return { success: false, code: 'download_pending' }; });
  FloatingBall.busy = false; await FloatingBall.handleBallClick(ball);
  assert.equal(waited, saveText(lang)('saving_progress'));
  assert.ok(ball.classList.contains('warning') && !ball.classList.contains('error'));
  const [tip, label] = shown();
  assert.ok(tip.startsWith(saveErrorText(lang, 'download_pending')[0]));
  assert.equal(label, tip);
  FloatingBall.showSaving();
  assert.equal(shown()[0], tip);
}
// 4) copyMarkdown 的 catch：剪贴板写入抛原始错误
ArticleExporter.exportMarkdown = async () => ({ success: true, data: { content: 'x' } });
FloatingBall.busy = false; FloatingBall.copyMarkdown(ball); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
check('copy catch（剪贴板）');
// 5) copyMarkdown 的 catch：exporter 返回失败带原始错误
ArticleExporter.exportMarkdown = async () => ({ success: false, error: RAW });
FloatingBall.busy = false; FloatingBall.copyMarkdown(ball); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
check('copy catch（导出失败）');
// 6) copySelection 的 catch
const p = document.getElementById('sel'); const range = document.createRange(); range.selectNodeContents(p);
FloatingBall.ball = ball; ball.id = 'zhihu-md-floating-ball';
const ok = await FloatingBall.copySelection({ isCollapsed: false, rangeCount: 1, getRangeAt: () => range, toString: () => 'hello selection' });
assert.equal(ok, false);
check('copySelection catch');
console.log('ball raw error tests passed');
