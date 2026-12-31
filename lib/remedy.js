/**
 * What can be done when part of a note is missing from the text: read it again, or hand the AI what the text lacks,
 * the pictures of a table or the PDF. Used by the popup, the page's card and the preview.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * @typedef {object} Fix
 * @property {boolean} [again] reading it once more may bring the rest
 * @property {'pictures'|'pdf'} [what] what holds the missing part
 * @property {string[]} [urls] where that is
 * @property {boolean} [only] nothing else is missing: a text without these pictures lacks nothing
 * @property {{ id?: string, label: string, href: string }} [link] a page that has to be visited first
 */
const TEXT = {
  zh: {
    again: '重新取一遍', open: '仍然打开 {site}', just: '只打开 {site}',
    both_pictures: '打开 {site} 和 {n} 张图片', both_pdf: '打开 {site} 和 PDF', both_pdfs: '打开 {site} 和 {n} 份 PDF',
    see_pictures: '打开 {n} 张图片', see_pdf: '打开 PDF', see_pdfs: '打开 {n} 份 PDF',
    hint_pictures: '先粘贴正文，再把图片逐张复制过去。', hint_pdf: '先粘贴正文，再把 PDF 下载下来拖进去。',
  },
  en: {
    again: 'Read it again', open: 'Open {site} anyway', just: 'Just open {site}',
    both_pictures: 'Open {site} and {n} images', both_picture: 'Open {site} and the image', both_pdf: 'Open {site} and the PDF', both_pdfs: 'Open {site} and {n} PDFs',
    see_pictures: 'Open {n} images', see_picture: 'Open the image', see_pdf: 'Open the PDF', see_pdfs: 'Open {n} PDFs',
    hint_pictures: 'Paste the text first, then copy the images over one by one.', hint_pdf: 'Paste the text first, then download the PDF and drag it in.',
  },
};
/** More tabs than this at once is a nuisance */
const MOST = 8;

export const isWebPage = (url) => { try { return /^https?:$/.test(new URL(url).protocol); } catch { return false; } };

/** Pictures count only when the text that was copied shows them: a question may have left their section out */
export function filesFor({ what, urls = [] } = {}, text = '') {
  const found = [...new Set(urls)].filter(isWebPage).filter((url) => what !== 'pictures' || text.includes(url));
  return found.slice(0, MOST);
}

/** Nothing the reader asked for is missing after all */
export const lacksNothing = (fix, text) => Boolean(fix?.only && fix.urls?.length) && filesFor(fix, text).length === 0;

/** Several notes in one text: what helps each of them. Pictures and PDFs do not mix in one button; the PDF has the pictures too */
export function joinFixes(fixes) {
  const all = fixes.filter(Boolean);
  const what = all.some((fix) => fix.what === 'pdf' && fix.urls?.length) ? 'pdf' : 'pictures';
  return { again: all.some((fix) => fix.again), what, urls: all.filter((fix) => fix.what === what).flatMap((fix) => fix.urls || []) };
}

/**
 * @param {Fix} fix
 * @param {object} o
 * @param {string} o.lang
 * @param {string} o.text what was copied
 * @param {string} [o.site] name of the AI site; empty when nothing is to be opened
 * @param {() => unknown} [o.again]
 * @param {(files: string[]) => unknown} o.open opens the AI site, if there is one, and these beside it
 * @returns {{ hint: string, actions: { id: string, label: string, run?: () => unknown, href?: string, main?: boolean }[] }}
 */
export function remedies(fix, { lang, text, site = '', again, open }) {
  const table = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  const files = filesFor(fix, text);
  const n = files.length;
  const say = (key) => (table[key] || '').replace('{site}', site).replace('{n}', String(n));
  const kind = fix?.what === 'pdf' ? (n > 1 ? 'pdfs' : 'pdf') : n === 1 && table.see_picture ? 'picture' : 'pictures';
  const actions = [
    fix?.link && { id: 'fix-link', ...fix.link },
    fix?.again && again && { id: 'read-again', label: say('again'), run: () => again() },
    n > 0 && { id: 'open-files', label: say(`${site ? 'both' : 'see'}_${kind}`), run: () => open(files) },
    site && { id: 'open-ai', label: say(n ? 'just' : 'open'), run: () => open([]) },
  ].filter(Boolean);
  if (actions.length) actions[0].main = true;
  return { hint: n ? say(fix.what === 'pdf' ? 'hint_pdf' : 'hint_pictures') : '', actions };
}
