/**
 * Where notes go and how a save went, in the same words everywhere in the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { folderStatus } from './folder-store.js';

const TEXT = {
  zh: {
    folderLocked: '浏览器收回了「{name}」的写入权限。点「恢复访问」，询问时选「每次访问时都允许」，以后就不用再点。',
    folderUnsupported: '这个浏览器不能直接写入文件夹。可以用下面的 Obsidian，或者导出后自己放进笔记库。',
    pick: '选择文件夹',
    change: '更换',
    unlock: '恢复访问',
    forget: '停用',
    pickFailed: '没能使用这个文件夹，请换一个再试。',
    images: '把图片也存下来',
    imagesDesc: '存进文件夹时一起保存图片；下载时打成 ZIP。复制始终保留在线链接。',
    vault: 'Obsidian 库名',
    vaultDesc: '没有选文件夹时使用：正文经剪贴板交给 Obsidian 新建笔记，图片保留在线链接。要和 Obsidian 里显示的库名一致。',
    vaultFolder: '库内文件夹',
    vaultFolderDesc: '可选，相对库的根目录，例如 {example}。',
    // popup
    saveTo: '保存到 {name}',
    saveToTitle: '把 Markdown 和图片直接写进笔记文件夹「{name}」',
    saveToObsidian: '存入 Obsidian',
    saveToObsidianTitle: '复制 Markdown，并在 {name} 里新建笔记',
    saveToVault: '直存知识库',
    saveToVaultTitle: '通过本地服务直接写入 {name}',
    images_progress: '正在下载图片 {done}/{total}',
    saving_progress: '请在保存窗口里选择位置…',
    obsidianSent: '已复制，正在打开 Obsidian',
    obsidianSentHint: 'Obsidian 没有打开的话，Markdown 还在剪贴板里，可以手动粘贴到新笔记。',
    err_obsidian: ['没能交给 Obsidian', '别关这个小窗，再试一次，或改用「复制 Markdown」。'],
    err_mcp_failed: ['没能写入知识库', '确认本地服务还在运行，再点「重试」。'],
    err_save_failed: ['没有保存成功', '点「重试」再试一次。'],
    canceled: '已取消，没有保存',
    canceledCopy: '已取消，没有复制',
    err_canceled: ['已取消，没有保存', ''],
    err_download_canceled: ['已取消，没有保存', '需要的话重新导出一次。'],
    err_download_pending: ['还没有保存完', '浏览器的保存窗口可能还开着，选好位置就会存好，不用重新导出。'],
    withImagesTitle: '下载文中图片，和 Markdown 一起保存；直接下载时打成 ZIP。复制和问 AI 时，图片保留在线链接',
    imagesOnExport: '导出时下载图片', imagesOnSave: '保存时下载图片', imagesOnDownload: '下载文件时带上图片',
    properties: '开头加 Obsidian 标签', propertiesBrief: 'Obsidian 标签',
    propertiesTitle: '在笔记开头写上标签、别名和保存时间，在 Obsidian 里能按标签找到。导出和复制都会带上；不影响保存位置',
    retry: '重试',
    openSettings: '打开设置',
    imagesFailed: '{failed} 张图片未能下载，已保留在线链接',
    err_folder_none: ['还没有选择文件夹', '在设置里选一个笔记文件夹。'],
    err_folder_locked: ['没有写入「{name}」的权限', '点「重试」，浏览器询问时选择允许。'],
    err_folder_locked_page: ['没有写入「{name}」的权限', '点浏览器工具栏里的扩展图标，再点「保存到 {name}」恢复。'],
    err_folder_missing: ['找不到文件夹「{name}」', '它可能被移动或删除了，请在设置里重新选择。'],
    err_folder_full: ['磁盘空间不够，没有保存', '清理后点「重试」。'],
    err_folder_failed: ['没能写入「{name}」', '确认文件夹不是只读的，再点「重试」。'],
    err_interrupted: ['上次导出中断了，没有保存', '浏览器停掉了后台进程。点「重试」重新导出。'],
  },
  en: {
    folderLocked: 'The browser withdrew access to “{name}”. Select Restore access and choose “Allow on every visit”, so you won’t be asked again.',
    folderUnsupported: 'This browser can’t write to a folder directly. Use Obsidian below, or export and move the file into your notes.',
    pick: 'Choose folder',
    change: 'Change',
    unlock: 'Restore access',
    forget: 'Turn off',
    pickFailed: 'That folder can’t be used. Try another one.',
    images: 'Save images locally',
    imagesDesc: 'Images are saved next to the note in your folder, or packed in a ZIP when you download. Copy always keeps online links.',
    vault: 'Obsidian vault name',
    vaultDesc: 'Used when no folder is chosen: the Markdown goes to Obsidian through the clipboard as a new note, and images stay online links. Must match the vault name shown in Obsidian.',
    vaultFolder: 'Folder in the vault',
    vaultFolderDesc: 'Optional, relative to the vault root, for example {example}.',
    saveTo: 'Save to {name}',
    saveToTitle: 'Writes the Markdown and its images straight into your notes folder “{name}”',
    saveToObsidian: 'Save to Obsidian',
    saveToObsidianTitle: 'Copies the Markdown and opens it as a new note in {name}',
    saveToVault: 'Save to Vault',
    saveToVaultTitle: 'Writes straight into {name} through the local service',
    images_progress: 'Downloading images {done}/{total}',
    saving_progress: 'Choose where to save it…',
    obsidianSent: 'Copied, opening Obsidian',
    obsidianSentHint: 'If Obsidian doesn’t open, the Markdown is still on your clipboard: paste it into a new note.',
    err_obsidian: ['Couldn’t send to Obsidian', 'Keep the popup open and try again, or use Copy Markdown.'],
    err_mcp_failed: ['Couldn’t write to the vault', 'Check that the local service is still running, then select Retry.'],
    err_save_failed: ['Not saved', 'Select Retry to try again.'],
    canceled: 'Canceled, nothing was saved',
    canceledCopy: 'Canceled, nothing was copied',
    err_canceled: ['Canceled, nothing was saved', ''],
    err_download_canceled: ['Canceled, nothing was saved', 'Export again if you still need the file.'],
    err_download_pending: ['Not saved yet', 'The browser’s save dialog may still be open. Choose a location there and the file will be saved; no need to export again.'],
    withImagesTitle: 'Save the images together with the Markdown; downloads become a ZIP. Copying and asking keep the online links',
    imagesOnExport: 'Save images on export', imagesOnSave: 'Save images too', imagesOnDownload: 'Save images on download',
    properties: 'Obsidian tags at top', propertiesBrief: 'Obsidian tags',
    propertiesTitle: 'Starts the note with tags, aliases and the time it was saved, so Obsidian can find it by tag. In exports and copies; it doesn’t change where the note is saved',
    retry: 'Retry',
    openSettings: 'Open settings',
    imagesFailed: '{failed} images couldn’t be downloaded and stay online links',
    err_folder_none: ['No folder chosen yet', 'Choose a notes folder in Settings.'],
    err_folder_locked: ['No permission to write to “{name}”', 'Select Retry and allow access when the browser asks.'],
    err_folder_locked_page: ['No permission to write to “{name}”', 'Open the extension from the browser toolbar and select “Save to {name}” to restore access.'],
    err_folder_missing: ['Can’t find the folder “{name}”', 'It may have been moved or deleted. Choose it again in Settings.'],
    err_folder_full: ['Not saved: the disk is full', 'Free some space, then select Retry.'],
    err_folder_failed: ['Couldn’t write to “{name}”', 'Check that the folder isn’t read-only, then select Retry.'],
    err_interrupted: ['The last export was interrupted and not saved', 'The browser stopped the background process. Select Retry to export again.'],
  },
};

/** saveText('zh')('saveTo', { name }) → string; err_* keys → [title, what to do next] */
export function saveText(lang) {
  const table = String(lang || '').toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en;
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  return (key, vars = {}) => (Array.isArray(table[key]) ? table[key].map((s) => fill(s, vars)) : fill(table[key] ?? '', vars));
}

/** [title, what to do next] for a save that failed, or null when the code is not one of ours */
export function saveErrorText(lang, code, folder = '', { onPage = false } = {}) {
  const t = saveText(lang);
  const text = t(`err_${code}${onPage && code === 'folder_locked' ? '_page' : ''}`, { name: folder });
  return text || null;
}

/** The save dialog is still open: not a failure, and exporting again would only make a second copy */
export const isSavePending = (code) => code === 'download_pending';

/** Errors that a retry cannot fix; the popup offers Settings instead */
export const needsSettings = (code) => code === 'folder_none' || code === 'folder_missing';

export const canRetry = (code) => !needsSettings(code) && !isSavePending(code);

/**
 * Where the popup's main button saves. The folder wins because it needs nothing else to be running.
 * @returns {{ kind: 'folder'|'mcp'|'obsidian'|'', name: string, locked?: boolean }}
 */
export async function saveTarget({ mcpStatus, obsidianVault } = {}) {
  const folder = await folderStatus().catch(() => ({ state: 'none' }));
  if (folder.state !== 'none') return { kind: 'folder', name: folder.name, locked: folder.state === 'locked' };
  if (mcpStatus?.state === 'connected' && mcpStatus.vaultEnabled) return { kind: 'mcp', name: mcpStatus.vaultDirName || '' };
  if (String(obsidianVault || '').trim()) return { kind: 'obsidian', name: String(obsidianVault).trim() };
  return { kind: '', name: '' };
}

/** The popup's save button for a target from saveTarget() */
export function saveButtonText(lang, { kind, name }) {
  const key = { folder: 'saveTo', mcp: 'saveToVault', obsidian: 'saveToObsidian' }[kind];
  const t = saveText(lang);
  return key ? { label: t(key, { name }), title: t(`${key}Title`, { name }) } : { label: '', title: '' };
}

/** The user's choice if there is one; otherwise notes saved to disk come with their images */
export const wantsImages = (stored, target) => (typeof stored === 'boolean' ? stored : target?.kind === 'folder' || target?.kind === 'mcp');
