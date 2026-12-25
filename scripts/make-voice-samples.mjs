#!/usr/bin/env node
/**
 * Record the voice samples the web app plays before the model is downloaded.
 * Run it again after changing a `preview` text in app/ui/samples.js.
 * Needs the local model (npm run assets) and ffmpeg.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICES } from '../app/domain/voices.js';
import { SAMPLES } from '../app/ui/samples.js';
import { synthesize } from '../cli/synth.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'app/ui/voice-samples');
const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'voice-samples-'));
mkdirSync(outDir, { recursive: true });

for (const [lang, { preview }] of Object.entries(SAMPLES)) {
  for (const { id } of VOICES) {
    const wav = path.join(tmpDir, `${lang}-${id}.wav`);
    await synthesize({ text: preview, lang, voice: id, assetsDir: path.join(root, 'assets'), outPath: wav });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-b:a', '64k', path.join(outDir, `${lang}-${id}.mp3`)]);
    console.log(`${lang}-${id}`);
  }
}
rmSync(tmpDir, { recursive: true });
