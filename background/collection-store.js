/** 收藏夹 / 专栏已取到的条目，按页面地址存在 IndexedDB 里：带正文可能有几十 MB，chrome.storage 放不下 */
const DB = 'zhihu-md';
const STORE = 'collections';
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function use(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const collectionStore = {
  async get(key) {
    const saved = await use('readonly', (store) => store.get(key));
    return saved && Date.now() - saved.savedAt < KEEP_MS ? saved : null;
  },
  set: (key, value) => use('readwrite', (store) => { store.put({ ...value, savedAt: Date.now() }, key); }),
  delete: (key) => use('readwrite', (store) => { store.delete(key); }),
  /** 放弃的任务不留在磁盘上 */
  prune: () => use('readwrite', (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (Date.now() - cursor.value.savedAt >= KEEP_MS) cursor.delete();
      cursor.continue();
    };
  }),
};
