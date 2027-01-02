/**
 * What a question copies, shown before anybody has asked one: a few real lines of the example page, put together by
 * the same code as the real thing. Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { PRESETS, askText } from './note-ask.js';
import { joinNote, splitNote } from './note-parts.js';
import { h } from './ui-dom.js';

const TEXT = {
  zh: { lead: '比如在示例页点「{ask}」，粘贴出来是这样（正文中间省略了）：', question: '问题', body: '正文', left: '没带的', why: '看着像代码，是因为 AI 和笔记软件认的就是这种写法：公式、表格在那里会正常显示。' },
  en: { lead: 'Ask “{ask}” on the example page, and this is what you paste (text shortened here):', question: 'Question', body: 'Text', left: 'Left out', why: 'It looks like code because that is what AIs and note apps read. Formulas and tables display properly there.' },
};

/** Shown in few lines: a formula on one line, no blank ones, and what was cut out noted behind the line before */
const compact = (body) => body.replace(/\$\$\n(.+)\n\$\$/g, '$$$$ $1 $$$$').replace(/\n+……/g, ' ……').replace(/\n\n+/g, '\n');

/**
 * @param {{ preset: string, note: string, left?: string[] }} sample note: lines of the exported page; left: headings the question does not need
 * @returns {{ ask: string, question: string, body: string, left: string, text: string }} text: all of it, as it is pasted
 */
export function askSample({ preset, note, left = [] }, lang) {
  const zh = /^zh/i.test(lang);
  const parsed = splitNote(`${note.trim()}\n${left.map((title) => `\n## ${title}\n\n…\n`).join('')}`);
  const kept = new Set(parsed.parts.filter((part) => !left.includes(part.title)).map((part) => part.id));
  const { ask, zh: nameZh, en } = PRESETS[preset];
  const question = zh ? ask.zh : ask.en;
  const text = askText({ parts: parsed.parts, kept, body: joinNote(parsed, kept), question, lang });
  const [, body, missing = ''] = text.trim().split(/\n\n---\n\n/);
  return { ask: zh ? nameZh : en, question, body: zh ? compact(body) : compact(body).replaceAll('……', '…'), left: missing, text };
}

export function sampleView(sample, lang) {
  const t = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  const made = askSample(sample, lang);
  const row = (kind, text) => text && h('div', { class: `part-${kind}` }, h('dt', { text: t[kind] }), h('dd', { text }));
  return h('figure', { class: 'sample' }, h('figcaption', { text: t.lead.replace('{ask}', made.ask) }), h('dl', {}, row('question', made.question), row('body', made.body), row('left', made.left)), h('p', { text: t.why }));
}
