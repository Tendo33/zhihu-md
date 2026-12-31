/**
 * How long something will still take, said only when it can be known: from steps that come at a steady pace.
 * An estimate that jumps about is worse than none, so a pace that changes, or that stops, takes it back.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */
const TEXT = {
  zh: { few: '约还要几秒', seconds: '约还要 {n} 秒', minutes: '约还要 {n} 分钟' },
  en: { few: 'Under 10 s left', seconds: 'About {n} s left', minutes: 'About {n} min left' },
};
const LEAST_SEEN_MS = 2000;
const LEAST_DONE = 0.08;
const LEAST_STEPS = 4;
/** Not worth saying for less than this; once said, it stays until the end */
const LEAST_LEFT_MS = 5000;
const STEADY = 1.8; // how much faster or slower the later half may be than the whole

/** @param {{ at: number, value: number }[]} steps @returns {number|null} milliseconds from `now`, or null when nobody can tell */
export function timeLeft(steps, now) {
  const first = steps[0];
  const last = steps.at(-1);
  if (steps.length < LEAST_STEPS || last.at - first.at < LEAST_SEEN_MS || last.value - first.value < LEAST_DONE) return null;
  const middle = steps.findLast((step) => step.at <= (first.at + last.at) / 2) || first;
  const pace = (from) => (last.value - from.value) / (last.at - from.at);
  const [whole, late] = [pace(first), pace(middle)];
  if (Math.max(whole, late) > STEADY * Math.min(whole, late)) return null;
  const silent = now - last.at;
  if (silent > Math.max(3000, (3 * (last.at - first.at)) / (steps.length - 1))) return null;
  return Math.max(0, (2 * (1 - last.value)) / (whole + late) - silent);
}

/** Steps of five seconds, then whole minutes: nobody waits by the second */
export function timeLeftText(ms, lang) {
  const t = /^zh/i.test(lang) ? TEXT.zh : TEXT.en;
  const seconds = ms / 1000;
  if (seconds <= 8) return t.few;
  if (seconds <= 57.5) return t.seconds.replace('{n}', String(Math.max(10, 5 * Math.round(seconds / 5))));
  return t.minutes.replace('{n}', String(Math.max(1, Math.round(seconds / 60))));
}

/**
 * Follows one thing at a time and says when the words change.
 * @param {{ lang: () => string, onChange: (text: string) => void, now?: () => number }} o
 */
export function createTimeLeft({ lang, onChange, now = () => Date.now() }) {
  let steps = [];
  let text = '';
  let said = Infinity;
  let timer = null;
  function put(next) {
    if (next === text) return;
    text = next;
    onChange(text);
  }
  function look() {
    const left = timeLeft(steps, now());
    if (left == null) { said = Infinity; put(''); return; }
    if (!text && left < LEAST_LEFT_MS) return;
    if (text && left > said && left < 1.4 * said) return; // a little longer than was said is not worth a change
    said = left;
    put(timeLeftText(left, lang()));
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    steps = [];
    said = Infinity;
    put('');
  }
  return {
    get text() { return text; },
    /** @param {number|null|undefined} value 0 to 1; without one, or when something of unknown length comes after it (`rest`), nothing is said */
    see(value, { rest = false } = {}) {
      if (typeof value !== 'number' || rest) { stop(); return; }
      const last = steps.at(-1);
      if (last && value < last.value) steps = []; // the next stage begins
      if (!steps.length || value > last.value) steps.push({ at: now(), value });
      timer ??= setInterval(look, 1000);
      look();
    },
    stop,
  };
}
