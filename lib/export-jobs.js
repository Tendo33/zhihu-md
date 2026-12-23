/**
 * Exports that outlive the popup, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The background runs every export and is the only writer. Progress and results go to chrome.storage.local,
 * one entry per page address, so a popup can be closed and opened again at any point.
 */

export const JOBS_KEY = 'exportJobs';
const MAX_JOBS = 20;
const HEARTBEAT_MS = 20000; // an extension API call this often keeps the service worker alive
const STALE_MS = 3 * HEARTBEAT_MS;

export const pageKey = (url) => String(url || '').split('#')[0];

/** state: 'running' | 'paused' | 'done' | 'failed'; a running job whose background died reads as failed / interrupted */
function current(job, now = Date.now()) {
  if (job?.state === 'running' && now - job.updatedAt > STALE_MS) {
    return { ...job, state: 'failed', finishedAt: job.finishedAt ?? job.updatedAt, error: { code: 'interrupted' } };
  }
  return job || null;
}

export async function readJob(url, area = chrome.storage.local) {
  const { [JOBS_KEY]: jobs = {} } = await area.get(JOBS_KEY);
  return current(jobs[pageKey(url)]);
}

/** Calls back with the job now and on every change. Returns a function that stops watching. */
export function watchJob(url, callback, storage = chrome.storage) {
  const key = pageKey(url);
  let last = '';
  const show = (job) => {
    if (!job) return;
    const text = JSON.stringify({ ...job, updatedAt: 0 });
    if (text === last) return;
    last = text;
    callback(current(job));
  };
  const onChanged = (changes, area) => {
    if (area === 'local' && changes[JOBS_KEY]) show(changes[JOBS_KEY].newValue?.[key]);
  };
  storage.onChanged.addListener(onChanged);
  readJob(url, storage.local).then((job) => job && show(job)).catch(() => {});
  return () => storage.onChanged.removeListener(onChanged);
}

/** Background side */
export function createJobRunner({ area = chrome.storage.local, now = Date.now, heartbeatMs = HEARTBEAT_MS } = {}) {
  let queue = Promise.resolve();
  const running = new Map();

  function change(key, edit) {
    queue = queue.then(async () => {
      const { [JOBS_KEY]: jobs = {} } = await area.get(JOBS_KEY);
      const next = edit(jobs[key]);
      if (next) jobs[key] = { ...next, updatedAt: now() };
      else delete jobs[key];
      const kept = Object.entries(jobs).sort(([, a], [, b]) => b.updatedAt - a.updatedAt).slice(0, MAX_JOBS);
      await area.set({ [JOBS_KEY]: Object.fromEntries(kept) });
    }).catch(() => {}); // losing a status update must not fail the export itself
    return queue;
  }

  /**
   * @param {string} url page the export belongs to
   * @param {object} info shown while it runs: { action, title, … }
   * @param {(progress: (patch: object) => Promise<void>) => Promise<object>} work resolves to the result, or to { paused: true, … } when it can be continued
   * @returns the finished job; never rejects. A second start for the same page joins the first.
   */
  function run(url, info, work) {
    const key = pageKey(url);
    if (running.has(key)) return running.get(key);
    const promise = (async () => {
      await change(key, () => ({ ...info, url: key, state: 'running', startedAt: now() }));
      const beat = setInterval(() => change(key, (job) => job), heartbeatMs);
      beat?.unref?.();
      let end;
      try {
        end = { state: 'done', result: await work((patch) => change(key, (job) => job && { ...job, ...patch })) };
        if (end.result?.paused) end = { state: 'paused', result: end.result };
      } catch (error) {
        end = { state: 'failed', error: { code: error?.code || 'failed', message: String(error?.message || error).slice(0, 300), ...error?.details } };
      }
      clearInterval(beat);
      running.delete(key);
      let finished = null;
      await change(key, (job) => (finished = { ...info, ...job, ...end, finishedAt: now() }));
      return finished || { ...info, ...end };
    })();
    running.set(key, promise);
    return promise;
  }

  return { run, read: (url) => readJob(url, area), isRunning: (url) => running.has(pageKey(url)), clear: (url) => change(pageKey(url), () => null) };
}
