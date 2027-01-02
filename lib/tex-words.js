/**
 * A formula in a line of text, with real subscripts and superscripts but without KaTeX and its fonts: what the quote of the
 * ask box shows in the popup and on the page. The text that goes to the AI keeps its TeX.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
import { mathRuns } from './inline-math.js';
import { h } from './ui-dom.js';

const pairs = (list) => new Map(list.trim().split(/\s+/).map((pair) => pair.split(':')));
const SIGNS = pairs(`
  alpha:α beta:β gamma:γ delta:δ epsilon:ϵ varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν xi:ξ pi:π varpi:ϖ rho:ρ
  varrho:ϱ sigma:σ varsigma:ς tau:τ upsilon:υ phi:ϕ varphi:φ chi:χ psi:ψ omega:ω Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Upsilon:Υ
  Phi:Φ Psi:Ψ Omega:Ω ell:ℓ hbar:ℏ partial:∂ infty:∞ nabla:∇ emptyset:∅ varnothing:∅ prime:′ dagger:† ddagger:‡ star:⋆ ast:∗ top:⊤ bot:⊥ intercal:⊺
  sum:∑ prod:∏ int:∫ iint:∬ oint:∮ bigcup:⋃ bigcap:⋂ bigoplus:⨁ bigotimes:⨂ forall:∀ exists:∃ neg:¬ lnot:¬ checkmark:✓ square:□ blacksquare:■ diamond:⋄
  ldots:… dots:… cdots:⋯ vdots:⋮ ddots:⋱ dotsc:… dotsb:⋯ langle:⟨ rangle:⟩ lfloor:⌊ rfloor:⌋ lceil:⌈ rceil:⌉ lvert:| rvert:| vert:| lVert:‖ rVert:‖ Vert:‖
  lbrace:{ rbrace:} lbrack:[ rbrack:] circ:∘ bullet:∙ backslash:\\ degree:° angle:∠ Re:ℜ Im:ℑ aleph:ℵ colon::`);
/** With a space on both sides, as TeX sets them */
const BETWEEN = pairs(`
  in:∈ notin:∉ ni:∋ leq:≤ le:≤ leqslant:≤ geq:≥ ge:≥ geqslant:≥ neq:≠ ne:≠ equiv:≡ approx:≈ sim:∼ simeq:≃ cong:≅ asymp:≍ propto:∝ ll:≪ gg:≫ lesssim:≲
  gtrsim:≳ prec:≺ succ:≻ preceq:⪯ succeq:⪰ subset:⊂ supset:⊃ subseteq:⊆ supseteq:⊇ perp:⊥ parallel:∥ mid:| models:⊨ vdash:⊢ coloneqq:≔ triangleq:≜
  to:→ rightarrow:→ longrightarrow:→ leftarrow:← gets:← leftrightarrow:↔ rightleftarrows:⇄ Rightarrow:⇒ implies:⇒ Leftarrow:⇐ Leftrightarrow:⇔ iff:⇔ Longleftrightarrow:⇔
  mapsto:↦ hookrightarrow:↪ twoheadrightarrow:↠ uparrow:↑ downarrow:↓ nearrow:↗ searrow:↘ xrightarrow:→ xleftarrow:←
  times:× div:÷ pm:± mp:∓ cdot:· cup:∪ cap:∩ wedge:∧ land:∧ vee:∨ lor:∨ setminus:∖ oplus:⊕ ominus:⊖ otimes:⊗ odot:⊙`);
const NAMES = new Set('sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan log ln lg exp max min sup inf lim limsup liminf det dim ker deg gcd arg Pr hom mod bmod'.split(' '));
/** Set the letters in them upright */
const UPRIGHT = new Set('mathrm textrm text textnormal textbf textit textsf texttt textsc emph mathsf mathtt operatorname operatornamewithlimits mbox hbox mathop'.split(' '));
const SLANTED = new Set('mathcal mathscr mathfrak mathit mathord mathbin mathrel mathstrut mathclap mathrlap mathllap smash boxed underline underbrace overbrace cancel'.split(' '));
const MARKS = { hat: '\u0302', widehat: '\u0302', tilde: '\u0303', widetilde: '\u0303', bar: '\u0304', overline: '\u0305', vec: '\u20d7', dot: '\u0307', ddot: '\u0308', mathring: '\u030a' };
const BOARD = { C: 'ℂ', E: '𝔼', H: 'ℍ', I: '𝕀', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', S: '𝕊', Z: 'ℤ', 1: '𝟙' };
const SILENT = new Set('left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr bigm Bigm limits nolimits displaystyle textstyle scriptstyle scriptscriptstyle rm bf it sf tt cal nonumber notag'.split(' '));
/** What is between the braces behind them is not read */
const DROPPED = new Set('tag label hspace vspace color phantom hphantom vphantom mathchoice end'.split(' '));
const SPACES = { ',': ' ', ';': ' ', ':': ' ', ' ': ' ', '!': '', '/': '', quad: '  ', qquad: '  ' };

const OWN = /\\(?:[a-zA-Z]+\*?|[\s\S])|\s+|[\s\S]/gu;
const wordsOf = (pieces) => pieces.map((piece) => (typeof piece === 'string' ? piece : piece.textContent)).join('');
const isRaised = (piece) => /^su[bp]$/.test(piece?.localName);
/** In brackets, unless it is one thing already: a number, a name, a letter with what hangs on it, or in brackets */
function held(pieces) {
  const rest = pieces.filter((piece) => piece !== '' && piece !== '√');
  const one = rest.slice(1).every((piece) => isRaised(piece) || piece === '′') || /^(?:[\d.]+|\p{L}{2,}|[([|‖⌊⌈][^()[\]|‖⌊⌋⌈⌉]*[)\]|‖⌋⌉])$/u.test(rest.every((piece) => typeof piece === 'string') ? wordsOf(rest) : '');
  return one ? pieces : ['(', ...pieces, ')'];
}

class Unknown extends Error {}

/** @param {string} tex @returns {(string|Element)[]} @throws {Unknown} for a command it does not know: then the source says more */
function read(tex) {
  const tokens = tex.match(OWN) || [];
  let at = 0;
  const skipSpace = () => { while (/^\s/.test(tokens[at] ?? '')) at += 1; };
  /** What a command or ^ applies to: {…} or the next sign. raw: its source, where that is a name or a length */
  function raw() {
    skipSpace();
    if (tokens[at] !== '{') { at += 1; return tokens[at - 1] ?? ''; }
    const from = at + 1;
    let depth = 0;
    do { if (tokens[at] === '{') depth += 1; else if (tokens[at] === '}') depth -= 1; at += 1; } while (depth && at < tokens.length);
    return tokens.slice(from, depth ? at : at - 1).join('');
  }
  const option = () => {
    skipSpace();
    if (tokens[at] !== '[') return '';
    const end = tokens.indexOf(']', at);
    if (end < 0) return '';
    const inside = tokens.slice(at + 1, end).join('');
    at = end + 1;
    return inside;
  };
  function argument(how) {
    skipSpace();
    if (tokens[at] === '{') { at += 1; return sequence(how, '}'); }
    return at < tokens.length ? one(how) : [];
  }
  function command(name, how) {
    if (SIGNS.has(name)) return [SIGNS.get(name)];
    if (BETWEEN.has(name)) {
      const above = name.startsWith('x') ? (option(), argument({ ...how, tight: true })) : [];
      return [how.tight ? BETWEEN.get(name) : ` ${BETWEEN.get(name)}`, ...(above.length ? [h('sup', {}, above)] : []), how.tight ? '' : ' '];
    }
    if (NAMES.has(name)) { skipSpace(); return [/^[a-zA-Z\\]/.test(tokens[at] ?? '') ? `${name} ` : name]; }
    if (/^(?:mathbf|boldsymbol|bm|pmb)$/.test(name)) return [h('b', {}, argument({ ...how, upright: how.upright || name === 'mathbf' }))];
    if (UPRIGHT.has(name)) return /^(?:text|emph|[mh]box)/.test(name) ? words(raw()) : argument({ ...how, upright: true });
    if (SLANTED.has(name)) return argument(how);
    if (name === 'mathbb') return [...raw()].map((letter) => BOARD[letter] ?? letter);
    if (name in MARKS) { const under = argument(how); return wordsOf(under).length === 1 ? [h('i', { text: wordsOf(under) + MARKS[name] })] : under; }
    if (/^[dtc]?frac$/.test(name)) return [...held(argument({ ...how, tight: true })), '/', ...held(argument({ ...how, tight: true }))];
    if (name === 'binom') return ['C(', ...argument(how), ', ', ...argument(how), ')'];
    if (name === 'sqrt') { const degree = option(); return [...(degree ? [h('sup', {}, read(degree))] : []), '√', ...held(argument({ ...how, tight: true }))]; }
    if (name === 'overset' || name === 'stackrel') { const above = argument({ ...how, tight: true }); return [...argument(how), h('sup', {}, above)]; }
    if (name === 'underset') { const below = argument({ ...how, tight: true }); return [...argument(how), h('sub', {}, below)]; }
    if (name === 'begin') { const kind = raw(); if (/^(?:array|tabular)/.test(kind)) { option(); raw(); } return []; }
    if (name === 'penalty') { while (/^[\d\s-]/.test(tokens[at] ?? '')) at += 1; return []; }
    if (SILENT.has(name)) { if (/^(?:left|right|middle)$/.test(name)) { skipSpace(); if (tokens[at] === '.') at += 1; } return []; }
    if (DROPPED.has(name)) { raw(); return []; }
    if (name in SPACES) return [SPACES[name]];
    if (name === '\\') { option(); return ['; ']; }
    if (name === '|') return ['‖'];
    if (/^[{}%#&$_]$/.test(name)) return [name];
    throw new Unknown(name);
  }
  /** One sign, one command with what belongs to it */
  function one(how) {
    const token = tokens[at];
    at += 1;
    if (/^\s/.test(token)) return [];
    if (token[0] === '\\') return command(token.slice(1).replace(/\*$/, ''), how);
    if (token === '{') return sequence(how, '}');
    if (token === '^' || token === '_') {
      const inside = argument({ ...how, tight: true });
      if (/^[′\s]+$/.test(wordsOf(inside))) return ['′'.repeat(wordsOf(inside).trim().length)];
      return inside.length ? [h(token === '^' ? 'sup' : 'sub', {}, inside)] : [];
    }
    if (token === '~') return [' '];
    if (token === '&') return [' '];
    if (token === '\'') return ['′'];
    if (token === '-') return sign('−', how);
    if (/[=<>+]/.test(token)) return sign(token, how);
    if (token === ',') return [how.tight ? ',' : ', '];
    return [/[a-z]/i.test(token) && !how.upright ? h('i', { text: token }) : token];
  }
  let before = '';
  /** “a − b”, but “−b” and “(−b)” */
  const sign = (char, how) => (how.tight || /[+−]/.test(char) && (!before.trim() || /[([{,;=<>|≤≥∈→·×/]\s*$/.test(before)) ? [char] : [` ${char} `]);
  function sequence(how, until) {
    const outer = before;
    const found = [];
    before = '';
    while (at < tokens.length && tokens[at] !== until) {
      const next = one(how);
      if (isRaised(found.at(-1)) && /^[∑∏∫∬∮⋃⋂]/u.test(found.findLast((piece) => !isRaised(piece))) && next[0] && !isRaised(next[0])) next.unshift('\u2009'); // the sum, and what is summed
      found.push(...next);
      before += wordsOf(next);
    }
    at += 1;
    before = outer;
    return found;
  }
  return sequence({ tight: false, upright: false });
}

/** \text{if $x$ is}: words, with perhaps a formula in them */
const words = (text) => mathRuns(text).flatMap((run) => (run.tex == null ? [run.text.replace(/\\([%#&$_{}])/g, '$1').replace(/~/g, ' ')] : read(run.tex)));

/** @param {string} tex @returns {(string|Element)[]|null} null: it cannot be written in a line */
export function texInLine(tex) {
  try {
    const pieces = read(tex);
    return wordsOf(pieces).trim() ? pieces : null;
  } catch (error) {
    if (error instanceof Unknown) return null;
    throw error;
  }
}

/** A line of text with its “$…$” written out, for an element @param {string} text @returns {(string|Element)[]} */
export const lineWithMath = (text) => mathRuns(text).map((run) => {
  const pieces = run.tex == null ? null : texInLine(run.tex);
  return pieces ? h('span', { class: 'tex' }, pieces) : run.text;
});
