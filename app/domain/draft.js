// The text and settings a visitor is working on, and how to read a saved copy.
import { isValidLang } from './languages.js';
import { DEFAULT_VOICE_ID, findVoice } from './voices.js';

export const STEPS = { min: 4, max: 16, fallback: 8 };
export const SPEED = { min: 0.7, max: 1.8, fallback: 1.05 };
export const DEFAULT_LANG = 'ko';

export function clampNumber(raw, { min, max, fallback }) {
  const n = Number.parseFloat(raw);
  return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
}

/**
 * Turn whatever was saved into a usable draft. Unknown or damaged fields fall
 * back to defaults. `text` is null when nothing was saved, so the caller can
 * tell a first visit from a deliberately emptied editor.
 */
export function parseDraft(raw) {
  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch {
    /* damaged value: start from defaults */
  }
  const { text, lang, voiceId, steps, speed } = saved && typeof saved === 'object' ? saved : {};
  return {
    text: typeof text === 'string' ? text : null,
    lang: isValidLang(lang) ? lang : DEFAULT_LANG,
    voiceId: findVoice(voiceId) ? voiceId : DEFAULT_VOICE_ID,
    steps: Math.round(clampNumber(steps, STEPS)),
    speed: clampNumber(speed, SPEED)
  };
}
