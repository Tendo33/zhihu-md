/**
 * Split an exported note at its headings and put a selection back together, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Splitting and joining everything gives the same text back, so a full selection saves exactly what the popup would.
 */

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const FOOTNOTE = /\[\^([^\]\s]+)\]/g;

/**
 * @param {string} markdown
 * @param {{ isEntry?: (body: string) => boolean }} [options]
 *   isEntry: this heading starts an entry of its own (one answer, one saved item); headings inside an entry never end it
 * @returns {{ head: string, parts: { id: number, depth: number, title: string, text: string }[] }}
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
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
    } else if (mark) fence = mark;
    else if ((line.match(/\$\$/g) || []).length % 2) math = !math;
    const heading = !fence && !math && HEADING.exec(line.trimEnd());
    if (heading) blocks.push({ level: heading[1].length, title: heading[2], text: line });
    else blocks[blocks.length - 1].text += line;
  }

  let head = blocks.shift().text;
  if (blocks[0]?.level === 1) {
    const [title, ...rest] = blocks[0].text.split(/(?<=\n)/);
    head += title;
    blocks[0] = { level: 0, title: '', text: rest.join('') };
    if (!blocks[0].text.replace(/^\s*-{3,}\s*$/gm, '').trim()) head += blocks.shift().text;
  }

  let entry = 0;
  const parts = blocks.map((block, id) => {
    if (isEntry(block.text.slice(block.text.indexOf('\n') + 1))) entry = block.level;
    else if (entry && block.level <= entry) return { ...block, id, level: entry + 1 };
    return { ...block, id };
  });
  // Outline depth: skipped heading levels (## then #####) must not leave gaps
  const open = [];
  return {
    head,
    parts: parts.map(({ id, level, title, text }) => {
      if (!level) return { id, depth: 0, title, text }; // text before the first heading
      while (open.length && open[open.length - 1] >= level) open.pop();
      open.push(level);
      return { id, depth: open.length - 1, title, text };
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

/**
 * @param {ReturnType<typeof splitNote>} note
 * @param {Set<number>} kept
 */
export function joinNote({ head, parts }, kept) {
  if (parts.every((part) => kept.has(part.id))) return head + parts.map((part) => part.text).join('');
  let text = head + parts.filter((part) => kept.has(part.id)).map((part) => part.text).join('');
  text = `${text.replace(/(\n\s*-{3,}\s*)+$/, '').trimEnd()}\n`;
  const defined = new Set(Array.from(text.matchAll(/^\[\^([^\]\s]+)\]:/gm), (m) => m[1]));
  // Author notes sit at the end of the reference list. A kept section that points to one brings it along.
  const notes = parts.filter((part) => !kept.has(part.id)).flatMap((part) => part.text.match(/^\[\^note-[^\]\s]+\]:.*$/gm) || [])
    .filter((line) => text.includes(line.slice(0, line.indexOf(']:') + 1)));
  notes.forEach((line) => defined.add(line.slice(2, line.indexOf(']:'))));
  // A citation whose entry was left out becomes plain text: [^12] → [12]
  text = text.replace(FOOTNOTE, (all, label) => (defined.has(label) ? all : `[${label}]`));
  return notes.length ? `${text}\n${notes.join('\n')}\n` : text;
}

const BACK_MATTER = /^(?:[A-Z\d]+[.\s]+)?(references|bibliography|acknowledge?ments?|funding|author contributions?|competing interests?|conflicts? of interest|data availability|code availability|additional information|supplementary|ethics|appendi(x|ces)|参考文献|致谢|附录|热门评论)/i;

/** Reference lists, acknowledgements, appendices and the like, with everything under them */
export function backMatter(parts) {
  return new Set(parts.filter((part) => BACK_MATTER.test(part.title)).flatMap((part) => [part.id, ...childrenOf(parts, part.id)]));
}
