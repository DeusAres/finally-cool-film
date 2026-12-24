// Riprendi (6.20): the last photo on a phone, with its edits and its undo, kept in this browser. iOS closes a page in the background
// whenever it wants the memory, and until 6.19 the photo and everything done to it went with it (the desktop's Libreria keeps its own
// index, library.js). Offered on the welcome, never opened by itself: a photo that closed the page would close it again at every start.
// The file is kept whole, the photo may not be reachable again (the browser gets a copy from Photos, not its place): one at a time,
// the next photo replaces it. It stays on the device.
import { lastPhoto, putLast, dropLast } from './catalog.js';
import { thumbFromImage } from './library.js';
import { DESK } from './util.js';

const KEEP_MS = 1000;   // after the last render: past a run of − / + steps (ui2.js STEP_MS 600), so that it stays one undo step (a choice)

/** `api`: { photo(); steady(): nothing is opening, landing or being put back; edits(): { state, hist, at }; open(record); log }.
 * Returns { changed() }: call it after each full render. */
export function initResume(box, api) {
  let timer = 0, kept = null, failed = null;   // kept: the File stored; failed: the one the browser would not take (no room)
  async function keep() {
    clearTimeout(timer); timer = 0;
    const p = api.photo();
    if (DESK.matches || !p?.after || p.file === failed) return;
    if (!api.steady()) { changed(); return; }
    const { file } = p, edit = { ...api.edits(), name: file.name, dustSeed: p.dustSeed };
    try {
      edit.look = await thumbFromImage(p.after);
      if (api.photo() !== p) return;
      await putLast(edit, file === kept ? null : file);
      kept = file;
    } catch (e) { failed = file; api.log(`riprendi: ${file.name} not kept (${e?.message || e})`); dropLast(); }   // never a photo with another one's edits
  }
  function changed() { clearTimeout(timer); timer = setTimeout(keep, KEEP_MS); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });   // also what no render follows (Polvere, Cornice)

  (async () => {
    const r = DESK.matches ? null : await lastPhoto();
    if (!r || api.photo()) return;
    const src = URL.createObjectURL(r.look), done = () => { box.hidden = true; box.replaceChildren(); URL.revokeObjectURL(src); };
    box.innerHTML = '<button class="u2go" id="u2resume"><img alt=""><span><b>Riprendi</b><i></i></span></button><button class="u2ib" id="u2forget" aria-label="Non riprendere questa foto">✕</button>';
    box.querySelector('img').src = src; box.querySelector('i').textContent = r.name;
    box.hidden = false;
    box.querySelector('#u2resume').onclick = () => { done(); kept = r.file; api.open(r); };
    box.querySelector('#u2forget').onclick = () => { done(); dropLast(); };
  })();
  return { changed };
}
