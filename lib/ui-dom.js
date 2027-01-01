/**
 * Building page elements and the one icon family, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Text always goes in as text: titles and messages come from web pages.
 */

const SVG = 'http://www.w3.org/2000/svg';

/** h('button', { id, class, text, onclick, disabled }, ...children); false, null and undefined are left out */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'text') node.textContent = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(name, value === true ? '' : value);
  }
  if (tag === 'button' && !props.type) node.type = 'button';
  node.append(...children.flat(Infinity).filter((child) => child || child === 0));
  return node;
}

// Lucide outlines (ISC), drawn at one line width
const PATHS = {
  settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  check: 'M20 6 9 17l-5-5',
  alert: 'M12 8v5M12 16.5v.01M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z',
  folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
  close: 'M18 6 6 18M6 6l12 12',
  chevron: 'm9 18 6-6-6-6',
  back: 'm15 18-6-6 6-6',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
  save: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  external: 'M7 17 17 7M8 7h9v9',
};

export function icon(name, size = 16) {
  const svg = document.createElementNS(SVG, 'svg');
  const attrs = { 'aria-hidden': 'true', viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'more' ? 2.6 : size < 16 ? 2.2 : 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

/** ARIA states need the word "true": an empty attribute counts as false */
export function setState(node, name, on) {
  if (on) node?.setAttribute(name, 'true'); else node?.removeAttribute(name);
}

/** Changes text only when it differs, so a screen reader is not told the same thing twice */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Asks before something is thrown away. Resolves to true only when the user confirms. */
export function ask({ title, text = '', yes, no }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'ask', 'aria-labelledby': 'ask-title', onclose: () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); } },
      h('h2', { id: 'ask-title', text: title }), text && h('p', { text }),
      h('div', { class: 'row' },
        h('button', { class: 'btn', text: no, onclick: () => dialog.close('no') }),
        h('button', { class: 'btn btn-main', text: yes, onclick: () => dialog.close('yes') })));
    document.body.append(dialog);
    dialog.returnValue = '';
    dialog.showModal();
  });
}

/** What is left to do by hand, in order: why, then 1 2 3; `of`: whose file the second one is about, among several notes. Styled by the page it is on */
export const stepList = ({ why, list, of }) => h('div', { class: 'steps' }, h('p', { text: why }), h('ol', {}, list.map((text, i) => h('li', {}, text, of && i === 1 && h('small', { text: of })))));

/** "What happened: what to do" as a title and a hint; a text without a break is all title */
export function sentence(text) {
  const [, title, hint] = /^(.*?)(?:[：:]\s*|。|\.\s+|，请)(.+)$/s.exec(text) || [null, text, ''];
  return { title: title.replace(/[。.]$/, ''), hint };
}
