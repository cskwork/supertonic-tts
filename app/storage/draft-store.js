import { parseDraft } from '../domain/draft.js';

const KEY = 'supertonic.draft';

export function loadDraft() {
  try {
    return parseDraft(localStorage.getItem(KEY));
  } catch {
    return parseDraft(null); // storage blocked
  }
}

export function saveDraft(draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    /* storage blocked or full: the draft just isn't remembered */
  }
}
