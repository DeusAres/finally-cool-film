// The film, the scanner and the presets, chosen as an industrial label is read: a band of the stock's own colour with its name on it (user,
// 2026-12-24: "la scelta delle pellicole etichette mi piace tanto"; drawings E2). One picker for the phone (the whole screen, the photos above it), the
// desktop (a card under the header's button) and the roll; and the same bands alone on the welcome (bandList).
import { FILMS, filmCard } from './films.js';
import { enter, reduced } from './motion.js';
import { DESK } from './util.js';

const GRAIN_NAMES = ['finissima', 'fine', 'media', 'marcata', 'grossa'];   // by films.js filmCard's step
const TABS = [['color', 'Colore'], ['bw', 'Bianco e nero'], ['presets', 'Preset']], DESK_TABS = [['all', 'Pellicole'], ['presets', 'Preset']];   // the desktop's card holds all seventeen (D3)
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** The name on a stock's band: with its speed, where the short one does not say it (C200, Pro 400H do). */
export const bandName = (id) => { const { under, iso } = filmCard(id); return under.includes(iso) ? under : `${under} ${iso}`; };
function band({ id }) {
  const c = filmCard(id), grain = `grana ${GRAIN_NAMES[c.step - 1]}`;
  const line = `${c.line}${c.estimate ? ' · stima' : ''}`;
  return `<button role="radio" class="u2band" data-film="${id}" style="--label:${c.label}" aria-label="${c.name}, ISO ${c.iso}. ${c.line}. G${grain.slice(1)}.${c.estimate ? ' Resa stimata.' : ''}">
    <b>${bandName(id)}</b><span>${line}<small>${grain}</small></span>${CHECK}</button>`;
}

/** The bands of `kind` ('color' | 'bw'; none: every stock) in `box`. `value()`: the stock chosen; `choose(id)`: another one is. Returns
 * { mark(centre) }: the chosen one marked again and, if asked, brought to the middle at once. */
export function bandList(box, { kind = null, value, choose }) {
  box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Pellicola');
  box.innerHTML = FILMS.filter((f) => !kind || filmCard(f.id).kind === kind).map(band).join('');
  const bands = [...box.children], on = () => bands.find((b) => b.dataset.film === value());
  const centre = (behavior) => { const b = on(); if (b) box.scrollTo({ top: b.offsetTop - (box.clientHeight - b.offsetHeight) / 2, behavior }); };
  const mark = (move) => {
    const b = on();
    for (const x of bands) { x.setAttribute('aria-checked', String(x === b)); x.tabIndex = x === (b ?? bands[0]) ? 0 : -1; }
    if (move) centre('auto');
  };
  const take = (b) => {
    if (b === on()) return;
    choose(b.dataset.film); mark(false);
    enter(b.querySelector('span'), { from: 'right', by: 16 });
    centre(reduced() ? 'auto' : 'smooth');
  };
  for (const b of bands) b.onclick = () => take(b);
  // a radio group's keys: the arrows choose the next one round, Home / End the ends; not the Libreria's too (its arrows change photo)
  box.onkeydown = (e) => {
    const i = Math.max(0, bands.indexOf(on())), n = bands.length;
    const to = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i + n - 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    take(bands[to]); bands[to].focus({ preventScroll: true });
  };
  mark(true);
  return { mark };
}

/** The film and the scanner as the header says them (desktop) and the roll: two buttons, the film's in its own colour. */
export const LOOK_BAR = ['Pellicola', 'Scanner'].map((name) => `<button aria-haspopup="true"><span><small>${name}</small><b></b></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`).join('');
export function syncLookBar(bar, film, scanner) {
  const [f, s] = bar.querySelectorAll('b');
  bar.firstElementChild.style.setProperty('--label', filmCard(film).label);
  f.textContent = bandName(film); s.textContent = scanner;
}

/** The whole picker: its tabs and Fatto in `bar`, the bands (or the presets) and the scanner in `body`. `api`: { value, choose: as bandList's;
 * scanner(host), presets(host): draw that part in `host`, now; done(); refit(): the photo has another room }. Returns { show(tab), sync() }. */
export function filmPicker(bar, body, api) {
  bar.innerHTML = `<div class="u2seg" role="tablist" aria-label="Look"></div><button class="u2ib u2pri" id="u2pkdone">Fatto</button>`;
  body.insertAdjacentHTML('beforeend', '<div class="u2pklist"></div><div class="u2pkscan"></div>');
  const list = body.querySelector('.u2pklist'), scan = body.lastElementChild;
  let tab = null, bands = null;
  function show(t = DESK.matches ? 'all' : filmCard(api.value()).kind) {
    const tabs = DESK.matches ? DESK_TABS : TABS, at = (x) => tabs.findIndex(([id]) => id === x), dir = tab && at(tab) >= 0 ? Math.sign(at(t) - at(tab)) : 0;
    if (bar.dataset.tabs !== String(tabs.length)) { bar.dataset.tabs = tabs.length; bar.firstElementChild.innerHTML = tabs.map(([id, name]) => `<button role="tab" data-tab="${id}">${name}</button>`).join(''); }
    tab = t;
    bar.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    const box = document.createElement('div');
    box.className = t === 'presets' ? 'u2pkpre' : `u2bands ${t}`; list.replaceChildren(box);
    if (t === 'presets') { bands = null; api.presets(box); } else bands = bandList(box, { ...api, kind: t === 'all' ? null : t });
    if (dir) enter(box, { from: dir > 0 ? 'right' : 'left', by: 40 });
    api.scanner(scan);
  }
  bar.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'u2pkdone') api.done(); else if (b.dataset.tab !== tab) show(b.dataset.tab); };
  /** What is chosen changed elsewhere (Annulla, a preset, the scanner's Auto). */
  const sync = () => { if (bands) bands.mark(false); else api.presets(list.firstElementChild); api.scanner(scan); };
  return { show, sync };
}

export const BANDS_CSS = `
.u2bands { overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; position: relative; display: flex; flex-direction: column; } .u2bands::-webkit-scrollbar { display: none; }
/* a band: a finger high or its share of the room, the chosen one taller; its ink on every label 4.5:1 or more (films.js FILM_CARD) */
.u2band { flex: 1 0 44px; width: 100%; display: flex; align-items: center; gap: 12px; padding: 0 16px; border: 0; background: var(--label); color: #14110F; text-align: left; cursor: pointer; }
.u2band b { flex: 1; font-size: 23px; line-height: 1; font-weight: 750; letter-spacing: -.03em; font-optical-sizing: auto; white-space: nowrap; }
.u2band span { flex: none; text-align: right; font-size: 13.5px; line-height: 1.25; white-space: nowrap; }
.u2band small, .u2band svg { display: none; } .u2band svg { flex: none; width: 22px; height: 22px; } .u2band small { font-size: inherit; }
.u2band[aria-checked="true"] { flex: 1.3 0 56px; } .u2band[aria-checked="true"] b { font-size: 33px; font-weight: 800; } .u2band[aria-checked="true"] :is(small, svg) { display: block; }
.u2bands.bw .u2band b { font-size: 30px; } body:not(.u2desk) .u2bands { border-top: 8px solid var(--film); }
body.ui2 .u2band:focus-visible { outline: 3px solid #14110F; outline-offset: -5px; border-radius: 0; }
@media (max-width: 374px) { .u2band b { font-size: 21px; } .u2band[aria-checked="true"] b { font-size: 27px; } .u2bands.bw .u2band b { font-size: 26px; } .u2band span { font-size: 13px; } }
/* the picker: its bar in the header's place, the photos on black, the bands, the scanner */
.u2pkbar { display: none; } #u2pk { display: none; min-height: 0; flex-direction: column; } .u2pklist { flex: 1; min-height: 0; display: grid; overflow: hidden; } .u2pklist > * { min-height: 0; min-width: 0; }
.u2pkbar { align-items: center; gap: 8px; } .u2pkbar .u2seg { flex: 1; margin: 0; } .u2pkbar .u2seg button { flex: 1 1 auto; white-space: nowrap; font-size: 14px; padding: 0 5px; } .u2pkbar .u2pri { flex: none; margin: 0; }
.u2pstrip { box-sizing: border-box; flex: 0 1 88px; min-height: 56px; display: flex; gap: 5px; padding: 6px; background: var(--film); overflow-x: auto; scrollbar-width: none; } .u2pstrip::-webkit-scrollbar { display: none; }
.u2pstrip i { flex: none; width: 58px; background: center / cover no-repeat #1D2022; } .u2pstrip i.ls { background-size: contain; background-color: #08090A; } body.u2desk .u2pstrip { display: none; }
/* Safari with its bars (659 px): the bands before the photos, all eleven but a few px */
@media (max-height: 760px) { .u2pstrip { flex-basis: 56px; } }
body.ui2.u2picking:not(.u2desk) header { height: auto; padding: max(0px, 6px - env(safe-area-inset-top)) 12px 8px; } body.ui2.u2picking:not(.u2desk) header > * { display: none; } body.ui2.u2picking:not(.u2desk) header .u2pkbar { display: flex; flex: 1; } body.ui2.u2picking:not(.u2desk) .u2pkbar .u2pri { height: 50px; padding: 0 14px; }
body.ui2.u2picking:not(.u2desk) #u2 { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0; } body.ui2.u2picking:not(.u2desk) #u2 > * { display: none; } body.u2picking #u2 > #u2pk { display: flex; } body.ui2.u2picking:not(.u2desk) #u2pk { flex: 1; }
.u2pkscan .u2tool { height: auto; padding: 8px 12px; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; } body:not(.u2desk) .u2pkscan .u2tool { padding-bottom: max(8px, var(--sab)); } .u2pkscan .u2top { display: none; }
.u2pkscan .u2seg { margin: 0; } .u2pkscan .u2sayrow { display: contents; } .u2pkscan .u2sauto { grid-row: 1; grid-column: 2; height: 50px; border-width: 0; padding: 0 14px; } .u2pkscan .u2say { display: none; }
/* desktop: a card over the sheet, the photo in sight (D3). The bands: the window's height less what the card has around them (273 px: its top 113, 24 under it, tabs, scanner,
   gaps), shared by sixteen and the chosen one, up to the drawing's 36 and 48 */
body.u2desk #u2pk { position: fixed; z-index: 45; top: 113px; left: 20px; width: clamp(280px, calc(32.6vw - 20px), 450px); max-height: calc(100dvh - 137px); box-sizing: border-box; padding: 10px; gap: 8px; background: var(--card2); border-radius: var(--r); box-shadow: 0 0 0 2px var(--fg); }
body.u2desk #u2pk .u2pkbar { display: flex; } body.u2desk #u2pkdone { display: none; } body.u2desk .u2pkbar .u2seg button { font-size: 15px; } body.u2desk .u2pkscan .u2tool { padding: 0; }
body.u2desk #u2pk .u2band { flex: 1 0 min(36px, calc((100dvh - 273px) / 17.4)); } body.u2desk #u2pk .u2band b { font-size: 19px; } body.u2desk #u2pk .u2band[aria-checked="true"] { flex-grow: 1.3; flex-basis: min(48px, calc((100dvh - 273px) / 13)); } body.u2desk #u2pk .u2band[aria-checked="true"] b { font-size: 28px; } body.u2desk #u2pk .u2band :is(small, svg) { display: none; } .u2band:hover { filter: brightness(1.05); }
/* presets: bands too, by the film each one puts on (drawing E2c) */
.u2pkpre { display: flex; flex-direction: column; min-height: 0; } .u2pre { padding: 0; gap: 0; } .u2pnew { padding: 10px 12px; }
.u2pname { border: 0; border-radius: var(--r); background: var(--key); font-family: inherit; font-size: 16px; } .u2pname::placeholder { color: var(--muted); } .u2psave { background: none; color: var(--fg); border: 1.5px solid var(--fg); border-radius: var(--r); font: 600 15px var(--font); padding: 0 14px; white-space: nowrap; }
.u2plist { border: 0; } .u2pitem { border: 0; background: var(--label); color: #14110F; padding: 0 8px 0 16px; }
.u2papply, .u2papply:active, .u2pitem.on b, .u2papply small, .u2papply > svg, .u2pdel { color: #14110F; } .u2papply { min-height: 76px; padding: 0; font-family: inherit; } .u2papply b { font-size: 27px; font-weight: 750; letter-spacing: -.03em; line-height: 1; margin-bottom: 6px; } .u2papply small { font-size: 13.5px; }
.u2pdel svg { width: 22px; height: 22px; } .u2pempty { padding: 14px 16px; color: var(--muted); }
`;
