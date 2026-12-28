// Libreria (desktop, UI 2; user 2026-12-06: "stile Lightroom, vista griglia, apri una foto e vedi sotto scorrevole le altre"):
// many photos in one session. Two views: Libreria (a grid of every photo; the right-hand column holds the batch actions:
// a preset, copy / paste of the settings, export, reset, on the selected photos or on all of them) and Sviluppo (the editor as
// it was, with a contact sheet of them all beside the photo). The index (catalog.js; user 2026-12-06, it was session only
// until 4.66) keeps each photo's settings, rating and look thumbnail in this browser: after a reload the grid comes back with
// them, and a photo is editable again once its file is found (its folder reopened, or the file added again).
// Phones and portrait tablets (no DESK) keep the one-photo app: there the library is never shown.
// The Android app (android.js): folders through Android (kept across restarts, read again at start), their photos SafFiles
// read when needed (fileOf: a thumbnail, an open); an entry's `dir` is then the folder's tree URI.
//
// Unlimited photos (user: "carica quello che è necessario all'apertura, mantieni in cache quelle editate"): an entry holds the
// File only; its grid thumbnail is decoded when it scrolls into view (a small JPEG blob, THUMB_KEEP of them kept, the oldest
// dropped and decoded again if needed). A photo opened in Sviluppo keeps its settings for the whole session, its rendered look
// as its thumbnail, and its decode (the app's `photo`: preview, AutoSetup, maps) for the last PHOTO_KEEP opened, so going
// back to one of them skips the decode and Auto. The editor stays one engine for one photo at a time (app.js).
//
// Settings: the app's UI 2 snapshot (every slider, Raddrizza, the crop, the scanner, the quarter turn). A preset and Copia /
// Incolla take the same part of it, the look (ui2.js lookOf, user 2026-12-06): no exposure (user: "non vogliamo alzare o
// abbassare la luminosità inconsapevolmente"), no Raddrizza, crop or quarter turn: the photo's own. On a photo never opened they wait as a patch, applied once it is decoded: the thumbnail
// with the look is made in the background for the patched photos in view (one at a time, Libreria only).
import { DESK, store, isTyping, sleep, uniqueName } from './util.js';
import { PENCIL } from './skin.js';
import { APP, pickFolder, folders, listFolder, fileOf } from './android.js';
import { readRating } from './exif.js';
import { dropRemoved, loadPresets } from './presets.js';
import { toJpeg } from './thumbjpeg.js';
import { isRaw } from './raw.js';
import { CINE_BASE, clock, howMany, isMovie } from './cine.js';
import { allPhotos, putPhoto, deletePhotos, allDirs, putDir } from './catalog.js';
import { zipWriter, ZIP_PART_MAX } from './zip.js';
import { MOTION, enter, reduced } from './motion.js';
import { ACTION_MS } from './pill.js';
import { svg, movieTag } from './ui2.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// What the app opens (index.html #pick's accept): images and the raws raw.js decodes
const PHOTO = /\.(jpe?g|png|webp|heic|heif|avif|tiff?|dng|orf|nef)$/i;
// a file with no extension is a photo if it is a TIFF raw (Indigo's DNGs are named IDG_..., no extension: raw.js isRaw reads the header)
const isPhoto = async (f) => PHOTO.test(f.name) || isMovie(f) || /^image\//.test(f.type) || (!/\.\w+$/.test(f.name) && (await isRaw(f).catch(() => false)));
const THUMB_H = 300;        // grid thumbnail height, px (the grid's largest cell at 2x is ~280 css px wide: a choice)
const THUMB_KEEP = 800;     // original thumbnails kept (~15-30 KB each); the oldest beyond are dropped and redone in view (a choice)
const PHOTO_KEEP = 6;       // opened photos whose decode is kept (~30-50 MB each: the preview, its render and maps; a choice)
const RATERS = 4;           // ratings read at once (a few KB to 1 MB from each file's head; a choice)
// thumbnails made at once, each in its own worker (thumb-worker.js): half the cores, 2 to 4 (a choice: a raw without a preview
// is a reduced decode, ~0.5-0.9 s and ~100 MB a worker; the UI keeps its own core)
const DECODERS = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1));
const STRIP_H = 96;         // Movie's filmstrip height, px (the photo keeps the rest)
// Sviluppo's grid areas (index.html / ui2.js CSS): the strip goes under the photo, in the photo's column
const keyOf = (f) => `${f.name}|${f.size}|${f.lastModified}`;
const cmpName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.key.localeCompare(b.key);
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A partial snapshot `p` laid over `s` (the sliders merged, the rest replaced): a preset, a paste, two patches in a row. */
const over = (s, p) => ({ ...s, ...p, v: { ...s.v, ...p.v } });

/**
 * Start the library. `api`: { load(file): decode + Auto (app.js loadPhoto); adopt(photo): show a kept decode; current(): the
 * shown photo; note(text, { action, run }): the pill; idle(), develop(item): app.js developThumb; fresh(): the state a photo never opened starts from; counted(n, movie): how many photos there are, and whether the one in hand is a video; defaults(): every slider at its default, no render; snapshot(); restore(s); edited(): commit an undo step; history() / setHistory(h): UI 2's undo stack; exportFull(ig, deliver); exporting(); status(msg);
 * lookOf(snapshot or preset): its look, what a preset and Copia take (ui2.js); landed(): once what was asked for on the photo is on it; whileOpening(fn, held): app.js }. Returns { add(files), rendered(photo), active() }.
 */
export function initLibrary(api) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  document.querySelector('.u2head').insertAdjacentHTML('beforebegin', `<div class="lbseg" id="lbseg" hidden>
    <button data-v="lib" title="Libreria (G)">Libreria</button><button data-v="dev" title="Sviluppo (D)">Sviluppo</button></div>`);
  document.body.insertAdjacentHTML('beforeend', `<section id="lbside" hidden aria-label="Le foto"><div class="lbhead"><button id="lball" title="Libreria (G)"></button><span></span></div><div id="lbstrip"></div>
      <button class="u2msc" id="lbhint" hidden><canvas></canvas><span></span></button></section>
    <div id="lbcap" hidden><button class="u2ib" aria-label="Foto prima">${svg('left')}</button><b></b><button class="u2ib" aria-label="Foto dopo">${svg('right')}</button><span></span></div>
    <section id="lbview" hidden><div class="lbbar" id="lbbar"></div><div class="lbgrid" id="lbgrid"></div></section>
    <aside id="lbcol" hidden></aside><div class="lbtoast" id="lbtoast"></div>`);
  const grid = $('lbgrid'), strip = $('lbstrip');
  // a whole folder (and its subfolders): only the photos in it are taken (add). Chrome / Edge: through a folder handle, kept in
  // the index so the folder can be read again after a reload (reopen); elsewhere the plain folder input (re-pick it).
  const dirPick = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true });
  dirPick.webkitdirectory = true;
  dirPick.onchange = () => { const fs = [...dirPick.files]; dirPick.value = ''; add(fs); };
  document.body.append(dirPick);
  // the app starts from a folder too (a browser's first photos come from Scegli foto; its folder button is the library's)
  if (APP) {
    $('empty').querySelector('.btn').insertAdjacentHTML('afterend', '<button class="btn" id="lbdir0">Apri cartella</button>');
    $('lbdir0').onclick = () => pickDir();
  }
  async function pickDir() {
    if (APP) {
      const d = await pickFolder();
      if (!d) return;
      dirs = await allFolders();
      await reopen(d);
      return;
    }
    if (!window.showDirectoryPicker) { dirPick.click(); return; }
    let h;
    try { h = await window.showDirectoryPicker({ id: 'fcf-lib', mode: 'read' }); } catch { return; }   // cancelled
    const id = await putDir(h).catch(() => null);
    dirs = await allFolders();
    await add(await walk(h), id);
  }
  /** Read a kept folder again (`d` from the index): the browser asks once if it has no permission now; its photos' files are
   * attached to their records, new ones added. */
  async function reopen(d) {
    try {
      if (APP) { toast(`Leggo «${d.name}»…`); await add(await listFolder(d.id), d.id); return; }
      if ((await d.handle.queryPermission({ mode: 'read' })) !== 'granted' && (await d.handle.requestPermission({ mode: 'read' })) !== 'granted') return;
      toast(`Leggo «${d.name}»…`);
      await add(await walk(d.handle), d.id);
    } catch (e) { toast(`«${d.name}» non leggibile: ${e?.message || e}`); }
  }

  let entries = [], byKey = new Map(), byId = new Map(), cur = null, shown = null, sel = new Set(), anchor = null, dirs = [];
  let view = 'dev', filter = 'all', scope = 'sel', clip = null, size = 170, busyBatch = false, batchLook = null, openSeq = 0;
  let nextId = 0;
  // Ordina (user 2026-12-06): by name, or by the file's stars (exif.js readRating: Windows' Classificazione), most first, the
  // rejected last, then by name. The order is the grid's, the strip's, the arrows' and Shift's range. Remembered (a convenience).
  let sort = store.get('fcf_libsort') === 'stars' ? 'stars' : 'name';
  const byName = (a, b) => a.i - b.i;   // entries are kept in name order (reindex)
  const byStars = (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || byName(a, b);
  const ordered = () => (sort === 'stars' ? [...entries].sort(byStars) : entries);
  const visibleEntries = () => ordered().filter((e) => filter === 'all' || (filter === 'ed' ? edited(e) : !edited(e)));
  const targets = () => (scope === 'all' ? visibleEntries() : ordered().filter((e) => sel.has(e.id)));
  const edited = (e) => !!e.patch || (!!e.state && !!e.base && !sameJson(e.state, e.base));
  const movie = (e) => isMovie(e.file ?? e), said = (list) => howMany(list.length, list.filter(movie).length), end = (list, one = 'a', more = 'e') => (list.some(movie) ? (list.length > 1 ? 'i' : 'o') : list.length > 1 ? more : one);   // "2 foto e 1 video", and the ending of what is said of them
  const offline = (e) => !e.file && !e.photo;   // in the index, its file not found yet this session
  const toast = (t) => { const el = $('lbtoast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); };

  // ---------- thumbnails ----------
  let thumbsMade = [];   // original thumbnails, oldest first (THUMB_KEEP)
  const queue = new Set();
  let decoding = 0;
  const io = new IntersectionObserver((xs) => {
    for (const x of xs) {
      const e = entryOf(x.target);
      if (!e) continue;
      e.inView = x.isIntersecting;
      if (x.isIntersecting && !e.thumb && !e.look) { queue.add(e); pump(); }
    }
    bgSoon();
  }, { rootMargin: '100% 0px' });   // one screen ahead: the next scroll finds them ready
  async function pump() {
    while (decoding < DECODERS && queue.size) {
      const e = queue.values().next().value; queue.delete(e);
      if (e.thumb || e.look || !e.inView || !e.file) continue;
      decoding++;
      fileOf(e.file, false).then((f) => thumbOf(f, e)).then((blob) => {
        e.thumb = URL.createObjectURL(blob); thumbsMade.push(e); paint(e);
        while (thumbsMade.length > THUMB_KEEP) { const o = thumbsMade.shift(); if (o.thumb && !o.inView) { URL.revokeObjectURL(o.thumb); o.thumb = null; } }
      }).catch(() => { e.noThumb = true; paint(e); }).finally(() => { decoding--; pump(); });
    }
  }
  // a cell's picture: the look once rendered, else the original, else the file's name
  const picOf = (e) => e.look || e.thumb;
  const wide = (c, img) => { const say = () => c.classList.toggle('ls', img.naturalWidth > img.naturalHeight); if (img.complete && img.naturalWidth) say(); else img.onload = say; };
  function paint(e) {
    for (const c of document.querySelectorAll(`[data-id="${e.id}"]`)) {
      const img = c.querySelector('img'), url = picOf(e);
      if (url && img.getAttribute('src') !== url) img.src = url;
      if (url) wide(c, img);
      img.hidden = !url;
      if (e.seconds && movie(e)) c.querySelector('.u2mv b').textContent = clock(e.seconds);
      c.classList.toggle('ed', edited(e)); c.classList.toggle('look', !!e.look); c.classList.toggle('off', offline(e));
      const p = c.querySelector('.lbp'); if (p) p.textContent = e.preset || '';
    }
    head();
  }

  // ---------- star ratings: every file's, read once as it is added (the sort needs them all) ----------
  const rateQ = [];
  let rating = 0, rateTimer = 0;
  function rate() {
    while (rating < RATERS && rateQ.length) {
      const e = rateQ.shift();
      rating++;
      (e.file ? readRating(e.file) : Promise.resolve(e.rating ?? 0)).catch(() => 0).then((v) => {
        e.rating = v; save(e);
        for (const c of document.querySelectorAll(`#lbgrid [data-id="${e.id}"] .lbr`)) c.textContent = stars(e);
        // the stars' order follows as they arrive (one redraw for a batch of them)
        if (sort === 'stars' && v && view === 'lib') { clearTimeout(rateTimer); rateTimer = setTimeout(drawGrid, 300); }
      }).finally(() => { rating--; rate(); });
    }
  }

  // ---------- cells ----------
  // a cell names its entry by id (byId), never by its place in `entries`: a list re-sorted or shortened (an add, a removal,
  // the index restored) while the other view's cells were not redrawn sent a click on one photo to another
  const entryOf = (c) => byId.get(+c.dataset.id);
  const cell = (e, small) => `<div class="lbc${offline(e) ? ' off' : ''}${sel.has(e.id) ? ' sel' : ''}${e === cur ? ' cur' : ''}${edited(e) ? ' ed' : ''}${e.look ? ' look' : ''}" data-id="${e.id}" title="${esc(e.name)}${offline(e) ? ' (file da ricollegare)' : ''}">
    <div class="lbpic"><img alt="" ${picOf(e) ? `src="${picOf(e)}"` : 'hidden'} draggable="false"><span class="lbn">${esc(e.name)}</span>${movie(e) ? movieTag(e.seconds) : ''}</div>
    ${small ? '' : `<div class="lbtag"><span>${esc(e.name)}</span><span class="lbp">${esc(e.preset || '')}</span><span class="lbr">${stars(e)}</span></div>`}</div>`;
  const stars = (e) => (e.rating > 0 ? '★'.repeat(e.rating) : e.rating < 0 ? '✕' : '');
  function observe(root) { io.disconnect(); for (const c of root.querySelectorAll('.lbc')) io.observe(c); }
  function drawGrid() {
    const vis = visibleEntries(), y = grid.scrollTop;
    const ed = entries.filter(edited), off = entries.filter(offline), need = dirs.filter((d) => entries.some((e) => offline(e) && e.dir === d.id));
    $('lbbar').innerHTML = `${off.length ? `<div class="lbrelink">${said(off)} dall'indice senza file: ${need.map((d) => `<button class="lbchip on" data-dir="${d.id}">Riapri «${esc(d.name)}»</button>`).join('')}
      <span>${need.length ? 'oppure riaggiungile' : 'riaggiungile'} (Aggiungi / Cartella): ritrovano le loro modifiche.</span></div>` : ''}
      <span>${said(entries)} · ${ed.length} modificat${end(entries, 'e')} · <b>${sel.size} selezionat${end(entries, 'e')}</b></span><span class="lbsp"></span>
      ${[['all', `Tutt${end(entries, 'e')}`], ['ed', `Modificat${end(entries, 'e')}`], ['raw', 'Da modificare']].map(([k, t]) => `<button class="lbchip${filter === k ? ' on' : ''}" data-f="${k}">${t}</button>`).join('')}
      <span class="lbsortl">Ordina</span>${[['name', 'Nome'], ['stars', 'Stelle ★']].map(([k, t]) => `<button class="lbchip${sort === k ? ' on' : ''}" data-o="${k}">${t}</button>`).join('')}
      <label class="lbsize" title="Dimensione miniature"><input type="range" id="lbsize" min="110" max="300" value="${size}" aria-label="Dimensione miniature"></label>
      <button class="lbchip" id="lbadd">Aggiungi…</button>${APP || window.showDirectoryPicker || 'webkitdirectory' in dirPick ? '<button class="lbchip" id="lbdir">Cartella…</button>' : ''}`;
    grid.style.setProperty('--ts', size + 'px');
    grid.innerHTML = vis.map((e) => cell(e)).join('') || '<div class="lbempty">Niente in questo filtro</div>';
    grid.scrollTop = y;
    observe(grid);
    $('lbbar').querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { filter = b.dataset.f; drawGrid(); drawCol(); });
    $('lbbar').querySelectorAll('[data-o]').forEach((b) => b.onclick = () => { sort = b.dataset.o; store.set('fcf_libsort', sort); drawGrid(); });
    $('lbsize').oninput = (ev) => { size = +ev.target.value; grid.style.setProperty('--ts', size + 'px'); };
    $('lbadd').onclick = () => $('pick').click();
    if ($('lbdir')) $('lbdir').onclick = pickDir;
    $('lbbar').querySelectorAll('[data-dir]').forEach((b) => b.onclick = () => { const d = dirs.find((x) => String(x.id) === b.dataset.dir); if (d) reopen(d); });
  }
  function drawStrip() {
    const vis = visibleEntries().includes(cur) ? visibleEntries() : ordered();
    strip.innerHTML = `${vis.map((e) => cell(e, true)).join('')}<button class="u2fr add">${svg('save')}<span>Aggiungi</span></button>`; head();
    for (const c of strip.querySelectorAll('.lbc')) { const img = c.querySelector('img:not([hidden])'); if (img) wide(c, img); }
    observe(strip);
    strip.querySelector('.cur')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  /** What the sheet's title and the line under the photo say. */
  function head() {
    const vis = visibleEntries().includes(cur) ? visibleEntries() : ordered(), n = entries.length, ed = entries.filter(edited), i = vis.indexOf(cur), film = !!cur && movie(cur);
    $('lball').textContent = said(entries); $('lbside').querySelector('.lbhead span').textContent = ed.length ? `${ed.length} corrett${end(ed)}` : '';
    const [prev, , next, hint] = $('lbcap').children; $('lbcap').querySelector('b').textContent = `${film ? 'Video' : 'Foto'} ${i + 1} di ${vis.length}`; hint.textContent = `Tieni ${film ? 'premuto il video' : 'premuta la foto'}: originale`; prev.disabled = i <= 0; next.disabled = i === vis.length - 1;
    prev.hidden = next.hidden = vis.length < 2;
    api.counted(n, film);
  }
  function marks() {   // selection / current / edited marks without a redraw (a click)
    for (const c of document.querySelectorAll('#lbgrid .lbc, #lbstrip .lbc')) {
      const e = entryOf(c);
      if (!e) continue;
      c.classList.toggle('sel', sel.has(e.id)); c.classList.toggle('cur', e === cur); c.classList.toggle('ed', edited(e));
    }
    const b = $('lbbar').querySelector('b'); if (b) b.textContent = `${sel.size} selezionat${end(entries, 'e')}`;
    head();
  }
  const cellAt = (t) => t.closest?.('.lbc');
  function pick(e, ev) {
    const vis = visibleEntries();
    if (ev.shiftKey && anchor) {
      const a = vis.indexOf(anchor), b = vis.indexOf(e);
      if (a >= 0 && b >= 0) vis.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => sel.add(x.id));
    } else if (ev.metaKey || ev.ctrlKey) { sel.has(e.id) ? sel.delete(e.id) : sel.add(e.id); anchor = e; }
    else { sel = new Set([e.id]); anchor = e; }
    cur = e; marks(); drawCol();
  }
  grid.onclick = (ev) => { const c = cellAt(ev.target); if (c && entryOf(c)) pick(entryOf(c), ev); };
  grid.ondblclick = (ev) => { const c = cellAt(ev.target); if (c && entryOf(c)) { cur = entryOf(c); sel = new Set([cur.id]); anchor = cur; setView('dev'); } };
  strip.onclick = (ev) => { if (ev.target.closest('.add')) { $('pick').click(); return; } const c = cellAt(ev.target); if (c) go(entryOf(c)); };
  $('lball').onclick = () => setView('lib');
  const step = (d) => { const vis = visibleEntries().includes(cur) ? visibleEntries() : ordered(), e = vis[vis.indexOf(cur) + d]; if (e) go(e); return !!e; };
  { const [prev, , next] = $('lbcap').children; prev.onclick = () => step(-1); next.onclick = () => step(1); }

  // ---------- open a photo in the editor ----------
  /** Keep the shown photo's settings and undo history (its decode stays in `e.photo`). */
  function stash() {
    const e = shown;
    if (!e || api.current() !== e.photo) return;
    e.state = api.snapshot(); e.hist = api.history(); save(e);
  }
  /** The shown photo's dust, frame or mat drawn again (app.js drawOverlays): no render follows them, so `rendered` never heard of them, and
   * a reload lost them (up to 6.22; the pagehide's own write does not land in time). */
  let overlayTimer = 0;
  function overlaid() { clearTimeout(overlayTimer); overlayTimer = setTimeout(stash, 300); }   // as rendered's: past a drag
  /** Show `e` in the editor: its kept decode, or a fresh decode + Auto; then its settings (or its pending patch). False when
   * a newer open replaced it or the decode failed. The same photo asked again while it opens (a double click on the photo the
   * background look is decoding) waits for that open instead of decoding it again ("load superseded" in the log). */
  let opening = null;   // { e, done }
  function open(e) {
    if (opening?.e === e) return opening.done;
    const done = openNow(e).finally(() => { if (opening?.done === done) opening = null; });
    opening = { e, done };
    return done;
  }
  async function openNow(e) {
    if (shown === e && api.current() === e.photo) return true;
    if (offline(e)) { toast(`${e.name}: file da ricollegare (riapri la cartella o riaggiungilo)`); return false; }
    const my = ++openSeq;
    // what was just asked for on the shown photo (a stock or a preset whose profile is on its way) is its own: it lands before the photo changes
    if (shown) { await api.landed(); if (my !== openSeq) return false; }
    stash(); shown = null;
    return api.whileOpening(() => openIt(e, my), !!e.state);
  }
  async function openIt(e, my) {
    let start = null;   // the first step of its undo
    // the decode, its Auto and the photo's own turn, scanner and sliders render once, at the end (app.js quietly, 4.76)
    const ok = await api.quietly(async () => {
      const adopted = !!e.photo;   // a kept decode shows its source until its settings are restored (and rendered)
      if (adopted) {
        if (!(await api.adopt(e.photo)) || my !== openSeq) return false;
      } else {
        if (!e.state) api.defaults();   // a new photo starts from the defaults (its load runs Auto for the exposure)
        const f = await fileOf(e.file).catch(() => null);
        if (!f) { api.status(`${e.name}: file non leggibile`); return false; }
        if (my !== openSeq) return false;
        await api.load(f, !e.state);
        const p = api.current();
        if (my !== openSeq || !p || p.file !== f) return false;
        e.photo = p; e.base = p.opened; e.seconds = p.seconds;
        if (!e.state) {
          if (batchLook) e.base = batchLook(e.base);
          start = e.patch ? over(e.base, e.patch) : e.base; e.state = batchLook ? e.base : api.snapshot();   // with what was moved while it developed
        }
      }
      keep(e);
      // the patch into the state before the restore: an open that a newer one supersedes during the restore keeps it
      if (e.patch) { e.state = over(e.state, e.patch); e.patch = null; }
      const st = e.state;
      if (adopted || !sameJson(st, api.snapshot())) await api.restore(st);
      start ??= api.snapshot();
      return my === openSeq;
    });
    if (!ok || my !== openSeq) return false;
    e.state = api.snapshot();
    api.setHistory(e.hist || { hist: [start], at: 0 });
    if (!sameJson(start, e.state)) api.edited();   // a slider moved while the photo was developing: a step of its own
    shown = e; e.unreadable = false;
    paint(e); save(e);
    if (view === 'dev') aheadOf(e);
    return true;
  }
  /** Sviluppo: the photos either side of `e` in the strip's order decode ahead (app.js prefetch; those whose decode is kept
   * need none, an offline one cannot). */
  function aheadOf(e) {
    const vis = visibleEntries().includes(e) ? visibleEntries() : ordered(), i = vis.indexOf(e);
    Promise.all([vis[i + 1], vis[i - 1]].filter((x) => x && !x.photo && x.file).map((x) => fileOf(x.file)))
      .then((fs) => { if (shown === e) api.prefetch(fs); }, () => {});
  }
  /** The last PHOTO_KEEP opened photos keep their decode; the older ones drop it (their settings stay). */
  let kept = [];
  function keep(e) {
    kept = [e, ...kept.filter((x) => x !== e)];
    for (const o of kept.slice(PHOTO_KEEP)) if (o !== shown && o !== cur) o.photo = null;
    kept = kept.filter((x) => x.photo);
  }
  /** Sviluppo: show `e`, and mark it as the selection. */
  async function go(e) {
    if (!e || !(await free(e))) return;
    cur = e; sel = new Set([e.id]); anchor = e;
    marks(); strip.querySelector('.cur')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    await open(e);
  }
  /** The person asks for `e` in Sviluppo: true at once, or, during an export (the engine holds its photo) or a batch (it opens them in
   * turn), once it is over. Until then the photo on screen stays the one marked and edited: with the mark already on `e`, what was
   * done meanwhile went to neither (6.13). False when another photo was asked for since, or Sviluppo was left. */
  let asked = 0;
  async function free(e) {
    const my = ++asked, busy = () => busyBatch || api.exporting();
    if (!busy() || e === shown) return true;
    toast(`Apro «${e.name}» appena finisce l'esportazione`);
    if (shown) { cur = shown; marks(); }
    while (busy()) await sleep(100);
    return my === asked && view === 'dev' && byId.has(e.id);
  }
  /** A render of the shown photo (app.js, full renders only): its look becomes the thumbnail (debounced: a slider drag). */
  // By the photo, not by `shown`: a render still running when the next photo was asked for (arrows) lands after it, and its
  // look still belongs to its own photo.
  function rendered(p) {
    const e = kept.find((x) => x.photo === p);
    if (!e || !p.after) return;
    clearTimeout(e.lookTimer);   // per photo: the next photo's render must not cancel this one's
    e.lookTimer = setTimeout(() => {
      if (!p.after) return;
      if (shown === e) e.state = api.snapshot();
      thumbFromImage(p.after).then((blob) => {
        if (e.look) URL.revokeObjectURL(e.look);
        e.lookBlob = blob; e.look = URL.createObjectURL(blob); e.stale = false; save(e);
        if (e.thumb) { URL.revokeObjectURL(e.thumb); e.thumb = null; thumbsMade = thumbsMade.filter((x) => x !== e); }
        paint(e); bgSoon();
      });
    }, 300);
  }

  // ---------- background looks: patched photos in view (Libreria only, one at a time) ----------
  const QUIET_MS = 500;   // this long after the last touch (a choice: rollview.js's)
  let bgTimer = 0, bgRunning = false;
  function bgSoon() { clearTimeout(bgTimer); bgTimer = setTimeout(bg, 400); }
  async function bg() {
    if (view === 'dev') { develop(); return; }
    if (bgRunning || busyBatch) return;
    if (api.exporting()) { bgSoon(); return; }   // no photo opens during an export: this one was taken for unreadable
    const e = entries.find((x) => x.inView && !offline(x) && (x.patch || x.stale) && !x.unreadable);
    if (!e) return;
    bgRunning = true;
    try {
      e.stale = false;
      // a photo that cannot be decoded keeps its patch: without the mark it was the first one in view again, decoded for ever.
      // `seq`: this open's own number; a later one means a newer open replaced it, not a failure.
      const seq = openSeq + (opening?.e === e ? 0 : 1);
      if (await open(e)) await waitLook(e); else if (openSeq === seq) e.unreadable = true;
    } finally { bgRunning = false; bgSoon(); }
  }
  /** Sviluppo's sheet (drawing D2): the photos in sight as they would open now, one at a time while the engine has nothing else to do (app.js developThumb,
   * the phone's roll's): with their own settings, or, never opened, with the film and the scanner on screen. Not kept: the next start makes them again. */
  let touched = 0;
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, (x) => { if (ev !== 'pointermove' || x.buttons) touched = performance.now(); }, { capture: true, passive: true });
  async function develop() {
    if (bgRunning || !DESK.matches || !shown) return;
    const fresh = api.fresh(), wants = (e) => (e.state && !e.patch && !e.stale && e.look ? null : over(e.state ?? fresh, e.patch ?? {}));
    const e = entries.find((x) => { const w = x.inView && x !== shown && x.file && !x.unreadable && wants(x); return w && x.lookOf !== JSON.stringify(w); });
    if (!e) return;
    if (busyBatch || document.hidden || performance.now() - touched < QUIET_MS || !api.idle()) { bgSoon(); return; }
    bgRunning = true;
    const state = wants(e), of = JSON.stringify(state);
    try {
      const file = await fileOf(e.file), img = await api.develop({ file, state, autoEv: e.autoEv, meterEv: e.meterEv });
      if (img && view === 'dev' && e !== shown) {
        const blob = await thumbFromImage(img);
        if (e.look) URL.revokeObjectURL(e.look);
        e.look = URL.createObjectURL(blob); e.lookOf = of; e.stale = false; paint(e);
      }
    } catch { e.lookOf = of; } finally { bgRunning = false; bgSoon(); }   // one that cannot be developed keeps the picture it has
  }
  // the look thumbnail lands ~300 ms after the render (rendered): wait for it, at most a few seconds
  const waitLook = (e) => new Promise((r) => { const old = e.look, t0 = performance.now(); const t = setInterval(() => { if (e.look !== old || performance.now() - t0 > 8000) { clearInterval(t); r(); } }, 100); });

  // ---------- batch actions (Libreria's column) ----------
  /** `patch` (a partial snapshot) onto each target: the shown photo at once (one undo step), the others kept for their open. */
  async function applyAll(patch, msg, ts = targets()) {
    for (const e of ts) {
      if (e === shown) { await api.restore(over(api.snapshot(), patch)); api.edited(); e.state = api.snapshot(); }
      else if (e.state) { e.state = over(e.state, patch); e.stale = true; }
      else e.patch = e.patch ? over(e.patch, patch) : patch;
      paint(e); save(e);
    }
    if (msg) toast(msg.replace('#', said(ts)));
    drawGrid(); drawCol(); bgSoon();
  }
  /** The look of the photo on screen on every other one ("Usa queste correzioni per tutte"), and back from it. */
  async function useForAll() {
    const ts = entries.filter((e) => e !== shown), was = ts.map((e) => [e, e.state, e.patch, e.preset]);
    await applyAll(api.lookOf(api.snapshot()), '', ts);
    const now = ts.map((e) => [e.state, e.patch]);
    api.note(`Look usato per ${ts.length > 1 ? (ts.some(movie) ? `gli altri ${ts.length}` : `le altre ${ts.length} foto`) : movie(ts[0]) ? 'l’altro video' : 'l’altra foto'}`, { action: 'Annulla', run: () => {
      was.forEach(([e, state, patch, preset], i) => { if (e.state !== now[i][0] || e.patch !== now[i][1]) return; Object.assign(e, { state, patch, preset, stale: true }); paint(e); save(e); });
      head();
    } });
    head();
  }
  function applyPreset(p) {
    return applyAll(api.lookOf(p), `${p.name}: applicato a #`).then(() => {
      for (const e of targets()) { e.preset = p.name; save(e); }
      drawGrid();
    });
  }
  function copy() {
    if (!cur?.state && cur !== shown) { toast('Apri prima quello da cui copiare'); return; }
    clip = { ...api.lookOf(cur === shown ? api.snapshot() : cur.state), from: cur.name };
    toast(`Copiato il look di ${cur.name}`); drawCol();
  }
  function paste() {
    if (!clip) return;
    const { from: _, ...p } = clip;
    applyAll(p, 'Impostazioni incollate su #');
  }
  async function resetAll() {
    const ts = targets();
    for (const e of ts) {
      e.patch = null; e.preset = '';
      if (e === shown) { await api.restore(e.base); api.edited(); e.state = api.snapshot(); }
      else if (e.base) { e.state = e.base; e.stale = true; }
      paint(e); save(e);
    }
    toast(`${said(ts)}: azzerat${end(ts)}`); drawGrid(); drawCol(); bgSoon();
  }
  // Export: one photo at a time through the app's own export (same memory as a single one), straight to the downloads, nothing
  // to pick (user 2026-12-06: "salvate subito senza chiedere nome e posizione"). One photo: its JPEG; more: one ZIP of them
  // (lib/zip.js; the finished JPEGs are kept as Blobs until the end, not copied). Annulla or an error still delivers what is
  // done. A ZIP past ZIP_PART_MAX is downloaded at once and the next photos go into a second one (…_parte2.zip).
  async function exportAll() {
    const ts = targets();
    if (!ts.length || busyBatch) return;
    if (api.exporting()) { toast('C’è già un’esportazione in corso: riprova appena finisce'); return; }   // no photo opens during one: they were all skipped
    busyBatch = true; drawCol();
    // the photos never opened take the film and the scanner on screen now (their cells show it), not those of the photo before them
    { const { film, scanner } = api.snapshot(); batchLook = ({ film: _, scanner: __, rot, dust, ...st }) => ({ ...st, ...(film ? { film } : {}), scanner, rot, ...(dust ? { dust } : {}) }); }
    const names = new Set(), bar = () => $('lbpg'), stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, '').replace(/(\d{8})/, '$1-');
    let ok = 0, n = 0, zip = null, part = 0, single = null;
    // split: this ZIP is full and more may follow, so it and the next are numbered parts
    const flush = (split) => {
      if (zip?.count()) api.download(zip.blob(), `finally-cool-film_${stamp}${split || part > 1 ? `_parte${part}` : ''}.zip`);
      zip = null;
    };
    try {
      for (const e of ts) {
        if (!busyBatch) break;   // Annulla
        n++;
        $('lbexst').textContent = `${n}/${ts.length} · ${e.name}`;
        bar().style.width = `${100 * (n - 1) / ts.length}%`;
        if (!(await open(e))) continue;
        if (view === 'dev') { cur = e; marks(); }   // the batch opens them on screen: the strip follows
        let got = null;
        await api.exportFull(false, (blob, name) => { got = { blob, name }; });
        if (!got) continue;   // the export failed: its error is on the status line
        const nm = uniqueName(names, got.name); ok++;
        if (ts.length === 1) { single = { blob: got.blob, name: nm }; continue; }
        if (!zip) { zip = zipWriter(); part++; }
        await zip.add(nm, got.blob);
        if (zip.size() >= ZIP_PART_MAX) flush(true);
      }
    } catch (e) { api.status('Export in serie fallito: ' + (e?.message || e)); }
    finally {
      if (single) api.download(single.blob, single.name);
      flush(false);
      busyBatch = false; batchLook = null;
      toast(`${ts.some(movie) ? `Esportati ${ok} di ${ts.length}` : `${ok}/${ts.length} foto esportate`}${ok > 1 ? ' in uno zip' : ''}`);
      drawCol(); bgSoon();
    }
  }

  function drawCol() {
    const col = $('lbcol'), ts = targets(), n = ts.length, what = said(ts), presets = loadPresets();
    col.innerHTML = `<h3>Applica a</h3>
      <div class="u2seg lbscope"><button data-s="sel" class="${scope === 'sel' ? 'on' : ''}">Selezionat${end(entries, 'e')} (${sel.size})</button><button data-s="all" class="${scope === 'all' ? 'on' : ''}">Tutt${end(entries, 'e')} (${visibleEntries().length})</button></div>
      <h3>Preset</h3>
      <div class="lbpre">${presets.length ? presets.map((p, i) => `<button data-p="${i}" ${n ? '' : 'disabled'}>${esc(p.name)}</button>`).join('')
        : '<p class="lbnote">Nessun preset: salvane uno da Sviluppo, tab Preset</p>'}</div>
      <p class="lbnote">Come in Sviluppo: tutto il look (Base tranne l'esposizione, Scanner, Effetti, bordo e cornice); esposizione, raddrizza e ritaglio restano di ognuna.</p>
      <h3>Impostazioni</h3>
      <div class="lbtwo"><button class="lbbtn" id="lbcopy" ${cur ? '' : 'disabled'}>Copia</button><button class="lbbtn" id="lbpaste" ${clip && n ? '' : 'disabled'}>Incolla (${n})</button></div>
      <p class="lbnote">${clip ? `Copiate da ${esc(clip.from)}. ` : ''}Lo stesso di un preset: tutto il look; esposizione, raddrizza, ritaglio e rotazione restano di ognuna.</p>
      <h3>Esporta</h3>
      ${busyBatch ? `<button class="lbbtn" id="lbstop">Annulla</button>` : `<button class="lbbtn lbpri" id="lbexp" ${n ? '' : 'disabled'}>Esporta ${what}</button>`}
      <div class="lbprog" ${busyBatch ? '' : 'hidden'}><div class="lbexst" id="lbexst"></div><div class="u2bar"><i id="lbpg"></i></div></div>
      <p class="lbnote">A risoluzione piena, nei download: una foto come JPEG, un video come MP4, più d’uno in un unico zip. Qualità JPEG: quella dell'export singolo.</p>
      <button class="lbbtn" id="lbreset" ${n && !busyBatch ? '' : 'disabled'} style="margin-top:18px">Azzera ${what}</button>
      <button class="lbbtn" id="lbremove" ${n && !busyBatch ? '' : 'disabled'} style="margin-top:6px">Rimuovi ${n} dalla libreria</button>
      <p class="lbnote">Toglie i file e le loro modifiche dall'indice; gli originali restano dove sono.</p>`;
    col.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { scope = b.dataset.s; drawCol(); });
    col.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { const p = presets[+b.dataset.p]; if (p) applyPreset(p); });
    col.querySelector('#lbcopy').onclick = copy;
    col.querySelector('#lbpaste').onclick = paste;
    col.querySelector('#lbreset').onclick = resetAll;
    col.querySelector('#lbremove').onclick = remove;
    if ($('lbexp')) $('lbexp').onclick = exportAll;
    if ($('lbstop')) $('lbstop').onclick = () => { busyBatch = false; drawCol(); };
  }

  /** Remove the targets from the library and the index (their files are not touched), given back by the note's Annulla. */
  function remove() {
    const ts = new Set(targets());
    if (!ts.size || busyBatch) return;
    stash();   // the shown one's last settings go with it, to come back with it
    const was = shown, had = kept, at = cur;
    deletePhotos([...ts].map((e) => e.key));
    for (const e of ts) {
      byKey.delete(e.key); byId.delete(e.id); sel.delete(e.id);
      if (e === shown) shown = null;
    }
    const next = ordered().find((e) => !ts.has(e) && ordered().indexOf(e) > ordered().indexOf(cur)) || ordered().find((e) => !ts.has(e));
    entries = entries.filter((e) => !ts.has(e)); kept = kept.filter((e) => !ts.has(e));
    reindex();
    if (ts.has(cur)) { cur = next || null; if (cur) { sel.add(cur.id); anchor = cur; } }
    const drawn = () => { syncChrome(); if (entries.length) { drawGrid(); drawCol(); } else setView('dev'); };
    drawn();
    const over = setTimeout(() => { for (const e of ts) for (const u of [e.look, e.thumb]) if (u) URL.revokeObjectURL(u); }, ACTION_MS + 1000);   // once they cannot come back
    api.note(`${said([...ts])}: tolt${end([...ts])} dalla libreria`, { action: 'Annulla', run: () => {
      clearTimeout(over);
      const back = [...ts].filter((e) => !byKey.has(e.key));   // (added again by hand meanwhile: that one stays)
      for (const e of back) { byKey.set(e.key, e); byId.set(e.id, e); putPhoto(record(e)); }
      entries = [...entries, ...back]; kept = [...kept, ...had.filter((e) => back.includes(e))]; reindex();
      if (!shown && back.includes(was) && api.current() === was.photo) shown = was;
      if (back.includes(at)) { cur = anchor = at; sel = new Set(back.map((e) => e.id)); }
      if (view !== 'lib') setView('lib'); else drawn();
    } });
  }
  /** Entries in name order, `i` their index (byName). */
  function reindex() { entries.sort(cmpName); entries.forEach((e, i) => { e.i = i; }); }

  // ---------- the index (catalog.js): one record per photo, written shortly after each change ----------
  const record = (e) => ({ key: e.key, name: e.name, rating: e.rating ?? null, state: e.state ?? null, base: e.base ?? null,
    patch: e.patch ?? null, preset: e.preset || '', look: e.lookBlob || null, stale: !!e.stale, dir: e.dir ?? null, seconds: e.seconds ?? null });
  function save(e) { clearTimeout(e.saveT); e.saveT = setTimeout(() => { if (byKey.get(e.key) === e) putPhoto(record(e)); }, 400); }
  // closing the tab: the shown photo's last settings (its look follows on the next open)
  addEventListener('pagehide', () => { stash(); if (shown) putPhoto(record(shown)); });
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stash(); });
  /** The index back at start: every photo as it was, without its file; kept folders the browser still lets us read are read
   * again at once (the others wait for a click: Riapri). */
  const restored = (async () => {
    const recs = await allPhotos();
    dirs = await allFolders();
    for (const r of recs) {
      if (byKey.has(r.key)) continue;
      for (const s of [r.state, r.base, r.patch]) dropRemoved(s);
      const e = { ...r, id: nextId++, file: null, lookBlob: r.look || null, look: r.look ? URL.createObjectURL(r.look) : null };
      entries.push(e); byKey.set(e.key, e); byId.set(e.id, e);
    }
    reindex();
    if (!entries.length) return;
    syncChrome();
    if (DESK.matches) await setView('lib');
    for (const d of dirs) {
      if (APP) { if (entries.some((e) => offline(e) && e.dir === d.id)) await addNow(await listFolder(d.id).catch(() => []), d.id); continue; }
      if (entries.some((e) => offline(e) && e.dir === d.id) && (await d.handle.queryPermission({ mode: 'read' }).catch(() => '')) === 'granted') await addNow(await walk(d.handle), d.id);
    }
  })().catch((e) => api.status('Indice della libreria non letto: ' + (e?.message || e)));

  // ---------- views ----------
  async function setView(v) {
    if (!entries.length) v = 'dev';
    const from = view === 'lib' && v === 'dev' ? imgOf(cur) : null, turning = view !== v;
    view = v;
    document.body.classList.toggle('lblib', v === 'lib');
    $('lbseg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    $('lbview').hidden = $('lbcol').hidden = v !== 'lib';
    if (v === 'lib') { stash(); api.prefetch([]); drawGrid(); drawCol(); grid.querySelector('.cur')?.scrollIntoView({ block: 'nearest' }); if (turning) toCell(); bgSoon(); }
    else { drawStrip(); if (from) api.grow(from.img, from.rect, shown === cur); const e = cur; if (e && await free(e)) { cur = e; marks(); if (!(await open(e)) && view === 'dev' && cur === e) api.grown(); } }
  }
  // the photo's own picture goes between its cell and the editor (app.js picture): where it was, where it is
  const imgOf = (e) => {
    const img = e && [...grid.querySelectorAll('.lbc')].find((c) => entryOf(c) === e)?.querySelector('img:not([hidden])');
    return img?.naturalWidth && img.getClientRects().length ? { img, rect: img.getBoundingClientRect() } : null;
  };
  function toCell() {
    const c = shown && shown === cur && api.current() === shown.photo ? imgOf(shown) : null;
    if (c) api.shrink(c.rect); else enter($('lbview'), { dur: MOTION.quick });
  }
  $('lbseg').querySelectorAll('button').forEach((b) => b.onclick = () => setView(b.dataset.v));
  function syncChrome() {
    const on = entries.length > 0 && DESK.matches;
    document.body.classList.toggle('lbon', on);
    document.body.classList.toggle('lbstrip', on);
    $('lbseg').hidden = $('lbside').hidden = $('lbcap').hidden = !on;
    if (!on && view === 'lib') setView('dev');
  }
  DESK.addEventListener('change', syncChrome);

  // keys: G / D the views, arrows the next photo (Sviluppo: the strip's order; Libreria: moves the selection), Enter opens,
  // Cmd / Ctrl+A selects every photo in the filter. Not while typing or on a slider (its own arrows).
  addEventListener('keydown', (ev) => {
    if (!document.body.classList.contains('lbon') || isTyping(ev.target) || ev.target.matches?.('input[type=range]') || document.querySelector('.u2modal:not(.m-out)')) return;
    const k = ev.key, vis = visibleEntries().includes(cur) ? visibleEntries() : ordered();
    if (k === 'g' || k === 'G') setView('lib');
    else if (k === 'd' || k === 'D' || (k === 'Enter' && view === 'lib')) setView('dev');
    else if (k === 'ArrowRight' || k === 'ArrowLeft') {
      if (view === 'dev') { if (step(k === 'ArrowRight' ? 1 : -1)) ev.preventDefault(); return; }
      const e = vis[vis.indexOf(cur) + (k === 'ArrowRight' ? 1 : -1)];
      if (!e) return;
      ev.preventDefault();
      pick(e, {}); grid.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
    } else if ((k === 'Delete' || k === 'Backspace') && view === 'lib' && sel.size) {
      ev.preventDefault(); scope = 'sel'; remove();
    } else if ((ev.metaKey || ev.ctrlKey) && (k === 'a' || k === 'A') && view === 'lib') {
      ev.preventDefault(); sel = new Set(visibleEntries().map((e) => e.id)); marks(); drawCol();
    } else return;
  });

  /** Add photos (the picker, a folder, a drop; `dir`: the kept folder they come from): a photo already in the index without its
   * file gets it back (and its settings with it); one already there with its file is skipped (same name, size and date: the
   * same file). Straight to Sviluppo, the first of them if there was none open, with all of them on its sheet. */
  const add = async (files, dir = null) => { await restored; return addNow(files, dir); };
  async function addNow(files, dir = null) {
    let back = 0;
    const fresh = [];
    const ok = await Promise.all([...files].map(isPhoto));
    // the key once per file: a File whose date is unknown (Android's file picker in the app) answers lastModified with the
    // time it is asked, so a key computed again later is another key
    for (const f of [...files].filter((_, i) => ok[i])) {
      const key = keyOf(f), e = byKey.get(key);
      if (!e) fresh.push({ f, key });
      else if (!e.file) { e.file = f; e.unreadable = false; if (dir !== null) e.dir = dir; back++; paint(e); if (!e.look) { queue.add(e); pump(); } }
    }
    if (back) toast(`${back} ricollegat${end(entries, 'e')} all'indice`);
    if (!fresh.length) { if (!back && files.length) toast('Niente di nuovo'); if (back && view === 'lib') drawGrid(); return; }
    const added = fresh.map(({ f, key }) => {
      const e = { id: nextId++, key, name: f.name, file: f, dir };
      entries.push(e); byKey.set(e.key, e); byId.set(e.id, e); rateQ.push(e); save(e);
      return e;
    });
    reindex(); rate();
    syncChrome();
    const first = added.reduce((a, b) => (cmpName(b, a) < 0 ? b : a));
    if (!cur || fresh.length === 1) { cur = first; sel = new Set([first.id]); anchor = first; }
    await setView('dev');
  }

  return { add, rendered, overlaid, count: () => entries.length, movies: () => entries.filter(movie).length, useForAll, hint: $('lbhint'),
    /** Every photo, from Sviluppo's Esporta: the Libreria shows how far it is. */
    exportAll() { scope = 'all'; filter = 'all'; setView('lib').then(exportAll); } };
}

/** The kept folders: the browser's (catalog.js, with their handles) or the Android app's ({ id, name }: Android keeps them). */
const allFolders = async () => (APP ? folders() : allDirs());

/** Every photo in a folder handle and its subfolders, as Files. */
async function walk(dir) {
  const out = [];
  for await (const h of dir.values()) {
    if (h.kind === 'directory') out.push(...await walk(h));
    else if (PHOTO.test(h.name) || !/\.\w+$/.test(h.name)) { const f = await h.getFile(); if (await isPhoto(f)) out.push(f); }
  }
  return out;
}

// ---------- thumbnail decoding ----------
// A pool of DECODERS workers (thumb-worker.js), started on the first thumbnail; each takes one file at a time. A worker that
// cannot start or dies fails its request (the cell shows the name).
const workers = [], waiting = new Map();
let reqId = 0;
function worker() {
  const free = workers.find((w) => !w.busy);
  if (free || workers.length >= DECODERS) return free;
  // the worker URL carries the page's cache-busting query (scripts/stamp-version.sh stamps this module's import)
  const w = { busy: false, it: new Worker(new URL('./thumb-worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }) };
  w.it.onmessage = ({ data: { id, blob, error } }) => { const r = waiting.get(id); waiting.delete(id); w.busy = false; blob ? r?.ok(blob) : r?.ko(new Error(error)); };
  w.it.onerror = () => { for (const [id, r] of waiting) if (r.w === w) { waiting.delete(id); r.ko(new Error('worker')); } workers.splice(workers.indexOf(w), 1); w.it.terminate(); };
  workers.push(w);
  return w;
}
/** A small JPEG (THUMB_H tall) of `file` for the grid: the photo as shot (thumb-worker.js says how, by file type). The caller
 * (pump) keeps at most DECODERS of these in flight, so a worker is free. `e`: its entry, told how long a video is. */
async function thumbOf(file, e) {
  if (isMovie(file)) {   // one of its frames (movie.js), here: the worker has no way to it
    const bmp = await (await import('./movie.js' + new URL(import.meta.url).search)).still(file, CINE_BASE.moment, () => {});
    e.seconds = bmp.seconds;
    try { return await toJpeg(bmp, 1, THUMB_H); } finally { bmp.close(); }
  }
  const w = worker(), id = ++reqId;
  w.busy = true;
  return new Promise((ok, ko) => { waiting.set(id, { ok, ko, w }); w.it.postMessage({ id, file, h: THUMB_H }); });
}
/** A rendered frame (ImageData) as a thumbnail (a JPEG blob: the index keeps it). */
export async function thumbFromImage(img) {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d', { colorSpace: img.colorSpace }).putImageData(img, 0, 0);
  const bmp = await createImageBitmap(c, { resizeHeight: THUMB_H, resizeQuality: 'high' });
  try { return await toJpeg(bmp, 1, THUMB_H); } finally { bmp.close(); }
}

const CSS = `
/* Sviluppo (drawing D2, user 2026-12-24): the contact sheet on the photo's left, how many and how many edited over it, the advice under it; in Movie, whose left
   stays empty, a row under the photo */
body.u2desk.lbstrip:not(.u2movie) { grid-template-columns: clamp(300px, 32.6vw, 470px) minmax(0, 1fr) clamp(312px, 22.9vw, 330px); grid-template-rows: auto minmax(0, 1fr) 66px; grid-template-areas: "head head head" "strip stage u2" "strip cap u2"; }
body.u2desk.u2movie.lbstrip { grid-template-rows: auto minmax(0, 1fr) ${STRIP_H}px; grid-template-areas: "head head head" ". stage u2" ". strip u2"; }
#lbside, #lbcap { display: none; }
body.u2desk.lbstrip #lbside:not([hidden]) { grid-area: strip; display: flex; flex-direction: column; min-height: 0; padding: 6px 0 20px 20px; }
.lbhead { display: flex; justify-content: space-between; align-items: center; padding: 4px 2px 12px; } #lball { border: 0; background: none; padding: 0; font: inherit; font-size: 21px; font-weight: 650; letter-spacing: -.02em; line-height: 26px; color: var(--fg); cursor: pointer; } .lbhead span { font-size: 15px; color: var(--muted); }
#lbstrip { flex: 0 1 auto; min-height: 0; overflow-y: auto; background: var(--film); padding: 8px 5px 4px; display: grid; grid-template-columns: repeat(4, 1fr); row-gap: 4px; align-content: start; counter-reset: photo; scrollbar-width: thin; scrollbar-color: #565C61 transparent; }
#lbstrip .lbc { position: relative; background: none; border: 0; border-radius: 0; padding: 0 3px 22px; aspect-ratio: auto; counter-increment: photo; cursor: pointer; } #lbstrip .lbc:hover { filter: brightness(1.12); }
#lbstrip .lbpic { height: auto; aspect-ratio: 3 / 4; background: #1D2022; } #lbstrip .lbpic img { width: 100%; height: 100%; object-fit: cover; } #lbstrip .lbc.ls .lbpic { background: #08090A; } #lbstrip .lbc.ls img { object-fit: contain; } #lbstrip .lbc.look .lbpic img { box-shadow: none; }
#lbstrip .lbc::before { content: counter(photo); position: absolute; left: 6px; bottom: 0; font: 600 12px/22px "JetBrains Mono", ui-monospace, Menlo, monospace; color: #DFE3E2; }
#lbstrip .lbc.ed::after { content: ""; position: absolute; right: 7px; bottom: 7px; width: 7px; height: 7px; border-radius: 50%; background: #FFB4A8; }
body.u2desk .u2msc { height: auto; margin: 18px 0 0 4px; gap: 12px; font-size: 14.5px; line-height: 1.4; color: var(--fg); cursor: pointer; } body.u2desk .u2msc canvas { width: 32px; height: 32px; margin: 0; } body.u2desk .u2msc span { white-space: normal; }
body.u2desk.lbstrip:not(.u2movie) #lbcap:not([hidden]) { grid-area: cap; display: flex; align-items: center; justify-content: center; gap: 8px; height: 44px; margin-top: 8px; font-size: 15px; } #lbcap b { font-weight: 650; } #lbcap span { font-size: 13.5px; color: var(--muted); margin-left: 14px; }
body.u2desk.u2movie.lbstrip #lbside { padding: 0; } .u2movie :is(.lbhead, #lbside .u2msc, #lbstrip .add) { display: none !important; }
.u2movie #lbstrip { flex: 1; display: flex; gap: 6px; align-items: center; overflow-x: auto; overflow-y: hidden; padding: 8px 10px; } .u2movie #lbstrip .lbc { flex: none; width: 58px; padding: 0; } .u2movie #lbstrip .lbc::before { display: none; }
/* Libreria: over the photo's area and the column (the editor stays laid out under it: no refit, no resize) */
#lbview, #lbcol { display: none; }
body.u2desk.lblib #lbview:not([hidden]) { grid-row: 2 / -1; grid-column: 1 / -2; display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; background: var(--bg); z-index: 20; }
body.u2desk.u2movie.lblib #lbview:not([hidden]) { grid-column: 2 / 3; }
body.u2desk.lblib #lbcol:not([hidden]) { grid-row: 2 / -1; grid-column: -2 / -1; display: block; overflow-y: auto; background: var(--card); border-left: 1px solid var(--line);
  padding: 14px 16px 20px; z-index: 20; scrollbar-width: thin; }
.lbseg { display: none; }
/* the way back from the Libreria; into it: the sheet's title, G, the ··· menu */
body.u2desk.lbon.lblib .lbseg:not([hidden]) { display: flex; margin: 0 0 0 16px; background: var(--seg); border-radius: var(--r); padding: 3px; }
.lbseg button { border: 0; background: none; color: var(--fg); padding: 0 14px; height: 38px; border-radius: 4px; font-size: 14px; }
.lbseg button.on { background: var(--segon); font-weight: 600; }
body.u2desk.lbon header h1 { flex: none; }
/* Libreria: the header's undo / redo and Esporta act on the photo in Sviluppo, which the grid hides (the column exports) */
body.u2desk.lblib #u2undo, body.u2desk.lblib #u2redo, body.u2desk.lblib #u2export { display: none; }
.lbbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 13px; }
.lbbar b { color: var(--fg); font-weight: 500; } .lbsp { flex: 1; }
.lbchip { border: 1px solid var(--line); background: none; color: var(--muted); border-radius: var(--r); padding: 5px 11px; font-size: 13.5px; }
.lbchip.on { border-color: var(--fg); color: var(--fg); font-weight: 600; } .lbchip:hover { color: var(--fg); }
.lbsize input { width: 90px; vertical-align: middle; accent-color: var(--fg); }
.lbgrid { overflow-y: auto; padding: 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--ts, 170px), 1fr)); gap: 10px; align-content: start; scrollbar-width: thin; }
.lbempty { color: var(--muted); padding: 30px; }
.lbc { position: relative; aspect-ratio: 1; border-radius: 6px; padding: 10px 10px 24px; border: 1px solid transparent; background: var(--seg); user-select: none; -webkit-user-select: none;
  content-visibility: auto; contain-intrinsic-size: auto 170px; cursor: default; }
.lbc:hover { background: var(--line); } .lbc.off .lbpic { opacity: .45; }
.lbrelink { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 2px 0 6px; color: var(--fg); } .lbc.sel { background: var(--segon); border-color: var(--fg); } .lbc.cur { outline: 2px solid var(--fg); outline-offset: -2px; }
#lbstrip .lbc.cur { outline: 0; } #lbstrip .lbc.cur .lbpic { overflow: visible; } #lbstrip .lbc.cur { content-visibility: visible; z-index: 1; } #lbstrip .lbc.cur .lbpic::after { content: ""; position: absolute; inset: -5px -6px; background: ${PENCIL} center / 100% 100% no-repeat; }
.lbpic { width: 100%; height: 100%; display: grid; place-items: center; position: relative; overflow: hidden; }
.lbpic img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
.lbc.look .lbpic img { box-shadow: 0 0 0 2px var(--fg); }
.lbn { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; font-size: 11px; color: var(--muted); padding: 4px; word-break: break-all; }
.lbpic img:not([hidden]) + .lbn { display: none; }
#lbstrip .lbn { font-size: 9px; }
.lbtag { position: absolute; left: 9px; right: 9px; bottom: 5px; display: flex; gap: 6px; justify-content: space-between; font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; }
.lbtag span:first-child { overflow: hidden; text-overflow: ellipsis; flex: 1; } .lbp { color: var(--accent); overflow: hidden; text-overflow: ellipsis; }
.lbr { color: var(--accent); flex: none; letter-spacing: -1px; } .lbr:empty { display: none; }
.lbsortl { margin-left: 8px; }
.lbc.ed .lbtag span:first-child::before { content: ""; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); margin-right: 5px; }
#lbcol h3 { margin: 18px 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); } #lbcol h3:first-child { margin-top: 0; }
.lbscope { margin: 0; }
.lbpre { display: flex; flex-direction: column; border-top: 1px solid var(--line); }
.lbpre button { text-align: left; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--fg); padding: 9px 4px; font-size: 14px; }
.lbpre button:hover:not(:disabled) { color: var(--accent); } .lbpre button:disabled { opacity: .4; }
.lbnote { font-size: 12px; color: var(--muted); margin: 6px 0 0; line-height: 1.35; }
.lbtwo { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.lbbtn { display: block; width: 100%; padding: 9px; border-radius: var(--r); border: 1px solid var(--line); background: var(--key); color: var(--fg); font-weight: 500; font-size: 14px; }
.lbbtn:hover:not(:disabled) { background: var(--seg); } .lbbtn:disabled { opacity: .4; }
.lbpri, .lbpri:hover:not(:disabled) { background: var(--pri); border-color: var(--pri); color: var(--onpri); font-weight: 600; }
.lbprog { margin-top: 10px; } .lbexst { font-size: 12px; color: var(--muted); margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lbtoast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); background: var(--film); color: #F0F2F1; padding: 10px 14px; border-radius: var(--r); font-size: 14px;
  opacity: 0; transition: opacity var(--m-quick); pointer-events: none; z-index: 60; }
.lbtoast.on { opacity: 1; }
`;
