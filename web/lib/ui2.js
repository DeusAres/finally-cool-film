// UI 2 (the default since 4.25; the classic UI: its menu, or ?ui1): one big slider at a time, the tools of a group in a strip, four groups
// (Base, Scanner, Trasforma, Effetti), undo / redo and Esporta in the header, the export options in a sheet.
// Desktop (DESK, util.js: the CSS's query; user, 2026-11-11: "più friendly nella disposizione"): a right-hand column
// with the histogram on top, the groups as tabs and every tool of the group listed at once (Lightroom-style).
// The strip and one-slider-at-a-time stay for phones and portrait tablets.
// Built over the app's own controls: the classic panes stay in the page (hidden) and remain the one source of truth: UI 2
// sets their values and dispatches their events, reads their labels and their formatted outputs. Prototype: user, 2026-11-03.
import { store, DESK, isTyping } from './util.js';
import { initPill, exportSays, exportedSays, PILL_CSS } from './pill.js';
import { tipText, bindTip, showTip } from './tips.js';
import { download } from './encoder.js';
import { initMascot } from './mascot.js';
import { tiltRuler } from './ruler.js';
import { MAT_RATIOS } from './mat.js';
import { autoDid } from './scanauto.js';
import { FRAME_OPTS, FRAME_STYLES, FRAME_NAMES, NERO_DEFAULT, FILED_DEFAULT } from './filmframe.js';
import { onThumbDoubleTap } from './sliders.js';
import { loadPresets, savePreset, deletePreset, freeName, putBack } from './presets.js';
import { TOUCH_SLOP_PX } from './viewport.js';
import { allDone, dropDone } from './catalog.js';
import { zipWriter } from './zip.js';
import { MOTION_CSS, enter, leave, swap, reflow, pullDown, glow, reduced } from './motion.js';
import { FILMS, FILM_DEFAULT, GRAIN_STEPS, filmCard } from './films.js';

const $ = (id) => document.getElementById(id);

// Groups and their tools (input ids, in order). A tool whose row is in a hidden block (the scanner's own rows) is left out.
const GROUPS = [
  // Base: the camera and the film (stage boundaries, CLAUDE.md); the scanner's keys (density, colour) are the Scanner's.
  // Pellicola (stock, 5.0: lib/films.js) first, the film everything else here acts on.
  { id: 'base', name: 'Base', icon: 'base', tools: ['stock', 'ev', 'temp', 'vibrance', 'grain', 'halation'] },
  { id: 'scanner', name: 'Scanner', icon: 'look', tools: ['scan', 'labD', 'nbBright', 'labGrad', 'labHi', 'labLo', 'labSat', 'labBright', 'htLo', 'htHi', 'hypersharp', 'mshift', 'yshift'] },
  { id: 'transform', name: 'Trasforma', icon: 'crop', tools: [] },
  { id: 'effects', name: 'Effetti', icon: 'fx', tools: ['texture', 'clarity', 'sharp', 'ca', 'vignette', 'dust'] },
  // Preset (lib/presets.js): the Scanner and Effetti tools saved as a look and applied in one tap
  { id: 'presets', name: 'Preset', icon: 'preset', tools: [] },
];
// What a preset holds: the stock (5.0), the scanner (scan) and every slider of the Scanner and Effetti groups (lib/presets.js says why)
// 4.66 (user 2026-12-06): also Base but Esposizione (light, vividness, grain, halation) and the frame around the picture (Bordo:
// width, colour; Cornice and the Carrier limato's Spessore); Esposizione, Raddrizza, the crop and the turns stay the photo's.
// A slider with no tool of its own, set by a button of the tool it belongs to (sliderPane): alone it does nothing. id of the tool: its id
const PART = { vignette: 'falloff' };
export const MAT_IDS = ['frame', 'borderPct', 'borderColor', 'matRatio', 'neroPct', 'filedPct', 'holeColor', 'framePrint', 'frameNo'];
const PRESET_IDS = [...GROUPS.filter((g) => g.id === 'base' || g.id === 'scanner' || g.id === 'effects').flatMap((g) => g.tools)
  .filter((id) => id !== 'scan' && id !== 'stock' && id !== 'ev'), ...Object.values(PART), ...MAT_IDS];
/** The look of a snapshot (or of a preset: the same shape), what a preset saves and Libreria's Copia takes (user 2026-12-06:
 * "copia tutto quello che salverebbe un preset"): { film, scanner, v } with only PRESET_IDS. Never the tilt, the crop or the turn.
 * The stock always: a snapshot without one is Gold 200's (app.js UI2_SNAPSHOT), so is a preset saved before the stocks (5.0),
 * tuned on it. */
export const lookOf = (s) => ({ film: s.film || FILM_DEFAULT, ...(s.scanner ? { scanner: s.scanner } : {}),
  v: Object.fromEntries(PRESET_IDS.map((id) => [id, s.v?.[id]]).filter(([, v]) => v !== undefined)) });
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Short names for the strip (the full label, from the row, is the big slider's title).
const SCANS = ['scanNone', 'scanFrontier', 'scanNoritsu'];
const SHORT = { stock: 'Pellicola', scan: 'Scanner', ev: 'Esposiz.', labD: 'Densità', nbBright: 'Luminos.', temp: 'Luce', mshift: 'Magenta', yshift: 'Giallo', vibrance: 'Vividezza',
  grain: 'Grana', labGrad: 'Gradaz.', labHi: 'Luci', labLo: 'Ombre', labSat: 'Saturaz.', labBright: 'Bright', htLo: 'HT ombre',
  htHi: 'HT luci', hypersharp: 'Hyper Sh.', halation: 'Halation', texture: 'Texture', clarity: 'Chiarezza', sharp: 'Nitidezza',
  ca: 'Aberraz.', vignette: 'Vignett.', dust: 'Polvere' };
const I = {
  base: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  look: '<rect x="3" y="8" width="18" height="10" rx="2"/><path d="M6 13h12M8 5h8"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  fx: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  preset: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
  save: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  ev: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  dens: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor"/>',
  temp: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/>',
  tint: '<circle cx="9" cy="10" r="5"/><circle cx="15" cy="10" r="5"/><circle cx="12" cy="15" r="5"/>',
  drop: '<path d="M12 3.2c3.6 4.2 6 7.2 6 10.3a6 6 0 0 1-12 0c0-3.1 2.4-6.1 6-10.3z"/>',
  grain: '<circle cx="7" cy="8" r="1.2"/><circle cx="13" cy="6" r="1"/><circle cx="17" cy="11" r="1.3"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="17" r="1.1"/><circle cx="6" cy="18" r=".9"/>',
  curve: '<path d="M3 20C9 20 9 4 21 4"/>',
  hi: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17" fill="currentColor"/>',
  lo: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17" fill="currentColor"/>',
  sat: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/>',
  sharp: '<path d="M4 20 12 4l8 16z"/>',
  film: '<circle cx="9" cy="12" r="6"/><circle cx="9" cy="12" r="1.5"/><path d="M15 6h6v12h-6"/>',
  glow: '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>',
  // Effetti's own: a weave, a cut stone, two images of one edge, a frame with dark corners, a hair among specks
  weave: '<path d="M4 8h5M11 8h9M4 16h9M15 16h5M8 4v9M8 15v5M16 4v2M16 10v10"/>',
  gem: '<path d="M7 4h10l4 6-9 10L3 10z"/><path d="M3 10h18M9 10l3 10 3-10"/>',
  fringe: '<circle cx="9.5" cy="12" r="6.5"/><circle cx="14.5" cy="12" r="6.5"/>',
  corners: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 10V6.5a2 2 0 0 1 2-2h5zM14 4.5h5a2 2 0 0 1 2 2V10zM21 14v3.5a2 2 0 0 1-2 2h-5zM10 19.5H5a2 2 0 0 1-2-2V14z" fill="currentColor" stroke="none"/>',
  dust: '<path d="M4 15c3-7 6 3 9-3s4-6 7-4"/><circle cx="7" cy="6" r="1.1" fill="currentColor"/><circle cx="17" cy="16" r="1.3" fill="currentColor"/><circle cx="10" cy="19" r=".8" fill="currentColor"/>',
  level: '<path d="M3 12h18"/><path d="M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  // a film strip: the frame and its sprocket holes (Cornice)
  frame: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="7" y="8" width="10" height="8" rx="1"/><path d="M6 6h1M10.5 6h1M15 6h1M6 18h1M10.5 18h1M15 18h1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  halfdisc: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  movie: '<rect x="2.5" y="4.5" width="19" height="14" rx="2"/><rect x="4.5" y="6.5" width="7" height="5" rx="1"/><path d="M9 21h6"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  minus: '<path d="M6 12h12"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  histo: '<path d="M3 20V14l3-3 3 4 4-10 4 8 4-2v9z"/>',
  log: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  open: '<path d="M3 7.5a2 2 0 0 1 2-2h4.2l2 2.5H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  undo: '<path d="M9 7H15a5 5 0 0 1 0 10H8"/><path d="M12 4 9 7l3 3"/>',
  redo: '<path d="M15 7H9a5 5 0 0 0 0 10h7"/><path d="M12 4l3 3-3 3"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  reset: '<path d="M4 4v6h6"/><path d="M5.5 15a7 7 0 1 0 1.6-7.4L4 10"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/>',
};
const ICON = { stock: 'film', scan: 'look', ev: 'ev', labD: 'dens', nbBright: 'dens', temp: 'temp', mshift: 'tint', yshift: 'tint', vibrance: 'drop', grain: 'grain',
  labGrad: 'curve', labHi: 'hi', labLo: 'lo', labSat: 'sat', labBright: 'ev', htLo: 'lo', htHi: 'hi', hypersharp: 'sharp',
  halation: 'glow', texture: 'weave', clarity: 'gem', sharp: 'sharp', ca: 'fringe', vignette: 'corners', dust: 'dust' };
// Vignettatura's button: how its corners darken (falloff), three places of a slider that did nothing with no vignette on (6.21). A value in
// between (an older photo or preset) keeps it and reads as the nearest.
const EDGES = [[0, 'Morbida'], [0.5, 'Media'], [1, 'Netta']];
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

// Motion: a group / tool change slides the content the way the selection moved (user: from a tab on the left to one
// on the right the content goes left -> right, "si vede che si sposta"; the other way would be the carousel convention), by a share of
// the panel's width (groups SLIDE_W, a tool's title + slider TOOL_W): choices; the rest is motion.js's. The 6 px blur it had until 6.29 is
// gone: a filter over the see-through panel is drawn again every frame, and under a fifth of a second nobody sees it.
const SLIDE_W = 0.35, TOOL_W = 0.25;
// Bordo (Trasforma since 4.35, user: a ruler with ticks and a preview; it was in the export sheet): 0..10 % of the long side
// (#borderPct: its max and step), ticks every BORDER_TICK %, a number every 1 %, BORDER_PX px per 1 % (the tilt dial's 10 px per tick);
// swatches; the app reads #borderPct / #borderColor (app.js). The Cornice (filmframe.js) sits next to it: #frame.
const FILED_TICK = 0.05, FILED_BIG = 0.25, FILED_PX = 300;
const NERO_TICK = 0.25, NERO_BIG = 0.5, NERO_PX = 110;   // the Bordo nero's (6.24): 0.25-3 %
const BORDER_TICK = 0.25, BORDER_PX = 40, SWATCHES = ['#ffffff', '#f3ead8', '#d9d4cc', '#111111'];
// the holes' colour (intera, perforata; 5.6): the scanner's black (filmframe.js HOLE, the default) or the Bordo's light ones
const HOLE_SWATCHES = ['#030304', ...SWATCHES.slice(0, 3)];

// the Cornice's one-word names, on its buttons (one line: the Spessore dial fits under them in the tool's height) and in the strip
// (the full ones were cut there); filmframe.js FRAME_NAMES are the full ones, for a screen reader
const FRAME_SHORT = { none: 'Nessuna', nero: 'Nero', limato: 'Limato', intera: 'Intera', perforata: 'Perforata' };

// Pellicola: the stocks as 35 mm cartridges on a shelf (the mascot's family), the chosen one with its film pulled out and what it is
// like written on it. On the phone the shelf scrolls sideways, with a jump to each group beside it; on the desktop it is a grid under the film.
const FILM_GROUPS = [['color', 'Colore', 'tint'], ['bw', 'Bianco e nero', 'halfdisc']];
const GRAIN_NAMES = ['finissima', 'fine', 'media', 'marcata', 'grossa'];   // by films.js filmCard's step
/** The camera-readable DX squares for `iso`, true = bare metal: the ground contact, then the speed (third stops from ISO 25: the full
 * stops in binary, the third in the last two). The real code, drawn on the label. */
function dxCode(iso) {
  const n = Math.round(3 * Math.log2(iso / 25)), stop = Math.floor(n / 3);
  return [true, !!(stop & 1), !!(stop & 2), !!(stop & 4), ...[[true, false], [false, true], [true, true]][n % 3]];
}
function filmRoll({ id }) {
  const c = filmCard(id), grain = GRAIN_NAMES[c.step - 1], est = c.estimate ? ' Resa stimata.' : '';
  return `<button role="radio" class="u2film" data-film="${id}" style="--label:${c.label};--base:${c.base}"
    aria-label="${esc(`${c.name}, ISO ${c.iso}. ${c.line}. Grana ${grain}.${est}`)}">
    <span class="u2can"><small>ISO</small><b>${c.iso}</b><span class="u2dx">${dxCode(c.iso).map((m) => `<i${m ? ' class="m"' : ''}></i>`).join('')}</span></span>
    <span class="u2strip"><span class="u2info"><span class="u2edge">${esc(c.edge)}</span><span class="u2line">${c.line}</span>
      <span class="u2gr">Grana ${grain}<span class="u2dots">${Array.from({ length: GRAIN_STEPS }, (_, i) => `<i${i < c.step ? ' class="m"' : ''}></i>`).join('')}</span>${c.estimate ? '<em>stima</em>' : ''}</span></span></span>
    <span class="u2fn">${esc(c.under)}</span></button>`;
}

/** A phone on its side: the panel is a column beside the photo, as on the desktop, with the phone's own tools in it (one at a time).
 * Under the photo it covered four fifths of it. Short windows only: DESK starts at 500 px of height. */
const SIDE = matchMedia('(orientation: landscape) and (max-height: 499px)');

/** Haptic tick. Android: navigator.vibrate (also during a slider drag). iOS has no vibrate API, and a `switch` checkbox toggled
 * by script no longer ticks (WebKit plays its haptic only on a real tap, bug 285120; the user's iPhone, 4.25 test: a real
 * switch ticks, a scripted one does not, a real but invisible one does). So on iOS every tappable control carries an
 * invisible native switch under the finger (tapTicks): the tap itself toggles it and iOS ticks. A slider drag cannot tick. */
const haptic = () => navigator.vibrate?.(5);
const TICK = '<input type="checkbox" switch class="u2hx" tabindex="-1" aria-hidden="true">';
/** Horizontal strips: a native switch takes a sideways drag as its own (it slides the switch), so the strip would not
 * scroll (the user's iPhone, 4.26). Their buttons get no switch and no tick. */
const SCROLLERS = '.u2tools, .u2films, #cropFormats, #gridFormats';
/** Give every button under `root` its invisible switch (the tap lands on it, bubbles to the button's handler). */
function tapTicks(root) {
  const btns = [...(root.querySelectorAll ? root.querySelectorAll('button') : []), ...(root.tagName === 'BUTTON' ? [root] : [])];
  for (const b of btns) if (!b.closest(SCROLLERS) && !b.querySelector(':scope > .u2hx')) b.insertAdjacentHTML('beforeend', TICK);
}

/**
 * Start UI 2. `api`: { baseOf(id): the value a tool resets to; snapshot(): the edit state; restore(s) (async: a 90° turn);
 * openTab(name): the classic tab whose side effects a group needs ('transform' or 'film'); cropEditing(on): the whole frame
 * with the crop box (Ritaglia), or the crop as the frame; cropGrid(on): the grid over the photo (Trasforma open);
 * landed(): resolves once the edits under way (a turn, a scanner, an undo) are on the photo;
 * exportFull(ig, deliver), exportKey(): which picture an export made now gives; photoName() }.
 */
export function initUI2(api) {
  document.body.classList.add('ui2');
  // Home-screen app (standalone, black-translucent status bar): iOS sizes 100dvh short of the screen by the top inset (the
  // user's iPhone 17 Pro Max: ~62 pt of empty bar under the tabs); the page takes the whole screen there.
  const fitScreen = () => {
    if (!(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) return;
    // the whole screen, whatever 100dvh and innerHeight report there (the panel then sits on the bottom edge)
    document.documentElement.style.height = document.body.style.height = `${innerWidth < innerHeight ? screen.height : screen.width}px`;
  };
  fitScreen(); addEventListener('resize', fitScreen);
  document.head.insertAdjacentHTML('beforeend', `<style>${MOTION_CSS}${CSS}${PILL_CSS}</style>`);
  const controls = $('controls');
  let open = null;  // the sheet on screen (sheet, close)
  let job = null;   // the export running, or just done and still to be saved (see the export sheet)
  // header: open / menu, undo, redo, Esporta
  const ib = (id, icon, label, extra = '') => `<button class="u2ib" id="${id}" aria-label="${label}" title="${label}"${extra}>${svg(icon)}</button>`;
  document.querySelector('header').insertAdjacentHTML('beforeend', `<div class="u2head">
    ${ib('u2open', 'open', 'Apri foto')}${ib('u2menu', 'more', 'Altro', ' aria-haspopup="dialog"')}
    <button class="u2ib" id="u2light"></button>
    ${ib('u2movie', 'movie', 'Modalità Movie: tutto a destra, spazio libero a sinistra')}
    ${ib('u2undo', 'undo', 'Annulla')}${ib('u2redo', 'redo', 'Ripeti')}
    <button class="u2ib u2pri" id="u2export" aria-label="Esporta" aria-haspopup="dialog">${svg('share')}<span>Esporta</span></button></div>`);
  $('u2open').onclick = () => $('pick').click();
  controls.insertAdjacentHTML('beforebegin', `<div id="u2">
    <div class="u2slot" id="u2slot"></div>
    <nav class="u2nav" aria-label="Strumenti">${GROUPS.map((g) => `<button data-g="${g.id}">${svg(g.icon)}<span>${g.name}</span></button>`).join('')}</nav></div>`);
  const slot = $('u2slot');
  // the status line (render times, messages) stays in the page, unseen, as the app's own (the checks read it); its messages are the
  // pill's (pill.js), its numbers the menu's Log
  const st = $('status'), u2 = $('u2');
  const pill = initPill($('stage'), st, (t) => (/^(Decodifica|Esporto)/.test(t) && document.body.classList.contains('lblib')) || (/^(Esport|Export )/.test(t) && !!open) || (!!job?.many && job.running));
  // desktop: the histogram on top of the column; elsewhere on the photo
  const place = () => {
    if (DESK.matches) u2.prepend($('histo')); else $('stage').append($('histo'));
    document.body.classList.toggle('u2desk', DESK.matches);
    document.body.classList.toggle('u2side', SIDE.matches);
    coverSync();
  };
  // phone: the panel lies over the photo's bottom, see-through (user 2026-11-14: "semi opaca, si vede la foto dietro, non
  // troppo trasparente né troppo scura"). --u2h, its height, lifts what sits on the stage's bottom edge and tells the fit
  // (viewport.js cover) how much of the stage it covers; 0 on the desktop (the panel is a column there).
  const coverSync = () => document.body.style.setProperty('--u2h', DESK.matches || SIDE.matches ? '0px' : `${u2.offsetHeight}px`);
  new ResizeObserver(coverSync).observe(u2);
  place();
  for (const q of [DESK, SIDE]) q.addEventListener('change', () => { place(); draw(false); });
  // before the first photo there is nothing to edit: the panel, undo and Esporta stay away and the stage is the welcome (#empty:
  // the shelf of films and Scegli foto). The app shows #tools with the photo (app.js showPreview).
  const tools = $('tools'), empty = $('empty');
  const syncEmpty = () => {
    const on = tools.hidden, was = document.body.classList.contains('u2empty');
    document.body.classList.toggle('u2empty', on);
    if (!was || on) return;
    coverSync(); $('fit').click();   // the photo was fitted to a stage without the panel
    if (!DESK.matches && !SIDE.matches) enter(u2, { from: 'bottom' });
  };
  new MutationObserver(syncEmpty).observe(tools, { attributes: true, attributeFilter: ['hidden'] });
  const syncExport = () => { $('u2export').disabled = $('export').disabled && !job?.running; };
  new MutationObserver(syncExport).observe($('export'), { attributes: true, attributeFilter: ['disabled'] });
  // Movie (desktop; user, 2026-11-11): the photo and the column move to the right, the left of the window stays empty for
  // picture-in-picture windows (a film playing while editing). The photo refits on its own (app.js observes #stage's size).
  const movie = (on) => { document.body.classList.toggle('u2movie', on); $('u2movie').setAttribute('aria-pressed', on); store.set('fcf_movie', on ? '1' : '0'); };
  movie(store.get('fcf_movie') === '1');
  $('u2movie').onclick = () => movie(!document.body.classList.contains('u2movie'));
  // The backdrop behind the photo (user 2026-12-08): a tap cycles nero (the app's own dark) -> grigio -> bianco; only the
  // backdrop, the panels stay dark. The button shows the current one (moon, half disc, sun). Remembered (a convenience).
  const BACKDROPS = [['dark', 'moon', 'Sfondo nero'], ['grey', 'halfdisc', 'Sfondo grigio'], ['white', 'sun', 'Sfondo bianco']];
  const backdrop = (k) => {
    const [id, icon, name] = BACKDROPS[k];
    document.body.dataset.backdrop = id; store.set('fcf_backdrop', id);
    Object.assign($('u2light'), { innerHTML: svg(icon), title: `${name} (tocca per cambiare)` });
    $('u2light').setAttribute('aria-label', `${name} dietro la foto: tocca per cambiare`);
  };
  // 4.74's two-way switch kept its light (grey) choice in fcf_light
  const was = store.get('fcf_backdrop') || (store.get('fcf_light') === '1' ? 'grey' : 'dark');
  backdrop(Math.max(0, BACKDROPS.findIndex(([id]) => id === was)));
  $('u2light').onclick = () => backdrop((BACKDROPS.findIndex(([id]) => id === document.body.dataset.backdrop) + 1) % BACKDROPS.length);

  // --- over the photo: the histogram (phone: a tap puts it away, its icon brings it back), A/B, Adatta with the zoom beside it
  $('stage').insertAdjacentHTML('beforeend', `<button class="overlay u2float" id="u2hist" aria-label="Mostra l'istogramma">${svg('histo')}</button>`);
  const histogram = (on) => { document.body.classList.toggle('u2nohist', !on); store.set('fcf_histo', on ? null : '0'); };
  histogram(store.get('fcf_histo') !== '0');
  $('histo').onclick = () => { if (!DESK.matches) { histogram(false); enter($('u2hist'), { from: 'scale' }); haptic(); } };
  $('u2hist').onclick = () => { histogram(true); enter($('histo'), { from: 'scale' }); haptic(); };
  $('fit').append($('zoomLabel'));
  const cmp = $('compare'), hold = (on) => cmp.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup'));   // A/B's own press (app.js)
  cmp.title = 'Originale: tieni premuto (tasto O)';
  const press = (e) => e.key === ' ' || e.key === 'Enter';
  cmp.onkeydown = (e) => { if (press(e)) { e.preventDefault(); if (!e.repeat) hold(true); } };
  cmp.onkeyup = (e) => { if (press(e)) hold(false); };
  cmp.addEventListener('blur', () => hold(false));
  $('fit').onkeydown = (e) => { if (press(e)) { e.preventDefault(); $('fit').click(); } };
  // a still finger on the photo: the original, until it lifts (HOLD_MS: longer than a tap of the double tap, shorter than iOS's own
  // long press; a choice). One that moves pans, a second one zooms: neither starts it.
  const HOLD_MS = 350;
  let holdTimer = 0, holding = null;
  const endHold = () => { clearTimeout(holdTimer); if (holding?.on) hold(false); holding = null; };
  $('stage').addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !e.isPrimary) { if (e.pointerType === 'touch') endHold(); return; }
    if (tools.hidden || e.target.closest('.overlay, #u2mascot, #u2pill, #empty') || editsCrop()) return;
    endHold();
    holding = { x: e.clientX, y: e.clientY, on: false };
    holdTimer = setTimeout(() => { holding.on = true; hold(true); haptic(); }, HOLD_MS);
  });
  $('stage').addEventListener('pointermove', (e) => { if (holding && !holding.on && Math.hypot(e.clientX - holding.x, e.clientY - holding.y) > TOUCH_SLOP_PX) endHold(); });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerType === 'touch') endHold(); });
  // the window left with O or the photo held (another app, a tab): the release never comes here
  const letGo = () => { endHold(); hold(false); };
  addEventListener('blur', letGo); document.addEventListener('visibilitychange', letGo);

  // --- while a slider moves the panel steps aside: only its own row stays, on the photo it changes (phone upright, and only if the
  // photo runs on under the panel). DRAG_MS: a tap on the track does not make the panel blink (a choice).
  const DRAG_MS = 140;
  let dragTimer = 0;
  const dragOn = () => {
    if (dragTimer || DESK.matches || SIDE.matches || $('view').getBoundingClientRect().bottom < u2.getBoundingClientRect().top + 24) return;
    dragTimer = setTimeout(() => document.body.classList.add('u2drag'), DRAG_MS);
  };
  const dragOff = () => { clearTimeout(dragTimer); dragTimer = 0; document.body.classList.remove('u2drag'); };
  for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) addEventListener(ev, dragOff, { capture: true });

  // --- undo / redo: a snapshot after every finished edit (slider release, a tap)
  let hist = [api.snapshot()], at = 0;
  let half = false, missed = false;   // half: a state is being put back (the controls are between two states); missed: an edit made meanwhile
  const syncUndo = () => { $('u2undo').disabled = at === 0; $('u2redo').disabled = at === hist.length - 1; };
  const commit = () => {
    if (half) { missed = true; return; }
    const s = api.snapshot();
    if (JSON.stringify(s) === JSON.stringify(hist[at])) return;
    hist = hist.slice(0, at + 1); hist.push(s); at = hist.length - 1; syncUndo(); moved();
  };
  // Azzera tutte's Annulla on the pill goes back one step: it is offered only while that step is the last one
  let resetNote = null;
  const moved = () => { resetNote?.drop(); resetNote = null; syncReady(); };
  // the − / + steps, and what moves by keys, wheel or the system's colour picker (no release to wait for): one undo step for a run of
  // them, taken STEP_MS after the last (a choice), or at once when something else needs it; not while a finger still holds a dial
  const STEP_MS = 600;
  let stepTimer = 0;
  let down = false;
  addEventListener('pointerdown', () => { down = true; }, { capture: true });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { down = false; }, { capture: true });
  const commitSoon = () => { clearTimeout(stepTimer); stepTimer = setTimeout(() => (down ? commitSoon() : flush()), STEP_MS); };
  function flush() { if (stepTimer) { clearTimeout(stepTimer); stepTimer = 0; commit(); } }
  // Undo / redo: taps that come while a state is still being put back add up (`want`) into the next one. An edit still landing (a turn
  // waiting for a render) lands first and is the step undone. `era`: the photo's history; another photo's leaves this one's walk behind.
  let want = 0, walking = false, era = 0;
  async function go(d) {
    flush(); want += d;
    if (walking) return;
    walking = true;
    const my = era;
    try {
      while (want) {
        await api.landed();
        if (my !== era) return;
        const n = Math.min(hist.length - 1, Math.max(0, at + want)); want = 0;
        if (n === at) break;
        at = n; syncUndo();
        half = true; missed = false;
        await api.restore(hist[at]);
        if (my !== era) return;
        half = false;
        if (missed) commit();
      }
    } finally { if (my === era) walking = half = false; }
    moved(); draw(false);
  }
  /** Another photo's history: `h` ({ hist, at }). */
  function begin(h) {
    clearTimeout(stepTimer); stepTimer = 0;   // a step still to commit was the last photo's
    era++; want = 0; walking = half = false;
    ({ hist, at } = h);
    syncUndo(); moved(); draw(false);
  }
  $('u2undo').onclick = () => go(-1);
  $('u2redo').onclick = () => go(1);
  syncUndo();
  // keys: Cmd / Ctrl+Z, with Shift the other way; O held: the original. Not while typing, nor behind a sheet.
  const typing = (e) => isTyping(e.target) || open || tools.hidden || document.body.classList.contains('lblib');
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { close(); return; }
    if (typing(e)) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); go(e.shiftKey ? 1 : -1); }
    else if (e.key.toLowerCase() === 'o' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) hold(true);
  });
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'o') hold(false); });

  // --- tools
  const rowOf = (id) => $(id)?.closest('.row');
  const scanName = () => $(SCANS.find((b) => $(b)?.getAttribute('aria-checked') === 'true') || SCANS[0])?.textContent.trim() ?? '';
  const filmName = () => $('stock')?.selectedOptions[0]?.textContent ?? '';
  const visible = (id) => { if (id === 'scan') return !!$(SCANS[0]); if (id === 'stock') return !!$('stock'); const r = rowOf(id); return r && !r.hidden && !r.closest('#labRows[hidden],#neutralRows[hidden],#frontierRows[hidden]'); };
  const labelOf = (id) => (id === 'dust' ? SHORT.dust : rowOf(id).querySelector('label').textContent.trim());   // the classic pane calls it Quantità, under a title Polvere
  const valueOf = (id) => $(id).nextElementSibling?.textContent ?? '';
  const modified = (id) => id !== 'scan' && id !== 'stock' && (Math.abs(+$(id).value - api.baseOf(id)) > 1e-9 || (id in PART && modified(PART[id])));
  const edgeAt = () => Math.round(+$('falloff').value * (EDGES.length - 1));
  let group = 'base', sel = { base: 'ev', scanner: 'scan', transform: 'tilt', effects: 'texture' };

  function toolsOf(g) { return GROUPS.find((x) => x.id === g).tools.filter(visible); }
  function chips(ids, cur) {
    return `<div class="u2tools">${ids.map(([id, name, icon, val, mod]) => `<button class="u2t${id === cur ? ' on' : ''}${mod ? ' mod' : ''}" data-t="${id}" aria-pressed="${id === cur}">
      ${svg(icon)}<span>${name}</span><span class="v">${val}</span></button>`).join('')}</div>`;
  }
  /** What the scanner's Auto did to this photo. */
  function scanSaid() {
    if (api.scanAuto.keys.every((id) => +$(id).value === 0)) return 'Questa foto era già a posto: Auto non ha toccato niente.';
    const did = autoDid(api.scanAuto.moved());
    return did.length ? `Su questa foto ho ${did.join(', ').replace(/, ([^,]*)$/, ' e $1')}.` : 'Su questa foto ho dato un ritocco leggero.';
  }
  function sliderPane(id) {
    if (id === 'scan') {
      const on = (b) => $(b).getAttribute('aria-checked') === 'true', cur = SCANS.filter($).find(on);
      return `<div class="u2tool" data-id="scan"><div class="u2top"><span class="u2name">Scanner</span></div>
      <div class="u2seg" role="radiogroup" aria-label="Scanner">${SCANS.filter($).map((b) => `<button role="radio" aria-checked="${on(b)}" data-scan="${b}" class="${on(b) ? 'on' : ''}">${$(b).textContent.trim()}</button>`).join('')}</div>
      <div class="u2sayrow">${cur === 'scanNone' ? '' : `<button class="u2sauto" aria-pressed="${api.scanAuto.on()}">Auto</button>`}<p class="u2say">${api.scanAuto.applied() && cur !== 'scanNone' ? scanSaid() : tipText(cur) || ''}</p></div></div>`;
    }
    // Pellicola: the chosen one is marked by wireFilms (the classic select stays the one source of truth)
    if (id === 'stock') return `<div class="u2tool" data-id="stock"><div class="u2top"><span class="u2name">Pellicola</span></div><div class="u2shelf">
      <div class="u2jump">${FILM_GROUPS.map(([k, name, icon]) => `<button data-kind="${k}" aria-label="Vai a ${name}">${svg(icon)}<span>${k === 'bw' ? 'B/N' : name}</span></button>`).join('')}</div>
      <div class="u2films" role="radiogroup" aria-label="Pellicola">${FILM_GROUPS.map(([k, name]) => `<div class="u2fset" data-kind="${k}"><span class="u2fcap">${name}</span>${
    FILMS.filter((f) => filmCard(f.id).kind === k).map(filmRoll).join('')}</div>`).join('')}</div></div></div>`;
    const el = $(id), name = labelOf(id);
    // the tool's own button, between the steps
    const own = id === 'ev' && $('auto') ? '<button class="u2auto">Auto</button>' : id === 'vignette' ? '<button class="u2auto"><span></span></button>'
      : id === 'dust' ? '<button class="u2auto" aria-label="Mescola la polvere"><span>Mescola</span></button>' : '';
    // one row, name | slider | value (see .u2row); under it, on the phone, always in the same places: what it does under the name, one
    // step back / on under the track's ends (the tool's own button between them), Azzera under the value
    return `<div class="u2tool u2row" data-id="${id}"><span class="u2name">${name}</span>
      <div class="u2track"><span class="u2fill"></span><span class="u2zero"></span><input type="range" class="u2range" min="${el.min}" max="${el.max}" step="${el.step || 'any'}" value="${el.value}" aria-label="${name}" aria-valuetext="${valueOf(id)}"></div>
      <span class="u2val">${valueOf(id)}</span>
      <div class="u2acts"><button class="u2ask" aria-label="Cosa fa ${name}">${svg('info')}<span>Cosa fa</span></button>
        <button class="u2step" data-step="-1" aria-label="${name}: un passo indietro">${svg('minus')}</button>${own}<button class="u2step" data-step="1" aria-label="${name}: un passo avanti">${svg('save')}</button>
        <button class="u2reset" aria-label="Azzera ${name}" title="Azzera"${modified(id) ? '' : ' disabled'}>${svg('reset')}<span>Azzera</span></button></div></div>`;
  }
  const SCANNER_NAME = { none: 'Nessuno', frontier: 'Frontier', noritsu: 'Noritsu' };
  /** The photo has preset `p`'s look now. */
  function wears(p) {
    const now = lookOf(api.snapshot()), look = lookOf(p);
    return look.film === now.film && (!look.scanner || look.scanner === now.scanner) && Object.entries(look.v).every(([id, v]) => String(now.v[id]) === String(v));
  }
  function presetsPane() {
    const list = loadPresets();
    return `<div class="u2pre"><div class="u2pnew"><input type="text" class="u2pname" placeholder="Nome del preset" maxlength="40" enterkeyhint="done" aria-label="Nome del preset">
      <button class="u2psave">${svg('save')}<span>Salva</span></button></div>
      <div class="u2plist">${list.length ? list.map((p, i) => {
    const film = filmCard(p.film), on = wears(p);
    return `<div class="u2pitem${on ? ' on' : ''}"><button class="u2papply" data-i="${i}" aria-pressed="${on}"><i style="--label:${film.label}"></i><span><b>${esc(p.name)}</b><small>${esc(film.name)}${p.scanner ? ` · ${SCANNER_NAME[p.scanner] ?? ''}` : ''}</small></span>${on ? svg('check') : ''}</button>
        <button class="u2pdel" data-i="${i}" aria-label="Elimina ${esc(p.name)}">${svg('trash')}</button></div>`;
  }).join('')
        : '<div class="u2pempty">Un preset è un look da riusare: pellicola, scanner, effetti, bordo e cornice. Regola la foto, dai un nome e salva.</div>'}</div></div>`;
  }
  function body(g) {
    if (g === 'presets') return presetsPane();
    if (g === 'transform') {
      if (DESK.matches) return `<div class="u2list">${Object.keys(TR).map((t) => `<div class="u2tool u2tr" data-tr="${t}"></div>`).join('')}</div>`;
      const t = sel.transform;
      const strip = chips([['grid', 'Griglia', 'grid', $('gridOut').textContent, $('gridOut').textContent !== 'Terzi'],
        ['tilt', 'Raddrizza', 'level', $('tiltOut').textContent, +$('tilt').value !== 0],
        ['crop', 'Ritaglia', 'crop', $('cropOut').textContent, $('cropOut').textContent !== 'Libero'],
        ['border', 'Bordo', 'photo', matName(), matName() !== 'off'],
        ['frame', 'Cornice', 'frame', +$('frame').value ? FRAME_SHORT[FRAME_STYLES[+$('frame').value]] : '', +$('frame').value > 0]], t);
      return `<div class="u2tool u2tr" data-tr="${t}"></div>${strip}`;
    }
    const ids = toolsOf(g);
    if (DESK.matches) return `<div class="u2list">${ids.map(sliderPane).join('')}</div>`;
    if (!ids.includes(sel[g])) sel[g] = ids[0];
    return sliderPane(sel[g]) +
      chips(ids.map((id) => [id, SHORT[id] || labelOf(id), ICON[id] || 'base', id === 'scan' ? scanName() : id === 'stock' ? filmName() : modified(id) ? valueOf(id) : '', modified(id)]), sel[g]);
  }

  // the transform blocks of the classic pane (ruler, crop formats) move into UI 2 and back on demand: their listeners stay
  const park = document.querySelector('[data-pane="transform"]');
  const TR = { grid: '.griglia', tilt: '.tilt', crop: '.crop', border: '.bordo', frame: '.cornice' };
  const trBlocks = Object.fromEntries(Object.entries(TR).map(([t, q]) => [t, park.querySelector(q)]));
  const parkAll = () => park.append(...Object.values(trBlocks));
  // the crop is edited (whole frame + box with its handles) in Griglia, Raddrizza and Ritaglia (4.86, user: the handles always
  // there in Trasforma, but Bordo and Cornice keep showing the result; Griglia, 4.87, guides the crop); Bordo, Cornice and the
  // other groups show the photo cropped
  // (user: the border and the frame belong around the cropped photo, not the whole one)
  // and the grid over the photo all the time Trasforma is open (user 2026-12-08)
  const CROP_EDIT = ['grid', 'tilt', 'crop'];
  // u2trans first: on the phone the A/B chip, the mascot and the histogram leave the whole photo its room above the panel, and the fit
  // (cropEditing's) measures what is left
  const editsCrop = () => group === 'transform' && CROP_EDIT.includes(sel.transform);
  const syncCrop = () => {
    document.body.classList.toggle('u2trans', group === 'transform');
    api.cropGrid(group === 'transform'); api.cropEditing(editsCrop());
  };

  // Preset: save the current Scanner + Effetti tools under the typed name; a tap on a name applies it (one undo step),
  // the bin deletes it
  function wirePresets(pg) {
    const name = pg.querySelector('.u2pname');
    const save = () => {
      const snap = api.snapshot();
      const nm = name.value.trim() || freeName('Preset'), again = loadPresets().some((p) => p.name === nm);
      const kept = savePreset({ name: nm, ...lookOf(snap) });
      haptic();
      if (kept) { name.value = ''; draw(false); }   // else the name typed stays
      pill.note(kept ? `Preset «${nm}» ${again ? 'aggiornato' : 'salvato'}` : 'Preset non salvato: il browser non conserva i dati di questo sito');
    };
    pg.querySelector('.u2psave').onclick = save;
    name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); save(); } };
    pg.querySelectorAll('.u2papply').forEach((b) => b.onclick = async () => {
      const p = loadPresets()[+b.dataset.i];
      if (!p || wears(p)) return;
      haptic(); pill.developing();
      await api.landed();   // a turn on its way is part of the state the look is laid on
      const look = lookOf(p), snap = api.snapshot();
      await api.restore({ ...snap, film: look.film, scanner: look.scanner || snap.scanner, v: { ...snap.v, ...look.v } });
      commit();
      if (group === 'presets') draw(false);   // the one worn is marked
    });
    pg.querySelectorAll('.u2pdel').forEach((b) => b.onclick = () => { const i = +b.dataset.i, p = loadPresets()[i]; if (!p) return;
      deletePreset(p.name); haptic(); draw(false);
      pill.note(`Eliminato «${p.name}»`, { action: 'Annulla', run: () => { putBack(p, i); draw(false); } });
    });
  }
  function wire(g, pg) {
    if (g === 'presets') { wirePresets(pg); return; }
    const q = (sel) => pg.querySelector(sel);
    pg.querySelectorAll('.u2t').forEach((b) => b.onclick = () => {
      const t = b.dataset.t;
      if (sel[g] === t) return;
      const ids = [...pg.querySelectorAll('.u2t')].map((x) => x.dataset.t), dir = Math.sign(ids.indexOf(t) - ids.indexOf(sel[g]));
      sel[g] = t; haptic(); swapTool(pg, g, dir);
    });
    if (g === 'transform' && DESK.matches) {
      // all four blocks at once; the one last touched decides (Ritaglia: the crop is edited)
      pg.querySelectorAll('.u2tr').forEach((h) => {
        h.append(trBlocks[h.dataset.tr]);
        h.onpointerdown = () => { sel.transform = h.dataset.tr; syncCrop(); };
      });
      syncCrop();
      return;
    }
    if (g === 'transform') {
      const host = q('.u2tr');
      parkAll();   // all back first, then the selected one in
      host.append(trBlocks[sel.transform] || trBlocks.tilt);
      syncCrop();
      return;
    }
    if (DESK.matches) pg.querySelectorAll('.u2tool[data-id]').forEach((t) => wireOne(t, t.dataset.id, null));
    else wireTool(g, pg);
  }
  // `old` out and `nu` in, sliding `dir` (+1: the selection moved right) by `w` of the panel's width
  const slide = (old, nu, dir, w) => swap(old, nu, dir, { by: w * slot.clientWidth }).then(() => old.remove());
  // within a group: the title and slider slide, the strip keeps its place and scroll
  function swapTool(pg, g, dir) {
    pg.querySelectorAll('.u2t').forEach((b) => { const on = b.dataset.t === sel[g]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    pg.querySelector(`.u2t[data-t="${sel[g]}"]`)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
    pg.querySelectorAll('.u2tool.u2out').forEach((n) => n.remove());   // a tap mid-slide: see draw
    const old = pg.querySelector('.u2tool'), tmp = document.createElement('div');
    tmp.innerHTML = g === 'transform' ? '<div class="u2tool u2tr"></div>' : sliderPane(sel[g]);
    const nu = tmp.firstElementChild;
    old.after(nu); old.classList.add('u2out');
    if (g === 'transform') { parkAll(); nu.append(trBlocks[sel.transform] || trBlocks.tilt); syncCrop(); }
    else wireTool(g, pg);
    slide(old, nu, dir, TOOL_W);
  }
  function wireTool(g, pg) {
    wireOne(pg.querySelector('.u2tool:not(.u2out)'), sel[g], pg.querySelector(`.u2t[data-t="${sel[g]}"]`));
  }
  // Pellicola's shelf. A choice goes to the select, and the app applies it (its profile may need a fetch) and commits the undo step itself
  // (app.js setFilm); the marks change in place, so the film slides out of its cartridge.
  function wireFilms(t, chip) {
    const films = t.querySelector('.u2films'), rolls = [...films.querySelectorAll('.u2film')], sel = $('stock');
    const jumps = [...t.querySelectorAll('.u2jump button')], setOf = (k) => films.querySelector(`.u2fset[data-kind="${k}"]`);
    let on = null;
    const mark = () => {
      on = rolls.find((b) => b.dataset.film === sel.value);
      for (const b of rolls) { b.setAttribute('aria-checked', String(b === on)); b.tabIndex = b === on ? 0 : -1; }
      if (chip) chip.querySelector('.v').textContent = filmName();
    };
    // the chosen roll in the middle, its film out: laid out so at once, and the rolls go there from where they were (until 6.29 the film's
    // width was animated, the whole shelf laid out again at every frame)
    const center = () => { mark(); films.scrollLeft = on.offsetLeft - (films.clientWidth - on.offsetWidth) / 2; };
    const choose = (b) => {
      if (b === on) return;
      sel.value = b.dataset.film; sel.dispatchEvent(new Event('change')); haptic();
      if (!tools.hidden) pill.developing();
      reflow([...rolls, ...films.querySelectorAll('.u2fcap')], films, center);
    };
    rolls.forEach((b) => b.onclick = () => choose(b));
    // a radio group's keys: the arrows choose the next one round, Home / End the ends; not the Libreria's too (its arrows change photo)
    films.onkeydown = (e) => {
      const i = rolls.indexOf(on), n = rolls.length;
      const to = { ArrowRight: (i + 1) % n, ArrowDown: (i + 1) % n, ArrowLeft: (i + n - 1) % n, ArrowUp: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); e.stopPropagation();
      choose(rolls[to]); on.focus({ preventScroll: true });
    };
    // the group under the shelf's middle is the lit jump
    const syncJump = () => {
      const bw = films.scrollLeft + films.clientWidth / 2 >= setOf('bw').offsetLeft;
      jumps.forEach((b) => b.classList.toggle('on', (b.dataset.kind === 'bw') === bw));
    };
    films.onscroll = syncJump;
    jumps.forEach((b) => b.onclick = () => { films.scrollTo({ left: b.dataset.kind === 'bw' ? setOf('bw').offsetLeft : 0, behavior: reduced() ? 'auto' : 'smooth' }); haptic(); });
    center(); syncJump();
  }
  // one tool's pane `t` (its title, value, reset, slider; or the scanner's segments); `chip`: its strip button, if any
  function wireOne(t, id, chip) {
    if (!t) return;
    const q = (s) => t.querySelector(s);
    const sa = t.querySelector('.u2sauto'); if (sa) sa.onclick = () => { haptic(); pill.developing(); api.scanAuto.toggle(); };
    t.querySelectorAll('[data-scan]').forEach((b) => b.onclick = () => { if (b.classList.contains('on')) return; $(b.dataset.scan).click(); haptic(); pill.developing(); });   // the app applies it and commits the undo step (app.js), as for a stock
    if (id === 'stock') { wireFilms(t, chip); return; }
    const r = q('.u2range');
    if (!r) return;
    const el = $(id), min = +el.min, max = +el.max, base = api.baseOf(id);
    const step = +el.step || (max - min) / 100, stepped = (max - min) / step <= 12;   // a stepped slider ticks at each step
    const track = q('.u2track'), steps = [...t.querySelectorAll('[data-step]')], a = q('.u2auto'), at01 = (v) => (max > min ? (v - min) / (max - min) : 0);
    // the filled part of the track: from the base value to the thumb
    const sync = () => {
      const v = at01(+el.value), z = at01(base);
      track.style.setProperty('--z', z); track.style.setProperty('--a', Math.min(v, z)); track.style.setProperty('--b', Math.max(v, z));
      r.setAttribute('aria-valuetext', valueOf(id));
      steps[0].disabled = +el.value <= min; steps[1].disabled = +el.value >= max;
      if (id === 'vignette') { a.disabled = +el.value === 0; a.firstElementChild.textContent = EDGES[edgeAt()][1]; a.setAttribute('aria-label', `Bordo della vignettatura: ${EDGES[edgeAt()][1].toLowerCase()}`); }
    };
    let last = +el.value;
    r.oninput = () => {
      const v = +r.value;
      moved();
      // ticks (Android only, see haptic): crossing the base value, each step of a stepped slider, the ends
      if ((last - base) * (v - base) < 0 || (v === base && last !== base) || (stepped && v !== last) || ((v === min || v === max) && v !== last)) {
        haptic();
      }
      last = v;
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
      q('.u2val').textContent = valueOf(id);
      q('.u2reset').disabled = !modified(id);
      t.classList.toggle('mod', modified(id));
      sync();
      if (chip) { chip.classList.toggle('mod', modified(id)); chip.querySelector('.v').textContent = modified(id) ? valueOf(id) : ''; }
    };
    r.addEventListener('pointerdown', () => { r.dataset.held = '1'; });
    r.addEventListener('input', () => { if (r.dataset.held) dragOn(); });
    r.addEventListener('touchcancel', () => { if (r.dataset.held) r.onchange(); });   // the system took the finger (a call, a gesture): no change event comes
    r.onchange = () => { delete r.dataset.held; dragOff(); el.dispatchEvent(new Event('change', { bubbles: true })); commit(); };
    // (once: a double click on the thumb is also a thumb double tap)
    const reset = () => { if (!modified(id)) return; flush(); if (id in PART) $(PART[id]).value = api.baseOf(PART[id]); r.value = base; r.oninput(); commit(); haptic(); };
    // one step of the slider's own: the precision a finger on the track does not have
    steps.forEach((b) => b.onclick = () => {
      const v = Math.min(max, Math.max(min, +(+el.value + b.dataset.step * step).toFixed(4)));
      if (v === +el.value) return;
      r.value = v; r.oninput(); el.dispatchEvent(new Event('change', { bubbles: true })); haptic(); commitSoon();
    });
    const tip = tipText(id);
    bindTip(q('.u2name'), tip); q('.u2ask').onclick = () => showTip(q('.u2name'), tip);
    q('.u2reset').onclick = reset;
    // a double click on the slider or its name resets it (desktop editors' convention); a double tap on the thumb or the
    // name too, as in the classic UI (app.js: onThumbDoubleTap and the label's dblclick)
    r.ondblclick = reset; q('.u2name').ondblclick = reset;
    onThumbDoubleTap(r, reset);
    t.classList.toggle('mod', modified(id));
    sync();
    if (id === 'ev' && a) a.onclick = () => { $('auto').click(); haptic(); };   // the app redraws and commits once it has measured
    if (id === 'vignette') a.onclick = () => { flush(); $('falloff').value = EDGES[(edgeAt() + 1) % EDGES.length][0]; r.oninput(); haptic(); commit(); };
    // another set of marks; with Polvere off it also turns it on (app.js DUST_RESEED), a step of its own
    if (id === 'dust') a.onclick = () => { flush(); $('reseed').click(); r.value = el.value; r.oninput(); haptic(); commit(); };
  }

  // draw the current group; `dir` -1 / +1 slides that way, 0 fades
  function draw(anim = true, dir = 0) {
    const html = body(group), typed = slot.querySelector('.u2pname')?.value;
    if (!anim) {
      // the live page is the last (a leaving one may precede it); the same element, so that one still sliding in goes on
      const page = slot.lastElementChild ?? slot.appendChild(Object.assign(document.createElement('div'), { className: 'u2page' })), y = page.scrollTop;
      page.innerHTML = html; page.scrollTop = y;
      if (typed && group === 'presets') slot.querySelector('.u2pname').value = typed;   // Auto or an undo landing while a name is typed
      wire(group, page); syncNav(); return;
    }
    // a tap while a slide runs: the page still leaving goes now, and the one still coming in is the one to slide out.
    // Before, `old` was the first child, i.e. the leaving page, and the incoming one stayed for good: fast taps stacked
    // pages. The Trasforma blocks are never in a leaving page (leaving Trasforma parks them first).
    slot.querySelectorAll('.u2out').forEach((n) => n.remove());
    const old = slot.firstElementChild, nu = document.createElement('div');
    nu.className = 'u2page'; nu.innerHTML = html;
    slot.append(nu); wire(group, nu); syncNav();
    if (!old) return;
    old.classList.add('u2out');
    slide(old, nu, dir, SLIDE_W);
  }
  function syncNav() { document.querySelectorAll('.u2nav button').forEach((b) => { const on = b.dataset.g === group; b.classList.toggle('on', on); b.setAttribute('aria-current', on); }); }
  document.querySelectorAll('.u2nav button').forEach((b) => b.onclick = () => {
    const g = b.dataset.g;
    if (g === group) return;
    const dir = Math.sign(GROUPS.findIndex((x) => x.id === g) - GROUPS.findIndex((x) => x.id === group));
    if (group === 'transform') parkAll();
    group = g; haptic();
    api.openTab(g === 'transform' ? 'transform' : 'film');
    syncCrop();
    draw(true, dir);
  });
  // the scanner's own rows show / hide with the scanner: redraw (the classic code toggles their `hidden`)
  const mo = new MutationObserver(() => draw(false));
  for (const id of ['labRows', 'neutralRows', 'frontierRows']) if ($(id)) mo.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  // a crop / tilt edit, a classic reset: values in the strip follow, and the edit is committed
  for (const id of ['tilt']) $(id)?.addEventListener('change', commit);
  // Trasforma: every button (a tap or a key), a dial or the crop box let go, also by the system. The frame around the picture is part of
  // the edit state since 4.66 (MAT_IDS); the Griglia, a viewing aid, is not: nothing to commit then
  for (const el of [...Object.values(trBlocks), $('cropBox')]) for (const ev of ['click', 'pointerup', 'pointercancel']) el.addEventListener(ev, () => setTimeout(() => { commit(); refreshTransformChips(); }, 30));
  // and what has no release: the dials' arrows and wheel, the system's colour picker
  for (const id of ['tilt', ...MAT_IDS]) $(id).addEventListener('input', commitSoon);
  /** The Bordo chip: the format where one is chosen, else its width. */
  const matName = () => { const r = $('matRatio'); return r.value !== '0' ? r.selectedOptions[0].textContent : $('borderOut').textContent; };
  function refreshTransformChips() {
    if (group !== 'transform') return;
    const v = (t) => slot.lastElementChild?.querySelector(`.u2t[data-t="${t}"] .v`);
    if (v('grid')) v('grid').textContent = $('gridOut').textContent;
    if (v('tilt')) v('tilt').textContent = $('tiltOut').textContent;
    if (v('crop')) v('crop').textContent = $('cropOut').textContent;
    if (v('border')) v('border').textContent = matName();
    if (v('frame')) v('frame').textContent = +$('frame').value ? FRAME_SHORT[FRAME_STYLES[+$('frame').value]] : '';
  }

  // --- Bordo and Cornice (Trasforma): the dial, the swatches, the frame's styles; remembered across photos
  {
    const bp = $('borderPct'), bc = $('borderColor'), fr = $('frame'), legacy = store.get('fcf_border');
    bp.value = store.get('fcf_borderPct') ?? (legacy === '0' ? 0 : 1);
    bc.value = store.get('fcf_borderColor') || SWATCHES[0];
    fr.value = Math.max(0, FRAME_STYLES.indexOf(store.get('fcf_frame')));
    // Carrier limato's Spessore: the visible black, % of the long side (filmframe.js FILED_DEFAULT 0.25 %), a dial as Bordo's
    // (FILED_TICK % a tick, a number every FILED_BIG %, FILED_PX px per 1 %: 0.1-1 % fits the panel's width); shown with limato. The Bordo
    // nero has its own (NERO_*), a value apart: the two blacks are not the same width.
    const fp = $('filedPct'), np = $('neroPct'), fpRow = $('filedRow');
    const filedFmt = (v) => `Spessore ${+(+v).toFixed(2)}%`;
    for (const [inp, dial, tick, big, px, home] of [[np, 'neroRuler', NERO_TICK, NERO_BIG, NERO_PX, NERO_DEFAULT], [fp, 'filedRuler', FILED_TICK, FILED_BIG, FILED_PX, FILED_DEFAULT]]) {
      inp.value = store.get(`fcf_${inp.id}`) ?? inp.value;
      tiltRuler($(dial), inp, $('frameOut'), { fmt: filedFmt, tickLabel: (d) => `${+d.toFixed(2)}`, tick, big, px, snap: tick / 2, home: home * 100 });
      inp.addEventListener('input', () => { store.set(`fcf_${inp.id}`, inp.value); syncF(); });
    }
    const pct = (v) => (v ? `${+v.toFixed(2)}%` : 'off');
    tiltRuler($('borderRuler'), bp, $('borderOut'), { fmt: pct, tickLabel: (d) => (d ? `${d}` : 'off'), tick: BORDER_TICK, big: 1, px: BORDER_PX, snap: BORDER_TICK / 2 });
    // a row of swatches and a free picker for the colour input `inp`; returns its sync (the chosen one marked)
    const swatchRow = (sw, inp, list, hex = null) => {
      sw.className = 'u2sws';
      sw.innerHTML = `${list.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
        <label class="u2pick"><input type="color" value="${inp.value}" aria-label="Altro colore"></label>`;
      const set = (c) => { inp.value = c; inp.dispatchEvent(new Event('input')); };
      sw.querySelectorAll('[data-c]').forEach((x) => x.onclick = () => { set(x.dataset.c); haptic(); });
      sw.querySelector('input').oninput = (e) => set(e.target.value);
      return () => {
        sw.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x.dataset.c === inp.value));
        if (hex) hex.textContent = inp.value.toUpperCase();
      };
    };
    const sw = $('borderSwatches'), syncBorderSw = swatchRow(sw, bc, SWATCHES, $('borderHex')), ra = $('matRatio');
    ra.innerHTML = MAT_RATIOS.map(([v, name]) => `<option value="${v}">${name}</option>`).join('');
    ra.value = store.get('fcf_matRatio') ?? '0'; if (!ra.value) ra.value = '0';
    const syncB = () => { sw.classList.toggle('off', !+bp.value && ra.value === '0'); ra.classList.toggle('on', ra.value !== '0'); syncBorderSw(); refreshTransformChips(); };
    // any change of these (a tap here, a preset or an undo, app.js ui2Restore) is remembered for the next photo and shown
    bc.addEventListener('input', () => { store.set('fcf_borderColor', bc.value); syncB(); });
    bp.addEventListener('input', () => { store.set('fcf_borderPct', bp.value); syncB(); });
    ra.addEventListener('input', () => { store.set('fcf_matRatio', ra.value); syncB(); });
    const fc = $('frameChips');
    fc.className = 'u2seg';
    fc.innerHTML = FRAME_STYLES.map((st, i) => `<button role="radio" data-f="${i}" aria-label="${FRAME_NAMES[st]}">${FRAME_SHORT[st]}</button>`).join('');
    // the holes' colour (intera, perforata) and intera's print (this frame's only, or on along the strip): one row under the styles
    const hc = $('holeColor'), pr = $('framePrint'), all = $('printAll'), no = $('frameNo'), foRow = $('frameOptsRow');
    hc.value = store.get('fcf_holeColor') || HOLE_SWATCHES[0];
    pr.value = store.get('fcf_framePrint') ?? pr.value;
    no.innerHTML = Array.from({ length: 37 }, (_, i) => `<option>${i}</option>`).join('');   // a 36-exposure roll's, 0 to 36
    no.value = store.get('fcf_frameNo') ?? FRAME_OPTS.no;
    no.addEventListener('input', () => { store.set('fcf_frameNo', no.value); syncF(); });
    const syncHoleSw = swatchRow($('holeSwatches'), hc, HOLE_SWATCHES);
    all.onclick = () => { pr.value = pr.value === '1' ? '0' : '1'; haptic(); pr.dispatchEvent(new Event('input')); };
    hc.addEventListener('input', () => { store.set('fcf_holeColor', hc.value); syncF(); });
    pr.addEventListener('input', () => { store.set('fcf_framePrint', pr.value); syncF(); });
    const syncF = () => {
      fc.querySelectorAll('[data-f]').forEach((x) => { const on = +x.dataset.f === +fr.value; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
      const st = FRAME_STYLES[+fr.value];
      foRow.hidden = st !== 'intera' && st !== 'perforata';
      all.hidden = st !== 'intera'; all.setAttribute('aria-pressed', String(pr.value === '1'));
      syncHoleSw(); no.classList.toggle('on', +no.value !== FRAME_OPTS.no);
      const width = { nero: np, limato: fp }[st], home = st === 'nero' ? NERO_DEFAULT : FILED_DEFAULT;
      fpRow.hidden = !width; $('neroRuler').hidden = width !== np; $('filedRuler').hidden = width !== fp;
      $('frameOut').textContent = width ? filedFmt(width.value) : ''; $('frameOut').classList.toggle('on', !!width && +width.value !== home * 100);
      refreshTransformChips();
    };
    fc.querySelectorAll('[data-f]').forEach((x) => x.onclick = () => {
      if (+fr.value === +x.dataset.f) return;
      fr.value = x.dataset.f; haptic();
      fr.dispatchEvent(new Event('input')); syncF();
    });
    fr.addEventListener('input', () => { store.set('fcf_frame', FRAME_STYLES[+fr.value]); syncF(); });
    syncB(); syncF();
  }

  // --- menu (reset all, the log, classic UI, a waiting update, credits)
  const go2 = (id, icon, title, sub, pri = false) => `<button class="u2go${pri ? ' u2gopri' : ''}" id="${id}">${svg(icon)}<span><b>${title}</b><i>${sub}</i></span></button>`;
  $('u2menu').onclick = () => {
    const update = $('ver').classList.contains('update'), line = /^\d+×\d+ · /.test(st.textContent) ? st.textContent : 'tempi e messaggi, utile se qualcosa non va';
    sheet('Altro', `${update ? go2('u2update', 'redo', 'Aggiorna', 'c’è una versione nuova', true) : ''}
      ${tools.hidden ? '' : go2('u2resetall', 'reset', 'Azzera tutte le modifiche', 'torna alla pellicola com’è')}
      ${go2('u2log', 'log', 'Log tecnico', esc(line))}
      ${go2('u2classic', 'base', 'Interfaccia classica', 'quella di prima (si torna da File)')}
      <p class="u2credits">finally cool film ${esc($('ver').textContent.replace(/ · aggiorna.*/, ''))}<br>${document.querySelector('.credits')?.innerHTML || ''}</p>`, (s) => {
      const on = (id, fn) => { const b = s.querySelector('#' + id); if (b) b.onclick = fn; };
      on('u2update', () => $('ver').click());
      on('u2resetall', () => {
        flush();
        const was = hist[at];
        $('resetAll').click(); commit(); draw(false); close();
        if (hist[at] === was) pill.note('Non c’è niente da azzerare');
        else resetNote = pill.note('Modifiche azzerate', { action: 'Annulla', run: () => go(-1) });
      });
      on('u2log', () => { close(); const { action } = st.dataset; st.dataset.action = ''; st.click(); st.dataset.action = action ?? ''; });   // the log even when the line itself offers a reload
      on('u2classic', () => { store.set('fcf_ui2', '0'); location.replace(location.pathname + location.search.replace(/[?&]ui2\b/, '')); });
    });
  };

  // --- export sheet (the Bordo moved to Trasforma, 4.35). `job` is the export, not the sheet: closed meanwhile, the sheet finds it
  // again when reopened, and what is finished (`files`: one, or a whole roll's, `many`) waits for its Salva (before, closing the sheet lost it). The file is of the photo and the
  // edits it was started with (`key`): once the screen shows others, the main button is a new export and the file is offered by its name.
  const EXPORT = 'Esporta';
  const exportSheet = () => (open?.dataset.sheet === EXPORT ? open : null);
  const ready = (j) => !!j?.files && !j.shared && j.key === api.exportKey();   // the file to save now
  const samePhoto = (j) => JSON.parse(j.key)[0] === JSON.parse(api.exportKey())[0];
  const nPhotos = (n) => (n > 1 ? `${n} foto` : '1 foto');
  const readySays = (j) => (j.many ? `${nPhotos(j.files.length)} ${j.files.length > 1 ? 'pronte' : 'pronta'}` : ready(j) ? 'La foto è pronta' : samePhoto(j) ? 'Pronta la foto com’era prima delle modifiche' : `«${j.name}» è pronta`);
  const tellReady = (j) => { j.note = pill.note(readySays(j), { action: 'Salva', run: () => share(j), stay: true }); };
  function syncReady() { if (job?.note) job.note.text(readySays(job)); }
  function syncJob() {
    const s = exportSheet();
    if (!s) return;
    // progress, its end, Salva: the sheet grows upwards, seen to; a tick of the bar moves nothing
    const shape = [!!job, job?.running, !!job?.files, job?.sent, ready(job)].join();
    if (s.dataset.shape === shape || s.dataset.shape === undefined || DESK.matches) fillJob(s); else reflow([s.querySelector('.u2sheet')], s, () => fillJob(s));
    s.dataset.shape = shape;
  }
  function fillJob(s) {
    const q = (id) => s.querySelector(id), on = !!job?.running, now = ready(job);
    for (const b of s.querySelectorAll('.u2go:not(#u2stop), #u2qr')) b.disabled = on;
    q('#u2prog').hidden = !job || (!!job.files && !now);
    q('#u2st').textContent = job?.text ?? '';
    q('.u2bar').hidden = !on && !job?.sent;   // the bar is progress, not a result (4.52)
    q('.u2bar').setAttribute('aria-valuenow', job?.pct ?? 0);
    q('#u2bar').style.scale = `${Math.max(3, job?.pct ?? 0) / 100} 1`;
    q('#u2later').hidden = !on; q('#u2later').textContent = job?.many ? 'Lascia aperta questa pagina finché non ho finito.' : 'Puoi chiudere questa finestra: l\'esportazione continua.';
    q('#u2stop').hidden = !on || !job.many; q('#u2stop').disabled = !!job?.stop; q('.u2x').hidden = on && !!job.many; s.classList.toggle('u2rolling', on && !!job.many);
    q('#u2share')?.remove();   // a new export replaces the file a previous one offered
    (q('#u2roll') ?? q('#u2full')).classList.toggle('u2gopri', !now);   // one primary button: saving is the next step once there is a file
    if (job?.files) offerShare(s, job, now);
  }
  /** On a low window the sheet scrolls: what the export says, or its Salva, in sight. */
  const showJob = () => { const s = exportSheet(); (s?.querySelector('#u2share') ?? s?.querySelector('#u2prog'))?.scrollIntoView({ block: 'nearest' }); };
  $('u2export').onclick = openExport;
  function openExport() {
    if ($('export').disabled && !job?.running) return;
    const q = $('quality'), n = picked.includes(api.photoFile()) ? picked.length : 0;
    sheet(EXPORT, `<div class="u2sl"><div class="u2top"><span>Qualità JPEG</span><span class="u2val" id="u2q">${q.value}%</span></div>
        <div class="u2track"><span class="u2fill"></span><input type="range" id="u2qr" min="${q.min}" max="${q.max}" step="1" value="${q.value}" aria-label="Qualità JPEG"></div></div>
      ${n ? go2('u2roll', 'photo', `Tutte e ${n} le foto`, 'ognuna con la sua esposizione', true) : ''}
      ${go2('u2full', 'photo', n ? 'Solo questa foto' : 'Foto intera', 'risoluzione piena', !n)}
      ${go2('u2ig', 'ig', 'Instagram', '1080 × 1440 · 3:4, tutta la foto dentro')}
      ${n || DESK.matches ? '' : go2('u2more', 'open', 'Altre foto con questo look', 'le scegli e le salvi tutte insieme')}
      <div class="u2prog" id="u2prog" hidden><div class="u2st" id="u2st" role="status"></div>
        <div class="u2bar" role="progressbar" aria-label="Avanzamento" aria-valuemin="0" aria-valuemax="100"><i id="u2bar"></i></div>
        <div class="u2later" id="u2later"></div>
        ${go2('u2stop', 'close', 'Ferma', 'tengo quelle già pronte')}</div>`, (s) => {
      const sync = () => {
        s.querySelector('#u2q').textContent = q.value + '%';
        s.querySelector('.u2track').style.setProperty('--b', (q.value - q.min) / (q.max - q.min));
      };
      s.querySelector('#u2qr').oninput = (e) => { q.value = e.target.value; q.dispatchEvent(new Event('input')); sync(); };
      s.querySelector('#u2full').onclick = () => run(false);
      s.querySelector('#u2ig').onclick = () => run(true);
      s.querySelector('#u2roll')?.addEventListener('click', () => runRoll(picked));
      s.querySelector('#u2more')?.addEventListener('click', () => pickMany((fs) => { const cur = api.photoFile(); picked = [cur, ...fs.filter((f) => f.name !== cur.name || f.size !== cur.size)]; openExport(); runRoll(picked); }));
      s.querySelector('#u2stop').onclick = () => { job.stop = true; syncJob(); };
      sync();
    });
    syncJob(); if (job) showJob();
  }
  /** A new export in `job`'s place: { ...what it is, prev: a file not saved yet, back on offer if this one fails }. */
  function begun(what) {
    flush(); haptic();
    job?.note?.drop();
    job = { running: true, text: 'Leggo la foto intera…', pct: 3, files: null, sent: false, key: '', name: api.photoName(), shared: false, note: null,
      prev: job?.files && !job.shared ? job : job?.prev ?? null, ...what };
    syncJob(); syncExport(); showJob();
    return job;
  }
  // Più foto insieme (roll.js): `picked`, the photos chosen together. Their sheet stays until it is over: what moved under it would go to
  // the photos still to come.
  let picked = [];
  const many = Object.assign($('pick').cloneNode(), { id: 'pickMany', multiple: true, hidden: true });
  document.body.append(many);
  function pickMany(then) { many.onchange = () => { const fs = [...many.files]; many.value = ''; if (fs.length) then(fs); }; many.click(); }
  empty.querySelector('label.btn').insertAdjacentHTML('afterend', '<button class="btn ghost" id="helloMany">Più foto insieme</button>');
  $('helloMany').onclick = () => pickMany(api.addFiles);
  async function runRoll(files) {
    if (job?.running) return;
    const n = files.length, my = begun({ many: n, key: api.exportKey() });
    let i = 0;
    const tell = () => {
      const t = exportSays(st.textContent);
      Object.assign(my, { text: `Foto ${i + 1} di ${n}${my.stop ? ': finisco questa e mi fermo' : ''}`, pct: 100 * (i + (t?.pct ?? 0) / 100) / n }); syncJob();
    }, watch = new MutationObserver(tell);
    watch.observe(st, { childList: true, characterData: true, subtree: true });
    let out = { done: [], failed: [] };
    try { out = await api.exportRoll(files, { at: (k) => { i = k; tell(); }, stopped: () => !!my.stop }); } catch (e) { st.textContent = `Errore: ${e?.message || e}`; }
    watch.disconnect(); haptic();
    const { done, failed } = out, lost = failed.length ? ` Non riuscite: ${failed.join(', ')}.` : '';
    my.running = false; my.pct = 100;
    if (done.length) { my.files = done; my.prev = null; }
    my.text = done.length ? `${readySays(my)}.${lost}` : `Nessuna foto esportata.${lost}`;
    if (done.length && !canShare(done)) { await zipDown(done); my.files = null; my.sent = true; my.text = `Scaricate: ${nPhotos(done.length)} in uno zip.${lost}`; }
    syncJob(); syncExport();
    if (exportSheet()) showJob(); else if (my.files) tellReady(my);
  }
  async function zipDown(files) {
    const zip = zipWriter();
    for (const f of files) await zip.add(f.name, f);
    download(zip.blob(), 'finally-cool-film.zip'); dropDone();
  }
  // a roll the page was closed on, or closed before it was saved: its finished photos
  allDone().then((files) => {
    const box = $('helloDone');
    if (!files.length || !tools.hidden) return;
    box.innerHTML = `${go2('u2done', 'share', `Salva ${files.length > 1 ? `le ${files.length} foto già pronte` : 'la foto già pronta'}`, 'sviluppate prima che la pagina si chiudesse')}${ib('u2doneX', 'close', 'Non salvarle')}`;
    box.hidden = false;
    $('u2done').onclick = () => (canShare(files) ? share({ files, many: files.length }) : zipDown(files));
    $('u2doneX').onclick = () => { box.hidden = true; dropDone(); };
  });
  function run(ig) {
    if (job?.running) return;
    const my = begun({});
    const watch = new MutationObserver(() => {
      const t = exportSays(st.textContent);
      if (t) { Object.assign(my, t); syncJob(); }
    });
    watch.observe(st, { childList: true, characterData: true, subtree: true });
    const deliver = (blob, name, key) => {
      my.key = key;
      const f = new File([blob], name, { type: 'image/jpeg' });
      if (canShare([f])) my.files = [f]; else { download(blob, name); my.sent = true; }
    };
    Promise.resolve(api.exportFull(ig, deliver)).finally(() => {
      watch.disconnect(); haptic();
      const done = exportedSays(st.textContent), ok = my.files || my.sent;
      my.running = false; my.pct = 100;
      if (ok) my.prev = null;   // replaced: its bytes are let go
      // no delivery is a failure (exportFull resolves anyway): the status line says which
      my.text = ok ? `${my.sent ? 'Scaricata' : 'Pronta'}: ${done ?? 'foto esportata'}` : (st.dataset.say || st.textContent).replace(/ \(tocca qui[^)]*\)$/, '');   // the log tap is on #status, not here
      syncJob(); syncExport();
      if (my.sent) { job = null; if (exportSheet()) setTimeout(() => { if (!job && exportSheet()) close(); }, 900); return; }
      if (exportSheet()) { showJob(); return; }   // it shows the result, or the error, and stays
      if (my.files) tellReady(my);
      else job = my.prev;   // the pill has the error
    });
  }

  // Phone: the export goes to the share sheet ("Salva immagine" puts it in Photos; an iOS home-screen app cannot save to
  // Photos any other way, a download lands in Files). navigator.share needs a fresh tap (WebKit's user activation lasts
  // ~5 s, an export takes longer), so the export ends on a button and its onclick calls share with nothing awaited
  // before. Files only: a title or text next to them makes iOS drop "Salva immagine". The promise is not awaited for
  // the UI: after "Salva immagine" it may never settle. Desktop (fine pointer) keeps the plain download.
  const SHARE_SAVE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  function canShare(files) { return SHARE_SAVE && !!navigator.canShare?.({ files }); }
  function offerShare(s, j, now) {
    const [title, sub] = now ? ['Salva nelle Foto', j.many ? 'tutte insieme' : 'poi «Salva immagine»']
      : j.many ? [`Salva ${j.files.length > 1 ? `le ${j.files.length} foto` : 'la foto'} di prima`, 'prima delle ultime modifiche']
      : [ready({ ...j, shared: false }) ? 'Salva di nuovo' : 'Salva quella di prima', `«${esc(j.name)}»${samePhoto(j) && j.key !== api.exportKey() ? ', prima delle ultime modifiche' : ''}`];
    s.querySelector('#u2prog').insertAdjacentHTML('afterend', go2('u2share', 'share', title, sub, now));
    s.querySelector('#u2share').onclick = () => share(j);
  }
  /** `j`'s files to the share sheet, straight from a tap. `shared` from the tap on: the promise may never settle. */
  function share(j) {
    j.shared = true; j.note = null;
    const over = () => { if (j.many) { dropDone(); $('helloDone').hidden = true; } if (job !== j) return; job = null; if (exportSheet()) close(); };
    navigator.share({ files: j.files }).then(over, (e) => {
      if (e?.name !== 'AbortError') { if (j.many) zipDown(j.files); else download(j.files[0], j.files[0].name); over(); return; }
      j.shared = false;   // closed without saving: still to save
      if (job === j && !open) tellReady(j);
    });
  }

  const CARD_PX = 16;   // the desktop's card comes up by this much (a choice)
  // --- a bottom sheet over a scrim: Escape, a tap outside, the cross or a pull down on its head close it; the focus goes in and back
  function close({ pulled = false } = {}) {
    if (!open || (job?.running && job.many)) return;   // a roll's sheet stays to its end
    const o = open; open = null;
    o.classList.add('m-out');   // the app under it takes the next tap already
    if (!pulled) {   // else it is leaving already, with the finger's speed (motion.js pullDown)
      leave(o.firstElementChild);
      leave(o.lastElementChild, DESK.matches ? {} : { to: 'bottom' }).then((gone) => { if (gone) o.remove(); });
    }
    o.back?.focus?.({ preventScroll: true });
    if (o.dataset.sheet === EXPORT && !job?.running && !job?.files) { job = job?.prev ?? null; if (job) tellReady(job); }   // an error, seen: the next Esporta starts clean
    if (job?.running) pill.sync();   // the export goes on: the pill takes over its progress
  }
  function sheet(title, html, init) {
    const back = open ? open.back : document.activeElement?.closest?.('button') ?? null;   // a tap's focus lands on the button's tick switch (tapTicks)
    close();
    const last = document.querySelector('.u2modal.m-out'), el = document.createElement('div');
    el.className = 'u2modal'; el.dataset.sheet = title; el.back = back;
    el.innerHTML = `<div class="u2scrim" data-close></div><div class="u2sheet" role="dialog" aria-modal="true" aria-label="${title}" tabindex="-1">
      <div class="u2grab"><div class="u2hdl"></div><h2>${title}<button class="u2x" data-close aria-label="Chiudi">${svg('close')}</button></h2></div>${html}</div>`;
    document.body.append(el); open = el;
    el.querySelectorAll('[data-close]').forEach((x) => x.onclick = () => close());
    const veil = el.firstElementChild, sh = el.lastElementChild;
    pullDown(sh, el.querySelector('.u2grab'), { veil, onClose: () => close({ pulled: true }), gone: () => el.remove(),
      when: (e) => !DESK.matches && !e.target.closest('button') && !(job?.running && job.many) });
    el.onkeydown = (e) => {   // Tab stays inside
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll('button:not(:disabled), a, input:not(:disabled):not(.u2hx)')].filter((x) => x.getClientRects().length), last = f[f.length - 1];
      if (e.shiftKey ? document.activeElement === f[0] || !f.includes(document.activeElement) : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : f[0])?.focus(); }
    };
    init(el);
    el.querySelector('.u2sheet').focus({ preventScroll: true });
    // one sheet after another, or the same one closed and opened again: from where the last one is
    enter(veil, { after: last?.firstElementChild });
    enter(sh, { ...(DESK.matches ? { from: 'bottom', by: CARD_PX } : { from: 'bottom' }), after: last?.lastElementChild });
    last?.remove();
  }
  /** The sheet follows a finger that pulls its head down, and closes past PULL_PX (a choice: a clear pull, not a slip). */
  function pullDown(sh, head) {
    const PULL_PX = 70;
    let y0 = null;
    head.addEventListener('pointerdown', (e) => { if (!DESK.matches && !e.target.closest('button')) { y0 = e.clientY; head.setPointerCapture(e.pointerId); sh.style.transition = 'none'; } });
    head.addEventListener('pointermove', (e) => { if (y0 !== null) sh.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
    for (const ev of ['pointerup', 'pointercancel']) head.addEventListener(ev, (e) => {
      if (y0 === null) return;
      const d = e.clientY - y0; y0 = null;
      sh.style.transition = ''; sh.style.transform = '';
      if (ev === 'pointerup' && d > PULL_PX) close();
    });
  }

  // the tick switches: on every button UI 2 shows, now and whenever it adds some (pages, sheets)
  tapTicks(document.querySelector('.u2head')); tapTicks($('u2'));
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.target.tagName === 'BUTTON') tapTicks(m.target);   // a button whose content was rewritten (the crop formats)
      for (const n of m.addedNodes) if (n.nodeType === 1 && !n.classList?.contains('u2hx')) tapTicks(n);
    }
  })
    .observe(document.body, { childList: true, subtree: true });
  draw(false);
  // the welcome's shelf: the same films as Base > Pellicola, chosen before the photo; the stocks' profiles need the engine, so it
  // waits for it (the status line leaves "Caricamento motore")
  {
    const shelf = $('helloFilm'), booting = () => { shelf.inert = /^(Caricamento|Errore avvio)/.test(st.textContent); };
    shelf.innerHTML = sliderPane('stock'); wireFilms(shelf, null);
    new MutationObserver(booting).observe(st, { childList: true }); booting();
    syncEmpty(); syncExport();
  }
  // a new photo: the history starts again from its state
  // --- the mascot (mascot.js): advice on the rendered frame, a tap on it opens the tool
  function openTool(id) {
    const g = GROUPS.find((x) => x.tools.includes(id))?.id;
    if (!g || !visible(id)) return;
    if (g !== group) {
      const dir = Math.sign(GROUPS.findIndex((x) => x.id === g) - GROUPS.findIndex((x) => x.id === group));
      if (group === 'transform') parkAll();
      group = g; sel[g] = id; api.openTab('film'); syncCrop(); draw(true, dir);
    } else if (sel[g] !== id) {
      const ids = toolsOf(g), dir = Math.sign(ids.indexOf(id) - ids.indexOf(sel[g]));
      sel[g] = id; if (DESK.matches) draw(false); else swapTool(slot.lastElementChild, g, dir);
    }
    if (DESK.matches) {
      const t = slot.lastElementChild?.querySelector(`.u2tool[data-id="${id}"]`);
      t?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
      if (t) glow(t);
    }
    haptic();
  }
  const SCAN_KIND = { scanNone: 'none', scanFrontier: 'frontier', scanNoritsu: 'noritsu' };
  const mascot = initMascot($('stage'), {
    scanner: () => SCAN_KIND[SCANS.find((b) => $(b)?.getAttribute('aria-checked') === 'true')] || 'none',
    has: visible, openTool, name: (id) => SHORT[id] || labelOf(id), modified,
    renderDefault: api.renderDefault,
  });
  let told = '';   // what to say of a roll once its first photo is open
  let hinted = !!store.get('fcf_hint');
  return {
    /** Another photo, opened in the state `start`: what was moved while it developed is the first undo step. */
    photoLoaded(start) { begin({ hist: [start], at: 0 }); commit(); mascot.reset(); if (told) { pill.note(told, { action: 'Ok' }); told = ''; } },
    /** Photos picked together (app.js openRoll): one is about to open. */
    roll(files) { picked = files; told = `${files.length} foto: scegli il look su questa, poi Esporta`; },
    // Libreria (lib/library.js): each photo keeps its own undo history
    history: () => { flush(); return { hist, at }; },
    setHistory: begin,
    /** The state an undo is putting back (null: none): the photo's, while the controls are still on their way to it. */
    settling: () => (half ? hist[at] : null),
    rendered(img, look) {
      mascot.update(img, look);
      if (DESK.matches || hinted) return;
      hinted = true; store.set('fcf_hint', '1');   // once (this session, where the browser keeps nothing), on the first photo developed: the gesture nothing on screen shows
      pill.note('Tieni il dito sulla foto: vedi l’originale', { action: 'Ok' });
    },
    // an edit made outside UI 2's own controls (the 90° turns, app.js): the strip follows, undo / redo gets it
    edited() { commit(); refreshTransformChips(); },
    // a control the app changed itself (Auto's exposure, a stock whose profile could not be fetched)
    redraw() { draw(false); },
  };
}

const CSS = `
body.ui2 #tabs, body.ui2 #controls, body.ui2 #grip, body.ui2 header .ver { display: none !important; }
body.ui2 header { display: flex; align-items: center; gap: 4px; height: 46px; }
body.ui2 header h1 { flex: 1; font-size: 11px; }
.u2head { display: flex; align-items: center; gap: 2px; }
/* phone: with a photo open the row is the tools' (the name was cut to "FINALLY COO…"): opening on the left, the edit on the right */
body.ui2:not(.u2desk) header { padding: 0 8px 0 6px; } body.u2empty:not(.u2desk) header { padding: 0 6px 0 16px; }
body.ui2:not(.u2desk):not(.u2empty) header h1 { display: none; }
body.ui2:not(.u2desk):not(.u2empty) .u2head { flex: 1; } body.ui2:not(.u2desk) #u2undo { margin-left: auto; }
body.u2empty #u2open, body.u2empty #u2undo, body.u2empty #u2redo, body.u2empty #u2export, body.u2desk.u2empty #u2movie, body.u2empty #u2light { display: none; }
/* the keyboard's focus, the same everywhere */
body.ui2 :is(button, [role=button], a, label):focus-visible, .u2range:focus-visible, .u2sl input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px; }
.u2sheet:focus { outline: none; }
/* the backdrops: neutral (no tint to bias the photo's colours); grigio the sRGB middle (#808080), bianco a touch under pure
   white so a white film border still shows its edge (a choice); nero: none, the page's own --bg */
body[data-backdrop="grey"] #stage { background: #808080; }
body[data-backdrop="white"] #stage { background: #f4f4f4; }
.u2ib { height: 44px; min-width: 44px; border: 0; background: none; color: var(--fg); border-radius: 10px; display: grid; place-items: center; padding: 0 8px; }
.u2ib svg { width: 22px; height: 22px; }
.u2ib:disabled { color: #5d554d; }
.u2pri { background: var(--accent); color: #1a1307; display: flex; gap: 6px; font-weight: 600; font-size: 15px; margin-left: 6px; height: 38px; padding: 0 14px; }
#u2share, #u2prog { scroll-margin-bottom: 12px; }   /* showJob: not flush with the screen's edge */
/* text enlarged to 200 % (Android's setting): what no longer fits shortens or scrolls, nothing leaves the screen (Esporta, the groups, Perforata) */
.u2head, #u2export, #u2export span, .u2nav button { min-width: 0; } #u2export { flex: 0 1 auto; } .u2ib:not(#u2export) { flex: none; }
#u2export span, .u2nav button span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; } #frameChips { overflow-x: auto; scrollbar-width: none; }
@media (max-width: 374px) { .u2pri { padding: 0 9px; gap: 4px; font-size: 14px; } }   /* 360 px phones: the whole word */
.u2pri:disabled { background: #2a2622; color: #857c72; } .u2pri::after { content: ""; position: absolute; inset: -4px 0; }
body.ui2 #histo { left: auto; right: 8px; }
#u2 { flex: none; background: var(--card); border-top: 1px solid var(--line); }
/* phone: over the photo (negative margin: the stage runs on under it), --card at 80 % (72 % until 6.12: over a white sky the amber
   values were 3.4:1 and the grey names 2.1:1; now 4.5:1 and, in --soft, 5.8:1, and the photo still shows through) */
body.ui2:not(.u2desk) #u2 { position: relative; z-index: 7; margin-top: calc(-1 * var(--u2h, 0px)); background: none; border-top-color: transparent; --muted: var(--soft); }
/* (its ground a layer of its own: while a slider moves it fades on the compositor, over a photo that is drawn again at every step) */
body.ui2:not(.u2desk):not(.u2side) #u2::before { content: ""; position: absolute; z-index: -1; inset: -1px 0 0; background: rgb(23 21 19 / .8); border-top: 1px solid var(--line); pointer-events: none; transition: opacity var(--m-quick); }
body.ui2:not(.u2desk) #tools { bottom: calc(10px + var(--u2h, 0px)); right: 10px; }
body.ui2:not(.u2desk) #u2mascot { bottom: var(--u2h, 0px); }
/* the mascot peeks from behind the panel (20 px of its 48 below the edge, its eyes above) and stands up when it has something to say
   or is asked; the padding keeps a finger's reach on the part in sight */
body.ui2:not(.u2desk) #u2mascot canvas { box-sizing: content-box; padding-top: 18px; transition: transform var(--m-standard) var(--m-in), clip-path var(--m-standard) var(--m-in); }
body.ui2:not(.u2desk) #u2mascot:not(.alert):has(#u2bubble[hidden]) canvas { transform: translateY(20px); clip-path: inset(0 0 20px); }
/* over the photo: chips of one kind, dark enough on a white sky; the zoom is written in the chip that undoes it, shown when there is a zoom */
body.ui2 .chip { display: inline-flex; align-items: center; min-height: 44px; padding: 0 15px; background: rgb(23 21 19 / .82); border-color: #ffffff2e; }
body.ui2 #zoomLabel { position: static; margin-left: 7px; font-size: 12px; color: var(--soft); }
body.ui2 #stage:not(.zoomed) #fit { display: none; } body.u2desk #stage:not(.zoomed) #fit { display: inline-flex; }
body.ui2 #badge { top: 10px; z-index: 26; padding: 7px 14px; border-radius: 20px; background: var(--accent); color: #1a1307; font-weight: 600; }
.u2float { width: 44px; height: 44px; display: none; place-items: center; border: 1px solid #ffffff2e; border-radius: 50%; background: rgb(23 21 19 / .82); color: var(--fg); padding: 0; }
.u2float svg { width: 20px; height: 20px; }
/* the histogram, 88 x 32 in a finger's 44 px chip: where the channels meet it is white, a bright block on the photo's corner; dimmed to
   a light grey (70 %, a choice by eye) it reads and does not call. A message at the top takes its place */
body.ui2:not(.u2desk) #stage:has(#u2pill:not([hidden])) :is(#histo, #u2hist) { visibility: hidden; }
body.ui2:not(.u2desk) #histo { top: 10px; right: 10px; width: 100px; height: 44px; padding: 6px; background: rgb(23 21 19 / .72); border-radius: 10px; pointer-events: auto; filter: brightness(.7); }
#u2hist { top: 10px; right: 10px; }
body.u2nohist:not(.u2desk):not(.u2empty) #u2hist { display: grid; } body.u2nohist:not(.u2desk) #histo { display: none !important; }
/* Trasforma: the whole photo stands above the panel, in all the room there is (a portrait had a third of the width between the chips and the histogram) */
body.u2trans:not(.u2desk) :is(#compare, #histo, #u2hist, #u2mascot) { display: none !important; }
/* a slider on the move: its row alone, the photo in full */
#u2 :is(.u2tools, .u2nav, .u2acts > *) { transition: opacity var(--m-quick); }
body.u2drag #u2::before { opacity: 0; } body.u2drag #u2 :is(.u2tools, .u2nav, .u2acts > *) { opacity: 0; }
body.u2drag .u2row::before { opacity: 1; }
@media (prefers-reduced-motion: reduce) { body.ui2:not(.u2desk) :is(#u2::before, #u2mascot canvas), #u2 :is(.u2tools, .u2nav, .u2acts > *) { transition: none; } }
/* the welcome (index.html #empty) */
body.ui2.u2empty:not(.lbon) #u2 { display: none; }
body.ui2 #empty { justify-content: safe center; gap: 14px; overflow-y: auto; padding: 16px 0 calc(20px + env(safe-area-inset-bottom)); touch-action: pan-y; }
body.ui2 #empty > p, body.ui2 #empty > h2 { padding: 0 20px; box-sizing: content-box; }
body.ui2 #empty .btn { position: relative; min-height: 52px; min-width: 200px; display: grid; place-items: center; cursor: pointer; }
#empty #helloFilm { width: 100%; max-width: 560px; margin: 4px 0; transition: opacity var(--m-standard); } #helloFilm[inert] { opacity: .45; }
body.u2desk #empty #helloFilm { max-width: 1360px; }
/* Riprendi (resume.js): the last photo, in place of the words */
:is(#helloResume, #helloDone):not([hidden]) { display: flex; align-items: center; gap: 4px; width: min(calc(100% - 40px), 380px); } :is(#helloResume, #helloDone) .u2go { margin: 0; padding: 8px 14px 8px 8px; min-width: 0; flex: 1; }
#helloResume img { width: 52px; height: 52px; border-radius: 9px; object-fit: cover; flex: none; } #helloResume span { min-width: 0; } #helloResume i { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
body.u2desk #helloMany { display: none !important; } #empty:has(#helloResume:not([hidden])) > p:not(.fine) { display: none; }
/* photos in the Libreria's index, none open yet: the column has the films already, the strip the photos */
body.lbon #empty > :not(.lbhint, .btn, img) { display: none; } body.ui2:not(.lbon) #empty .lbhint { display: none; } /* desktop: every film in sight */
#helloFilm .u2films { justify-content: safe center; }
#helloFilm .u2tool { height: 104px; padding: 0; } #helloFilm .u2top { display: none; }
@media (max-height: 560px) { #empty > img, body.u2side #empty p:not(.fine) { display: none; } body.ui2 #empty { gap: 8px; padding-top: 4px; } body.u2side #empty h2 { font-size: 19px; } }
.u2slot { position: relative; overflow: hidden; height: 210px; }
.u2page { position: absolute; inset: 0; padding-top: 10px; display: flex; flex-direction: column; }
/* 116 px: two rows a finger wide and a title (Bordo: name, dial, swatches), the tallest tool; the same for all, so the strip never moves */
.u2tool { padding: 2px 16px 0; height: 116px; position: relative; }
.u2tool.u2out { position: absolute; left: 0; right: 0; top: 10px; }
.u2top { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.u2name { font-size: 15px; font-weight: 600; }
.u2val { font: 500 15px ui-monospace, Menlo, monospace; color: var(--accent); }
.u2reset { justify-self: end; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13.5px; display: flex; gap: 5px; align-items: center; min-height: 44px; padding: 0; }
.u2reset svg { width: 16px; height: 16px; }
.u2reset:disabled { visibility: hidden; }   /* nothing to undo: nothing to read */
.u2auto { justify-self: center; width: 100%; max-width: 74px; height: 44px; border: solid transparent; border-width: 4px 0; background: #24211d padding-box; box-shadow: inset 0 0 0 1px #4a433b; color: var(--fg); border-radius: 14px; padding: 0; font-size: 13.5px; font-weight: 600; }
.u2ask { justify-self: stretch; height: 44px; display: flex; align-items: center; gap: 5px; border: 0; background: none; color: var(--muted); padding: 0; font-size: 13.5px; } .u2ask svg { width: 18px; height: 18px; }
.u2step { width: 44px; height: 44px; display: grid; place-items: center; border: 0; border-radius: 12px; background: #2a2622; color: var(--fg); padding: 0; }
.u2auto:disabled { color: #857c72; }
@media (max-width: 374px) { .u2auto { font-size: 11.5px; } }   /* Morbida in the 49 px left at 360 */
.u2step svg { width: 20px; height: 20px; } .u2step:active { background: #3a342e; } .u2step:disabled { color: #857c72; }
.u2sayrow { display: flex; align-items: center; gap: 10px; margin-top: 7px; } .u2sayrow .u2say { margin: 0; flex: 1; min-width: 0; }
.u2sauto { flex: none; min-width: 64px; height: 44px; border: solid transparent; border-width: 4px 0; background: #24211d padding-box; box-shadow: inset 0 0 0 1px #4a433b; color: var(--fg); border-radius: 14px; padding: 0 12px; font: inherit; font-size: 13px; font-weight: 600; }
.u2sauto[aria-pressed="true"] { background: var(--accent) padding-box; color: #17130d; box-shadow: none; }
.u2say { text-wrap: balance; margin: 7px 2px 0; font-size: 12.5px; line-height: 1.28; color: var(--muted); }
/* a slider tool in one row (user 2026-11-14: "i label tipo Esposizione a sinistra, lo slider centrato, e a destra il valore"):
   the name and value columns have fixed widths, so every tool's track starts and ends at the same x and a changing value never
   moves it. Phone: a line under the row (beside the value they would take another ~70 px off the track) in the same columns, each thing in its
   place whatever the tool. The name also resets on a double tap. */
.u2row { display: grid; grid-template-columns: 92px 44px minmax(0, 1fr) 44px auto; grid-template-areas: "name track track track val" "ask back auto on rst";
  grid-template-rows: 54px 48px; column-gap: 8px; align-items: center; isolation: isolate; }
.u2row::before { content: ""; position: absolute; z-index: -1; inset: 0 6px 58px; border-radius: 14px; background: rgb(23 21 19 / .86); opacity: 0; transition: opacity var(--m-quick); pointer-events: none; }
/* 92 px at 14 px: the longest word of a name, "Temperatura", measured 86.5 px (Chromium's system-ui; ~6 % spare for SF);
   two-word names wrap (Temperatura / luce, Hyper Tone / ombre), a third line would end in … */
.u2row .u2name { grid-area: name; font-size: 14px; line-height: 1.15; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden; touch-action: manipulation; cursor: default; user-select: none; -webkit-user-select: none; }
.u2row .u2track { grid-area: track; }
/* 8ch of the value's monospace (tabular) font: the longest one-word value (Standard, look.js toneName); two-word ones wrap (molto basso) */
.u2row .u2val { grid-area: val; width: min(8ch, 84px); font-size: 14px; line-height: 1.15; text-align: right; overflow-wrap: anywhere; }
.u2acts { display: contents; } .u2ask { grid-area: ask; } .u2step { grid-area: back; } .u2auto { grid-area: auto; } .u2auto + .u2step, .u2step + .u2step { grid-area: on; } .u2reset { grid-area: rst; }
.u2track { position: relative; height: 40px; --th: 28px; }
/* the base value's tick: where the thumb's centre sits at the base (it travels th/2 .. width - th/2; --z: the base in 0..1) */
.u2zero { position: absolute; top: 12px; width: 2px; height: 16px; margin-left: -1px; background: #9b9186; pointer-events: none;
  left: calc(var(--th) / 2 + var(--z, 0) * (100% - var(--th))); }
/* the track, and its part from the base value to the thumb (--a .. --b, in 0..1: wireOne): how far from the film's own, at a glance */
.u2track::before, .u2fill { content: ""; position: absolute; top: calc(50% - 2px); height: 4px; border-radius: 2px; pointer-events: none; }
.u2track::before { left: 0; right: 0; background: #6b635a; }
.u2fill { background: var(--accent); left: calc(var(--th) / 2 + var(--a, 0) * (100% - var(--th))); width: calc((var(--b, 0) - var(--a, 0)) * (100% - var(--th))); }
.u2track input, .u2sl input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 40px; background: transparent; margin: 0; position: relative; }
.u2track input::-webkit-slider-runnable-track, .u2sl input[type=range]::-webkit-slider-runnable-track { height: 4px; background: transparent; }
/* the thumb: 28 px (a finger; the desktop list's 16 px below), centred on the 4 px track. Plain px, not var(--th): iOS Safari
   (4.52) dropped the thumb sized by a custom property (no thumb: the slider looked gone). Keep them equal to --th above. */
.u2track input::-webkit-slider-thumb, .u2sl input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px;
  margin-top: -12px; border-radius: 50%; background: #fff; box-shadow: 0 1px 5px rgba(0,0,0,.5); }
/* Preset: name field + Salva on one row, the saved ones below in a scrolling list, each with its bin on the right */
.u2pre { display: flex; flex-direction: column; min-height: 0; flex: 1; padding: 0 16px 8px; gap: 8px; }
.u2pnew { display: flex; gap: 8px; flex: none; }
.u2pname { flex: 1; min-width: 0; height: 44px; border: 1px solid #4a433b; border-radius: 12px; background: #0f0e0d; color: var(--fg); padding: 0 12px; font: 16px -apple-system, system-ui, sans-serif; }
.u2pname::placeholder { color: #a39a8f; }
.u2psave { flex: none; height: 44px; border: 0; border-radius: 12px; background: var(--accent); color: #1a1307; display: flex; gap: 4px; align-items: center; padding: 0 14px; font: 600 15px -apple-system, system-ui, sans-serif; }
.u2psave svg { width: 18px; height: 18px; }
.u2plist { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; border-top: 1px solid #262320; }
.u2pitem { display: flex; align-items: center; border-bottom: 1px solid #262320; }
.u2papply { flex: 1; min-width: 0; text-align: left; border: 0; background: none; color: var(--fg); min-height: 52px; padding: 4px 2px; font: 15px -apple-system, system-ui, sans-serif; display: flex; align-items: center; gap: 12px; }
/* a preset by its film: a small cartridge of its colour, the film and the scanner under the name; the one the photo wears is ticked */
.u2papply > i { flex: none; width: 16px; height: 26px; border-radius: 3px; background: linear-gradient(90deg, rgb(0 0 0 / .4), transparent 30%, transparent 75%, rgb(0 0 0 / .4)), linear-gradient(#d6d1ca, #8d8780) top / 100% 3px no-repeat, linear-gradient(#a7a199, #6d6760) bottom / 100% 3px no-repeat, var(--label); }
.u2papply > span { flex: 1; min-width: 0; } .u2papply b, .u2papply small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2papply b { font-weight: 500; } .u2papply small { font-size: 12.5px; color: var(--muted); }
.u2papply > svg { flex: none; width: 20px; height: 20px; color: var(--accent); } .u2pitem.on b { color: var(--accent); }
.u2papply:active { color: var(--accent); }
.u2pdel { flex: none; width: 44px; height: 44px; border: 0; background: none; color: var(--muted); display: grid; place-items: center; }
.u2pdel svg { width: 19px; height: 19px; }
.u2pempty { color: var(--soft); font-size: 14px; line-height: 1.4; padding: 14px 2px; }
body.u2desk .u2pre { padding-top: 12px; }
/* 58 px a chip and 4 between: Base's six fit a 393 px phone, on a 360 px one the sixth shows half its icon (five that fitted exactly hid
   that there was more) and Trasforma's five fit whole */
.u2tools { display: flex; gap: 4px; overflow-x: auto; padding: 0 12px 8px; scroll-padding: 0 12px; scrollbar-width: none; -webkit-mask: linear-gradient(90deg, transparent, #000 12px, #000 calc(100% - 12px), transparent); }
.u2tools::-webkit-scrollbar { display: none; }
/* as wide as its value needs (the film's name was cut: Ultramax 4…) */
.u2t { flex: none; position: relative; min-width: 58px; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 3px 5px; border: 0; border-radius: 12px; background: none; color: var(--muted); font: 11.5px -apple-system, system-ui, sans-serif; }
.u2t svg { width: 24px; height: 24px; }
.u2t.on { background: #2a2520; color: var(--fg); }
.u2t.mod::after { content: ""; position: absolute; top: 6px; left: calc(50% + 14px); width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
.u2t .v { font: 500 11px/13px -apple-system, system-ui, sans-serif; font-variant-numeric: tabular-nums; letter-spacing: -.02em; color: var(--accent); height: 13px; white-space: nowrap; }
.u2seg { display: flex; margin: 6px 0 0; background: #0f0e0d; border-radius: 11px; padding: 3px; }
.u2seg button { flex: 1; border: 0; background: none; color: var(--muted); padding: 0 2px; min-height: 44px; border-radius: 9px; font: 500 14px -apple-system, system-ui, sans-serif; }
.u2seg button.on { background: #40372d; color: #fff; }
/* Pellicola: a shelf of cartridges (filmRoll). --can: a cartridge's width, --rollh its height, --film how much film the chosen one shows
   (its longest line on one row, and a neighbour still in sight on both sides). Phone: the shelf takes the title's place too (the tool's 110 px: the strip's chip
   names it), the group jumps at its left, two finger-sized buttons */
.u2shelf { display: flex; --can: 44px; --rollh: 80px; --film: 180px; }
.u2jump { flex: none; display: flex; flex-direction: column; gap: 4px; padding-left: 10px; }
.u2jump button { width: 46px; height: 46px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 0;
  border: 0; border-radius: 11px; background: none; color: var(--soft); font: 10.5px -apple-system, system-ui, sans-serif; }
.u2jump svg { width: 18px; height: 18px; } .u2jump button.on { background: #2a2520; color: var(--fg); }
.u2films { position: relative; flex: 1; min-width: 0; display: flex; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none;
  padding: 0 14px; -webkit-mask: linear-gradient(90deg, transparent, #000 14px, #000 calc(100% - 14px), transparent); }
.u2films::-webkit-scrollbar { display: none; }
.u2fset { display: flex; flex: none; } .u2fset { overflow-x: clip; }   /* a film still going back in does not make the shelf longer */
/* on the phone the second group's caption is the line between the two (it moves with the rolls) */
.u2fcap { display: none; } :where(.u2fset + .u2fset) .u2fcap { display: block; width: 1px; margin: 0 8px; background: #3a342e; font-size: 0; }
.u2film { flex: none; display: grid; grid-template: var(--rollh) auto / var(--can) auto; align-items: center; padding: 0 5px; border: 0; background: none;
  color: var(--soft); outline: none; }
/* (the names, --soft as the desktop list's: --muted is too dim where a bright photo shows through the panel) */
/* the cartridge: the label between two metal caps, the spool's knob above; the shading makes it round */
.u2can { position: relative; height: calc(var(--rollh) - 9px); margin-top: 7px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  border-radius: 4px; color: #1a1307; font: 700 16px/1 -apple-system, system-ui, sans-serif; font-variant-numeric: tabular-nums; letter-spacing: -.03em; box-shadow: 0 2px 6px rgb(0 0 0 / .4);
  background: linear-gradient(90deg, rgb(0 0 0 / .42), transparent 24%, rgb(255 255 255 / .3) 36%, transparent 54%, transparent 78%, rgb(0 0 0 / .42)),
    linear-gradient(#d6d1ca, #8d8780) top / 100% 6px no-repeat, linear-gradient(#a7a199, #6d6760) bottom / 100% 6px no-repeat, var(--label); }
.u2can::before { content: ""; position: absolute; top: -6px; width: 14px; height: 6px; border-radius: 2px 2px 0 0; background: linear-gradient(90deg, #5d5851, #cfcac3 40%, #5d5851); }
.u2can small { font-size: 8.5px; font-weight: 600; letter-spacing: .06em; margin-bottom: 1px; }
.u2dx, .u2dots { display: flex; }
.u2dx { margin-top: calc(var(--rollh) * .08); gap: 1px; padding: 1px; background: #1a1307; } .u2dx i { width: 4px; height: 6px; } .u2dx i.m { background: #d6d1ca; }
/* the film: a tongue out of the cartridge, --film of it on the chosen one; its holes are cut through (the photo shows in them). It is all there
   on every roll, cut to the tongue: it comes out by the cut, at the pace the rolls beside it make room (wireFilms), and nothing is laid out */
.u2strip { width: var(--film); margin-right: calc(9px - var(--film)); clip-path: inset(0 calc(var(--film) - 9px) 0 0 round 0 3px 3px 0); height: calc(var(--rollh) - 16px); margin-top: 7px; overflow: hidden; background: linear-gradient(90deg, rgb(0 0 0 / .5), transparent 8px), var(--base);
  transition: clip-path var(--m-standard) var(--m-in);
  --holes: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='9' height='9'%3E%3Cpath fill-rule='evenodd' d='M0 0h9v9H0zM3 3h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z'/%3E%3C/svg%3E");
  -webkit-mask: var(--holes) top left / 9px 9px repeat-x, var(--holes) bottom left / 9px 9px repeat-x, linear-gradient(#000 0 0) center / 100% calc(100% - 18px) no-repeat; }
.u2film[aria-checked="true"] .u2strip { margin-right: 0; clip-path: inset(0 0 0 0 round 0 3px 3px 0); }
.u2info { display: flex; flex-direction: column; justify-content: center; gap: 1px; width: var(--film); height: 100%; padding: 0 8px 0 12px; box-sizing: border-box; text-align: left; white-space: nowrap;
  color: #1a1307; font: 12px/1.2 -apple-system, system-ui, sans-serif; opacity: 0; transition: opacity var(--m-standard); }
.u2film[aria-checked="true"] .u2info { opacity: 1; }
.u2edge { font: 600 10px/1.2 ui-monospace, Menlo, monospace; letter-spacing: -.02em; text-transform: uppercase; }
.u2gr { display: flex; align-items: center; font-size: 11px; }
/* the grain's steps, each dot larger than the last */
.u2dots { align-items: center; gap: 2.5px; margin: 0 6px; } .u2dots i { width: 3px; height: 3px; border-radius: 50%; border: 1px solid #1a1307; box-sizing: border-box; } .u2dots i.m { background: #1a1307; }
.u2dots i:nth-child(2) { width: 4px; height: 4px; } .u2dots i:nth-child(3) { width: 5px; height: 5px; } .u2dots i:nth-child(4) { width: 6px; height: 6px; } .u2dots i:nth-child(5) { width: 7px; height: 7px; }
.u2gr em { margin-left: auto; font-style: normal; font-size: 10px; border: 1px solid; border-radius: 3px; padding: 0 3px; }
.u2fn { grid-column: 1; justify-self: center; margin-top: 2px; white-space: nowrap; font: 11.5px/1.2 -apple-system, system-ui, sans-serif; }
.u2film[aria-checked="true"] .u2fn { color: var(--accent); }
.u2film:focus-visible .u2can { outline: 2px solid var(--accent); outline-offset: 2px; }
body.ui2:not(.u2desk) .u2tool[data-id="stock"] { padding: 0; } body.ui2:not(.u2desk) .u2tool:is([data-id="stock"], [data-id="scan"]) .u2top { display: none; }   /* the strip's chip names them */
@media (prefers-reduced-motion: reduce) { .u2strip, .u2info { transition: none; } }
.u2tr { padding-top: 0; overflow: hidden; } .u2tr > div { margin: 0; padding: 0; }
.u2tr .tilthead { min-height: 44px; } .u2tr .tilthead label { color: var(--fg); font-weight: 600; } .u2tr .tilthead output:is(#tiltOut, #cropOut, #frameOut) { font-family: -apple-system, system-ui, sans-serif; }
/* a 40 px ring in a finger's 44 px, side by side */
.u2tr .icons { gap: 0; margin-right: -2px; } .u2tr .iconbtn { width: 44px; height: 44px; border: 2px solid transparent; box-shadow: inset 0 0 0 1px #4a433b; } .u2tr #cropLock[aria-pressed="true"] { border-color: transparent; box-shadow: inset 0 0 0 1px var(--accent); }
.u2tr #cropFormats, .u2tr #gridFormats { padding: 2px 40px 0; gap: 10px; } .u2tr #cropFormats button, .u2tr #gridFormats button { height: 60px; min-width: 44px; gap: 4px; }
.u2list .crop #cropOut { left: 37%; }   /* midway between the name and its three buttons (centred, they covered it) */
.u2tr .bordo .tilthead { min-height: 26px; } .u2tr :is(#borderRuler, #neroRuler, #filedRuler) { height: 44px; }
/* a colour: a 26 px dot in a finger's 44 px (the rest is its transparent border) */
.u2sws { display: flex; align-items: center; margin-left: -9px; transition: opacity var(--m-quick); } .u2sws.off { opacity: .3; pointer-events: none; }
.u2sws :is(button, .u2pick) { flex: none; width: 44px; height: 44px; border: 9px solid transparent; border-radius: 50%; padding: 0; position: relative; overflow: hidden; background-clip: padding-box !important; box-shadow: inset 0 0 0 1.5px #6b635a; }
.u2sws button.on { outline: 2px solid var(--accent); outline-offset: -6px; }
.u2pick { background: conic-gradient(red, #ff0, lime, cyan, blue, #f0f, red); } .u2pick input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; }
.u2hex { font: 11px ui-monospace, Menlo, monospace; color: var(--muted); }
/* Cornice: the styles, and under them what the chosen one has: limato's width (value and dial) or the holes' colour and intera's
   print. On the phone the strip's chip is its title: that row's height goes to the two rows of buttons */
.u2tr .cornice { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; row-gap: 6px; } .cornice :is(#frameChips, #frameOptsRow) { grid-column: 1 / -1; }
.cornice #frameChips button { flex: 1 1 auto; padding: 0 5px; } .cornice:has(#filedRow[hidden]) #frameOut { display: none; } .cornice #frameOut { font-size: 13px; line-height: 1.2; }
:not(.u2list) > .u2tr .cornice :is(.tilthead, #filedRow) { order: 1; } :not(.u2list) > .u2tr .cornice .tilthead label { display: none; } :not(.u2list) > .u2tr .cornice #frameOut { width: 72px; }
:not(.u2list) > .u2tr .cornice:has(#filedRow[hidden]) .tilthead { display: none; } .u2list .cornice :is(.tilthead, #filedRow) { grid-column: 1 / -1; }
.frameopts:not([hidden]) { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.matrow { display: flex; align-items: center; justify-content: space-between; gap: 6px; } .bordo .u2hex { margin-left: auto; margin-right: 12px; }
.u2menu { -webkit-appearance: none; appearance: none; padding-right: 22px !important; background: linear-gradient(45deg, transparent 50%, var(--muted) 50%) calc(100% - 13px) 50% / 5px 5px no-repeat, linear-gradient(-45deg, transparent 50%, var(--muted) 50%) calc(100% - 8px) 50% / 5px 5px no-repeat, #0f0e0d padding-box !important; }   /* a menu: its arrow */
 .u2menu.on { color: var(--accent); }
#frameNo { flex: none; padding: 0 19px 0 6px !important; } .u2tr #printAll { padding: 0 5px; }
.u2list .frameopts:not([hidden]) { flex-wrap: wrap; justify-content: flex-start; } .u2list #holeSwatches { flex-basis: 100%; } .u2list :is(#frameNo, #printAll) { padding-left: 12px !important; } .u2list #printAll { padding-right: 12px; }   /* the column is narrower than a phone */
#printAll, .u2tr .u2menu { flex: 0 1 auto; min-width: 0; height: 44px; border: solid transparent; border-width: 3px 0; border-radius: 12px; background: #0f0e0d padding-box; color: var(--muted); padding: 0 10px; font: 500 13px/1.1 -apple-system, system-ui, sans-serif; }
#printAll[aria-pressed="true"] { background-color: #40372d; color: #fff; }
.u2nav { display: flex; border-top: 1px solid #ffffff14; padding: 2px 6px max(4px, calc(env(safe-area-inset-bottom) - 16px)); }
body.ui2 #status { display: none; }   /* its messages: pill.js; its numbers: the menu's Log */
/* the crop box's handles over the histogram (4.86: it hid the top handles), Adatta still above */
body.ui2 #cropUI { z-index: 4; } body.ui2 #tools { z-index: 5; }
/* a window under 354 px (an iPhone SE at 320, a folded phone at 344): the header and a slider's row in what there is; the page was 354 px
   wide there, and Esporta, + and the sheets' cross lay past the edge (6.13's fitted) */
@media (max-width: 353px) {
  #u2export span { display: none; } #u2export { width: 44px; padding: 0; justify-content: center; }
  body.ui2:not(.u2desk) .u2row { padding: 2px 8px 0; grid-template-columns: 78px 44px minmax(0, 1fr) 44px auto; column-gap: 6px; }
  .u2row .u2name { font-size: 12.5px; } .u2row .u2val { font-size: 12.5px; }
  .u2ask, .u2row .u2reset { font-size: 12.5px; } .u2tr #cropOut { font-size: 12px; }
}
/* desktop: the column (see DESK) */
body.u2desk { grid-template-columns: minmax(0, 1fr) clamp(320px, 25vw, 380px); grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: "head head" "stage u2"; }
/* Movie: an empty column on the left (46 % of the window: the user's sketch, room for a PiP player), the photo and the panel on the right */
body.u2desk.u2movie { grid-template-columns: minmax(0, 46vw) minmax(0, 1fr) clamp(320px, 25vw, 380px); grid-template-areas: "head head head" ". stage u2"; }
#u2movie { display: none; } body.u2desk #u2movie { display: grid; } body.u2movie #u2movie { color: var(--accent); }
body.u2desk.u2empty:not(.lbon) { grid-template-areas: "head head" "stage stage"; }
/* a phone on its side (SIDE): the photo on the left, the phone's panel in a column on the right, clear of the notch and the corners */
body.u2side { display: grid; grid-template-columns: minmax(0, 1fr) 360px; grid-template-rows: auto minmax(0, 1fr); grid-template-areas: "head head" "stage u2";
  padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
body.u2side header { grid-area: head; height: 44px; } body.u2side #stage { grid-area: stage; }
body.u2side.u2empty { grid-template-areas: "head head" "stage stage"; }
body.ui2.u2side #u2 { grid-area: u2; display: flex; flex-direction: column; min-height: 0; border-top: 0; border-left: 1px solid var(--line); background: var(--card); }
body.u2side .u2slot { flex: 1; height: auto; min-height: 0; } body.u2side .u2page { padding-top: 4px; }
body.u2side .u2sheet:has(#u2full) { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10px; } body.u2side .u2sheet:has(#u2full) > :not(#u2full, #u2ig) { grid-column: 1 / -1; }   /* Esporta's two in a row: the result in sight */
body.u2side .u2sheet { left: 50%; right: auto; width: min(480px, 100%); margin-left: max(-240px, -50vw); }
body.u2desk #u2 { grid-area: u2; display: flex; flex-direction: column; min-height: 0; border-top: 0; border-left: 1px solid var(--line); }
body.u2desk #histo { position: static; flex: none; width: auto; height: 104px; margin: 12px 16px 8px; background: #000; }
body.u2desk .u2nav { order: -1; flex: none; border-top: 0; border-bottom: 1px solid var(--line); padding: 0 6px; }
body.u2desk #histo { order: -2; }
/* five groups since Preset (4.61): icon over the name, as on the phone (side by side they no longer fit the column) */
body.u2desk .u2nav button { gap: 3px; font-size: 12px; padding: 8px 0 7px; min-width: 0; }
body.u2desk .u2nav button svg { width: 18px; height: 18px; }
body.u2desk .u2slot { flex: 1; height: auto; min-height: 0; }
body.u2desk .u2page { overflow-y: auto; padding: 0 0 12px; scrollbar-width: thin; }
body.u2desk .u2list .u2tr { height: auto; overflow: visible; padding: 10px 16px 8px; }
.u2list .u2tool { height: auto; padding: 10px 16px 2px; border-bottom: 1px solid #262320; }
.u2list .u2name { font-size: 13.5px; font-weight: 500; color: var(--soft); } .u2list .u2tool.mod .u2name { color: var(--fg); }
.u2list .u2val { font-size: 13px; } .u2list .u2top { margin-bottom: 0; }
/* desktop: the same row, tighter; Azzera an icon in a column of its own after the value, there when there is something to reset, Auto (Esposizione's) on a line under the name */
.u2list .u2row { padding: 5px 16px; grid-template-columns: 92px minmax(0, 1fr) auto 16px; grid-template-areas: "name track val rst" "auto . . .";
  grid-template-rows: auto; column-gap: 8px; }
.u2list :is(.u2ask, .u2step), .u2list .u2row::before { display: none; } .u2list .u2auto { justify-self: start; width: auto; max-width: none; height: 26px; border-width: 0; margin-bottom: 4px; padding: 0 11px; font-size: 12px; }
.u2list .u2reset { min-height: 0; } .u2list .u2reset span { display: none; } .u2list .u2reset:hover { color: var(--fg); }
.u2list .u2track { height: 30px; --th: 16px; } .u2list .u2zero { top: 8px; height: 14px; }
.u2list .u2track input { height: 30px; cursor: pointer; }
.u2list .u2track input::-webkit-slider-thumb { width: 16px; height: 16px; margin-top: -6px; }
.u2list .u2seg { margin: 8px 0 10px; } .u2list .u2say { margin: 0 2px 10px; }
/* desktop: every stock in sight, six to a row; the chosen one's film lies across the top (its strip, out of its button).
   Cartridges and names follow the column's width (25vw, 320 px at least): there Pro 400H, Phoenix and Sun-kissed just fit side by side */
.u2list .u2shelf { --rollh: 62px; --film: 100%; --can: clamp(39px, 3vw, 44px); } .u2list .u2jump { display: none; }
.u2list .u2films { display: block; padding: 64px 0 6px; margin-top: 4px; overflow: visible; -webkit-mask: none; }
.u2list .u2fset { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); row-gap: 2px; margin: 0; padding: 0; border: 0; }
.u2list .u2fcap { display: block; width: auto; background: none; grid-column: 1 / -1; margin: 6px 0 0; font-size: 11.5px; color: var(--muted); }
.u2list .u2film { justify-content: center; padding: 1px 0 4px; border-radius: 10px; cursor: pointer; } .u2list .u2can small { display: none; }
.u2list .u2can { font-size: 15px; } .u2list .u2fn { font-size: clamp(10px, .75vw, 11.5px); } .u2list .u2film[aria-checked="true"] { background: #2a2520; }
.u2list .u2strip { width: 9px; margin-right: 0; clip-path: none; border-radius: 0 3px 3px 0; transition: none; }
.u2list .u2film[aria-checked="true"] .u2strip { position: absolute; left: 0; top: 0; width: 100%; height: 62px; margin: 0; clip-path: none; border-radius: 3px; }
.u2nav button { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; border: 0; background: none; color: var(--muted); font: 11px -apple-system, system-ui, sans-serif; padding: 5px 0; }
.u2nav button svg { width: 23px; height: 23px; }
.u2nav button.on { color: var(--accent); font-weight: 600; }
.u2modal { position: fixed; inset: 0; z-index: 50; }
/* desktop: a sheet the width of the window for two buttons read as a banner; a card in the middle */
body.u2desk .u2sheet { left: 50%; right: auto; bottom: 50%; width: 440px; margin-left: -220px; border: 1px solid #34302a; border-radius: 18px; padding: 16px 20px 20px; transform: translateY(50%); box-shadow: none; }
body.u2desk .u2hdl { display: none; }
.u2scrim { position: absolute; inset: 0; background: rgba(0,0,0,.55); }
.u2sheet { position: absolute; left: 0; right: 0; bottom: 0; background: #1b1916; border-radius: 18px 18px 0 0; border-top: 1px solid #34302a;
  padding: 8px 16px calc(18px + env(safe-area-inset-bottom)); max-height: 88vh; overflow-y: auto;
  box-shadow: 0 120px 0 #1b1916; }   /* the screen's edge under a sheet that has just become shorter */
.u2grab { touch-action: none; margin: -8px -16px 0; padding: 8px 16px 0; }
.u2hdl { width: 38px; height: 5px; border-radius: 3px; background: #4a443d; margin: 0 auto 10px; }
.u2sheet h2 { font-size: 18px; margin: 0 0 6px; display: flex; align-items: center; }
.u2x { margin: 0 -6px 0 auto; width: 44px; height: 44px; border: 0; background: none; color: var(--soft); display: grid; place-items: center; padding: 0; } .u2x svg { width: 22px; height: 22px; }
.u2sl { padding: 10px 0 8px; border-bottom: 1px solid #2a2622; }
.u2sl .u2top { margin: 0; } .u2sl .u2top span:first-child { font-size: 15px; } .u2sl .u2val { margin-left: auto; }
.u2go { display: flex; align-items: center; gap: 12px; width: 100%; margin-top: 10px; padding: 13px 16px; border-radius: 14px; border: 1px solid #3a342e; background: #24211d; color: var(--fg); text-align: left; font: inherit; }
.u2go svg { width: 26px; height: 26px; flex: none; }
.u2go b { display: block; font-size: 16px; } .u2go i { display: block; font-style: normal; font-size: 13px; opacity: .8; }
.u2gopri { background: var(--accent); border-color: var(--accent); color: #1a1307; }
.u2go:disabled { opacity: .45; } .u2rolling :is(.u2sl, .u2sheet > .u2go) { display: none; } /* a roll at work: only how far it is, and Ferma */
.u2prog { margin-top: 14px; } .u2later { font-size: 13px; color: var(--muted); margin-top: 8px; } .u2st { font-size: 15px; color: var(--fg); margin-bottom: 8px; min-height: 17px; }
.u2bar { height: 8px; border-radius: 4px; background: #2f2a25; overflow: hidden; } .u2bar i { display: block; height: 100%; scale: .03 1; transform-origin: left; background: var(--accent); transition: scale var(--m-large) linear; }
.u2hx { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
body.ui2 button:has(> .u2hx) { position: relative; }
.u2credits { font-size: 11.5px; color: var(--muted); margin: 16px 0 0; }
.u2credits a { color: var(--muted); }
`;
