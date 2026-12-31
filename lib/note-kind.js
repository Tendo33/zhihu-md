/** 一份导出里是一篇，还是一组：决定问什么、怎么分段。弹窗和预览页共用 */

/** 多回答、收藏夹、专栏：每条内容自成一段，正文里的标题不会把它截断 */
export const isEntry = (body) => /^\s*(\*\*链接\*\*.*\n)?\*\*作者\*\*/.test(body);

/** 'column' 是单篇专栏文章，'column-list' 才是一组 */
export const isList = (type) => ['collection', 'column-list', 'home', 'follow', 'hot'].includes(type);

export const askKind = (type) => (isList(type) ? 'list' : type === 'question' ? 'answers' : 'post');
