/** 问题、收藏夹、专栏一次取多少条（保存、复制、提问都按它）：共多少、已导过多少，点「全部」一次选满 */
import { itemLimit, MAX_ANSWER_LIMIT, normalizeAnswerCount } from '../lib/answer-limit.js';
import { msg } from '../lib/page-i18n.js';
import { scopeText } from './popup-text.js';
import { readLedgerEntry } from '../lib/sync-ledger.js';
import { h, setText } from '../lib/ui-dom.js';

export function createLimitRow() {
  let total = 0;
  let known = 0;
  let list = false; // 收藏夹、专栏；问题页没有「只导新增」
  let onlyNew = false;
  let ready = false;
  let min = 0; // 问题页：设置里要求至少多少赞
  let changed = () => {};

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
    setText(label, fresh ? msg('popBatchNew', '新增最多') : msg('popBatchFirst', '取前'));
    setText(count, [
      total && (list || min > 0 ? msg('popBatchTotal', '共 $1 条', total) : msg('popBatchAnswers', '共 $1 个回答', total)),
      min > 0 && msg('popBatchLiked', '$1 赞以上', min),
      fresh && known && msg('popBatchKnown', '已导过 $1', known),
    ].filter(Boolean).join(' · '));
    all.hidden = Number(input.value) >= most();
    if (ready) changed(input.value === '' ? '' : scopeText({ limit: itemLimit(input.value), total })); // 问的不受「只导新增」影响；赞数门槛上面这行已经写了
  }

  return {
    root,
    /** @param {(scope: string) => void} f 提问那边要说清楚问的是多少条 */
    onChange(f) { changed = f; },
    /** 条数还没读出来时返回 undefined，按设置里的来 */
    get value() { return ready && input.value !== '' ? itemLimit(input.value) : undefined; },
    set value(limit) { input.value = limit; draw(); },
    setOnlyNew(on) { onlyNew = on; draw(); },
    /** @param {(message: object) => Promise<object>} ask 向知乎页面要第一页的总条数，取不到也不妨碍导出 */
    async open(type, answers, ask) {
      list = type !== 'question';
      total = list ? 0 : answers || 0;
      const { maxAnswerCount, minVoteCount } = await chrome.storage.sync.get({ maxAnswerCount: 20, minVoteCount: 0 });
      min = list ? 0 : Number(minVoteCount) || 0;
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
    close() { ready = false; changed(''); },
  };
}
