// 首次使用引导：安装后打开一次，也能从设置的「关于」里再打开
import { applyThemePreference } from '../lib/export-options.js';
import { loadSyncSettings } from '../lib/settings.js';
import { loadLocale, uiLanguage } from '../lib/locale.js';
import { msg } from '../lib/page-i18n.js';
import { renderWelcome } from '../lib/welcome.js';

// 公开文章，不登录也能看到全文，有图也有公式
const EXAMPLE_URL = 'https://zhuanlan.zhihu.com/p/20945670';

// 引导页上「粘贴出来是什么样」：示例页真实导出的几行，只删不改
const SAMPLE = {
  preset: 'plain',
  note: String.raw`# CS231n课程笔记翻译：线性分类笔记（中）

……
## 多类支持向量机损失 Multiclass Support Vector Machine Loss
……
$$\displaystyle L_i=\sum_{j\not=y_i}max(0,s_j-s_{y_i}+\Delta)$$
……
## 实际考虑
……`,
};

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
    example: { url: EXAMPLE_URL, desc: msg('welExample', '打开一篇知乎文章，用它试一次。换成任意知乎回答、文章或收藏夹也行。'), sample: SAMPLE },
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
