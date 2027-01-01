/** 设置页里知乎自己的部分：评论、条数、悬浮球、图片文件夹。页面和通用选项在共用的 settings-app.js */
import { capAnswerCount, MAX_ANSWER_LIMIT, normalizeAnswerCount } from '../lib/answer-limit.js';
import {
  applyThemePreference, buildFrontMatter, DEFAULT_FILENAME_TEMPLATE, normalizeCommentCount, normalizeFilenameTemplate, normalizeMinVoteCount, renderFilename,
} from '../lib/export-options.js';
import { normalizeImageDir } from '../lib/image-pack.js';
import { applyLanguage, LANGUAGE_KEY, readLocale, uiLanguage } from '../lib/locale.js';
import { msg } from '../lib/page-i18n.js';
import { startSettings } from '../lib/settings-app.js';
import { DEFAULT_SYNC_SETTINGS, loadSyncSettings, RESETTABLE_SYNC_KEYS } from '../lib/settings.js';
import { h } from '../lib/ui-dom.js';

const SAMPLE = { title: '如何用 Markdown 整理阅读笔记', author: '示例作者', type: 'column' };
const IMAGE_DIR_ERRORS = {
  too_long: ['optImageDirErrTooLong', '最多 32 个字符'],
  charset: ['optImageDirErrCharset', '只能用文字、数字、下划线、短横线和点'],
  dots: ['optImageDirErrDots', '不能以点开头或结尾'],
  reserved: ['optImageDirErrReserved', '是系统保留名，请换一个'],
};
const PAGES = [
  ['popLabelColumn', '专栏文章', '/p/*'], ['popLabelAnswer', '回答', '/answer/*'], ['popLabelQuestion', '问题', '/question/*'], ['popLabelPin', '想法', '/pin/*'],
  ['popLabelCollection', '收藏夹', '/collection/*'], ['popLabelColumnList', '文章列表', '/column/*'], ['popLabelHome', '首页推荐', '/'], ['popLabelFollow', '关注动态', '/follow'], ['popLabelHot', '热榜', '/hot'],
];

const count = (raw) => {
  const { value, note } = normalizeAnswerCount(raw);
  return { value, note: !note ? '' : value === MAX_ANSWER_LIMIT ? msg('optCountOver', '超过上限，已保存为 $1', MAX_ANSWER_LIMIT) : msg('optCountMin', '需为 0 或正整数，已保存为 1') };
};
const imageDir = (raw) => {
  const { dir, error } = normalizeImageDir(raw);
  return error ? { error: msg(...(IMAGE_DIR_ERRORS[error] || ['optImageDirErrOther', '请换一个'])) } : { value: dir };
};

startSettings({
  brand: 'zhihu',
  icon: '../icons/icon128.png',
  guide: 'welcome/welcome.html',
  about: { repo: 'https://github.com/Tendo33/zhihu-md', get privacy() { return msg('optFooterPrivacy', '页面内容只在你的浏览器里转换，不上传给开发者或第三方。'); } },
  async lang() {
    await readLocale();
    return /^zh/i.test(uiLanguage()) ? 'zh' : 'en';
  },
  applyTheme: applyThemePreference,
  async values() {
    const { downloadImages, [LANGUAGE_KEY]: language, ...rest } = await loadSyncSettings({ ...DEFAULT_SYNC_SETTINGS });
    return {
      ...rest, language, saveImages: downloadImages, maxAnswerCount: capAnswerCount(rest.maxAnswerCount), minVoteCount: normalizeMinVoteCount(rest.minVoteCount), maxComments: normalizeCommentCount(rest.maxComments),
      themePreference: rest.themePreference || 'auto', frontMatterStyle: rest.frontMatterStyle === 'obsidian' ? 'obsidian' : 'standard',
    };
  },
  async save({ saveImages, language, ...rest }) {
    if (language) await applyLanguage(language);
    await chrome.storage.sync.set({ ...rest, ...(saveImages === undefined ? {} : { downloadImages: saveImages }), ...(language ? { [LANGUAGE_KEY]: language } : {}) });
  },
  filename: {
    vars: ['title', 'author', 'date', 'type'],
    presets: ['{title}', '{date}-{title}', '{author}-{title}', '{date}_{type}_{title}'],
    fallback: DEFAULT_FILENAME_TEMPLATE,
    normalize: normalizeFilenameTemplate,
    render: (template) => renderFilename(template, SAMPLE),
  },
  frontMatter: ({ frontMatterStyle, customTags }) => buildFrontMatter({
    ...SAMPLE, authorUrl: 'https://www.zhihu.com/people/example', url: 'https://zhuanlan.zhihu.com/p/123456', createdTime: '2026-10-20 09:30',
  }, { frontMatterStyle, customTags }).trim(),
  vaultExample: 'Inbox/Zhihu',
  mcp: { port: 17389, example: 'Inbox/Zhihu', send: (action, extra) => chrome.runtime.sendMessage({ action, ...extra }) },
  /** 只动格式、页面和高级选项；保存去处、配对密钥和导出记录留着 */
  async reset() {
    await chrome.storage.sync.remove([...RESETTABLE_SYNC_KEYS]);
    await applyLanguage('auto');
  },
  own: () => ({
    format: {
      groups: [
        { title: msg('optCommentsTitle', '评论'), rows: [
          { id: 'includeComments', kind: 'switch', label: msg('optIncludeCommentsLabel', '附带精选热评'), desc: msg('optIncludeCommentsDesc', '导出专栏文章、单条回答或想法时，在文末附带按热度排序的精选评论。') },
          { id: 'maxComments', kind: 'number', min: 1, max: 100, unit: msg('optUnitItems', '条'), label: msg('optMaxCommentsLabel', '最多评论条数'), desc: msg('optMaxCommentsDesc', '1–100，默认 20。'), parse: (raw) => ({ value: normalizeCommentCount(raw) }), when: (values) => values.includeComments },
        ] },
        { title: msg('optListsTitle', '问题、收藏夹和专栏'), rows: [
          { id: 'maxAnswerCount', kind: 'number', min: 0, max: MAX_ANSWER_LIMIT, unit: msg('optUnitItems', '条'), label: msg('optMaxCountLabel', '最多导出条数'), desc: msg('optMaxCountDesc', '点扩展图标后可以临时改。填 0 表示尽量全部导出，最多 1000 条；没导完时文件里会写明。'), parse: count },
          { id: 'minVoteCount', kind: 'number', min: 0, max: 1000000, unit: msg('optUnitVotes', '赞'), label: msg('optMinVoteLabel', '回答至少有多少赞'), desc: msg('optMinVoteDesc', '导出整个问题时跳过赞同更少的回答；填 0 就都要。'), parse: (raw) => ({ value: normalizeMinVoteCount(raw) }) },
          { id: 'splitCollectionExport', kind: 'switch', label: msg('optSplitCollectionLabel', '收藏夹、专栏按篇拆分'), desc: msg('optSplitCollectionDesc', '每篇一个 .md，另附目录 INDEX.md。下载时打成 ZIP，存进笔记文件夹时放在同名子文件夹里。') },
        ] },
      ],
    },
    page: {
      rows: [{ id: 'showFloatingBall', kind: 'switch', label: msg('optFloatingBallLabel', '悬浮球'), desc: msg('optFloatingBallDesc', '在能导出的知乎页面上显示：点一下导出，右键复制，按住可以拖动。') }],
      groups: [{ title: msg('optSupportedTitle', '能导出的知乎页面'), node: h('ul', { class: 'grid' }, PAGES.map(([key, text, path]) => h('li', {}, msg(key, text), h('code', { text: path })))) }],
    },
    advanced: {
      rows: [{ id: 'imageDir', kind: 'text', label: msg('optImageDirLabel', '图片文件夹'), desc: msg('optImageDirDesc', '图片放在笔记旁边的这个文件夹里，默认是 images。'), parse: imageDir }],
    },
  }),
});
