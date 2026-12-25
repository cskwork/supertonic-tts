// The voice list: pick one voice, or listen to it, which picks it too.
import { VOICES } from '../domain/voices.js';
import { t } from '../i18n.js';
import { el, icon } from './dom.js';

/**
 * @param onSelect  (voiceId) => void
 * @param onPreview (voiceId) => void, also called to stop a running preview
 */
export function createVoicePicker(root, { onSelect, onPreview }) {
  let state = { voiceId: null, preview: null };
  const phaseOf = (id) => (state.preview?.voiceId === id ? state.preview.phase : 'idle');

  // The voice heard last is the one people expect to get, so listening also
  // picks it. Stopping a preview picks nothing.
  function listen(id) {
    if (phaseOf(id) === 'idle' && id !== state.voiceId) onSelect(id);
    onPreview(id);
  }

  function render() {
    root.replaceChildren(...VOICES.map(({ id, label, gender }) => el('div', { class: 'voice', 'data-voice-id': id },
      el('label', { class: 'voice-choice' },
        el('input', { type: 'radio', name: 'voice', value: id, onchange: () => onSelect(id) }),
        el('span', { class: 'voice-name' }, label,
          el('span', { class: 'voice-gender' }, t(gender === 'male' ? 'gender_male' : 'gender_female'))),
        el('span', { class: 'voice-desc' }, t(`voice_desc_${id}`))),
      el('button', { class: 'round-btn voice-preview', type: 'button', onclick: () => listen(id) },
        icon('play'), icon('stop'))
    )));
    sync();
  }

  function sync() {
    for (const row of root.children) {
      const id = row.dataset.voiceId;
      const { label } = VOICES.find((voice) => voice.id === id);
      const phase = phaseOf(id);
      const button = row.querySelector('.voice-preview');
      row.querySelector('input').checked = id === state.voiceId;
      button.dataset.phase = phase;
      const name = t(phase === 'idle' ? 'voice_preview' : 'voice_preview_stop', { name: label });
      button.setAttribute('aria-label', name);
      button.title = name;
    }
  }

  return {
    render,
    /** @param next { voiceId?, preview?: null | { voiceId, phase: 'loading'|'playing' } } */
    update(next) {
      state = { ...state, ...next };
      sync();
    }
  };
}
