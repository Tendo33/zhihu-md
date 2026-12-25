/**
 * fetch with a time limit, so a site that accepts the connection and never answers cannot leave an export waiting forever.
 * The wait for the first byte is short; a response that has started gets longer, because a large paper on a slow line is still arriving.
 */
const RESPONSE_MS = 25000; // Chrome stops a background worker whose fetch has no response after 30 s
const BODY_MS = 120000;

/**
 * @param {string} url
 * @param {RequestInit} [init]
 * @param {{ fetchImpl?: typeof fetch, responseMs?: number, bodyMs?: number }} [options]
 */
export async function fetchWithTimeout(url, init = {}, { fetchImpl = (...args) => fetch(...args), responseMs = RESPONSE_MS, bodyMs = BODY_MS } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort(new Error(`No answer in time from ${url}`));
  let timer = setTimeout(abort, responseMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    clearTimeout(timer);
    timer = setTimeout(abort, bodyMs);
    timer?.unref?.(); // Node: do not keep the process alive for it
    return response;
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}
