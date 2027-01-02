/*
 * “Smith et al., 2020”: references that have no number are found by their first author and year.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const YEAR = '(?:19|20)\\d\\d';
const AL = '(?:et\\.?\\s+al\\b\\.?|and\\s+colleagues)';
const MARKS = '\\p{M}\\u02b0-\\u02ff`´¨'; // old PDFs print “Sˇ” for “Š”
const WORD = `(?:[${MARKS}]?\\p{Lu}[\\p{L}${MARKS}@’'‐-]*\\.?|(?:van|von|de|der|den|del|della|la|le|di|da|dos|du|el|al|bin|ibn|ten|ter|af|zu|of|for|the)(?=\\s))`;
const AND = '(?:and|&)';
const PEOPLE = `${WORD}(?:(?:,?\\s+${AND}\\s+|,?\\s+)${WORD}){0,12}(?:,?\\s+${AL})?`;
/** “2020”, “2020, 2021b”, “2020a,b” */
const YEARS = `${YEAR}[a-z]?(?![\\p{L}\\d])(?:\\s?(?:,|${AND})\\s?(?:${YEAR}[a-z]?(?![\\p{L}\\d])|[a-z](?=[,;)\\]])))*`;
const MENTION = new RegExp(`(?<![\\p{L}\\d])(${PEOPLE})(?:[’']s)?,?\\s?([([]\\s?)?(${YEARS})`, 'gu');
const TOKEN = new RegExp(`[\\p{L}${MARKS}@’'‐-]+|&`, 'gu');
const INITIALS = /^(?:\p{Lu}[‐-]?){1,4}$/u;
const SMALL = /^(?:van|von|de|der|den|del|della|la|le|di|da|dos|du|el|al|bin|ibn|ten|ter|af|zu|of|for|the|and|&|et|colleagues)$/i;

const plain = (word) => word.normalize('NFD').replace(new RegExp(`[${MARKS}’'‐-]`, 'gu'), '').toLowerCase();
const wordsOf = (text) => (text.match(TOKEN) ?? []);
/** “Aceto N” and “E. Akyürek” without the initials; “WHO” is a name */
function withoutInitials(words) {
  const names = words.filter((word) => !INITIALS.test(word));
  return names.length ? names : words;
}

/**
 * Who wrote a reference, and when: “Bandura, A. (1977). …”, “Aceto N, Bardia A. 2014. …”, “E. Akyürek and J. Andreas. Title. Nature, 2024.”
 * @returns {{ first: string[], year: string, letter: string, before: Set<string>, initial: string, authors: number } | null}
 */
export function authorYear(text) {
  const source = text.replace(/\s+/g, ' ').trim();
  const printed = source.split(/https?:/)[0];
  const likely = [...printed.matchAll(new RegExp(`(?<=\\()(${YEAR})([a-z]?)(?=[),])|(?<=[.,)] )(${YEAR})([a-z]?)(?=[.:])`, 'gu'))];
  const at = likely.find((found) => found[2] || found[4]) ?? likely[0] // “In ICLR 2023, Kigali, 2023. OpenReview, 2023c.”
    ?? new RegExp(`(?<![\\d:/.–-])(${YEAR})([a-z]?)(?![\\p{L}\\d–-])`, 'u').exec(printed);
  if (!at || !/^\p{L}/u.test(source)) return null;
  const people = source.slice(0, at.index);
  const head = people.split(/,|\s\(|(?<=[\p{L}‐-]{3})\.\s|\s(?:and|&)\s|\set al\b/u)[0];
  const first = withoutInitials(wordsOf(head)).map(plain).filter(Boolean);
  if (!first.length || first.length > 7 || /[:;]/.test(head) || !/^\p{Lu}/u.test(source.replace(/^(?:(?:van|von|de|der|den|del|la|le|di|da|dos|du|el|al|ten|ter)\s)+/i, ''))) return null;
  return {
    first, year: at[1] ?? at[3], letter: at[2] ?? at[4] ?? '', before: new Set(wordsOf(people).map(plain)),
    short: first.length > 2 ? head.match(/\p{Lu}/gu)?.join('').toLowerCase() : '', // “World Health Organization” is mentioned as “WHO”
    initial: wordsOf(source.slice(0, head.length + 6)).find((word) => INITIALS.test(word))?.[0] ?? '',
    authors: / et al\b/.test(people) ? Infinity : people.split(/[,;]|\s(?:and|&)\s/).filter((part) => wordsOf(part).some((word) => !INITIALS.test(word))).length,
  };
}

/** How many of the words, from the first one on, are the name of the first author */
function nameLength(words, { first, short }) {
  if (short && words[0] === short) return 1;
  for (let n = Math.min(words.length, first.length); n > 0; n -= 1) if (first.slice(-n).every((name, i) => name === words[i])) return n;
  return 0;
}

/** The references of these people; the words before a name (“In”, “See”) are skipped */
function writtenBy(people, refs) {
  const tokens = [...people.matchAll(TOKEN)];
  const words = tokens.map((token) => plain(token[0].replace(/[’']s$/, '')));
  const many = new RegExp(`${AL}$`, 'u').test(people);
  for (let i = 0; i < words.length; i += 1) {
    if (i && /^(?:and|&)$/.test(tokens[i - 1][0])) continue; // “Smith and Lee (2020)” is not a paper by Lee
    const found = refs.filter((ref) => {
      const n = nameLength(words.slice(i), ref);
      return n && words.slice(i + n).every((word, k) => SMALL.test(tokens[i + n + k][0]) || INITIALS.test(tokens[i + n + k][0]) || ref.before.has(word));
    });
    if (!found.length) continue;
    const rest = tokens.slice(i).map((token) => token[0]);
    const near = [tokens[i - 1]?.[0], rest[nameLength(words.slice(i), found[0])]].find((word) => INITIALS.test(word ?? '') && /^.\.?$/.test(word)); // “Liu Y. et al.”, “W. Deng et al.”
    return { start: tokens[i].index, found, many, initial: near?.[0], alone: withoutInitials(rest).length === nameLength(words.slice(i), found[0]) };
  }
  return null;
}

/** Of several papers of one year, those that the initial, the letter and the number of authors fit */
function narrowed(list, letter, { many, alone, initial }) {
  const prefer = (all, fits) => { const some = all.filter(fits); return some.length ? some : all; };
  const named = initial ? prefer(list, (ref) => ref.initial === initial) : list;
  const same = letter ? prefer(named, (ref) => ref.letter === letter) : named;
  if (many) return prefer(same, (ref) => ref.authors > 2);
  return alone ? prefer(same, (ref) => ref.authors === 1) : same;
}

/**
 * @param {string} text
 * @param {ReturnType<typeof authorYear>[]} refs
 * @returns {{ at: number, text: string, refs: object[] }[]} one for each year, the first of them with the names
 */
export function mentionsIn(text, refs) {
  const all = [];
  for (const found of text.matchAll(MENTION)) {
    const [whole, people, open, years] = found;
    const years0 = found.index + whole.length - years.length;
    const by = writtenBy(people, refs);
    if (!by) continue;
    let start = found.index + by.start;
    let year = '';
    for (const { 0: each, 1: full, 2: letter, 3: more, index } of years.matchAll(new RegExp(`(${YEAR})([a-z]?)|\\b([a-z])\\b`, 'g'))) {
      year = full ?? year;
      const fits = by.found.filter((ref) => ref.year === year);
      const from = years0 + index;
      if (fits.length) {
        let end = from + each.length;
        if (open && start < from && /[)\]]/.test(text[end] ?? '')) end += 1;
        all.push({ at: start, text: text.slice(start, end), refs: narrowed(fits, letter || more || '', by) });
      }
      start = years0 + index + each.length + (/^(?:\s?(?:,|and|&)\s?)/.exec(text.slice(years0 + index + each.length))?.[0].length ?? 0);
    }
  }
  return all;
}
