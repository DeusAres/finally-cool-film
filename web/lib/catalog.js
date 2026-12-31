// Libreria's index (user 2026-12-06: "aggiungi indice", the library kept across a reload, as Lightroom's catalog): in this
// browser's IndexedDB, no DOM. One record per photo, keyed by name | size | date (library.js keyOf: the same file when picked
// again): its settings (UI 2 snapshot), the defaults it opened with, a pending patch, the last preset's name, its star rating
// and its look thumbnail (a small JPEG). The pixels are never stored: a photo is found again through its folder (Chrome /
// Edge: the folder handle is kept, the browser asks once to read it again) or by adding the same file again.
/** The database `name` (version 1, its stores made by `make`), opened on first use: one request on a store (mode 'readonly' /
 * 'readwrite'), as a promise of its result. */
function database(name, make) {
  let db = null;
  const opened = () => db ??= new Promise((ok, ko) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => make(r.result);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  return async (store, mode, fn) => {
    const t = (await opened()).transaction(store, mode), r = fn(t.objectStore(store));
    return new Promise((ok, ko) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error); });
  };
}
const req = database('fcf-library', (db) => {
  db.createObjectStore('photos', { keyPath: 'key' });
  db.createObjectStore('dirs', { keyPath: 'id', autoIncrement: true });   // { id, name, handle }
});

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

// The phone's last roll (resume.js), one photo or many, in a database of its own: a new store in the Libreria's would have to wait for every
// open tab. 'roll': { cur, of: how many it had, items: [{ id, name, look, … rollview.js kept() }] }, 'file:<id>': its photos' Files; until 6.30
// one photo, 'file' and 'edit'.
const last = database('fcf-last', (db) => db.createObjectStore('last'));
export const putFile = (id, file) => last('last', 'readwrite', (s) => s.put(file, `file:${id}`));
/** Keep `roll`, whose files are already there, and only them. */
export const putRoll = (roll) => last('last', 'readwrite', (s) => {
  const keep = new Set(['roll', ...roll.items.map((it) => `file:${it.id}`)]), all = s.getAllKeys();
  all.onsuccess = () => { for (const k of all.result) if (!keep.has(k)) s.delete(k); };
  return s.put(roll, 'roll');
});
export const dropRoll = () => last('last', 'readwrite', (s) => s.clear()).catch(() => {});
/** { cur, of, items: [{ file, … }], lost: [{ name, … }] }, or null. */
export async function lastRoll() {
  const get = (k) => last('last', 'readonly', (s) => s.get(k));
  try {
    const roll = await get('roll');
    if (!roll) { const file = await get('file'), edit = await get('edit'); return file && edit ? { cur: 0, of: 1, items: [{ file, ...edit }] } : null; }
    const items = [];
    const lost = [];   // a video too big to keep: its settings, found again when it is opened again (rollview.js)
    for (const it of roll.items) { const file = await get(`file:${it.id}`); if (file) items.push({ file, ...it }); else if (it.gone) lost.push(it); }
    return items.length || lost.length ? { ...roll, items, lost, cur: Math.max(0, items.findIndex((it) => it.id === roll.items[roll.cur]?.id)) } : null;
  } catch { return null; }
}

// The JPEGs of a roll developed together (roll.js) until they are saved, in a database of their own for the same reason.
const roll = database('fcf-roll', (db) => db.createObjectStore('done', { autoIncrement: true }));   // the Files
/** Keep the finished `file` (`first`: a new roll, the last one's go) and give back the stored copy, whose bytes are on the disk and not
 * in the page's memory; the file itself where the browser keeps nothing. */
export async function keepDone(file, first) {
  try {
    if (first) await dropDone();
    const key = await roll('done', 'readwrite', (s) => s.put(file));
    return await roll('done', 'readonly', (s) => s.get(key)) ?? file;
  } catch { return file; }
}
export const allDone = () => roll('done', 'readonly', (s) => s.getAll()).catch(() => []);
export const dropDone = () => roll('done', 'readwrite', (s) => s.clear()).catch(() => {});

// A finished video (movie.js), until it is saved: minutes of it (300 MB each) are too much for the page's memory, so it is written straight to a file of
// the browser's private folder. Each has its own name: the one before may still be waiting for its Salva while the next is made.
const MADE = 'video-sviluppato', LOCK = 'fcf_video';
const folder = () => navigator.storage.getDirectory();
const made = new Set();   // the names of this page's finished ones
let held = false;         // this page has videos: another one that starts does not take them for left over
const hold = () => { if (!held) { held = true; navigator.locks?.request(LOCK, { mode: 'shared' }, () => new Promise(() => {})); } };
/** An empty file for the video that will be saved as `as`: { handle, keep(): it is finished, and takes the place of the last one; drop() }. */
export async function newMade(as) {
  hold();
  const dir = await folder(), name = `${MADE}-${Date.now()}-${as}`, handle = await dir.getFileHandle(name, { create: true });
  return { handle, keep: async () => { await dropMade(); made.add(name); }, drop: () => dir.removeEntry(name).catch(() => {}) };
}
/** This page's finished videos go: saved, or another one is there. */
export async function dropMade() { for (const name of made) { made.delete(name); await (await folder()).removeEntry(name).catch(() => {}); } }
/** At the start: the finished video of a page that was closed before it saved it, this page's from now on (a File under its own name; null: none, or another
 * page's: the lock). One left half way has no bytes yet (a file is written when it is closed) and goes. */
export async function leftMade() {
  let left = null;
  await navigator.locks?.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    const dir = await folder(), names = [];
    for await (const name of dir.keys()) if (name.startsWith(MADE)) names.push(name);
    names.sort();   // by their time: the last one made is the one to give back
    for (const name of names.reverse()) {
      const f = left ? null : await (await dir.getFileHandle(name)).getFile();
      if (f?.size) { left = new File([f], name.replace(/^video-sviluppato-\d+-?/, '') || 'video.mp4', { type: 'video/mp4' }); made.add(name); } else await dir.removeEntry(name).catch(() => {});
    }
  }).catch(() => {});   // no private folder (a private window)
  if (left) hold();
  return left;
}
