// The sliders' shown values and their double-tap reset (from app.js, 4.45). Each starts from 0, or from 1× (user, 2026-12-25): Esposizione counts from the
// photo's Auto, Grana from the film's own; what is stored stays the engine's number. Temperatura is a light's, in kelvin.
import { lightKelvin } from './color.js';
import { FRAME_STYLES, FRAME_NAMES } from './filmframe.js';
import { HYPER_NAMES, GRAD_NAMES, toneName, V4_FILM } from './look.js';
import { num, signed } from './util.js';
import { GAUGES, momentSays } from './cine.js';

const pct = (v) => `${Math.round(v * 100)}`;
const mult = (v) => (v === 0 ? '0' : `${num(v, 1)}×`);
const mult2 = (v) => (v === 0 ? '0' : `${num(v, 2)}×`);
const signPct = (v) => signed(Math.round(v * 100));
/** Every slider's value as its output shows it (and the set of the app's sliders: its keys). `photo`: { light: its own (raw.js), autoEv, seconds: a video's length }. */
export const FORMAT = {
  ev: (v, photo) => { const d = +(v - (photo?.autoEv ?? 0)).toFixed(1); return d ? signed(d, 1) : '0'; },
  mshift: (v) => signed(v), yshift: (v) => signed(v), vibrance: (v) => `${v}`, temp: (v, photo) => `${lightKelvin(v, photo?.light, photo?.filmLight)} K`,
  grain: (v) => mult2(v / V4_FILM.grain), halation: mult,
  ca: pct, vignette: pct,
  falloff: pct, leak: pct, leakDraw: (v) => `${v}`,
  texture: signPct, clarity: signPct, sharp: signPct, dust: pct, frame: (v) => FRAME_NAMES[FRAME_STYLES[v]], htHi: (v) => HYPER_NAMES[v], htLo: (v) => HYPER_NAMES[v], hypersharp: pct,
  labD: (v) => signed(v), labGrad: (v) => GRAD_NAMES[v + 3], labHi: toneName, labLo: toneName,
  gauge: (v) => GAUGES[v].name, wear: pct, moment: (v, photo) => momentSays(v, photo?.seconds || 0),
  labSat: (v) => signed(v), labBright: (v) => signed(v), nbBright: (v) => signed(v),
};
/** One step of slider `el`: its own, but for Grana, 0.05 of the film's, and Punto, the clip's (app.js movieRows). */
export const stepOf = (el) => (el.id === 'grain' ? +(0.05 * V4_FILM.grain).toFixed(4) : +el.dataset.step || +el.step || (el.max - el.min) / 100);
/** Each step has a word. */
export const WORDS = new Set(['gauge', 'htHi', 'htLo', 'labGrad', 'labHi', 'labLo']);

// Double tap on a slider's thumb (or its label): back to 0 / off, whatever its default (like Azzera impostazioni for one slider).
// A tap is a short press that barely moves; the two taps must both land on the thumb, so a double tap on the track never resets.
export function onThumbDoubleTap(input, fn) {
  let down = null, last = null;
  const nearThumb = (x) => {
    const r = input.getBoundingClientRect(), t = 20;   // native thumb ~16-20 px
    const f = (+input.value - +input.min) / (+input.max - +input.min);
    return Math.abs(x - (r.left + t / 2 + f * (r.width - t))) <= 22;
  };
  input.addEventListener('pointerdown', (e) => { down = nearThumb(e.clientX) ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
  input.addEventListener('pointerup', (e) => {
    const tap = down && e.timeStamp - down.t < 300 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8;
    down = null;
    if (!tap) { last = null; return; }
    if (last && e.timeStamp - last < 400) { last = null; fn(); } else last = e.timeStamp;
  });
  input.addEventListener('pointercancel', () => { down = null; last = null; });
}
