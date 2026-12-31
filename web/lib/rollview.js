// The roll (the phone; user, 2026-12-24: the Provino, drawing E1): the photos picked, as a contact sheet on black, with the film and the scanner of
// them all above and the photo in hand below. One photo alone is a roll of one, opened at once. One photo is decoded and on the engine at a time
// (app.js openItem); of the others only the File, the settings, the undo and a small JPEG are kept. The thumbnails are developed when nothing
// else is (app.js developThumb).
// Whose is a change: the film, the scanner or a preset chosen from the sheet are every photo's, but a photo whose own value was already another
// one keeps it (spread); everything done on the opened photo is that photo's, until "Usa per tutte".
import { choosesCine, filmOf, scannerFor, FILM_DEFAULT } from './films.js';
import { AUTO_KEYS } from './scanauto.js';
import { LENS_IDS } from './phonelens.js';
import { FORMAT } from './sliders.js';
import { thumbFromImage } from './library.js';
import { LOOK_BAR } from './filmbands.js';
import { enter } from './motion.js';
import { DESK, signed } from './util.js';
import { ACTION_MS } from './pill.js';
import { clock, howMany, isMovie } from './cine.js';
import { svg, stepSays, lookOf, movieTag } from './ui2.js';

const QUIET_MS = 500;    // the thumbnails go on this long after the last touch (a choice: longer than between two taps of a run)
const LATER_MS = 250;    // and look again this often while the engine is taken (a choice)
const FRAME_MS = 300;    // the photo on screen: its own thumbnail this long after its last render
const KEYS = [['ev', 'Esposizione'], ['temp', 'Temperatura']];

const json = JSON.stringify;
const filmIn = (st) => filmOf(st.film).id;
/** `st` with stock `id` (a state without one is Gold 200's: app.js UI2_SNAPSHOT). */
const withFilm = (st, id, cineScan = st.cineScan) => { const { film: _, cineScan: __, ...rest } = st; return { ...rest, ...(id === FILM_DEFAULT ? {} : { film: id }), ...(choosesCine(id) && cineScan ? { cineScan } : {}) }; };

/** `api`: { ui (ui2.js's handle), open(item), now(): what the photo on screen has, develop(item): ImageData or null, idle(), landed(), whileOpening(fn, held), autoOn(): the
 * scanner's Auto is on, exporting(): an export runs, grow(img, from, here), grown(), shrink(to): between a cell and
 * the opened photo (app.js), close(): no photo on screen, forget(): nor in what Riprendi keeps, live(): the photo on screen, once open, clampEv(ev): as the slider holds it, autoEvOn, evOnFilm: Auto on a film (app.js), log(text) }.
 * An item: app.js openItem's, and { look: the thumbnail's Blob, src: its URL, of: what it was made with, wide, dead: the file does not open }. */
export function initRoll(api) {
  const { ui } = api, body = document.body;
  document.querySelector('header').insertAdjacentHTML('afterend', `<section id="u2roll" aria-label="Il rullino">
    <div class="u2rec">${LOOK_BAR}</div><div class="u2sheetg" role="listbox" aria-label="Foto e video"></div>
    <div class="u2pan"><div class="u2pt"><b></b><button class="u2msc" hidden><canvas></canvas><span></span></button></div>
      <div class="u2keys">${KEYS.map(([id, name]) => `<div><div class="u2kn">${name}</div><div class="u2k3" data-id="${id}"><button data-d="-1" aria-label="${name}: ${stepSays(id, -1)[1]}">${svg(stepSays(id, -1)[0])}</button><b></b><button data-d="1" aria-label="${name}: ${stepSays(id, 1)[1]}">${svg(stepSays(id, 1)[0])}</button></div></div>`).join('')}</div>
      <div class="u2four"><button class="u2sec" id="u2openit" aria-label="Apri: tutti i comandi">Apri</button><button class="u2sec" id="u2copyit" aria-label="Copia le impostazioni">Copia</button><button class="u2sec" id="u2pasteit" aria-label="Incolla le impostazioni">Incolla</button><button class="u2sec" id="u2dropit">Togli</button></div></div></section>`);
  const box = document.getElementById('u2roll'), grid = box.querySelector('.u2sheetg'), q = (s) => box.querySelector(s);
  let items = [], cur = 0, live = null;   // live: the item the engine has, its settings on the controls
  let bringing = 0;                       // the last photo asked for
  const seen = () => body.classList.contains('u2roll');
  const mark = (it) => { it.stale = true; };
  const shown = (it) => (it === live ? api.now() : it);
  /** No photo opens during an export (a video's takes minutes): the one asked for was taken for one that does not open. */
  const held = () => api.exporting() && !!ui.note('Aspetta: prima finisco l’esportazione', { action: 'Ok' });   // (with a button the export’s own lines do not take its place: pill.js)
  const movies = (list = items) => list.filter((it) => isMovie(it.file)).length, forAllOf = () => (movies() ? 'tutti' : 'tutte'), wordOf = (it) => (isMovie(it.file) ? 'video' : 'foto');

  // ---------- drawing ----------
  const autoOf = ({ state, meterEv, room }) => (state ? api.autoEvOn(state.film, { meterEv, room }) : undefined);   // Auto's Esposizione on its film
  const evOf = (it) => { const x = shown(it), { state, off = 0 } = x, autoEv = autoOf(x); return state?.v.ev ?? (autoEv === undefined ? null : autoEv + off); };
  const ownEv = (it) => { const ev = evOf(it), autoEv = autoOf(shown(it)); return ev !== null && autoEv !== undefined && Math.abs(ev - autoEv) > 0.05 ? FORMAT.ev(+ev, { autoEv }) : ''; };
  function cellOf(it) {
    it.cell = document.createElement('button');
    it.cell.className = 'u2fr'; it.cell.setAttribute('role', 'option');
    it.cell.innerHTML = `<span class="im"><img alt="" hidden>${isMovie(it.file) ? movieTag() : ''}</span><span class="no"><em></em><em class="ad"></em></span>`;
    it.cell.onclick = () => { const i = items.indexOf(it); if (i === cur) open(); else if (!held()) bring(i); };
    return it.cell;
  }
  function paintCell(it, i) {
    const c = it.cell ?? cellOf(it), img = c.querySelector('img');
    c.classList.toggle('cur', i === cur); c.setAttribute('aria-selected', String(i === cur));
    c.setAttribute('aria-label', `${isMovie(it.file) ? 'Video' : 'Foto'} ${i + 1}${it.dead ? ': non si apre' : ''}`);
    if (it.src && img.getAttribute('src') !== it.src) { const first = img.hidden; img.src = it.src; img.hidden = false; if (first) enter(img); }
    const { seconds } = shown(it); if (seconds) c.querySelector('.u2mv b').textContent = clock(seconds);
    c.classList.toggle('ls', !!it.wide); c.classList.toggle('dead', !!it.dead);
    c.querySelector('.no em').textContent = i + 1; c.querySelector('.ad').textContent = it.dead ? 'non si apre' : ownEv(it);
  }
  const add = Object.assign(document.createElement('button'), { className: 'u2fr add', innerHTML: `${svg('save')}<span>Aggiungi</span>` });
  add.onclick = () => ui.pickMany(append);
  /** The sheet, its panel, the header's words. */
  function paint() {
    const n = items.length, it = items[cur];
    items.forEach(paintCell);
    const want = [...items.map((x) => x.cell), add];
    if (want.some((c, i) => grid.children[i] !== c) || grid.children.length !== want.length) grid.replaceChildren(...want);
    body.classList.toggle('u2many', n > 1);
    ui.place(cur, n, seen(), movies(), !!it && isMovie(it.file));
    if (!it) return;
    const mixed = (of) => new Set(items.map((x) => shown(x).state).filter(Boolean).map(of)).size > 1, whose = `${wordOf(it)} ${cur + 1}`;
    ui.lookBar(q('.u2rec'), { film: mixed(filmIn) && whose, scan: mixed((st) => scannerFor(filmIn(st), st.scanner, st.cineScan)) && whose });
    q('.u2pt b').textContent = `${isMovie(it.file) ? 'Video' : 'Foto'} ${cur + 1}`;
    for (const [id] of KEYS) {
      const k = q(`[data-id=${id}]`), v = id === 'ev' ? evOf(it) : shown(it).state?.v[id];
      k.querySelector('b').textContent = v === null || v === undefined ? '…' : ui.says(id, +v).replace(/ K$/, '');
      k.querySelectorAll('button').forEach((b) => { b.disabled = it !== live; });
    }
    q('#u2openit').disabled = !!it.dead; q('#u2copyit').disabled = it !== live; q('#u2pasteit').disabled = it !== live || !ui.clip();
  }

  // ---------- one photo at a time ----------
  /** The photo on screen goes back to its place in the roll with what it has now. */
  function stow() { if (live && api.live()?.file === live.file) Object.assign(live, api.now()); live = null; }
  /** Photo `i` in hand: decoded, with its own settings and undo. True once it is the one on screen. */
  async function bring(i) {
    const it = items[i], my = ++bringing;
    if (!it) return false;
    if (it !== live) {
      if (live) { await api.landed(); if (my !== bringing) return false; }
      ui.flush(); stow();
      cur = i; paint(); it.cell.scrollIntoView({ block: 'nearest' });
      const ok = await api.whileOpening(() => api.open(it), !!it.state);
      if (my !== bringing) return false;
      if (!ok) { it.dead = true; hold(null); paint(); return false; }
      live = it; Object.assign(it, api.now());
      if (api.live()?.after) hold(null);   // it may have been on screen before it was `live` (rendered)
    } else cur = i;
    paint(); soon();
    return true;
  }
  /** `it` in the opened photo's place until it is developed (not the photo before it): its thumbnail, out of `from` if it is seen elsewhere; without one,
   * nothing. null: the photo is there, or will not come. */
  function hold(it, from = null) {
    body.classList.toggle('u2holding', !!it && !it.src);
    if (it?.src) api.grow(it.cell.querySelector('img'), from, it === live);
  }
  /** The opened photo. */
  function open() {
    const it = items[cur], from = it.cell.querySelector('.im').getBoundingClientRect();
    body.classList.remove('u2roll'); ui.screen(); paint();
    hold(it === live && !it.src ? null : it, from);
  }
  /** Back to the sheet: the photo goes into its place there. */
  function sheet() {
    if (!items.length) return;
    const it = items[cur], here = it === live;
    hold(null); if (!here) api.grown();
    ui.keepStage(); body.classList.add('u2roll'); ui.screen();
    paint(); it.cell.scrollIntoView({ block: 'nearest' }); enter(box); soon();
    if (!here) return;
    body.classList.add('u2home'); it.cell.classList.add('away');
    api.shrink(it.cell.querySelector('.im').getBoundingClientRect()).then(() => { body.classList.remove('u2home'); it.cell.classList.remove('away'); });
  }
  async function go(d) {
    const i = cur + d;
    if (!items[i] || held()) return;
    if (live) { await api.landed(); if (cur + d !== i) return; }   // it is stowed before the next one covers it
    ui.flush(); stow(); hold(items[i]);
    if (!await bring(i) && cur === i) api.grown();
  }

  // ---------- the roll itself ----------
  let made = 0;
  const newId = () => `${Date.now().toString(36)}-${++made}`;   // one of its own in the store too, over reloads
  let lost = [];   // what the last roll's big videos had (resume.js), by name: an iPhone's picker may make the file again, so not by its size
  function itemOf(file) {
    const i = isMovie(file) ? lost.findIndex((x) => x.name === file.name) : -1, { id: _, file: __, ...had } = i < 0 ? {} : kept1(lost.splice(i, 1)[0]);
    return { state: null, ...had, id: newId(), file, ...(had.look ? { src: URL.createObjectURL(had.look) } : {}) };
  }
  /** Another photo's settings before anyone touches it: the look of `st` (of the photo in hand) with its own exposure, lens (where that one's is its own) and crop, upright. */
  function plain(st) {
    const v = { ...st.v, ev: null };
    v.moment = String(api.baseOf('moment'));   // a video's own
    if (api.autoOn()) for (const id of AUTO_KEYS) v[id] = null;
    for (const id of LENS_IDS) if (+v[id] === api.baseOf(id)) v[id] = null;
    const { dust: _, ...rest } = st;
    return { ...rest, v, tilt: '0', rot: 0, crop: null };
  }
  const settle = (list, st) => { for (const it of list) if (!it.state) Object.assign(it, { state: plain(isMovie(it.file) === isMovie(live.file) ? st : { ...st, v: { ...st.v, ...ui.mats(isMovie(it.file)) } }), autoKeys: api.autoOn(), stale: true }); };
  /** New photos in place of what is here (offered back when there is something to lose). */
  async function start(files) {
    if (held()) return;
    const before = { items, cur, was: seen() }, edited = items.some((it) => (it === live ? api.now() : it).hist?.length > 1);
    if (live) { ui.flush(); stow(); }
    items = files.map(itemOf); cur = 0; if (items.some((it) => it.state) || !movies()) lost = [];
    hold(null); body.classList.toggle('u2roll', files.length > 1); ui.screen(); paint();
    const mine = items, back = () => { stow(); ({ items, cur } = before); body.classList.toggle('u2roll', before.was); ui.screen(); };
    for (let i = 0; i < mine.length; i++) {   // the first that opens
      if (await bring(i)) {
        settle(mine, live.hist[0]); paint(); soon(); keep();
        const mind = edited || before.items.length > 1, said = files.length > 1 ? `Rullino nuovo: ${howMany(files.length, movies(mine))}` : isMovie(files[0]) ? 'Aperto un altro video' : 'Aperta un’altra foto';
        if (mind) ui.note(said, { action: 'Torna a prima', run: () => { if (held()) return; const i = before.cur; back(); cur = -1; bring(i); } });
        else if (api.waiting()) ui.note(said, { action: 'Torna a prima', run: api.waiting() });   // the roll the welcome offered (resume.js)
        return;
      }
      if (items !== mine || cur !== i) return;
    }
    if (before.items.length) { back(); if (api.live()?.file === items[cur].file) live = items[cur]; paint(); soon(); }   // none does: what was here stays
  }
  /** More photos at the end: the look of the one in hand. */
  function append(files) {
    if (!live) return start([...items.map((it) => it.file), ...files]);
    const had = new Set(items.map((it) => `${it.file.name}|${it.file.size}`)), more = files.filter((f) => !had.has(`${f.name}|${f.size}`)).map(itemOf);
    const { film, scanner, cineScan, v } = api.now().state;
    items = [...items, ...more]; settle(more, { ...withFilm(live.hist[0], filmOf(film).id), scanner, ...(cineScan ? { cineScan } : {}), v });
    paint(); soon(); keep();
    if (more.length < files.length) ui.note(more.length ? `Aggiunte ${more.length}: le altre c’erano già` : 'C’erano già');
    return more;
  }
  let gone = [], goneAt = 0;   // taken away one after the other, each while the last one's Annulla was there: it gives them all back
  async function drop() {
    if (items.length < 2) return clear();
    if (held()) return;
    if (performance.now() - goneAt > ACTION_MS) gone = [];
    const i = cur, it = items[i];
    if (it === live) { ui.flush(); stow(); }
    items = items.filter((x) => x !== it); cur = Math.min(i, items.length - 1);
    gone.push([i, it]); goneAt = performance.now();
    ui.note(gone.length > 1 ? `Via ${howMany(gone.length, movies(gone.map(([, x]) => x)))}` : isMovie(it.file) ? `Tolto il video ${i + 1}` : `Tolta la foto ${i + 1}`, { action: 'Annulla', run: () => {
      for (const [i, it] of gone.reverse()) { items.splice(Math.min(i, items.length), 0, it); if (i <= cur) cur++; }
      gone = []; paint(); keep();
    } });
    await bring(cur); keep();
  }

  /** Every photo: the welcome again. Annulla brings them back, before those opened meanwhile. */
  async function clear() {
    if (!items.length || held()) return;
    ui.flush(); await api.landed(); stow();
    const was = { items, cur, all: seen() }, n = items.length;
    items = []; cur = 0; gone = []; lost = []; runs.length = alone.length = 0; bringing++;
    if (!await api.close()) { ({ items, cur } = was); cur = -1; bring(was.cur); return; }
    api.forget(); hold(null); clearTimeout(timer); clearTimeout(frameTimer);
    body.classList.remove('u2roll'); ui.screen(); paint();
    ui.note(n > 1 ? `Via ${howMany(n, movies(was.items))}` : isMovie(was.items[0].file) ? 'Tolto il video' : 'Tolta la foto', { action: 'Annulla', run: () => {
      if (held()) return;
      if (live) { ui.flush(); stow(); }
      items = [...was.items, ...items]; cur = -1;
      body.classList.toggle('u2roll', was.all && items.length > 1); ui.screen(); bring(was.cur).then(keep);
    } });
  }

  // ---------- one change, every photo ----------
  const same = (a, b) => String(a) === String(b);
  const valueIn = (st, id) => (LENS_IDS.includes(id) ? st.v[id] ?? api.baseOf(id) : st.v[id]);   // a lens not told yet counts as the one in hand's own
  /** `it` still has `st`, which each() gave it over `was`: opened to be looked at is not a change (its first opening starts its undo, with its Auto in it). */
  const untouched = (it, st, was) => it.state === st || (was.hist ? it.hist?.[it.at] === st : it.hist?.length === 1 + (it.past?.length ?? 0) && it.at === it.hist.length - 1);
  /** Give `change(state, item)` (a new state, or the same for none) to every photo but the one in hand, each as a step of its own undo
   * (`past`: the steps of one not opened yet, openItem makes its undo of them).
   * Returns back(): as they were, those not touched since. */
  function each(change) {
    const saved = [];
    for (const it of items) {
      if (it === live || !it.state) continue;
      const was = { state: it.state, hist: it.hist, at: it.at, past: it.past, autoKeys: it.autoKeys, off: it.off }, st = change(it.state, it);
      if (st === it.state) continue;
      it.state = st;
      if (it.hist) { it.hist = [...it.hist.slice(0, it.at + 1), st]; it.at = it.hist.length - 1; } else it.past = [...(it.past ?? []), was.state];
      mark(it); saved.push([it, st, was]);
    }
    paint(); soon();
    return Object.assign(() => { for (const [it, st, was] of saved) if (it !== live && untouched(it, st, was)) { Object.assign(it, was); mark(it); } paint(); soon(); keep(); }, { n: saved.length });
  }
  /** `it`'s state `st` on stock `id`, its Esposizione as far from Auto as it was. */
  const onFilm = (it, st, id, cineScan) => ({ ...withFilm(st, id, cineScan), v: { ...st.v, ev: st.v.ev === null || it.meterEv === undefined ? st.v.ev : api.evOnFilm(st.v.ev, st.film, id, it) } });
  /** What changed between the edit states `from` and `to` of the photo in hand, on those that had the same as it (`all`: on every one). */
  function spread(from, to, all = false) {
    const auto = api.autoOn(), keys = Object.keys(to.v).filter((id) => id !== 'ev' && !same(from.v[id], to.v[id]) && !(auto && AUTO_KEYS.includes(id)));
    const filmed = filmIn(from) !== filmIn(to), scanned = from.scanner !== to.scanner, cined = !filmed && from.cineScan !== to.cineScan;
    return each((st, it) => {
      let next = st;
      const set = (x) => { next = { ...next, ...x }; };
      if (filmed && (all || filmIn(st) === filmIn(from))) next = onFilm(it, next, filmIn(to), to.cineScan);
      if (cined && filmIn(next) === filmIn(to) && (all || next.cineScan === from.cineScan)) set({ cineScan: to.cineScan });
      if (scanned && (all || st.scanner === from.scanner)) set({ scanner: to.scanner });
      const v = Object.fromEntries(keys.filter((id) => all || same(valueIn(st, id), from.v[id])).map((id) => [id, to.v[id]]));
      if (Object.keys(v).length) set({ v: { ...next.v, ...v } });
      // the operator's keys: Auto's are looked for again for another film or scanner, and go with the switch
      const autos = (x) => Object.fromEntries(AUTO_KEYS.map((id) => [id, x])), none = AUTO_KEYS.every((id) => next.v[id] === null || +next.v[id] === 0);
      if (auto && (it.autoKeys || none) && (next !== st || !it.autoKeys)) { it.autoKeys = true; set({ v: { ...next.v, ...autos(null) } }); }
      else if (!auto && it.autoKeys) { it.autoKeys = false; set({ v: { ...next.v, ...autos('0') } }); }
      return next;
    });
  }
  // the changes given to all from the sheet, so that Annulla there takes them back from all: { by: the photo it was made on, from, to, back }
  const runs = [];
  let offered = null;   // offer()'s note
  const alone = [];   // and the changes that stayed on the one photo: Annulla there takes them back from it alone
  const RUNS = 50;   // enough for a sitting (a choice)
  /** ui2.js: the photo in hand went from one edit state to another (`walk`: by Annulla / Ripeti). */
  function step(from, to, walk) {
    if (walk) { offered?.drop(); offered = null; }   // the change it would give to all is gone
    if (seen() || ui.choosing()) {
      const a = json(from), b = json(to), i = walk ? runs.findLastIndex((r) => r.by === live && r.from === b && r.to === a) : -1;   // (from another photo: the one it was made on changes as well, by spread)
      if (i >= 0) runs.splice(i, 1)[0].back();
      else if (walk && alone.some((r) => r.by === live && ((r.from === b && r.to === a) || (r.from === a && r.to === b)))) { /* this photo's own */ }
      else if (ui.choosing() || walk) { const back = spread(from, to); if (back.n) { runs.push({ by: live, from: a, to: b, back }); if (runs.length > RUNS) runs.shift(); } else if (!walk) offer(from, to); }
      else { alone.push({ by: live, from: a, to: b }); if (alone.length > RUNS) alone.shift(); }
    }
    paint(); keep();
  }
  /** The copied look `look` on every photo but the one in hand (`auto`: with the scanner's Auto, each one's own keys). Returns each()'s back(). */
  const wearAll = (look, auto) => each((st, it) => {
    const on = onFilm(it, st, look.film, look.cineScan), next = { ...on, ...(look.scanner ? { scanner: look.scanner } : {}), v: { ...on.v, ...look.v } };
    it.autoKeys = auto; if (auto) for (const id of AUTO_KEYS) next.v[id] = null;
    return json(next) === json(st) ? st : next;
  });
  /** "Usa per tutte": tool `id`'s value (`ids`: with the parts it sets) on every photo; Esposizione as so much over each one's Auto. */
  function forAll(ids) {
    const now = api.now(), { state } = now, by = +state.v.ev - autoOf(now);
    const back = each((st, it) => {
      const v = { ...st.v };
      for (const id of ids) {
        if (id !== 'ev') v[id] = state.v[id];
        else if (autoOf(it) === undefined || st.v.ev === null) { v.ev = null; it.off = by; mark(it); } else v.ev = api.clampEv(autoOf(it) + by);
      }
      return { ...st, v };
    });
    ui.note(ids[0] === 'ev' ? `Su ${forAllOf()}: ${signed(by, 1)} rispetto ad Auto` : `Usato per ${forAllOf()}`, { action: 'Annulla', run: back });
    keep();
  }
  /** The film, the scanner and the look changed on the opened photo, offered to the others. */
  function offer(from, to) {
    if (items.length < 2 || json(lookOf(from)) === json(lookOf(to))) return;
    offered = ui.note(`Cambiato solo su ${isMovie(items[cur].file) ? 'questo video' : 'questa foto'}`, { action: `Usa per ${forAllOf()}`, run: () => { const back = spread(from, to, true); ui.note(`Usato per ${forAllOf()}`, { action: 'Annulla', run: back }); keep(); } });
  }

  // ---------- the thumbnails ----------
  const keyOf = (it) => json([it.state, it.off || 0]);
  const wants = (it) => it !== live && it.state && !it.dead && (!it.src || it.of !== keyOf(it));
  let timer = 0, busy = false, touched = 0;
  addEventListener('pointerdown', () => { touched = performance.now(); }, { capture: true });
  addEventListener('pointermove', (e) => { if (e.buttons) touched = performance.now(); }, { capture: true, passive: true });
  grid.addEventListener('scroll', () => { touched = performance.now(); }, { passive: true });   // it runs on after the finger has left
  const soon = (ms = 0) => { clearTimeout(timer); timer = setTimeout(pump, ms); };
  /** The next thumbnail to develop, those in sight first; only on the sheet (the picker has its own developments, peek.js). */
  async function pump() {
    if (busy || DESK.matches || document.hidden || !seen() || ui.picking()) return;
    const r = grid.getBoundingClientRect(), inSight = (it) => { const c = it.cell.getBoundingClientRect(); return c.bottom > r.top && c.top < r.bottom; };
    const todo = items.filter(wants), it = todo.find(inSight) ?? todo[0];
    if (!it) return;
    if (!api.idle() || performance.now() - touched < QUIET_MS) { soon(LATER_MS); return; }
    busy = true;
    const of = keyOf(it);
    try {
      const img = await api.develop(it);
      if (img) await put(it, img, of);
    } catch (e) { it.dead = !it.src; it.of = of; api.log(`rullino: ${it.file.name}: ${e?.message || e}`); } finally { busy = false; }
    paint(); keep(); soon(it.of === of ? 0 : LATER_MS);
  }
  async function put(it, img, of) {
    const wide = img.width > img.height, look = await thumbFromImage(img);
    if (it.src) { const old = it.src; setTimeout(() => URL.revokeObjectURL(old), 1000); }   // once no element shows it
    Object.assign(it, { look, src: URL.createObjectURL(look), wide, of });
  }
  let frameTimer = 0;
  /** app.js: a full render of the photo on screen: its thumbnail is it. */
  function rendered(p) {
    if (DESK.matches) return;
    if (live?.file === p.file) hold(null);
    clearTimeout(frameTimer);
    frameTimer = setTimeout(async () => {
      const it = live;
      if (!it || api.live() !== p || it.file !== p.file) return;
      const of = json([api.now().state, 0]);
      await put(it, p.after, of); paint(); keep();
    }, FRAME_MS);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(LATER_MS); });

  // ---------- kept (resume.js) ----------
  let changed = () => {};
  const keep = () => changed();
  const KEPT = ['id', 'file', 'look', 'wide', 'state', 'hist', 'at', 'past', 'meterEv', 'room', 'off', 'autoKeys', 'scanKeys', 'seconds'];
  const kept1 = (it) => Object.fromEntries(KEPT.map((k) => [k, it[k]]));
  /** The roll as resume.js stores it, a photo that does not open left out. */
  const kept = () => { const list = items.filter((it) => !it.dead || it === live); return { cur: Math.max(0, list.indexOf(items[cur])), lost, items: list.map((it) => kept1(it === live ? { ...it, ...api.now() } : it)) }; };
  /** What resume.js gives back. */
  async function reopen(rec) {
    lost = rec.lost ?? [];
    if (!rec.items.length) { document.getElementById('pick').click(); return; }   // only a video to be opened again
    items = rec.items.map((it) => ({ ...kept1(it), ...(it.room === undefined ? { meterEv: undefined } : {}), id: it.id ?? newId(), ...(it.look ? { src: URL.createObjectURL(it.look) } : {}) }));
    for (const it of items) if (it.state && it.src) it.of = keyOf(it);
    cur = rec.cur; body.classList.toggle('u2roll', items.length > 1); ui.screen(); paint();
    for (let i = cur, n = 0; n < items.length; n++, i = (i + 1) % items.length) {
      if (await bring(i)) { settle(items, live.hist[0]); paint(); soon(); return; }
      if (cur !== i) return;
    }
  }

  for (const k of box.querySelectorAll('.u2k3 button')) k.onclick = () => { ui.step(k.parentElement.dataset.id, +k.dataset.d); paint(); };
  q('#u2openit').onclick = open; q('#u2dropit').onclick = drop; q('#u2copyit').onclick = () => { ui.copy(); paint(); }; q('#u2pasteit').onclick = ui.paste;
  q('.u2msc').onclick = () => { const t = q('.u2msc').dataset.tool; open(); if (t) ui.openTool(t); };
  [...q('.u2rec').children].forEach((b, i) => { b.onclick = () => ui.openPicker(i ? 'scan' : 'films'); });
  ui.roll({ sheet, go, step, forAll, movies, clear, redraw: paint, wearAll, count: () => items.length, name: () => (items.length > 1 ? `${isMovie(items[cur].file) ? 'Video' : 'Foto'} ${cur + 1}` : ''), offer, append, seen, photos: () => items.length - movies(), dead: () => !!items[cur]?.dead, wake: soon, thumb: () => items[cur]?.src ?? '', advice: q('.u2msc') });
  return {
    start, rendered, kept, reopen, cur: () => cur,
    onChange: (fn) => { changed = fn; },
    /** Every photo with what it has now, the one on screen among them. */
    all() { const on = live; ui.flush(); if (on) Object.assign(on, api.now()); return { items, live: on }; },
  };
}
