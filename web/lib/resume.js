// Riprendi (6.20; the whole roll since the Provino): the photos last open on a phone, each with its edits and its undo, kept in this browser. iOS
// closes a page in the background whenever it wants the memory, and until 6.19 the photo and everything done to it went with it (the desktop's
// Libreria keeps its own index, library.js). Offered on the welcome, never opened by itself: a photo that closed the page would close it again at
// every start. The files are kept whole, they may not be reachable again (the browser gets a copy from Photos, not its place), one written at a
// time, the photo in hand first; the next roll replaces them. They stay on the device.
import { lastRoll, putFile, putRoll, dropRoll } from './catalog.js';
import { howMany, isMovie } from './cine.js';
import { DESK } from './util.js';
import { ACTION_MS } from './pill.js';

// A video is kept whole up to this (8.18), bytes, and only with as much again left free: ~2 minutes of an iPhone's 1080p. A choice, not tried on the phone; a bigger one
// keeps its settings alone, for when it is opened again.
const MOVIE_MAX = 300e6;
const fits = async ({ size }) => { const d = await navigator.storage?.estimate?.().catch(() => null); return size <= MOVIE_MAX && !!d?.quota && d.quota - d.usage > 2 * size; };

const KEEP_MS = 1000;   // after the last render: past a run of − / + steps (ui2.js STEP_MS 600), so that it stays one undo step (a choice)

/** `api`: { photo(); steady(): nothing is opening, landing or being put back; roll(): { cur, items, lost } (rollview.js kept); open(roll); log }.
 * Returns { changed(): call it after each full render, each redraw of the frame and the dust, each change of the roll;
 * forget(): the roll is gone; waiting(): null, or what opens the roll still offered on the welcome: another begun in its place gives it back for a while, and is not written over it before }. */
export function initResume(box, api) {
  let timer = 0, busy = false, left = null, until = 0, era = 0;   // left: the roll offered, neither taken nor refused; until: when the one begun in its place may replace it; era: another after each forget()
  const stored = new Set(), refused = new Set();   // the ids whose file is kept, and those the browser would not take (no room)
  async function keep() {
    clearTimeout(timer); timer = 0;
    if (DESK.matches || !api.photo()?.after) return;
    if (busy || !api.steady()) { changed(); return; }
    if (left) {
      until ||= performance.now() + ACTION_MS;
      if (performance.now() < until) { changed(); return; }
      left = null;
    }
    busy = true;
    const my = era;
    try {
      const { cur, items, lost } = api.roll();
      // what is kept already, at once: the edits first, then the files still missing, from the photo in hand on
      await write(cur, items, lost);
      for (const it of [...items.slice(cur), ...items.slice(0, cur)]) {
        if (stored.has(it.id) || refused.has(it.id)) continue;
        if (isMovie(it.file) && !await fits(it.file)) { refused.add(it.id); await write(cur, items, lost); continue; }
        try { await putFile(it.id, it.file); if (my !== era) return; stored.add(it.id); } catch (e) { refused.add(it.id); api.log(`riprendi: ${it.file.name} not kept (${e?.message || e})`); continue; }
        await write(cur, items, lost);
      }
    } catch (e) { api.log(`riprendi: not kept (${e?.message || e})`); } finally { busy = false; }
  }
  async function write(cur, items, lost) {
    const here = items.filter((it) => stored.has(it.id) || refused.has(it.id) && isMovie(it.file));
    if (!here.length) return;
    await putRoll({ cur: Math.max(0, here.indexOf(items[cur])), of: items.length, items: [...here.map(({ file, ...it }) => ({ ...it, name: file.name, gone: !stored.has(it.id) })), ...lost] });
    const ids = new Set(here.map((it) => it.id));
    for (const id of stored) if (!ids.has(id)) stored.delete(id);   // putRoll dropped their files
  }
  function changed() { clearTimeout(timer); timer = setTimeout(keep, KEEP_MS); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });

  (async () => {
    const r = DESK.matches ? null : await lastRoll();
    if (!r || api.photo()) return;
    const n = r.items.length, back = r.lost ?? [], it = r.items[r.cur] ?? back[0], src = it.look ? URL.createObjectURL(it.look) : '', done = () => { box.hidden = true; box.replaceChildren(); URL.revokeObjectURL(src); };
    box.innerHTML = '<button class="u2go" id="u2resume"><img alt=""><span><b></b><i></i></span></button><button class="u2ib" id="u2forget" aria-label="Non riprendere">✕</button>';
    box.querySelector('b').textContent = !n ? 'Riapri il video' : n > 1 ? 'Riprendi il rullino' : 'Riprendi';
    if (src) box.querySelector('img').src = src; else box.querySelector('img').hidden = true;
    const lost = !back.length ? '' : ` · ${back.length > 1 ? 'i video grandi vanno riaperti' : 'un video grande va riaperto'}`, less = r.of > n + back.length;
    box.querySelector('i').textContent = !n ? `${it.name}: ritrova le sue modifiche` : n > 1 || r.of > n ? `${howMany(n, r.items.filter((x) => isMovie(x.file)).length)}${less ? ` su ${r.of}: per le altre non c’era spazio` : ''}${lost}` : it.name;
    box.hidden = false; left = r;
    box.querySelector('#u2resume').onclick = take;
    box.querySelector('#u2forget').onclick = () => { left = null; done(); dropRoll(); };
  })();
  function take() {
    const r = left; if (!r) return;
    left = null; until = 0; URL.revokeObjectURL(box.querySelector('img')?.src ?? ''); box.hidden = true; box.replaceChildren();
    for (const x of r.items) if (x.id) stored.add(x.id);
    api.open(r);
  }
  /** Nothing is kept any more: the roll was taken away. */
  function forget() { clearTimeout(timer); timer = 0; era++; stored.clear(); refused.clear(); dropRoll(); }
  return { changed, forget, waiting: () => left && take };
}
