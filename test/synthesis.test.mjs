// Runs the shared engine with stand-in models, so no weights are needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configureOrt, createStyle, createTextToSpeech, writeWavFile } from '../app/helper.js';

class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
configureOrt({ Tensor });

const SAMPLE_RATE = 100;
const FRAME = 60; // the vocoder pads speech to whole frames
const SECONDS = 1;

const style = createStyle({
  style_ttl: { dims: [1, 1, 2], data: [[[1, 2]]] },
  style_dp: { dims: [1, 1, 1], data: [[[3]]] }
});

function openEngine() {
  const sessions = {
    'duration_predictor.onnx': async () => ({ duration: { data: [SECONDS] } }),
    'text_encoder.onnx': async () => ({ text_emb: {} }),
    'vector_estimator.onnx': async ({ noisy_latent }) => ({ denoised_latent: noisy_latent }),
    'vocoder.onnx': async ({ latent }) => ({
      wav_tts: { data: new Float32Array(latent.dims[2] * FRAME).fill(0.5) }
    })
  };
  return createTextToSpeech({
    cfgs: { ae: { sample_rate: SAMPLE_RATE, base_chunk_size: FRAME }, ttl: { chunk_compress_factor: 1, latent_dim: 2 } },
    indexer: Array.from({ length: 128 }, (_, i) => (i === 126 ? -1 : i)),
    openSession: async (fileName) => ({ run: sessions[fileName] })
  });
}

test('every chunk keeps its full speech, so long text is not cut off at the end', async () => {
  const tts = await openEngine();
  const { wav, duration } = await tts.call('One.\n\nTwo.\n\nThree.', 'en', style, 2, 1, 0.5);
  assert.equal(wav.length, 3 * 100 + 2 * 50);
  assert.equal(duration[0], 4);
  const silence = [...wav].map((value, i) => (value === 0 ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual([silence[0], silence[49], silence[50], silence[99]], [100, 149, 250, 299]);
  assert.equal(wav.at(-1), 0.5);
});

test('progress reports chunks and an exception from it stops the run', async () => {
  const tts = await openEngine();
  const seen = [];
  await tts.call('One.\n\nTwo.', 'en', style, 2, 1, 0, (...args) => { seen.push(args); });
  assert.deepEqual(seen, [[1, 2, 0, 2], [2, 2, 0, 2], [1, 2, 1, 2], [2, 2, 1, 2]]);
  await assert.rejects(
    tts.call('One.', 'en', style, 2, 1, 0, async () => { throw new Error('cancelled'); }),
    /cancelled/
  );
});

test('characters without a symbol are reported once each', async () => {
  const tts = await openEngine();
  assert.deepEqual(tts.textProcessor.unsupportedCharacters('a~b~<laugh> 中', 'en'), ['~', '中']);
});

test('WAV output has a valid header and clamps loud samples', () => {
  const view = new DataView(writeWavFile(new Float32Array([0, 2, -2]), 44100));
  assert.equal(view.byteLength, 50);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(40, true), 6);
  assert.deepEqual([44, 46, 48].map((at) => view.getInt16(at, true)), [0, 32767, -32767]);
});
