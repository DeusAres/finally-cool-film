// UI 2 (the default since 4.25; the classic UI: its menu, or ?ui1): on the phone the photo, its film and scanner on one line (filmbands.js), one
// slider at a time and a strip of them all; undo / redo and Esporta in the header, the export options in a sheet. How it looks: skin.js.
// Desktop (DESK, util.js: the CSS's query; user, 2026-11-11: "più friendly nella disposizione"): a right-hand column
// with the histogram on top, the groups as tabs and every tool of the group listed at once (Lightroom-style).
// The strip and one-slider-at-a-time stay for phones and portrait tablets.
// Built over the app's own controls: the classic panes stay in the page (hidden) and remain the one source of truth: UI 2
// sets their values and dispatches their events, reads their labels and their formatted outputs. Prototype: user, 2026-11-03.
import { LEAK_KINDS, nextLeak } from './leak.js';
import { store, DESK, isTyping, num } from './util.js';
import { initPill, exportSays, exportedSays, PILL_CSS } from './pill.js';
import { tipText, bindTip, showTip } from './tips.js';
import { download } from './encoder.js';
import { initMascot } from './mascot.js';
import { tiltRuler, wheelOf } from './ruler.js';
import { MAT_RATIOS } from './mat.js';
import { autoDid } from './scanauto.js';
import { FRAME_MOVIE, FRAME_OPTS, FRAME_STYLES, FRAME_NAMES, NERO_DEFAULT, FILED_DEFAULT } from './filmframe.js';
import { onThumbDoubleTap, WORDS, stepOf } from './sliders.js';
import { loadPresets, savePreset, deletePreset, freeName, putBack } from './presets.js';
import { TOUCH_SLOP_PX } from './viewport.js';
import { allDone, dropDone, dropMade, leftMade } from './catalog.js';
import { zipWriter } from './zip.js';
import { clock, howMany, momentWheel } from './cine.js';
import { MOTION_CSS, enter, leave, swap, pullDown, glow, reflow, reduced } from './motion.js';
import { FILM_DEFAULT, choosesCine, filmCard, filmOf, scannerFor } from './films.js';
import { filmPicker, filmWheel, STOCK_IDS, LOOK_BAR, syncLookBar, BANDS_CSS } from './filmbands.js';
import { SKIN_CSS, TONES, toneChosen, chooseTone, setTone } from './skin.js';

const $ = (id) => document.getElementById(id);

// Groups and their tools (input ids, in order). A tool whose row is in a hidden block (the scanner's own rows) is left out.
const GROUPS = [
  // a video's own (body.movie; app.js movieRows shows their rows): the camera's film, what it went through, the moment on screen. `tab`: a shorter name where
  // the desktop's tabs are six
  { id: 'cine', name: 'Cinepresa', tab: 'Cine', icon: 'cine', tools: ['gauge', 'wear', 'moment'] },
  // Base: the camera and the film (stage boundaries, CLAUDE.md); the scanner's keys (density, colour) are the Scanner's.
  // The film everything else here acts on (stock, 5.0) has a place of its own: the picker (filmbands.js).
  { id: 'base', name: 'Base', icon: 'base', tools: ['ev', 'temp', 'vibrance', 'grain', 'halation'] },
  { id: 'scanner', name: 'Scanner', icon: 'look', tools: ['scan', 'labD', 'nbBright', 'labGrad', 'labHi', 'labLo', 'labSat', 'labBright', 'htLo', 'htHi', 'hypersharp', 'mshift', 'yshift'] },
  { id: 'transform', name: 'Trasforma', icon: 'crop', tools: [] },
  { id: 'effects', name: 'Effetti', icon: 'fx', tools: ['texture', 'clarity', 'sharp', 'ca', 'vignette', 'leak', 'dust'] },
  // Preset (lib/presets.js): the Scanner and Effetti tools saved as a look and applied in one tap
  { id: 'presets', name: 'Preset', icon: 'preset', tools: [] },
];
// What a preset holds: the stock (5.0), the scanner (scan) and every slider of the Scanner and Effetti groups (lib/presets.js says why)
// 4.66 (user 2026-12-06): also Base but Esposizione (light, vividness, grain, halation) and the frame around the picture (Bordo:
// width, colour; Cornice and the Carrier limato's Spessore); Esposizione, Raddrizza, the crop and the turns stay the photo's.
// A slider with no tool of its own, set by a button of the tool it belongs to (sliderPane): alone it does nothing. id of the tool: its id
const PART = { vignette: 'falloff', leak: 'leakDraw' };
export const MAT_IDS = ['frame', 'borderPct', 'borderColor', 'matRatio', 'neroPct', 'filedWidth', 'holeColor', 'frameNo'];
const PRESET_IDS = [...GROUPS.filter((g) => g.id === 'base' || g.id === 'scanner' || g.id === 'effects').flatMap((g) => g.tools)
  .filter((id) => id !== 'scan' && id !== 'ev'), ...Object.values(PART), ...MAT_IDS];
/** The look of a snapshot (or of a preset: the same shape), what a preset saves and Libreria's Copia takes (user 2026-12-06:
 * "copia tutto quello che salverebbe un preset"): { film, scanner, v } with only PRESET_IDS. Never the tilt, the crop or the turn.
 * The stock always: a snapshot without one is Gold 200's (app.js UI2_SNAPSHOT), so is a preset saved before the stocks (5.0),
 * tuned on it. A movie stock's scanner is its own (films.js scannerFor): the photo films' choice waits for the next of them. */
export const lookOf = (s) => ({ film: s.film || FILM_DEFAULT, ...(choosesCine(s.film) ? { cineScan: s.cineScan ?? 'none' } : s.scanner ? { scanner: s.scanner } : {}),
  v: Object.fromEntries(PRESET_IDS.map((id) => [id, s.v?.[id]]).filter(([, v]) => v !== undefined)) });
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Short names for the strip (the full label, from the row, is the big slider's title).
const SCANS = ['scanNone', 'scanFrontier', 'scanNoritsu', 'scanPrint', 'scanSlide'];
/** Those the stock in hand can be read with: the page hides the others (app.js showScanner). */
const scans = () => SCANS.filter((b) => $(b) && !$(b).hidden);
const SHORT = { tilt: 'Raddriz.', gauge: 'Formato', wear: 'Usura', moment: 'Punto', stock: 'Pellicola', scan: 'Scanner', ev: 'Esposiz.', labD: 'Densità', nbBright: 'Luminos.', temp: 'Temp.', mshift: 'Magenta', yshift: 'Giallo', vibrance: 'Vividezza',
  grain: 'Grana', labGrad: 'Gradaz.', labHi: 'Luci', labLo: 'Ombre', labSat: 'Saturaz.', labBright: 'Bright', htLo: 'HT ombre',
  htHi: 'HT luci', hypersharp: 'Hyper Sh.', halation: 'Halation', texture: 'Texture', clarity: 'Chiarezza', sharp: 'Nitidezza',
  ca: 'Aberraz.', vignette: 'Vignett.', leak: 'Light leak', dust: 'Polvere' };
// and on the sheet of all the controls, where a full label does not fit its cell
const CELL = { labD: 'Densità', labBright: 'Bright', nbBright: 'Luminosità', temp: 'Temperatura', htLo: 'HT ombre', htHi: 'HT luci', hypersharp: 'Hyper Sh.', mshift: 'Magenta', yshift: 'Giallo', ca: 'Aberrazione', moment: 'Punto' };
const I = {
  base: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  look: '<rect x="3" y="8" width="18" height="10" rx="2"/><path d="M6 13h12M8 5h8"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M2 6h14a2 2 0 0 1 2 2v14"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  fx: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  preset: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
  save: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  paste: '<path d="M9 5H6.500a1.5 1.5 0 0 0-1.5 1.5v12A1.5 1.5 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500v-12A1.500 1.500 0 0 0 17.500 5H15"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 13.500l2.300 2.300L15.500 11.500"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  ev: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  dens: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5z" fill="currentColor"/>',
  temp: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/>',
  cold: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  warm: '<path d="M12 3c.6 3.4 5.5 5.6 5.5 10.6A5.5 5.5 0 0 1 12 21a5.5 5.5 0 0 1-5.5-6.3c.2-1.9 1.2-3 2-3.9.4 1.3 1 2 1.9 2.3C10 9.6 10.3 5.800 12 3z"/>',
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
  leak: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M12.5 4.5h4c-1.3 3 1 5-.2 8-.8 2.6.3 5 .2 7h-4c.8-3-.7-5 .1-8 .5-2.5-.6-4.5-.1-7z" fill="currentColor" stroke="none"/>',
  dust: '<path d="M4 15c3-7 6 3 9-3s4-6 7-4"/><circle cx="7" cy="6" r="1.1" fill="currentColor"/><circle cx="17" cy="16" r="1.3" fill="currentColor"/><circle cx="10" cy="19" r=".8" fill="currentColor"/>',
  level: '<path d="M3 12h18"/><path d="M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  // a film strip: the frame and its sprocket holes (Cornice)
  frame: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="7" y="8" width="10" height="8" rx="1"/><path d="M6 6h1M10.5 6h1M15 6h1M6 18h1M10.5 18h1M15 18h1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  halfdisc: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  movie: '<rect x="2.5" y="4.5" width="19" height="14" rx="2"/><rect x="4.5" y="6.5" width="7" height="5" rx="1"/><path d="M9 21h6"/>',
  // Cinepresa's: the camera with its two reels; a strip of movie film, its holes on one side; a scratch, a hair and specks on a frame; one frame among the others
  cine: '<rect x="2.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M15.5 13.8l6-2.8v8.5l-6-2.8"/><circle cx="6" cy="6.3" r="2.8"/><circle cx="12.6" cy="7" r="2.1"/>',
  gauge: '<path d="M4.5 2.5h15v19h-15zM9.5 2.5v19M9.5 8.8h10M9.5 15.2h10"/><path d="M7 5.6v.1M7 12v.1M7 18.4v.1"/>',
  wear: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M15.5 4.5c-.7 3 .8 5 0 8s.5 5-.1 7M6 15.8c1.3-1.4 2.2.7 3.9-.8"/><circle cx="8" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.5" cy="11.5" r=".9" fill="currentColor" stroke="none"/>',
  moment: '<rect x="7.5" y="4" width="9" height="16" rx="1.5"/><path d="M4 7v10M20 7v10"/>',
  sheet: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  minus: '<path d="M6 12h12"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>',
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
/** One step back or on of slider `id`: its sign and its words. Temperatura's are cold and warm: warmer light is fewer kelvin, and a + that took them away read as wrong. */
export const stepSays = (id, d) => (id === 'temp' ? (d < 0 ? ['cold', 'più fredda'] : ['warm', 'più calda']) : d < 0 ? ['minus', 'un passo indietro'] : ['save', 'un passo avanti']);
const ICON = { gauge: 'gauge', wear: 'wear', moment: 'moment', scan: 'look', ev: 'ev', labD: 'dens', nbBright: 'dens', temp: 'temp', mshift: 'tint', yshift: 'tint', vibrance: 'drop', grain: 'grain',
  labGrad: 'curve', labHi: 'hi', labLo: 'lo', labSat: 'sat', labBright: 'ev', htLo: 'lo', htHi: 'hi', hypersharp: 'sharp',
  halation: 'glow', texture: 'weave', clarity: 'gem', sharp: 'sharp', ca: 'fringe', vignette: 'corners', leak: 'leak', dust: 'dust' };
const LEAK_ON = 0.6;   // Light leak's button with none on turns it on at this amount: the strength of the middle of the 20 real ones (leak.js)
// Vignettatura's button: how its corners darken (falloff), three places of a slider that did nothing with no vignette on (6.21). A value in
// between (an older photo or preset) keeps it and reads as the nearest.
const EDGES = [[0, 'Morbida'], [0.5, 'Media'], [1, 'Netta']];
export const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
/** On a video's cell of a contact sheet (the roll's, the desktop's): the camera and, once known, how long it is (`seconds`). */
export const movieTag = (seconds) => `<span class="u2mv">${svg('cine')}<b>${seconds ? clock(seconds) : ''}</b></span>`;

// Bordo (Trasforma since 4.35, user: a ruler with ticks and a preview; it was in the export sheet): 0..10 % of the long side
// (#borderPct: its max and step), ticks every BORDER_TICK %, a number every 1 %, BORDER_PX px per 1 % (10 px per tick);
// swatches; the app reads #borderPct / #borderColor (app.js). The Cornice (filmframe.js) sits next to it: #frame.
const FILED_TICK = 0.05, FILED_BIG = 0.5, FILED_PX = 150;
const NERO_TICK = 0.25, NERO_BIG = 0.5, NERO_PX = 110;   // the Bordo nero's (6.24): 0.25-3 %
const BORDER_TICK = 0.25, BORDER_PX = 40, SWATCHES = ['#ffffff', '#f3ead8', '#d9d4cc', '#111111'];
// the holes' colour (intera, perforata; 5.6): the scanner's black (filmframe.js HOLE, the default) or the Bordo's light ones
const HOLE_SWATCHES = ['#030304', ...SWATCHES.slice(0, 3)];

// the Cornice's one-word names, on its buttons (one line: the Spessore dial fits under them in the tool's height) and in the strip
// (the full ones were cut there); filmframe.js FRAME_NAMES are the full ones, for a screen reader
const FRAME_SHORT = { none: 'Nessuna', nero: 'Nero', limato: 'Limato', grezzo: 'Grezzo', intera: 'Intera', perforata: 'Perforata' };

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
const SCROLLERS = '.u2tools, .u2bands, .u2plist, #cropFormats, #gridFormats';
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
  document.head.insertAdjacentHTML('beforeend', `<style>${MOTION_CSS}${CSS}${PILL_CSS}${BANDS_CSS}${SKIN_CSS}</style>`);
  const controls = $('controls');
  let open = null;  // the sheet on screen (sheet, close)
  let job = null;   // the export running, or just done and still to be saved (see the export sheet)
  // header: open / menu, undo, redo, Esporta
  const ib = (id, icon, label, extra = '') => `<button class="u2ib" id="${id}" aria-label="${label}" title="${label}"${extra}>${svg(icon)}</button>`;
  document.querySelector('header').insertAdjacentHTML('beforeend', `<div class="u2rec" id="u2rec">${LOOK_BAR}</div><div class="u2head">
    ${ib('u2back', 'sheet', 'Il rullino')}<span id="u2count"></span>${ib('u2menu', 'more', 'Altro', ' aria-haspopup="dialog"')}
    <div class="u2seg" id="u2light" role="radiogroup" aria-label="Fondo della foto"><button role="radio" data-tone="white">Fondo chiaro</button><button role="radio" data-tone="dark">Scuro</button></div>
    ${ib('u2undo', 'undo', 'Annulla')}${ib('u2redo', 'redo', 'Ripeti')}
    <button class="u2ib u2pri" id="u2export" aria-label="Esporta" aria-haspopup="dialog">${svg('share')}<span>Esporta</span></button></div><div class="u2pkbar"></div>`);
  // the panel: the film and scanner on the photo, the tool in hand, every tool in a strip (phone) or the groups as tabs (desktop); fine
  // adjustment's own two buttons; the picker, in place of them all
  controls.insertAdjacentHTML('beforebegin', `<div id="u2">
    <div class="u2lb">${ib('u2prev', 'left', 'Foto prima')}<button class="u2look" id="u2look" aria-haspopup="true"><span></span>${svg('down')}</button>${ib('u2next', 'right', 'Foto dopo')}</div>
    <div class="u2slot" id="u2slot"></div>
    <div class="u2dock"><div class="u2tools" role="toolbar" aria-label="Strumenti"></div><button id="u2all">${svg('menu')}<span>Tutti</span></button></div>
    <div class="u2finebar"><button class="u2sec" id="u2finehist">${svg('histo')}<span>Istogramma</span></button><button class="u2sec" id="u2forall">Usa per tutte</button></div>
    <button class="u2sec" id="u2forlook" hidden>Usa queste correzioni per tutte</button>
    <div id="u2pk"></div>
    <nav class="u2nav" aria-label="Strumenti">${GROUPS.map((g) => `<button data-g="${g.id}">${svg(g.icon)}<span>${g.tab ?? g.name}</span></button>`).join('')}</nav></div>`);
  const its = (photo, video) => (api.movie() ? video : photo);   // the words for the photo, or the video, on screen
  const slot = $('u2slot');
  // the status line (render times, messages) stays in the page, unseen, as the app's own (the checks read it); its messages are the
  // pill's (pill.js), its numbers the menu's Log
  const st = $('status'), u2 = $('u2');
  const pill = initPill(document.body, st, (t) => (/^(Decodifica|Esporto)/.test(t) && document.body.classList.contains('lblib')) || (/^(Esport|Export )/.test(t) && !!open) || (!!job?.many && job.running));
  // the histogram: on top of the column (desktop), over the photo's top left corner (phone, where it was asked for)
  const place = () => {
    if (DESK.matches) u2.prepend($('histo')); else $('stage').append($('histo'));
    document.body.classList.toggle('u2desk', DESK.matches);
    document.body.classList.toggle('u2side', SIDE.matches);
    (DESK.matches ? $('u2pk') : document.querySelector('header')).prepend(document.querySelector('.u2pkbar'));   // the picker's tabs: in its card, or in the header's place
  };
  place();
  for (const q of [DESK, SIDE]) q.addEventListener('change', () => { closePicker(); fine(false); place(); draw(false); });
  // before the first photo there is nothing to edit: the panel, undo and Esporta stay away and the stage is the welcome (#empty:
  // the shelf of films and Scegli foto). The app shows #tools with the photo (app.js showPreview).
  const tools = $('tools'), empty = $('empty');
  const syncEmpty = () => {
    const on = tools.hidden, was = document.body.classList.contains('u2empty');
    document.body.classList.toggle('u2empty', on); syncTone();
    if (!was || on) return;
    draw(false);   // the film chosen on the welcome is on its chip from the first moment
    $('fit').click();   // the photo was fitted to a stage without the panel
    if (!DESK.matches && !SIDE.matches) enter(u2, { from: 'bottom' });
  };
  new MutationObserver(syncEmpty).observe(tools, { attributes: true, attributeFilter: ['hidden'] });
  const syncExport = () => { $('u2export').disabled = $('export').disabled && !job?.running; };
  new MutationObserver(syncExport).observe($('export'), { attributes: true, attributeFilter: ['disabled'] });
  // Movie (desktop; user, 2026-11-11): the photo and the column move to the right, the left of the window stays empty for
  // picture-in-picture windows (a film playing while editing). The photo refits on its own (app.js observes #stage's size).
  const movie = (on) => { document.body.classList.toggle('u2movie', on); store.set('fcf_movie', on ? '1' : '0'); };
  movie(store.get('fcf_movie') === '1');
  // The ground the opened photo is judged on (user 2026-12-08): light, dark or grey, the panels with it (skin.js). The desktop's header has the
  // first two (drawing D2), the ··· menu all three. The welcome is always light: there is no photo to judge.
  function syncTone() { setTone(tools.hidden || onSheet() || (picking() && !DESK.matches) ? 'white' : toneChosen()); }
  const tone = (id) => { chooseTone(id); syncTone(); syncLight(); };
  const syncLight = () => { for (const b of $('u2light').children) { const on = b.dataset.tone === toneChosen(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); b.onclick = () => tone(b.dataset.tone); } };
  syncTone(); syncLight();

  // --- the histogram, on the phone once asked for (the ⋯ menu; Regolazione fine), until it is turned off; A/B (desktop), Adatta with the zoom beside it
  const histoOn = () => document.body.classList.contains('u2histo');
  const histogram = (on) => { document.body.classList.toggle('u2histo', on); store.set('fcf_histo', on ? '1' : null); $('u2finehist').setAttribute('aria-pressed', String(on)); };
  histogram(store.get('fcf_histo') === '1');
  $('u2forlook').onclick = () => { flush(); api.library().useForAll(); };
  $('u2forall').onclick = () => { flush(); roll.forAll([sel[group], ...(PART[sel[group]] ? [PART[sel[group]]] : [])]); haptic(); };
  $('u2finehist').onclick = () => { histogram(!histoOn()); haptic(); };
  $('fit').append($('zoomLabel'));
  const cmp = $('compare'), hold = (on) => cmp.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup'));   // A/B's own press (app.js)
  cmp.title = 'Originale: tieni premuto (tasto O)';
  const press = (e) => e.key === ' ' || e.key === 'Enter';
  cmp.onkeydown = (e) => { if (press(e)) { e.preventDefault(); if (!e.repeat) hold(true); } };
  cmp.onkeyup = (e) => { if (press(e)) hold(false); };
  cmp.addEventListener('blur', () => hold(false));
  $('fit').onkeydown = (e) => { if (press(e)) { e.preventDefault(); $('fit').click(); } };
  // a still finger (or the mouse's button) on the photo: the original, until it lifts (HOLD_MS: longer than a tap of the double tap, shorter than iOS's own
  // long press; a choice). One that moves pans, a second one zooms: neither starts it.
  const HOLD_MS = 350;
  let holdTimer = 0, holding = null;
  const endHold = () => { clearTimeout(holdTimer); if (holding?.on) hold(false); holding = null; };
  $('stage').addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button > 0) { endHold(); return; }
    if (tools.hidden || e.target.closest('.overlay, #u2mascot, #u2pill, #empty') || editsCrop()) return;
    endHold();
    holding = { x: e.clientX, y: e.clientY, on: false };
    holdTimer = setTimeout(() => { holding.on = true; hold(true); haptic(); }, HOLD_MS);
  });
  $('stage').addEventListener('pointermove', (e) => { if (holding && !holding.on && Math.hypot(e.clientX - holding.x, e.clientY - holding.y) > TOUCH_SLOP_PX) endHold(); });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, endHold);
  // the window left with O or the photo held (another app, a tab): the release never comes here
  const letGo = () => { endHold(); hold(false); };
  addEventListener('blur', letGo); document.addEventListener('visibilitychange', letGo);

  // --- undo / redo: a snapshot after every finished edit (slider release, a tap)
  let hist = [api.snapshot()], at = 0;
  let roll = null;   // rollview.js, once started
  let half = false, missed = false;   // half: a state is being put back (the controls are between two states); missed: an edit made meanwhile
  const syncUndo = () => { $('u2undo').disabled = at === 0; $('u2redo').disabled = at === hist.length - 1; };
  const commit = () => {
    if (half) { missed = true; return; }
    const s = api.snapshot();
    if (JSON.stringify(s) === JSON.stringify(hist[at])) return;
    const was = hist[at];
    hist = hist.slice(0, at + 1); hist.push(s); at = hist.length - 1; syncUndo(); moved();
    roll?.step(was, s, false);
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
  /** Slider `id` is let go: its undo step by `take` (commit, commitSoon). Punto's once its frame is there, with the exposure that one asks for (app.js edit). */
  const settled = (id, take) => { $(id).dispatchEvent(new Event('change', { bubbles: true })); if (id !== 'moment') take(); };
  // Undo / redo: taps that come while a state is still being put back add up (`want`) into the next one. An edit still landing (a turn
  // waiting for a render) lands first and is the step undone. `era`: the photo's history; another photo's leaves this one's walk behind.
  let want = 0, walking = false, era = 0;
  async function go(d) {
    if (document.body.classList.contains('u2opening')) return;   // the steps here are the photo's that is leaving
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
        const was = hist[at];
        at = n; syncUndo();
        half = true; missed = false;
        await api.restore(hist[at]);
        if (my !== era) return;
        half = false;
        roll?.step(was, hist[at], true);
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
    if (picking()) picked0 = hist[at];   // another of the roll's, from the picker
    syncUndo(); moved(); draw(false);
  }
  $('u2undo').onclick = () => go(-1);
  $('u2redo').onclick = () => go(1);
  syncUndo();
  // keys: Cmd / Ctrl+Z, with Shift the other way; O held: the original. Not while typing, nor behind a sheet.
  const typing = (e) => isTyping(e.target) || open || tools.hidden || document.body.classList.contains('lblib');
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { close(); return; }
    if (e.key === 'Escape' && picking()) { closePicker(); return; }
    if (typing(e)) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); go(e.shiftKey ? 1 : -1); }
    else if (e.key.toLowerCase() === 'o' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) hold(true);
  });
  addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'o') hold(false); });

  // --- tools
  const rowOf = (id) => $(id)?.closest('.row');
  const visible = (id) => { if (id === 'scan') return !!$(SCANS[0]); if (id === 'stock') return true; const r = rowOf(id); return r && !r.hidden && !r.closest('#labRows[hidden],#neutralRows[hidden],#frontierRows[hidden]'); };
  const NAMED = { dust: SHORT.dust, borderPct: 'Bordo' };   // the classic pane calls the first Quantità, under a title Polvere
  const labelOf = (id) => (id in NAMED ? NAMED[id] : rowOf(id).querySelector('label').textContent.trim());
  const valueOf = (id) => (id === 'borderPct' ? $('borderOut') : $(id).nextElementSibling)?.textContent ?? '';
  const sayOf = (id, v) => (id === 'borderPct' ? `${num(v)}${v ? '%' : ''}` : api.format(id, v));
  const baseOf = (id) => (id === 'borderPct' ? +$(id).defaultValue : api.baseOf(id));
  const modified = (id) => id !== 'scan' && (Math.abs(+$(id).value - baseOf(id)) > 1e-9 || (id in PART && modified(PART[id])));
  const edgeAt = () => Math.round(+$('falloff').value * (EDGES.length - 1));
  let group = 'base', sel = { cine: 'gauge', base: 'ev', scanner: 'scan', transform: 'tilt', effects: 'texture' };

  function toolsOf(g) { return GROUPS.find((x) => x.id === g).tools.filter(visible); }
  // the phone's strip: every slider and Trasforma's five, in the order a photo is worked on; the scanner itself is the picker's
  const TR_NAMES = { grid: 'Griglia', tilt: 'Raddrizza', crop: 'Ritaglia', border: 'Bordo', frame: 'Cornice' }, TR_ICON = { grid: 'grid', tilt: 'level', crop: 'crop', border: 'photo', frame: 'frame' };
  const trValue = { grid: () => $('gridOut').textContent, tilt: () => $('tiltOut').textContent, crop: () => $('cropOut').textContent, border: () => matName(), frame: () => FRAME_SHORT[FRAME_STYLES[+$('frame').value]] };
  const trModified = { grid: () => $('gridOut').textContent !== 'Terzi', tilt: () => +$('tilt').value !== 0, crop: () => api.cropMoved(), border: () => modified('borderPct') || $('matRatio').value !== '0', frame: () => +$('frame').value > 0 };
  const trTools = () => Object.keys(TR_NAMES);
  const inHand = () => [...toolsOf('cine'), ...toolsOf('base'), ...trTools(), ...toolsOf('scanner').filter((id) => id !== 'scan'), ...toolsOf('effects')];
  const groupOf = (t) => (t in TR_NAMES ? 'transform' : GROUPS.find((g) => g.tools.includes(t)).id);
  const isMod = (t) => (t in TR_NAMES ? trModified[t]() : modified(t));
  const says = (t) => (t in TR_NAMES ? trValue[t]() : valueOf(t));
  const dock = u2.querySelector('.u2dock .u2tools'), STRIP_N = 5;   // five to a turn of the strip, beside Tutti (skin.js)
  /** The strip and the film's line as things are now; the tool in hand in sight. */
  function syncDock() {
    $('u2look').querySelector('span').textContent = `${filmOf($('stock').value).short} · ${scannerNow() === 'none' ? 'senza scanner' : SCANNER_NAME[scannerNow()]}`;
    $('u2look').setAttribute('aria-label', `Pellicola e scanner: ${$('u2look').querySelector('span').textContent}. Tocca per cambiare`);
    syncLookBar($('u2rec'), $('stock').value, SCANNER_NAME[scannerNow()]);
    if (DESK.matches) return;
    const ids = inHand();
    if ([...dock.children].map((b) => b.dataset.t).join() !== ids.join()) {
      dock.innerHTML = ids.map((t) => `<button class="u2t" data-t="${t}">${svg(ICON[t] || TR_ICON[t] || 'base')}<span>${SHORT[t] || TR_NAMES[t] || labelOf(t)}</span><span class="v"></span></button>`).join('');
      for (const b of dock.children) b.onclick = () => pickTool(b.dataset.t);
    }
    for (const b of dock.children) {
      const t = b.dataset.t, on = t === sel[group], mod = isMod(t);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('mod', mod); b.querySelector('.v').textContent = mod ? says(t) : '';
    }
  }
  /** The strip turns to the five the tool in hand is among; as far on as it takes to see it whole, where enlarged text made them wider than the strip. */
  const showChip = (smooth) => {
    const chips = [...dock.children], i = chips.findIndex((b) => b.classList.contains('on'));
    if (i < 0) return;
    const x0 = chips[0].getBoundingClientRect().left, turn = chips[Math.floor(i / STRIP_N) * STRIP_N].getBoundingClientRect().left - x0, end = chips[i].getBoundingClientRect().right - x0;
    dock.scrollTo({ left: Math.max(turn, end - dock.clientWidth), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
  };
  /** Another tool in hand (phone). */
  function pickTool(t) {
    const g = groupOf(t), ids = inHand(), dir = Math.sign(ids.indexOf(t) - ids.indexOf(sel[group]));
    if (g === group && sel[g] === t) return;
    if (group === 'transform') parkAll();
    if (g !== group) api.openTab(g === 'transform' ? 'transform' : 'film');
    group = g; sel[g] = t; haptic(); syncCrop(); draw(true, dir); showChip(true);
  }
  /** Fine adjustment: the tool in hand with its value large and its scale the panel's width, in the same room (skin.js .u2fine). */
  function fine(on) {
    if (document.body.classList.contains('u2fine') === on) return;
    document.body.classList.toggle('u2fine', on);
    enter(slot, { from: on ? 'bottom' : 'top', by: 14 });
    if (!on) showChip(false);
  }
  /** What the scanner's Auto did to this photo. */
  function scanSaid() {
    if (api.scanAuto.keys.every((id) => +$(id).value === 0)) return `${its('Questa foto', 'Questo video')} era già a posto: Auto non ha toccato niente.`;
    const did = autoDid(api.scanAuto.moved());
    return `Su ${its('questa foto', 'questo video')} ho ${did.length ? did.join(', ').replace(/, ([^,]*)$/, ' e $1') : 'dato un ritocco leggero'}.`;
  }
  /** The scanner's Auto, on or off; what it did is written beside it. */
  function scanAuto() {
    haptic(); pill.developing();
    api.scanAuto.toggle();
  }
  const canvases = {};   // phone: each wheel's canvas, kept: a pane is written anew at every edit
  function sliderPane(id) {
    if (id === 'scan') {
      const on = (b) => $(b).getAttribute('aria-checked') === 'true', cur = scans().find(on);
      if (scans().length < 2) return `<div class="u2tool" data-id="scan"><div class="u2top"><span class="u2name">${SCANNER_NAME[scannerNow()]}</span></div><div class="u2sayrow"><p class="u2say">${tipText(cur) || ''}</p></div></div>`;   // a slide: nothing to choose
      return `<div class="u2tool" data-id="scan"><div class="u2top"><span class="u2name">Scanner</span></div>
      <div class="u2seg" role="radiogroup" aria-label="Scanner">${scans().map((b) => `<button role="radio" aria-checked="${on(b)}" data-scan="${b}" class="${on(b) ? 'on' : ''}">${$(b).textContent.trim()}</button>`).join('')}</div>
      <div class="u2sayrow"><button class="u2sauto" aria-pressed="${api.scanAuto.on()}"${labNow() ? '' : ' disabled'}>Auto</button><p class="u2say">${api.scanAuto.applied() && labNow() ? scanSaid() : tipText(cur) || ''}</p></div></div>`;
    }
    const el = $(id), name = labelOf(id);
    // the tool's own button, between the steps
    const own = id === 'ev' && $('auto') ? '<button class="u2auto">Auto</button>' : id === 'vignette' ? '<button class="u2auto"><span></span></button>'
      : id === 'leak' ? '<button class="u2auto"><span></span></button>' : id === 'dust' ? '<button class="u2auto" aria-label="Mescola la polvere"><span>Mescola</span></button>' : '';
    // name, value and Azzera on a line, the scale under it between one step back and one on (skin.js .u2row); the desktop's: name | slider | value
    return `<div class="u2tool u2row${GROUPS.some((g) => sel[g.id] === id) ? ' act' : ''}" data-id="${id}"><button class="u2fback" aria-label="Torna agli strumenti">${svg('left')}</button><span class="u2name">${name}</span>
      <div class="u2track">${DESK.matches ? '' : '<div class="u2dial" aria-hidden="true"></div>'}<span class="u2fill"></span><span class="u2zero"></span><input type="range" class="u2range" min="${el.min}" max="${el.max}" step="${stepOf(el)}" value="${el.value}" aria-label="${name}" aria-valuetext="${valueOf(id)}"></div>
      <span class="u2val" role="button" tabindex="0" title="Regolazione fine">${valueOf(id)}</span>
      <div class="u2acts"><button class="u2ask" aria-label="Cosa fa ${name}">${svg('info')}<span aria-hidden="true">${name}</span></button>
        <button class="u2step" data-step="-1" aria-label="${name}: ${stepSays(id, -1)[1]}">${svg(stepSays(id, -1)[0])}</button>${own}<button class="u2step" data-step="1" aria-label="${name}: ${stepSays(id, 1)[1]}">${svg(stepSays(id, 1)[0])}</button>
        <button class="u2reset" aria-label="Azzera ${name}" title="Azzera"${modified(id) ? '' : ' disabled'}>${svg('reset')}<span>Azzera</span></button></div></div>`;
  }
  const SCAN_KIND = { scanNone: 'none', scanFrontier: 'frontier', scanNoritsu: 'noritsu', scanPrint: 'print', scanSlide: 'slide' };
  const SCANNER_NAME = { none: 'Nessuno', frontier: 'Frontier', noritsu: 'Noritsu', print: 'Cinema', slide: 'Proiettore' };
  const labNow = () => ['frontier', 'noritsu'].includes(scannerNow());   // Auto turns a lab's keys: the others have none
  const scannerNow = () => SCAN_KIND[SCANS.find((b) => $(b)?.getAttribute('aria-checked') === 'true')] || 'none';
  /** The photo has preset `p`'s look now. */
  function wears(p) {
    const now = lookOf(api.snapshot()), look = lookOf(p);
    return look.film === now.film && look.cineScan === now.cineScan && (!look.scanner || look.scanner === now.scanner) && Object.entries(look.v).every(([id, v]) => String(now.v[id]) === String(v));
  }
  /** The look `look` (lookOf) on the photo in hand. `auto`: the scanner's Auto looks for this photo's own keys. */
  async function wear(look, auto = false) {
    haptic(); pill.developing();
    await api.landed();   // a turn on its way is part of the state the look is laid on
    const snap = api.snapshot(), my = era;
    await api.restore({ ...snap, film: look.film, scanner: look.scanner || snap.scanner, cineScan: look.cineScan, v: { ...snap.v, ev: api.evFor(look.film), ...look.v } });
    if (auto && my === era) await api.scanAuto.find();
    if (my === era) commit();
  }
  // Copia / Incolla (user, 2026-12-30), the look a preset would save, from one photo to another, also of another roll: { look, auto: its scanner's keys were Auto's, from }
  let clip = null;
  try { clip = JSON.parse(store.get('fcf_clip')); } catch { /* nothing copied */ }
  function copy() {
    flush(); haptic();
    const look = lookOf(half ? hist[at] : api.snapshot()), auto = labNow() && api.scanAuto.applied();
    clip = { look, auto, from: [roll?.name(), filmOf(look.film).short, SCANNER_NAME[scannerNow()]].filter(Boolean).join(' · ') };
    store.set('fcf_clip', JSON.stringify(clip));
    pill.note(`Copiate le impostazioni${roll?.name() ? ` di ${roll.name()}` : ''}`);
  }
  const autoClip = () => clip.auto && api.scanAuto.on();
  async function paste() {
    if (!clip) return;
    if (wears(clip.look)) { pill.note(`Le ha già ${its('questa foto', 'questo video')}`); return; }
    const was = hist[at]; await wear(clip.look, autoClip()); draw(false);
    if (hist[at] === was) return;
    if (roll?.count() > 1) roll.offer(was, hist[at]); else pill.note('Impostazioni incollate', { action: 'Annulla', run: () => go(-1) });
  }
  async function pasteAll() {
    const my = era, was = hist[at];
    if (!wears(clip.look)) { await wear(clip.look, autoClip()); draw(false); }
    if (my !== era) return;
    const back = roll.wearAll(clip.look, autoClip()), here = hist[at] !== was;
    pill.note('Impostazioni incollate su tutte', { action: 'Annulla', run: () => { back(); if (here) go(-1); } });
  }
  function presetsPane() {
    const list = loadPresets();
    return `<div class="u2pre"><div class="u2pnew"><input type="text" class="u2pname" placeholder="Nome del preset" maxlength="40" enterkeyhint="done" aria-label="Nome del preset">
      <button class="u2psave">Salva questo look</button></div>
      <div class="u2plist">${list.length ? list.map((p, i) => {
    const film = filmCard(p.film), on = wears(p), scan = SCANNER_NAME[scannerFor(p.film, p.scanner, p.cineScan)];
    return `<div class="u2pitem${on ? ' on' : ''}" style="--label:${film.label}"><button class="u2papply" data-i="${i}" aria-pressed="${on}"><span><b>${esc(p.name)}</b><small>${esc(filmOf(p.film).short)}${scan ? ` · ${scan}` : ''}</small></span>${on ? svg('check') : ''}</button>
        <button class="u2pdel" data-i="${i}" aria-label="Elimina ${esc(p.name)}">${svg('trash')}</button></div>`;
  }).join('')
        : '<div class="u2pempty">Un preset è un look da riusare: pellicola, scanner, effetti, bordo e cornice. Regola, dai un nome e salva.</div>'}</div></div>`;
  }
  /** Tool `id` of the phone's Trasforma: Bordo's width is a scale like the others, its colour and format under it. */
  const trPane = (t) => `${t === 'border' ? sliderPane('borderPct') : ''}<div class="u2tool u2tr" data-tr="${t}"></div>`;
  function body(g) {
    if (g === 'presets') return presetsPane();
    if (g === 'transform') {
      if (DESK.matches) return `<div class="u2list">${Object.keys(TR).map((t) => `<div class="u2tool u2tr" data-tr="${t}"></div>`).join('')}</div>`;
      return trPane(sel.transform);
    }
    const ids = toolsOf(g);
    return DESK.matches ? `<div class="u2list">${ids.map(sliderPane).join('')}</div>` : sliderPane(sel[g]);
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
  // u2trans: on the phone the A/B chip, the mascot and the histogram leave the crop box's handles alone; with the picker up it is the photo again
  const onSheet = () => document.body.classList.contains('u2roll');
  const transforming = () => group === 'transform' && !picking() && !onSheet();
  const editsCrop = () => transforming() && CROP_EDIT.includes(sel.transform);
  const MATTED = ['border', 'frame'];
  const syncCrop = () => {
    document.body.classList.toggle('u2trans', transforming());
    const matted = MATTED.includes(sel.transform);   // Bordo and Cornice are about the outside: nothing drawn over the photo (E6, E7)
    document.body.classList.toggle('u2matted', transforming() && matted);
    api.cropGrid(transforming() && (DESK.matches || !matted)); api.cropEditing(editsCrop());
  };

  // Preset: save the current Scanner + Effetti tools under the typed name; a tap on a name applies it (one undo step),
  // the bin deletes it
  function wirePresets(pg) {
    const name = pg.querySelector('.u2pname');
    const save = () => {
      const snap = api.snapshot();
      const nm = name.value.trim() || freeName('Preset'), i = loadPresets().findIndex((p) => p.name === nm), was = loadPresets()[i];
      const kept = savePreset({ name: nm, ...lookOf(snap) });
      haptic();
      if (kept) { name.value = ''; redrawPresets(); }   // else the name typed stays
      if (kept && was) pill.note(`Preset «${nm}» sostituito`, { action: 'Annulla', run: () => { deletePreset(nm); putBack(was, i); redrawPresets(); } });
      else pill.note(kept ? `Preset «${nm}» salvato` : 'Preset non salvato: il browser non conserva i dati di questo sito');
    };
    pg.querySelector('.u2psave').onclick = save;
    name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); save(); } };
    pg.querySelectorAll('.u2papply').forEach((b) => b.onclick = async () => {
      const p = loadPresets()[+b.dataset.i];
      if (!p || wears(p)) return;
      await wear(lookOf(p));
      redrawPresets();   // the one worn is marked
    });
    pg.querySelectorAll('.u2pdel').forEach((b) => b.onclick = () => { const i = +b.dataset.i, p = loadPresets()[i]; if (!p) return;
      deletePreset(p.name); haptic(); redrawPresets();
      pill.note(`Eliminato «${p.name}»`, { action: 'Annulla', run: () => { putBack(p, i); redrawPresets(); } });
    });
  }
  const redrawPresets = () => { if (picking()) picker.sync(); draw(false); };
  function wire(g, pg) {
    if (g === 'presets') { wirePresets(pg); return; }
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
      const host = pg.querySelector('.u2tr');
      parkAll();   // all back first, then the selected one in
      host.append(trBlocks[sel.transform] || trBlocks.tilt);
      if (sel.transform === 'border') wireOne(pg.querySelector('[data-id]'), 'borderPct');
      syncCrop();
      return;
    }
    if (DESK.matches) pg.querySelectorAll('.u2tool[data-id]').forEach((t) => wireOne(t, t.dataset.id));
    else wireOne(pg.querySelector('.u2tool'), sel[g]);
  }
  // one tool's pane `t` (its title, value, reset, slider; or the scanner's segments)
  function wireOne(t, id) {
    // desktop: the row in hand has its steps, Azzera and Cosa fa under it (D2)
    const take = () => { if (!DESK.matches || !t.classList.contains('u2row')) return; sel[groupOf(id)] = id; for (const x of t.parentElement.children) x.classList.toggle('act', x === t); };
    t.addEventListener('pointerdown', take); t.addEventListener('focusin', take);
    const q = (s) => t.querySelector(s);
    const sa = t.querySelector('.u2sauto'); if (sa) sa.onclick = scanAuto;
    t.querySelectorAll('[data-scan]').forEach((b) => b.onclick = () => { if (!b.classList.contains('on')) chooseScan(b.dataset.scan); });
    const r = q('.u2range');
    if (!r) return;
    const el = $(id), min = +el.min, max = +el.max, base = baseOf(id);
    const step = stepOf(el), stepped = (max - min) / step <= 12;   // a stepped slider ticks at each step
    const track = q('.u2track'), steps = [...t.querySelectorAll('[data-step]')], a = q('.u2auto'), at01 = (v) => (max > min ? (v - min) / (max - min) : 0);
    const put = (v) => { r.value = v; };
    let wheel = null, turning = false;   // phone: the wheel, over the slider it moves (ruler.js); turning: by a finger, or running on after it
    // the filled part of the track: from the base value to the thumb
    const sync = () => {
      const v = at01(+el.value), z = id === 'moment' ? 0 : at01(base);   // Punto's: the time gone by
      track.style.setProperty('--z', z); track.style.setProperty('--a', Math.min(v, z)); track.style.setProperty('--b', Math.max(v, z));
      r.setAttribute('aria-valuetext', valueOf(id)); wheel?.sync();
      steps[0].disabled = +el.value <= min; steps[1].disabled = +el.value >= max;
      if (id === 'vignette') { a.disabled = +el.value === 0; a.firstElementChild.textContent = EDGES[edgeAt()][1]; a.setAttribute('aria-label', `Bordo della vignettatura: ${EDGES[edgeAt()][1].toLowerCase()}`); }
      if (id === 'leak') { const k = LEAK_KINDS[+$('leakDraw').value % LEAK_KINDS.length]; a.firstElementChild.textContent = k; a.setAttribute('aria-label', `Forma del light leak: ${k.toLowerCase()}. Tocca per un’altra`); }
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
      const chip = dock.querySelector(`.u2t[data-t="${id}"]`);
      if (chip) { chip.classList.toggle('mod', modified(id)); chip.querySelector('.v').textContent = modified(id) ? valueOf(id) : ''; }
    };
    r.onchange = () => settled(id, commit);
    // (once: a double click on the thumb is also a thumb double tap)
    const reset = () => { if (!modified(id)) return; flush(); if (id in PART) $(PART[id]).value = baseOf(PART[id]); put(base); r.oninput(); settled(id, commit); haptic(); };
    // one step of the slider's own: the precision a finger on the track does not have
    steps.forEach((b) => b.onclick = () => {
      const v = Math.min(max, Math.max(min, +(+el.value + b.dataset.step * step).toFixed(4)));
      if (v === +el.value) return;
      put(v); r.oninput(); haptic(); settled(id, commitSoon);
    });
    bindTip(q('.u2name'), id); q('.u2ask').onclick = () => showTip(q('.u2name'), tipText(id)); q('.u2ask').ondblclick = () => reset();
    q('.u2reset').onclick = reset;
    q('.u2val').onclick = () => { if (!DESK.matches) { fine(!document.body.classList.contains('u2fine')); haptic(); } };
    q('.u2val').onkeydown = (e) => { if (press(e)) { e.preventDefault(); q('.u2val').click(); } };
    q('.u2fback').onclick = () => { fine(false); haptic(); };
    // a double click on the slider or its name resets it (desktop editors' convention); a double tap on the thumb or the
    // name too, as in the classic UI (app.js: onThumbDoubleTap and the label's dblclick)
    r.ondblclick = reset; q('.u2name').ondblclick = reset;
    onThumbDoubleTap(r, reset);
    if (!DESK.matches) {
      wheel = tiltRuler(q('.u2dial'), r, null, { ...wheelOf(Math.round((max - min) / step), step, WORDS.has(id)), step, home: base, origin: base, ...(id === 'borderPct' ? { origin: 0, tick: BORDER_TICK, big: 1 } : id === 'moment' ? momentWheel(api.clip().seconds) : {}), canvas: canvases[id] ??= document.createElement('canvas'),
        tickLabel: (v) => sayOf(id, v).replace(/,0+(?=\D*$)| K$/, '').replace(/ mm (?=\D)/, ' mm\n'), onReset: reset, onDrag: (on) => { if (turning && !on) r.onchange(); turning = on; } });
    }
    t.classList.toggle('mod', modified(id));
    sync();
    if (id === 'ev' && a) a.onclick = () => { $('auto').click(); haptic(); };   // the app redraws and commits once it has measured
    if (id === 'vignette') a.onclick = () => { flush(); $('falloff').value = EDGES[(edgeAt() + 1) % EDGES.length][0]; r.oninput(); haptic(); commit(); };
    // another leak, of the next kind; with none on, the first one shows (LEAK_ON)
    if (id === 'leak') a.onclick = () => { flush(); if (+el.value) $('leakDraw').value = nextLeak(+$('leakDraw').value); else put(LEAK_ON); r.oninput(); haptic(); commit(); };
    // another set of marks; with Polvere off it also turns it on (app.js DUST_RESEED), a step of its own
    if (id === 'dust') a.onclick = () => { flush(); $('reseed').click(); r.value = el.value; r.oninput(); haptic(); commit(); };
  }

  // draw the tool in hand (phone) or the group (desktop); `dir` -1 / +1: the choice moved that way, 0: a cross-fade
  function draw(anim = true, dir = 0) {
    if (group === 'cine' && !toolsOf('cine').length) group = 'base';   // a photo after a video
    if (!DESK.matches && !inHand().includes(sel[group])) { if (group === 'transform') parkAll(); group = 'base'; sel.base = 'ev'; }   // the scanner's own went with it
    if (group === 'transform' || DESK.matches) fine(false);
    syncDock(); if (picking()) picker.sync();
    const html = body(group), typed = slot.querySelector('.u2pname')?.value;
    if (!anim) {
      // the live page is the last (a leaving one may precede it); the same element, so that one still sliding in goes on
      const page = slot.lastElementChild ?? slot.appendChild(Object.assign(document.createElement('div'), { className: 'u2page' })), y = page.scrollTop;
      page.innerHTML = html; page.scrollTop = y;
      if (typed && group === 'presets') slot.querySelector('.u2pname').value = typed;   // Auto or an undo landing while a name is typed
      wire(group, page); syncNav(); return;
    }
    // a tap while one is still leaving: that one goes now, and the one still coming in leaves from where it is. The Trasforma blocks are never
    // in a leaving page (leaving Trasforma parks them first).
    slot.querySelectorAll('.u2out').forEach((n) => n.remove());
    const old = slot.firstElementChild, nu = document.createElement('div');
    nu.className = 'u2page'; nu.innerHTML = html;
    slot.append(nu); wire(group, nu); syncNav();
    if (!old) return;
    old.classList.add('u2out');
    swap(old, nu, dir).then((gone) => { if (gone) old.remove(); });
  }

  // --- the picker (filmbands.js): the film, the scanner, the presets. Phone: the whole screen (drawings E2), the photos as each film leaves them
  // over the bands, its tabs in the header's place; desktop: a card under the header's button
  const picking = () => document.body.classList.contains('u2picking');
  let picked0 = null;   // the edit state it was opened on
  let forSheet = null;   // a choice made in it may still be landing after Fatto (a film takes a render): { sheet: every photo's, not only the opened one's }; null: nothing on its way
  const picker = filmPicker(document.querySelector('.u2pkbar'), $('u2pk'), {
    film: { value: () => $('stock').value, choose: chooseFilm },
    scan: { items: scans, value: () => SCANS.find((b) => $(b).getAttribute('aria-checked') === 'true'), choose: chooseScan },
    done: () => closePicker(), hold: (on) => api.peek.hold(on),
    aim: (x) => api.peek.aim({ film: x?.film ?? $('stock').value, scanner: x?.scan ? SCAN_KIND[x.scan] : api.scannerWith(x?.film ?? $('stock').value) }),
    page: (id) => api.peek.open(() => (id === 'films' ? STOCK_IDS.map((film) => ({ film, scanner: api.scannerWith(film) })) : id === 'scan' ? scans().map((b) => ({ film: $('stock').value, scanner: SCAN_KIND[b] })) : [])),
    scanner: (host) => { host.innerHTML = sliderPane('scan'); wireOne(host.firstElementChild, 'scan'); },
    presets: (host) => { const typed = host.querySelector('.u2pname')?.value ?? '', y = host.querySelector('.u2plist')?.scrollTop ?? 0; host.innerHTML = presetsPane(); wirePresets(host); host.querySelector('.u2pname').value = typed; host.querySelector('.u2plist').scrollTop = y; },
  });
  /** A choice goes to the select, and the app applies it (its profile may need a fetch) and commits the undo step itself (app.js setFilm). */
  function chooseFilm(id) {
    $('stock').value = id; $('stock').dispatchEvent(new Event('change')); haptic();
    if (!tools.hidden) pill.developing();
    syncDock();
  }
  /** Likewise for a scanner: its own button of the page applies it. */
  function chooseScan(b) { $(b).click(); haptic(); pill.developing(); }
  // the roll's other photos, from the picker: the two arrows on the photo, or a finger across it
  $('stage').insertAdjacentHTML('beforeend', `<button class="u2pkgo prev overlay" aria-label="Foto prima">${svg('left')}</button><button class="u2pkgo next overlay" aria-label="Foto dopo">${svg('right')}</button>`);
  const pkGo = [...document.querySelectorAll('.u2pkgo')], another = (d) => { picker.settle(); roll.go(d); };
  pkGo.forEach((b, i) => { b.onclick = () => another(i ? 1 : -1); });
  {
    const SWIPE_PX = 50;   // shorter, or more down than across: not a change of photo (a choice, as the gestures of a gallery)
    let from = null;
    $('stage').addEventListener('touchstart', (e) => { const t = e.touches[0]; from = picking() && !DESK.matches && e.touches.length === 1 && !$('stage').classList.contains('zoomed') ? [t.clientX, t.clientY] : null; }, { passive: true });
    $('stage').addEventListener('touchend', (e) => {
      if (!from) return;
      const t = e.changedTouches[0], dx = t.clientX - from[0], dy = t.clientY - from[1]; from = null;
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) { const b = pkGo[dx < 0 ? 1 : 0]; if (document.body.classList.contains('u2many') && !b.disabled) b.click(); }
    }, { passive: true });
  }
  /** The stage stays where it is, unseen, under the sheet (skin.js): the photo in it needs no fit for it, and can go back from there. */
  function keepStage() {
    const r = $('stage').getBoundingClientRect(), s = document.body.style;
    if (DESK.matches || onSheet() || tools.hidden) return;
    s.setProperty('--stt', `${r.top}px`); s.setProperty('--stb', `${innerHeight - r.bottom}px`);
  }
  addEventListener('resize', () => { for (const k of ['--stt', '--stb']) document.body.style.removeProperty(k); });
  function openPicker(tab) {
    if (tools.hidden) return;
    if (picking()) { picker.show(tab); return; }
    if (DESK.matches && tab === 'scan') tab = 'films';   // both in its card
    fine(false); flush(); picked0 = hist[at]; forSheet = { sheet: onSheet() };
    syncCrop();
    const change = () => { document.body.classList.add('u2picking'); syncTone(); };
    if (DESK.matches) change(); else { api.fit({ smooth: !onSheet(), change }); if (onSheet()) enter($('wrap')); }
    picker.show(tab, true); picker.aimed(); enter($('u2pk'), { from: DESK.matches ? 'top' : 'bottom', by: 40 }); haptic();
  }
  function closePicker() {
    if (!picking()) return;
    picker.settle(); api.peek.close();   // Fatto while the bands still turn: the one in the middle
    const change = () => { document.body.classList.remove('u2picking'); syncCrop(); syncTone(); };
    if (DESK.matches || onSheet()) change(); else { api.fit({ smooth: true, change }); enter(u2, { from: 'bottom', by: 40 }); }
    roll?.wake();
    syncDock(); showChip(false); haptic();
    const mine = forSheet, from = picked0, my = era;
    api.landed().then(() => { if (forSheet !== mine) return; forSheet = null; if (my === era && !mine.sheet) roll?.offer(from, hist[at]); });
  }
  $('u2look').onclick = () => openPicker(); $('u2prev').onclick = () => roll.go(-1); $('u2next').onclick = () => roll.go(1); $('u2back').onclick = () => { fine(false); roll.sheet(); haptic(); };
  [...$('u2rec').children].forEach((b, i) => { b.onclick = () => (picking() ? closePicker() : openPicker(i ? 'scan' : 'films')); });
  addEventListener('pointerdown', (e) => { if (DESK.matches && picking() && !e.target.closest('#u2pk, #u2rec, #u2pill')) closePicker(); }, { capture: true });   // the pill: it says what the film just chosen did, and its button answers it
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
  for (const el of [...['labRows', 'neutralRows', 'frontierRows'].map($), $('gauge').closest('.row')]) if (el) mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  // a crop / tilt edit, a classic reset: values in the strip follow, and the edit is committed
  $('tiltLess').innerHTML = svg('minus'); $('tiltMore').innerHTML = svg('save');
  for (const id of ['tilt']) $(id)?.addEventListener('change', commit);
  // Trasforma: every button (a tap or a key), a dial or the crop box let go, also by the system. The frame around the picture is part of
  // the edit state since 4.66 (MAT_IDS); the Griglia, a viewing aid, is not: nothing to commit then
  for (const el of [...Object.values(trBlocks), $('cropBox')]) for (const ev of ['click', 'pointerup', 'pointercancel']) el.addEventListener(ev, () => setTimeout(() => { commit(); syncDock(); }, 30));
  // and what has no release: the dials' arrows and wheel, the system's colour picker
  for (const id of ['tilt', ...MAT_IDS]) $(id).addEventListener('input', commitSoon);
  /** The Bordo chip: the format where one is chosen, else its width. */
  const matName = () => { const r = $('matRatio'); return r.value !== '0' ? r.selectedOptions[0].textContent : $('borderOut').textContent; };
  // --- Bordo and Cornice (Trasforma): the dial, the swatches, the frame's styles; remembered across photos. The videos remember theirs apart (8.17), none to
  // begin with: a photo's white edge on every video would be a surprise. mats(on): what a new one starts from; matKind(on): the controls are a video's now.
  let mats, matKind;
  {
    const bp = $('borderPct'), bc = $('borderColor'), fr = $('frame'), legacy = store.get('fcf_border');
    let movie = false;
    const own = (name, on = movie) => `fcf_${on ? 'video_' : ''}${name}`;
    mats = (on) => ({ borderPct: String(store.get(own('borderPct', on)) ?? (on || legacy === '0' ? 0 : 1)), frame: String(Math.max(0, FRAME_STYLES.indexOf(store.get(own('frame', on))))), matRatio: store.get(own('matRatio', on)) ?? '0' });
    bp.value = mats(false).borderPct;
    bc.value = store.get('fcf_borderColor') || SWATCHES[0];
    fr.value = mats(false).frame;
    // Carrier limato's Spessore: the visible black, % of the long side (filmframe.js FILED_DEFAULT), a dial as Bordo's
    // (FILED_TICK % a tick, a number every FILED_BIG %, FILED_PX px per 1 %); shown with limato. The Bordo
    // nero has its own (NERO_*), a value apart: the two blacks are not the same width.
    const fp = $('filedWidth'), np = $('neroPct'), fpRow = $('filedRow');
    const filedFmt = (v) => `Spessore ${num(+(+v).toFixed(2))}%`;
    for (const [inp, dial, tick, big, px, home] of [[np, 'neroRuler', NERO_TICK, NERO_BIG, NERO_PX, NERO_DEFAULT], [fp, 'filedRuler', FILED_TICK, FILED_BIG, FILED_PX, FILED_DEFAULT]]) {
      inp.value = store.get(`fcf_${inp.id}`) ?? inp.value;
      tiltRuler($(dial), inp, $('frameOut'), { fmt: filedFmt, tickLabel: (d) => num(+d.toFixed(2)), tick, big, px, snap: tick / 2, home: home * 100 });
      inp.addEventListener('input', () => { store.set(`fcf_${inp.id}`, inp.value); syncF(); });
    }
    const pct = (v) => (v ? `${num(+v.toFixed(2))}%` : '0');
    const dial = tiltRuler($('borderRuler'), bp, $('borderOut'), { fmt: pct, tickLabel: (d) => `${d}`, tick: BORDER_TICK, big: 1, px: BORDER_PX, snap: BORDER_TICK / 2 });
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
    ra.value = mats(false).matRatio; if (!ra.value) ra.value = '0';
    const syncB = () => { sw.classList.toggle('off', !+bp.value && ra.value === '0'); ra.classList.toggle('on', ra.value !== '0'); syncBorderSw(); syncDock(); };
    // any change of these (a tap here, a preset or an undo, app.js ui2Restore) is remembered for the next photo and shown
    bc.addEventListener('input', () => { store.set('fcf_borderColor', bc.value); syncB(); });
    bp.addEventListener('input', () => { store.set(own('borderPct'), bp.value); syncB(); });
    ra.addEventListener('input', () => { store.set(own('matRatio'), ra.value); syncB(); });
    const fc = $('frameChips');
    fc.className = 'u2seg';
    fc.innerHTML = Object.keys(FRAME_SHORT).map((st) => `<button role="radio" data-f="${FRAME_STYLES.indexOf(st)}" aria-label="${FRAME_NAMES[st]}">${FRAME_SHORT[st]}</button>`).join('');
    // the holes' colour (intera, perforata) and the frame's number: one row under the styles
    const hc = $('holeColor'), no = $('frameNo'), foRow = $('frameOptsRow');
    hc.value = store.get('fcf_holeColor') || HOLE_SWATCHES[0];
    no.innerHTML = Array.from({ length: 37 }, (_, i) => `<option>${i}</option>`).join('');   // a 36-exposure roll's, 0 to 36
    no.value = store.get('fcf_frameNo') ?? FRAME_OPTS.no;
    no.addEventListener('input', () => { store.set('fcf_frameNo', no.value); syncF(); });
    const syncHoleSw = swatchRow($('holeSwatches'), hc, HOLE_SWATCHES);
    hc.addEventListener('input', () => { store.set('fcf_holeColor', hc.value); syncF(); });
    const syncF = () => {
      fc.querySelectorAll('[data-f]').forEach((x) => { const on = +x.dataset.f === +fr.value; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
      const st = FRAME_STYLES[+fr.value];
      foRow.hidden = st !== 'intera' && st !== 'perforata';
      syncHoleSw(); no.classList.toggle('on', +no.value !== FRAME_OPTS.no);
      const width = { nero: np, limato: fp }[st], home = st === 'nero' ? NERO_DEFAULT : FILED_DEFAULT;
      fpRow.hidden = !width; $('neroRuler').hidden = width !== np; $('filedRuler').hidden = width !== fp;
      $('frameOut').textContent = width ? filedFmt(width.value) : ''; $('frameOut').classList.toggle('on', !!width && +width.value !== home * 100);
      syncDock();
    };
    fc.querySelectorAll('[data-f]').forEach((x) => x.onclick = () => {
      if (+fr.value === +x.dataset.f) return;
      fr.value = x.dataset.f; haptic();
      fr.dispatchEvent(new Event('input')); syncF();
    });
    fr.addEventListener('input', () => { store.set(own('frame'), FRAME_STYLES[+fr.value]); syncF(); });
    matKind = (on) => {
      if (on === movie) return;
      movie = on;
      const m = mats(on); bp.defaultValue = on ? '0' : '1';   // what Azzera gives it back
      bp.value = m.borderPct; dial.sync(); fr.value = m.frame; ra.value = m.matRatio; if (!ra.value) ra.value = '0';
      fc.querySelectorAll('[data-f]').forEach((x) => { x.hidden = on && !FRAME_MOVIE.includes(FRAME_STYLES[+x.dataset.f]); });
      syncB(); syncF();
    };
    syncB(); syncF();
  }

  function resetAll() {
    flush();
    const was = hist[at];
    $('resetAll').click(); commit(); draw(false); close();
    if (hist[at] === was) pill.note('Non c’è niente da azzerare');
    else resetNote = pill.note('Modifiche azzerate', { action: 'Annulla', run: () => go(-1) });
  }
  // --- every control on one sheet, with what it says now; a tap takes it in hand
  $('u2all').onclick = () => {
    const cell = (t, name, value, mod = false) => `<button class="u2cell${mod ? ' mod' : ''}" data-go="${t}"><small>${name}</small><b>${esc(value)}</b></button>`;
    const cells = (ids) => ids.map((t) => cell(t, TR_NAMES[t] || CELL[t] || labelOf(t), says(t), isMod(t))).join('');
    const part = (name, html, extra = '') => `<h3>${name}${extra}</h3><div class="u2cells">${html}</div>`;
    const worn = loadPresets().find(wears), sauto = !labNow() ? '' : `<button class="u2sauto" aria-pressed="${api.scanAuto.on()}">Auto</button>`;
    const [grid, tilt, ...others] = trTools();
    sheet('Tutti i comandi', `${api.movie() ? part('Cinepresa', cells(toolsOf('cine'))) : ''}${part('Base', cell('stock', 'Pellicola', filmOf($('stock').value).short) + cells(toolsOf('base')) + cell('presets', 'Preset', worn?.name ?? 'nessuno'))}
      ${part('Scanner', cell('scan', 'Scanner', SCANNER_NAME[scannerNow()]) + cells(toolsOf('scanner').filter((id) => id !== 'scan')), sauto)}
      ${part('Trasforma', cells([grid, tilt]) + cell('rotL', 'Ruota 90°', 'a sinistra') + cell('rotR', 'Ruota 90°', 'a destra') + cells(others))}
      ${part('Effetti', cells(toolsOf('effects')))}`, (s) => {
      s.classList.add('u2allsheet'); s.querySelector('.u2sheet').classList.add('u2light');
      s.querySelector('h2').insertAdjacentHTML('beforeend', '<button class="u2sec" id="u2allreset">Azzera tutte</button>');
      const src = roll?.thumb(); if (src) s.querySelector('h2').insertAdjacentHTML('afterbegin', `<img alt="" src="${src}">`);
      s.querySelector('#u2allreset').onclick = resetAll;
      const a = s.querySelector('.u2sauto'); if (a) a.onclick = () => { close(); scanAuto(); };
      s.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => {
        const t = b.dataset.go; close();
        if (t === 'stock') openPicker('films'); else if (t === 'scan' || t === 'presets') openPicker(t); else if (t === 'rotL' || t === 'rotR') $(t).click(); else pickTool(t);
      });
    });
  };

  // --- menu (reset all, the log, classic UI, a waiting update, credits)
  const go2 = (id, icon, title, sub, pri = false) => `<button class="u2go${pri ? ' u2gopri' : ''}" id="${id}">${svg(icon)}<span><b>${title}</b><i>${sub}</i></span></button>`;
  $('u2menu').onclick = () => {
    const update = $('ver').classList.contains('update');
    sheet('Altro', `${update ? go2('u2update', 'redo', 'Aggiorna', 'c’è una versione nuova', true) : ''}
      ${tools.hidden ? '' : `${DESK.matches ? `${go2('u2others', 'open', 'Aggiungi foto o video', 'dal computer, anche più insieme')}${go2('u2lib', 'sheet', 'Libreria', 'tutto in grande: ordina, scegli, rimuovi')}${go2('u2movie', 'movie', 'Movie', document.body.classList.contains('u2movie') ? 'acceso: tocca per tornare al foglio' : 'tutto a destra, spazio libero a sinistra')}` : go2('u2others', 'open', 'Apri altre foto o video', `al posto di ${its('queste', 'questo')}`)}
      <div class="u2ground"><span>Fondo ${its('della foto', 'del video')}</span><div class="u2seg" role="radiogroup" aria-label="Fondo della foto">${TONES.map(([id, , name]) => `<button role="radio" data-tone="${id}" aria-checked="${id === toneChosen()}" class="${id === toneChosen() ? 'on' : ''}">${name.replace(/^Fondo (.)/, (_, c) => c.toUpperCase())}</button>`).join('')}</div></div>`}
      ${tools.hidden || DESK.matches ? '' : go2('u2histmenu', 'histo', 'Istogramma', histoOn() ? 'acceso: tocca per nasconderlo' : `spento: tocca per vederlo ${its('sulla foto', 'sul video')}`)}
      ${tools.hidden || DESK.matches ? '' : `<div class="u2ground"><span>Impostazioni${clip ? `<small>${esc(clip.from)}</small>` : ''}</span><div class="u2seg"><button id="u2copy">Copia</button>${clip ? `<button id="u2paste">Incolla</button>${roll?.count() > 1 ? `<button id="u2pasteall">Su ${roll.movies() ? 'tutti' : 'tutte'}</button>` : ''}` : ''}</div></div>`}
      ${tools.hidden ? '' : `<div class="u2duo">${go2('u2resetall', 'reset', 'Azzera', 'tutte le modifiche')}${DESK.matches ? '' : go2('u2clear', 'trash', roll?.count() > 1 ? `Togli ${roll.movies() ? 'tutti' : 'tutte'}` : 'Togli', 'non cancella i file')}</div>`}
      <div class="u2duo">${go2('u2log', 'log', 'Log tecnico', 'tempi e messaggi')}${go2('u2classic', 'base', 'App classica', 'si torna da File')}</div>
      <p class="u2credits">finally cool film ${esc($('ver').textContent.replace(/ · aggiorna.*/, ''))}<br>${document.querySelector('.credits')?.innerHTML || ''}</p>`, (s) => {
      const on = (id, fn) => { const b = s.querySelector('#' + id); if (b) b.onclick = fn; };
      on('u2update', () => $('ver').click());
      on('u2others', () => { close(); if (DESK.matches) $('pick').click(); else pickMany(api.addFiles); });
      on('u2lib', () => { close(); $('lball').click(); });
      on('u2movie', () => { movie(!document.body.classList.contains('u2movie')); close(); });
      s.querySelectorAll('[data-tone]').forEach((b) => b.onclick = () => { tone(b.dataset.tone); haptic(); close(); });
      on('u2histmenu', () => { histogram(!histoOn()); haptic(); close(); });
      on('u2copy', () => { close(); copy(); roll?.redraw(); });
      on('u2paste', () => { close(); paste(); });
      on('u2pasteall', () => { close(); pasteAll(); });
      on('u2clear', () => { close(); roll.clear(); });
      on('u2resetall', resetAll);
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
  const readySays = (j) => (j.many ? `${howMany(j.files.length)} ${j.files.length > 1 ? 'pronte' : 'pronta'}` : ready(j) ? (j.movie ? 'Il video è pronto' : 'La foto è pronta') : samePhoto(j) ? `${j.movie ? 'Pronto il video' : 'Pronta la foto'} com’era prima delle modifiche` : `«${j.name}» è ${j.movie ? 'pronto' : 'pronta'}`);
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
    for (const b of s.querySelectorAll('.u2go:not(#u2stop), #u2qr')) b.disabled = on || (['u2full', 'u2ig'].includes(b.id) && shut());
    q('#u2prog').hidden = !job || (!!job.files && !now);
    q('#u2st').textContent = job?.text ?? ''; q('.u2bar').classList.toggle('wait', on && !!job.movie && job.pct < 2);   // the file being read says no share
    q('.u2bar').hidden = !on && !job?.sent;   // the bar is progress, not a result (4.52)
    q('.u2bar').setAttribute('aria-valuenow', job?.pct ?? 0);
    q('#u2bar').style.scale = `${Math.max(3, job?.pct ?? 0) / 100} 1`;
    q('#u2later').hidden = !on; q('#u2later').textContent = job?.many || job?.movie ? 'Lascia aperta questa pagina finché non ho finito.' : 'Puoi chiudere questa finestra: l\'esportazione continua.';
    q('#u2stop').hidden = !on || !(job.many || job.movie); q('#u2stop i').textContent = job?.many ? 'tengo quelle già pronte' : 'quello fatto finora si perde'; q('#u2stop').disabled = !!job?.stop; q('.u2x').hidden = on && !!job.many; s.classList.toggle('u2rolling', on && !!(job.many || job.movie));
    q('#u2share')?.remove();   // a new export replaces the file a previous one offered
    (q('#u2rollgo') ?? q('#u2full')).classList.toggle('u2gopri', !now);   // one primary button: saving is the next step once there is a file
    if (job?.files) offerShare(s, job, now);
  }
  /** On a low window the sheet scrolls: what the export says, or its Salva, in sight. */
  const showJob = () => { const s = exportSheet(); (s?.querySelector('#u2share') ?? s?.querySelector('#u2prog'))?.scrollIntoView({ block: 'nearest' }); };
  $('u2export').onclick = openExport;
  /** The photo in hand did not open: "this photo" would be the last that did. */
  const shut = () => !DESK.matches && !!roll?.dead();
  const SOUND = { yes: 'con l’audio', other: 'senza audio: è di un tipo che non so copiare', none: 'senza audio' };   // movie.js readClip
  /** The whole roll's button, `n` of them (the phone's roll develops its videos one by one, app.js exportRoll). */
  function rollGo(n, pri = false) {
    const movies = DESK.matches ? api.library().movies() : 0;
    return go2('u2rollgo', 'photo', movies ? `Tutto: ${howMany(n, movies)}` : `Tutte e ${n} le foto`, DESK.matches ? 'ognuna con le sue correzioni, in uno zip' : 'ognuna con le sue correzioni', pri);
  }
  const onRollGo = (s) => s.querySelector('#u2rollgo')?.addEventListener('click', () => { if (DESK.matches) { close(); api.library().exportAll(); } else runRoll(); });
  /** A video's sheet: one way out, minutes long; as long as the clip, at its film's speed. */
  function openMovie() {
    const { seconds, fps, sound } = api.clip(), more = DESK.matches ? api.library().count() : roll?.photos() ?? 0;
    sheet(EXPORT, `${go2('u2full', 'cine', 'Sviluppa il video', shut() ? 'questo non si apre' : `${clock(seconds)} a ${fps} fotogrammi al secondo, ${SOUND[sound]}`, true)}${more > 1 ? rollGo(more) : ''}${PROGRESS}`, (s) => {
      s.querySelector('#u2full').onclick = () => run(false);
      onRollGo(s);
      s.querySelector('#u2stop').onclick = () => { if (job.many) { job.stop = true; syncJob(); return; } Object.assign(job, { stop: true, text: 'Mi fermo…' }); api.stopMovie(); syncJob(); };
    });
    syncJob(); if (job) showJob();
  }
  const PROGRESS = `<div class="u2prog" id="u2prog" hidden><div class="u2st" id="u2st" role="status"></div>
        <div class="u2bar" role="progressbar" aria-label="Avanzamento" aria-valuemin="0" aria-valuemax="100"><i id="u2bar"></i></div>
        <div class="u2later" id="u2later"></div>
        ${go2('u2stop', 'close', 'Ferma', '')}</div>`;
  function openExport() {
    if ($('export').disabled && !job?.running) return;
    if (api.movie()) { openMovie(); return; }
    const q = $('quality'), all = DESK.matches ? api.library().count() : roll?.photos() ?? 0, n = all > 1 ? all : 0;
    sheet(EXPORT, `<div class="u2sl"><div class="u2top"><span>Qualità JPEG</span><span class="u2val" id="u2q">${q.value}%</span></div>
        <div class="u2track"><span class="u2fill"></span><input type="range" id="u2qr" min="${q.min}" max="${q.max}" step="1" value="${q.value}" aria-label="Qualità JPEG"></div></div>
      ${n ? rollGo(n, true) : ''}
      ${go2('u2full', 'photo', n ? 'Solo questa foto' : 'Foto intera', shut() ? 'questa non si apre' : 'risoluzione piena', !n)}
      ${go2('u2ig', 'ig', 'Instagram', '1080 × 1440 · 3:4, tutta la foto dentro')}
      ${n || DESK.matches ? '' : go2('u2more', 'open', 'Altre foto con questo look', 'le scegli e le salvi tutte insieme')}
      ${PROGRESS}`, (s) => {
      const sync = () => {
        s.querySelector('#u2q').textContent = q.value + '%';
        s.querySelector('.u2track').style.setProperty('--b', (q.value - q.min) / (q.max - q.min));
      };
      s.querySelector('#u2qr').oninput = (e) => { q.value = e.target.value; q.dispatchEvent(new Event('input')); sync(); };
      s.querySelector('#u2full').onclick = () => run(false);
      s.querySelector('#u2ig').onclick = () => run(true);
      onRollGo(s);
      s.querySelector('#u2more')?.addEventListener('click', () => pickMany((fs) => { roll.append(fs); openExport(); if (roll.photos() > 1) runRoll(); }));
      s.querySelector('#u2stop').onclick = () => { job.stop = true; syncJob(); };
      sync();
    });
    syncJob(); if (job) showJob();
  }
  /** A new export in `job`'s place: { ...what it is, prev: a file not saved yet, back on offer if this one fails; a video, minutes of work, also once this one is saved }. */
  function begun(what) {
    flush(); haptic();
    job?.note?.drop();
    job = { running: true, text: 'Leggo la foto intera…', pct: 3, files: null, sent: false, key: '', name: api.photoName(), shared: false, note: null,
      prev: job?.files && !job.shared ? job : job?.prev ?? null, ...what };
    syncJob(); syncExport(); showJob();
    return job;
  }
  /** `my` is finished: what was waiting before it is let go, its bytes with it; a video only by another video, whose file takes its place (catalog.js newMade). */
  function replaced(my) { if (my.movie || !my.prev?.movie) my.prev = null; }
  /** `j` is saved: the video that waited behind it is on offer again. */
  function saved(j) { job = j.prev ?? null; if (job) tellReady(job); }
  // The roll's (roll.js). Its sheet stays until it is over: what moved under it would go to the photos still to come.
  const many = Object.assign($('pick').cloneNode(), { id: 'pickMany', multiple: true, hidden: true });
  document.body.append(many);
  function pickMany(then) { many.onchange = () => { const fs = [...many.files]; many.value = ''; if (fs.length) then(fs); }; many.click(); }
  empty.querySelector('label.btn').insertAdjacentHTML('afterend', '<button class="btn ghost" id="helloMany">Più file insieme</button>');
  $('helloMany').onclick = () => pickMany(api.addFiles);
  async function runRoll() {
    if (job?.running) return;
    const n = roll.photos(), my = begun({ many: n, key: api.exportKey() });
    let i = 0;
    const tell = () => {
      const t = exportSays(st.textContent);
      Object.assign(my, { text: `Foto ${i + 1} di ${n}${my.stop ? ': finisco questa e mi fermo' : ''}`, pct: 100 * (i + (t?.pct ?? 0) / 100) / n }); syncJob();
    }, watch = new MutationObserver(tell);
    watch.observe(st, { childList: true, characterData: true, subtree: true });
    let out = { done: [], failed: [] };
    try { out = await api.exportRoll({ at: (k) => { i = k; tell(); }, stopped: () => !!my.stop }); } catch (e) { st.textContent = `Errore: ${e?.message || e}`; }
    watch.disconnect(); haptic();
    const { done, failed } = out, lost = failed.length ? ` Non riuscite: ${failed.join(', ')}.` : '';
    my.running = false; my.pct = 100;
    if (done.length) { my.files = done; replaced(my); }
    my.text = done.length ? `${readySays(my)}.${lost}` : `Nessuna foto esportata.${lost}`;
    if (done.length && !canShare(done)) { await zipDown(done); my.files = null; my.sent = true; my.text = `Scaricate: ${howMany(done.length)} in uno zip.${lost}`; }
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
  // a video finished and not saved when the page was closed: the one that waits (job), here and in the export's sheet
  leftMade().then((f) => {
    if (!f) return;
    if (!canShare([f])) { dropMade(); return; }   // a computer: it was downloaded as it ended
    const j = { files: [f], movie: true, name: f.name.replace(/\.mp4$/, ''), key: '[]', shared: false, note: null, prev: null }, box = $('helloMade');   // key: of no photo here (exportKey)
    if (job) return;
    job = j;
    box.innerHTML = `${go2('u2made', 'share', 'Salva il video già pronto', 'sviluppato prima che la pagina si chiudesse')}${ib('u2madeX', 'close', 'Non salvarlo')}`;
    box.hidden = false;
    $('u2made').onclick = () => share(j);
    $('u2madeX').onclick = () => { box.hidden = true; if (job === j) job = null; dropMade(); };
  });
  function run(ig) {
    if (job?.running) return;
    const my = begun(api.movie() ? { movie: true, text: 'Leggo il video…' } : {});
    const watch = new MutationObserver(() => {
      const t = exportSays(st.textContent);
      if (t && !my.stop) { Object.assign(my, t); syncJob(); }
    });
    watch.observe(st, { childList: true, characterData: true, subtree: true });
    const deliver = (blob, name, key) => {
      my.key = key;
      const f = new File([blob], name, { type: blob.type });
      if (canShare([f])) my.files = [f]; else { download(blob, name); my.sent = true; }
    };
    Promise.resolve(api.exportFull(ig, deliver)).finally(() => {
      watch.disconnect(); haptic();
      const done = exportedSays(st.textContent), ok = my.files || my.sent;
      my.running = false; my.pct = 100;
      if (ok) replaced(my);
      // no delivery is a failure (exportFull resolves anyway): the status line says which
      my.text = ok ? `${my.sent ? 'Scaricat' : 'Pront'}${my.movie ? 'o' : 'a'}: ${done ?? my.name}` : (st.dataset.say || st.textContent).replace(/ \(tocca qui[^)]*\)$/, '');   // the log tap is on #status, not here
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
    const [title, sub] = now ? ['Salva nelle Foto', j.many ? 'tutte insieme' : j.movie ? 'poi «Salva video»' : 'poi «Salva immagine»']
      : j.many ? [`Salva ${j.files.length > 1 ? `le ${j.files.length} foto` : 'la foto'} di prima`, 'prima delle ultime modifiche']
      : [ready({ ...j, shared: false }) ? 'Salva di nuovo' : `Salva ${j.movie ? 'quello' : 'quella'} di prima`, `«${esc(j.name)}»${samePhoto(j) && j.key !== api.exportKey() ? ', prima delle ultime modifiche' : ''}`];
    s.querySelector('#u2prog').insertAdjacentHTML('afterend', go2('u2share', 'share', title, sub, now));
    s.querySelector('#u2share').onclick = () => share(j);
  }
  /** `j`'s files to the share sheet, straight from a tap. `shared` from the tap on: the promise may never settle. */
  function share(j) {
    j.shared = true; j.note = null;
    const over = () => { if (j.many) { dropDone(); $('helloDone').hidden = true; } if (job !== j) return; if (exportSheet()) close(); if (job === j) saved(j); };
    navigator.share({ files: j.files }).then(() => { if (j.movie) { $('helloMade').hidden = true; if (job === j) dropMade(); } over(); }, (e) => {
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
    if (o.dataset.sheet === EXPORT && job && !job.running && (!job.files || (job.shared && job.prev))) saved(job);   // an error, seen: the next Esporta starts clean; or saved, with a video behind it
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
  // the tick switches: on every button UI 2 shows, now and whenever it adds some (pages, sheets)
  tapTicks(document.querySelector('header')); tapTicks(u2);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.target.tagName === 'BUTTON') tapTicks(m.target);   // a button whose content was rewritten (the crop formats)
      for (const n of m.addedNodes) if (n.nodeType === 1 && !n.classList?.contains('u2hx')) tapTicks(n);
    }
  })
    .observe(document.body, { childList: true, subtree: true });
  draw(false);
  // the welcome's films: the same bands, chosen before the photo; the stocks' profiles need the engine, so they wait for it (the status line
  // leaves "Caricamento motore")
  {
    const shelf = $('helloFilm'), booting = () => { shelf.inert = /^(Caricamento|Errore avvio)/.test(st.textContent); };
    shelf.classList.add('u2bands');
    filmWheel(shelf, { value: () => $('stock').value, choose: chooseFilm });
    new MutationObserver(booting).observe(st, { childList: true }); booting();
    syncEmpty(); syncExport();
  }
  // a new photo: the history starts again from its state
  // --- the mascot (mascot.js): advice on the rendered frame, a tap on it opens the tool
  function openTool(id) {
    if (id === 'stock' || (id === 'scan' && !DESK.matches)) { openPicker(id === 'scan' ? 'scan' : 'films'); return; }
    const g = GROUPS.find((x) => x.tools.includes(id))?.id;
    if (!g || !visible(id)) return;
    if (!DESK.matches) { closePicker(); pickTool(id); return; }
    if (g !== group) {
      const dir = Math.sign(GROUPS.findIndex((x) => x.id === g) - GROUPS.findIndex((x) => x.id === group));
      if (group === 'transform') parkAll();
      group = g; sel[g] = id; api.openTab('film'); syncCrop(); draw(true, dir);
    } else if (sel[g] !== id) { sel[g] = id; draw(false); }
    const t = slot.lastElementChild?.querySelector(`.u2tool[data-id="${id}"]`);
    t?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    if (t) glow(t);
    haptic();
  }
  const mascot = initMascot($('stage'), {
    brief: () => (DESK.matches ? (document.body.matches('.lbstrip:not(.u2movie)') ? api.library().hint : null) : onSheet() ? roll?.advice : undefined),
    scanner: scannerNow, bw: () => filmCard($('stock').value).kind === 'bw',
    has: visible, openTool, name: (id) => CELL[id] || labelOf(id), modified,
    renderDefault: api.renderDefault,
  });
  let hinted = !!store.get('fcf_hint');
  // the header's main button names how many photos it is for: the roll's (phone), the sheet's (desktop)
  const saves = { phone: 'Salva', desk: EXPORT }, saySave = () => { $('u2export').querySelector('span').textContent = DESK.matches ? saves.desk : saves.phone; };
  DESK.addEventListener('change', saySave);
  return {
    /** Another photo, opened in the state `start`: what was moved while it developed is the first undo step. */
    photoLoaded(start) { begin({ hist: [start], at: 0 }); commit(); mascot.reset(); },
    // The roll (lib/rollview.js): its screen is one of this interface's, and works through these
    roll(r) { roll = r; },
    /** Photo `i` of `n` in the header, `movies` of them videos (`all`: the whole roll is on screen; `movie`: `i` is one). */
    place(i, n, all, movies, movie) {
      $('u2count').textContent = all ? howMany(n, movies) : n > 1 ? `${i + 1} di ${n}` : '';
      saves.phone = all && !movie && n - movies > 1 ? `Salva ${n - movies}` : 'Salva'; saySave();
      $('u2prev').disabled = !i; $('u2next').disabled = i === n - 1; pkGo[0].disabled = $('u2prev').disabled; pkGo[1].disabled = $('u2next').disabled; $('u2forall').hidden = n < 2; $('u2forall').textContent = `Usa per ${movies ? 'tutti' : 'tutte'}`;
    },
    /** Desktop: `n` photos on the sheet; a video in hand (`movie`) is developed alone. */
    counted(n, movie) { saves.desk = n > 1 && !movie ? `${EXPORT} ${n}` : EXPORT; saySave(); $('u2forlook').hidden = n < 2; $('u2forlook').textContent = `Usa queste correzioni per ${api.library().movies() ? 'tutti' : 'tutte'}`; },
    /** The sheet came or went. */
    screen() { closePicker(); syncTone(); syncCrop(); if (!onSheet()) api.fit(); syncDock(); mascot.again(); },
    lookBar: (bar, whose) => syncLookBar(bar, $('stock').value, SCANNER_NAME[scannerNow()], whose),
    says: (id, v) => api.format(id, v),
    /** One step of slider `id`, as its − / + (the sheet's own). */
    step(id, d) {
      const el = $(id), v = Math.min(+el.max, Math.max(+el.min, +(+el.value + d * stepOf(el)).toFixed(4)));
      if (v === +el.value) return;
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
      haptic(); settled(id, commitSoon); draw(false);
    },
    note: pill.note, flush, picking, choosing: () => !!forSheet?.sheet, mats, matKind, copy, paste, clip: () => clip, keepStage, openPicker, openTool, pickMany,
    // Libreria (lib/library.js): each photo keeps its own undo history
    history: () => { flush(); return { hist, at }; },
    setHistory: begin,
    /** The state an undo is putting back (null: none): the photo's, while the controls are still on their way to it. */
    settling: () => (half ? hist[at] : null),
    rendered(img, look) {
      mascot.update(img, look);
      if (DESK.matches || hinted) return;
      hinted = true; store.set('fcf_hint', '1');   // once (this session, where the browser keeps nothing), on the first photo developed: the gesture nothing on screen shows
      pill.note(`Tieni il dito ${its('sulla foto', 'sul video')}: vedi l’originale`, { action: 'Ok' });
    },
    // an edit made outside UI 2's own controls (the 90° turns, app.js): the strip follows, undo / redo gets it
    edited() { commit(); syncDock(); },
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
body.u2empty #u2undo, body.u2empty #u2redo, body.u2empty #u2export, body.u2empty #u2light { display: none; }
/* the keyboard's focus, the same everywhere */
body.ui2 :is(button, [role=button], a, label):focus-visible, .u2range:focus-visible, .u2sl input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px; }
.u2sheet:focus { outline: none; }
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
#u2 { flex: none; background: var(--card); border-top: 1px solid var(--line); }
/* the mascot peeks from behind the panel (20 px of its 48 below the edge, its eyes above) and stands up when it has something to say
   or is asked; the padding keeps a finger's reach on the part in sight */
body.ui2:not(.u2desk) #u2mascot canvas { box-sizing: content-box; padding-top: 18px; transition: transform var(--m-standard) var(--m-in), clip-path var(--m-standard) var(--m-in); }
body.ui2:not(.u2desk) #u2mascot:not(.alert):has(#u2bubble[hidden]) canvas { transform: translateY(20px); clip-path: inset(0 0 20px); }
/* over the photo: chips of one kind, dark enough on a white sky; the zoom is written in the chip that undoes it, shown when there is a zoom */
body.ui2 .chip { display: inline-flex; align-items: center; min-height: 44px; padding: 0 15px; background: rgb(23 21 19 / .82); border-color: #ffffff2e; }
body.ui2 #zoomLabel { position: static; margin-left: 7px; font-size: 12px; color: var(--soft); }
body.ui2 #stage:not(.zoomed) #fit { display: none; }
body.ui2 #badge { top: 10px; z-index: 26; padding: 7px 14px; border-radius: 20px; background: var(--accent); color: #1a1307; font-weight: 600; }
/* the welcome (index.html #empty) */
body.ui2.u2empty:not(.lbon) #u2 { display: none; }
body.ui2 #empty { justify-content: safe center; gap: 14px; overflow-y: auto; padding: 16px 0 calc(20px + env(safe-area-inset-bottom)); touch-action: pan-y; }
body.ui2 #empty > p, body.ui2 #empty > h2 { padding: 0 20px; box-sizing: content-box; }
body.ui2 #empty .btn { position: relative; min-height: 52px; min-width: 200px; display: grid; place-items: center; cursor: pointer; }
#empty #helloFilm { width: 100%; max-width: 560px; margin: 4px 0; transition: opacity var(--m-standard); } #helloFilm[inert] { opacity: .45; }
/* Riprendi (resume.js): the last photo, in place of the words */
:is(#helloResume, #helloDone, #helloMade):not([hidden]) { display: flex; align-items: center; gap: 4px; width: min(calc(100% - 40px), 380px); } :is(#helloResume, #helloDone, #helloMade) .u2go { margin: 0; padding: 8px 14px 8px 8px; min-width: 0; flex: 1; }
#helloResume img { width: 52px; height: 52px; border-radius: 9px; object-fit: cover; flex: none; } #helloResume span { min-width: 0; } #helloResume i { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
body.u2desk #helloMany { display: none !important; } #empty:has(#helloResume:not([hidden])) > p:not(.fine) { display: none; }
/* photos in the Libreria's index, none open yet: the column has the films already, the strip the photos */
body.lbon #empty > :not(.lbhint, .btn, img) { display: none; } body.ui2:not(.lbon) #empty .lbhint { display: none; }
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
.u2row::before { content: ""; position: absolute; z-index: -1; pointer-events: none; }
/* 92 px at 14 px: the longest word of a name, "Temperatura", measured 86.5 px (Chromium's system-ui; ~6 % spare for SF);
   two-word names wrap (Temperatura / luce, Hyper Tone / ombre), a third line would end in … */
.u2row .u2name { grid-area: name; font-size: 14px; line-height: 1.15; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden; touch-action: manipulation; cursor: default; user-select: none; -webkit-user-select: none; }
.u2row .u2track { grid-area: track; }
/* 8ch of the value's monospace (tabular) font: the longest one-word value (Normal, look.js toneName); two-word ones wrap (molto basso) */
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
/* a preset: its name, under it the film and the scanner; the one the photo wears is ticked */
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
/* Cornice: the styles, and under them what the chosen one has: limato's width (value and dial) or the holes' colour and the
   frame's number. On the phone the strip's chip is its title: that row's height goes to the two rows of buttons */
.u2tr .cornice { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; row-gap: 6px; } .cornice :is(#frameChips, #frameOptsRow) { grid-column: 1 / -1; }
.cornice #frameChips button { flex: 1 1 auto; min-width: 44px; padding: 0 5px; } .cornice:has(#filedRow[hidden]) #frameOut { display: none; } .cornice #frameOut { font-size: 13px; line-height: 1.2; }
:not(.u2list) > .u2tr .cornice :is(.tilthead, #filedRow) { order: 1; } :not(.u2list) > .u2tr .cornice .tilthead label { display: none; } :not(.u2list) > .u2tr .cornice #frameOut { width: 72px; }
:not(.u2list) > .u2tr .cornice:has(#filedRow[hidden]) .tilthead { display: none; } .u2list .cornice :is(.tilthead, #filedRow) { grid-column: 1 / -1; }
.frameopts:not([hidden]) { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.matrow { display: flex; align-items: center; justify-content: space-between; gap: 6px; } .bordo .u2hex { margin-left: auto; margin-right: 12px; }
.u2menu { -webkit-appearance: none; appearance: none; padding-right: 22px !important; background: linear-gradient(45deg, transparent 50%, var(--muted) 50%) calc(100% - 13px) 50% / 5px 5px no-repeat, linear-gradient(-45deg, transparent 50%, var(--muted) 50%) calc(100% - 8px) 50% / 5px 5px no-repeat, #0f0e0d padding-box !important; }   /* a menu: its arrow */
 .u2menu.on { color: var(--accent); }
#frameNo { flex: none; padding: 0 19px 0 6px !important; }
.u2list .frameopts:not([hidden]) { flex-wrap: wrap; justify-content: flex-start; } .u2list #holeSwatches { flex-basis: 100%; } .u2list #frameNo { padding-left: 12px !important; }   /* the column is narrower than a phone */
.u2tr .u2menu { flex: 0 1 auto; min-width: 0; height: 44px; border: solid transparent; border-width: 3px 0; border-radius: 12px; background: #0f0e0d padding-box; color: var(--muted); padding: 0 10px; font: 500 13px/1.1 -apple-system, system-ui, sans-serif; }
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
body.u2desk.u2empty:not(.lbon) { grid-template-areas: "head head" "stage stage"; }
/* a phone on its side (SIDE): the photo on the left, the phone's panel in a column on the right, clear of the notch and the corners */
body.u2side { display: grid; grid-template-columns: minmax(0, 1fr) 360px; grid-template-rows: auto minmax(0, 1fr); grid-template-areas: "head head" "stage u2";
  padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
body.u2side header { grid-area: head; height: 44px; } body.u2side #stage { grid-area: stage; }
body.u2side.u2empty { grid-template-areas: "head head" "stage stage"; }
body.ui2.u2side #u2 { grid-area: u2; display: flex; flex-direction: column; min-height: 0; border-top: 0; border-left: 1px solid var(--line); background: var(--card); }
body.u2side .u2slot { flex: 1; height: auto; min-height: 0; }
body.u2side .u2sheet:has(#u2ig) { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10px; } body.u2side .u2sheet:has(#u2ig) > :not(#u2full, #u2ig) { grid-column: 1 / -1; }   /* Esporta's two in a row: the result in sight */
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
