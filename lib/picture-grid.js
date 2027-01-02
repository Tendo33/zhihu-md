/*
 * A table that holds only pictures, with a description under each, is a figure of several panels: shown as a grid, without lines.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const SIDE_BY_SIDE = 3; // from here on panels get small: the grid may use the margin beside the text

const pictureOf = (cell) => (cell?.children.length === 1 && cell.firstElementChild.nodeName === 'IMG' && !cell.textContent.trim() ? cell.firstElementChild : null);
const isEmpty = (cell) => !cell?.textContent.trim() && !cell?.querySelector('img');

/** Rows of panels ({ picture, words }), or null when the table is a real table */
function panelsOf(table) {
  const rows = [];
  for (const tr of table.rows) {
    const cells = [...tr.cells];
    if (cells.some(pictureOf)) {
      if (!cells.every((cell) => pictureOf(cell) || isEmpty(cell))) return null;
      rows.push(cells.map((cell) => ({ picture: pictureOf(cell), words: null })));
    } else {
      const above = rows.at(-1);
      // one row of words under one row of pictures; words under an empty place belong to a table
      if (!above || above.described || cells.some((cell, i) => !isEmpty(cell) && !above[i]?.picture)) return null;
      cells.forEach((cell, i) => { if (above[i]?.picture && !isEmpty(cell)) above[i].words = cell; });
      above.described = true;
    }
  }
  return rows.some((row) => row.filter((panel) => panel.picture).length > 1) ? rows : null;
}

/** The grid to show instead of the table, or null */
export function pictureGrid(table) {
  const rows = panelsOf(table);
  if (!rows) return null;
  const doc = table.ownerDocument;
  const width = Math.max(...rows.map((row) => row.reduce((last, panel, i) => (panel.picture ? i + 1 : last), 0)));
  const grid = doc.createElement('div');
  grid.className = width >= SIDE_BY_SIDE ? 'panels wider' : 'panels';
  grid.style.setProperty('--n', width);
  for (const row of rows) {
    row.slice(0, width).forEach(({ picture, words }, i) => {
      if (!picture) return;
      const panel = doc.createElement('figure');
      if (i === 0) panel.className = 'first';
      // small here: a click opens the picture itself
      const link = doc.createElement('a');
      if (/^https?:/i.test(picture.getAttribute('src') || '')) {
        link.href = picture.getAttribute('src');
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      link.append(picture);
      panel.append(link);
      if (words) {
        const caption = doc.createElement('figcaption');
        caption.append(...words.childNodes);
        panel.append(caption);
      }
      grid.append(panel);
    });
  }
  return grid;
}
