// Rules about generated audio clips. No DOM, no storage.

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

export function clipFileName({ lang, voiceId, createdAt }) {
  const d = new Date(createdAt);
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `supertonic-${lang}-${voiceId}-${day}-${time}.wav`;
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
