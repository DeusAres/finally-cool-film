// The Android app (user 2026-12-11: an APK for the tablet, the library read through Android's own folder access instead of a
// copy of every photo): a WebView on the published site, with a native bridge (window.FcfAndroid, only there). In a browser
// none of this runs: APP is false and nothing here is called.
// - folders: picked with Android's folder picker; the app keeps the permission, so a folder is read again after a restart
//   without asking (the browser's webkitdirectory copied the files and forgot the folder on a reload);
// - files: a SafFile is the file's name, size, date and a same-origin URL the app streams from the original (__saf/); its bytes
//   are read only when needed: a ranged read for the header (stars, type), the whole file for a thumbnail or an open;
// - saving: the app writes into the gallery (Pictures/finally cool film) or Download/ (a WebView ignores <a download>).
const B = typeof window !== 'undefined' ? window.FcfAndroid : undefined;
export const APP = !!B;

// the bridge's async answers: native calls window.__fcfCb(id, json)
const pending = new Map();
let cbSeq = 0;
if (APP) window.__fcfCb = (id, v) => { const r = pending.get(id); pending.delete(id); r?.(v); };
const call = (fn, ...args) => new Promise((ok) => { const id = `c${++cbSeq}`; pending.set(id, ok); B[fn](...args, id); });

/** Android's folder picker: { id, name } (id: the folder's tree URI), null when cancelled. */
export const pickFolder = () => call('pickFolder');
/** The folders the app may still read: [{ id, name }]. */
export const folders = () => JSON.parse(B.folders() || '[]');
/** Every file under folder `id` (subfolders too) as SafFiles. */
export async function listFolder(id) {
  const r = await call('listFolder', id);
  if (!Array.isArray(r)) throw new Error(r?.error || 'cartella non leggibile');
  return r.map((x) => new SafFile(x));
}

// Opened files, the last FILES_KEEP: the same SafFile gives the same File while kept (app.js prefetch and the library's open
// match a decode by its File), then is read again. Library's PHOTO_KEEP (6) + app.js PREFETCH_MAX (2): a choice.
const FILES_KEEP = 8;
let kept = [];

/** A file in a picked folder: what the library needs of a File (name, size, type, lastModified, slice().arrayBuffer()) without
 * its bytes; file() reads it whole when a decode needs a real File (workers take Files only). */
export class SafFile {
  constructor({ name, size, lastModified, type, url }) {
    Object.assign(this, { name, size: +size || 0, lastModified: +lastModified || 0, type: type || '', url });
  }
  /** Bytes [a, b) (b omitted: to the end): a ranged read from the app, not the whole file. */
  slice(a = 0, b = this.size) {
    const end = Math.min(b, this.size) - 1;
    return { arrayBuffer: () => (end < a ? Promise.resolve(new ArrayBuffer(0))
      : fetch(this.url, { headers: { Range: `bytes=${a}-${end}` } }).then(ok).then((r) => r.arrayBuffer()).then((buf) => buf.slice(0, end - a + 1))) };
  }
  arrayBuffer() { return this.slice().arrayBuffer(); }
  /** The whole file as a File; `keep`: kept for the last FILES_KEEP asked (a decode), not for a thumbnail (read once). */
  async file(keep = true) {
    let k = kept.find((x) => x.s === this);
    const read = () => fetch(this.url).then(ok).then((r) => r.blob()).then((b) => new File([b], this.name, { type: this.type, lastModified: this.lastModified }));
    if (!k && !keep) return read();
    if (!k) k = { s: this, f: read() };
    kept = [k, ...kept.filter((x) => x !== k)].slice(0, FILES_KEEP);
    k.f.catch(() => { kept = kept.filter((x) => x !== k); });   // a failed read is tried again next time
    return k.f;
  }
}
const ok = (r) => { if (!r.ok) throw new Error(`file non leggibile (${r.status})`); return r; };
/** A File for `f`: itself, or a SafFile read whole (`keep`: see SafFile.file). */
export const fileOf = (f, keep = true) => (f instanceof SafFile ? f.file(keep) : Promise.resolve(f));

// Logs (user 2026-12-11: "Salva log", into a folder chosen on the tablet): a text file per press. LOGS: this APK has them
// (an APK built before 4.79 has not: no buttons then).
export const LOGS = APP && typeof B.writeLog === 'function';
/** The log folder ({ id, name }) the app may still write to, or null. */
export const logFolder = () => JSON.parse(B.logFolder() || 'null');
/** Android's folder picker for the logs: { id, name }, null when cancelled. */
export const pickLogFolder = () => call('pickLogFolder');
/** Write `text` as the new file `name` in the log folder: where it went; throws when it could not. */
export function writeLog(name, text) {
  const r = B.writeLog(name, text);
  if (!r.startsWith('ok:')) throw new Error(r.replace(/^error:/, ''));
  return r.slice(3);
}

// Base64 chunks through the bridge (a string per call): 3 MB of bytes, a multiple of 3 so chunks encode independently (a choice)
const SAVE_CHUNK = 3 << 20;
/** Save `blob` as `name` through the app (the gallery for images, Download/ else); resolves to where it went. */
export async function save(blob, name) {
  const t = B.saveBegin(name, blob.type || 'application/octet-stream');
  for (let i = 0; i < blob.size; i += SAVE_CHUNK) {
    const r = B.saveChunk(t, base64(new Uint8Array(await blob.slice(i, i + SAVE_CHUNK).arrayBuffer())));
    if (r !== 'ok') throw new Error(r);
  }
  const r = B.saveEnd(t);
  if (!r.startsWith('ok')) throw new Error(r);
  return { token: t, where: r.slice(3) };
}
/** Android's share sheet for a file save() wrote. */
export const share = (token) => B.share(token);
function base64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
