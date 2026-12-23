import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MODEL_FILES, segmentsOf, totalBytes } from '../app/domain/model-files.js';
import { createModelStore } from '../app/engine/model-store.js';

const BASE = 'https://models.test';
const FILES = [{ path: 'a.json', bytes: 7 }, { path: 'big.onnx', bytes: 25 }];
const CONTENT = {
  'a.json': new TextEncoder().encode('{"a":1}'),
  'big.onnx': Uint8Array.from({ length: 25 }, (_, i) => i)
};

function fakeCache({ failPut = false } = {}) {
  const entries = new Map();
  return {
    entries,
    keys: async () => [...entries.keys()].map((url) => ({ url })),
    match: async (key) => entries.get(key.url ?? key)?.clone(),
    put: async (key, response) => {
      if (failPut) throw new DOMException('full', 'QuotaExceededError');
      entries.set(key, response);
    },
    delete: async (key) => entries.delete(key.url ?? key)
  };
}

function fakeServer(respond = null) {
  const requests = [];
  const fetch = async (url, { headers }) => {
    const path = url.slice(BASE.length + 1);
    requests.push(`${path} ${headers.Range ?? 'all'}`);
    const override = respond?.(requests.length, path);
    if (override instanceof Error) throw override;
    if (override) return override;
    const range = /bytes=(\d+)-(\d+)/.exec(headers.Range ?? '');
    return range
      ? new Response(CONTENT[path].slice(+range[1], +range[2] + 1), { status: 206 })
      : new Response(CONTENT[path]);
  };
  return { fetch, requests };
}

const open = (options) => createModelStore({
  baseUrl: BASE, files: FILES, segmentBytes: 10, retryDelays: [0, 0], ...options
});

test('segments cover every byte of a file exactly once', () => {
  for (const file of MODEL_FILES) {
    const segments = segmentsOf(file);
    assert.equal(segments[0].start, 0);
    assert.equal(segments.at(-1).end, file.bytes);
    segments.slice(1).forEach((segment, i) => assert.equal(segment.start, segments[i].end));
  }
  assert.equal(totalBytes(MODEL_FILES), 400110466);
});

test('downloads once, then reads from the cache without the network', async () => {
  const cache = fakeCache();
  const { fetch, requests } = fakeServer();
  const store = open({ cache, fetch });
  assert.equal((await store.status()).savedBytes, 0);

  const progress = [];
  await store.download({ onProgress: (saved, total) => progress.push([saved, total]) });
  assert.deepEqual(requests, ['a.json all', 'big.onnx bytes=0-9', 'big.onnx bytes=10-19', 'big.onnx bytes=20-24']);
  assert.deepEqual(progress.at(-1), [32, 32]);
  assert.ok(progress.every(([saved], i) => i === 0 || saved >= progress[i - 1][0]));

  const reopened = open({ cache, fetch: () => assert.fail('must not fetch again') });
  await reopened.download();
  assert.deepEqual(await reopened.status(), { complete: true, savedBytes: 32, totalBytes: 32, persisted: true });
  assert.deepEqual(await reopened.readBytes('big.onnx'), CONTENT['big.onnx']);
  assert.deepEqual(await reopened.readJson('a.json'), { a: 1 });
});

test('an interrupted download continues with the missing segments only', async () => {
  const cache = fakeCache();
  const broken = fakeServer((n) => (n >= 3 ? new TypeError('Failed to fetch') : null));
  await assert.rejects(open({ cache, fetch: broken.fetch }).download(), { code: 'network' });
  assert.equal(broken.requests.length, 5, 'two good requests, then one try and two retries');

  const { fetch, requests } = fakeServer();
  const store = open({ cache, fetch });
  assert.equal((await store.status()).savedBytes, 17);
  await store.download();
  assert.deepEqual(requests, ['big.onnx bytes=10-19', 'big.onnx bytes=20-24']);
});

test('a short hiccup is retried without the visitor noticing', async () => {
  const { fetch } = fakeServer((n) => (n === 2 ? new Response('', { status: 503 }) : null));
  const store = open({ cache: fakeCache(), fetch });
  await store.download();
  assert.equal((await store.status()).complete, true);
});

test('a missing file fails at once instead of being retried', async () => {
  const { fetch, requests } = fakeServer(() => new Response('', { status: 404 }));
  await assert.rejects(open({ cache: fakeCache(), fetch }).download(), { code: 'http', message: 'HTTP 404' });
  assert.equal(requests.length, 1);
});

test('a truncated or oversized response is never saved', async () => {
  for (const body of ['{"a"', '{"a":1}extra']) {
    const cache = fakeCache();
    const { fetch } = fakeServer(() => new Response(body));
    await assert.rejects(open({ cache, fetch }).download());
    assert.equal(cache.entries.size, 0);
  }
});

test('cancel stops between segments and keeps what is finished', async () => {
  const cache = fakeCache();
  const controller = new AbortController();
  const { fetch, requests } = fakeServer((n) => { if (n === 2) controller.abort(); return null; });
  await assert.rejects(open({ cache, fetch }).download({ signal: controller.signal }), { name: 'AbortError' });
  assert.equal(requests.length, 2);
  assert.equal((await open({ cache, fetch }).status()).savedBytes, 17);
});

test('a server that goes silent counts as a dropped connection', async () => {
  const fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
  const store = open({ cache: fakeCache(), fetch, stallTimeout: 5, retryDelays: [] });
  await assert.rejects(store.download(), { code: 'network' });
});

test('without storage the model still works for this visit', async () => {
  for (const cache of [null, fakeCache({ failPut: true })]) {
    const store = open({ cache, fetch: fakeServer().fetch });
    await store.download();
    assert.deepEqual(await store.status(), { complete: true, savedBytes: 32, totalBytes: 32, persisted: false });
    assert.deepEqual(await store.readBytes('big.onnx'), CONTENT['big.onnx']);
    await store.clear();
    assert.equal((await store.status()).savedBytes, 0);
  }
});
