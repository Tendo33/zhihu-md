/**
 * 下载知乎图床的图片：去重、限并发、单张超时、失败重试一次。
 * 结果和传入的 images 一一对应：{ ok, data, contentType } / { ok: false } / { ok: false, kept: true }（不在白名单）。
 */
import { createLogger } from '../lib/logger.js';
import { normalizeImageUrl } from '../lib/image-pack.js';

const Logger = createLogger('[Zhihu-MD Images]');
const CONCURRENCY = 6;
const TIMEOUT_MS = 15000;

async function fetchImage(url, limits) {
  const signals = [AbortSignal.timeout(TIMEOUT_MS), ...limits];
  // 审查 P3（release-polish-2 ①）：不跟随重定向，避免 zhimg 30x 跳到白名单外的主机
  const response = await fetch(url, { redirect: 'error', signal: anySignal(signals) });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { final: response.status >= 400 && response.status < 500 });
  const blob = await response.blob();
  return { ok: true, data: new Uint8Array(await blob.arrayBuffer()), contentType: response.headers?.get?.('content-type') || blob.type };
}

/** AbortSignal.any 从 Chrome 116 起才有 */
function anySignal(signals) {
  if (signals.length === 1) return signals[0];
  if (AbortSignal.any) return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) signal.addEventListener('abort', () => controller.abort(), { once: true });
  return controller.signal;
}

/**
 * @param {{ url: string }[]} images
 * @param {{ deadlineMs?: number, signal?: AbortSignal, onProgress?: (done: number, total: number) => void }} [options]
 *   deadlineMs：整批的时限，到点后没下完的按失败处理
 */
export async function downloadImages(images, { deadlineMs = 0, signal, onProgress = () => {} } = {}) {
  if (!Array.isArray(images) || images.length === 0) return [];
  const out = new Array(images.length);
  const indicesByUrl = new Map();
  images.forEach((image, i) => {
    const url = normalizeImageUrl(image.url);
    if (!url) out[i] = { ok: false, kept: true }; // 不在白名单：不下载，保留在线链接，不算失败
    else if (indicesByUrl.has(url)) indicesByUrl.get(url).push(i);
    else indicesByUrl.set(url, [i]);
  });

  const jobs = [...indicesByUrl];
  const limits = [deadlineMs && AbortSignal.timeout(deadlineMs), signal].filter(Boolean);
  const over = () => limits.some((x) => x.aborted);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < jobs.length && !signal?.aborted) {
      const [url, indices] = jobs[next++];
      let result = { ok: false };
      for (let attempt = 0; attempt < 2 && !result.ok && !over(); attempt += 1) {
        try {
          result = await fetchImage(url, limits);
        } catch (error) {
          if (signal?.aborted) break;
          Logger.warn(`图片下载失败（第 ${attempt + 1} 次）`, error?.message);
          if (error?.final) break;
        }
      }
      for (const i of indices) out[i] = result;
      done += 1;
      onProgress(done, jobs.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  return out;
}
