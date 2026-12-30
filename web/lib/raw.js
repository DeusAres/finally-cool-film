// Raw photos (DNG; Olympus ORF via orf.js; Nikon NEF via nef.js): the bridge between the raw decoders and the app.
//
// A DNG is scene-linear light (Rec.2020, white-balanced, sensor clip = 1), the
// input a film simulation actually wants: no phone tone curve to invert, no HDR
// crunch, the whole highlight range. It goes to the GPU as a half-float frame
// (the engine's alloc_frame_f16), alpha = 1.
// Exposure (BaselineExposure + Esposizione) is applied in the input pass; everything
// after it is shared with the JPEG path.
// Orientation (EXIF 1–8) is applied by index mapping while converting strips,
// so the full-resolution float image is never copied.
// The preview's conversions (half-float frame, 'before' view, thumbs) run where it decodes (raw-worker.js), once per photo:
// main keeps their results, never the float image, and a quarter turn only reorders their pixels.

import { decodeDNG, tiffMagic } from './dng.js';
import { decodeORF, isORFHeader } from './orf.js';
import { decodeNEF, isNEF } from './nef.js';
import { REC2020_TO_P3, linearToSrgb } from './color.js';
import { stripRows, turnRows } from './util.js';

// The other makers' raws, which nothing here decodes: by their extension
const FOREIGN = { arw: 'Sony (ARW)', sr2: 'Sony (SR2)', cr2: 'Canon (CR2)', cr3: 'Canon (CR3)', raf: 'Fujifilm (RAF)', rw2: 'Panasonic (RW2)', pef: 'Pentax (PEF)', srw: 'Samsung (SRW)', '3fr': 'Hasselblad (3FR)', iiq: 'Phase One (IIQ)' };
/** The maker of a raw the app cannot open, by the file's name; undefined for any other file. */
export const foreignRaw = (name = '') => FOREIGN[/\.(\w+)$/.exec(name.toLowerCase())?.[1]];

/** Whether a file that says it is a TIFF is a DNG inside: its first directory has a DNGVersion tag. */
async function holdsDNG(file) {
  const read = async (at, n) => new DataView(await file.slice(at, at + n).arrayBuffer()), head = await read(0, 8);
  if (head.byteLength < 8 || tiffMagic(new Uint8Array(head.buffer)) !== 42) return false;
  const le = head.getUint8(0) === 0x49, at = head.getUint32(4, le), n = await read(at, 2);
  if (n.byteLength < 2) return false;
  const tags = await read(at + 2, 12 * n.getUint16(0, le));
  for (let o = 0; o + 12 <= tags.byteLength; o += 12) if (tags.getUint16(o, le) === 50706) return true;
  return false;
}

/** True for a DNG, an Olympus ORF or a Nikon NEF (by name/type, or a TIFF / ORF header when the name says nothing). A TIFF by name or type is asked what
 * it holds: Indigo's DNGs come as .tiff too (user, 2026-12-30); a developed picture is not a raw, and opens where the browser reads TIFFs (Safari). */
export async function isRaw(file) {
  if (/\.(dng|orf|nef)$/i.test(file.name || '') || /dng|orf|nef/i.test(file.type || '')) return true;
  if (/\.tiff?$/i.test(file.name || '') || /tiff/i.test(file.type || '')) return holdsDNG(file);
  if (file.type && file.type !== 'application/octet-stream') return false;
  return tiffMagic(new Uint8Array(await file.slice(0, 4).arrayBuffer())) !== 0;
}

/** Decode raw bytes at most `opt.maxLongSide` px: { w, h, rgb, exposure, meta }. ORF by its header magic; NEF, a plain TIFF,
 * by its Make (nef.js isNEF); anything else as a DNG. */
export const decodeRawBuffer = (buf, opt) => (isORFHeader(new Uint8Array(buf, 0, 4)) ? decodeORF : isNEF(buf) ? decodeNEF : decodeDNG)(buf, opt);

/** The app's raw object for a decode `d`, turned by `rot` (see withRotation). */
export function rawObject(d, rot = 0) {
  const o = d.meta?.orientation || 1, swap = o >= 5;
  const [cw, ch] = (d.meta?.crop || [0, 0, d.w, d.h]).slice(2);   // full (cropped) sensor size
  const ow = swap ? d.h : d.w, oh = swap ? d.w : d.h, ofw = swap ? ch : cw, ofh = swap ? cw : ch;
  return withRotation({ sw: d.w, sh: d.h, ow, oh, ofw, ofh, rgb: d.rgb, rect: d.rect, baseline: d.exposure || 0, orientation: o, noise: d.noise || [0, 0, 0, 0],
    light: d.meta?.whiteXY || null,   // the as-shot white: the scene's light (color.js sceneLight)
    shot: d.meta?.iso > 0 && d.meta?.exposureTime > 0 ? { iso: d.meta.iso, t: d.meta.exposureTime, n: d.meta.fNumber } : null }, rot);   // EXIF: app.js cameraEv
}

/** Decode and assemble, in this thread (the worker's job; here only as the fallback and in node: eval/dng2npy.mjs). `inParts`: a
 * frame not resized is read a strip at a time (rawStrip), without its float image (dng.js developCFA). */
export async function decodeRaw(buf, { maxLongSide, rot = 0, inParts = false } = {}) {
  return rawObject(await decodeRawBuffer(buf, { maxLongSide, inParts }), rot);
}

// In a page each decode runs in its own raw-worker.js, terminated when it is done (its garbage, the file and the CFA, goes
// with it) or aborted (a newer photo); the file's bytes are transferred to it, not copied. A worker that cannot start or
// dies decodes here instead, for the rest of the session (the bytes are read again: the transfer emptied them); so do
// node scripts (eval/dng2npy.mjs).
//   Preview: the worker posts { r } = previewOf(the decode): the half-float frame, the 'before' view and the thumbs, all
//   transferred. On the main thread these conversions froze the page ~0.5 s per photo and ~0.4 s per turn (12 MP DNG at
//   preview size, desktop headless Chromium, CDP profile); main now only uploads, and on a turn reorders pixels (~0.15 s).
//   The float image stays in the worker and goes with it.
//   The full frame (`sink` given): the worker posts { head } (r without pixels); main allocates the GPU frame and asks for one
//   half-float strip at a time (a message -> { strip, y0 }, transferred), uploading each before asking for the next, and gives its
//   buffer back for it (24 strips of 4 MB were left to the garbage collector). So neither the f16 image nor the float one ever
//   exists: each strip is demosaiced from the CFA when it is asked for (rawStrip), and the worker holds the file + the CFA, then
//   the CFA + one strip (12 MP DNG: 38 MB, then 35). A resized frame (over MAX_EXPORT_PIXELS) still has its float image.
const canWork = typeof Worker !== 'undefined' && typeof document !== 'undefined';
let workerOk = canWork;
function decodeInWorker(file, buf, opt, sink, signal) {
  let w;
  try {
    // the worker URL carries the page's cache-busting query (scripts/stamp-version.sh stamps raw.js's import)
    w = new Worker(new URL('./raw-worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' });
  } catch { workerOk = false; return null; }
  return new Promise((resolve, reject) => {
    let over = false, head = null;
    const end = () => { over = true; w.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { if (!over) { end(); reject(signal.reason); } };
    const fallback = () => {   // the worker died or never loaded: from now on decode here
      if (over) return;
      end(); workerOk = false;
      file.arrayBuffer().then((b) => { signal?.throwIfAborted(); return decodeHere(b, opt, sink); }).then(resolve, reject);
    };
    w.onmessage = ({ data }) => {
      if (over) return;   // an event queued before terminate()
      try {
        if ('error' in data) { end(); reject(new Error(data.error)); } else if (data.r) { end(); resolve({ ...data.r, decodedIn: 'worker' }); } else if (data.head) {
          head = data.head; sink.alloc_frame_f16(head.w, head.h); w.postMessage(null);
        } else {
          sink.set_frame_rows_f16(data.strip, data.y0);
          if (data.y0 + data.strip.length / (4 * head.w) < head.h) w.postMessage(data.strip.buffer, [data.strip.buffer]); else { end(); resolve({ ...head, decodedIn: 'worker' }); }
        }
      } catch (e) { end(); reject(e); }   // a GPU upload error
    };
    w.onerror = (e) => { e.preventDefault?.(); fallback(); };
    w.onmessageerror = fallback;
    signal?.addEventListener('abort', abort);
    w.postMessage({ buf, opt: { ...opt, inParts: !!sink } }, [buf]);
  });
}

// The fallback: decode in this thread; with `sink`, upload and drop the float image (the full frame's form).
async function decodeHere(buf, opt, sink) {
  const r = await decodeRaw(buf, { ...opt, inParts: !!sink });
  if (!sink) return { ...previewOf(r, opt.thumbs, opt.means), decodedIn: 'main' };
  uploadRaw(sink, r);
  return { ...r, rgb: null, rect: null, decodedIn: 'main' };
}

/**
 * Decode (optionally downscaled); returns { w, h, baseline, orientation, fullW, fullH, decodedIn ('worker' | 'main'), ... },
 * sizes AFTER orientation. `rot`: the user's extra quarter turns clockwise (withRotation). Without `sink`, the preview
 * (previewOf, with a thumb per long side in `thumbs`, a mean thumb per long side in `means`). `sink`: a GPU frame slot
 * (app.js frameSlot: alloc_frame_f16 / set_frame_rows_f16) the frame is uploaded to as it decodes (the full frame), and the
 * decode is returned without pixels (rgb null). `signal`: an AbortSignal that stops the decode (a newer photo); the load then
 * rejects with its reason.
 */
export async function loadRaw(file, maxLongSide, rot = 0, { sink = null, signal = null, thumbs = [], means = [] } = {}) {
  signal?.throwIfAborted();
  const buf = await file.arrayBuffer(), opt = { maxLongSide, rot, thumbs, means };
  signal?.throwIfAborted();   // aborted while the file was read (hundreds of ms for a big raw)
  const p = workerOk && decodeInWorker(file, buf, opt, sink, signal);
  return p ? p : decodeHere(buf, opt, sink);
}

/** The same decoded raw turned by `rot` quarter turns clockwise after its EXIF orientation (no pixel copy:
 * srcIndex maps every read). w/h and fullW/fullH are the turned sizes. */
export function withRotation(r, rot = 0) {
  rot &= 3;
  const odd = rot & 1;
  return { ...r, rot, w: odd ? r.oh : r.ow, h: odd ? r.ow : r.oh, fullW: odd ? r.ofh : r.ofw, fullH: odd ? r.ofw : r.ofh };
}

// Source pixel index of displayed pixel (x, y): the user's turn (r.rot, as common.js turnTransform),
// then the EXIF orientation.
function srcIndex(r, x, y) {
  if (r.rot) {
    const t = x;
    switch (r.rot) {
      case 1: x = y; y = r.oh - 1 - t; break;
      case 2: x = r.ow - 1 - x; y = r.oh - 1 - y; break;
      case 3: x = r.ow - 1 - y; y = t; break;
    }
  }
  const W = r.sw, H = r.sh;
  switch (r.orientation) {
    case 2: return y * W + (W - 1 - x);
    case 3: return (H - 1 - y) * W + (W - 1 - x);
    case 4: return (H - 1 - y) * W + x;
    case 5: return x * W + y;
    case 6: return (H - 1 - x) * W + y;
    case 7: return (H - 1 - x) * W + (W - 1 - y);
    case 8: return x * W + (W - 1 - y);
    default: return y * W + x;
  }
}

// float32 → float16 bits (round to nearest, no NaN input).
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v; const x = u32[0];
  const s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >>> (14 - e));
  if (e >= 31) return s | 0x7c00;
  return s | ((e << 10) + ((m + 0x1000) >>> 13));   // + : a mantissa carry bumps the exponent
}

/** Rows y0 … y0+n-1 of the oriented raw as half-float RGBA (alpha = 1), into `out` (or a new array). */
export function f16Rows(r, y0, n, out = new Uint16Array(r.w * n * 4)) {
  const src = r.rgb;
  for (let y = 0, k = 0; y < n; y++) {
    for (let x = 0; x < r.w; x++, k += 4) {
      const i = srcIndex(r, x, y0 + y) * 3;
      out[k] = half(src[i]); out[k + 1] = half(src[i + 1]); out[k + 2] = half(src[i + 2]); out[k + 3] = 0x3c00;
    }
  }
  return out;
}

/** f16Rows of a decode, whether it holds its float image or reads parts of it (`rect`): those rows are a rectangle of the sensor,
 * read and converted as a small raw with the same orientation and turn. */
export function rawStrip(r, y0, n, out) {
  if (!r.rect) return f16Rows(r, y0, n, out);
  const a = srcIndex(r, 0, y0), b = srcIndex(r, r.w - 1, y0 + n - 1), [xa, xb, ya, yb] = [a % r.sw, b % r.sw, Math.floor(a / r.sw), Math.floor(b / r.sw)];   // opposite corners
  const sw = Math.abs(xa - xb) + 1, sh = Math.abs(ya - yb) + 1, [ow, oh] = r.orientation >= 5 ? [sh, sw] : [sw, sh];
  return f16Rows(withRotation({ ...r, sw, sh, ow, oh, rgb: r.rect(Math.min(xa, xb), Math.min(ya, yb), sw, sh) }, r.rot), 0, n, out);
}

/** The export strips of `r`, in order: [y0, n] (raw-worker.js). */
export function* stripsOf(r) {
  const rows = stripRows(r.w, 8);   // half-float RGBA
  for (let y0 = 0; y0 < r.h; y0 += rows) yield [y0, Math.min(rows, r.h - y0)];
}

/**
 * Upload the oriented raw to the GPU frame slot `sink` (loadRaw), in strips: a preview's half-float frame turned by its r.rot
 * (frameRows), or a full frame decoded in this thread (rawStrip).
 */
export function uploadRaw(sink, r) {
  sink.alloc_frame_f16(r.w, r.h);
  const buf = new Uint16Array(r.w * stripRows(r.w, 8) * 4), rows = r.frame ? frameRows : rawStrip;
  for (const [y0, n] of stripsOf(r)) sink.set_frame_rows_f16(rows(r, y0, n, buf).subarray(0, r.w * n * 4), y0);
}

// Rows y0 … y0+n-1 of a preview's half-float frame (upright: r.ow × r.oh) turned by r.rot: the same pixels f16Rows gives
// for that turn, reordered instead of converted again.
function frameRows(r, y0, n, out) {
  if (!r.rot) return r.frame.subarray(y0 * r.w * 4, (y0 + n) * r.w * 4);
  const words = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length / 2);   // a half-float RGBA pixel = 2 words
  turnRows(words(r.frame), r.ow, r.oh, r.rot, y0, n, words(out));
  return out;
}

/**
 * What the app keeps of a preview decode `r` (everything converted here, in the worker, once): r without its float image,
 * plus `frame`, its half-float RGBA frame before the user's turn (uploadRaw turns it), `view`, the 'before' view as turned
 * by r.rot (rawPreviewRGBA), `thumbs[turn][longSide]` (rawThumb, for every quarter turn: a turned thumb samples other
 * pixels, so it cannot be reordered from the upright one) and `means[longSide]` (rawMeanThumb, upright: previewThumb turns it).
 */
export function previewOf(r, thumbSides = [], meanSides = []) {
  const { rgb, ...p } = r, upright = withRotation(r, 0);
  return {
    ...p, view: rawPreviewRGBA(r), frame: f16Rows(upright, 0, upright.h),
    thumbs: [0, 1, 2, 3].map((t) => Object.fromEntries(thumbSides.map((s) => [s, rawThumb(withRotation(r, t), s)]))),
    means: Object.fromEntries(meanSides.map((s) => [s, rawMeanThumb(upright, s)])),
  };
}

/** A copy of a preview's thumb (`mean`: its mean thumb, one area mean over the decode reordered by the turn, util.js turnRows) at
 * `longSide` for its turn (previewOf; the caller may scale it in place). */
export function previewThumb(r, longSide, mean = false) {
  const t = (mean ? r.means : r.thumbs[r.rot])[longSide];
  if (!t) throw new Error(`no ${longSide} px raw ${mean ? 'mean ' : ''}thumb (loadRaw ${mean ? 'means' : 'thumbs'})`);
  if (!mean || !r.rot) return { rgb: t.rgb.slice(), w: t.w, h: t.h };
  const words = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length), [w, h] = r.rot & 1 ? [t.h, t.w] : [t.w, t.h];   // a float RGB pixel = 3 words
  const rgb = new Float32Array(t.rgb.length);
  turnRows(words(t.rgb), t.w, t.h, r.rot, 0, h, words(rgb));
  return { rgb, w, h };
}

/** Scene-linear Rec.2020 thumb (sensor values, oriented, no baseline) for the engine's auto-exposure / AutoSetup: point samples
 * (what their metering was measured and set on), clamped >= 0 (the decode is signed). */
export function rawThumb(r, longSide) {
  const s = Math.min(1, longSide / Math.max(r.w, r.h)), w = Math.max(1, Math.round(r.w * s)), h = Math.max(1, Math.round(r.h * s));
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 3) {
      const i = srcIndex(r, Math.min(r.w - 1, Math.floor((x + 0.5) / s)), Math.min(r.h - 1, Math.floor((y + 0.5) / s))) * 3;
      rgb[o] = Math.max(0, r.rgb[i]); rgb[o + 1] = Math.max(0, r.rgb[i + 1]); rgb[o + 2] = Math.max(0, r.rgb[i + 2]);
    }
  }
  return { rgb, w, h };
}

/** The thumb for the Hyper Tone map: each pixel the mean of the decode's pixels it covers (a point sample keeps the full
 * per-pixel sensor noise: on the night frame IDG_20261028_222823_718 the map read it as detail and lifted it as speckle),
 * clamped >= 0 after the mean (the signed decode's noise below black averages out first). */
export function rawMeanThumb(r, longSide) {
  const s = Math.min(1, longSide / Math.max(r.w, r.h)), w = Math.max(1, Math.round(r.w * s)), h = Math.max(1, Math.round(r.h * s));
  const rgb = new Float32Array(w * h * 3), x0 = new Int32Array(w + 1), src = r.rgb;
  for (let x = 0; x <= w; x++) x0[x] = Math.min(r.w, Math.round(x * r.w / w));
  for (let y = 0, o = 0; y < h; y++) {
    const ya = Math.round(y * r.h / h), yb = Math.max(ya + 1, Math.round((y + 1) * r.h / h));
    for (let x = 0; x < w; x++, o += 3) {
      let R = 0, G = 0, B = 0;
      for (let sy = ya; sy < yb; sy++) {
        for (let sx = x0[x]; sx < Math.max(x0[x] + 1, x0[x + 1]); sx++) {
          const i = srcIndex(r, sx, sy) * 3;
          R += src[i]; G += src[i + 1]; B += src[i + 2];
        }
      }
      const k = 1 / ((yb - ya) * Math.max(1, x0[x + 1] - x0[x]));
      rgb[o] = Math.max(0, R * k); rgb[o + 1] = Math.max(0, G * k); rgb[o + 2] = Math.max(0, B * k);
    }
  }
  return { rgb, w, h };
}

/** The 'before' view: the raw as plain Display P3 (exposure + baseline, clipped), RGBA 8-bit. */
export function rawPreviewRGBA(r) {
  const out = new Uint8ClampedArray(r.w * r.h * 4), g = 2 ** r.baseline, M = REC2020_TO_P3;
  const enc = new Uint8Array(4096); for (let i = 0; i < 4096; i++) enc[i] = Math.round(255 * linearToSrgb(i / 4095));
  const q = (v) => enc[Math.max(0, Math.min(4095, Math.round(v * 4095)))];
  for (let y = 0, k = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++, k += 4) {
      const i = srcIndex(r, x, y) * 3, R = r.rgb[i] * g, G = r.rgb[i + 1] * g, B = r.rgb[i + 2] * g;
      out[k] = q(M[0][0] * R + M[0][1] * G + M[0][2] * B);
      out[k + 1] = q(M[1][0] * R + M[1][1] * G + M[1][2] * B);
      out[k + 2] = q(M[2][0] * R + M[2][1] * G + M[2][2] * B);
      out[k + 3] = 255;
    }
  }
  return out;
}

