// 图片文件夹：校验、Markdown 路径、ZIP 目录、设置页只在改这个字段时写入
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { applyImageResults, normalizeImageDir } from '../lib/image-pack.js';
import { createZipWithImages } from '../lib/zip.js';
import { createTurndownService } from '../content/modules/turndown-rules.js';

assert.deepEqual(normalizeImageDir('assets'), { dir: 'assets', error: '' });
assert.deepEqual(normalizeImageDir('  图片_1.v2 '), { dir: '图片_1.v2', error: '' });
assert.deepEqual(normalizeImageDir(''), { dir: 'images', error: '' });
assert.deepEqual(normalizeImageDir('   '), { dir: 'images', error: '' });
assert.deepEqual(normalizeImageDir('a'.repeat(32)), { dir: 'a'.repeat(32), error: '' });
assert.deepEqual(normalizeImageDir('a'.repeat(33)), { dir: 'images', error: 'too_long' });
assert.deepEqual(normalizeImageDir('图'.repeat(32)), { dir: '图'.repeat(32), error: '' });
assert.deepEqual(normalizeImageDir('图'.repeat(33)), { dir: 'images', error: 'too_long' });
assert.deepEqual(normalizeImageDir('my assets'), { dir: 'images', error: 'charset' });
assert.deepEqual(normalizeImageDir('a/b'), { dir: 'images', error: 'charset' });
assert.deepEqual(normalizeImageDir('.hidden'), { dir: 'images', error: 'dots' });
assert.deepEqual(normalizeImageDir('end.'), { dir: 'images', error: 'dots' });
assert.deepEqual(normalizeImageDir('con'), { dir: 'images', error: 'reserved' });
assert.deepEqual(normalizeImageDir('COM1'), { dir: 'images', error: 'reserved' });

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const one = [{ url: 'https://pic1.zhimg.com/v2-a.jpg', filename: 'img_001_v2-a.jpg' }];
const packed = applyImageResults('![图](assets/img_001_v2-a.jpg)', one, [{ ok: true, data: PNG }], 'assets');
assert.equal(packed.content, '![图](assets/img_001_v2-a.png)');
assert.deepEqual(packed.files.map((file) => file.filename), ['img_001_v2-a.png']);
const fallback = applyImageResults('![图](images/img_001_v2-a.jpg)', one, [{ ok: true, data: PNG }], 'my assets');
assert.equal(fallback.content, '![图](images/img_001_v2-a.png)', '非法目录回退到 images，仍能对上默认路径');

const zipBlob = await createZipWithImages('a.md', packed.content, packed.files, 'assets');
const zip = Buffer.from(await zipBlob.arrayBuffer()).toString('latin1');
assert.ok(zip.includes('assets/img_001_v2-a.png'));
assert.ok(!zip.includes('images/img_001_v2-a.png'));

{
  const doc = parseHTML('<!doctype html><html><body><img data-original="https://pic1.zhimg.com/v2-abc.jpg" alt="图"></body></html>').document;
  const td = createTurndownService(true, 'assets');
  assert.match(td.turndown(doc.body), /!\[图\]\(assets\/img_001_v2-abc\.jpg\)/);
}

console.log('image dir tests passed');
