// Downloads the model once and keeps it in Cache Storage, segment by segment.
// `fetch` and `cache` are passed in, so the rules here run in plain Node tests.

import { MODEL_FILES, segmentsOf, totalBytes } from '../domain/model-files.js';

const RETRY_DELAYS_MS = [1000, 3000];
const STALL_TIMEOUT_MS = 30_000;

export class ModelDownloadError extends Error {
  /** @param code 'network' | 'http' */
  constructor(code, message) {
    super(message);
    this.name = 'ModelDownloadError';
    this.code = code;
  }
}

export function createModelStore({
  baseUrl,
  cache = null,
  fetch = globalThis.fetch,
  files = MODEL_FILES,
  segmentBytes,
  retryDelays = RETRY_DELAYS_MS,
  stallTimeout = STALL_TIMEOUT_MS
}) {
  // Holds segments the browser refused to store (private mode, full disk).
  const memory = new Map();
  const segments = files.flatMap((file) => segmentsOf(file, segmentBytes));
  const total = totalBytes(files);

  const urlOf = (segment) => `${baseUrl}/${segment.path}`;
  const keyOf = (segment) => `${urlOf(segment)}?bytes=${segment.start}-${segment.end}`;

  async function savedKeys() {
    const keys = new Set(memory.keys());
    if (cache) for (const request of await cache.keys()) keys.add(request.url);
    return keys;
  }

  async function missingSegments() {
    const saved = await savedKeys();
    return segments.filter((segment) => !saved.has(keyOf(segment)));
  }

  async function status() {
    const missing = await missingSegments();
    const missingBytes = missing.reduce((sum, segment) => sum + segment.bytes, 0);
    return {
      complete: missing.length === 0,
      savedBytes: total - missingBytes,
      totalBytes: total,
      persisted: memory.size === 0
    };
  }

  async function save(segment, bytes) {
    if (cache) {
      try {
        await cache.put(keyOf(segment), new Response(bytes));
        return;
      } catch {
        /* quota exceeded: keep this segment for the current visit only */
      }
    }
    memory.set(keyOf(segment), bytes);
  }

  async function fetchSegment(segment, signal, onBytes) {
    const attempt = new AbortController();
    const cancel = () => attempt.abort();
    signal?.addEventListener('abort', cancel);
    let stallTimer = setTimeout(cancel, stallTimeout);
    try {
      signal?.throwIfAborted();
      const response = await fetch(urlOf(segment), {
        headers: segment.whole ? {} : { Range: `bytes=${segment.start}-${segment.end - 1}` },
        // Cache Storage is the only copy; without this the HTTP cache keeps a second one.
        cache: 'no-store',
        signal: attempt.signal
      });
      if (!response.ok) throw new ModelDownloadError('http', `HTTP ${response.status}`);
      if (!segment.whole && response.status !== 206) {
        throw new ModelDownloadError('http', 'The model server does not support partial downloads.');
      }

      const bytes = new Uint8Array(segment.bytes);
      let received = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (received + value.byteLength > segment.bytes) {
          throw new ModelDownloadError('http', `Unexpected size for ${segment.path}`);
        }
        bytes.set(value, received);
        received += value.byteLength;
        onBytes(received);
        clearTimeout(stallTimer);
        stallTimer = setTimeout(cancel, stallTimeout);
      }
      if (received !== segment.bytes) {
        throw new ModelDownloadError('network', `Incomplete response for ${segment.path}`);
      }
      return bytes;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof ModelDownloadError) throw error;
      // fetch reports every connection problem, and our stall abort, this way.
      throw new ModelDownloadError('network', error.message);
    } finally {
      clearTimeout(stallTimer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  async function fetchWithRetry(segment, signal, onBytes) {
    for (let tries = 0; ; tries++) {
      try {
        return await fetchSegment(segment, signal, onBytes);
      } catch (error) {
        const retryable = error instanceof ModelDownloadError && !/HTTP 4(?!29)/.test(error.message);
        if (!retryable || tries >= retryDelays.length) throw error;
        await wait(retryDelays[tries], signal);
      }
    }
  }

  /** Fetch whatever is missing. Finished segments survive a cancel or failure. */
  async function download({ signal, onProgress = () => {} } = {}) {
    const missing = await missingSegments();
    let saved = total - missing.reduce((sum, segment) => sum + segment.bytes, 0);
    onProgress(saved, total);
    for (const segment of missing) {
      const bytes = await fetchWithRetry(segment, signal, (received) => onProgress(saved + received, total));
      await save(segment, bytes);
      saved += segment.bytes;
      onProgress(saved, total);
    }
  }

  async function readBytes(path) {
    const parts = segments.filter((segment) => segment.path === path);
    const bytes = new Uint8Array(parts.at(-1).end);
    for (const segment of parts) {
      const key = keyOf(segment);
      const part = memory.get(key)
        ?? new Uint8Array(await (await cache.match(key)).arrayBuffer());
      bytes.set(part, segment.start);
    }
    return bytes;
  }

  async function readJson(path) {
    return JSON.parse(new TextDecoder().decode(await readBytes(path)));
  }

  async function clear() {
    memory.clear();
    if (cache) await Promise.all((await cache.keys()).map((request) => cache.delete(request)));
  }

  return { status, download, readBytes, readJson, clear };
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
