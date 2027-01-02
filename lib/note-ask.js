/**
 * Choose the parts of a note that a question needs, and write the text to hand to an AI, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Works on headings and words only: nothing is sent anywhere, and the same question always gives the same choice.
 * When the words do not settle it, more is kept rather than less, and what was left out is always named.
 */
import { backMatter, childrenOf, joinNote, splitNote } from './note-parts.js';

const NUMBER = /^(?:appendix\s+[a-z]\b|第[一二三四五六七八九十\d]+[章节部分]*|[一二三四五六七八九十]+、|\d+(?:\\?\.\d+)*|[A-Z](?:\.\d+)*(?=[.\s])|[IVX]+(?=\.))[.\\:)、\s]*/i;
const nameOf = (part) => part.title.replace(NUMBER, '').trim();

/** What a heading says its section is about; the first that fits wins */
const ROLES = [
  ['refs', /^(?:selected )?(?:references|bibliography)\b|^参考(?:文献|资料)/i],
  ['admin', /^(?:acknowledge?ments?|author|contributor|funding|(?:competing|conflicts?|declarations?)\b|(?:data|code|software)(?: and (?:data|code|software|materials?))? availability|availability of (?:data|code|supporting data|materials?)|publisher|generative ai|ethic|notes?$|abbreviations|supplementary (?:information|materials?)$|supporting information$|additional information$|key ?words|\d{4} mathematics|trial registration|致谢)/i],
  ['abstract', /^(?:abstract|author summary|plain language|highlights|key points|摘要|tl;?dr)/i],
  ['limits', /limitation|failure|unsuccessful|threats? to validity|risk of bias|certainty|robustness|sensitivity|局限|不足|缺点|误区|弱点|challenges/i],
  ['related', /related work|prior work|previous (?:work|studies)|literature review|相关工作/i],
  ['conclusion', /conclu|summary|outlook|looking forward|main findings|总结|结论|结语|小结|启示/i],
  ['discussion', /discussion|implications|热门评论|讨论|展望|future/i],
  ['setup', /training details?|implementation|hyper-?param|(?:experiment\w*|evaluation) (?:setup|settings?|protocol|prompts?)|setup|settings|data ?sets?|data (?:recipe|collection|extraction|sources?)|\bdata$|recipe|infrastructure|prompts?|open weights|software|search strategy|criteria|protocol|participants|patients|procedure|preprocess|pre-process|measure(?:s|ments?)\b|parameters|\bdetails?\b|hardware|statistic|goodness|cross-?valid|training data|代码|实现|超参|数据集|环境|配置/i],
  ['results', /result|experiment|evaluat|benchmark|ablation|performance|accura|simulation|numerical|case stud|illustrat|example|application|outcomes?\b|characteristics|validation|finding|comparison|comparative|efficacy|predicti|实验|结果|评估|对比|效果|收益/i],
  ['proof', /^(?:proof|lemma|remark)|证明/i],
  ['intro', /introduction|background|motivation|引言|背景|前言|简介|介绍|绪论|问题描述/i],
  ['method', /method|approach|architect|algorithm|framework|model|material|design|formulation|theor|module|preliminar|notation|definition|problem|system|analysis|derivation|方法|原理|机制|架构|算法|推导/i],
];

const roleOfTitle = (title) => ROLES.find(([, words]) => words.test(title))?.[0] || '';
const TABLE = /^\|[\s:|-]+\|\s*$/m;

/** What a section does shows in its text too: how something was run is often told next to its results */
const HOW = /learning rate|optimi[sz]er|\b(?:adam|adamw|sgd|l-?bfgs)\b|batch size|epochs?\b|random seed|train(?:ed|ing) (?:for|with|on)|hyper-?param|学习率|优化器|批大小/gi;

/** Figures in a section: cells of its tables that hold a number, and decimals or percentages in its text */
const FIGURES = /(?<=\|)[^|a-z\n]*\d[^|a-z\n]*(?=\|)|\d+\.\d+%?|\d+%/gi;
const COMPARED = /outperform|better|worse|compar|higher|lower|than\b|achiev|improv|significan/gi;
const figuresIn = (text) => (text.replace(/\$(\d+(?:\.\d+)?)\$/g, '$1').replace(/\[\^?\d+\]|\$[^$]*\$/g, '').match(FIGURES) || []).length;
/** How much of a section reports what came out: figures and comparisons for its length */
const tellsResult = (text) => ((text.match(COMPARED) || []).length + figuresIn(text) / 4) / (text.length + 300);

/** The roles of each part: from its own heading, its section's heading, or else where it stands in the text */
export function rolesOf(parts) {
  const back = backMatter(parts);
  const roles = new Map();
  const above = [];
  const measured = parts.findIndex((part) => !back.has(part.id) && part.depth === 0 && roleOfTitle(nameOf(part)) === 'results');
  parts.forEach((part, at) => {
    above.length = part.depth;
    const own = roleOfTitle(nameOf(part));
    const section = above[part.depth - 1];
    const all = new Set([own, section].filter(Boolean));
    if (['abstract', 'related', 'refs', 'admin'].includes(section)) all.delete(own);
    // A heading that says nothing about its kind ("Knot theory"): it may be how or what came out, so it counts as both
    if (!all.size) (!part.title && at === 0 ? ['lead'] : measured >= 0 && at > measured ? ['results'] : ['method', 'results']).forEach((role) => all.add(role));
    if (!section || (own && section === 'method' && own !== 'results')) above[part.depth] = own || [...all][0];
    else above[part.depth] = section;
    if (!all.has('refs') && !all.has('related') && (part.text.match(HOW) || []).length > 1) all.add('setup');
    if (all.has('setup') && TABLE.test(part.text) && figuresIn(part.text) > 60) all.add('results'); // the main scores are sometimes shown where the training is described
    roles.set(part.id, all);
  });
  // A PDF whose abstract has no heading of its own: the text before the first heading is the abstract
  const [first] = parts;
  if (first && !first.title && first.text.length > 600 && measured >= 0 && ![...roles.values()].some((all) => all.has('abstract'))) roles.get(first.id).add('abstract');
  return { roles, back };
}

/** The ready-made questions: the name on the button, what comes of it (`gist`), and what the AI is asked. `want`: roles in the text; `extra`: roles also worth bringing from the appendix; `also`: headings to bring whatever their role; `central: share of the text for sections that say most of what the abstract says; `fill`: roles that share what room is left in a long paper, taking turns */
export const PRESETS = {
  core: { zh: '讲清思路', en: 'Core idea', gist: { zh: '它解决什么问题、为什么有效', en: 'The problem, and why it works' }, ask: { zh: '用我能听懂的话讲清楚这篇的核心思路：它要解决什么问题，关键想法是什么，为什么有效。', en: 'Explain the core idea in plain words: what problem it solves, what the key insight is, and why it works.' }, want: ['lead', 'abstract', 'intro', 'method', 'discussion', 'conclusion'], central: 0.15 },
  trust: { zh: '结论可靠吗', en: 'Is it reliable?', gist: { zh: '逐条看证据、弱点和局限', en: 'Evidence, weak spots and limits' }, ask: { zh: '这篇的结论站得住吗？逐条列出主要结论，说明各有什么证据支持，哪里薄弱，作者自己承认了哪些局限。', en: 'Do the claims hold up? List the main claims, the evidence for each, where it is weak, and which limits the authors admit.' }, want: ['lead', 'abstract', 'results', 'limits', 'discussion', 'conclusion', 'setup'], extra: ['limits'], also: /^(?:competing|conflicts?|declarations? of|funding)/i },
  redo: { zh: '怎么复现', en: 'Reproduce it', gist: { zh: '数据、步骤、参数，还缺什么', en: 'Data, steps, what is missing' }, ask: { zh: '我想复现这篇的结果。按顺序列出需要的数据、步骤、参数和环境，原文没写明的地方单独指出来。', en: 'I want to reproduce this. List the data, steps, parameters and setup in order, and point out what the text leaves unstated.' }, want: ['lead', 'abstract', 'method', 'setup'], extra: ['method', 'setup'], also: /availab/i },
  data: { zh: '整理数据', en: 'Data table', gist: { zh: '主要数字，带单位和出处', en: 'Key numbers with units and sources' }, ask: { zh: '把文中的主要数据整理成一张表，写明单位、样本量和出处（哪张表或哪一节）。', en: 'Put the main data into one table, with units, sample sizes and where each number comes from (table or section).' }, want: ['abstract', 'results'], extra: ['results'], also: /data ?sets?/i, tables: true },
  method: { zh: '怎么做的', en: 'Method', gist: { zh: '一步步讲，为什么这么做', en: 'Step by step, and why' }, ask: { zh: '这篇用了什么方法？按步骤讲清楚，并说明每一步为什么这样做。', en: 'What did they do? Go through the method step by step and say why each step is there.' }, want: ['lead', 'abstract', 'method', 'setup'], extra: ['method', 'setup'] },
  views: { zh: '分歧在哪', en: 'Disagreements', gist: { zh: '分成几派、各自的依据', en: 'Who holds which view, and why' }, ask: { zh: '这些回答的分歧在哪？归纳成几种观点，写明各是谁说的，依据是什么。', en: 'Where do these answers disagree? Group them into positions, say who holds each and on what grounds.' }, all: true },
  each: { zh: '各讲了什么', en: 'Sum up each', gist: { zh: '每条一两句话', en: 'A sentence or two for each' }, ask: { zh: '逐条概括这些内容各讲了什么，每条一两句话，保留标题和作者。', en: 'Sum up each item in a sentence or two, keeping its title and author.' }, all: true },
  common: { zh: '共识和分歧', en: 'Compare them', gist: { zh: '哪里一致、哪里说法不一', en: 'Where they agree and differ' }, ask: { zh: '这些内容有哪些共识，又在哪里说法不一？写明各是哪一条说的。', en: 'What do these items agree on, and where do they differ? Say which item each point comes from.' }, all: true },
  plain: { zh: '讲清楚', en: 'Explain it', gist: { zh: '先说结论，再说理由', en: 'The conclusion, then the reasons' }, ask: { zh: '用我能听懂的话把内容讲清楚，先说结论，再说理由。', en: 'Explain this in plain words: the conclusion first, then the reasons.' }, all: true },
  doubt: { zh: '哪里可能错', en: 'What’s wrong?', gist: { zh: '错的、过时的、没依据的', en: 'Wrong, dated or unsupported' }, ask: { zh: '这里面哪些说法可能是错的、过时的或缺少依据？逐条说明理由。', en: 'Which statements here may be wrong, outdated or unsupported? Give the reason for each.' }, all: true },
  clear: { zh: '讲清这段', en: 'Explain it', gist: { zh: '用大白话，连上下文一起讲', en: 'Plain words, in context' }, ask: { zh: '用我能听懂的话讲清楚我选中的这段：它在说什么，里面的术语和符号是什么意思，和前后文有什么关系。', en: 'Explain the passage I selected in plain words: what it says, what its terms and symbols mean, and how it fits the text around it.' }, passage: true },
  backed: { zh: '有依据吗', en: 'Is it backed up?', gist: { zh: '靠什么支持、哪里是推测', en: 'Evidence or guesswork' }, ask: { zh: '我选中的这段说法有依据吗？说明它靠什么支持，哪些是推测，哪里可能不对。', en: 'Is the passage I selected backed up? Say what supports it, which parts are guesses, and what may be wrong.' }, passage: true },
  translate: { zh: '译成中文', en: 'Translate it', gist: { zh: '术语按上下文译，留原词', en: 'Into English, terms kept' }, ask: { zh: '把我选中的这段译成通顺的中文。术语按前后文来译，第一次出现时在括号里留下原词；公式和引用编号照原样。', en: 'Translate the passage I selected into natural English. Use the text around it to choose the right terms, keep each original term in brackets the first time, and leave formulas and citation numbers as they are.' }, passage: true },
  compare: { zh: '比较做法', en: 'Compare', gist: { zh: '问题、方法、结果列成表', en: 'Problem, method, results in a table' }, ask: { zh: '比较这几篇的做法：各自要解决什么问题、用什么方法、得到什么结果。先列一张对照表，再说关键差别，写明各是哪一篇说的。', en: 'Compare these papers: the problem each one tackles, its method and its results. Start with a table, then explain the key differences and say which paper each point comes from.' }, want: ['lead', 'abstract', 'intro', 'conclusion', 'results', 'method', 'discussion'], fill: ['results', 'method', 'discussion'] },
  first: { zh: '先读哪篇', en: 'Reading order', gist: { zh: '阅读顺序和理由', en: 'What to read first, and why' }, ask: { zh: '这几篇我该先读哪篇？说明每篇最值得读的是什么、需要先懂什么，再给出阅读顺序和理由。', en: 'Which of these should I read first? Say what each is worth reading for and what it assumes I know, then give an order and the reasons.' }, want: ['lead', 'abstract', 'intro', 'limits', 'discussion', 'conclusion'] },
  clash: { zh: '有没有矛盾', en: 'Conflicts', gist: { zh: '哪些结论对不上、为什么', en: 'Which claims clash, and why' }, ask: { zh: '这几篇的结论有没有互相矛盾的地方？逐条列出，写明各是哪一篇说的、依据是什么，并分析可能的原因。', en: 'Do these papers contradict each other? List each conflict, which paper says what and on what evidence, and the likely reasons.' }, want: ['lead', 'abstract', 'intro', 'results', 'limits', 'discussion', 'conclusion'], fill: ['results', 'limits', 'discussion'] },
};
/** Which ones suit the note, by the kind of page; `papers` and `posts` are for several at once, `passage` and `foreign` (in another language than the reader's) for what is selected */
export const ASKS = { paper: ['core', 'trust', 'redo'], article: ['trust', 'method', 'data'], post: ['plain', 'doubt'], answers: ['views', 'plain', 'doubt'], list: ['each', 'common'], papers: ['compare', 'first', 'clash'], posts: ['common', 'each', 'doubt'], passage: ['clear', 'backed'], foreign: ['translate', 'clear', 'backed'] };

/** Words in a question that point at a kind of section, and what the same idea is called in English papers */
const CUES = [
  [/复现|重现|reproduc|replicat|怎么实现|如何实现|怎么训练|如何训练|implement/i, ['method', 'setup']],
  [/数据集|训练数据|样本|纳入|排除|dataset|sample size|inclusion/i, ['setup']],
  [/局限|缺点|不足|缺陷|失败|没成功|不成功|没用的|不适用|limitation|weakness|drawback|fail|unsuccessful|did(?:n.t| not) work/i, ['limits', 'discussion']],
  [/相关工作|前人|别人.*(?:做|研究)|related work|prior work|previous stud/i, ['related']],
  [/结论|总结|conclusion|takeaway/i, ['conclusion']],
  [/该用|该不该|值得|适合|什么时候|意味|should (?:i|we|one)|when to|worth|implication/i, ['discussion', 'conclusion']],
  [/更准|更好|更快|优于|超过|比.{1,20}(?:快|慢|准|好|高|低|强|多|少)|better|outperform|worse|faster/i, ['results']],
  [/未来|下一步|future/i, ['discussion', 'conclusion']],
  [/可靠|可信|靠谱|站得住|reliable|trustworthy|robust/i, ['limits']],
];
const GLOSSARY = [
  ['学习率', 'learning rate'], ['损失', 'loss'], ['奖励', 'reward'], ['消融', 'ablation'], ['偏见|偏差', 'bias'], ['安全', 'safety|safe'], ['毒性', 'toxic'], ['蒸馏', 'distill'], ['强化学习', 'reinforcement|rl'],
  ['超参', 'hyper-?param'], ['成本|花费|多少钱', 'cost'], ['速度|多快|耗时|时间', 'speed|time|faster|slower|runtime'], ['参数', 'param'], ['网格', 'grid'], ['符号', 'symbolic'], ['可解释', 'interpret'], ['遗忘|持续学习', 'forget|continual'],
  ['微分方程', 'pde|ode|differential'], ['上下文', 'context'], ['填空|补全|中间', 'infill|completion'], ['指令', 'instruct'], ['长文本|长上下文', 'long context'], ['越狱', 'jailbreak'], ['提示词', 'prompt'], ['基准', 'benchmark'], ['基线', 'baseline'],
  ['因果', 'caus'], ['不变', 'invarian'], ['泛化', 'generali[sz]'], ['惩罚', 'penalt'], ['环境', 'environment'], ['证明|定理', 'proof|theorem|lemma|proposition'], ['线性', 'linear'], ['非线性', 'non-?linear'], ['噪声', 'nois'], ['误差', 'error|rmse'],
  ['收敛', 'converge'], ['稳定', 'stabil'], ['分岔', 'bifurcation'], ['扩散', 'diffusion'], ['斑图|图案', 'pattern'], ['神经元', 'neuron'], ['离子|电流', 'ionic|current'], ['生成器', 'generator'], ['判别器', 'discriminator'], ['编码器', 'encoder'],
  ['混合', 'mixture'], ['毒', 'toxi'], ['拮抗|协同|相加|加和', 'antagoni|synerg|additiv|addition|deviation'], ['存活|死亡', 'surviv|mortal'], ['验证', 'validat'], ['交叉验证', 'cross-?validat'], ['预测', 'predict'], ['剂量', 'dose|dosage'], ['运动|锻炼', 'exercise|training'],
  ['有氧', 'aerobic'], ['抗阻|力量', 'resistance'], ['血脂|胆固醇', 'lipid|cholesterol|ldl|hdl'], ['对照', 'control'], ['安慰剂|假', 'placebo|sham'], ['异质', 'heterogene'], ['证据', 'evidence|certainty|grade'], ['发表偏倚', 'publication bias|funnel|egger'],
  ['排名|排第', 'rank'], ['稳|可靠|可信', 'robust|certainty|consisten|sensitiv'], ['每周|多久|频率', 'week|minutes|dose'], ['根号|平方根', 'sqrt'], ['准确|准吗|更准', 'accura|error|rmse'],
  ['反馈', 'feedback'], ['杏仁核', 'amygdala'], ['疗效|效果|有效', 'effect|efficacy'], ['卡尔曼', 'kalman'], ['观测器', 'observer'], ['滑模', 'sliding mode'], ['计算量|计算复杂', 'computational|complexity'], ['电池', 'batter'], ['估计', 'estimat'], ['架构|结构', 'architect'], ['纽结|扭结', 'knot'], ['注意力', 'attention'], ['缓存', 'cache'],
  ['小鼠|老鼠|大鼠', 'mouse|mice|rat|rats'], ['记住|记不住|记忆|忘', 'memor|recall|forget|retention'], ['恐惧|害怕', 'fear'], ['年龄|多大|岁', 'age|aged|years?|weeks?[- ]old'], ['性别|男|女', 'sex|gender|female|male|wom[ae]n|m[ae]n'], ['孩子|儿童|青少年', 'child|adolescen|youth'], ['老人|老年', 'older|elder'],
  ['病人|患者', 'patient'], ['风险', 'risk'], ['睡眠', 'sleep'], ['抑郁|焦虑|情绪', 'depress|anxi|emotion|mood'], ['收入|贫困|穷', 'income|povert|socioeconomic'], ['教育|学历', 'educat'], ['地区|城市|农村', 'region|urban|rural'], ['问卷|调查', 'survey|questionnaire'], ['细胞', 'cell'], ['基因', 'gene|genes|genetic'], ['蛋白', 'protein'], ['突变|变异', 'mutation|variant'], ['药', 'drug|dose|treatment'],
  ['机器学习|算法', 'algorithm|machine learning'], ['线程|并行', 'thread|parallel'], ['内存|显存', 'memory|vram'], ['图像|图片|照片', 'image'], ['视频', 'video'], ['代码|程序', 'code'], ['漏洞|缺陷|错误', 'bug|defect|vulnerab|error|fail'], ['测试', 'test'], ['开发者|程序员', 'developer|programmer'], ['采样|抽样', 'sampl'], ['样本', 'sample'], ['标注|标签', 'annotat|label'], ['大模型|语言模型', 'llm|language model'],
  ['温度|多热', 'temperature|thermal'], ['压力|压强', 'pressure|stress'], ['强度|结实|坚固', 'strength|tough|modulus'], ['质量', 'mass|quality'], ['密度', 'densit'], ['能量|能耗', 'energy'], ['效率', 'efficien'], ['波长|光谱', 'wavelength|spectr'], ['星系', 'galax'], ['恒星', 'stellar|star|stars'], ['距离|多远', 'distance'], ['模拟|仿真', 'simulat'], ['概率|几率', 'probabilit|chance'], ['方差|波动', 'varian|fluctuat'], ['区间', 'interval'],
  ['缺失', 'missing'], ['假设', 'assum|hypothes'], ['阈值|门槛', 'threshold'], ['筛选|挑选|选出', 'select|filter|screen'], ['分类', 'classif'], ['分组|聚类', 'cluster|group'], ['相关', 'correlat|associat'], ['差别|差异|区别', 'differ'], ['提高|提升|改进', 'improv|increas|gain'], ['降低|减少|下降', 'reduc|decreas|declin'], ['随机', 'random'], ['层', 'layer'], ['尺寸|大小|分辨率', 'size|resolution'],
].map(([zh, en]) => [new RegExp(zh), en]);

const STOP = new Set('the a an of in on for to and or is are was were be do does did how what which why when who it its this that these those with from by as at than they their there can could would should about between into over not no any has have had paper article authors author study using used use'.split(' '));
const STOP_ZH = /什么|怎么|怎样|如何|为什么|哪些|哪个|哪里|是不是|有没有|多少|这篇|论文|文章|作者|到底|具体|分别|之间|以及|可以|能不能|区别|关系|一下|里面|他们|我们|这个|那个|的|了|吗|呢|和|与|在|是|有|被|把|用|对|从|到|最/g;

/** The question as search patterns: its own words, plus the English for Chinese terms */
function termsOf(question) {
  const words = (question.match(/[A-Za-z][\w+.-]*\w|\d+(?:\.\d+)?%?/g) || []).map((x) => x.toLowerCase()).filter((x) => x.length > 1 && !STOP.has(x));
  const terms = words.map((x) => (/^[a-z]{5,}$/.test(x) ? x.replace(/(?:ies|es|s|ing|ed|ly)$/, '') : x))
    .map((x) => (/^[a-z]{2}$/.test(x) ? `${x[0]}[_{\\s]*${x[1]}(?![a-z])` : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))) // "dk" is written d_{k} in a formula
    .map((x) => `(?<![a-z\\d])${x}`);
  for (const [zh, en] of GLOSSARY) if (zh.test(question)) terms.push(`(?<![a-z])(?:${en})`);
  for (const run of question.replace(STOP_ZH, ' ').match(/[\u4e00-\u9fff]{2,}/g) || []) for (let i = 0; i < run.length - 1; i += 1) terms.push(run.slice(i, i + 2));
  return [...new Set(terms)].map((x) => new RegExp(x, 'gi'));
}

/** How well each part answers the words of the question; rare words count more, headings most */
function scoresOf(parts, question, skip) {
  const pool = parts.filter((part) => !skip.has(part.id));
  const scores = new Map(pool.map((part) => [part.id, 0]));
  for (const term of termsOf(question)) {
    const hits = pool.map((part) => ({ part, title: (part.title.match(term) || []).length, body: (part.text.match(term) || []).length })).filter((x) => x.body);
    if (!hits.length) continue;
    const rare = Math.log(1 + pool.length / hits.length);
    for (const { part, title, body } of hits) {
      scores.set(part.id, scores.get(part.id) + rare * ((body * 2.2) / (body + 1.2 * (0.4 + part.text.length / 6000)) + (title ? 3 : 0)));
      if (title) for (const id of childrenOf(parts, part.id)) if (scores.has(id)) scores.set(id, scores.get(id) + rare * 2); // a chapter about it is about it throughout
    }
  }
  return scores;
}

/** Brings the sections that say most of what the abstract says for their length: in a paper whose headings are its findings, these carry the idea */
function bringCentral(parts, kept, { roles, skip, room: all }) {
  const summary = parts.filter((part) => roles.get(part.id).has('abstract')).map((part) => part.text).join('\n');
  const scores = scoresOf(parts, summary, skip);
  const worth = (part) => scores.get(part.id) / Math.sqrt(part.text.length);
  let room = all;
  for (const part of parts.filter((x) => scores.get(x.id) > 0 && !kept.has(x.id) && !roles.get(x.id).has('related')).sort((a, b) => worth(b) - worth(a))) {
    if (part.text.length > room) continue;
    kept.add(part.id);
    room -= part.text.length;
  }
}

const SHORT = 60000; // characters: below this an AI reads everything as easily, and choosing only risks a gap; an excerpt of a long paper is this long too
const SHORT_EACH = 24000; // the same for one of several
const SMALL = 2500; // characters: a section this short costs little to bring
const TOGETHER = 160000; // characters: several papers share one message, so the fewer they are, the more of each fits
const ROOM = 40000; // but never less than this for one of them
const SHARE = 0.36; // of the text, for a question in the reader's own words

/**
 * @param {ReturnType<import('./note-parts.js').splitNote>} note
 * @param {{ preset?: string, question?: string, total?: number }} ask a ready-made question, or the reader's own words; `total`: how many notes are asked about together
 * @returns {{ kept: Set<number>, sure: boolean }} sure: false when the words matched nothing and the main text was kept
 */
export function partsFor({ parts }, { preset = '', question = '', total = 1 }) {
  const { roles, back } = rolesOf(parts);
  const is = (part, wanted) => wanted.some((role) => roles.get(part.id).has(role));
  const never = new Set(parts.filter((part) => is(part, ['refs', 'admin'])).map((part) => part.id));
  // Where the data is, who paid, what AI was used for: a few lines each, and a reader's own question may be about just that
  const notices = !PRESETS[preset] ? parts.filter((part) => is(part, ['admin']) && part.text.length < SMALL) : [];
  const main = () => new Set(parts.filter((part) => !back.has(part.id) && !never.has(part.id)).map((part) => part.id));
  const size = (list) => list.reduce((sum, part) => sum + part.text.length, 0);
  const rule = PRESETS[preset];
  if (parts.some((part) => part.entry)) return { kept: new Set(parts.map((part) => part.id)), sure: true };
  if (rule?.all || size(parts) < (total > 1 ? SHORT_EACH : SHORT)) return { kept: new Set(parts.filter((part) => !never.has(part.id) || rule?.also?.test(nameOf(part)) || notices.includes(part)).map((part) => part.id)), sure: true };

  // A letter-length paper keeps its evidence in the appendix, so what is asked of the text is asked of the appendix too
  const inBack = size(parts.filter((part) => back.has(part.id) && !never.has(part.id))) > size(parts.filter((part) => !back.has(part.id))) * 1.5;
  const kept = new Set();
  let sure = true;
  if (rule) {
    for (const part of parts) {
      const wanted = back.has(part.id) && !inBack ? rule.extra : rule.want;
      if (rule.also?.test(nameOf(part)) || (!never.has(part.id) && ((wanted && is(part, wanted)) || (rule.tables && TABLE.test(part.text))))) kept.add(part.id);
    }
    if (rule.central) bringCentral(parts, kept, { roles, skip: new Set([...never, ...back]), room: size(parts) * rule.central });
    if (rule.fill) trim(parts.filter((part) => kept.has(part.id)), rule, { is, back, kept, room: Math.max(ROOM, TOGETHER / Math.max(total, 2)) });
  } else {
    const cues = CUES.filter(([words]) => words.test(question)).flatMap(([, wanted]) => wanted);
    const scores = scoresOf(parts, question, never);
    const ranked = parts.filter((part) => scores.get(part.id) > 0).sort((a, b) => scores.get(b.id) - scores.get(a.id));
    const best = scores.get(ranked[0]?.id) || 0;
    sure = best > 2 || cues.length > 0;
    let room = Math.max(size(parts) * SHARE, total > 1 ? 0 : SHORT);
    for (const part of ranked) {
      const score = scores.get(part.id);
      if (score < best * 0.15 || (room < part.text.length && score < best * (part.text.length < SMALL ? 0.4 : 0.5))) continue;
      kept.add(part.id);
      room -= part.text.length;
    }
    // Who wrote it, and where they work, is a few lines above the abstract
    for (const part of parts) if (notices.includes(part) || is(part, ['abstract', 'conclusion']) || (is(part, ['lead']) && part.text.length < SMALL) || (cues.length && (inBack || !back.has(part.id)) && is(part, cues))) kept.add(part.id);
    // A Chinese question shares few words with an English paper: the room they leave goes to what the paper is mostly about
    if (sure && total === 1) bringCentral(parts, kept, { roles, skip: new Set([...never, ...back]), room: SHORT - size(parts.filter((part) => kept.has(part.id))) });
  }
  if (!sure || !parts.some((part) => kept.has(part.id) && !is(part, ['abstract', 'lead', 'admin']))) return { kept: new Set([...main(), ...notices.map((part) => part.id)]), sure: false };
  return { kept: withHeadings(parts, kept), sure };
}

/**
 * Several papers share one message. What every answer needs stays; then the kinds of section take turns until the paper's room is full, two of results to one of the others,
 * so that a long discussion cannot push out the results. The main text goes before the appendix, results by how much they report, the rest as written.
 */
function trim(chosen, { fill }, { is, back, kept, room: all }) {
  const kindOf = (part) => fill.find((role) => is(part, [role]));
  const long = (part) => part.text.length > all / 4 && !is(part, ['abstract']); // a history of the field, or proofs, in a single section
  const stays = (part) => !back.has(part.id) && !long(part) && (!kindOf(part) || is(part, ['lead', 'abstract', 'intro', 'conclusion']));
  let room = all - chosen.filter(stays).reduce((sum, part) => sum + part.text.length, 0);
  const waiting = chosen.filter((part) => !stays(part));
  for (const inAppendix of [false, true]) {
    const lines = [...fill, undefined].map((role) => {
      const line = waiting.filter((part) => back.has(part.id) === inAppendix && kindOf(part) === role);
      return role === 'results' ? line.sort((a, b) => tellsResult(b.text) - tellsResult(a.text)) : line;
    });
    for (let turn = 0; lines.some((line) => turn < line.length); turn += 1) {
      const next = lines.flatMap((line, i) => (fill[i] === 'results' ? line.slice(turn * 2, turn * 2 + 2) : line.slice(turn, turn + 1)));
      for (const part of next) {
        if (part.text.length > room) kept.delete(part.id);
        else room -= part.text.length;
      }
    }
  }
}

/** A kept part brings the headings above it, with the few lines under them, so the AI can tell where it belongs */
function withHeadings(parts, kept) {
  const all = new Set(kept);
  parts.forEach((part, at) => {
    if (!kept.has(part.id)) return;
    for (let i = at - 1, depth = part.depth; i >= 0 && depth > 0; i -= 1) {
      if (parts[i].depth >= depth) continue;
      depth = parts[i].depth;
      if (parts[i].text.length < 3000) all.add(parts[i].id);
    }
  });
  return all;
}

/** The outermost parts that were left out, named once each */
export function leftOut(parts, kept) {
  const covered = new Set();
  return parts.filter((part) => {
    if (kept.has(part.id) || covered.has(part.id)) return false;
    const below = childrenOf(parts, part.id);
    if (below.some((id) => kept.has(id))) return true;
    below.forEach((id) => covered.add(id));
    return true;
  }).map((part) => part.title.replace(/[.。]$/, '')).filter(Boolean);
}

const isZh = (lang) => /^zh/i.test(lang);

function missingLine(parts, kept, lang) {
  const missing = leftOut(parts, kept);
  if (!missing.length) return '';
  return isZh(lang) ? `以上是节选。没有带上的部分：${missing.join('；')}。如果回答要用到它们，请直接说明。` : `This is an excerpt. Left out: ${missing.join('; ')}. If the answer depends on any of them, say so.`;
}

/** An AI that gets the question before the file must not take the abstract for the whole */
const attachedLine = (lang) => (isZh(lang) ? '全文在附件里。如果没看到附件，请先说明，再按下面的内容回答。' : 'The full text is in the attached file. If you see no file, say so first, then answer from what is below.');

/**
 * What gets pasted into the AI: the question, the parts it needs, and what is missing
 * @param {{ parts: object[], kept: Set<number>, body: string, question: string, lang?: string, attached?: boolean }} ask body: the chosen parts as Markdown; attached: the reader adds the full text as a file
 *
 * given: the parts the chat already has. Then only the others are written out, under the name of the note
 */
export function askText({ parts, kept, body, question, lang = 'zh', attached = false, given = null, title = '' }) {
  if (given) {
    const zh = isZh(lang);
    const fresh = new Set([...kept].filter((id) => !given.has(id)));
    const missing = leftOut(parts, new Set([...given, ...kept]));
    const name = title && (zh ? `《${title}》` : `“${title}”`);
    return `${[
      question.trim(),
      zh ? `（接着问前面给过你的${name || '那篇'}，给过的部分不再重复。如果看不到，请先告诉我。）` : `(This goes on about ${name || 'the text'} given above; what you already have is not repeated. If you cannot see it, tell me first.)`,
      fresh.size > 0 && `---\n\n${zh ? '前面没有给过、这次要用到的部分：' : 'Parts not given before that this needs:'}\n\n${joinNote({ head: '', parts }, fresh).trim()}`,
      missing.length > 0 && `---\n\n${zh ? `仍然没有带上的部分：${missing.join('；')}。如果回答要用到它们，请直接说明。` : `Still left out: ${missing.join('; ')}. If the answer depends on any of them, say so.`}`,
    ].filter(Boolean).join('\n\n')}\n`;
  }
  const line = missingLine(parts, kept, lang);
  return `${[question.trim(), attached && attachedLine(lang), !/^---\n/.test(body.trim()) && '---', body.trim(), line && `---\n\n${line}`].filter(Boolean).join('\n\n')}\n`;
}

/**
 * The same for several notes: every one is numbered and named, brings the parts the question needs, and says what it left out
 * @param {{ markdown: string, title?: string, by?: string }[]} notes
 * @param {{ preset?: string, question?: string }} by see partsFor()
 * @param {{ question: string, lang?: string, isEntry?: (body: string) => boolean }} ask
 */
export function askManyText(notes, by, { question, lang = 'zh', isEntry, attached = false }) {
  const zh = isZh(lang);
  const total = notes.length;
  const intro = zh ? `下面共 ${total} 篇，每篇以「===== 第几篇」开头。请写明每一点出自哪一篇。` : `There are ${total} texts below, each starting with “===== Text”. Say which one each point comes from.`;
  return `${[question.trim(), intro, ...(attached ? [attachedLine(lang)] : []), ...notes.map(({ markdown, title = '', by: author }, i) => {
    const parsed = splitNote(markdown, { isEntry });
    const { kept } = partsFor(parsed, { ...by, total });
    const name = [markdown.match(/^# (.+)$/m)?.[1].trim() || title, author && (zh ? `（${author}）` : ` (${author})`)].filter(Boolean).join('');
    return [`===== ${zh ? `第 ${i + 1} 篇，共 ${total} 篇` : `Text ${i + 1} of ${total}`}${zh ? '：' : ': '}${name} =====`, joinNote(parsed, kept).trim(), missingLine(parsed.parts, kept, lang)].filter(Boolean).join('\n\n');
  })].join('\n\n')}\n`;
}
