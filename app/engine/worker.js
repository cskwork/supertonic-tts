// Runs the model off the main thread, so the page stays responsive and any
// step can be cancelled. Protocol: { id, type, payload } in, and
// { id, type: 'progress' | 'done' | 'error', ... } out. The page sends one
// request at a time. Without an id: 'avoid-webgpu' in, 'gpu-lost' out.

import * as ort from 'onnxruntime-web';
import { configureOrt, createStyle, createTextToSpeech, writeWavFile } from '../helper.js';
import { waveformPeaks } from '../domain/clips.js';
import { MODEL_CDN_BASE, MODEL_REVISION, voiceStylePath } from '../domain/model-files.js';
import { createModelStore } from './model-store.js';

configureOrt(ort);

// Production fetches from the Hugging Face CDN because static hosts cap files
// at 100 MB. Development uses the local copy in ./assets.
const MODEL_BASE = new URL(
  import.meta.env.VITE_MODEL_BASE || (import.meta.env.PROD ? MODEL_CDN_BASE : '/assets'),
  self.location.origin
).href;

const CACHE_PREFIX = 'supertonic-model-';
const CACHE_NAME = CACHE_PREFIX + MODEL_REVISION.slice(0, 12);

async function openModelCache() {
  try {
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) await caches.delete(name);
    }
    return await caches.open(CACHE_NAME);
  } catch {
    return null; // storage blocked: the model lives in memory for this visit
  }
}

const storeReady = openModelCache().then((cache) => createModelStore({ baseUrl: MODEL_BASE, cache }));

let engine = null; // { tts, backend, sessions }
let webgpuFailed = false;
let webgpuInUse = false;
const watchedDevices = new WeakSet();
const styles = new Map();

async function openEngine(backend, onLoad) {
  const store = await storeReady;
  const sessions = [];
  webgpuInUse = backend === 'webgpu';
  try {
    const tts = await createTextToSpeech({
      cfgs: await store.readJson('onnx/tts.json'),
      indexer: await store.readJson('onnx/unicode_indexer.json'),
      openSession: async (fileName) => {
        const session = await ort.InferenceSession.create(await store.readBytes(`onnx/${fileName}`), {
          executionProviders: [backend],
          graphOptimizationLevel: 'all'
        });
        sessions.push(session);
        if (webgpuInUse) watchDevice(await ort.env.webgpu.device);
        return session;
      },
      onLoad
    });
    return { tts, backend, sessions };
  } catch (error) {
    await release(sessions);
    throw error;
  }
}

/**
 * ORT calls never settle once the GPU device is gone (driver reset, sleep), so
 * nothing here can recover. Tell the page, which replaces this worker.
 */
function watchDevice(device) {
  if (!device || watchedDevices.has(device)) return;
  watchedDevices.add(device);
  device.lost.then(({ message }) => {
    if (webgpuInUse) self.postMessage({ type: 'gpu-lost', message });
  });
}

async function release(sessions) {
  webgpuInUse = false;
  await Promise.allSettled(sessions.map((session) => session.release()));
}

async function releaseEngine() {
  const released = engine;
  engine = null;
  styles.clear();
  if (released) await release(released.sessions);
}

/** What is saved, and which backend holds a loaded model (null when none does). */
async function status() {
  return { backend: engine?.backend ?? null, ...(await (await storeReady).status()) };
}

async function load(_payload, { signal, progress }) {
  const store = await storeReady;
  if (!engine) {
    await store.download({
      signal,
      onProgress: atMostEvery(100, (savedBytes, totalBytes) =>
        progress({ phase: 'download', savedBytes, totalBytes }))
    });
    const onLoad = async () => {
      progress({ phase: 'prepare' });
      await yieldToMessages();
      signal.throwIfAborted();
    };
    if (self.navigator.gpu && !webgpuFailed) {
      try {
        engine = await openEngine('webgpu', onLoad);
      } catch (error) {
        signal.throwIfAborted();
        console.warn('WebGPU unavailable, falling back to WebAssembly.', error);
        webgpuFailed = true;
      }
    }
    engine ??= await openEngine('wasm', onLoad);
  }
  return status();
}

async function synthesize({ text, lang, voiceId, steps, speed, silence }, context) {
  const { signal, progress } = context;
  // The engine may have been dropped since the page loaded it.
  if (!engine) await load({}, context);
  const store = await storeReady;
  if (!styles.has(voiceId)) {
    styles.set(voiceId, createStyle(await store.readJson(voiceStylePath(voiceId))));
  }
  const { tts, backend } = engine;
  const startedAt = performance.now();
  try {
    const { wav, duration } = await tts.call(
      text, lang, styles.get(voiceId), steps, speed, silence,
      async (step, total, chunk, chunks) => {
        progress({ phase: 'generate', step, steps: total, chunk, chunks });
        await yieldToMessages();
        signal.throwIfAborted();
      }
    );
    return {
      wav: writeWavFile(wav, tts.sampleRate),
      peaks: waveformPeaks(wav),
      durationSec: duration[0],
      elapsedSec: (performance.now() - startedAt) / 1000,
      unsupported: tts.textProcessor.unsupportedCharacters(text, lang)
    };
  } catch (error) {
    signal.throwIfAborted();
    // The sessions may be unusable after a failed run. The next try rebuilds
    // them, on WebAssembly if WebGPU was the one that failed.
    if (backend === 'webgpu') webgpuFailed = true;
    await releaseEngine();
    throw error;
  }
}

async function forget() {
  await releaseEngine();
  const store = await storeReady;
  await store.clear();
  return status();
}

const handlers = {
  status,
  load,
  synthesize,
  forget
};

/** Network chunks arrive thousands of times; the page only needs a few a second. */
function atMostEvery(ms, report) {
  let last = -Infinity;
  return (...args) => {
    if (performance.now() - last < ms) return;
    last = performance.now();
    report(...args);
  };
}

/** Let a queued cancel message in. WebAssembly runs never yield on their own. */
function yieldToMessages() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const running = new Map();

async function run({ id, type, payload }) {
  const { signal } = running.get(id);
  try {
    signal.throwIfAborted();
    const result = await handlers[type](payload, {
      signal,
      progress: (detail) => self.postMessage({ id, type: 'progress', detail })
    });
    self.postMessage({ id, type: 'done', result }, result.wav ? [result.wav] : []);
  } catch (error) {
    self.postMessage({
      id,
      type: 'error',
      code: signal.aborted ? 'aborted' : error.code ?? 'failed',
      message: String(error?.message ?? error)
    });
  } finally {
    running.delete(id);
  }
}

self.addEventListener('message', ({ data }) => {
  if (data.type === 'cancel') {
    running.get(data.id)?.abort();
    return;
  }
  if (data.type === 'avoid-webgpu') {
    webgpuFailed = true;
    return;
  }
  running.set(data.id, new AbortController());
  run(data);
});
