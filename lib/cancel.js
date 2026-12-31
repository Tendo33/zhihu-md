/**
 * Stopping an export, a copy or a question half-way, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Whoever asked is told at once; the work behind it gives up at the next step and never writes anything.
 */

/** popup, page → background: { url } from an extension page; a web page can only stop what runs for its own tab */
export const CANCEL_EXPORT = 'cancelExport';
/** → page: { read } gives up the read that was asked for under that name */
export const STOP_READING = 'stopReading';

export const canceledError = () => Object.assign(new Error('canceled'), { code: 'canceled' });
export const isCanceled = (error) => error?.code === 'canceled';

/** Right before a step nobody would want after cancelling */
export const stopIfCanceled = (signal) => { if (signal?.aborted) throw canceledError(); };

/** The promise, unless the signal comes first */
export function orStopped(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const stop = () => reject(canceledError());
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

let count = 0;
/** Asks a page for its text; when the signal comes, the page is told to give up as well
 * @param {(message: object) => Promise<object>} send
 * @param {{ wait?: boolean }} [options] wait: the page may be writing already, so its own answer counts, also after the signal */
export function askToRead(send, message, signal, { wait = false } = {}) {
  if (!signal) return send(message);
  count += 1;
  const read = `${Date.now()}-${count}`;
  signal.addEventListener('abort', () => { Promise.resolve(send({ type: STOP_READING, action: STOP_READING, read })).catch(() => {}); }, { once: true });
  const answer = Promise.resolve(send({ ...message, read }));
  return wait ? answer : orStopped(answer, signal);
}

/** In the page: reads under way, by the name they were asked for under */
const reads = new Map();
export async function reading(name, work) {
  const stop = new AbortController();
  if (name) reads.set(name, stop);
  try { return await work(stop.signal); } finally { reads.delete(name); }
}
export const stopReading = (name) => reads.get(name)?.abort(canceledError());
