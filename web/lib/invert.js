// v4: what is impressed on the Gold 200 negative, shown as a positive with a neutral inversion (no paper, no scanner look).
//
// The engine returns the developed negative as a scan (`scanner.model = "narrowband"`, display-encoded). Per channel the density
// d = -log10(T) is, along the film's straight line, its gamma times the scene's log exposure; the toe and shoulder are the film's
// own. Two kinds of scan:
//   - shared (the app, `narrowband.setup`): the engine has already put each channel on the stock's grey axis (film-type setup,
//     engine narrowband.rs: a grey the film recorded is equal in the three channels, base and mask removed), so one black and
//     one white for the three channels: the frame's thinnest / densest channel (percentiles), nothing clips and the film's
//     colours stay as it recorded them, less the overall cast read on near-neutral pixels (look.js V4_NEUTRAL_SIGMA);
//   - per channel (raw scans of a real negative, eval/gold200: their stock's grey axis is not known): each channel's own black /
//     white from the frame, so the orange mask and any overall cast go. On a frame with a strong cast this stretches the channel
//     with the least range: a sunset (IDG_20261022_182651_466) came out with a cyan sky the DNG does not have (v4 until 3.48);
//   - mid grey: the density of the scene's mid grey lands on display mid grey (0.18 linear). The app gives it (`grey`: the
//     engine's scan of a grey patch at the level the exposure sets, app.js v4Anchors), so the scene keeps its key: a room in shade
//     stays dark. Without it (eval/gold200's real negatives: their exposure is not known) the frame's median density stands
//     in, which is right only for an average frame: a low-key one (a sunlit face in a dark room, IDG_20261108_155937_321)
//     had its room lifted to mid grey and the black -> mid slope ~3x the film's contrast (regional colour casts);
//   - between the anchors, density maps to log display light (density is log exposure) with two slopes, black -> mid grey
//     and mid grey -> white, joined smoothly (CORNER_W): the film's toe and shoulder shape the shadows and highlights,
//     nothing else does. 4.30: they were two straight lines with a corner on mid grey (above it the slope ~halves: 7.6 vs
//     3.4 in ln light per density range at a median halfway): the upper mid tones piled up just above mid grey, a spike or
//     a step at ~118 / 255 in every Nessuno histogram (user: "mezzitoni bassi").
// Magenta ↔ Verde / Giallo ↔ Blu shift the G / B channel's position between its black and white; Luminosità moves where the
// mid grey lands (EV over MID): the black and white anchors stay, so nothing clips.
//
// No DOM: shared by the GPU output pass (output.js) and the CPU path (app.js).

import { srgbToLinear as srgbDec, linearToSrgb as srgbEnc } from './color.js';
import { V4_NEUTRAL_SIGMA } from './look.js';

// Choices, not measurements (v4 prototype): black / white percentiles (a few extreme pixels, specular glints, do not set the
// range; the soft ends below take them), display black (linear, ~L* 3.6: not 0, so the deepest film shadows keep their shape),
// colour key per slider step in normalised density (±30 -> ±0.09 of the frame's range).
const LO_PCT = 0.005, HI_PCT = 0.998;
const MID = 0.18;                       // display mid grey (linear, 18 %)
const BLACK = 0.004;
const KEY = 0.003;
// Black and white: shadow slope at most (ln light per density, black -> mid grey). On a thin negative (Delta 3200: 0.11-0.14 density from
// the frame's thinnest point to mid grey, the other silver films as thin on a dark frame) reaching BLACK takes a slope of 25-40, and the
// grain came out as black pepper (L* std 18.6 in the shadows, the Noritsu 8.5). Real labs print such a frame's blacks grey: so its black
// stays above BLACK (blackOf). 14: Delta's shadows then match the Noritsu's (grain 11.9, L* of the 1 / 10 % darkest 11 / 21 against 15 / 20;
// 6.9). Colour is left as it was: its slopes stay under ~20 and it was not compared.
const SILVER_SLOPE = 14;
// Soft ends in log display light: past the white / black anchors the frame still has a few pixels (the anchors are
// percentiles), so instead of clipping them the curve approaches white (ln 1 = 0) and FLOOR asymptotically, with slope 1 at
// the join. SOFT_W: width of the white roll-off in ln units (0.12: the white anchor lands at 0.957 linear, 250/255);
// FLOOR: the black / 8 (ln), with the same width at the bottom (the deepest film shadows never reach 0).
const SOFT_W = 0.12, FLOOR = -Math.log(8);
// The two slopes' join: the slope (ln light per normalised density) goes from the lower one to the upper one along a
// smoothstep CORNER_W wide on each side of mid grey (less where mid grey is near an end), and the two slopes are solved so
// that the curve still passes exactly through black, mid grey and white (cornerCurve). 0.15: the histogram step becomes a
// ramp ~a fifth of the tonal range wide; mid grey's own slope is the two slopes' mean. A choice (the corner had no reason).
const CORNER_W = 0.15;
const T_MIN = 1e-6;
// Degenerate frames: a channel whose black and white are closer than MIN_RANGE density (a flat or
// near-flat frame) gets that range, so it is shown as a mid tone instead of being stretched; the mid-grey anchor is kept in
// [XM_MIN, XM_MAX] of the range, or a frame half black / half white puts it on an end and the curve divides by zero.
const MIN_RANGE = 0.05, XM_MIN = 0.1, XM_MAX = 0.9;
// Shared scans: the overall cast (light, white balance) is read from near-neutral pixels and taken out, as a lab's colour
// setup does: each pixel's weight is 1 / (1 + (chroma / V4_NEUTRAL_SIGMA)^2), chroma = its largest |D_c - D_G| (density), so a
// sunset's saturated sky and clouds barely count while a rock in blue shade, near grey, does. The scale is the v4 Frontier
// AutoSetup's (look.js V4_NEUTRAL_SIGMA, 0.06, same role). Measured: the rock (IDG_20261011_134131_210) read B-G +0.076 /
// R-G -0.022 and came out blue-violet without it, grey with it as in the DNG; the sunset's cast 0.034 / 0.016 (its sky stays
// grey-blue, clouds red).
// The stock's own tint (engine FilmCharacter: the scan of a grey is not neutral on a stock other than Gold) is not the light's:
// the near-neutral pixels are weighed and read against the stock's grey of their level (`ramp`), so only the light's cast goes
// and the whole tint stays, as on the scanners (frontier.rs auto_setup) and on the real ones (eval/V4.md 6.2). In 6.0 the cast
// was read about a plain grey: a stock tinted past V4_NEUTRAL_SIGMA had its own greys weighed as colours, and its pixels whose
// colour cancelled the tint as greys (every Kodak but Gold came out cyan).

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];

/** The stock's grey tint at G density g, [R - G, B - G], from the densities of its grey ramp (linear between, held beyond). */
function stockTint(ramp) {
  const t = ramp.map(([r, g, b]) => [g, r - g, b - g]), last = t.length - 1;
  return (g) => {
    if (last < 0) return [0, 0];
    let i = 1;
    while (i < last && t[i][0] < g) i++;
    const [p, q] = [t[i - 1], t[i]], f = Math.min(1, Math.max(0, (g - p[0]) / Math.max(1e-6, q[0] - p[0])));
    return [p[1] + f * (q[1] - p[1]), p[2] + f * (q[2] - p[2])];
  };
}

/** Inversion anchors from the engine's negative scan of a thumb (RGB, display-encoded): { lo[3], hi[3], xm, lb: the black's light (ln) }; `shared`: one
 * black / white for the three channels (a scan on the stock's grey axis, see above); `grey`: the scan of the scene's mid grey
 * (one RGB pixel, display-encoded), else the frame's median stands in for it; `ramp`: the scans of a grey ramp (RGB pixels like
 * `grey`, thinnest first), the stock's tint by level; none: the stock's greys are neutral; `silver`: a black-and-white film (SILVER_SLOPE). */
export function invertAnchors(scan, { shared = false, grey = null, ramp = null, silver = false } = {}) {
  const density = (v) => -Math.log10(Math.max(T_MIN, srgbDec(v)));
  const n = scan.length / 3, d = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) d[c][i] = density(scan[3 * i + c]);
  }
  const range = (sLo, sHi) => {
    const l = pct(sLo, LO_PCT), h = pct(sHi, HI_PCT), pad = Math.max(0, MIN_RANGE - (h - l)) / 2;
    return [l - pad, h + pad];
  };
  const lo = [], hi = [];
  if (shared) {
    const cast = [0, 0, 0], tint = stockTint((ramp ?? []).map((px) => Array.from(px, density)));
    let wsum = 0;
    for (let i = 0; i < n; i++) {
      const [tr, tb] = tint(d[1][i]), r = d[0][i] - d[1][i] - tr, b = d[2][i] - d[1][i] - tb, w = 1 / (1 + (Math.max(Math.abs(r), Math.abs(b)) / V4_NEUTRAL_SIGMA) ** 2);
      cast[0] += w * r; cast[2] += w * b; wsum += w;
    }
    cast[0] /= wsum; cast[2] /= wsum;
    const dmin = new Float32Array(n), dmax = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = d[0][i] - cast[0], g = d[1][i], bl = d[2][i] - cast[2];
      dmin[i] = Math.min(r, g, bl); dmax[i] = Math.max(r, g, bl);
    }
    const [l, h] = range(dmin.sort(), dmax.sort());
    for (let c = 0; c < 3; c++) { lo.push(l + cast[c]); hi.push(h + cast[c]); }   // the cast as each channel's offset
  } else {
    for (let c = 0; c < 3; c++) {
      const s = Float32Array.from(d[c]).sort(), [l, h] = range(s, s);
      lo.push(l); hi.push(h);
    }
  }
  const x = (px, i) => [0, 1, 2].reduce((m, c) => m + (px[c][i] - lo[c]) / (hi[c] - lo[c]), 0) / 3;   // mean normalised density
  let xm;
  if (grey) xm = x([0, 1, 2].map((c) => [density(grey[c])]), 0);
  else {
    const mean = new Float32Array(n);
    for (let i = 0; i < n; i++) mean[i] = x(d, i);
    xm = pct(mean.sort(), 0.5);
  }
  xm = Math.min(XM_MAX, Math.max(XM_MIN, xm));
  return { lo, hi, xm, lb: silver ? blackOf(xm * (hi[1] - lo[1])) : Math.log(BLACK) };
}

/** Uniform values for INVERT_WGSL: lo[3], 1 / range[3], xm, the G / B key offsets, then the mid grey's offset and the
 * black's light (ln units); `ev`: where the mid grey lands, EV over MID. */
export function invertUniform({ lo, hi, xm, lb }, { mshift = 0, yshift = 0, ev = 0 } = {}) {
  return [...lo, ...hi.map((h, c) => 1 / (h - lo[c])), xm, mshift * KEY, yshift * KEY, ev * Math.LN2, lb];
}
/** The light (ln) the frame's black lands on, its mid grey `d` density above it, on a silver film. */
const blackOf = (d) => Math.max(Math.log(BLACK), Math.log(MID) - SILVER_SLOPE * d);

/** The joined curve's constants for a frame: window half-width w and the lower / upper slopes a0 / a1 such that
 * l(x) = lb + a0 x + (a1 - a0) G(x) passes through (xm, lm) and (1, 0), G = the integral of the smoothstep over
 * [xm - w, xm + w] (left half 3w / 16, whole w). */
function cornerCurve(xm, lm, lb) {
  // w also stays under half of what keeps each solved slope positive (a1 > 0 iff w < 16 xm B / 3(A + B), a0 likewise with
  // A (1 - xm)): both stay above about half the straight lines' (a bright Luminosità on a dark frame: B small)
  const A = lm - lb, B = -lm;
  const w = Math.max(1e-4, Math.min(CORNER_W, 0.5 * xm, 0.5 * (1 - xm), 8 * xm * B / (3 * (A + B)), 8 * (1 - xm) * A / (3 * (A + B))));
  const iL = 3 * w / 16, iR = 13 * w / 16 + (1 - xm - w);   // the smoothstep's integral below / above mid grey
  const det = (xm - iL) * iR - iL * (1 - xm - iR);
  return { w, a0: (A * iR - iL * B) / det, a1: ((xm - iL) * B - (1 - xm - iR) * A) / det };
}

/** Display light (linear) of normalised density x: log-linear from (0, e^lb) through (xm, MID e^dm) to (1, 1), the two
 * slopes joined smoothly (cornerCurve), soft at both ends. */
function displayLin(x, xm, dm, lb) {
  const lm = Math.log(MID) + dm, floor = lb + FLOOR, { w, a0, a1 } = cornerCurve(xm, lm, lb);
  const p = Math.min(1, Math.max(0, (x - xm + w) / (2 * w)));
  const G = x <= xm - w ? 0 : x >= xm + w ? w + (x - xm - w) : 2 * w * (p ** 3 - p ** 4 / 2);
  let l = lb + a0 * x + (a1 - a0) * G;
  if (l > -SOFT_W) l = -SOFT_W * Math.exp(-(l + SOFT_W) / SOFT_W);
  else if (l < floor + SOFT_W) l = floor + SOFT_W * Math.exp((l - floor - SOFT_W) / SOFT_W);
  return Math.exp(l);
}

/** CPU twin of the output pass's inversion: `px` (one engine output pixel, display-encoded negative scan) -> display-encoded
 * positive, in place; `u` = invertUniform(...). */
export function invertCPU(px, u) {
  for (let c = 0; c < 3; c++) {
    const x = (-Math.log10(Math.max(T_MIN, srgbDec(px[c]))) - u[c]) * u[3 + c] + (c ? u[6 + c] : 0);   // keys: u[7] G, u[8] B
    px[c] = srgbEnc(displayLin(x, u[6], u[9], u[10]));
  }
}

/** WGSL: `invertNeg(c, o)`, the same as invertCPU on a display-encoded pixel, with the uniforms at P[o..o+10]; returns
 * linear light. Needs srgbDec (color.js SRGB_WGSL). */
export const INVERT_WGSL = /* wgsl */`
fn invDisplay(x: vec3<f32>, xm: f32, dm: f32, lb: f32) -> vec3<f32> {
  let lm = log(${MID.toFixed(6)}) + dm;
  // cornerCurve (invert.js): the two slopes joined along a smoothstep, through black, mid grey and white
  let wa = min(${CORNER_W.toFixed(4)}, min(0.5 * xm, 0.5 * (1.0 - xm)));
  let cw = max(1e-4, min(wa, min(8.0 * xm * (-lm) / (3.0 * (-lb)), 8.0 * (1.0 - xm) * (lm - lb) / (3.0 * (-lb)))));
  let iL = 3.0 * cw / 16.0; let iR = 13.0 * cw / 16.0 + (1.0 - xm - cw);
  let det = (xm - iL) * iR - iL * (1.0 - xm - iR);
  let a0 = ((lm - lb) * iR - iL * (-lm)) / det;
  let a1 = ((xm - iL) * (-lm) - (1.0 - xm - iR) * (lm - lb)) / det;
  let p = clamp((x - vec3<f32>(xm - cw)) / (2.0 * cw), vec3<f32>(0.0), vec3<f32>(1.0));
  let win = 2.0 * cw * (p * p * p - p * p * p * p * 0.5);
  let G = select(select(win, vec3<f32>(cw) + (x - vec3<f32>(xm + cw)), x >= vec3<f32>(xm + cw)), vec3<f32>(0.0), x <= vec3<f32>(xm - cw));
  var l = vec3<f32>(lb) + a0 * x + (a1 - a0) * G;
  let w = ${SOFT_W.toFixed(4)}; let f = lb + (${FLOOR.toFixed(6)});
  l = select(l, -w * exp(-(l + w) / w), l > vec3<f32>(-w));
  l = select(l, f + w * exp((l - f - w) / w), l < vec3<f32>(f + w));
  return exp(l);
}
fn invertNeg(c: vec3<f32>, o: u32) -> vec3<f32> {
  let d = -log(max(srgbDec(c), vec3<f32>(${T_MIN.toExponential()}))) / log(10.0);
  let lo = vec3<f32>(P[o], P[o + 1u], P[o + 2u]);
  let k = vec3<f32>(P[o + 3u], P[o + 4u], P[o + 5u]);
  let x = (d - lo) * k + vec3<f32>(0.0, P[o + 7u], P[o + 8u]);
  return invDisplay(x, P[o + 6u], P[o + 9u], P[o + 10u]);
}`;
export const INVERT_LEN = 11;
