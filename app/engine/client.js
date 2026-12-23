// Page-side handle to the synthesis worker: one promise per request, with
// progress events and AbortSignal support. Requests run one at a time, because
// ORT sessions cannot run two inferences at once.

// A cancel is normally answered within one model step. Past this, the worker
// counts as stuck: a GPU call that never returns cannot be cancelled from inside.
const CANCEL_GRACE_MS = 3000;

export class EngineError extends Error {
  /** @param code 'aborted' | 'network' | 'http' | 'gpu-lost' | 'crashed' | 'failed' */
  constructor(code, message) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}

/**
 * @param onReset () => void, called after a stuck or broken worker was dropped.
 *                The next request starts a new one, which has no model loaded.
 */
export function createEngine({
  onReset = () => {},
  createWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
  cancelGraceMs = CANCEL_GRACE_MS
} = {}) {
  let worker = null;
  let hasAnswered = false; // false while a worker may not even have started
  let avoidWebgpu = false;
  let current = null; // { id, onProgress, resolve, reject }
  let turn = Promise.resolve();
  let nextId = 1;

  function ensureWorker() {
    if (worker) return worker;
    const started = createWorker();
    worker = started;
    hasAnswered = false;
    started.addEventListener('message', ({ data }) => {
      if (worker !== started) return;
      hasAnswered = true;
      if (data.type === 'gpu-lost') {
        avoidWebgpu = true;
        dropWorker(new EngineError('gpu-lost', data.message));
        return;
      }
      if (data.id !== current?.id) return;
      if (data.type === 'progress') current.onProgress(data.detail);
      else if (data.type === 'done') current.resolve(data.result);
      else current.reject(new EngineError(data.code, data.message));
    });
    started.addEventListener('error', (event) => {
      if (worker !== started) return;
      // A worker that never answered failed to start, which says nothing about WebGPU.
      if (hasAnswered) avoidWebgpu = true;
      dropWorker(new EngineError('crashed', event.message || 'The speech engine stopped.'));
    });
    if (avoidWebgpu) started.postMessage({ type: 'avoid-webgpu' });
    return started;
  }

  function dropWorker(error) {
    worker.terminate();
    worker = null;
    current?.reject(error);
    if (hasAnswered) onReset();
  }

  function perform(type, payload, { signal, onProgress = () => {} }) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new EngineError('aborted', 'Cancelled'));
        return;
      }
      const id = nextId++;
      const target = ensureWorker();
      let graceTimer = 0;
      const cancel = () => {
        target.postMessage({ id, type: 'cancel' });
        graceTimer = setTimeout(() => dropWorker(new EngineError('aborted', 'Cancelled')), cancelGraceMs);
      };
      const settle = (finish) => (value) => {
        clearTimeout(graceTimer);
        signal?.removeEventListener('abort', cancel);
        current = null;
        finish(value);
      };
      current = { id, onProgress, resolve: settle(resolve), reject: settle(reject) };
      signal?.addEventListener('abort', cancel, { once: true });
      target.postMessage({ id, type, payload });
    });
  }

  function send(type, payload = {}, options = {}) {
    const result = turn.then(() => perform(type, payload, options));
    turn = result.catch(() => {});
    return result;
  }

  return {
    status: () => send('status'),
    load: (options) => send('load', {}, options),
    synthesize: (request, options) => send('synthesize', request, options),
    forget: () => send('forget')
  };
}
