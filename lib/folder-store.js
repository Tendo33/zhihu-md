/**
 * Save notes straight into a folder the user picked, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The folder handle lives in this extension's IndexedDB, because chrome.storage cannot hold one. Picking a
 * folder and asking for access again need a page and a click; writing works in the background too.
 */

const DB_NAME = 'to-md';
const STORE = 'handles';
const KEY = 'saveFolder';
const RW = Object.freeze({ mode: 'readwrite' });
const MAX_NAME_BYTES = 180; // most file systems stop at 255 bytes; leaves room for " (2).md" and temp suffixes

/** code: folder_none | folder_locked | folder_missing | folder_full | folder_failed */
export class FolderError extends Error {
  constructor(code, cause, folder = '') {
    super(cause?.message || code);
    this.name = 'FolderError';
    this.code = code;
    this.details = { folder }; // its name, for the message shown to the user
  }
}

function folderError(error, folder) {
  if (error instanceof FolderError) return error;
  const code = { NotAllowedError: 'folder_locked', SecurityError: 'folder_locked', NotFoundError: 'folder_missing', QuotaExceededError: 'folder_full' }[error?.name];
  return new FolderError(code || 'folder_failed', error, folder);
}

function withStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

export const canPickFolder = (win = globalThis) => typeof win.showDirectoryPicker === 'function';

export const setFolder = (handle) => withStore('readwrite', (s) => s.put(handle, KEY));
export const forgetFolder = () => withStore('readwrite', (s) => s.delete(KEY));
const getFolder = () => withStore('readonly', (s) => s.get(KEY)).catch(() => null);

/** Needs a click. Resolves to the folder's name, or '' when the user closed the picker. */
export async function pickFolder(win = globalThis) {
  let handle;
  try {
    handle = await win.showDirectoryPicker({ id: 'to-md-notes', startIn: 'documents', ...RW });
  } catch (error) {
    if (error?.name === 'AbortError') return '';
    throw folderError(error);
  }
  await setFolder(handle);
  return handle.name;
}

/** state: 'none' | 'ready' | 'locked' (the browser wants the user to allow access again) */
export async function folderStatus() {
  const handle = await getFolder();
  if (!handle) return { state: 'none', name: '' };
  const permission = await handle.queryPermission?.(RW).catch(() => 'prompt') ?? 'granted';
  return { state: permission === 'granted' ? 'ready' : 'locked', name: handle.name };
}

/** Needs a click. Asks the browser for access to the same folder again. */
export async function unlockFolder() {
  const handle = await getFolder();
  if (!handle) return false;
  return (await handle.requestPermission?.(RW) ?? 'granted') === 'granted';
}

/** One path segment that every common file system, Obsidian and the File System Access API accept */
export function safeSegment(input, fallback = '') {
  const clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[.\s]+$/, '');
  // eslint-disable-next-line no-control-regex -- file systems reject control characters
  const base = clean(String(input ?? '').normalize('NFC').replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g, ' '));
  const encoder = new TextEncoder();
  let cut = '';
  let bytes = 0;
  for (const ch of base) {
    bytes += encoder.encode(ch).length;
    if (bytes > MAX_NAME_BYTES) break;
    cut += ch;
  }
  const name = clean(cut) || fallback;
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `_${name}` : name;
}

async function taken(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (error) {
    if (error?.name === 'NotFoundError') return false;
    if (error?.name === 'TypeMismatchError') return true;
    throw error;
  }
}

async function writeFile(dir, name, data) {
  const file = await dir.getFileHandle(name, { create: true });
  try {
    const out = await file.createWritable(); // goes to a temporary file until close()
    await out.write(data);
    await out.close();
  } catch (error) {
    await dir.removeEntry(name).catch(() => {}); // the empty file `create` made
    throw error;
  }
}

/** A file name's stem as a link-safe folder name: no spaces or brackets, so Markdown links need no escaping */
const linkSafe = (stem) => stem.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'note';

async function writeNote(dir, { filename, content, images = [], imageDir = 'images' }) {
  const stem = safeSegment(String(filename || '').replace(/\.md$/i, ''), 'note');
  let name = stem;
  for (let n = 2; await taken(dir, `${name}.md`); n += 1) name = `${stem} (${n})`;

  let text = content;
  let undo = async () => {};
  if (images.length) {
    // Every note gets its own image folder: notes share the folder, and figure names such as fig1.png repeat
    const all = await dir.getDirectoryHandle(imageDir, { create: true });
    const slug = linkSafe(name);
    let own = slug;
    for (let n = 2; await taken(all, own); n += 1) own = `${slug}-${n}`;
    const target = await all.getDirectoryHandle(own, { create: true });
    undo = () => all.removeEntry(own, { recursive: true });
    const from = `${imageDir}/`;
    text = content.split(`](${from}`).join(`](${from}${own}/`).split(`src="${from}`).join(`src="${from}${own}/`);
    try {
      for (const { filename: file, data } of images) await writeFile(target, file, data);
    } catch (error) {
      await undo().catch(() => {});
      throw error;
    }
  }
  try {
    await writeFile(dir, `${name}.md`, text); // last, so a note never points at images that are not there
  } catch (error) {
    await undo().catch(() => {});
    throw error;
  }
  return `${name}.md`;
}

/** A note saved earlier, by the path saveToFolder() gave ("folder/Title.md"). Null when it is not there any more. May ask for access, so call it from a click. */
export async function readSaved(path) {
  const [folder, ...names] = String(path).split('/');
  const root = await getFolder();
  if (!root || root.name !== folder || !names.length || !(await unlockFolder())) return null;
  try {
    let dir = root;
    for (const name of names.slice(0, -1)) dir = await dir.getDirectoryHandle(name);
    return await (await dir.getFileHandle(names.at(-1))).getFile();
  } catch (error) {
    if (['NotFoundError', 'TypeMismatchError'].includes(error?.name)) return null;
    throw folderError(error, root.name);
  }
}

let queue = Promise.resolve();

/**
 * Write notes into the picked folder. Never overwrites: a second copy becomes "Title (2).md".
 * @param {{ filename: string, content: string, images?: { filename: string, data: Uint8Array }[], imageDir?: string }[]} notes
 *   links to local images must look like `](<imageDir>/<filename>)`
 * @param {{ subdir?: string }} [options] subdir: put the notes in a new subfolder with this name
 * @returns {Promise<{ folder: string, paths: string[], images: number }>} paths are relative to the folder
 */
export function saveToFolder(notes, { subdir = '' } = {}) {
  const run = queue.then(async () => {
    const root = await getFolder();
    if (!root) throw new FolderError('folder_none');
    if ((await folderStatus()).state !== 'ready') throw new FolderError('folder_locked', null, root.name);
    try {
      const wanted = safeSegment(subdir);
      let sub = wanted; // an earlier export keeps its folder: its index links to files by name
      for (let n = 2; sub && await taken(root, sub); n += 1) sub = `${wanted} (${n})`;
      const dir = sub ? await root.getDirectoryHandle(sub, { create: true }) : root;
      const paths = [];
      let images = 0;
      for (const note of notes) {
        paths.push([sub, await writeNote(dir, note)].filter(Boolean).join('/'));
        images += note.images?.length || 0;
      }
      return { folder: root.name, paths, images };
    } catch (error) {
      throw folderError(error, root.name);
    }
  });
  queue = run.catch(() => {}); // one save at a time: picking a free name and writing it must not interleave
  return run;
}
