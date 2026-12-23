import { decodeTextFile } from '../domain/text.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** @throws Error whose `code` is 'unsupported' | 'too-large' | 'empty' | 'unreadable' */
export async function readTextFile(file, lang) {
  const name = file.name.toLowerCase();
  const isDocx = name.endsWith('.docx');
  if (!isDocx && !name.endsWith('.txt') && file.type !== 'text/plain') throw fileError('unsupported');
  if (file.size > MAX_FILE_BYTES) throw fileError('too-large');

  let text;
  try {
    const buffer = await file.arrayBuffer();
    text = isDocx ? await readDocx(buffer) : decodeTextFile(new Uint8Array(buffer), lang);
  } catch (cause) {
    throw fileError('unreadable', cause);
  }
  if (!text.trim()) throw fileError('empty');
  return text.trim();
}

async function readDocx(arrayBuffer) {
  // The Word parser is larger than the rest of the app, so it loads on demand.
  const { default: mammoth } = await import('mammoth/mammoth.browser.js');
  return (await mammoth.extractRawText({ arrayBuffer })).value;
}

function fileError(code, cause) {
  return Object.assign(new Error(code, { cause }), { code });
}
