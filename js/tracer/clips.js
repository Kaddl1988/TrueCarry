// Clip-Archiv in IndexedDB (Videos sind zu groß für localStorage). Metadaten und Videodaten getrennt,
// damit die Archiv-Übersicht schnell lädt.
const DB = 'truecarry-media';

let dbPromise = null;
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta', { keyPath: 'id' });
      req.result.createObjectStore('blobs');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    fn(tx, (r) => { result = r; });
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen – Speicher voll?'));
  });
}

export async function saveClip(meta, blob) {
  await run(['meta', 'blobs'], 'readwrite', (tx) => {
    tx.objectStore('meta').put(meta);
    if (blob) tx.objectStore('blobs').put(blob, meta.id);
  });
}

export async function listClips() {
  const all = await run(['meta'], 'readonly', (tx, set) => {
    const req = tx.objectStore('meta').getAll();
    req.onsuccess = () => set(req.result);
  });
  return (all ?? []).sort((a, b) => b.date - a.date);
}

export async function getClip(id) {
  return run(['meta', 'blobs'], 'readonly', (tx, set) => {
    const out = {};
    const m = tx.objectStore('meta').get(id);
    const b = tx.objectStore('blobs').get(id);
    m.onsuccess = () => { out.meta = m.result; set(out); };
    b.onsuccess = () => { out.blob = b.result; set(out); };
  });
}

export async function deleteClip(id) {
  await run(['meta', 'blobs'], 'readwrite', (tx) => {
    tx.objectStore('meta').delete(id);
    tx.objectStore('blobs').delete(id);
  });
}

export async function storageInfo() {
  if (!navigator.storage?.estimate) return null;
  const { usage, quota } = await navigator.storage.estimate();
  return { usageMB: Math.round(usage / 1048576), quotaMB: Math.round(quota / 1048576) };
}
