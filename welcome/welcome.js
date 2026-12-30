// 首次使用引导：安装后打开一次，也能从设置的「关于」里再打开
import { applyThemePreference } from '../lib/export-options.js';
import { loadSyncSettings } from '../lib/settings.js';
import { loadLocale, uiLanguage } from '../lib/locale.js';
import { msg } from '../lib/page-i18n.js';
import { renderWelcome } from '../lib/welcome.js';

// 公开文章，不登录也能看到全文，有图也有公式
const EXAMPLE_URL = 'https://zhuanlan.zhihu.com/p/20945670';

async function main() {
  const [{ themePreference }, commands] = await Promise.all([
    loadSyncSettings({ themePreference: 'auto' }),
    chrome.commands?.getAll().catch(() => []) ?? [],
    loadLocale(),
  ]);
  applyThemePreference(themePreference);
  document.documentElement.lang = uiLanguage();
  await renderWelcome({
    lang: uiLanguage(),
    name: 'Zhihu to Markdown',
    icon: '../icons/icon128.png',
    example: { url: EXAMPLE_URL, desc: msg('welExample', '打开一篇知乎文章，用它试一次。换成任意知乎回答、文章或收藏夹也行。') },
    shortcut: commands.find((c) => c.name === 'export-page')?.shortcut || '',
    folderExample: 'Inbox/Zhihu',
    // 图片开关在知乎这边存成 downloadImages
    async load() {
      const { downloadImages, ...rest } = await loadSyncSettings({ downloadImages: null, obsidianVault: '', obsidianFolder: '' });
      return { ...rest, saveImages: downloadImages };
    },
    save: ({ saveImages, ...rest }) => chrome.storage.sync.set({ ...rest, ...(saveImages === undefined ? {} : { downloadImages: saveImages }) }),
  });
}

main();
