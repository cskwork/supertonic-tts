// Pure text rules: splitting long text for synthesis and decoding text files.

// A sentence ends at . ! ? followed by whitespace (common abbreviations and
// initials excluded), or right after a full-width mark, which Japanese writes
// without a following space. Closing quotes stay with their sentence.
const SENTENCE_BREAK = /(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+|(?<=[。！？][」』）]*)(?![」』）。！？])\s*/;

const ENDS_FULL_WIDTH = /[。！？」』）、，]$/;

/** Whether there is anything to read aloud. Emoji and punctuation alone make no speech. */
export function isSpeakable(text) {
  return /[\p{L}\p{N}]/u.test(text);
}

/** Longest text the model reads well in one pass. */
export function chunkLimit(lang) {
  return lang === 'ko' || lang === 'ja' ? 120 : 300;
}

/** Split text into pieces of at most `maxLen` characters, at natural pauses. */
export function chunkText(text, maxLen = 300) {
  if (typeof text !== 'string') {
    throw new Error(`chunkText expects a string, got ${typeof text}`);
  }
  const chunks = [];
  for (const paragraph of text.split(/\n\s*\n+/)) {
    let current = '';
    const sentences = paragraph.trim().split(SENTENCE_BREAK)
      .flatMap((sentence) => splitLongSentence(sentence.trim(), maxLen));

    for (const sentence of sentences) {
      const joined = current + (current && !ENDS_FULL_WIDTH.test(current) ? ' ' : '') + sentence;
      if (joined.length <= maxLen) {
        current = joined;
      } else {
        if (current) chunks.push(current);
        current = sentence;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

/** A sentence over the limit breaks at a comma, then a space, then anywhere. */
function splitLongSentence(sentence, maxLen) {
  const parts = [];
  let rest = sentence;
  while (rest.length > maxLen) {
    const cut = findCut(rest, maxLen);
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function findCut(text, maxLen) {
  // A break near the start would leave a clipped-sounding fragment.
  const earliest = Math.floor(maxLen * 0.4);
  const window = text.slice(0, maxLen);
  for (const pattern of [/[,;:、，；：](?=[^,;:、，；：]*$)/, /\s(?=\S*$)/]) {
    const index = window.search(pattern);
    if (index >= earliest) return index + 1;
  }
  // Never cut a surrogate pair in half.
  const last = window.charCodeAt(maxLen - 1);
  return last >= 0xd800 && last <= 0xdbff ? maxLen - 1 : maxLen;
}

const LEGACY_ENCODING = { ko: 'euc-kr', ja: 'shift_jis' };

/** Every character a legacy encoding stores in the given lead and trail bytes. */
function charactersIn(encoding, [firstLead, lastLead], [firstTrail, lastTrail]) {
  const bytes = [];
  for (let lead = firstLead; lead <= lastLead; lead++) {
    for (let trail = firstTrail; trail <= lastTrail; trail++) bytes.push(lead, trail);
  }
  return new TextDecoder(encoding).decode(new Uint8Array(bytes)).replaceAll('\ufffd', '');
}

// Almost any bytes decode to something in either encoding, but the wrong one
// yields rare characters. These are the everyday ones. Korean: the standard
// syllables, single letters and punctuation. Japanese: kana, the common kanji
// and punctuation, which includes the long vowel mark of katakana.
const everyday = {
  ko: () => new Set(charactersIn('euc-kr', [0xb0, 0xc8], [0xa1, 0xfe])
    + charactersIn('euc-kr', [0xa1, 0xa4], [0xa1, 0xfe])),
  ja: () => new Set(charactersIn('shift_jis', [0x81, 0x83], [0x40, 0xfc])
    + charactersIn('shift_jis', [0x88, 0x97], [0x40, 0xfc]))
};

// What Western text looks like: accented letters and symbols that stand alone,
// or two small letters inside a word, and typographic marks where a writer puts
// them. Shift_JIS bytes also decode to such marks, but in the middle of words.
const WESTERN = new RegExp([
  /(?<![\xa1-\xff])[\xa1-\xff](?![\xa1-\xff])/,
  /(?<=[a-z])[ß-ÿ]{2}(?![\xa1-\xff])/,
  /(?<=[\p{L}\d])’/,
  /(?<![\p{L}\d])[“‘„](?=\S)/,
  /(?<=\S)[”’](?![\p{L}\d])/,
  /(?<![\p{L}\d])[–—€](?!\p{L})/,
  /…(?!\w)/,
  /[œŒ™]/
].map((pattern) => pattern.source).join('|'), 'gu');

const nonAscii = (text) => [...text].filter((char) => char > '\x7f');

/** Share of the non-ASCII characters that are everyday ones in `lang`. */
function everydayShare(text, lang) {
  const known = everyday[lang]();
  const special = nonAscii(text);
  return special.filter((char) => known.has(char)).length / Math.max(1, special.length);
}

function westernShare(text) {
  return (text.match(WESTERN)?.join('').length ?? 0) / Math.max(1, nonAscii(text).length);
}

/** Share of the high bytes that belong to complete UTF-8 characters. */
function utf8Share(bytes, decoded) {
  const intact = nonAscii(decoded).filter((char) => char !== '\ufffd').join('');
  const high = bytes.reduce((count, byte) => count + (byte >= 0x80), 0);
  return high === 0 ? 1 : new TextEncoder().encode(intact).length / high;
}

/** The encoding of bytes that are not valid UTF-8. */
function guessEncoding(bytes, lang) {
  const decode = (encoding) => new TextDecoder(encoding).decode(bytes);
  // The first of equals wins: Western marks are the hardest to match by chance.
  const guesses = [
    { encoding: 'windows-1252', share: westernShare(decode('windows-1252')) },
    ...Object.entries(LEGACY_ENCODING)
      .map(([guess, encoding]) => ({ encoding, share: everydayShare(decode(encoding), guess) }))
  ];
  const best = guesses.reduce((a, b) => (b.share > a.share ? b : a));
  if (best.share === 1) return best.encoding;

  // Legacy bytes seldom form complete UTF-8 characters, so a file that mostly
  // does is UTF-8 with some damage, such as a stray byte or a cut-off end.
  if (utf8Share(bytes, decode('utf-8')) > 0.5) return 'utf-8';

  const selected = guesses.find(({ encoding }) => encoding === LEGACY_ENCODING[lang]) ?? guesses[0];
  return best.share >= 0.5 && best.share >= selected.share + 0.1 ? best.encoding : selected.encoding;
}

const SAMPLE_BYTES = 64 * 1024;

/**
 * Decode a plain text file. Editors on Windows still save Korean and Japanese
 * text in legacy encodings, which read as garbage when treated as UTF-8. The
 * bytes decide which encoding it is; `lang` only settles unclear cases.
 */
export function decodeTextFile(bytes, lang) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Plain ASCII says nothing, so the sample starts at the first other byte,
    // with the character before it for context.
    const start = Math.max(0, bytes.findIndex((byte) => byte >= 0x80) - 1);
    const sample = bytes.subarray(start, start + SAMPLE_BYTES);
    return new TextDecoder(guessEncoding(sample, lang)).decode(bytes);
  }
}
