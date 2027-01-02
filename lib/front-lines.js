/**
 * The lines between the title of a paper and its abstract: who wrote it, where they work, where it appeared.
 * They are looked up, not read through, so the preview sets them small, one fact per line. The note itself is not changed.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const MOST_LINES = 16;
const LABEL = /^\s*([A-Z][A-Za-z ]{1,24}): (?=\S|$)/;
const LISTS = /^(?:CCS concepts|Affiliations)$/; // “a; b; c”: one per line
const JOURNAL = /(?:^| · )(?:DOI|PMID|PMCID): /;
const PLACE = /@[\w-]+\.\w|\b(?:Universit|Institut(?:e|o|ion)?\b|Department|School of|Laborator|Academy|College|Facult)/;
const NAMED = /^Authors?:\s/;
const REMARK = /^\s*[*†‡§]|contributed equally|corresponding author|(?:supported|funded|sponsored) (?:in part )?by|benefited from/i;
const DATES = /^(?:Received|Submitted) .*· (?:\S+ )*(?:Accepted|Published) /;
const SENTENCES = /[a-z)]{3}[.?!] [A-Z][a-z]* [a-z]+ .*[a-z)]{3}[.?!](?:\s|$)/; // running text, such as an abstract without a heading
/** An abstract that is not under a heading has begun; nothing after it is front matter */
const ABSTRACT = /^(?:Abstract|Summary|Background|Introduction|Context|Objectives?|Aims?|Purpose|Importance|Design|Setting|Participants|Patients|Materials|Methods?|Results?|Findings|Interpretation|Conclusions?|Significance|Rationale|Motivation|Hypothesis|Discussion)\b.{0,40}:/i;
const LONGEST_REMARK = 600;
const LONGEST = 2500;

/** The nodes cut at a separator that stands in their own text, not inside a link or a formula */
function cut(nodes, separator) {
  const parts = [[]];
  for (const node of nodes) {
    if (node.nodeType !== 3) { parts.at(-1).push(node); continue; }
    node.data.split(separator).forEach((text, i) => {
      if (i) parts.push([]);
      if (text) parts.at(-1).push(node.ownerDocument.createTextNode(text));
    });
  }
  return parts;
}

const labelOf = ([first]) => (first?.nodeType === 3 ? LABEL.exec(first.data) : null);

/** “Conference: … · DOI: … · CCS concepts: …” as rows. Separators stay in the text, so what is selected and copied still reads right. */
function toRows(p, parts) {
  const span = (name, ...nodes) => {
    const el = p.ownerDocument.createElement('span');
    el.className = name;
    el.append(...nodes);
    return el;
  };
  p.replaceChildren(...parts.map((nodes) => {
    const found = labelOf(nodes);
    if (!found) return span('fact', span('what-is whole', ...nodes, ' '));
    const [first, ...rest] = nodes;
    const value = [p.ownerDocument.createTextNode(first.data.slice(found[0].length)), ...rest];
    const items = LISTS.test(found[1]) ? cut(value, /;\s+/) : [value];
    return span('fact', span('label', `${found[1]}: `), span('what-is', ...items.flatMap((item, i) => span('item', ...item, i < items.length - 1 ? span('sep', '; ') : ' '))));
  }));
}

/** @param {Element} section what stands before the first heading  @param {string[]} [authors] */
export function setFrontLines(section, authors = []) {
  const lines = [];
  for (const el of section.children) {
    if (/^H[1-6]$/.test(el.tagName)) { if (lines.length || el.tagName !== 'H1') break; continue; }
    lines.push(el);
    if (lines.length === MOST_LINES) break;
  }
  for (const el of lines) {
    const text = el.textContent.trim();
    if (!/^(?:P|BLOCKQUOTE)$/.test(el.tagName) || !text || text.length > LONGEST || el.querySelector('img')) continue;
    if (ABSTRACT.test(text)) break;
    if (el.tagName === 'P') {
      const parts = cut(Array.from(el.childNodes), / · /);
      if (JOURNAL.test(text) && !parts.every(labelOf)) { el.classList.add('facts'); continue; }
      if (parts.some(labelOf) && (parts.length > 1 || !SENTENCES.test(text))) { el.classList.add('facts'); toRows(el, parts); continue; }
    }
    if (DATES.test(text)) el.classList.add('facts');
    else if (REMARK.test(text) && text.length <= LONGEST_REMARK) el.classList.add('facts');
    else if (NAMED.test(text)) el.classList.add('by');
    else if (SENTENCES.test(text)) continue;
    else if (authors.some((name) => text.includes(name))) el.classList.add('by');
    else if (PLACE.test(text)) el.classList.add('facts');
  }
}

/** The authors named in the properties of a note */
export function authorsOf(markdown) {
  const [, list = ''] = /^---\r?\n[\s\S]*?^authors?: *(.*)$[\s\S]*?^---$/m.exec(markdown.slice(0, 20000)) || [];
  return Array.from(list.matchAll(/"([^"]{3,})"/g), ([, name]) => name);
}
