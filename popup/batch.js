/** 问题、收藏夹、专栏的导出条数：共多少条、这次导多少条；导出途中显示进度，暂停后可以继续、先存一部分或重来 */
import { itemLimit, MAX_ANSWER_LIMIT, normalizeAnswerCount } from '../lib/answer-limit.js';
import { msg } from '../lib/page-i18n.js';
import { readLedgerEntry } from '../lib/sync-ledger.js';

const $ = (id) => document.getElementById(id);
const PAUSE_HINT = {
  user: ['popPausedUser', '进度保留 7 天，点「继续」接着取'],
  network: ['popPausedNetwork', '网络断开了，恢复后点「继续」'],
  security_check: ['popPausedSecurity', '知乎要求验证：在页面完成验证，或等几分钟再点「继续」'],
  login_required: ['popPausedLogin', '登录已失效：在知乎页面登录后点「继续」'],
  page_closed: ['popPausedPage', '知乎页面刷新或关闭了：等页面加载好再点「继续」'],
};

/** @returns {[string, string]} 标题、下一步 */
export function pausedText({ done, total, reason }) {
  const title = total ? msg('popPausedTitle', '已暂停，取到 $1/$2 条', done, total) : msg('popPausedTitleOpen', '已暂停，取到 $1 条', done);
  return [title, msg(...(PAUSE_HINT[reason] || PAUSE_HINT.user))];
}

export const itemsProgressText = ({ done, total }) => (total
  ? msg('popItemsProgress', '已取到 $1/$2 条', done, total)
  : msg('popItemsProgressOpen', '已取到 $1 条', done));

export function createBatch({ onPause, onFinish, onRestart }) {
  const input = $('batch-limit');
  let total = 0;
  let known = 0;
  let incremental = false;
  let list = true; // 收藏夹、专栏；问题页（false）不能暂停，也没有「只导新增」
  let active = false;

  function render() {
    const onlyNew = list && incremental;
    $('batch-label').textContent = onlyNew ? msg('popBatchNew', '新增最多') : msg('popBatchFirst', '导出前');
    const parts = [];
    if (total) parts.push(list ? msg('popBatchTotal', '共 $1 条', total) : msg('popBatchAnswers', '共 $1 个回答', total));
    if (onlyNew && known) parts.push(msg('popBatchKnown', '已导过 $1', known));
    $('batch-total').textContent = parts.join(' · ');
    const most = Math.min(total || MAX_ANSWER_LIMIT, MAX_ANSWER_LIMIT);
    $('batch-all').classList.toggle('hidden', Number(input.value) >= most);
  }

  const value = () => itemLimit(input.value);
  input.addEventListener('input', render);
  input.addEventListener('change', () => {
    input.value = itemLimit(normalizeAnswerCount(input.value).value);
    render();
  });
  $('batch-all').addEventListener('click', () => {
    input.value = Math.min(total || MAX_ANSWER_LIMIT, MAX_ANSWER_LIMIT);
    render();
    input.focus();
  });
  $('batch-pause').addEventListener('click', () => {
    $('batch-pause').disabled = true;
    $('batch-pause').textContent = msg('popPausing', '正在暂停…');
    onPause();
  });
  $('batch-finish').addEventListener('click', () => onFinish());
  $('batch-restart').addEventListener('click', () => onRestart());

  return {
    get active() { return active && input.value !== ''; }, // 条数还没读出来时，按设置里的来
    value,
    /**
     * @param {(message: object) => Promise<object>} ask 向知乎页面要第一页的总条数
     * @param {{ answers?: number }} [question] 问题页：页面上写的回答总数，读不到为 0
     */
    async show(ask, question = null) {
      active = true;
      list = !question;
      total = question?.answers || 0;
      const { maxAnswerCount } = await chrome.storage.sync.get({ maxAnswerCount: 20 });
      if (!input.value) input.value = itemLimit(maxAnswerCount);
      render();
      $('batch').classList.remove('hidden');
      if (!list) return;
      const first = await ask({ action: 'collectionPage', countOnly: true }).catch(() => null);
      if (!first?.success) return; // 作者文章页没有总数；取不到也不妨碍导出
      total = first.total;
      known = (await readLedgerEntry(chrome.storage.local, first.meta?.source).catch(() => null))?.keys?.length || 0;
      render();
    },
    setIncremental(on) { incremental = on; render(); },
    /** state：setup 选条数 / running 正在取 / paused 已暂停，条数仍可改 */
    setState(state, { done = 0, limit = 0 } = {}) {
      if (!active) return;
      if (state === 'paused' && limit) { input.value = limit; render(); } // 继续时按暂停前选的条数，不是设置里的默认值
      $('batch-setup').classList.toggle('hidden', state === 'running');
      $('batch-running').classList.toggle('hidden', state !== 'running');
      $('batch-paused').classList.toggle('hidden', state !== 'paused');
      $('batch-pause').classList.add('hidden');
      $('batch-pause').disabled = false;
      $('batch-pause').textContent = msg('popPause', '暂停');
      $('batch-progress').textContent = msg('popExporting', '正在导出…');
      $('batch-finish').textContent = msg('popSaveSoFar', '先存这 $1 条', done);
      $('batch-finish').classList.toggle('hidden', !done);
    },
    progress(state) {
      if (!active) return;
      const items = state?.stage === 'items';
      $('batch-pause').classList.toggle('hidden', !items || !list); // 取完条目后的存图、写文件不能暂停
      if (items) $('batch-progress').textContent = itemsProgressText(state);
    },
  };
}
