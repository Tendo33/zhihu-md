// 发版 QA ZR-02：批量导出中途失败 → 文件末尾写明（弹窗和悬浮球见 test-popup、test-ball）
import assert from 'node:assert/strict';
import { partialText, partialHint } from '../lib/partial-export.js';

assert.equal(partialText({ exported: 43, total: 100 }), '已导出 43/100 条，57 条未能加载');
// 每种原因都说清楚是什么、接下来怎么办；不知道原因时按知乎出错算，单条没取全的指向文件里的标注
for (const [reason, cause, next] of [['network', /连不上知乎/, /检查网络/], ['security_check', /限制了访问/, /完成验证/], ['login_required', /要登录/, /登录后再导出/], ['unavailable', /知乎中途出错/, /稍后/], [undefined, /知乎中途出错/, /稍后/]]) {
  assert.match(partialHint({ failedPage: 3, reason }), cause);
  assert.match(partialHint({ failedPage: 3, reason }), next);
}
assert.match(partialHint({}), /在文件里有标注/);
console.log('partial export tests passed');
