import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunkLimit, chunkText, decodeTextFile, isSpeakable } from '../app/domain/text.js';
import { detectLang, suggestLang } from '../app/domain/languages.js';

const squash = (text) => text.replace(/\s+/g, '');

test('short sentences are packed together and paragraphs stay apart', () => {
  assert.deepEqual(chunkText('One. Two! Three?\n\nFour.'), ['One. Two! Three?', 'Four.']);
});

test('abbreviations and initials do not end a sentence', () => {
  assert.deepEqual(chunkText('Dr. Smith met J. Doe. They left.', 22), ['Dr. Smith met J. Doe.', 'They left.']);
});

test('Japanese splits after full-width marks without spaces, keeping quotes', () => {
  assert.deepEqual(chunkText('「行こう。」と言った。もう遅い！帰る。', 12), ['「行こう。」と言った。', 'もう遅い！帰る。']);
});

test('no chunk exceeds the limit and no text is lost', () => {
  const cases = {
    ko: '쉼표만 있는, 아주 긴 문장이 끝나지 않고, '.repeat(30),
    ja: 'これは長い文章です。'.repeat(60),
    en: 'word '.repeat(400) + 'x'.repeat(900)
  };
  for (const [lang, text] of Object.entries(cases)) {
    const chunks = chunkText(text, chunkLimit(lang));
    assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= chunkLimit(lang)), lang);
    assert.equal(squash(chunks.join('')), squash(text), lang);
  }
});

test('a forced cut never splits an emoji in half', () => {
  const chunks = chunkText('a' + '😀'.repeat(200), 100);
  assert.ok(chunks.every((chunk) => chunk.isWellFormed?.() ?? !/[\ud800-\udbff]$/.test(chunk)));
});

test('blank text has no chunks', () => {
  assert.deepEqual(chunkText(' \n\n \n '), []);
});

test('emoji or punctuation alone is nothing to read', () => {
  assert.deepEqual(['', ' \n', '🎉🎉', '...!?'].map(isSpeakable), [false, false, false, false]);
  assert.deepEqual(['안녕 🎉', '5%', 'あ', '<laugh>'].map(isSpeakable), [true, true, true, true]);
});

test('text files decode from UTF-8, UTF-16 and legacy Korean or Japanese encodings', () => {
  assert.equal(decodeTextFile(new TextEncoder().encode('안녕'), 'ko'), '안녕');
  assert.equal(decodeTextFile(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]), 'en'), 'A');
  assert.equal(decodeTextFile(new Uint8Array([0xff, 0xfe, 0x48, 0xc5]), 'ko'), '안');
  assert.equal(decodeTextFile(new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7]), 'ko'), '안녕');
  assert.equal(decodeTextFile(new Uint8Array([0x82, 0xa0]), 'ja'), 'あ');
});

// Node cannot write these encodings, so the bytes are spelled out.
const SHIFT_JIS = [0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd, 0x81, 0x42, 0x93, 0xfa, 0x96, 0x7b]; // こんにちは。日本
const EUC_KR = [0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4, 0x2e]; // 안녕하세요.
const WESTERN = [0x45, 0x73, 0x70, 0x61, 0xf1, 0x61, 0x20, 0x71, 0x75, 0xe9, 0x21]; // España qué!

test('a legacy file opens correctly whatever language is selected', () => {
  for (const lang of ['ko', 'ja', 'en', 'es', 'na']) {
    assert.equal(decodeTextFile(new Uint8Array(SHIFT_JIS), lang), 'こんにちは。日本', lang);
    assert.equal(decodeTextFile(new Uint8Array(EUC_KR), lang), '안녕하세요.', lang);
    assert.equal(decodeTextFile(new Uint8Array(WESTERN), lang), 'España qué!', lang);
  }
});

test('one damaged byte does not turn a Korean file into another encoding', () => {
  assert.equal(decodeTextFile(new Uint8Array([...EUC_KR, 0xff]), 'en'), '안녕하세요.\ufffd');
});

test('a damaged UTF-8 file stays UTF-8 and loses only the damaged character', () => {
  const texts = [
    '안녕하세요. 오늘은 날씨가 좋네요. 내일 다시 만나요',
    'こんにちは。今日はいい天気です。また明日。',
    'It’s a fine day – “really”',
    'El niño comió piñas en la montaña, sí',
    '.txt 열기'
  ];
  for (const text of texts) {
    const bytes = new TextEncoder().encode(text);
    const cut = /[^\x00-\x7f]$/.test(text) ? bytes.slice(0, -1) : null;
    const stray = new Uint8Array([...new TextEncoder().encode(`${text} `), 0xff, ...bytes]);
    for (const lang of ['ko', 'ja', 'en']) {
      if (cut) assert.equal(decodeTextFile(cut, lang), `${text.slice(0, -1)}\ufffd`, lang);
      assert.equal(decodeTextFile(stray, lang), `${text} \ufffd${text}`, lang);
    }
  }
});

test('katakana in Shift_JIS is not taken for Western text', () => {
  // Katakana puts a letter-like byte after each lead byte.
  const files = {
    'コーヒー': '8352815b8371815b',
    'サーバーエラー。': '8354815b836f815b83478389815b8142',
    'データセンター、ユーザー': '8366815b835e835a8393835e815b81418386815b8355815b',
    'ハッピーバースデー！': '836e83628373815b836f815b83588366815b8149'
  };
  for (const [text, hex] of Object.entries(files)) {
    const bytes = new Uint8Array(Buffer.from(hex, 'hex'));
    for (const lang of ['ko', 'ja', 'en']) assert.equal(decodeTextFile(bytes, lang), text, lang);
  }
});

test('Western apostrophes and paired accents are not taken for Korean or Japanese', () => {
  for (const text of ['It\x92s fine', 'Don\x92t', 'Gr\xf6\xdfe', 'a\xe7\xe3o']) {
    const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0));
    for (const lang of ['ko', 'ja', 'en']) {
      assert.equal(decodeTextFile(bytes, lang), text.replace('\x92', '’'), lang);
    }
  }
});

test('the encoding is found when the first special character comes late', () => {
  const bytes = new Uint8Array([...new Array(200_000).fill(0x20), ...EUC_KR]);
  assert.equal(decodeTextFile(bytes, 'en').trim(), '안녕하세요.');
});

test('detectLang keeps the CLI behaviour', () => {
  assert.deepEqual(['안녕 hi', 'こんにちは', 'hola'].map(detectLang), ['ko', 'ja', 'en']);
});

test('suggestLang speaks up only when the script leaves no doubt', () => {
  assert.equal(suggestLang('안녕하세요 여러분', 'en'), 'ko');
  assert.equal(suggestLang('今日はいい天気です', 'ko'), 'ja');
  assert.equal(suggestLang('This is English text.', 'ko'), 'en');
  assert.equal(suggestLang('새 iPhone 발표', 'ko'), null);
  assert.equal(suggestLang('Hola a todos los amigos', 'fr'), null);
  assert.equal(suggestLang('Привет, как дела?', 'ko'), 'ru');
  assert.equal(suggestLang('Привіт, як справи?', 'en'), 'uk');
  assert.equal(suggestLang('Това е български текст, който съдържа ъ', 'en'), 'bg');
  assert.equal(suggestLang('Привет, как дела?', 'bg'), null);
  assert.equal(suggestLang('مرحبا بالعالم', 'ko'), 'ar');
  assert.equal(suggestLang('Καλημέρα κόσμε', 'en'), 'el');
  assert.equal(suggestLang('नमस्ते दुनिया', 'en'), 'hi');
  assert.equal(suggestLang('This is English text.', 'ru'), 'en');
  assert.equal(suggestLang('안녕하세요', 'na'), null);
  assert.equal(suggestLang('123 !!', 'ko'), null);
});
