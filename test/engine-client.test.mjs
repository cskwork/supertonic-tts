import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEngine } from '../app/engine/client.js';

/** Stands in for the worker: records messages, and answers only when told to. */
class FakeWorker extends EventTarget {
  received = [];
  terminated = false;
  postMessage(message) { this.received.push(message); }
  terminate() { this.terminated = true; }
  say(data) { this.dispatchEvent(Object.assign(new Event('message'), { data })); }
  crash(message) { this.dispatchEvent(Object.assign(new Event('error'), { message })); }
  last() { return this.received.at(-1); }
  finish(result) { this.say({ id: this.last().id, type: 'done', result }); }
}

function setup() {
  const workers = [];
  const calls = { resets: 0 };
  const engine = createEngine({
    cancelGraceMs: 20,
    onReset: () => { calls.resets += 1; },
    createWorker: () => {
      workers.push(new FakeWorker());
      return workers.at(-1);
    }
  });
  return { engine, workers, calls };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const failsWith = (code) => (error) => error.code === code;

test('requests take turns and get their own answers', async () => {
  const { engine, workers } = setup();
  const seen = [];
  const first = engine.synthesize({ text: 'a' }, { onProgress: (detail) => seen.push(detail) });
  const second = engine.status();
  await tick();
  assert.equal(workers[0].received.length, 1);
  workers[0].say({ id: 1, type: 'progress', detail: 'half' });
  workers[0].finish('wav');
  assert.equal(await first, 'wav');
  await tick();
  workers[0].finish('saved');
  assert.equal(await second, 'saved');
  assert.deepEqual(seen, ['half']);
});

test('a cancel the worker answers keeps the worker and its model', async () => {
  const { engine, workers, calls } = setup();
  const controller = new AbortController();
  const request = engine.synthesize({}, { signal: controller.signal });
  await tick();
  controller.abort();
  assert.equal(workers[0].last().type, 'cancel');
  workers[0].say({ id: 1, type: 'error', code: 'aborted', message: '' });
  await assert.rejects(request, failsWith('aborted'));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(workers[0].terminated, false);
  assert.equal(calls.resets, 0);
});

test('a stuck worker is replaced after a cancel, and waiting requests still run', async () => {
  const { engine, workers, calls } = setup();
  const controller = new AbortController();
  const status = engine.status();
  await tick();
  workers[0].finish({});
  await status;

  const stuck = engine.synthesize({}, { signal: controller.signal });
  const waiting = engine.load();
  await tick();
  controller.abort();
  await assert.rejects(stuck, failsWith('aborted'));
  assert.equal(workers[0].terminated, true);
  assert.equal(calls.resets, 1);
  await tick();
  // A slow step is no proof against WebGPU, so the new worker may use it.
  assert.deepEqual(workers[1].received.map(({ type }) => type), ['load']);
  workers[1].finish('loaded');
  assert.equal(await waiting, 'loaded');
});

test('losing the GPU fails the running request at once and moves on to WebAssembly', async () => {
  const { engine, workers, calls } = setup();
  const request = engine.synthesize({});
  await tick();
  workers[0].say({ type: 'gpu-lost', message: 'reset' });
  await assert.rejects(request, failsWith('gpu-lost'));
  assert.equal(workers[0].terminated, true);
  assert.equal(calls.resets, 1);

  engine.load();
  await tick();
  assert.deepEqual(workers[1].received.map(({ type }) => type), ['avoid-webgpu', 'load']);
});

test('losing the GPU while idle is reported and the next request works', async () => {
  const { engine, workers, calls } = setup();
  const load = engine.load();
  await tick();
  workers[0].finish('gpu');
  await load;
  workers[0].say({ type: 'gpu-lost', message: '' });
  assert.equal(calls.resets, 1);
  const next = engine.load();
  await tick();
  workers[1].finish('wasm');
  assert.equal(await next, 'wasm');
});

test('a crash moves to WebAssembly, but a worker that never started does not loop', async () => {
  const { engine, workers, calls } = setup();
  const first = engine.status();
  await tick();
  workers[0].crash('script not found');
  await assert.rejects(first, failsWith('crashed'));
  assert.equal(calls.resets, 0);

  const second = engine.load();
  await tick();
  assert.deepEqual(workers[1].received.map(({ type }) => type), ['load']);
  workers[1].say({ id: workers[1].last().id, type: 'progress', detail: {} });
  workers[1].crash('out of memory');
  await assert.rejects(second, failsWith('crashed'));
  assert.equal(calls.resets, 1);
  engine.load();
  await tick();
  assert.equal(workers[2].received[0].type, 'avoid-webgpu');
});
