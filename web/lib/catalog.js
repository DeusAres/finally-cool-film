// Libreria's index (user 2026-12-06: "aggiungi indice", the library kept across a reload, as Lightroom's catalog): in this
// browser's IndexedDB, no DOM. One record per photo, keyed by name | size | date (library.js keyOf: the same file when picked
// again): its settings (UI 2 snapshot), the defaults it opened with, a pending patch, the last preset's name, its star rating
// and its look thumbnail (a small JPEG). The pixels are never stored: a photo is found again through its folder (Chrome /
// Edge: the folder handle is kept, the browser asks once to read it again) or by adding the same file again.
const DB = 'fcf-library', VERSION = 1;

let db = null;
function opened() {
  return db || (db = new Promise((ok, ko) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('photos', { keyPath: 'key' });
      r.result.createObjectStore('dirs', { keyPath: 'id', autoIncrement: true });   // { id, name, handle }
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  }));
}
/** One request on `store` (mode 'readonly' / 'readwrite'), as a promise of its result. */
async function req(store, mode, fn) {
  const t = (await opened()).transaction(store, mode), r = fn(t.objectStore(store));
  return new Promise((ok, ko) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error); });
}

/** Every photo record. Storage blocked (a private window): none. */
export const allPhotos = () => req('photos', 'readonly', (s) => s.getAll()).catch(() => []);
export const putPhoto = (rec) => req('photos', 'readwrite', (s) => s.put(rec)).catch(() => {});
export const deletePhotos = (keys) => req('photos', 'readwrite', (s) => { keys.forEach((k) => s.delete(k)); return s.count(); }).catch(() => {});
/** The kept folders: [{ id, name, handle }] (FileSystemDirectoryHandle; Chrome / Edge). */
export const allDirs = () => req('dirs', 'readonly', (s) => s.getAll()).catch(() => []);
/** Keep `handle` (the same folder picked again keeps its id); resolves to its id. */
export async function putDir(handle) {
  for (const d of await allDirs()) if (await d.handle.isSameEntry(handle).catch(() => false)) return d.id;
  return req('dirs', 'readwrite', (s) => s.add({ name: handle.name, handle }));
}
