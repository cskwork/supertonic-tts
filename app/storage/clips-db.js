// Generated clips, kept in IndexedDB so they survive a reload. A clip is
// { id, createdAt, text, lang, voiceId, steps, speed, durationSec, elapsedSec,
//   peaks, wav: Blob }.

const DB_NAME = 'supertonic';
const STORE = 'clips';

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function open() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
  return promisify(request);
}

export function createClipsDb() {
  let db = null;

  async function transact(mode, work) {
    // A failed open must not be remembered, so the next call can try again.
    db ??= await open();
    const transaction = db.transaction(STORE, mode);
    const finished = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    const result = work(transaction.objectStore(STORE));
    await finished;
    return result;
  }

  return {
    /** Every saved clip, newest first. */
    async all() {
      const request = await transact('readonly', (store) => store.getAll());
      return request.result.sort((a, b) => b.createdAt - a.createdAt);
    },
    put: (clips) => transact('readwrite', (store) => clips.forEach((clip) => { store.put(clip); })),
    remove: (ids) => transact('readwrite', (store) => ids.forEach((id) => { store.delete(id); }))
  };
}
