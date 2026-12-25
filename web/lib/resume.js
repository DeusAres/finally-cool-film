// Riprendi (6.20; the whole roll since the Provino): the photos last open on a phone, each with its edits and its undo, kept in this browser. iOS
// closes a page in the background whenever it wants the memory, and until 6.19 the photo and everything done to it went with it (the desktop's
// Libreria keeps its own index, library.js). Offered on the welcome, never opened by itself: a photo that closed the page would close it again at
// every start. The files are kept whole, they may not be reachable again (the browser gets a copy from Photos, not its place), one written at a
// time, the photo in hand first; the next roll replaces them. They stay on the device.
import { lastRoll, putFile, putRoll, dropRoll } from './catalog.js';
import { DESK } from './util.js';

const KEEP_MS = 1000;   // after the last render: past a run of − / + steps (ui2.js STEP_MS 600), so that it stays one undo step (a choice)

/** `api`: { photo(); steady(): nothing is opening, landing or being put back; roll(): { cur, items } (rollview.js kept); open(roll); log }.
 * Returns { changed() }: call it after each full render, each redraw of the frame and the dust, each change of the roll. */
export function initResume(box, api) {
  let timer = 0, busy = false;
  const stored = new Set(), refused = new Set();   // the ids whose file is kept, and those the browser would not take (no room)
  async function keep() {
    clearTimeout(timer); timer = 0;
    if (DESK.matches || !api.photo()?.after) return;
    if (busy || !api.steady()) { changed(); return; }
    busy = true;
    try {
      const { cur, items } = api.roll();
      // what is kept already, at once: the edits first, then the files still missing, from the photo in hand on
      await write(cur, items);
      for (const it of [...items.slice(cur), ...items.slice(0, cur)]) {
        if (stored.has(it.id) || refused.has(it.id)) continue;
        try { await putFile(it.id, it.file); stored.add(it.id); } catch (e) { refused.add(it.id); api.log(`riprendi: ${it.file.name} not kept (${e?.message || e})`); continue; }
        await write(cur, items);
      }
    } catch (e) { api.log(`riprendi: not kept (${e?.message || e})`); } finally { busy = false; }
  }
  async function write(cur, items) {
    const here = items.filter((it) => stored.has(it.id));
    if (!here.length) return;
    await putRoll({ cur: Math.max(0, here.indexOf(items[cur])), of: items.length, items: here.map(({ file, ...it }) => ({ ...it, name: file.name })) });
    const ids = new Set(here.map((it) => it.id));
    for (const id of stored) if (!ids.has(id)) stored.delete(id);   // putRoll dropped their files
  }
  function changed() { clearTimeout(timer); timer = setTimeout(keep, KEEP_MS); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });

  (async () => {
    const r = DESK.matches ? null : await lastRoll();
    if (!r || api.photo()) return;
    const n = r.items.length, it = r.items[r.cur], src = it.look ? URL.createObjectURL(it.look) : '', done = () => { box.hidden = true; box.replaceChildren(); URL.revokeObjectURL(src); };
    box.innerHTML = '<button class="u2go" id="u2resume"><img alt=""><span><b></b><i></i></span></button><button class="u2ib" id="u2forget" aria-label="Non riprendere">✕</button>';
    box.querySelector('b').textContent = n > 1 ? 'Riprendi il rullino' : 'Riprendi';
    if (src) box.querySelector('img').src = src; else box.querySelector('img').hidden = true;
    box.querySelector('i').textContent = n > 1 || r.of > n ? `${n} foto${r.of > n ? ` su ${r.of}: per le altre non c’era spazio` : ''}` : it.name;
    box.hidden = false;
    box.querySelector('#u2resume').onclick = () => { done(); for (const x of r.items) if (x.id) stored.add(x.id); api.open(r); };
    box.querySelector('#u2forget').onclick = () => { done(); dropRoll(); };
  })();
  return { changed };
}
