/*
 * A reference with no address in it (old papers, books) gets a link that looks it up. Only the preview shows it; the note is not changed.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { h } from './ui-dom.js';

const MOST = 240; // Google Scholar cuts a question at 256 characters
const FEWEST = 25;
const YEAR = /(?<!\d)(?:1[5-9]|20)\d\d(?!\d)/;

/** “X. Feng, …”, “Kumpfer K. L. …”, “Németh J, Carron PN, …”: who wrote it comes first, so it is a reference even without a year */
const BY_PEOPLE = /^(?:(?:\p{Lu}\.[\s-]?)+\p{Lu}[\p{L}’'-]+|\p{Lu}[\p{L}’'-]+,?\s(?:\p{Lu}\.?[\s-]?){1,3}[,.(])/u;
/** What arXiv's pages add to a reference */
const ADDED = /\s*(?:External Links:(?:\s(?:Link|Document|ISBN|ISSN)\b,?)*|Cited by:.*$)/g;

/** Notes that an author adds are sentences too; what a Chinese one cites has its title in 《》, or a “[J]” after it */
const isRemark = (text) => (text.match(/\p{Script=Han}/gu)?.length ?? 0) > text.length / 3 && !/《|[[［][A-Z](?:\/OL)?[\]］]/.test(text);

/** What to look up, or '' when the entry has an address already or is a remark rather than a reference */
export function searchWords(entry) {
  if (entry.querySelector('a[href], .remark')) return '';
  const copy = entry.cloneNode(true);
  copy.querySelectorAll('.no, annotation').forEach((each) => each.remove());
  const text = copy.textContent.replace(/\s+/g, ' ').replace(ADDED, '').trim();
  if (text.length < FEWEST || !(YEAR.test(text) || BY_PEOPLE.test(text)) || isRemark(text)) return '';
  return text.slice(0, MOST);
}

/** @param {Iterable<Element>} entries @param {{ text: string, title: string }} label */
export function addFinders(entries, { text, title }) {
  for (const entry of entries) {
    const words = searchWords(entry);
    if (words) entry.append(' ', h('a', { class: 'find', href: `https://scholar.google.com/scholar?q=${encodeURIComponent(words)}`, target: '_blank', rel: 'noopener noreferrer', title, 'aria-label': title, text }));
  }
}
