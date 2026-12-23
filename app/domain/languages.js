// Language tags understood by the Supertonic text processor, plus the script
// checks used to guess or question the chosen language. No I/O.

export const AVAILABLE_LANGS = ['en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi', 'na'];

const HANGUL = /[가-힯ᄀ-ᇿㄱ-ㆎ]/g;
const KANA = /[぀-ヿ]/g;
const HAN = /[一-鿿]/g;
const LATIN = /[A-Za-z]/g;
const CYRILLIC = /\p{Script=Cyrillic}/gu;

// Scripts that only one or a few of the languages above are written in.
const OTHER_SCRIPTS = [
  { pattern: /\p{Script=Arabic}/gu, langs: ['ar'] },
  { pattern: /\p{Script=Greek}/gu, langs: ['el'] },
  { pattern: /\p{Script=Devanagari}/gu, langs: ['hi'] },
  { pattern: CYRILLIC, langs: ['ru', 'uk', 'bg'] }
];
const NON_LATIN_LANGS = ['ko', 'ja', ...OTHER_SCRIPTS.flatMap(({ langs }) => langs)];

const count = (text, pattern) => text.match(pattern)?.length ?? 0;

export function isValidLang(lang) {
  return AVAILABLE_LANGS.includes(lang);
}

/** Light language sniffing for the CLI when --lang is omitted. */
export function detectLang(text) {
  if (/[가-힯]/.test(text)) return 'ko';
  if (/[぀-ヿ]/.test(text)) return 'ja';
  return 'en';
}

/**
 * The language the text is clearly written in when it disagrees with `lang`,
 * otherwise null. Only scripts that leave no doubt are used, so Spanish text
 * tagged as French stays the user's decision.
 */
export function suggestLang(text, lang) {
  if (lang === 'na') return null;
  const hangul = count(text, HANGUL);
  const kana = count(text, KANA);
  const latin = count(text, LATIN);
  const others = OTHER_SCRIPTS.map((script) => ({ ...script, found: count(text, script.pattern) }));
  const letters = hangul + kana + latin + count(text, HAN) + others.reduce((sum, { found }) => sum + found, 0);
  if (letters === 0) return null;

  if (lang !== 'ko' && hangul / letters > 0.3) return 'ko';
  if (lang !== 'ja' && kana / letters > 0.2) return 'ja';
  for (const { pattern, langs, found } of others) {
    if (langs.includes(lang) || found / letters <= 0.3) continue;
    return pattern === CYRILLIC ? cyrillicLang(text) : langs[0];
  }
  if (NON_LATIN_LANGS.includes(lang) && latin >= 10 && latin === letters) return 'en';
  return null;
}

/** Letters only one of the three uses decide; otherwise the most common one. */
function cyrillicLang(text) {
  if (/[іїєґ]/i.test(text)) return 'uk';
  if (/ъ/i.test(text) && !/[ыэё]/i.test(text)) return 'bg';
  return 'ru';
}
