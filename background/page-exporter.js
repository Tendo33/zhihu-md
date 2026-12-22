/**
 * 导出一个知乎页面：让页面里的脚本取内容，再送到用户选的地方。
 *
 * 整个过程在后台跑，弹窗关掉不影响；进度和结果按页面地址登记（lib/export-jobs.js），重新打开弹窗能接着看。
 * 弹窗、悬浮球、快捷键和右键菜单都走这里。
 */
import { folderStatus, saveToFolder } from '../lib/folder-store.js';
import { applyImageResults, normalizeImageDir } from '../lib/image-pack.js';
import { titleFromFilename } from '../lib/recent-exports.js';
import { wantsImages } from '../lib/save-panel.js';
import { createZipWithFiles, createZipWithImages } from '../lib/zip.js';

/** code：failure-reason.js / save-panel.js 里的错误码；没有合适的就留空，界面显示通用文案 */
export class ExportError extends Error {
  constructor(code, message = '', details = {}) {
    super(message || code);
    this.code = code || 'failed';
    this.details = details;
  }
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const SETTINGS = { downloadImages: null, includeComments: false, splitCollectionExport: false, incrementalSync: false };

export function createPageExporter({ jobs, tabs, storage, vault, downloadBlob, downloadImages, onFinished = () => {} }) {
  /** 选了笔记文件夹就用它；写不进去时报错，不会悄悄改成下载 */
  async function defaultTarget() {
    const { state } = await folderStatus().catch(() => ({ state: 'none' }));
    return state === 'none' ? 'download' : 'folder';
  }

  async function localize(notes, imageDir, progress) {
    const all = notes.flatMap((note) => note.images || []);
    const fetched = all.length
      ? await downloadImages(all, { onProgress: (done, total) => progress({ progress: { stage: 'images', done, total } }) })
      : [];
    let offset = 0;
    let failedImages = 0;
    let keptImages = 0;
    const files = notes.map(({ filename, content, images = [] }) => {
      const packed = applyImageResults(content, images, fetched.slice(offset, offset + images.length), imageDir);
      offset += images.length;
      failedImages += packed.failed;
      keptImages += packed.kept;
      return { filename, content: packed.content, images: packed.files };
    });
    return { files, counts: { images: files.reduce((n, f) => n + f.images.length, 0), failedImages, keptImages } };
  }

  /**
   * @param {object} data 内容脚本给的导出结果：{ filename, content, images, imageDir, splitFiles, folderName }
   * @param {'folder'|'mcp'|'download'} target
   */
  async function deliver(data, target, progress = () => {}) {
    const imageDir = normalizeImageDir(data.imageDir).dir;
    const split = data.splitFiles?.length > 0;
    const { files, counts } = await localize(split ? data.splitFiles : [data], imageDir, progress);

    if (target === 'folder') {
      const { folder, paths } = await saveToFolder(files.map((file) => ({ ...file, imageDir })), { subdir: split ? data.folderName : '' });
      return { target, filename: `${folder}/${split ? paths[0].split('/')[0] : paths[0]}`, ...counts };
    }
    if (target === 'mcp') {
      const saved = await vault.saveNotes(
        files.map((file) => ({ ...file, images: file.images.map((image) => ({ filename: image.filename, base64: toBase64(image.data) })) })),
        { imageDir, folderName: split ? data.folderName : '' },
      ).catch((error) => { throw new ExportError('mcp_failed', error?.message); });
      return { target, filename: [saved.vaultDirName, saved.relativePath].filter(Boolean).join('/'), ...counts };
    }

    const name = data.filename || 'zhihu-article.md';
    const stem = name.replace(/\.md$/i, '');
    let blob = new Blob([files[0].content], { type: 'text/markdown;charset=utf-8' });
    let filename = name;
    if (split) {
      blob = createZipWithFiles(files, imageDir);
      filename = `${data.folderName || stem}.zip`;
    } else if (files[0].images.length) {
      blob = await createZipWithImages(name, files[0].content, files[0].images, imageDir);
      filename = `${stem}_with_images.zip`;
    }
    const info = await downloadBlob(blob, filename).catch((error) => { throw new ExportError('save_failed', error?.message); });
    return { target: 'download', filename: info.filename || filename, downloadId: info.downloadId, ...counts };
  }

  async function run({ tabId, title, target, options }, progress) {
    const to = target || await defaultTarget();
    if (to === 'folder' && (await folderStatus()).state !== 'ready') await saveToFolder([]); // 先报权限问题，不白取内容
    const settings = await new Promise((resolve) => { storage.sync.get(SETTINGS, resolve); });
    const response = await tabs.sendMessage(tabId, {
      action: 'exportMarkdown',
      downloadImages: wantsImages(settings.downloadImages, { kind: to }),
      options: {
        includeComments: settings.includeComments,
        splitCollectionExport: settings.splitCollectionExport,
        incrementalSync: settings.incrementalSync,
        ...options,
      },
    });
    if (!response?.success) throw new ExportError(response?.reason, response?.error);
    const { data } = response;
    const saved = await deliver(data, to, progress);
    const { partial, truncated, incremental } = data;
    const result = { ...saved, partial, truncated, incremental };
    onFinished({ title: title || data.title || titleFromFilename(data.filename), ok: true, result, syncCommit: data.syncCommit });
    return result;
  }

  /**
   * @param {{ tabId: number, url: string, title?: string, target?: 'folder'|'mcp'|'download', options?: object }} request
   * @returns {Promise<{ success: true } & object | { success: false, code: string, error: string }>}
   */
  async function exportPage(request) {
    const { url, title = '' } = request;
    const already = jobs.isRunning(url);
    const job = await jobs.run(url, { action: 'export', title }, (progress) => run(request, progress));
    if (job.state === 'done') return { success: true, ...job.result };
    const { code, message, ...details } = job.error;
    if (!already && code !== 'no_new_items') onFinished({ title: title || url, ok: false });
    return { success: false, code, error: message, ...details };
  }

  return { exportPage, deliver };
}
