/*
 * Lists inside a table cell: a note can only write them as lines that start with “•”, “-” or “1.”. To read, each line becomes a point whose wrapped words stand below its first word.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const MARK = /^\s*([•·▪●○◦■]|[-–](?=\s)|\(?(?:\d{1,2}|[a-z]|[ivx]{2,4})\)(?=\s)|\d{1,2}\.(?=\s))\s*/;
const WORDS = /\p{L}{2}|\p{Script=Han}/u; // “- - -” and “– (0.3)” are values, not points

/** The nodes of a cell, one list per line */
function linesOf(cell) {
  const lines = [[]];
  for (const node of Array.from(cell.childNodes)) if (node.nodeName === 'BR') lines.push([]); else lines.at(-1).push(node);
  return lines;
}

export function markPoints(table) {
  const columns = new Map(); // numbers of one column are as wide as its widest, so that “9.” and “10.” line up
  for (const cell of table.querySelectorAll('td, tbody th')) {
    for (const line of linesOf(cell)) {
      const first = line.find((node) => node.nodeType !== 3 || node.data.trim());
      const found = first?.nodeType === 3 && MARK.exec(first.data);
      if (!found || !WORDS.test(line.map((node) => node.textContent).join('').slice(found[0].length))) continue;
      const point = cell.ownerDocument.createElement('span');
      const mark = cell.ownerDocument.createElement('span');
      point.className = 'point';
      mark.className = 'mark';
      mark.textContent = `${found[1]} `; // copied text still reads “• one”
      line[0].before(point);
      first.data = first.data.slice(found[0].length);
      point.append(mark, ...line);
      const key = `${cell.cellIndex} ${found[1].length > 1}`;
      if (!columns.has(key)) columns.set(key, []);
      columns.get(key).push({ point, size: found[1].length });
    }
  }
  for (const points of columns.values()) {
    const size = Math.max(...points.map((p) => p.size));
    for (const { point } of points) point.style.setProperty('--mark', `${size + 0.5}ch`);
  }
}
