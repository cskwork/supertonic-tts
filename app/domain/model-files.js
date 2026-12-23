// What the voice model consists of and how it is cut into download segments.
// Segments let an interrupted download continue where it stopped. No I/O.

import { VOICES } from './voices.js';

export const MODEL_REPO = 'Supertone/supertonic-3';
// Pinned so the byte sizes below always match and saved segments never mix
// two versions of a file. Update the revision and the sizes together.
export const MODEL_REVISION = '3cadd1ee6394adea1bd021217a0e650ede09a323';
export const MODEL_CDN_BASE = `https://huggingface.co/${MODEL_REPO}/resolve/${MODEL_REVISION}`;

const VOICE_BYTES = { F1: 292046, F2: 292423, F3: 290794, M1: 291748, M2: 292055, M3: 290198 };

export const voiceStylePath = (voiceId) => `voice_styles/${voiceId}.json`;

export const MODEL_FILES = [
  { path: 'onnx/tts.json', bytes: 8253 },
  { path: 'onnx/unicode_indexer.json', bytes: 277676 },
  ...VOICES.map(({ id }) => ({ path: voiceStylePath(id), bytes: VOICE_BYTES[id] })),
  { path: 'onnx/duration_predictor.onnx', bytes: 3700147 },
  { path: 'onnx/text_encoder.onnx', bytes: 36416150 },
  { path: 'onnx/vocoder.onnx', bytes: 101424195 },
  { path: 'onnx/vector_estimator.onnx', bytes: 256534781 }
];

export const SEGMENT_BYTES = 16 * 1024 * 1024;

/** Byte ranges [start, end) that together make up one file. */
export function segmentsOf(file, segmentBytes = SEGMENT_BYTES) {
  const segments = [];
  for (let start = 0; start < file.bytes; start += segmentBytes) {
    const end = Math.min(start + segmentBytes, file.bytes);
    segments.push({ path: file.path, start, end, bytes: end - start, whole: end - start === file.bytes });
  }
  return segments;
}

export function totalBytes(files) {
  return files.reduce((sum, file) => sum + file.bytes, 0);
}
