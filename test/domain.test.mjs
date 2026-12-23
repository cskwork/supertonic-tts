import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipFileName, formatClock, formatMegabytes, waveformPath, waveformPeaks } from '../app/domain/clips.js';
import { parseDraft } from '../app/domain/draft.js';
import { describeAction, secondsLeft, synthesisFraction } from '../app/domain/progress.js';

test('waveform peaks follow loudness and survive silence and very short audio', () => {
  assert.deepEqual(waveformPeaks(new Float32Array([0, 0.1, -0.5, 0.2]), 2), [0.2, 1]);
  assert.deepEqual(waveformPeaks(new Float32Array(8), 4), [0, 0, 0, 0]);
  assert.deepEqual(waveformPeaks(new Float32Array(0), 2), [0, 0]);
  assert.equal(waveformPeaks(new Float32Array([1]), 3).length, 3);
  assert.equal(waveformPath([0, 1]), 'M0.5 47.0V53.0M1.5 4.0V96.0');
});

test('clip labels', () => {
  const createdAt = new Date(2026, 0, 2, 3, 4, 5).getTime();
  assert.equal(clipFileName({ lang: 'ko', voiceId: 'F1', createdAt }), 'supertonic-ko-F1-20260102-030405.wav');
  assert.deepEqual([0, 61.9, 3725, NaN].map(formatClock), ['0:00', '1:01', '1:02:05', '0:00']);
  assert.deepEqual([0, 1.5 * 1024 ** 2, 400110286].map(formatMegabytes), ['0', '1.5', '382']);
});

test('a damaged draft falls back field by field', () => {
  const defaults = { text: null, lang: 'ko', voiceId: 'F1', steps: 8, speed: 1.05 };
  for (const raw of [null, '', '{', '[]', '7', 'null', '{"lang":"zh","voiceId":"X","steps":"a","text":5}']) {
    assert.deepEqual(parseDraft(raw), defaults, String(raw));
  }
  assert.deepEqual(parseDraft('{"text":"","lang":"es","voiceId":"M2","steps":99,"speed":0.1}'),
    { text: '', lang: 'es', voiceId: 'M2', steps: 16, speed: 0.7 });
});

test('time left appears only once the pace is known', () => {
  assert.equal(secondsLeft(500, 0.5), null);
  assert.equal(secondsLeft(10_000, 0.01), null);
  assert.equal(secondsLeft(10_000, 0.5), 10);
  assert.equal(secondsLeft(10_000, 1), null);
});

test('synthesis progress never moves backwards across chunks', () => {
  const values = [];
  for (let chunk = 0; chunk < 3; chunk++) {
    for (let step = 1; step <= 4; step++) values.push(synthesisFraction({ chunk, chunks: 3, step, steps: 4 }));
  }
  assert.equal(values[0], 0);
  assert.ok(values.every((value, i) => i === 0 || value > values[i - 1]));
  assert.ok(values.at(-1) < 1);
});

test('the action bar follows the model and the running job', () => {
  const model = { status: 'absent', savedBytes: 0, totalBytes: 100 };
  assert.equal(describeAction(model, null, 0).kind, 'absent');
  assert.deepEqual(describeAction({ ...model, savedBytes: 25 }, null, 0),
    { kind: 'resume', busy: false, fraction: 0.25, secondsLeft: null });

  // Resumed at 50%: 25 more points in 10 s leave 10 s, not 3.
  const job = { phase: 'download', fraction: 0.75, startedAt: 0, startFraction: 0.5 };
  assert.deepEqual(describeAction(model, job, 10_000), { kind: 'download', busy: true, fraction: 0.75, secondsLeft: 10 });
  assert.equal(describeAction(model, { phase: 'prepare', startedAt: 0 }, 10_000).fraction, null);
});
