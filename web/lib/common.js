// Shared by the app and the benchmark page: engine boot + photo decoding.
import init, * as sf from '../pkg/spektrafilm_wasm.js';
import { LIN8, P3_TO_REC2020, displayGain } from './color.js';
import { stripRows, turnRows } from './util.js';
import { FILM_DEFAULT, PAPER, paperOf, profilePath } from './films.js';
import { INPUT_WGSL } from './lens-gpu.js';
import { OUTPUT_WGSL } from './output.js';

export { sf, PAPER };

// Fetched at boot: the default stock's profile (the other stocks' when chosen, loadFilm), the paper, the spectral LUT.
const DATA_FILES = [
  profilePath(FILM_DEFAULT),
  `profiles/${PAPER}.json`,
  'luts/spectral_upsampling/irradiance_xy_tc.f16p',
  'filters/neutral_print_filters.json',
];
// LUT mode for the spectral scan: ~3x faster, max 1/255 off the full spectral path. It acts only on the CPU fallback (no
// WebGPU) with no scanner LUT: the GPU chain and every Frontier / narrowband scan use their own LUT. (The enlarger's LUT
// mode was here too: the print stage never runs, the app scans the film.)
export const BASE_PARAMS = { settings: { use_scanner_lut: true } };
export const SRGB_INPUT = { io: { input_color_space: 'sRGB', input_cctf_decoding: true } };
const REC2020_LINEAR_INPUT = { io: { input_color_space: 'ITU-R BT.2020', input_cctf_decoding: false } };

/** WebGPU's own messages (uncaptured validation / out-of-memory errors, device lost), oldest first: a failed readback only
 * says it failed (user 2026-12-11: the tablet's Frontier render). Read from the device the engine asks for (requestDevice
 * wrapped once, below), on the JS side: the same callbacks registered from the wasm crashed ("closure invoked recursively
 * or after being dropped", the tablet's 4.81 log). `gpuEvents.on`: called with each message as it happens. */
export const gpuErrors = [];
export const gpuEvents = { on: null };
const GPU_ERRORS_MAX = 8;   // a choice: a failing frame reports one or two, a cascade repeats them
function watchDevice() {
  const A = globalThis.GPUAdapter?.prototype;
  if (!A || A.requestDevice.fcfWatched) return;
  const ask = A.requestDevice;
  A.requestDevice = async function (...args) {
    const dev = await ask.apply(this, args);
    const note = (m) => { gpuErrors.push(m); if (gpuErrors.length > GPU_ERRORS_MAX) gpuErrors.shift(); gpuEvents.on?.(m); };
    dev.addEventListener('uncapturederror', (e) => note(`${e.error?.constructor?.name || 'GPUError'}: ${e.error?.message}`));
    dev.lost.then((i) => note(`device lost (${i.reason}): ${i.message}`));
    return dev;
  };
  A.requestDevice.fcfWatched = true;
}

/** Load wasm + data files. Resolves to true when the WebGPU backend is up. */
export async function bootEngine() {
  watchDevice();
  wasm ??= init();
  const [gpu] = await Promise.all([bootGpu(), ...DATA_FILES.map(registerData)]);   // the downloads side by side, not wasm then data
  return gpu;
}

let wasm = null;   // init()'s promise
// The shaders are asked for this long after the backend is up, ms (a choice): the browser answers the GPU's requests in order, and
// "Pronto" waits for one of the app's (the adapter's name for the log); nobody picks a photo sooner.
const WARM_UP_AFTER = 200;
/** The WebGPU backend; its shaders are compiled right after (warm_up), so that the first photo does not wait for them. Hyper Tone's
 * input shader waits for a photo on the Frontier (app.js warmHyper): most open without it, and one picked at once would wait for it. */
async function bootGpu() {
  await wasm;
  const ok = !!navigator.gpu && await sf.init_gpu();
  if (ok) setTimeout(() => sf.warm_up(INPUT_WGSL, OUTPUT_WGSL), WARM_UP_AFTER);
  return ok;
}

const registered = new Map();   // data file -> its fetch + register (once: a second ask waits for the first)
function registerData(p) {
  if (!registered.has(p)) {
    registered.set(p, (async () => {
      const r = await fetch('data/' + p);
      if (!r.ok) throw new Error(`fetch ${p}: ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      await wasm;
      sf.register_file('data/' + p, bytes);
    })().catch((e) => { registered.delete(p); throw e; }));   // a failed fetch (offline) may be tried again
  }
  return registered.get(p);
}
/** Make stock `id`'s profile visible to the engine (fetched the first time; after bootEngine). */
export const loadFilm = (id) => Promise.all([registerData(profilePath(id)), registerData(`profiles/${paperOf(id)}.json`)]);

/** One engine render: the GPU chain (async) or the CPU path, always a promise. */
export const run = (eng, { rgb, w, h }, gpu) => (gpu ? eng.process_gpu(rgb, w, h) : Promise.resolve(eng.process(rgb, w, h)));

export function deepMerge(...objs) {
  const out = {};
  for (const o of objs) {
    for (const [k, v] of Object.entries(o || {})) {
      out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(out[k], v) : v;
    }
  }
  return out;
}

// Engine input is always linear: Rec.2020 (from Display P3) or linear sRGB.
const SRGB_LINEAR_INPUT = { io: { input_color_space: 'sRGB', input_cctf_decoding: false } };

/** Input colour-space params matching what `readPixels` / `extractLinear` produce. */
export const inputParams = (p3) => (p3 ? REC2020_LINEAR_INPUT : SRGB_LINEAR_INPUT);

/**
 * Canvas transform (a, b, c, d, e, f) taking a w x h source turned by `rot` quarter turns clockwise
 * (1 = 90° right, 2 = 180°, 3 = 90° left) into its output frame, shifted up by `y0` output rows.
 * Integer coefficients: with smoothing off the turn is an exact pixel copy.
 */
export function turnTransform(rot, w, h, y0 = 0) {
  switch (rot & 3) {
    case 1: return [0, 1, -1, 0, h, -y0];        // X = h - y, Y = x
    case 2: return [-1, 0, 0, -1, w, h - y0];    // X = w - x, Y = h - y
    case 3: return [0, -1, 1, 0, 0, w - y0];     // X = y, Y = w - x
    default: return [1, 0, 0, 1, 0, -y0];
  }
}

/**
 * Draw `bitmap` scaled to fit `longSide` and return its 8-bit RGBA pixels,
 * read as Display P3 when the canvas supports it. `rot`: quarter turns clockwise (turnTransform).
 */
export function decodeRGBA(bitmap, longSide = Infinity, rot = 0) {
  const s = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * s), h = Math.round(bitmap.height * s);
  const [ow, oh] = rot & 1 ? [h, w] : [w, h];
  const canvas = document.createElement('canvas');
  canvas.width = ow; canvas.height = oh;
  const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' });
  const p3 = ctx.getContextAttributes?.().colorSpace === 'display-p3';
  ctx.imageSmoothingQuality = 'high';
  if (rot & 3) ctx.setTransform(...turnTransform(rot, w, h));
  ctx.drawImage(bitmap, 0, 0, w, h);
  const data = (p3 ? ctx.getImageData(0, 0, ow, oh, { colorSpace: 'display-p3' }) : ctx.getImageData(0, 0, ow, oh)).data;
  canvas.width = canvas.height = 0;   // release the backing store now (matters on iOS)
  return { data, w: ow, h: oh, p3 };
}

/**
 * `data` (w×h RGBA) turned by `q` quarter turns clockwise (an exact pixel copy, the same layout as turnTransform): the
 * preview of a JPEG / HEIC (and a raw's 'before' view) is turned in place instead of re-decoding the file (no wait, no 48 MP
 * decode per turn).
 */
export function turnRGBA(data, w, h, q) {
  q &= 3;
  if (!q) return { data, w, h };
  const ow = q & 1 ? h : w, oh = q & 1 ? w : h, out = new Uint8ClampedArray(data.length);
  turnRows(new Uint32Array(data.buffer, data.byteOffset, w * h), w, h, q, 0, oh, new Uint32Array(out.buffer));
  return { data: out, w: ow, h: oh };
}


/**
 * `bitmap` scaled to fit `longSide` as 8-bit RGBA, a strip of rows at a time:
 * fn(data, y0, rows, p3). The pixels of decodeRGBA(bitmap, longSide, rot) (scaled: within 2/255, 24 MP to 12.5 in Chromium), without the whole frame and its canvas in
 * memory at once (a phone's 24 MP photo, exported at 12.5: ~100 MB less). Scaled, each strip draws the whole bitmap in its place and
 * keeps its own rows: drawn from a band of the source, the smoothing would stop at the band's edges and leave a seam.
 * `rot`: quarter turns clockwise; each output strip draws only the source band it covers.
 */
export function forEachStrip(bitmap, fn, rot = 0, longSide = Infinity) {
  const s = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height)), bw = Math.round(bitmap.width * s), bh = Math.round(bitmap.height * s);
  const w = rot & 1 ? bh : bw, H = rot & 1 ? bw : bh, step = stripRows(w);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = Math.min(step, H);
  const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' });
  const p3 = ctx.getContextAttributes?.().colorSpace === 'display-p3';
  ctx.imageSmoothingEnabled = s < 1;   // 1:1: an exact copy, strip edges included
  ctx.imageSmoothingQuality = 'high';
  for (let y0 = 0; y0 < H; y0 += step) {
    const rows = Math.min(step, H - y0);
    if (s < 1) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, rows);
      ctx.setTransform(...turnTransform(rot, bw, bh, y0));
      ctx.drawImage(bitmap, 0, 0, bw, bh);
    } else if (rot & 3) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, rows);
      ctx.setTransform(...turnTransform(rot, bw, bh, y0));
      // source band of output rows [y0, y0 + rows), drawn at its own place in source coordinates
      const [sx, sy, sw, sh] = [[0, 0, bw, bh], [y0, 0, rows, bh], [0, bh - y0 - rows, bw, rows], [bw - y0 - rows, 0, rows, bh]][rot & 3];
      ctx.drawImage(bitmap, sx, sy, sw, sh, sx, sy, sw, sh);
    } else {
      ctx.clearRect(0, 0, w, rows);
      ctx.drawImage(bitmap, 0, y0, w, rows, 0, 0, w, rows);
    }
    fn((p3 ? ctx.getImageData(0, 0, w, rows, { colorSpace: 'display-p3' }) : ctx.getImageData(0, 0, w, rows)).data, y0, rows, p3);
  }
  canvas.width = canvas.height = 0;
}

/**
 * Linear engine input for the region (x0, y0, w, h) of 8-bit RGBA `data`
 * (row stride `W`), multiplied by `scale`. With `inverse` the display values are turned
 * into scene light first (color.js displayToScene); without it they are just decoded.
 */
export function extractLinear(data, W, p3, x0 = 0, y0 = 0, w = W, h = data.length / 4 / W, scale = 1, inverse = false) {
  // CPU path (the app normally does this on the GPU, lens-gpu.js). Matrix as
  // scalars (identity when not P3) so the hot loop has no nested-array lookups.
  const rgb = new Float32Array(w * h * 3);
  const M = p3 ? P3_TO_REC2020 : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const a0 = M[0][0] * scale, a1 = M[0][1] * scale, a2 = M[0][2] * scale;
  const b0 = M[1][0] * scale, b1 = M[1][1] * scale, b2 = M[1][2] * scale;
  const c0 = M[2][0] * scale, c1 = M[2][1] * scale, c2 = M[2][2] * scale;
  let j = 0;
  for (let y = y0; y < y0 + h; y++) {
    for (let i = (y * W + x0) * 4, end = i + w * 4; i < end; i += 4, j += 3) {
      let r = LIN8[data[i]], g = LIN8[data[i + 1]], b = LIN8[data[i + 2]];
      if (inverse) { const k = displayGain(Math.max(r, g, b)); r *= k; g *= k; b *= k; }
      rgb[j] = a0 * r + a1 * g + a2 * b;
      rgb[j + 1] = b0 * r + b1 * g + b2 * b;
      rgb[j + 2] = c0 * r + c1 * g + c2 * b;
    }
  }
  return rgb;
}

export const THUMB_PX = 256;   // long side of the thumb the engine's auto-exposure / AutoSetup read
/** Scene-linear thumb of an 8-bit preview in the engine's input space (display→scene inverse, no lens, no exposure). */
export function jpegThumb({ data, w, h, p3 }, longSide = THUMB_PX) {
  const s = Math.min(1, longSide / Math.max(w, h)), tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
  const small = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++) {
    const row = Math.min(h - 1, Math.floor((y + 0.5) / s)) * w;
    for (let x = 0, o = y * tw * 4; x < tw; x++, o += 4) {
      const i = (row + Math.min(w - 1, Math.floor((x + 0.5) / s))) * 4;
      small[o] = data[i]; small[o + 1] = data[i + 1]; small[o + 2] = data[i + 2];
    }
  }
  return { rgb: extractLinear(small, tw, p3, 0, 0, tw, th, 1, true), w: tw, h: th };
}

/** Whole image at `longSide`: engine-ready linear pixels plus the displayable original. */
export function readPixels(bitmap, longSide = Infinity) {
  const { data, w, h, p3 } = decodeRGBA(bitmap, longSide);
  const rgb = extractLinear(data, w, p3);
  const before = new ImageData(data, w, h, p3 ? { colorSpace: 'display-p3' } : undefined);
  return { rgb, w, h, p3, before };
}
