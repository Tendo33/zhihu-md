import { DEFAULT_IMAGE_DIR, normalizeImageDir } from './image-pack.js';

const UTF8_ENCODER = new TextEncoder();

// Slice-by-8 CRC-32 lookup tables (8 x 256 Uint32 entries) — processes 8 bytes per loop step
const CRC32_TABLES = (() => {
  const tables = Array.from({ length: 8 }, () => new Uint32Array(256));
  const t0 = tables[0];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t0[i] = c;
  }
  for (let t = 1; t < 8; t++) {
    const prev = tables[t - 1];
    const cur = tables[t];
    for (let i = 0; i < 256; i++) {
      cur[i] = t0[prev[i] & 0xFF] ^ (prev[i] >>> 8);
    }
  }
  return tables;
})();

const T0 = CRC32_TABLES[0];
const T1 = CRC32_TABLES[1];
const T2 = CRC32_TABLES[2];
const T3 = CRC32_TABLES[3];
const T4 = CRC32_TABLES[4];
const T5 = CRC32_TABLES[5];
const T6 = CRC32_TABLES[6];
const T7 = CRC32_TABLES[7];

/**
 * Create a ZIP file containing markdown and images
 * Uses a simple ZIP implementation without external libraries
 * @param {string} mdFilename
 * @param {string} mdContent
 * @param {Array} images
 * @param {string} [imageDir] 图片目录，默认 images；非法值回退默认
 * @returns {Promise<Blob>}
 */
export async function createZipWithImages(mdFilename, mdContent, images, imageDir = DEFAULT_IMAGE_DIR) {
  const dir = normalizeImageDir(imageDir).dir;
  const files = [
    { name: mdFilename, content: UTF8_ENCODER.encode(mdContent) }
  ];

  for (const img of images) {
    files.push({
      name: `${dir}/${img.filename}`,
      content: img.data
    });
  }

  return createZip(files);
}

/**
 * Create a ZIP file containing multiple Markdown files (e.g. split collection/column export).
 * @param {Array<{ filename: string, content: string, images?: Array<{ filename: string, data: Uint8Array }> }>} entries
 * @param {string} [imageDir] 各篇的图片都放在这个目录，文件名在整次导出里不重复
 * @returns {Blob}
 */
export function createZipWithFiles(entries, imageDir = DEFAULT_IMAGE_DIR) {
  const files = (entries || [])
    .filter((e) => e && e.filename)
    .flatMap((e) => [
      { name: e.filename, content: UTF8_ENCODER.encode(String(e.content ?? '')) },
      ...(e.images || []).map((image) => ({ name: `${imageDir}/${image.filename}`, content: image.data })),
    ]);
  return createZip(files);
}

/**
 * Simple ZIP file creator (no compression, store only)
 * Supports UTF-8 filenames for Chinese characters
 * @param {Array} files - Array of {name, content}
 * @returns {Blob}
 */
export function createZip(files) {
  const parts = [];
  const centralDirectory = [];
  let offset = 0;

  // UTF-8 flag (bit 11) for proper Chinese filename support
  const UTF8_FLAG = 0x0800;

  for (const file of files) {
    const nameBytes = UTF8_ENCODER.encode(file.name);
    const content = file.content;
    const crcValue = crc32(content);

    // Local file header
    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const localView = new DataView(localHeader);

    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, UTF8_FLAG, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0, true);
    localView.setUint32(14, crcValue, true);
    localView.setUint32(18, content.length, true);
    localView.setUint32(22, content.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);

    new Uint8Array(localHeader, 30).set(nameBytes);

    // Central directory header
    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const centralView = new DataView(centralHeader);

    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 0x0314, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, UTF8_FLAG, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0, true);
    centralView.setUint32(16, crcValue, true);
    centralView.setUint32(20, content.length, true);
    centralView.setUint32(24, content.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);

    new Uint8Array(centralHeader, 46).set(nameBytes);

    parts.push(new Uint8Array(localHeader));
    parts.push(content);
    centralDirectory.push(new Uint8Array(centralHeader));

    offset += localHeader.byteLength + content.length;
  }

  // End of central directory
  const centralDirSize = centralDirectory.reduce((sum, cd) => sum + cd.length, 0);
  const endRecord = new ArrayBuffer(22);
  const endView = new DataView(endRecord);

  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralDirSize, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);

  return new Blob([...parts, ...centralDirectory, new Uint8Array(endRecord)], { type: 'application/zip' });
}

/**
 * Calculate CRC-32 checksum using Slice-by-8 lookup tables (alignment-safe).
 * @param {Uint8Array} data
 * @returns {number}
 */
export function crc32(data) {
  let crc = 0xFFFFFFFF;
  const len = data.length;
  let i = 0;
  const end8 = len - 7;

  while (i < end8) {
    const lo = (data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24)) ^ crc;
    const hi = data[i + 4] | (data[i + 5] << 8) | (data[i + 6] << 16) | (data[i + 7] << 24);
    crc =
      T7[lo & 0xFF] ^
      T6[(lo >>> 8) & 0xFF] ^
      T5[(lo >>> 16) & 0xFF] ^
      T4[lo >>> 24] ^
      T3[hi & 0xFF] ^
      T2[(hi >>> 8) & 0xFF] ^
      T1[(hi >>> 16) & 0xFF] ^
      T0[hi >>> 24];
    i += 8;
  }

  while (i < len) {
    crc = T0[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
    i += 1;
  }

  return (crc ^ 0xFFFFFFFF) >>> 0;
}
