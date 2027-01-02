/**
 * Addresses and identifiers printed in a note become links in the preview. The note itself is not changed.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const REST = '[^\\s<>"“”，。；）]+';
const ARXIV = '\\d{4}\\.\\d{4,5}(?:v\\d+)?|[a-z-]+(?:\\.[a-z]{2})?\\/\\d{7}(?:v\\d+)?';
const ADDRESS = new RegExp([
  '(?<ror>https:\\/\\/ror\\.org\\/0[a-z0-9]{8})', // the name of the institute may follow without a space
  `(?<url>https?:\\/\\/${REST})`,
  '(?<![\\w/.@-])(?<www>www\\.(?:[a-z0-9-]+\\.)+[a-z]{2,}(?![\\w@])(?:\\/(?:(?!https?:)[^\\s<>"“”，。；）])*)?)',
  `(?<![\\w/.])(?<doi>10\\.\\d{4,9}\\/${REST})`,
  `\\barXiv(?: preprint)?(?:\\s*[:,]\\s*|\\s+)(?:arXiv:\\s?)?(?<arxiv>${ARXIV})(?![\\w/])`,
  '\\bPMID\\s?:?\\s?(?<pmid>\\d{5,8})(?!\\w)',
  '(?<!\\w)(?<pmc>PMC\\d{6,8})(?!\\w)',
].join('|'), 'gid');

const PLACE = {
  ror: (it) => it,
  url: (it) => it,
  www: (it) => `https://${it}`,
  doi: (it) => `https://doi.org/${encodeURI(it).replace(/[?#]/g, encodeURIComponent)}`,
  arxiv: (it) => `https://arxiv.org/abs/${it}`,
  pmid: (it) => `https://pubmed.ncbi.nlm.nih.gov/${it}/`,
  pmc: (it) => `https://pmc.ncbi.nlm.nih.gov/articles/${it}/`,
};

/** “(see https://x.test/a_(b)).”: the full stop and the bracket that was opened before it belong to the sentence */
function addressOf(found) {
  let url = found;
  for (;;) {
    const last = url.at(-1);
    const extra = /[.,;:!?'’\]]/.test(last) || (last === ')' && url.split(')').length > url.split('(').length);
    if (!extra) return url;
    url = url.slice(0, -1);
  }
}

/** “10.1016/j. jgar.2019” and “10.1002/…86:3<454::AID”: only the first piece would be linked, and that leads nowhere */
const isPiece = (doi, after) => /^<\d/.test(after) || /^10\.\d+\/\w{0,2}$|-$/.test(doi) || /^[./_(-]+\s?[a-z]*\d/.test(after);

const ONLY_ADDRESS = /^(?:https?:\/\/\S+|www\.\S+|(?:doi:\s?)?10\.\d{4,9}\/\S+|arXiv:\s?\S+|PMC\d+|\d{5,8})$/i;

/** In a list of references an address is there to be clicked, not read: one short quiet line. All of it is still copied. */
export function quietAddresses(root) {
  for (const a of root.querySelectorAll(':is(.entry, .ref) a[href]')) {
    const text = a.textContent.trim();
    if (a.children.length || !ONLY_ADDRESS.test(text)) continue;
    a.className = 'address';
    a.title = a.getAttribute('href');
    const [scheme] = /^https?:\/\/(?:www\.)?/i.exec(text) || [''];
    if (!scheme) continue;
    const span = a.ownerDocument.createElement('span');
    span.className = 'scheme';
    span.textContent = scheme;
    a.replaceChildren(span, text.slice(scheme.length));
  }
}

export function linkAddresses(root) {
  const nodes = [];
  const walk = (el) => el.childNodes.forEach((node) => { if (node.nodeType === 3) nodes.push(node); else if (!/^(?:A|CODE|PRE|MATH)$/i.test(node.nodeName)) walk(node); });
  walk(root);
  for (const node of nodes) {
    const parts = [];
    let from = 0;
    for (const found of node.data.matchAll(ADDRESS)) {
      const [kind, text] = Object.entries(found.groups).find(([, value]) => value);
      const [start] = found.indices.groups[kind];
      const shown = addressOf(text);
      const end = start + shown.length;
      if (kind === 'doi' && isPiece(shown, node.data.slice(end, end + 20))) continue;
      const a = node.ownerDocument.createElement('a');
      a.setAttribute('href', PLACE[kind](shown));
      a.textContent = shown;
      parts.push(node.data.slice(from, start), a);
      from = end;
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(from));
  }
}
