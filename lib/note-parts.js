/**
 * Split an exported note at its headings and put a selection back together, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Splitting and joining everything gives the same text back, so a full selection saves exactly what the popup would.
 */

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const FOOTNOTE = /\[\^([^\]\s]+)\]/g;
const CODE = /(^[^\S\n]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[^\S\n]{0,3}\2[^\S\n]*$|(?<!`)(`+)(?!`)[^\n]*?[^`\n]\3(?!`))/m;

/** Apply fn to the text between code blocks and code spans; code itself stays as written */
export function outsideCode(text, fn) {
  let rest = text;
  let done = '';
  for (let found = CODE.exec(rest); found; found = CODE.exec(rest)) {
    done += fn(rest.slice(0, found.index)) + found[0];
    rest = rest.slice(found.index + found[0].length);
  }
  return done + fn(rest);
}

const oddMath = (line) => (line.replace(/`[^`]*`|\\\$/g, '').match(/\$\$/g) || []).length % 2 === 1;

/** A lone $$ in a sentence is just text; a display formula has its closing $$ before the next blank line */
function closesMath(lines, from) {
  for (let i = from + 1; i < lines.length && lines[i].trim(); i += 1) if (oddMath(lines[i])) return true;
  return false;
}

/**
 * @param {string} markdown
 * @param {{ isEntry?: (body: string) => boolean }} [options]
 *   isEntry: this heading starts an entry of its own (one answer, one saved item); headings inside an entry never end it
 * @returns {{ head: string, parts: { id: number, depth: number, title: string, text: string, entry: boolean }[] }}
 *   head: front matter and the title, always kept. A part's text ends where the next heading starts.
 */
export function splitNote(markdown, { isEntry = () => false } = {}) {
  const lines = String(markdown ?? '').split(/(?<=\n)/);
  const blocks = [{ level: 0, title: '', text: '' }];
  let i = 0;
  if (/^---\r?\n$/.test(lines[0] || '')) {
    const end = lines.findIndex((line, n) => n > 0 && /^---\s*$/.test(line));
    if (end > 0) { blocks[0].text = lines.slice(0, end + 1).join(''); i = end + 1; }
  }
  let fence = '';
  let math = false;
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = '';
    } else if (mark) fence = mark;
    else if (oddMath(line) && (math || closesMath(lines, i))) math = !math;
    const heading = !fence && !math && HEADING.exec(line.trimEnd());
    if (heading) blocks.push({ level: heading[1].length, title: heading[2], text: line });
    else blocks[blocks.length - 1].text += line;
  }

  const bodyOf = (text) => text.slice(text.indexOf('\n') + 1);
  let head = blocks.shift().text;
  const frontMatter = /^---\r?\n[\s\S]*?\n---[^\S\n]*(?:\n|$)/.exec(head)?.[0] || '';
  const opening = head.slice(frontMatter.length);
  const letters = (text) => String(text ?? '').replace(/[^\p{L}\p{N}]/gu, '');
  const known = letters(/^title:(.*)$/m.exec(frontMatter)?.[1]);
  const single = blocks.filter((block) => block.level === 1).length === 1;
  // A remark may stand above the title (license, "abstract only"); an answer may open with text and go on with a "#" section
  const titled = blocks[0]?.level === 1 && !isEntry(bodyOf(blocks[0].text)) && (known ? letters(blocks[0].title) === known : single);
  if (!titled && opening.replace(/^\s*-{3,}\s*$/gm, '').trim()) {
    // No title of its own (an answer, a post): what comes before the first heading is a part too
    head = frontMatter;
    blocks.unshift({ level: 0, title: '', text: opening });
  } else if (blocks[0]?.level === 1 && !isEntry(bodyOf(blocks[0].text))) {
    const [title, ...rest] = blocks[0].text.split(/(?<=\n)/);
    head += title;
    blocks[0] = { level: 0, title: '', text: rest.join('') };
    // Nothing but rules, or a line about the entries below ("4 items"): not a part to pick
    if (!blocks[0].text.replace(/^\s*-{3,}\s*$/gm, '').trim() || (blocks[1] && isEntry(bodyOf(blocks[1].text)))) head += blocks.shift().text;
  }

  let entry = null;
  const parts = blocks.map((block, id) => {
    const own = Boolean(block.level) && isEntry(bodyOf(block.text));
    if (own) entry = { level: block.level, top: 7 };
    else if (entry) entry.top = Math.min(entry.top, block.level);
    return { ...block, id, entry: own, within: own ? null : entry };
  });
  // Headings inside an entry all move below it by the same amount, so their own order stays
  for (const part of parts) if (part.within) part.level += Math.max(0, part.within.level + 1 - part.within.top);
  // Outline depth: skipped heading levels (## then #####) must not leave gaps
  const open = [];
  return {
    head,
    parts: parts.map(({ id, level, title, text, entry: isOwn }) => {
      if (!level) return { id, depth: 0, title, text, entry: false }; // text before the first heading
      while (open.length && open[open.length - 1] >= level) open.pop();
      open.push(level);
      return { id, depth: open.length - 1, title, text, entry: isOwn };
    }),
  };
}

/** Ids of the parts below this one in the outline */
export function childrenOf(parts, id) {
  const from = parts.findIndex((part) => part.id === id);
  const ids = [];
  for (let i = from + 1; i < parts.length && parts[i].depth > parts[from].depth; i += 1) ids.push(parts[i].id);
  return ids;
}

const ONE_SCREEN = 15; // rows of the outline that show in a window of common height
/**
 * Which parts of the outline start folded, so that it fits one screen: as many levels as do stay open, the chapters always.
 * @param {(part: object) => boolean} [counts] false for parts that stand behind another row
 * @returns {Set<number>} ids of the parts whose subsections are folded away
 */
export function foldedAtFirst(parts, counts = () => true) {
  const rows = (depth) => parts.filter((part) => part.depth <= depth && counts(part)).length;
  const deepest = Math.max(0, ...parts.map((part) => part.depth));
  let shown = 0;
  while (shown < deepest && (rows(shown + 1) <= ONE_SCREEN || rows(shown) < 3)) shown += 1;
  return new Set(parts.filter((part, i) => part.depth >= shown && parts[i + 1]?.depth > part.depth).map((part) => part.id));
}

/**
 * @param {ReturnType<typeof splitNote>} note
 * @param {Set<number>} kept
 */
export function joinNote({ head, parts }, kept) {
  if (parts.every((part) => kept.has(part.id))) return head + parts.map((part) => part.text).join('');
  let text = head + parts.filter((part) => kept.has(part.id)).map((part) => part.text).join('');
  text = `${text.replace(/(\n\s*-{3,}\s*)+$/, '').trimEnd()}\n`;
  const labels = (from) => Array.from(from.matchAll(/^\[\^([^\]\s]+)\]:/gm), (m) => m[1]);
  const defined = new Set(labels(text));
  const dropped = new Set(parts.filter((part) => !kept.has(part.id)).flatMap((part) => labels(part.text)));
  // Author notes sit at the end of the reference list. A kept section that points to one brings it along, with its indented lines.
  const notes = parts.filter((part) => !kept.has(part.id)).flatMap((part) => part.text.match(/^\[\^note-[^\]\s]+\]:.*(?:\n+ {4}.*)*/gm) || [])
    .filter((line) => text.includes(line.slice(0, line.indexOf(']:') + 1)));
  notes.forEach((line) => defined.add(line.slice(2, line.indexOf(']:'))));
  // A citation whose entry was left out becomes plain text: [^12] → [12]. Anything else that looks like one ([^{18}F]) stays.
  text = outsideCode(text, (prose) => prose.replace(FOOTNOTE, (all, label) => (defined.has(label) || !dropped.has(label) ? all : `[${label}]`)));
  return notes.length ? `${text}\n${notes.join('\n')}\n` : text;
}

const NUMBER = /^(?:\d+(?:\.\d+)*|[A-Z]|[IVX]+)[.:)\s]+/;
const BACK_MATTER = new RegExp(`^(?:${[
  '(?:references|bibliography|acknowledge?ments?|authors?[’\']? contributions?|(?:competing|conflicts? of|declarations? of(?: competing)?) interests?|(?:data|code|software)(?: and (?:data|code|software|materials?))? availability|availability of (?:data|code|supporting data|materials?)|additional information|online content|contributor information|author information|reporting summary|change history|rights and permissions|extended data|supporting information|appendi(?:x|ces))\\b.*',
  '(?:(?:online|internet|web|technical|mathematical|statistical|electronic|s\\d+) )+(?:appendi(?:x|ces)|supplementary materials?)\\b.*',
  // "Supplemental oxygen therapy" is a chapter: only with a word for attached material, or a number
  'supplement(?:ary|al)(?: (?:online|web|experimental|additional))?(?: (?:materials?|information|data(?:sets?)?|files?|figures?|tables?|notes?|texts?|methods?|results?|discussion|experiments?|details|proofs?|analys[ie]s|references|content|appendi(?:x|ces)|sections?|videos?|movies?|s?\\d+)\\b.*)?',
  'multimedia appendix\\b.*|checklist \\d+|selected references|ethics considerations|funding/support.*',
  // Also words for real chapters ("AI ethics", "Funding and growth"): only as a heading of their own
  '(?:funding|ethics|peer review)(?: (?:statements?|declarations?|approval|information|sources?|support|file))?(?: and (?:acknowledge?ments?|consent|disclosures?|competing interests?).*)?',
  'declarations?|contributors|collaborators|correction notice|author (?:affiliations?|details)|article information|ethical statement|consent to publish|(?:human )?(?:ethics(?: approval)?|ethical approval) and (?:informed )?consent to participate(?: declarations?)?|(?:author |map )?disclaimer|(?:author |grant )?disclosures?|transparency statement|(?:generative )?ai (?:use )?(?:statement|declaration|disclosure)|provenance and peer review|(?:patient )?consent for publication|(?:institutional review board|informed consent) statement|open access|orcid ids?|clinical trial number|publisher[’\']s note|declaration of (?:generative )?ai(?: and ai-assisted technologies)?(?: .*)?',
  '(?:参考文献|致谢|附录|热门评论).*',
].join('|')})$`, 'i');

// Also part of a method ("Patient and public involvement"): only right next to one of the above, or to each other
const BESIDE = /^(?:(?:patients?|public)(?: and (?:patient|public))? involvement(?: \(ppi\))?|(?:informed )?consent(?: to participate)?|ethical (?:approval|considerations?)|notes?)$/i;
/** More than a remark by the authors: one row each in the outline */
const ATTACHED = /references|bibliography|appendi(?:x|ces)|extended data|supplement|supporting information|online content|additional information|参考文献|附录|热门评论|^checklist/i;
const bare = (part) => part.title.replace(NUMBER, '').trim();

/** The headings that start back matter, without what is under them */
function backHeads(parts) {
  const heads = new Set(parts.filter((part) => BACK_MATTER.test(bare(part))));
  const beside = (list) => list.forEach((part, i) => { if (BESIDE.test(bare(part)) && list[i - 1]?.depth === part.depth && heads.has(list[i - 1])) heads.add(part); });
  beside(parts);
  beside([...parts].reverse());
  return heads;
}

/** What goes along with such a heading. "Data collection" under "Ethics" is a slip in the headings of a PDF: that stays main text */
function under(parts, head, heads) {
  const ids = childrenOf(parts, head.id);
  const all = ATTACHED.test(bare(head)) || /^declarations?$/i.test(bare(head));
  return all ? ids : ids.filter((id) => heads.has(parts.find((part) => part.id === id)));
}

/** Reference lists, acknowledgements, appendices and the like, with what is under them */
export function backMatter(parts) {
  const heads = backHeads(parts);
  return new Set([...heads].flatMap((part) => [part.id, ...under(parts, part, heads)]));
}

const A_FEW = 3;
/**
 * Acknowledgements, funding, ethics and so on: many short parts in a row, which are wanted or left out together.
 * @returns {number[][]} ids of each run that is worth one row
 */
export function statementRuns(parts) {
  const heads = backHeads(parts);
  const back = backMatter(parts);
  const runs = [];
  let open = null;
  for (const part of parts) {
    const below = open && part.depth > open.depth;
    if (!back.has(part.id) || (!below && ATTACHED.test(bare(part)))) { open = null; continue; }
    if (!below && !heads.has(part)) continue; // under an appendix
    if (!open || part.depth < open.depth) runs.push(open = { depth: part.depth, ids: [] });
    open.ids.push(part.id);
  }
  return runs.map((run) => run.ids).filter((ids) => ids.length >= A_FEW && ids.length < parts.length);
}
