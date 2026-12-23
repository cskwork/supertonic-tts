// Voice catalog shared by the web app and the CLI. Every voice works with every
// language: the voice provides the timbre, the language tag the pronunciation.
export const VOICES = [
  { id: 'F1', label: 'Mina',  gender: 'female' },
  { id: 'F2', label: 'Sora',  gender: 'female' },
  { id: 'F3', label: 'Yuna',  gender: 'female' },
  { id: 'M1', label: 'Aiden', gender: 'male'   },
  { id: 'M2', label: 'Hiro',  gender: 'male'   },
  { id: 'M3', label: 'Leo',   gender: 'male'   }
];

export const DEFAULT_VOICE_ID = 'F1';

export function findVoice(id) {
  return VOICES.find((voice) => voice.id === id) ?? null;
}
