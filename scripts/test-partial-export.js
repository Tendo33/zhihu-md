// 发版 QA ZR-02：批量导出中途失败 → 文件末尾写明（弹窗和悬浮球见 test-popup、test-ball）
import assert from 'node:assert/strict';
import { partialText, partialHint } from '../lib/partial-export.js';

assert.equal(partialText({ exported: 43, total: 100 }), '已导出 43/100 条，57 条未能加载');
assert.equal(partialHint({ failedPage: 3 }), '第 3 页起加载失败，文件已保存，可稍后重新导出');
console.log('partial export tests passed');
