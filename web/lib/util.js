// Small helpers shared by the app, the debug log and the bench page.
import { APP } from './android.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** localStorage that never throws (private mode, quota, disabled): reads give null, writes are dropped (`set` says whether it was kept).
 * `set(k, null)` removes. */
export const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } },
};

/** `v` as Italian writes it: a decimal comma, a true minus. `digits`: that many decimals (none given: as many as it has). */
export const num = (v, digits) => (digits === undefined ? String(v) : v.toFixed(digits)).replace('.', ',').replace('-', '−');
/** The same with its sign: +0,4 · 0 · −1,5. */
export const signed = (v, digits) => (v > 0 ? '+' : '') + num(v, digits);

/** `name` as it is, or numbered (foto_2.jpg) when `names` (a Set, which gets it) has it already: files saved together. */
export function uniqueName(names, name) {
  let nm = name, k = 1;
  while (names.has(nm)) nm = name.replace(/(\.jpg)$/, `_${++k}$1`);
  names.add(nm);
  return nm;
}

/** The control under `t` (an event's target) takes the keys as text: no shortcut there. Not the invisible switch every button carries on
 * top (ui2.js tapTicks): a click leaves the focus on it, and it silenced every shortcut (6.13). */
export const isTyping = (t) => !!t.closest?.('input:not([type=range], .u2hx), textarea, select, [contenteditable]');

/** Long side of the 36 mm film frame, µm: every JS spatial effect (dust, clarity, lens) is defined on it, never in px,
 * and the engine's film_format_mm (grain, halation) is it too. */
export const FRAME_UM = 36000;

/** Long side of the preview render, px (display canvas cap: bigger canvases make iOS compositing crash when zoomed). */
const PREVIEW_TUNED = 2000;
// ?preview=N (256..2000): a smaller preview, for the check's colour cases (scripts/eval/check.py; user 2026-12-11: "immagini
// immensamente più piccole"): ~10x fewer pixels to render. Thresholds keep their tuned pitch (PREVIEW_KPX): a smaller preview
// is a coarser pixel, as an export is a finer one.
const PREVIEW_Q = typeof location === 'undefined' ? 0 : Math.round(+new URLSearchParams(location.search).get('preview') || 0);
export const PREVIEW_LONG_SIDE = PREVIEW_Q >= 256 && PREVIEW_Q <= PREVIEW_TUNED ? PREVIEW_Q : PREVIEW_TUNED;
/** The check's small preview (?preview=): its fitted view is magnified, which would start the loupe (app.js) after every
 * render, full-resolution tiles the check never looks at (a case's run several times longer on SwiftShader). */
export const PREVIEW_REDUCED = PREVIEW_LONG_SIDE !== PREVIEW_TUNED;
/** Preview pixels per µm of film at the tuned size: the reference pitch of thresholds tuned on the preview (Nitidezza's noise
 * gate; a finer export pixel is noisier). */
export const PREVIEW_KPX = PREVIEW_TUNED / FRAME_UM;

/** Noise floors (dng.js noiseFloor) are used as log2(y + NOISE_FLOOR_SIGMAS x sigma) wherever luminance is compared in stops
 * (lens-gpu.js colour-noise reduction, hypertone.js map): values that differ by the sensor's noise alone stay close, a real
 * step does not. 2 sigmas: ~98% of the signed noise around black stays above the shifted zero. A choice. */
export const NOISE_FLOOR_SIGMAS = 2;

// Strips of about this many bytes when a full-size frame is decoded or uploaded piecewise, so it never sits whole in memory.
const STRIP_BYTES = 4 << 20;
/** Rows per strip of a frame `w` px wide at `bpp` bytes per pixel (4: 8-bit RGBA, 8: half-float RGBA). */
export const stripRows = (w, bpp = 4) => Math.max(1, Math.floor(STRIP_BYTES / (w * bpp)));

/**
 * Rows y0 … y0+n-1 of the w×h image `src` turned by `q` quarter turns clockwise (common.js turnTransform's layout), into
 * `out`: an exact pixel copy. Both are Uint32Array views, a pixel any whole number of words (8-bit RGBA 1, half-float RGBA 2).
 */
export function turnRows(src, w, h, q, y0, n, out) {
  q &= 3;
  // source pixel of output (x, y): 1 = 90° right (y, h-1-x), 2 = 180° (w-1-x, h-1-y), 3 = 90° left (w-1-y, x); along an
  // output row it moves by a fixed step (1, -w, -1, w pixels), so each row starts at its source of (0, y) and steps
  const k = src.length / (w * h), ow = q & 1 ? h : w, step = [1, -w, -1, w][q] * k;
  for (let y = y0, o = 0; y < y0 + n; y++) {
    const sx = q === 0 ? 0 : q === 1 ? y : q === 2 ? w - 1 : w - 1 - y, sy = q === 0 ? y : q === 1 ? h - 1 : q === 2 ? h - 1 - y : 0;
    for (let x = 0, s = (sy * w + sx) * k; x < ow; x++, s += step) for (let c = 0; c < k; c++) out[o++] = src[s + c];
  }
  return out;
}

// WGSL literals for shaders assembled in JS: a float always has its point.
export const wf = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
export const wv3 = (a) => `vec3<f32>(${a.map(wf).join(', ')})`;

/** Desktop / tablet landscape: the sidebar layout (body.desk, index.html's CSS; ui2.js its panel column; library.js). */
// Outside a browser (node: the eval scripts and area checks import util.js) never desktop. The Android app (android.js;
// user 2026-12-11: "sfruttare la modalità desktop sia in orizzontale che verticale") always.
const ALWAYS = (matches) => ({ matches, addEventListener() {} });
export const DESK = typeof matchMedia !== 'function' ? ALWAYS(false) : APP ? ALWAYS(true)
  : matchMedia('(orientation: landscape) and (min-width: 900px) and (min-height: 500px)');

/** A seeded random stream (dust, frame, leaks): mulberry32. */
export function rng(seed) {                 // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
