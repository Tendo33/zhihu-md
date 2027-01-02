/*
 * Column widths by how much there is to read: a browser gives a short code and a long sentence too similar a share, and one cell of 600 words then makes a row taller than the window.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const LOOSE = 1.05; // lines break at words, so a text needs a little more than its length

/** Every cell with the column it starts in; merged cells push the ones after them aside */
export function placed(table) {
  const taken = [];
  return [...table.rows].flatMap((row, r) => {
    let c = 0;
    return [...row.cells].map((cell) => {
      while (taken[r]?.[c]) c += 1;
      for (let y = 0; y < cell.rowSpan; y++) for (let x = 0; x < cell.colSpan; x++) (taken[r + y] ||= [])[c + x] = true;
      return { cell, row: r, col: c };
    });
  });
}

/**
 * Widths with the lowest rows, found by handing room from one column to another while that helps.
 * @param {{row:number, col:number, text:number, pad:number, rows?:number}[]} cells `text`: its length in one line
 * @param {number[]} least the narrowest each column can be
 * @param {number} room for all columns together
 * @param {(col:number) => number} most the widest a column may become
 */
export function shareRoom(cells, least, room, most = () => Infinity) {
  const free = room - least.reduce((a, b) => a + b, 0);
  const wraps = cells.filter((c) => c.text + c.pad > least[c.col] + 1);
  const widths = [...least];
  const lines = (c) => { const n = c.text / (widths[c.col] - c.pad); return (n <= 1.001 ? 1 : Math.max(2, n * LOOSE)) / (c.rows || 1); };
  const tallest = () => Math.max(1, ...wraps.map(lines));
  if (free <= 0 || !wraps.length) return { widths, tallest: tallest() };
  const rows = [];
  for (const c of wraps) (rows[c.row] ||= []).push(c);
  // the tallest cell makes the row; the others count a little, so that they are not squeezed for nothing
  const cost = () => rows.reduce((sum, row) => { let top = 0; let all = 0; for (const c of row) { const n = lines(c); top = Math.max(top, n); all += n; } return sum + Math.ceil(top) + all * 0.15; }, 0);
  const longest = least.map((w, i) => Math.max(w, ...wraps.filter((c) => c.col === i).map((c) => c.text + c.pad + 1)));
  const top = longest.map((w, i) => Math.max(least[i], Math.min(w, most(i))));
  for (let rest = free, open = widths.map((_, i) => i); rest > 0.5 && open.length;) {
    open = open.filter((i) => widths[i] < top[i] - 0.5);
    const each = rest / open.length;
    for (const i of open) { const more = Math.min(each, top[i] - widths[i]); widths[i] += more; rest -= more; }
  }
  for (let step = free / 4; step > 6; step /= 2) {
    for (let best = cost(), turn = 0; turn < 40; turn++) {
      let move = null;
      for (let from = 0; from < widths.length; from++) {
        const give = Math.min(step, widths[from] - least[from]);
        if (give < 1) continue;
        for (let to = 0; to < widths.length; to++) {
          const pass = Math.min(give, top[to] - widths[to]);
          if (to === from || pass < 1) continue;
          widths[from] -= pass; widths[to] += pass;
          const now = cost();
          if (now < best - 0.01) { best = now; move = [from, to, pass]; }
          widths[from] += pass; widths[to] -= pass;
        }
      }
      if (!move) break;
      widths[move[0]] -= move[2]; widths[move[1]] += move[2];
    }
  }
  return { widths, tallest: tallest() };
}
