/**
 * Exports that outlive the popup, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * The background runs every export and is the only writer. Progress and results go to chrome.storage.local,
 * one entry per page address, so a popup can be closed and opened again at any point.
 */
import { canceledError, orStopped, stopIfCanceled } from './cancel.js';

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
   * @param {(progress: (patch: object) => Promise<void>, control: { signal: AbortSignal, commit: () => void }) => Promise<object>} work
   *   control.commit() comes right before anything is written: it throws when the export was cancelled, and from then on it cannot be. Resolves to the result, or to { paused: true, … } when it can be continued
   * @param {number} [tab] the tab it reads, see cancel()
   * @returns the finished job; never rejects. A second start for the same page joins the first.
   */
  function run(url, info, work, tab = null) {
    const key = pageKey(url);
    if (running.has(key)) return running.get(key).promise;
    const stop = new AbortController();
    const { signal } = stop;
    const entry = { tab, stop, final: false };
    // what a cancelled export still reports belongs to nobody: the page may already be exporting again
    const progress = (patch) => (signal.aborted ? queue : change(key, (job) => job && { ...job, ...patch }));
    const commit = () => {
      stopIfCanceled(signal);
      if (entry.final) return;
      entry.final = true;
      progress({ final: true });
    };
    const promise = (async () => {
      await change(key, () => ({ ...info, url: key, state: 'running', startedAt: now() }));
      const beat = setInterval(() => change(key, (job) => job), heartbeatMs);
      beat?.unref?.();
      let end;
      try {
        stopIfCanceled(signal);
        end = { state: 'done', result: await orStopped(Promise.resolve(work(progress, { signal, commit })), signal) };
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
    running.set(key, Object.assign(entry, { promise }));
    return promise;
  }

  /**
   * Stops an export: it ends at once as failed / canceled, and nothing is saved.
   * @param {{ url?: string, tab?: number }} which
   * @returns {boolean} false when there is none, or it is already being written
   */
  function cancel({ url, tab }) {
    const entry = url ? running.get(pageKey(url)) : [...running.values()].find((x) => x.tab != null && x.tab === tab);
    if (!entry || entry.final) return false;
    entry.stop.abort(canceledError());
    return true;
  }

  return { run, cancel, read: (url) => readJob(url, area), isRunning: (url) => running.has(pageKey(url)), clear: (url) => change(pageKey(url), () => null) };
}
