// CLI-side TTS orchestration. Loads ONNX models via onnxruntime-node, reuses
// the runtime-agnostic logic in app/helper.js (text processing, inference,
// WAV encoding), and writes a single .wav file.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import {
  configureOrt,
  createStyle,
  createTextToSpeech,
  writeWavFile,
  AVAILABLE_LANGS,
  isValidLang
} from '../app/helper.js';
import { VOICE_CATALOG, VOICE_IDS } from './assets.mjs';

configureOrt(ort);

export function listVoices() {
  return VOICE_CATALOG.slice();
}

export function listLanguages() {
  return AVAILABLE_LANGS.slice();
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function loadTts(onnxDir, onLoad) {
  return await createTextToSpeech({
    cfgs: await readJson(path.join(onnxDir, 'tts.json')),
    indexer: await readJson(path.join(onnxDir, 'unicode_indexer.json')),
    openSession: (fileName) =>
      ort.InferenceSession.create(path.join(onnxDir, fileName), { graphOptimizationLevel: 'all' }),
    onLoad
  });
}

export async function synthesize({
  text,
  lang = 'en',
  voice = 'F1',
  speed = 1.05,
  steps = 8,
  silence = 0.3,
  assetsDir,
  outPath,
  onLoad = null,
  onStep = null
}) {
  if (!text || !text.trim()) {
    throw new Error('empty input text');
  }
  if (!isValidLang(lang)) {
    throw new Error(`unsupported language "${lang}". Supported: ${AVAILABLE_LANGS.join(', ')}`);
  }
  if (!VOICE_IDS.includes(voice)) {
    throw new Error(`unknown voice "${voice}". Available: ${VOICE_IDS.join(', ')}`);
  }

  const onnxDir = path.join(assetsDir, 'onnx');
  const stylePath = path.join(assetsDir, 'voice_styles', `${voice}.json`);

  const tts = await loadTts(onnxDir, onLoad);
  const style = createStyle(await readJson(stylePath));

  const { wav, duration } = await tts.call(
    text,
    lang,
    style,
    steps,
    speed,
    silence,
    onStep
  );
  const buf = writeWavFile(wav, tts.sampleRate);

  await writeFile(outPath, Buffer.from(buf));
  return { outPath, durationSec: duration[0], sampleRate: tts.sampleRate };
}
