// The list of generated clips and its player. One <audio> element serves every
// row, so starting a clip always stops the one before it.
import { clipFileName, formatClock, waveformPath } from '../domain/clips.js';
import { writeWavFile } from '../helper.js';
import { findVoice } from '../domain/voices.js';
import { getLocale, languageName, t } from '../i18n.js';
import { el, icon, svg } from './dom.js';

const LONG_TEXT = 90;

/** A few silent samples as a WAV file. */
function silence() {
  return URL.createObjectURL(new Blob([writeWavFile(new Float32Array(64), 44100)], { type: 'audio/wav' }));
}

/**
 * @param onReuse  (clip) => void, load its text and settings into the editor
 * @param onRemove (clip) => void
 * @param onPlay   () => void, called when a clip starts
 */
export function createClipList(root, { onReuse, onRemove, onPlay }) {
  const audio = new Audio();
  const urls = new Map();
  let clips = [];
  let current = null;

  const rowOf = (clip) => clip && root.querySelector(`[data-clip-id="${clip.id}"]`);

  function urlOf(clip) {
    if (!urls.has(clip.id)) urls.set(clip.id, URL.createObjectURL(clip.wav));
    return urls.get(clip.id);
  }

  function select(clip) {
    if (current?.id === clip.id) return;
    const previous = current;
    current = clip;
    audio.src = urlOf(clip);
    if (previous) syncRow(previous);
  }

  function play(clip) {
    select(clip);
    // Playback may still be refused. The row then simply stays paused.
    audio.play().catch(() => syncRow(clip));
  }

  function toggle(clip) {
    if (current?.id === clip.id && !audio.paused) audio.pause();
    else play(clip);
  }

  function seek(clip, seconds) {
    select(clip);
    audio.currentTime = seconds;
    syncRow(clip);
  }

  function syncRow(clip) {
    const row = rowOf(clip);
    if (!row) return;
    const isCurrent = current?.id === clip.id;
    const isPlaying = isCurrent && !audio.paused;
    const position = isCurrent ? Math.min(audio.currentTime, clip.durationSec) : 0;
    const time = `${formatClock(position)} / ${formatClock(clip.durationSec)}`;
    const button = row.querySelector('.clip-play');
    const slider = row.querySelector('.wave-seek');

    row.classList.toggle('is-playing', isPlaying);
    button.setAttribute('aria-label', t(isPlaying ? 'clip_pause' : 'clip_play'));
    slider.value = position;
    slider.setAttribute('aria-valuetext', time);
    row.querySelector('.wave').style.setProperty('--played', `${(position / clip.durationSec) * 100}%`);
    row.querySelector('.clip-time').textContent = time;
  }

  function renderWave(clip) {
    const shape = () => svg('svg', { viewBox: `0 0 ${clip.peaks.length} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      svg('path', { d: waveformPath(clip.peaks) }));
    return el('div', { class: 'wave' },
      el('span', { class: 'wave-base' }, shape()),
      el('span', { class: 'wave-played' }, shape()),
      el('input', {
        class: 'wave-seek', type: 'range', min: 0, max: clip.durationSec, step: 'any', value: 0,
        'aria-label': t('clip_seek'),
        oninput: (event) => seek(clip, Number(event.target.value)),
        onkeydown: (event) => {
          const jump = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
          if (!jump) return;
          event.preventDefault();
          const from = current?.id === clip.id ? audio.currentTime : 0;
          seek(clip, Math.min(clip.durationSec, Math.max(0, from + jump)));
        }
      }));
  }

  function renderText(clip) {
    const isLong = clip.text.length > LONG_TEXT || clip.text.includes('\n');
    if (!isLong) return el('p', { class: 'clip-text', lang: clip.lang }, clip.text);
    return el('details', { class: 'clip-text' },
      el('summary', {},
        el('span', { class: 'clip-excerpt', lang: clip.lang }, clip.text.slice(0, 160)),
        el('span', { class: 'clip-more when-closed' }, t('transcript_toggle')),
        el('span', { class: 'clip-more when-open' }, t('transcript_close'))),
      el('p', { class: 'clip-full', lang: clip.lang }, clip.text));
  }

  function renderClip(clip) {
    const meta = [
      findVoice(clip.voiceId)?.label ?? clip.voiceId,
      languageName(clip.lang),
      t('clip_speed', { speed: clip.speed.toFixed(2) }),
      new Date(clip.createdAt).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }),
      t('output_gen_stat', { seconds: clip.elapsedSec.toFixed(1) })
    ];
    const action = (name, label, props) => el(props.href ? 'a' : 'button',
      { class: name === 'download' ? 'chip' : 'ghost-btn', ...(props.href ? {} : { type: 'button' }), ...props }, icon(name, 16), el('span', {}, label));

    return el('li', { class: 'clip', 'data-clip-id': clip.id },
      el('button', { class: 'round-btn clip-play', type: 'button', onclick: () => toggle(clip) },
        icon('play', 20), icon('pause', 20)),
      el('div', { class: 'clip-body' },
        renderText(clip),
        el('p', { class: 'clip-meta' }, ...meta.map((part) => el('span', {}, part))),
        el('div', { class: 'clip-player' }, renderWave(clip), el('span', { class: 'clip-time' })),
        el('div', { class: 'clip-actions' },
          action('download', t('btn_download'), { href: urlOf(clip), download: clipFileName(clip) }),
          action('external', t('btn_open_tab'), { href: urlOf(clip), target: '_blank', rel: 'noopener' }),
          action('edit', t('clip_reuse'), { onclick: () => onReuse(clip) }),
          action('trash', t('clip_delete'), { onclick: () => onRemove(clip) }))));
  }

  function forgetMissing() {
    const kept = new Set(clips.map((clip) => clip.id));
    if (current && !kept.has(current.id)) {
      audio.pause();
      audio.removeAttribute('src');
      current = null;
    }
    for (const [id, url] of urls) {
      if (kept.has(id)) continue;
      URL.revokeObjectURL(url);
      urls.delete(id);
    }
  }

  audio.addEventListener('play', () => {
    if (!current) return; // the silent start of allowSound
    onPlay();
    followPlayback();
  });
  for (const type of ['play', 'pause', 'ended', 'seeked', 'loadedmetadata']) {
    audio.addEventListener(type, () => current && syncRow(current));
  }

  /** Move the playhead every frame. `timeupdate` alone fires about 4 times a second. */
  function followPlayback() {
    if (!current || audio.paused) return;
    syncRow(current);
    requestAnimationFrame(followPlayback);
  }

  return {
    /**
     * Call this inside a tap. Phones only let a page start sound later on an
     * <audio> element that a tap has already started once.
     */
    allowSound() {
      if (current) return;
      audio.src = silence();
      audio.play().catch(() => {});
    },
    render(nextClips = clips) {
      clips = nextClips;
      forgetMissing();
      root.replaceChildren(...clips.map(renderClip));
      clips.forEach(syncRow);
    },
    play(clip) {
      play(clip);
      rowOf(clip)?.scrollIntoView({ block: 'nearest' });
    },
    pause: () => audio.pause()
  };
}
