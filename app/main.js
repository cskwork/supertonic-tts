// Composition root of the web app: owns the page state and connects the
// editor, voice picker, speech engine and saved clips.

import { SPEED, STEPS, clampNumber } from './domain/draft.js';
import { AVAILABLE_LANGS, suggestLang } from './domain/languages.js';
import { MODEL_FILES, totalBytes } from './domain/model-files.js';
import { describeAction, synthesisFraction } from './domain/progress.js';
import { compareWithClip, formatMegabytes } from './domain/clips.js';
import { chunkLimit, chunkText, isSpeakable } from './domain/text.js';
import { findVoice } from './domain/voices.js';
import { createEngine } from './engine/client.js';
import { applyDom, getLocale, languageName, setLocale, t } from './i18n.js';
import { createClipsDb } from './storage/clips-db.js';
import { loadDraft, saveDraft } from './storage/draft-store.js';
import { readTextFile } from './storage/read-text-file.js';
import { createClipList } from './ui/clip-list.js';
import { $, el } from './ui/dom.js';
import { SAMPLES, sampleIndex, voiceSampleUrl } from './ui/samples.js';
import { createVoicePicker } from './ui/voice-picker.js';

const PREVIEW_SETTINGS = { steps: 6, speed: 1.05, silence: 0.2 };
const CHUNK_PAUSE_SEC = 0.3;
const TOAST_MS = 8000;
const MAIN_LANGS = Object.keys(SAMPLES);

const engine = createEngine({ onReset: () => refreshModelStatus().then(renderDock) });
const clipsDb = createClipsDb();

const draft = loadDraft();
draft.text ??= '';

const state = {
  model: { status: 'checking', savedBytes: 0, totalBytes: totalBytes(MODEL_FILES), backend: null, persisted: true },
  job: null, // { phase, cancelling, fraction, startedAt, startFraction, controller, chunk, chunks, savedBytes, voiceId }
  error: null, // { key, params }
  unsupported: [],
  clips: [],
  unsavedClips: new Set(), // ids of clips that exist only on this page
  clipsReadable: true
};

const dom = {
  text: $('#text'),
  textWrap: $('#textWrap'),
  charCount: $('#charCount'),
  langNotice: $('#langNotice'),
  langSelect: $('#langSelect'),
  presets: $('#presets'),
  tags: $('#tags'),
  clearText: $('#clearText'),
  fileInput: $('#fileInput'),
  steps: $('#totalStep'),
  speed: $('#speed'),
  stepsValue: $('#qualityVal'),
  speedValue: $('#speedVal'),
  dock: $('#dock'),
  status: $('#dockStatus'),
  hearClip: $('#hearClip'),
  detail: $('#dockDetail'),
  bar: $('#dockBar'),
  error: $('#errorMsg'),
  generate: $('#generateBtn'),
  generateLabel: $('#generateLabel'),
  cancel: $('#cancelBtn'),
  library: $('#output'),
  emptyLibrary: $('#emptyLibrary'),
  clearClips: $('#clearClips'),
  clipsNote: $('#clipsNote'),
  modelStorage: $('#modelStorage'),
  forgetModel: $('#forgetModel'),
  clipStorage: $('#clipStorage'),
  announcer: $('#announcer'),
  toast: $('#toast')
};

const clipList = createClipList($('#clips'), {
  onReuse: reuseClip,
  onRemove: (clip) => removeClips([clip]),
  onPlay: stopPreview
});
const voicePicker = createVoicePicker($('#voiceGrid'), {
  onSelect: (voiceId) => {
    draft.voiceId = voiceId;
    draftChanged();
    voicePicker.update({ voiceId });
  },
  onPreview: togglePreview
});

/* ================== Rendering ================== */

function renderAll() {
  applyDom();
  document.querySelectorAll('.locale-opt').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.locale === getLocale()));
  });
  $('#shortcut').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ ↵' : 'Ctrl ↵';
  renderLanguages();
  renderEditor();
  renderSettings();
  voicePicker.render();
  renderLibrary();
}

function renderLanguages() {
  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.lang === draft.lang));
  });
  const others = AVAILABLE_LANGS
    .filter((lang) => !MAIN_LANGS.includes(lang))
    .map((lang) => ({ lang, name: languageName(lang) }))
    .sort((a, b) => (a.lang === 'na') - (b.lang === 'na') || a.name.localeCompare(b.name, getLocale()));
  dom.langSelect.replaceChildren(
    el('option', { value: '' }, t('language_more')),
    ...others.map(({ lang, name }) => el('option', { value: lang }, name))
  );
  const isOther = !MAIN_LANGS.includes(draft.lang);
  dom.langSelect.value = isOther ? draft.lang : '';
  dom.langSelect.classList.toggle('is-active', isOther);
  dom.presets.replaceChildren(...(SAMPLES[draft.lang]?.presets ?? []).map((preset, i) => el('button', {
    class: 'chip', type: 'button', title: preset, onclick: () => replaceText(preset)
  }, t('preset_label', { n: i + 1 }))));
}

function renderEditor() {
  const { text, lang } = draft;
  dom.text.lang = lang === 'na' ? '' : lang;

  // Words mean little in languages written without spaces between them.
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  dom.charCount.textContent = lang === 'ko' || lang === 'ja'
    ? t('char_count_ko', { chars: text.length.toLocaleString() })
    : t('char_count_en', { words: words.toLocaleString(), chars: text.length.toLocaleString() });

  // Examples help until there is own writing; expressions need text around them.
  dom.charCount.hidden = dom.clearText.hidden = dom.tags.hidden = !text;
  dom.presets.hidden = Boolean(text.trim()) && !isSample(text);

  const suggested = suggestLang(text, lang);
  dom.langNotice.hidden = !suggested;
  if (suggested) {
    dom.langNotice.replaceChildren(
      el('span', {}, t('lang_mismatch', { found: languageName(suggested), chosen: languageName(lang) })),
      el('button', { class: 'text-btn', type: 'button', onclick: () => setLang(suggested) },
        t('lang_switch', { found: languageName(suggested) }))
    );
  }
}

function renderSettings() {
  dom.steps.value = draft.steps;
  dom.speed.value = draft.speed;
  dom.stepsValue.textContent = draft.steps;
  dom.speedValue.textContent = t('clip_speed', { speed: draft.speed.toFixed(2) });
}

function renderDock() {
  const { model, job, error } = state;
  const action = describeAction(model, job, performance.now());
  const params = {
    saved: formatMegabytes(job?.savedBytes ?? model.savedBytes),
    total: formatMegabytes(model.totalBytes),
    chunk: (job?.chunk ?? 0) + 1,
    chunks: job?.chunks ?? 1
  };
  const kind = action.kind === 'ready'
    ? { same: 'done', settings: 'changed' }[compareWithClip(draft, state.clips[0])] ?? 'ready'
    : action.kind;
  dom.dock.dataset.kind = kind;
  dom.hearClip.hidden = kind !== 'done';
  dom.status.textContent = t(job?.cancelling ? 'dock_cancelling' : `dock_${kind}`, params);

  const details = [];
  if (action.secondsLeft != null && !job?.cancelling) details.push(timeLeft(action.secondsLeft));
  // A running synthesis keeps the voice it started with; until then the choice still counts.
  if (kind !== 'done' && kind !== 'checking' && !job?.cancelling) {
    details.push(t('dock_voice', { name: findVoice(job?.voiceId ?? draft.voiceId).label }));
  }
  if (!action.busy && !model.persisted) details.push(t('model_not_persisted'));
  if (!action.busy && state.unsupported.length > 0) {
    details.push(t('unsupported_characters', { chars: state.unsupported.slice(0, 12).join(' ') }));
  }
  dom.detail.textContent = details.join(' ');

  dom.bar.hidden = action.fraction == null && action.kind !== 'prepare';
  if (action.fraction == null) dom.bar.removeAttribute('value');
  else dom.bar.value = action.fraction;

  dom.error.hidden = !error;
  dom.error.textContent = error ? t(error.key, error.params) : '';

  dom.generate.hidden = action.busy;
  dom.generate.disabled = action.kind === 'checking';
  dom.generateLabel.textContent = t({
    absent: 'btn_download_speak', resume: 'btn_resume_speak', done: 'btn_speak_again', changed: 'btn_speak_changed'
  }[kind] ?? 'btn_speak');
  dom.cancel.hidden = !action.busy;
  // Not `disabled`, which would drop keyboard focus.
  dom.cancel.setAttribute('aria-disabled', String(Boolean(job?.cancelling)));

  dom.modelStorage.textContent = model.savedBytes > 0
    ? t(model.backend ? 'storage_model_running' : 'storage_model', {
      size: formatMegabytes(model.savedBytes),
      backend: model.backend === 'webgpu' ? 'WebGPU' : 'WebAssembly'
    })
    : t('storage_model_none');
  dom.forgetModel.hidden = model.savedBytes === 0;
  dom.forgetModel.disabled = action.busy;
}

function renderLibrary() {
  clipList.render(state.clips);
  dom.emptyLibrary.hidden = state.clips.length > 0;
  dom.clearClips.hidden = state.clips.length < 2;
  dom.clipsNote.hidden = state.clips.length === 0;
  const bytes = state.clips.reduce((sum, clip) => sum + clip.wav.size, 0);
  dom.clipStorage.textContent = t(state.clipsReadable && state.unsavedClips.size === 0 ? 'storage_clips' : 'storage_clips_unsaved', {
    count: state.clips.length, size: formatMegabytes(bytes)
  });
  renderDock(); // it speaks about the newest clip
}

function timeLeft(seconds) {
  return seconds < 60
    ? t('time_left_seconds', { n: seconds })
    : t('time_left_minutes', { n: Math.ceil(seconds / 60) });
}

/* ================== Editor ================== */

let draftTimer = 0;
function draftChanged() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => saveDraft(draft), 300);
  renderDock();
}

const isSample = (text) => MAIN_LANGS.some((lang) => sampleIndex(text, lang) >= 0);

/** Swap the whole text. The visitor's own writing can always be brought back. */
function replaceText(text) {
  const wasOwnText = draft.text.trim() && !isSample(draft.text);
  // The language belongs to the text, so an undo brings back both.
  replaceDraft({ text, lang: draft.lang }, wasOwnText && draft.text !== text);
}

function clearText() {
  replaceText('');
  dom.text.focus();
}

/** Change several draft fields at once. Undo restores exactly those fields. */
function replaceDraft(next, offerUndo) {
  const previous = Object.fromEntries(Object.keys(next).map((key) => [key, draft[key]]));
  applyDraft(next);
  if (!offerUndo) return;
  showToast(t(next.text ? 'text_replaced' : 'text_cleared'), () => {
    const current = { text: draft.text, lang: draft.lang };
    applyDraft(previous);
    // Anything typed since the swap must not vanish with it.
    if (current.text !== next.text) showToast(t('text_replaced'), () => applyDraft(current));
  });
}

function applyDraft(next) {
  Object.assign(draft, next);
  setText(draft.text);
  renderLanguages();
  renderSettings();
  voicePicker.update({ voiceId: draft.voiceId });
}

function setText(text) {
  draft.text = text;
  if (dom.text.value !== text) dom.text.value = text;
  if (state.error?.key === 'error_no_text' && isSpeakable(text)) state.error = null;
  draftChanged();
  renderEditor();
}

function setLang(lang) {
  const sample = sampleIndex(draft.text, draft.lang);
  draft.lang = lang;
  // An untouched sample follows the language, so Korean text is never read as English.
  if (sample >= 0 && SAMPLES[lang]) setText(SAMPLES[lang].presets[sample]);
  stopPreview();
  draftChanged();
  renderLanguages();
  renderEditor();
}

async function openFile(file) {
  setError(null);
  try {
    replaceText(await readTextFile(file, draft.lang));
  } catch (error) {
    console.error(error);
    setError({ key: `error_file_${error.code}` });
  }
}

function reuseClip(clip) {
  const { text, lang, voiceId, steps, speed } = clip;
  const next = { text, lang, voiceId, steps, speed };
  replaceDraft(next, Object.keys(next).some((key) => draft[key] !== next[key]));
  dom.text.focus({ preventScroll: true });
  dom.text.scrollIntoView({ block: 'center' });
}

/* ================== Speech ================== */

function setError(error) {
  state.error = error;
  renderDock();
}

function errorFor(error, fallbackKey) {
  if (error.code === 'network') return { key: navigator.onLine ? 'error_network' : 'error_offline' };
  if (error.code === 'http') return { key: 'error_model_server', params: { error: error.message } };
  if (error.code === 'gpu-lost') return { key: 'error_gpu_lost' };
  return { key: fallbackKey, params: { error: error.message } };
}

function updateJob(controller, detail) {
  const previous = state.job;
  if (previous?.controller !== controller) return;
  const isNewPhase = previous.phase !== detail.phase;
  const fraction = detail.phase === 'download' ? detail.savedBytes / detail.totalBytes
    : detail.phase === 'generate' ? synthesisFraction(detail)
      : null;
  if (detail.phase === 'download') state.model.savedBytes = detail.savedBytes;
  state.job = {
    ...previous,
    ...detail,
    fraction,
    ...(isNewPhase && { startedAt: performance.now(), startFraction: fraction ?? 0 })
  };
  renderDock();
  // The numbers change many times a second, so only the phase is read out.
  if (isNewPhase) dom.announcer.textContent = t(`phase_${detail.phase}`);
}

function cancelJob() {
  if (!state.job || state.job.cancelling) return;
  state.job.cancelling = true;
  state.job.controller.abort();
  renderDock();
  dom.announcer.textContent = t('dock_cancelling');
}

async function loadModel(options) {
  const { backend, savedBytes, persisted } = await engine.load(options);
  Object.assign(state.model, { status: 'ready', backend, savedBytes, persisted });
}

async function generateSpeech() {
  if (state.job || state.model.status === 'checking') return;
  if (!isSpeakable(draft.text)) {
    setError({ key: 'error_no_text' });
    dom.text.focus();
    return;
  }
  stopPreview();
  clipList.pause();
  clipList.allowSound();
  state.error = null;
  state.unsupported = [];

  const controller = new AbortController();
  const options = { signal: controller.signal, onProgress: (detail) => updateJob(controller, detail) };
  // Generating with a loaded model starts at once; otherwise show the load first.
  const buttonHadFocus = document.activeElement === dom.generate;
  state.job = { phase: 'prepare', controller, startedAt: performance.now() };
  renderDock();
  // The bar is always in view. Scrolling to it would take the text away.
  if (buttonHadFocus) dom.cancel.focus({ preventScroll: true });
  if (state.model.status === 'absent') navigator.storage?.persist?.().catch(() => {});

  try {
    await loadModel(options);
    // The text may have changed during a long download: read what is there now.
    const { lang, voiceId, steps, speed } = draft;
    const text = draft.text.trim();
    if (!isSpeakable(text)) {
      state.error = { key: 'error_no_text' };
      return;
    }
    state.job.voiceId = voiceId;
    const result = await engine.synthesize({ text, lang, voiceId, steps, speed, silence: CHUNK_PAUSE_SEC }, options);
    state.unsupported = result.unsupported;
    await addClip({
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      text, lang, voiceId, steps, speed,
      durationSec: result.durationSec,
      elapsedSec: result.elapsedSec,
      peaks: result.peaks,
      wav: new Blob([result.wav], { type: 'audio/wav' })
    });
  } catch (error) {
    if (error.code !== 'aborted') {
      console.error(error);
      state.error = errorFor(error, state.job.phase === 'generate' ? 'error_generation' : 'loader_error');
    }
    await refreshModelStatus();
  } finally {
    const cancelHadFocus = document.activeElement === dom.cancel;
    state.job = null;
    renderDock();
    if (cancelHadFocus) dom.generate.focus({ preventScroll: true });
  }
}

/** After a cancel or failure, show what is really saved and loaded. */
async function refreshModelStatus() {
  try {
    const { complete, backend, savedBytes, persisted } = await engine.status();
    Object.assign(state.model, { status: complete ? 'ready' : 'absent', backend, savedBytes, persisted });
  } catch (error) {
    console.error(error);
    Object.assign(state.model, { status: 'absent', backend: null });
  }
}

async function forgetModel() {
  if (!confirm(t('model_forget_confirm', { size: formatMegabytes(state.model.savedBytes) }))) return;
  stopPreview();
  try {
    const { savedBytes } = await engine.forget();
    Object.assign(state.model, { status: 'absent', backend: null, savedBytes, persisted: true });
    renderDock();
    showToast(t('model_forgotten'));
  } catch (error) {
    console.error(error);
    setError({ key: 'loader_error', params: { error: error.message } });
  }
}

/* ================== Voice preview ================== */

const previewAudio = new Audio();
const previewUrls = new Map();
let previewController = null;

function stopPreview() {
  previewController?.abort();
  previewController = null;
  previewAudio.pause();
  voicePicker.update({ preview: null });
}

/** Languages without a recorded sample: read the start of the visitor's text. */
async function renderPreview(voiceId, lang, signal) {
  const text = chunkText(draft.text, Math.min(100, chunkLimit(lang)))[0] ?? '';
  const key = JSON.stringify([voiceId, lang, text]);
  if (previewUrls.has(key)) return previewUrls.get(key);
  // Another tab may have deleted the saved model. A preview never downloads it.
  if (isSpeakable(text) && !state.job) await refreshModelStatus();
  signal.throwIfAborted();
  if (!isSpeakable(text) || state.job || (state.model.status !== 'ready' && !state.model.backend)) {
    // The voice still sounds like itself in the language of the page.
    return voiceSampleUrl(getLocale(), voiceId);
  }
  // Returns at once while the model is loaded, and rebuilds it after a failure.
  await loadModel({ signal });
  renderDock();
  const { wav } = await engine.synthesize({ text, lang, voiceId, ...PREVIEW_SETTINGS }, { signal });
  previewUrls.set(key, URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
  return previewUrls.get(key);
}

let previewingVoice = null;
async function togglePreview(voiceId) {
  const wasActive = previewController !== null && previewingVoice === voiceId;
  stopPreview();
  if (wasActive) return;

  const { lang } = draft;
  const recorded = SAMPLES[lang] ? voiceSampleUrl(lang, voiceId) : null;
  setError(null);
  clipList.pause();
  const controller = new AbortController();
  previewController = controller;
  previewingVoice = voiceId;
  voicePicker.update({ preview: { voiceId, phase: 'loading' } });
  try {
    const url = recorded ?? await renderPreview(voiceId, lang, controller.signal);
    if (controller.signal.aborted) return;
    previewAudio.src = url;
    await previewAudio.play();
    if (controller.signal.aborted) return;
    voicePicker.update({ preview: { voiceId, phase: 'playing' } });
  } catch (error) {
    if (controller.signal.aborted) return;
    stopPreview();
    console.error(error);
    if (recorded) {
      setError({ key: 'error_sample' });
      return;
    }
    await refreshModelStatus();
    setError(errorFor(error, 'error_preview'));
  }
}

/* ================== Saved clips ================== */

async function addClip(clip) {
  state.clips = [clip, ...state.clips];
  await saveClips([clip]);
  renderLibrary();
  dom.announcer.textContent = t('phase_done');
  clipList.play(clip);
}

async function removeClips(removed) {
  const ids = removed.map((clip) => clip.id);
  const hadFocus = dom.library.contains(document.activeElement);
  state.clips = state.clips.filter((clip) => !ids.includes(clip.id));
  renderLibrary();
  // The button that was pressed is gone. Keep keyboard users in the library.
  if (hadFocus) $('#outputTitle').focus({ preventScroll: true });
  showToast(t('clips_removed', { count: removed.length }), async () => {
    state.clips = [...state.clips, ...removed].sort((a, b) => b.createdAt - a.createdAt);
    await saveClips(removed);
    renderLibrary();
  });
  ids.forEach((id) => state.unsavedClips.delete(id));
  await clipsDb.remove(ids).catch(console.error);
}

/** A clip that cannot be saved still plays and downloads; the page says so. */
async function saveClips(clips) {
  for (const { id } of clips) state.unsavedClips.add(id);
  try {
    await clipsDb.put(clips);
    for (const { id } of clips) state.unsavedClips.delete(id);
  } catch (error) {
    console.error(error);
  }
}

/* ================== Toast ================== */

let toastTimer = 0;
function showToast(message, onUndo) {
  clearTimeout(toastTimer);
  const hide = () => {
    clearTimeout(toastTimer);
    dom.toast.replaceChildren();
  };
  const undo = onUndo
    && el('button', { class: 'text-btn', type: 'button', onclick: () => { hide(); onUndo(); } }, t('undo'));
  dom.toast.replaceChildren(el('span', {}, message), ...(undo ? [undo] : []));
  toastTimer = setTimeout(hide, TOAST_MS);
}

/* ================== Wiring ================== */

function wireEvents() {
  dom.text.addEventListener('input', () => setText(dom.text.value));
  // Typing or pasting into an untouched example replaces it. A click moves the
  // caret after focus, so the first click selects once more.
  let justFocused = false;
  const selectSample = () => { if (isSample(dom.text.value)) dom.text.select(); };
  dom.text.addEventListener('focus', () => { justFocused = true; selectSample(); });
  dom.text.addEventListener('click', () => {
    if (justFocused && dom.text.selectionStart === dom.text.selectionEnd) selectSample();
    justFocused = false;
  });
  dom.clearText.addEventListener('click', clearText);
  document.addEventListener('keydown', (event) => {
    if (event.isComposing || event.repeat) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      generateSpeech();
    } else if (event.key === 'Escape' && state.job) {
      cancelJob();
    }
  });

  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => setLang(button.dataset.lang));
  });
  dom.langSelect.addEventListener('change', () => dom.langSelect.value && setLang(dom.langSelect.value));
  document.querySelectorAll('[data-tag]').forEach((button) => {
    button.addEventListener('click', () => {
      const { selectionEnd } = dom.text;
      dom.text.setRangeText(button.dataset.tag, selectionEnd, selectionEnd, 'end');
      dom.text.focus();
      setText(dom.text.value);
      showToast(t(`tag_hint_${button.dataset.tag.slice(1, -1)}`));
    });
  });

  for (const [input, key, range] of [[dom.steps, 'steps', STEPS], [dom.speed, 'speed', SPEED]]) {
    input.addEventListener('input', () => {
      draft[key] = clampNumber(input.value, range);
      draftChanged();
      renderSettings();
    });
  }

  dom.fileInput.addEventListener('change', async () => {
    const [file] = dom.fileInput.files;
    if (file) await openFile(file);
    dom.fileInput.value = '';
  });
  const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
  for (const type of ['dragenter', 'dragover']) {
    dom.textWrap.addEventListener(type, (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dom.textWrap.classList.add('is-dragover');
    });
  }
  for (const type of ['dragleave', 'drop']) {
    dom.textWrap.addEventListener(type, () => dom.textWrap.classList.remove('is-dragover'));
  }
  dom.textWrap.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return; // dragged text keeps its normal behaviour
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  });

  dom.generate.addEventListener('click', generateSpeech);
  dom.cancel.addEventListener('click', cancelJob);
  dom.hearClip.addEventListener('click', () => clipList.play(state.clips[0]));
  dom.clearClips.addEventListener('click', () => removeClips(state.clips));
  dom.forgetModel.addEventListener('click', forgetModel);
  $('#copyCli').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#cliCommands').textContent);
      showToast(t('cli_copied'));
    } catch {
      showToast(t('cli_copy_failed'));
    }
  });

  document.querySelectorAll('.locale-opt').forEach((button) => {
    button.addEventListener('click', () => setLocale(button.dataset.locale));
  });
  window.addEventListener('locale-changed', renderAll);
  window.addEventListener('pagehide', () => saveDraft(draft));
  previewAudio.addEventListener('ended', stopPreview);
}

async function restoreClips() {
  try {
    const saved = await clipsDb.all();
    const known = new Set(state.clips.map((clip) => clip.id));
    state.clips = [...state.clips, ...saved.filter((clip) => !known.has(clip.id))];
  } catch (error) {
    console.error(error);
    state.clipsReadable = false;
  }
  renderLibrary();
}

dom.text.value = draft.text;
voicePicker.update({ voiceId: draft.voiceId });
wireEvents();
renderAll();
restoreClips();
refreshModelStatus().then(renderDock);
