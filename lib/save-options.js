/** 「保存去处」卡片的读写：图片开关沿用本插件原来的设置名 downloadImages */
import { loadSyncSettings } from './settings.js';

export async function loadSaveOptions() {
  const { downloadImages, ...rest } = await loadSyncSettings(['downloadImages', 'obsidianVault', 'obsidianFolder']);
  return { ...rest, saveImages: downloadImages };
}

export async function saveSaveOptions({ saveImages, ...rest }) {
  await chrome.storage.sync.set({ ...rest, ...(saveImages === undefined ? {} : { downloadImages: saveImages }) });
}
