// Rules about generated audio clips. No DOM, no storage.
import { findVoice } from './voices.js';

/** Loudest sample per bucket, scaled so the loudest bucket is 1. */
export function waveformPeaks(samples, buckets = 96) {
  const peaks = new Array(buckets).fill(0);
  if (samples.length === 0) return peaks;
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const bucket = Math.floor((i * buckets) / samples.length);
    const level = Math.abs(samples[i]);
    if (level > peaks[bucket]) peaks[bucket] = level;
    if (level > max) max = level;
  }
  return max === 0 ? peaks : peaks.map((peak) => Math.round((peak / max) * 100) / 100);
}

/** SVG path of one vertical stroke per peak, in a `peaks.length` x 100 box. */
export function waveformPath(peaks) {
  return peaks
    .map((peak, i) => {
      const half = Math.max(3, peak * 46);
      return `M${i + 0.5} ${(50 - half).toFixed(1)}V${(50 + half).toFixed(1)}`;
    })
    .join('');
}

const pad = (n) => String(n).padStart(2, '0');

const NAME_CHARS = 20;

/** The first words of a text as a file name part, without expression tags. */
function nameFrom(text) {
  const words = text.normalize('NFC').replace(/<\w+>/g, ' ').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  let name = '';
  for (const word of words) {
    const next = name ? `${name}-${word}` : word;
    if ([...next].length > NAME_CHARS) break;
    name = next;
  }
  // A single long word, or a language written without spaces.
  return name || [...(words[0] ?? '')].slice(0, NAME_CHARS).join('');
}

/** Voice name as on the page, first words, then the time to keep names apart. */
export function clipFileName({ text, voiceId, createdAt }) {
  const d = new Date(createdAt);
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const voice = findVoice(voiceId)?.label ?? voiceId;
  return `${[voice, nameFrom(text), day, time].filter(Boolean).join('-')}.wav`;
}

const SETTINGS = ['lang', 'voiceId', 'steps', 'speed'];

/**
 * How the editor relates to the newest clip: 'same' when converting again
 * would only repeat it, 'settings' when the same text would now sound
 * different, and null when it is about something else.
 */
export function compareWithClip(draft, clip) {
  if (!clip || draft.text.trim() !== clip.text) return null;
  return SETTINGS.every((key) => draft[key] === clip[key]) ? 'same' : 'settings';
}

export function formatClock(seconds) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(total % 60)}`
    : `${minutes}:${pad(total % 60)}`;
}

export function formatMegabytes(bytes) {
  const mb = bytes / 1024 / 1024;
  return mb > 0 && mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
}
