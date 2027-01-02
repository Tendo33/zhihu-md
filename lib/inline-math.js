/*
 * “$x$” inside a sentence. The plugin only takes a formula with a space or a mark on both sides, so “0.80$\pm0.005$”, “the $i$th” and “1.5e$-3$” stayed source.
 * Next to a letter or digit, what stands between the dollars decides: “US$5 and A$7” are prices.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const isWord = (char) => /[\p{L}\p{N}]/u.test(char ?? '');
const ENDING = /^(?:th|st|nd|rd|s|d|D)(?![\p{L}])/u; // “the $i$th”, “two $k$s”

/** @param {string} tex @param {string} before one character @param {string} after the text that follows */
function isMath(tex, before, after) {
  const close = isWord(after[0]);
  if (!isWord(before) && !close) return true;
  if (tex.trim() !== tex) return false;
  if (/\\[a-z]|[\^_]|\{.*\}/i.test(tex)) return true;
  if (/\s/.test(tex)) return false;
  if (/^[=<>~≈≤≥±×+*/|−-]/.test(tex)) return true; // “e$-3$”, “warmup$=500$”, “$>1$M”
  if (/^(?:[a-z]|\d+(?:[.,]\d+)*)$/i.test(tex)) return true; // “$33$K”, “$N$samples”: a price has no dollar behind it
  return !isWord(before) && (ENDING.test(after) || /[-–(=]$/.test(tex)) && /^[a-z(][^$]*$/i.test(tex) && !/^[A-Z_]{2}/.test(tex);
}

/** The dollar that closes the formula opened at `start`, or -1. One inside braces belongs to a formula in the formula: “$a\\hbox{ if $b$}$” */
function closing(src, start) {
  let depth = 0;
  let first = -1;
  for (let at = start + 1; at < src.length; at += 1) {
    const char = src[at];
    if (char === '\\') at += 1;
    else if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '$') {
      if (depth <= 0) return at;
      if (first < 0) first = at;
    }
  }
  return first;
}

export function inlineMath(state, silent) {
  const { src, pos } = state;
  if (src[pos] !== '$') return false;
  const plain = (text) => { if (!silent) state.pending += text; state.pos += text.length; return true; };
  if (src[pos - 1] === '$' && state.tokens.at(-1)?.type !== 'math_inline') return plain('$');
  const end = closing(src, pos);
  if (end === pos + 1) return plain('$$');
  const tex = src.slice(pos + 1, end);
  if (end === -1 || !isMath(tex, src[pos - 1], src.slice(end + 1, end + 6))) return plain('$');
  if (!silent) {
    const token = state.push('math_inline', 'math', 0);
    token.markup = '$';
    // “\mathrm{$\mathrm{km}$}”, as arXiv writes units: only inside words may a formula begin another one
    token.content = /\\(?:text|[hm]box)/.test(tex) ? tex : tex.replace(/(?<!\\)\$/g, '');
  }
  state.pos = end + 1;
  return true;
}

/**
 * A line of text cut at its formulas
 * @param {string} text @returns {{ text: string, tex?: string }[]} text: as it was, with its dollars
 */
export function mathRuns(text) {
  const runs = [];
  let from = 0;
  for (let at = text.indexOf('$'); at >= 0; at = text.indexOf('$', at + 1)) {
    if (text[at - 1] === '\\') continue;
    const end = closing(text, at);
    const tex = text.slice(at + 1, end);
    if (end <= at + 1 || !isMath(tex, text[at - 1], text.slice(end + 1, end + 6))) continue;
    if (at > from) runs.push({ text: text.slice(from, at) });
    runs.push({ text: text.slice(at, end + 1), tex });
    from = end + 1;
    at = end;
  }
  if (from < text.length) runs.push({ text: text.slice(from) });
  return runs;
}
