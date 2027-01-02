/**
 * Notes read from a PDF say where a figure, a table or a formula stands: “(PDF p. 7)”.
 * In the preview that opens the PDF at this page. The note itself is not changed.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const FROM_PDF = '> **PDF text layer';
const NAMED = /^(?:> .*|\*\*)PDF:(?:\*\*)? <(https?:\/\/[^\s<>]+)>/m;
const OPENED = /^url: *"?(https?:\/\/[^\s"]*(?:\.pdf|\/pdf)[^\s"]*)"?$/m; // exported from the PDF itself
const PAGE = /PDF p\. (\d+)/g;

/** The PDF a note was read from, or '' */
export function pdfOf(markdown) {
  if (!markdown.includes(FROM_PDF)) return '';
  const [, url = ''] = NAMED.exec(markdown) || OPENED.exec(markdown) || [];
  return url.replace(/#.*$/, '');
}

export function linkPages(root, pdf) {
  if (!pdf) return;
  const nodes = [];
  const walk = (el) => el.childNodes.forEach((node) => { if (node.nodeType === 3) nodes.push(node); else if (!/^(?:A|CODE|PRE|MATH)$/i.test(node.nodeName)) walk(node); });
  walk(root);
  for (const node of nodes) {
    const parts = [];
    let from = 0;
    for (const found of node.data.matchAll(PAGE)) {
      const a = node.ownerDocument.createElement('a');
      a.setAttribute('href', `${pdf}#page=${found[1]}`);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.textContent = found[0];
      parts.push(node.data.slice(from, found.index), a);
      from = found.index + found[0].length;
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(from));
  }
}
