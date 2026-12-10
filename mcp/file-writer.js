/**
 * Safe local filesystem writer for saving exported Markdown + images directly to disk
 * (uncompressed, ready for Obsidian / Notion / project docs without manual ZIP extraction).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import { estimateMarkdownStats, sanitizeFilenameSegment } from '../lib/export-options.js';

const IMAGE_WRITE_CONCURRENCY = 8;

function safeMarkdownName(filename) {
  const base = path.basename(String(filename || 'zhihu-article.md'));
  const stem = base.replace(/\.md$/i, '');
  const clean = sanitizeFilenameSegment(stem, 100) || 'zhihu-article';
  return `${clean}.md`;
}

function safeImageName(filename, index) {
  const base = path.basename(String(filename || ''));
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned || `img_${String(index + 1).padStart(3, '0')}.jpg`;
}

async function resolveUniquePath(dir, filename, overwrite) {
  const initial = path.join(dir, filename);
  if (overwrite) return initial;

  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  for (let i = 0; i < 100; i++) {
    const candidate = i === 0 ? initial : path.join(dir, `${stem}_${i}${ext}`);
    try {
      await fs.access(candidate);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${stem}_${Date.now()}${ext}`);
}

/**
 * Save Markdown content and optional base64 images directly into outputDir.
 * @param {{
 *   outputDir: string,
 *   filename: string,
 *   content: string,
 *   images?: Array<{ filename: string, base64: string }>,
 *   imageDir?: string,
 *   overwrite?: boolean
 * }} params
 * @returns {Promise<{ markdownPath: string, imageDirPath: string|null, savedImages: string[] }>}
 */
export async function saveMarkdownToDisk({
  outputDir,
  filename,
  content,
  images = [],
  imageDir = DEFAULT_IMAGE_DIR,
  overwrite = true,
}) {
  if (!outputDir || typeof outputDir !== 'string') {
    throw new Error('output_dir is required');
  }
  const absDir = path.resolve(outputDir);
  await fs.mkdir(absDir, { recursive: true });

  const safeMdName = safeMarkdownName(filename);
  const markdownPath = await resolveUniquePath(absDir, safeMdName, overwrite);

  // Double-check resolved path remains inside absDir
  if (!markdownPath.startsWith(absDir + path.sep) && markdownPath !== absDir) {
    throw new Error('Refusing to write outside output_dir');
  }

  const text = String(content ?? '');
  await fs.writeFile(markdownPath, text, 'utf8');
  const stats = estimateMarkdownStats(text);

  const savedImages = [];
  let imageDirPath = null;

  if (Array.isArray(images) && images.length > 0) {
    const safeImgDir = normalizeImageDir(imageDir).dir;
    imageDirPath = path.join(absDir, safeImgDir);
    await fs.mkdir(imageDirPath, { recursive: true });

    const jobs = [];
    for (let i = 0; i < images.length; i += 1) {
      const img = images[i];
      if (!img || !img.base64) continue;
      const imgName = safeImageName(img.filename, i);
      const target = path.join(imageDirPath, imgName);
      if (!target.startsWith(imageDirPath + path.sep)) continue;
      jobs.push({ target, base64: img.base64 });
    }

    const written = new Array(jobs.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < jobs.length) {
        const idx = cursor++;
        const job = jobs[idx];
        await fs.writeFile(job.target, Buffer.from(job.base64, 'base64'));
        written[idx] = job.target;
      }
    };
    await Promise.all(Array.from({ length: Math.min(IMAGE_WRITE_CONCURRENCY, jobs.length) }, worker));
    for (const p of written) {
      if (p) savedImages.push(p);
    }
  }

  return {
    markdownPath,
    imageDirPath,
    savedImages,
    bytes: Buffer.byteLength(text, 'utf8'),
    estimatedTokens: stats.estimatedTokens,
    readingMinutes: stats.readingMinutes,
  };
}

/**
 * Save a split multi-file export (e.g. collection/column articles + INDEX.md) into a subfolder.
 */
export async function saveSplitFilesToDisk({
  outputDir,
  subdir = '',
  files = [],
  overwrite = true,
}) {
  if (!outputDir || typeof outputDir !== 'string') {
    throw new Error('output_dir is required');
  }
  const absRoot = path.resolve(outputDir);
  const safeSub = subdir ? sanitizeFilenameSegment(subdir, 100) : '';
  const targetDir = safeSub ? path.resolve(absRoot, safeSub) : absRoot;
  if (targetDir !== absRoot && !targetDir.startsWith(absRoot + path.sep)) {
    throw new Error('Refusing to write outside output_dir');
  }
  await fs.mkdir(targetDir, { recursive: true });
  const validFiles = (Array.isArray(files) ? files : []).filter((f) => f && f.filename);
  const results = new Array(validFiles.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < validFiles.length) {
      const idx = cursor++;
      const file = validFiles[idx];
      results[idx] = await saveMarkdownToDisk({
        outputDir: targetDir,
        filename: file.filename,
        content: String(file.content ?? ''),
        overwrite,
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(IMAGE_WRITE_CONCURRENCY, validFiles.length) }, worker));
  const savedFiles = [];
  let totalTokens = 0;
  for (const saved of results) {
    if (!saved) continue;
    savedFiles.push(saved.markdownPath);
    totalTokens += saved.estimatedTokens;
  }
  return {
    targetDir,
    savedFiles,
    estimatedTokens: totalTokens,
  };
}
