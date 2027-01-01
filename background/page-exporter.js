/**
 * 导出一个知乎页面：让页面里的脚本取内容，再送到用户选的地方。
 *
 * 整个过程在后台跑，弹窗关掉不影响；进度和结果按页面地址登记（lib/export-jobs.js），重新打开弹窗能接着看。
 * 弹窗、悬浮球、快捷键和右键菜单都走这里。
 */
import { askToRead } from '../lib/cancel.js';
import { folderStatus, saveToFolder } from '../lib/folder-store.js';
import { itemLimit } from '../lib/answer-limit.js';
import { DEFAULT_EXPORT_OPTIONS } from '../lib/export-options.js';
import { applyImageResults, DEFAULT_IMAGE_DIR, normalizeImageDir } from '../lib/image-pack.js';
import { checkUrlType } from '../lib/page-detector.js';
import { titleFromFilename } from '../lib/recent-exports.js';
import { isSavePending, wantsImages } from '../lib/save-panel.js';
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

const SETTINGS = { ...DEFAULT_EXPORT_OPTIONS, downloadImages: null, imageDir: DEFAULT_IMAGE_DIR, maxAnswerCount: 20 };

/**
 * 暂停过，或刚刚中断、没存成的收藏夹任务接着做；更早的失败从头来，免得漏掉这期间的新条目。
 * 保存窗口还开着的那次内容已经取完，之后可能存好了，也从头来。
 */
const RESUME_FAILED_MS = 60 * 60 * 1000;
const canResume = (job) => job?.state === 'paused' || job?.state === 'running' || (job?.state === 'failed' && !isSavePending(job.error?.code) && Date.now() - (job.finishedAt || job.updatedAt) < RESUME_FAILED_MS);

export function createPageExporter({ jobs, tabs, storage, vault, downloadBlob, downloadImages, collection, onFinished = () => {}, recordDownload = () => {} }) {
  /** 选了笔记文件夹就用它；写不进去时报错，不会悄悄改成下载 */
  async function defaultTarget() {
    const { state } = await folderStatus().catch(() => ({ state: 'none' }));
    return state === 'none' ? 'download' : 'folder';
  }

  /** save = false：正文里的本地图片路径换回在线地址 */
  async function localize(notes, imageDir, progress, save, signal) {
    const all = notes.flatMap((note) => note.images || []);
    const fetched = all.length && save
      ? await downloadImages(all, { signal, onProgress: (done, total) => progress({ progress: { stage: 'images', done, total } }) })
      : all.map(() => ({ ok: false, kept: true }));
    let offset = 0;
    let failedImages = 0;
    let keptImages = 0;
    const files = notes.map(({ filename, content, images = [] }) => {
      const packed = applyImageResults(content, images, fetched.slice(offset, offset + images.length), imageDir);
      offset += images.length;
      failedImages += packed.failed;
      if (save) keptImages += packed.kept;
      return { filename, content: packed.content, images: packed.files };
    });
    return { files, counts: { images: files.reduce((n, f) => n + f.images.length, 0), failedImages, keptImages } };
  }

  /**
   * @param {object} data 内容脚本给的导出结果：{ filename, content, images, imageDir, splitFiles, folderName, saveImages }；saveImages 为 false 时不下载 images，正文改用在线地址
   * @param {'folder'|'mcp'|'download'} target
   * @param {{ signal?: AbortSignal, commit: () => void }} [control] 见 export-jobs.js 的 run()
   */
  async function deliver(data, target, progress = () => {}, control = { commit() {} }) {
    const imageDir = normalizeImageDir(data.imageDir).dir;
    const split = data.splitFiles?.length > 0;
    const { files, counts } = await localize(split ? data.splitFiles : [data], imageDir, progress, data.saveImages !== false, control.signal);
    control.commit(); // 取消过就到此为止；从这里起开始写，不能再取消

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
      filename = `${stem}.zip`;
    }
    const info = await downloadBlob(blob, filename, {
      // 下载一建立就交给账本等结果：之后后台被停掉、保存窗口开很久、下载记录被清掉，都不会漏记
      onStarted: (downloadId) => { if (data.syncCommit) recordDownload(data.syncCommit, downloadId); },
      onWaiting: () => progress({ progress: { stage: 'saving' } }),
    }).catch((error) => {
      throw new ExportError(error?.code || 'save_failed', error?.message);
    });
    return { target: 'download', filename: info.filename || filename, downloadId: info.downloadId, ...counts };
  }

  /** 页面脚本一次读完的导出（问题页）：标签页 → 登记进度的函数 */
  const reading = new Map();

  async function readPage({ tabId, options }, saveImages, settings, progress, signal) {
    if (progress) reading.set(tabId, progress);
    const { limit, ...rest } = options || {};
    const response = await askToRead((message) => tabs.sendMessage(tabId, message), {
      action: 'exportMarkdown',
      downloadImages: saveImages,
      options: {
        includeComments: settings.includeComments,
        splitCollectionExport: settings.splitCollectionExport,
        incrementalSync: settings.incrementalSync,
        ...(limit ? { maxAnswerCount: itemLimit(limit) } : {}),
        ...rest,
      },
    }, signal).finally(() => { if (reading.get(tabId) === progress) reading.delete(tabId); });
    if (!response?.success) throw new ExportError(response?.reason, response?.error);
    return response.data;
  }

  /** 收藏夹、专栏、作者文章一页一页取，能暂停和续传；接口不能用时由页面脚本读页面上已有的 */
  async function readList(request, saveImages, settings, progress, signal) {
    const { limit, finish } = request.options || {};
    const restart = request.options?.restart || !canResume(request.last);
    const count = itemLimit(limit ?? settings.maxAnswerCount);
    const got = await collection.collect(request, {
      limit: count, incremental: settings.incrementalSync, imageDir: normalizeImageDir(settings.imageDir).dir, opts: settings, restart, finish, signal,
    }, (state) => progress({ progress: state }));
    if (got.data) return { ...got.data, saveImages };
    if (got.paused) return got;
    if (got.reason === 'no_list_api' || got.reason === 'list_api') return readPage({ ...request, options: { maxAnswerCount: count } }, false, settings, undefined, signal);
    throw new ExportError(got.reason);
  }

  async function run(request, note, control) {
    const { title, target, url, tabId } = request;
    // 弹窗看登记的进度，悬浮球只能靠消息知道取到第几条、在等用户选位置
    let rest = false;
    const progress = (state) => {
      note(state);
      const { stage } = state.progress || {};
      const action = { items: 'exportStep', saving: 'exportSaving' }[stage];
      if (action) tabs.sendMessage(tabId, { action, progress: rest && stage === 'items' ? { ...state.progress, rest } : state.progress }).catch(() => {});
    };
    const to = target || await defaultTarget();
    if (to === 'folder' && (await folderStatus()).state !== 'ready') await saveToFolder([]); // 先报权限问题，不白取内容
    const settings = await new Promise((resolve) => { storage.sync.get(SETTINGS, resolve); });
    const saveImages = wantsImages(settings.downloadImages, { kind: to });
    rest = saveImages; // 取完条目还要下图片：要多久这时还不知道
    const page = checkUrlType(url);
    const isList = Boolean(page?.isCollection || page?.isColumnList);
    const data = isList ? await readList(request, saveImages, settings, progress, control.signal) : await readPage(request, saveImages, settings, progress, control.signal);
    if (data.paused) return data;
    const saved = await deliver(data, to, progress, control);
    const { partial, truncated, incremental } = data;
    const result = { ...saved, partial, truncated, incremental };
    if (isList) await collection.clear(url);
    onFinished({ title: title || data.title || titleFromFilename(data.filename), ok: true, result, syncCommit: data.syncCommit });
    return result;
  }

  /**
   * @param {{ tabId: number, url: string, title?: string, target?: 'folder'|'mcp'|'download', options?: object }} request
   * @param {{ limit?: number, restart?: boolean, finish?: boolean }} [request.options] 最多几条（问题、收藏夹、专栏）；重新开始、先存已取到的（收藏夹、专栏）
   * @returns {Promise<{ success: true } & object | { success: false, code: string, error: string }>}
   */
  async function exportPage(request) {
    const { url, title = '' } = request;
    const already = jobs.isRunning(url);
    const last = await jobs.read(url).catch(() => null);
    const job = await jobs.run(url, { action: 'export', title }, (progress, control) => run({ ...request, last }, progress, control), request.tabId);
    if (job.state === 'done') return { success: true, ...job.result };
    if (job.state === 'paused') return { success: false, code: 'paused', ...job.result };
    const { code, message, ...details } = job.error;
    if (!already && code !== 'no_new_items' && code !== 'canceled' && !isSavePending(code)) onFinished({ title: title || url, ok: false });
    return { success: false, code, error: message, ...details };
  }

  /** 页面脚本报来的进度；只有正在导出的标签页才登记 */
  function reportProgress(tabId, { stage, answers, ...counts } = {}) {
    const [done, total, limit, known, min] = ['done', 'total', 'limit', 'known', 'min'].map((key) => Number(counts[key]) || 0);
    reading.get(tabId)?.({ progress: { stage, done, total, limit, known, min, answers: Boolean(answers) } });
  }

  /**
   * 预览页要的内容：和导出走同一条路，只是不保存。图片写成本地路径并附上地址，存不存由保存时决定。
   * 收藏夹取到一半停下时，先给已经取到的，并在 partial 里说清差多少。
   */
  async function readNote({ tabId, url, options }, progress = () => {}) {
    try {
      const settings = { ...await new Promise((resolve) => { storage.sync.get(SETTINGS, resolve); }), splitCollectionExport: false };
      const page = checkUrlType(url);
      const report = (state) => progress(state.progress);
      if (!page?.isCollection && !page?.isColumnList) return { success: true, data: await readPage({ tabId, options }, true, settings, report) };

      const last = await jobs.read(url).catch(() => null);
      const request = { tabId, url, options, last };
      let data = await readList(request, true, settings, report);
      if (data.paused) {
        const { done, total, limit, reason } = data;
        data = await readList({ ...request, options: { ...options, finish: true }, last: { state: 'paused' } }, true, settings, report);
        data.partial = { exported: done - (data.partial ? data.partial.total - data.partial.exported : 0), total: Math.min(total || limit, limit), reason };
      }
      if (!canResume(last)) await collection.clear(url); // 暂停中的导出还要靠这份进度续传
      return { success: true, data };
    } catch (error) {
      return { success: false, reason: error.code, error: error.message };
    }
  }

  /** 预览页里挑好的内容：已经是 Markdown，只差保存 */
  async function saveNote(note, target) {
    try {
      const result = await deliver(note, target);
      onFinished({ title: note.title, ok: true, result, syncCommit: note.syncCommit });
      return { success: true, ...result };
    } catch (error) {
      if (!isSavePending(error.code)) onFinished({ title: note.title, ok: false });
      return { success: false, code: error.code || 'save_failed', error: error.message, ...error.details };
    }
  }

  return { exportPage, cancel: jobs.cancel, reportProgress, readNote, saveNote, deliver };
}
