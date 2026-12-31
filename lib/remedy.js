/**
 * What can be done when part of a note is missing from the text: read it again, or hand the AI what the text lacks,
 * the pictures of a table or the PDF. Used by the popup, the page's card and the preview.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * @typedef {object} Fix
 * @property {boolean} [again] reading it once more may bring the rest
 * @property {'pictures'|'pdf'|'fulltext'} [what] what holds the missing part; 'fulltext': a page with a free copy of the whole article
 * @property {string[]} [urls] where that is
 * @property {boolean} [only] nothing else is missing: a text without these pictures lacks nothing
 * @property {boolean} [enough] the text can be asked about as it is; what holds the rest is an extra
 * @property {string} [title] what the text is, instead of saying that it is incomplete
 * @property {{ id?: string, label: string, href: string }} [link] a page that has to be visited first
 */
const TEXT = {
  zh: {
    again: '重新取一遍', open: '仍然打开 {site}', just: '只打开 {site}', go: '打开 {site}',
    both_pictures: '打开 {site} 和 {n} 张图片', both_pdf: '打开 {site} 和 PDF', both_pdfs: '打开 {site} 和 {n} 份 PDF',
    both_fulltext: '打开 {site} 和免费全文', both_fulltexts: '打开 {site} 和 {n} 篇免费全文',
    see_fulltext: '打开免费全文', see_fulltexts: '打开 {n} 篇免费全文',
    see_pictures: '打开 {n} 张图片', see_pdf: '打开 PDF', see_pdfs: '打开 {n} 份 PDF',
    why_pictures: '带上图片，AI 才能看全。打开后：', why_pdf: '带上 PDF，AI 才能看全。打开后：', why_fulltext: '带上免费全文，AI 才能看全。打开后：', why_enough: '要问公式、图表，就带上 PDF。打开后：',
    first_pdf: '点按钮会复制问题。PDF 也要交给 AI：', first_fulltext: '点按钮会复制问题。全文也要交给 AI：',
    how_pictures: ['粘贴', '逐张复制图片', '粘进对话'], how_pdf: ['粘贴', '下载 PDF', '拖进对话'], how_fulltext: ['粘贴', '把全文存成 PDF', '拖进对话'],
  },
  en: {
    again: 'Read it again', open: 'Open {site} anyway', just: '{site} only', go: 'Open {site}',
    both_pictures: 'Open {site} and {n} images', both_picture: 'Open {site} and the image', both_pdf: 'Open {site} and the PDF', both_pdfs: 'Open {site} and {n} PDFs',
    both_fulltext: 'Open {site} and the free full text', both_fulltexts: 'Open {site} and {n} free full texts',
    see_fulltext: 'Open the free full text', see_fulltexts: 'Open {n} free full texts',
    see_pictures: 'Open {n} images', see_picture: 'Open the image', see_pdf: 'Open the PDF', see_pdfs: 'Open {n} PDFs',
    why_pictures: 'The AI needs the images to see it all. Once open:', why_pdf: 'The AI needs the PDF to see it all. Once open:', why_fulltext: 'The AI needs the full text to see it all. Once open:', why_enough: 'For formulas and figures, add the PDF. Once open:',
    first_pdf: 'The button copies your question. Then give the AI the PDF too:', first_fulltext: 'The button copies your question. Then give the AI the full text too:',
    how_pictures: ['Paste', 'Copy each image', 'Paste it too'], how_pdf: ['Paste', 'Save the PDF', 'Drag it in'], how_fulltext: ['Paste', 'Save as PDF', 'Drag it in'],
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
  const has = (what) => all.some((fix) => fix.what === what && fix.urls?.length);
  const what = has('fulltext') ? 'fulltext' : has('pdf') ? 'pdf' : 'pictures';
  const goes = what === 'fulltext' ? ['fulltext', 'pdf'] : [what];
  return { again: all.some((fix) => fix.again), ...(all.length && all.every((fix) => fix.enough) ? { enough: true } : {}), what, urls: all.filter((fix) => goes.includes(fix.what)).flatMap((fix) => fix.urls || []) };
}

/**
 * @param {Fix} fix
 * @param {object} o
 * @param {string} o.lang
 * @param {string} o.text what was copied; empty: nothing yet, the buttons do that first
 * @param {string} [o.site] name of the AI site; empty when nothing is to be opened
 * @param {() => unknown} [o.again]
 * @param {(files: string[]) => unknown} o.open opens the AI site, if there is one, and these beside it
 * @returns {{ steps: { why: string, list: string[] }|null, actions: { id: string, label: string, run?: () => unknown, href?: string, main?: boolean }[] }}
 */
export function remedies(fix, { lang, text, site = '', again, open }) {
  const table = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  const files = filesFor(fix || {}, text);
  const n = files.length;
  const say = (key) => (table[key] || '').replace('{site}', site).replace('{n}', String(n));
  const kind = ['pdf', 'fulltext'].includes(fix?.what) ? `${fix.what}${n > 1 ? 's' : ''}` : n === 1 && table.see_picture ? 'picture' : 'pictures';
  const go = site && { id: 'open-ai', label: say(fix?.enough ? 'go' : n ? 'just' : 'open'), run: () => open([]) };
  const actions = [
    fix?.enough && go,
    fix?.link && { id: 'fix-link', ...fix.link },
    fix?.again && again && { id: 'read-again', label: say('again'), run: () => again() },
    n > 0 && { id: 'open-files', label: say(`${site ? 'both' : 'see'}_${kind}`), run: () => open(files) },
    !fix?.enough && go,
  ].filter(Boolean);
  if (actions.length) actions[0].main = true;
  const what = ['pdf', 'fulltext'].includes(fix?.what) ? fix.what : 'pictures';
  return { steps: n ? { why: (!text && !fix.enough && table[`first_${what}`]) || table[`why_${fix.enough ? 'enough' : what}`], list: table[`how_${what}`] } : null, actions };
}
