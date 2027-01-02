// The film, the scanner and the presets, chosen as an industrial label is read: a band of the stock's own colour with its name on it (user,
// 2026-12-24: "la scelta delle pellicole etichette mi piace tanto"; drawings E2). The phone (user, 2026-12-25): the photo large above, the bands under it
// turned like a wheel (bandWheel), by maker; the scanner and the presets are the pages beside them. The desktop: a card under the header's button, with all of
// them in sight (bandList). The welcome has the wheel alone.
import { FILMS, filmCard, filmOf } from './films.js';
import { enter, reduced } from './motion.js';
import { DESK } from './util.js';

const GRAIN_NAMES = ['finissima', 'fine', 'media', 'marcata', 'grossa'];   // by films.js filmCard's step
const PAGES = [['films', 'Pellicola'], ['scan', 'Scanner'], ['presets', 'Preset']], DESK_TABS = [['films', 'Pellicole'], ['presets', 'Preset']];   // the desktop's card has the scanner under the films (D3)
const MAKERS = ['Kodak', 'Fujifilm', 'Ilford', 'Altre'];   // the last: the small makers (CineStill, Harman, LomoChrome)
const makerOf = (id) => { const m = filmOf(id).name.split(' ')[0]; return MAKERS.includes(m) ? m : MAKERS.at(-1); };
/** Every stock, by maker (each one's black and white after its colours, as films.js lists them). */
const STOCKS = MAKERS.flatMap((m) => FILMS.filter((f) => makerOf(f.id) === m));
export const STOCK_IDS = STOCKS.map((f) => f.id);
// The scanners as bands: colours of ours, away from the films' (a choice); their words are theirs in short (tips.js scanNone..)
const SCAN_BANDS = [['scanNone', 'Nessuno', 'Solo la pellicola', '#dfe2e4'], ['scanFrontier', 'Frontier', 'Più contrasto', '#a9c3d4'], ['scanNoritsu', 'Noritsu', 'Ombre calde, colori pieni', '#dcb98f'],
  ['scanPrint', 'Cinema', 'Stampata e proiettata', '#d9a3a0'], ['scanSlide', 'Proiettore', 'La diapositiva com’è', '#d9a3a0']];
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const LONG = 12;   // letters: a longer name (Sun-kissed 400) is set smaller when open, beside its words and the tick
/** The name on a stock's band: with its speed, where the short one does not say it (C200, Pro 400H do). */
export const bandName = (id) => { const { under, iso } = filmCard(id); return under.includes(iso) ? under : `${under} ${iso}`; };
function scanBand([id, name, line, label]) {
  return { id, html: `<button role="radio" class="u2band" data-scan="${id}" style="--label:${label}"><b>${name}</b><span class="one">${line}</span>${CHECK}</button>` };
}
function band({ id }) {
  const c = filmCard(id), grain = `grana ${GRAIN_NAMES[c.step - 1]}`;
  const line = `${c.line}${c.estimate ? ' · stima' : ''}`;
  return { id, html: `<button role="radio" class="u2band${bandName(id).length > LONG ? ' long' : ''}" data-film="${id}" style="--label:${c.label}" aria-label="${c.name}, ISO ${c.iso}. ${c.line}. G${grain.slice(1)}.${c.estimate ? ' Resa stimata.' : ''}">
    <b>${bandName(id)}</b><span>${line}<small>${grain}</small></span>${CHECK}</button>` };
}

const FOLLOW_MS = 55;     // the band under the finger opens, and the last one closes, this fast (a time constant, a choice: a quick finger leaves a wave behind it)
const OUT_PX = 44;        // let go this far above or under the list: nothing is chosen (a finger's height)
const CALM_MS = 300;      // and what it stopped on is chosen, a whole development, if no finger is back on it for this long (a choice: the preview is there at once)
const REST_MS = 130;      // a wheel without a finger that has not moved for this long has stopped (iOS before 26 has no scrollend; longer than between two of its scroll events)

/** What the two lists of bands share. `items`: [{ id, html }]; `wrap(html)`: around each. how open each band is, 0 to 1, one in all: its own room and the
 * shift of those after it follow in the CSS (--w, --c), with no layout. */
function bandsIn(box, items, value, wrap = (html) => html) {
  box.setAttribute('role', 'radiogroup');
  box.innerHTML = `<div class="u2bandsin">${items.map((x) => wrap(x.html)).join('')}</div>`;
  const inner = box.firstElementChild, bands = [...inner.querySelectorAll('.u2band')], n = bands.length, laid = [];
  return {
    inner, bands, n, chosen: () => Math.max(0, items.findIndex((x) => x.id === value())),
    /** `from`: how open is what is before the first (a wheel: half, so that the open one is in the middle). */
    lay(open, from = 0) {
      let c = from;
      bands.forEach((b, i) => {
        const w = open[i].toFixed(4), before = c.toFixed(4); c += open[i];
        if (laid[i] === w + before) return;   // most have not moved: not styled again
        laid[i] = w + before; b.style.setProperty('--w', w); b.style.setProperty('--c', before);
      });
    },
    say(i) { bands.forEach((b, j) => { b.setAttribute('aria-checked', String(j === i)); b.tabIndex = j === i ? 0 : -1; }); },
    /** A radio group's keys: the arrows choose the next one round, Home / End the ends; not the Libreria's too (its arrows change photo). */
    keys(take, at) {
      box.onkeydown = (e) => {
        const i = at(), to = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i + n - 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault(); e.stopPropagation();
        take(to); bands[to].focus({ preventScroll: true });
      };
    },
  };
}

/** Bands all in sight. `value()`: the id chosen; `choose(id)`: another one is; `aim(id)`: the one under the finger or the mouse, not chosen yet (null: none).
 * A finger that slides over them opens the one under it, the others making room (user, 2026-12-25), and what it leaves is chosen. Returns { mark(): the chosen one marked again, moving(): a finger is on it }. */
function bandList(box, { items, value, choose, aim = () => {}, hold = () => {} }) {
  const { inner, bands, n, chosen, lay, say, keys } = bandsIn(box, items, value), only = (i) => bands.map((_, j) => +(j === i));
  let open = only(chosen());
  const mark = () => { say(chosen()); if (!finger) { open = only(chosen()); lay(open); } };
  const take = (i) => { if (i !== chosen()) choose(items[i].id); mark(); };

  // ---------- the finger ----------
  let finger = null, slid = false, over = -1;   // finger: { id, y, x0, y0 }; slid: the click that follows it has been answered; over: the band aimed at
  const lit = () => {   // the band under the finger, or -1 outside the list; by equal shares of it, so that what opens does not move under the finger
    const r = box.getBoundingClientRect();
    if (finger.y < r.top - OUT_PX || finger.y > r.bottom + OUT_PX) return -1;
    return Math.max(0, Math.min(n - 1, Math.floor((finger.y - inner.getBoundingClientRect().top) / inner.offsetHeight * n)));
  };
  const at = (i) => { if (i !== over) { over = i; aim(i < 0 ? null : items[i].id); } };
  function follow(t) {
    if (!finger) return;
    const dt = Math.min(50, t - (finger.t ?? t)), i = lit(), to = only(i < 0 ? chosen() : i), k = reduced() ? 1 : 1 - Math.exp(-dt / FOLLOW_MS);
    finger.t = t; at(i);
    open = open.map((w, j) => w + (to[j] - w) * k);
    lay(open); requestAnimationFrame(follow);
  }
  const drop = (took) => {
    const i = took ? lit() : -1;
    finger = null; slid = true; hold(false); box.classList.remove('held');   // the rest of the way is a CSS transition: the render that starts now does not stop it
    at(i); over = -1;
    if (i < 0) mark(); else take(i);
  };
  box.addEventListener('pointerdown', (e) => {
    slid = false;
    if (finger || !e.isPrimary || e.button) return;
    finger = { id: e.pointerId, y: e.clientY, x0: e.clientX, y0: e.clientY }; hold(true); box.setPointerCapture(e.pointerId); box.classList.add('held'); requestAnimationFrame(follow);
  });
  const mine = (fn) => (e) => { if (e.pointerId === finger?.id) { finger.y = e.clientY; fn?.(); } };
  box.addEventListener('pointermove', mine());
  // no gesture of the browser's own in it: a quick flick read as a fling took the next tap, wherever it was (Chromium). Sideways is the pages'.
  box.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (finger && e.cancelable && Math.abs(t.clientY - finger.y0) >= Math.abs(t.clientX - finger.x0)) e.preventDefault(); }, { passive: false });
  box.addEventListener('pointerup', mine(() => drop(true)));
  for (const ev of ['pointercancel', 'lostpointercapture']) box.addEventListener(ev, mine(() => drop(false)));
  box.addEventListener('click', (e) => { if (slid && e.detail) e.stopPropagation(); }, { capture: true });
  // the mouse needs no button to look
  bands.forEach((b, i) => { b.onclick = () => take(i); b.onpointerenter = (e) => { if (e.pointerType === 'mouse' && !finger) at(i); }; });
  box.onpointerleave = (e) => { if (e.pointerType === 'mouse' && !finger) at(-1); };
  keys(take, chosen);
  mark();
  return { mark, moving: () => !!finger };
}

/** Bands turned like a wheel: the one in the middle is open, and chosen when it stops there; a tap on another brings it there. The browser's own
 * scrolling, held to a band by still snap points (.u2notch) under the bands that move. `aim(id)`: the one in the middle, while it turns; `hold(on)`: a finger is on it.
 * Returns { mark(): the chosen one marked again and brought to the middle (left alone while it turns), settle(): it stops now, go(id), at(): the id in the middle, moving(): it is turned or a finger is on it }. */
export function bandWheel(box, { items, value, choose, aim = () => {}, hold = () => {} }) {
  const { bands, n, chosen, lay, say, keys } = bandsIn(box, items, value, (html) => `<div class="u2notch">${html}</div>`);
  box.classList.add('wheel');
  // hand: someone has turned it; a scroll nobody asked for (the room changes, the browser snaps again) must not choose the film beside
  let timer = 0, was = -1;   // was: where it was at the last look
  let finger = false, hand = false, turning = false, going = -1, mid = chosen(), frame = 0;   // going: the band a tap has asked for, on its way
  const pitch = () => bands[0].parentElement.offsetHeight, place = () => (pitch() ? box.scrollTop / pitch() : mid);
  const draw = () => { frame = 0; const p = place(); lay(bands.map((_, i) => Math.max(0, 1 - Math.abs(p - i))), -0.5); };
  const middle = (i) => { if (i !== mid) { mid = i; aim(items[i].id); } };
  const bring = (i, smooth) => box.scrollTo({ top: i * pitch(), behavior: smooth && !reduced() ? 'smooth' : 'instant' });
  const soon = () => { clearTimeout(timer); timer = setTimeout(rest, REST_MS); };
  const move = () => { if (!turning) { turning = true; hold(true); box.classList.add('turning'); } };
  const take = (i) => { if (i !== chosen()) choose(items[i].id); say(chosen()); };
  function rest() {
    clearTimeout(timer);
    if (finger) return;
    if (!turning || !pitch()) { hand = false; return; }
    if (box.scrollTop !== was) { was = box.scrollTop; soon(); return; }   // a busy page is late with its scroll events: still going
    middle(going >= 0 ? going : Math.max(0, Math.min(n - 1, Math.round(place()))));
    timer = setTimeout(stop, CALM_MS);
  }
  /** It stops, now: the one in the middle, or the one a tap asked for, is chosen. */
  function stop() {
    clearTimeout(timer); hand = false;
    if (!turning || !pitch()) return;
    const i = going >= 0 ? going : Math.max(0, Math.min(n - 1, Math.round(place())));
    turning = false; going = -1; hold(false); box.classList.remove('turning'); middle(i); take(i);
    if (Math.abs(place() - i) > 0.02) bring(i, true);
  }
  const go = (i) => { going = i; move(); middle(i); take(i); bring(i, true); soon(); };
  box.addEventListener('scroll', () => {
    frame ||= requestAnimationFrame(draw);
    if (!turning && !hand) return;
    move();
    if (going < 0) middle(Math.max(0, Math.min(n - 1, Math.round(place()))));
    soon();
  }, { passive: true });
  box.addEventListener('touchstart', () => { finger = hand = true; going = -1; clearTimeout(timer); hold(true); }, { passive: true });
  for (const ev of ['touchend', 'touchcancel']) box.addEventListener(ev, (e) => { if (!e.touches.length) { finger = false; if (!turning) hold(false); soon(); } }, { passive: true });
  box.addEventListener('wheel', () => { hand = true; going = -1; soon(); }, { passive: true });
  bands.forEach((b, i) => { b.onclick = () => go(i); });
  keys(go, () => mid);
  const mark = () => { say(chosen()); if (finger || turning) return; mid = chosen(); bring(mid, false); draw(); };
  new ResizeObserver(() => { if (pitch()) { box.style.setProperty('--pad', `${(box.clientHeight - pitch()) / 2}px`); mark(); } }).observe(box);
  mark();
  return { mark, moving: () => finger || turning, settle() { finger = false; stop(); }, go: (id) => go(items.findIndex((x) => x.id === id)), at: () => items[mid].id };
}
/** The films as a wheel in `box`. */
export const filmWheel = (box, api) => { box.setAttribute('aria-label', 'Pellicola'); return bandWheel(box, { ...api, items: STOCKS.map(band) }); };

/** The film and the scanner as the header says them (desktop) and the roll: two buttons, the film's in its own colour. */
export const LOOK_BAR = ['Pellicola', 'Scanner'].map((name) => `<button aria-haspopup="true"><span><small>${name}</small><b></b></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`).join('');
/** `whose`: { film, scan }: whose each is, where the roll's photos do not all have the same ("foto 3"). */
export function syncLookBar(bar, film, scanner, whose = {}) {
  const [f, s] = bar.querySelectorAll('b');
  bar.firstElementChild.style.setProperty('--label', filmCard(film).label);
  f.textContent = bandName(film); s.textContent = scanner;
  [['Pellicola', whose.film], ['Scanner', whose.scan]].forEach(([name, of], i) => { bar.children[i].querySelector('small').textContent = of ? `${name} · ${of}` : name; });
}

/** The whole picker. Phone: the makers and Fatto in `bar`, the pages in `body` and their names under them; desktop: the two tabs in `bar`, the bands (or the
 * presets) and the scanner in `body`. `api`: { film: { value, choose }, scan: { items(): the ids of its bands, value, choose }: as bandList's; aim({ film } or { scan } or null), hold(on);
 * scanner(host), presets(host): draw that part in `host`, now; page(id): the page in sight; done() }. Returns { show(page), sync(), aimed(), settle(): a wheel still turning stops }. */
export function filmPicker(bar, body, api) {
  bar.innerHTML = `<div class="u2seg" role="tablist"></div><b class="u2pkt"></b><button class="u2ib u2pri" id="u2pkdone">Fatto</button>`;
  body.insertAdjacentHTML('beforeend', '<div class="u2pklist"></div><div class="u2pkscan"></div><div class="u2pktabs"><div class="u2seg" role="tablist" aria-label="Look"></div></div>');
  const list = body.querySelector('.u2pklist'), under = body.querySelector('.u2pkscan'), top = bar.firstElementChild, tabs = body.querySelector('.u2pktabs .u2seg');
  let page = null, films = null, scans = null, scansFor = '', desk = null;   // desk: which of the two is drawn
  const tab = (id, name) => `<button role="tab" data-tab="${id}">${name}</button>`;
  const light = (seg, id) => seg.querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  const maker = () => light(top, makerOf(films.at()));
  const aimFilm = (film) => { api.aim(film && { film }); if (!desk) maker(); }, aimScan = (scan) => api.aim(scan && { scan });
  const host = (id) => list.querySelector(`[data-page=${id}]`);
  function build() {
    desk = DESK.matches; page = null;
    if (desk) { top.innerHTML = DESK_TABS.map((t) => tab(...t)).join(''); list.innerHTML = ''; return; }
    top.innerHTML = MAKERS.map((m) => tab(m, m)).join(''); tabs.innerHTML = PAGES.map((t) => tab(...t)).join('');
    list.innerHTML = '<div data-page="films" class="u2bands"></div><div data-page="scan" class="u2pkscans"><div class="u2bands"></div><div class="u2pkauto"></div></div><div data-page="presets" class="u2pkpre"></div>';
    films = filmWheel(host('films'), { ...api.film, aim: aimFilm, hold: api.hold });
    scansFor = '';
  }
  /** The scanners' bands: those of the stock in hand (a movie one has its own). */
  function scanList() {
    const ids = api.scan.items();
    if (scansFor === ids.join()) return;
    scansFor = ids.join();
    const box = document.createElement('div'); box.className = 'u2bands'; box.setAttribute('aria-label', 'Scanner'); host('scan').firstElementChild.replaceWith(box);
    scans = bandList(box, { ...api.scan, items: SCAN_BANDS.filter(([b]) => ids.includes(b)).map(scanBand), aim: aimScan, hold: api.hold });
  }
  function draw(id) {   // what a page shows now
    if (id === 'films') { films.mark(); maker(); } else if (id === 'scan') { scanList(); scans.mark(); api.scanner(host('scan').lastElementChild); } else api.presets(host('presets'));
  }
  function turned(id) {   // to page `id`
    if (id === page) return;
    page = id; light(tabs, id); draw(id); api.page(id);
    top.hidden = id !== 'films'; bar.querySelector('.u2pkt').textContent = id === 'films' ? '' : PAGES.find(([p]) => p === id)[1];
  }
  /** `opening`: the picker is coming up, there is nothing to go on from. */
  function show(id = 'films', opening = false) {
    if (desk !== DESK.matches) build();
    if (!desk) {
      const first = opening || page === null;
      list.scrollTo({ left: PAGES.findIndex(([p]) => p === id) * list.clientWidth, behavior: first || reduced() ? 'instant' : 'smooth' });
      if (first) page = null;
      turned(id); return;
    }
    const dir = page && id !== page ? (id === 'presets' ? 1 : -1) : 0, box = document.createElement('div');
    page = id; light(top, id); list.replaceChildren(box); api.page(id);
    box.className = id === 'presets' ? 'u2pkpre' : 'u2bands all'; box.setAttribute('aria-label', 'Pellicola');
    if (id === 'presets') { films = null; api.presets(box); } else films = bandList(box, { ...api.film, items: STOCKS.map(band), aim: aimFilm, hold: api.hold });
    if (dir) enter(box, { from: dir > 0 ? 'right' : 'left', by: 40 });
    api.scanner(under);
  }
  // a page is reached by its name or sideways, by the browser's own scrolling; while a name's is on its way, it is that one
  let named = 0;
  list.addEventListener('scroll', () => { if (!desk && list.clientWidth && performance.now() > named) turned(PAGES[Math.round(list.scrollLeft / list.clientWidth)][0]); }, { passive: true });
  tabs.onclick = (e) => { const b = e.target.closest('button'); if (b) { named = performance.now() + 500; show(b.dataset.tab); } };   // 500 ms: a smooth scroll of two pages (measured ~400)
  bar.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'u2pkdone') api.done();
    else if (desk) { if (b.dataset.tab !== page) show(b.dataset.tab); }
    else if (b.dataset.tab !== makerOf(films.at())) films.go(STOCKS.find((f) => makerOf(f.id) === b.dataset.tab).id);
  };
  /** The preview is of what is chosen (the picker opens on it; what follows the finger is aimFilm's). */
  const aimed = () => api.aim(null);
  /** What is chosen changed elsewhere (Annulla, a preset, the scanner's Auto). */
  const sync = () => { if (desk) { if (films) films.mark(); else api.presets(list.firstElementChild); api.scanner(under); } else draw(page); if (!films?.moving() && !scans?.moving()) aimed(); };
  return { show, sync, aimed, settle: () => { if (!desk) films?.settle(); } };
}

export const BANDS_CSS = `
.u2bands { overflow-y: auto; scrollbar-width: none; overscroll-behavior-y: contain; position: relative; display: flex; flex-direction: column; } .u2bands::-webkit-scrollbar { display: none; }
/* a band: a finger high or its share of the room; open (--w, bandList) it has --e more, uncovered by those after it, that move down (--c: how much is open before
   them); its ink on every label 4.5:1 or more (films.js FILM_CARD). The name is set at its open size --big and scaled down to --small: sharp when it is large */
.u2bandsin { --e: 14px; --big: 33; --small: 23; flex: 1 0 auto; display: flex; flex-direction: column; overflow: hidden; padding-bottom: var(--e); }
.u2band { flex: 1 0 calc(44px + var(--e)); margin-bottom: calc(-1 * var(--e)); position: relative; width: 100%; display: flex; align-items: center; gap: 12px; padding: 0 16px; border: 0; background: var(--label); color: #14110F; text-align: left; cursor: pointer; translate: 0 calc(var(--e) * var(--c)); -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.u2band > * { --up: calc(var(--e) / -2 * (1 - var(--w))); }   /* in the middle of what is seen of the band */
.u2band b { flex: 1 1 0; min-width: 0; font-size: calc(var(--big) * 1px); line-height: 1; font-weight: 770; letter-spacing: -.03em; font-optical-sizing: auto; white-space: nowrap; transform-origin: 0 50%; translate: 0 var(--up); scale: calc((var(--small) + (var(--big) - var(--small)) * var(--w)) / var(--big)); }
.u2band span { flex: none; text-align: right; font-size: 13.5px; line-height: 1.25; white-space: nowrap; translate: 0 calc(var(--up) + var(--sink, .625em) * (1 - var(--w))); }
.u2band .one { --sink: 0em; } .u2band small { display: block; font-size: inherit; opacity: var(--w); } .u2band svg { position: absolute; right: 16px; top: 50%; margin-top: -11px; width: 22px; height: 22px; opacity: 0; translate: 0 var(--up); }
.u2band[aria-checked="true"] svg { opacity: 1; } .u2band[aria-checked="true"] span { translate: -34px calc(var(--up) + var(--sink, .625em) * (1 - var(--w))); }
.u2bands:not(.held) :is(.u2band, .u2band > *, small) { transition: translate var(--m-standard) var(--m-in), scale var(--m-standard) var(--m-in), opacity var(--m-standard) var(--m-in); }
.u2bands:not(.wheel) { touch-action: pan-x; }
/* the wheel: cells as high as a closed band hold the snap points still while the bands in them move; --pad: the first and the last reach the middle */
.u2bands.wheel { display: block; scroll-snap-type: y mandatory; touch-action: pan-x pan-y; } .wheel .u2bandsin { padding: var(--pad, 0) 0; overflow: visible; } .u2notch { height: 46px; scroll-snap-align: center; } .u2pklist .wheel { background: var(--film); } .wheel .u2band { height: calc(46px + var(--e)); margin: 0; }
.u2bands.wheel :is(.u2band, .u2band > *, small) { transition: none; }
/* names and words are moved and scaled as they are, not painted again every frame (raster work of a fast turn 46 -> 29 ms); always, not only while it turns: no memory made and thrown away at each */
.wheel .u2band > :is(b, span) { will-change: transform, translate, scale; } @media (prefers-reduced-motion: no-preference) { .u2bands.wheel:not(.turning) .u2band :is(span, svg) { transition: translate var(--m-quick) var(--m-in), opacity var(--m-quick) var(--m-in); } }
@media (prefers-reduced-motion: reduce) { .u2bands .u2bandsin :is(.u2band, .u2band > *, small) { transition: none; } }
body.ui2 .u2band:focus-visible { outline: 3px solid #14110F; outline-offset: -5px; border-radius: 0; }
/* narrower than the longest name open beside its words and the tick (Ultramax 400: 384 px) */
body:not(.u2desk) .u2bands { container-type: inline-size; }
body:not(.u2desk) .u2band.long { --big: 29; }
@container (max-width: 385px) { .u2bandsin { --big: 27; --small: 21; } body:not(.u2desk) .u2band.long { --big: 24; } .u2band span { font-size: 13px; } }
/* the picker: its bar in the header's place, the photo, the pages (five bands and the open one's more), their names */
.u2pkbar { display: none; } #u2pk { display: none; min-height: 0; flex-direction: column; } .u2pklist { flex: 1; min-height: 0; display: grid; overflow: hidden; } .u2pklist > * { min-height: 0; min-width: 0; }
.u2pkbar { align-items: center; gap: 8px; } .u2pkbar .u2seg { flex: 1; margin: 0; } .u2pkbar .u2seg[hidden] { display: none; } .u2pkbar .u2seg button { flex: 1 1 auto; white-space: nowrap; font-size: 14px; padding: 0 5px; } .u2pkbar .u2pri { flex: none; margin: 0; }
.u2pkt { flex: 1; font-size: 21px; font-weight: 650; letter-spacing: -.02em; padding-left: 8px; } .u2pkt:empty, body.u2desk :is(.u2pkt, .u2pktabs) { display: none; }
body.ui2.u2picking:not(.u2desk) header { height: auto; padding: max(0px, 6px - env(safe-area-inset-top)) 12px 8px; } body.ui2.u2picking:not(.u2desk) header > * { display: none; } body.ui2.u2picking:not(.u2desk) header .u2pkbar { display: flex; flex: 1; min-height: 50px; } body.ui2.u2picking:not(.u2desk) .u2pkbar .u2pri { height: 50px; padding: 0 14px; }
body.ui2.u2picking:not(.u2desk) #u2 { display: flex; flex-direction: column; padding: 0; border: 0; min-height: 0; } body.ui2.u2picking:not(.u2desk) #u2 > * { display: none; } body.u2picking #u2 > #u2pk { display: flex; } body.ui2.u2picking:not(.u2desk) #u2pk { flex: 1; } body.u2picking:not(.u2desk) .u2pkscan { display: none; }
body:not(.u2desk) .u2pklist { flex: none; height: calc(5 * 46px + 14px); display: flex; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; } body:not(.u2desk) .u2pklist::-webkit-scrollbar { display: none; }
body:not(.u2desk) .u2pklist > * { flex: 0 0 100%; box-sizing: border-box; scroll-snap-align: start; scroll-snap-stop: always; } @media (max-height: 720px) { body:not(.u2desk) .u2pklist { height: 208px; } }   /* Safari with its bars: the photo keeps half of it (208: the scanner's three and their line whole) */
body.ui2.u2side .u2pklist { flex: 1; height: auto; }
.u2pktabs { padding: 8px 12px max(8px, var(--sab)); } .u2pktabs .u2seg { margin: 0; } .u2pktabs .u2seg button { font-size: 15px; }
.u2pkscans { display: flex; flex-direction: column; } .u2pkscans .u2bands { flex: 1; min-height: 0; } .u2pkauto .u2tool { height: auto; padding: 8px 12px 0; } .u2pkauto :is(.u2top, .u2seg) { display: none; } .u2pkauto .u2sayrow { margin: 0; flex-direction: row-reverse; } .u2pkauto .u2say { font-size: 13.5px; text-wrap: pretty; }
body.u2desk .u2pkscan .u2tool { height: auto; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; } .u2pkscan .u2top { display: none; }
.u2pkscan .u2seg { margin: 0; } .u2pkscan .u2sayrow { display: contents; } .u2pkscan .u2sauto { grid-row: 1; grid-column: 2; height: 50px; border-width: 0; padding: 0 14px; } .u2pkscan .u2say { display: none; }
/* the photos of the roll either side, over the photo (phone) */
.u2pkgo { display: none; } body.u2picking.u2many:not(.u2desk) .u2pkgo { display: grid; place-items: center; position: absolute; top: 50%; margin-top: -22px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: var(--r); background: var(--chip); color: #F0F2F1; } .u2pkgo svg { width: 22px; height: 22px; } .u2pkgo:disabled { visibility: hidden; } .u2pkgo.prev { left: 6px; } .u2pkgo.next { right: 6px; }
#peek, #reel { position: absolute; pointer-events: none; } #reel { display: none; } #peek canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
/* desktop: a card over the sheet, the photo in sight (D3). The bands: the window's height less what the card has around them (273 px: its top 113, 24 under it, tabs, scanner,
   gaps), shared by the films and the chosen one, up to the drawing's 36 and 48 */
body.u2desk #u2pk { position: fixed; z-index: 45; top: 113px; left: 20px; width: clamp(280px, calc(32.6vw - 20px), 450px); max-height: calc(100dvh - 137px); box-sizing: border-box; padding: 10px; gap: 8px; background: var(--card2); border-radius: var(--r); box-shadow: 0 0 0 2px var(--fg); }
body.u2desk #u2pk .u2pkbar { display: flex; } body.u2desk #u2pkdone { display: none; } body.u2desk .u2pkbar .u2seg button { font-size: 15px; }
body.u2desk #u2pk .u2bandsin { --e: 12px; --big: 28; --small: 19; } body.u2desk #u2pk .u2band { flex-basis: calc(min(36px, (100dvh - 273px) / ${STOCKS.length + 1.4}) + var(--e)); } body.u2desk #u2pk .u2band :is(small, svg) { display: none; } body.u2desk #u2pk .u2band span { translate: 0 var(--up); } .u2band:hover { filter: brightness(1.05); }
/* presets: bands too, by the film each one puts on (drawing E2c) */
.u2pkpre { display: flex; flex-direction: column; min-height: 0; } .u2pre { padding: 0; gap: 0; } .u2pnew { padding: 10px 12px; }
.u2pname { border: 0; border-radius: var(--r); background: var(--key); font-family: inherit; font-size: 16px; } .u2pname::placeholder { color: var(--muted); } .u2psave { background: none; color: var(--fg); border: 1.5px solid var(--fg); border-radius: var(--r); font: 600 15px var(--font); padding: 0 14px; white-space: nowrap; }
.u2plist { border: 0; } .u2pitem { border: 0; background: var(--label); color: #14110F; padding: 0 8px 0 16px; }
.u2papply, .u2papply:active, .u2pitem.on b, .u2papply small, .u2papply > svg, .u2pdel { color: #14110F; } .u2papply { min-height: 76px; padding: 0; font-family: inherit; } .u2papply b { font-size: 27px; font-weight: 750; letter-spacing: -.03em; line-height: 1; margin-bottom: 6px; } .u2papply small { font-size: 13.5px; }
.u2pdel svg { width: 22px; height: 22px; } .u2pempty { padding: 14px 16px; color: var(--muted); }
`;
