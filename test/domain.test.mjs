import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { clipFileName, compareWithClip, formatClock, formatMegabytes, waveformPath, waveformPeaks } from '../app/domain/clips.js';
import { parseDraft } from '../app/domain/draft.js';
import { describeAction, secondsLeft, synthesisFraction } from '../app/domain/progress.js';
import { VOICES } from '../app/domain/voices.js';
import { SAMPLES, voiceSampleUrl } from '../app/ui/samples.js';

test('waveform peaks follow loudness and survive silence and very short audio', () => {
  assert.deepEqual(waveformPeaks(new Float32Array([0, 0.1, -0.5, 0.2]), 2), [0.2, 1]);
  assert.deepEqual(waveformPeaks(new Float32Array(8), 4), [0, 0, 0, 0]);
  assert.deepEqual(waveformPeaks(new Float32Array(0), 2), [0, 0]);
  assert.equal(waveformPeaks(new Float32Array([1]), 3).length, 3);
  assert.equal(waveformPath([0, 1]), 'M0.5 47.0V53.0M1.5 4.0V96.0');
});

test('a file is named after the voice on the page and the first words', () => {
  const createdAt = new Date(2026, 0, 2, 3, 4, 5).getTime();
  const name = (text, voiceId = 'M3') => clipFileName({ text, voiceId, createdAt });
  assert.equal(name('안녕하세요, 오늘은 제주도 여행 3일 코스를 소개합니다.'), 'Leo-안녕하세요-오늘은-제주도-여행-3일-20260102-030405.wav');
  assert.equal(name('<laugh> Well... a/b: "ok"?', 'F1'), 'Mina-Well-a-b-ok-20260102-030405.wav');
  assert.equal(name('本日は新機能を三つご紹介します。最後までお付き合いください。'), 'Leo-本日は新機能を三つご紹介します-20260102-030405.wav');
  assert.equal(name('a'.repeat(50)), `Leo-${'a'.repeat(20)}-20260102-030405.wav`);
  assert.equal(name('<laugh>'), 'Leo-20260102-030405.wav');
});

test('changed settings are told apart from a finished conversion', () => {
  const clip = { text: '봄이 옵니다.', lang: 'ko', voiceId: 'F1', steps: 8, speed: 1.05 };
  assert.equal(compareWithClip({ ...clip, text: ' 봄이 옵니다.\n' }, clip), 'same');
  for (const change of [{ speed: 0.8 }, { voiceId: 'M1' }, { steps: 9 }, { lang: 'en' }]) {
    assert.equal(compareWithClip({ ...clip, ...change }, clip), 'settings');
  }
  assert.equal(compareWithClip({ ...clip, text: '여름' }, clip), null);
  assert.equal(compareWithClip(clip, undefined), null);
});

test('every voice has a recorded sample in every language with sample text', () => {
  for (const lang of Object.keys(SAMPLES)) {
    for (const { id } of VOICES) assert.ok(existsSync(new URL(voiceSampleUrl(lang, id))), `${lang}-${id}`);
  }
});

test('clip labels', () => {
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
