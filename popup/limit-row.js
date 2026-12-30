/** 问题、收藏夹、专栏一次导多少条：共多少、已导过多少，点「全部」一次选满 */
import { itemLimit, MAX_ANSWER_LIMIT, normalizeAnswerCount } from '../lib/answer-limit.js';
import { msg } from '../lib/page-i18n.js';
import { readLedgerEntry } from '../lib/sync-ledger.js';
import { h, setText } from '../lib/ui-dom.js';

export function createLimitRow() {
  let total = 0;
  let known = 0;
  let list = false; // 收藏夹、专栏；问题页没有「只导新增」
  let onlyNew = false;
  let ready = false;

  const most = () => Math.min(total || MAX_ANSWER_LIMIT, MAX_ANSWER_LIMIT);
  const input = h('input', {
    id: 'limit', class: 'field', type: 'number', inputmode: 'numeric', min: 1, max: MAX_ANSWER_LIMIT, 'aria-describedby': 'limit-total',
    oninput: draw,
    onchange: () => { input.value = itemLimit(normalizeAnswerCount(input.value).value); draw(); },
  });
  const label = h('label', { for: 'limit' });
  const count = h('output', { id: 'limit-total', for: 'limit' });
  const all = h('button', { id: 'limit-all', class: 'link', text: msg('popBatchAll', '全部'), onclick: () => { input.value = most(); draw(); input.focus(); } });
  const root = h('div', { class: 'count', hidden: true }, label, input, h('span', { text: msg('popBatchUnit', '条') }), count, all);

  function draw() {
    const fresh = list && onlyNew;
    setText(label, fresh ? msg('popBatchNew', '新增最多') : msg('popBatchFirst', '导出前'));
    setText(count, [
      total && (list ? msg('popBatchTotal', '共 $1 条', total) : msg('popBatchAnswers', '共 $1 个回答', total)),
      fresh && known && msg('popBatchKnown', '已导过 $1', known),
    ].filter(Boolean).join(' · '));
    all.hidden = Number(input.value) >= most();
  }

  return {
    root,
    /** 条数还没读出来时返回 undefined，按设置里的来 */
    get value() { return ready && input.value !== '' ? itemLimit(input.value) : undefined; },
    set value(limit) { input.value = limit; draw(); },
    setOnlyNew(on) { onlyNew = on; draw(); },
    /** @param {(message: object) => Promise<object>} ask 向知乎页面要第一页的总条数，取不到也不妨碍导出 */
    async open(type, answers, ask) {
      list = type !== 'question';
      total = list ? 0 : answers || 0;
      const { maxAnswerCount } = await chrome.storage.sync.get({ maxAnswerCount: 20 });
      if (!input.value) input.value = itemLimit(maxAnswerCount);
      ready = true;
      draw();
      if (!list) return;
      const first = await ask({ action: 'collectionPage', countOnly: true }).catch(() => null);
      if (!first?.success) return;
      total = first.total;
      known = (await readLedgerEntry(chrome.storage.local, first.meta?.source).catch(() => null))?.keys?.length || 0;
      draw();
    },
    close() { ready = false; },
  };
}
