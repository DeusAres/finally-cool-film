// Colour constants, once. Everything that needs a matrix, a luma weight or a transfer
// function (decoding, lens, input pass, output pass, ICC) takes it from here; the WGSL
// strings interpolate the same numbers.

import { adaptBradford, xyToCCT } from './dng.js';

// ---------- transfer functions ----------

export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linearToSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);

/** 8-bit sRGB / Display P3 code value → linear light (both use the sRGB transfer function). */
export const LIN8 = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));

/** WGSL: sRGB EOTF / OETF on vec3 (same functions as above). */
export const SRGB_WGSL = /* wgsl */`
fn srgbDec(v: vec3<f32>) -> vec3<f32> { return select(pow((v + 0.055) / 1.055, vec3<f32>(2.4)), v / 12.92, v <= vec3<f32>(0.04045)); }
fn srgbEnc(v: vec3<f32>) -> vec3<f32> { return select(1.055 * pow(max(v, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055, 12.92 * v, v <= vec3<f32>(0.0031308)); }`;

// ---------- primaries → matrices → luma ----------

// CIE xy of the red, green, blue primaries; all three share the D65 white.
const D65_XY = [0.3127, 0.3290];
const PRIMARIES = {
  srgb: [[0.64, 0.33], [0.30, 0.60], [0.15, 0.06]],
  p3: [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]],
  rec2020: [[0.708, 0.292], [0.170, 0.797], [0.131, 0.046]],
};

const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
export function inv3(m) {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A, -(b * i - c * h), b * f - c * e], [B, a * i - c * g, -(a * f - c * d)], [C, -(a * h - b * g), a * e - b * d]]
    .map((r) => r.map((v) => v / det));
}

/** Linear RGB → XYZ (D65) of a space, from its primaries and white. */
function rgbToXyz(prim) {
  const col = prim.map(([x, y]) => [x / y, 1, (1 - x - y) / y]);          // XYZ of each primary at Y = 1
  const P = [0, 1, 2].map((r) => col.map((c) => c[r]));                   // columns = primaries
  const [wx, wy] = D65_XY, W = [wx / wy, 1, (1 - wx - wy) / wy];
  const S = inv3(P).map((r) => r[0] * W[0] + r[1] * W[1] + r[2] * W[2]);  // primary intensities that sum to white
  return P.map((r) => r.map((v, j) => v * S[j]));
}

export const RGB_TO_XYZ = Object.fromEntries(Object.entries(PRIMARIES).map(([k, p]) => [k, rgbToXyz(p)]));

/** Luminance weights (Y of linear RGB) of each space: the middle row of its RGB → XYZ matrix. */
export const LUMA = Object.fromEntries(Object.entries(RGB_TO_XYZ).map(([k, m]) => [k, m[1]]));

/** Linear RGB of space `from` → linear RGB of space `to` (both D65). */
const convert = (from, to) => mul(inv3(RGB_TO_XYZ[to]), RGB_TO_XYZ[from]);
export const P3_TO_REC2020 = convert('p3', 'rec2020');
export const REC2020_TO_P3 = convert('rec2020', 'p3');
export const REC2020_TO_SRGB = convert('rec2020', 'srgb');
/** XYZ (D65) → linear RGB of each space. */
export const XYZ_TO_RGB = Object.fromEntries(Object.keys(RGB_TO_XYZ).map((k) => [k, inv3(RGB_TO_XYZ[k])]));

// ---------- display → scene (JPEG input) ----------
// ONE fixed, generic inverse of what a phone does to the light, applied to linear
// display values (the EOTF is already undone: the GPU sampler decodes sRGB / P3):
// phones roll the highlights off with a soft shoulder. Above KNEE we undo it with
//   f(x) = KNEE + (x - KNEE) / (1 - SHOULDER · (x - KNEE) / (1 - KNEE)),   x in [KNEE, 1]
// i.e. the inverse of a Reinhard-type shoulder, anchored so display white 1 lands at
// KNEE + (1 - KNEE) / (1 - SHOULDER) = 1.5 (+0.58 EV). f is the identity up to KNEE (so mid
// grey 0.18 stays 0.18), has slope 1 at KNEE (C1) and slope >= 1 above (monotonic).
// Applied as a common gain on max(R,G,B), so hue and saturation survive. No measured
// pipeline, no per-photo fit.
// v2-calib: KNEE / SHOULDER are generic; tune against the acceptance set only if the engine's highlights need it.
const DISPLAY_KNEE = 0.5, DISPLAY_SHOULDER = 0.5;
const displayToScene = (x) => (x <= DISPLAY_KNEE ? x : DISPLAY_KNEE + (x - DISPLAY_KNEE) / (1 - DISPLAY_SHOULDER * (x - DISPLAY_KNEE) / (1 - DISPLAY_KNEE)));

const SQRT_N = 1024;   // the gain LUT is sampled over sqrt(max channel): fine near black, where it is 1
/** f(m) / m for m = (i / SQRT_N)²: read by the GPU input pass (storage buffer) and by `displayGain`. */
export const DISPLAY_GAIN_LUT = Float32Array.from({ length: SQRT_N + 1 }, (_, i) => {
  const m = (i / SQRT_N) ** 2;
  return m > 0 ? displayToScene(m) / m : 1;
});

/** Gain of `displayToScene` for a pixel whose max(R,G,B) is m (display linear, 0..1). */
export function displayGain(m) {
  const f = Math.sqrt(m <= 0 ? 0 : m >= 1 ? 1 : m) * SQRT_N, i = f | 0;
  return i >= SQRT_N ? DISPLAY_GAIN_LUT[SQRT_N] : DISPLAY_GAIN_LUT[i] + (DISPLAY_GAIN_LUT[i + 1] - DISPLAY_GAIN_LUT[i]) * (f - i);
}

/** WGSL: the same lookup over a storage array holding DISPLAY_GAIN_LUT. */
export const displayGainWGSL = (arr) => /* wgsl */`
fn displayGain(m: f32) -> f32 {
  let f = sqrt(clamp(m, 0.0, 1.0)) * ${SQRT_N}.0;
  let i = u32(f);
  if (i >= ${SQRT_N}u) { return ${arr}[${SQRT_N}u]; }
  return mix(${arr}[i], ${arr}[i + 1u], f - f32(i));
}`;

// Temperatura luce: colour of the light on the scene, before the film (Gold 200 is daylight film). Slider v (K): the light is
// LIGHT_REF - v kelvin (right = warmer light); gains = Planckian white at that temperature / at LIGHT_REF, in the engine input
// space, normalised to luma 1 (no exposure change). v = 0 -> exactly [1, 1, 1] (identical to before).
export const LIGHT_REF = 5500;
export function planckRgb(T, space) {   // Kim et al. 2002 cubic fit of the Planckian locus (1667-25000 K), Y = 1
  const t = 1e3 / T, x = T < 4000 ? -0.2661239 * t ** 3 - 0.2343589 * t ** 2 + 0.8776956 * t + 0.179910
    : -3.0258469 * t ** 3 + 2.1070379 * t ** 2 + 0.2226347 * t + 0.240390;
  const y = T < 2222 ? -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    : T < 4000 ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
      : 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483;
  const XYZ = [x / y, 1, (1 - x - y) / y];
  return XYZ_TO_RGB[space].map((r) => r[0] * XYZ[0] + r[1] * XYZ[1] + r[2] * XYZ[2]);
}
// The light the scene was lit by (5.3). A raw decode is white-balanced to the camera's as-shot white (dng.js cameraColour: that
// white -> D65), so every photo reached the film as if lit by the film's own daylight: shade, tungsten, golden hour all came out
// neutral before the film, where a real negative records the light and the lab corrects only part of it (V4_AUTO k_col, fitted
// on a real tungsten frame for that). sceneLight undoes it: the Rec.2020 matrix that takes a white lit by the film's reference
// illuminant (FILM_REF_XYZ, the engine's D55: it reads RGB white as that light, spectral.rs rgb_to_tc_b) to the as-shot white
// `xy` (Bradford, the decoder's own adaptation; luminance of a white kept). Measured on 6 DNGs (2600-7650 K as shot): shadow
// chroma 5.2 -> 8.9 and dark mids 12.4 -> 17.3 C* against 10.2 / 20.0 of real Frontier Gold 200 scans (eval/V4.md 5.3).
// The camera's AWB estimate is the measurement of the light we have; a JPEG carries none (its input keeps the identity).
const FILM_REF_XYZ = [0.9567908993343901, 1, 0.92136745658606822];   // D55 (engine spectral.rs D55_ILLUMINANT_XYZ_F64)
// Never more magenta than daylight (7.22, the CIE daylight locus below): sun and sky are not, household tungsten (2700-3000 K) sits within 0.002 of
// it, but the camera's estimate often is: 19 of 27 raws at hand, 15 of the 18 NEFs, by up to 0.024 in y, and the film took it for the scene's light
// (lilac rocks). The green side stays: under leaves the light is green.
const daylightY = (x) => -3 * x * x + 2.87 * x - 0.275;
export function sceneLight(xy) {
  const x = xy[0], y = Math.max(xy[1], daylightY(x)), A = adaptBradford(FILM_REF_XYZ, [x / y, 1, (1 - x - y) / y]);
  return mul(mul(XYZ_TO_RGB.rec2020, [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)]), RGB_TO_XYZ.rec2020);
}
/** The light Temperatura at `v` stands for, K (what its slider shows): the photo's own (`xy`, a raw's as-shot white; none, a JPEG: LIGHT_REF)
 * moved as lightGains moves it, by the same step in mired (1e6 / K: equal steps, equal changes of colour). To 50 K, the slider's own step. */
export function lightKelvin(v, xy) {
  const own = xy ? xyToCCT(...xy) : LIGHT_REF;
  return Math.round(1 / (1 / own + 1 / (LIGHT_REF - v) - 1 / LIGHT_REF) / 50) * 50;
}
export function lightGains(v, space) {
  if (!v) return [1, 1, 1];
  const a = planckRgb(LIGHT_REF - v, space), b = planckRgb(LIGHT_REF, space), g = a.map((c, i) => c / b[i]);
  const L = LUMA[space], n = L[0] * g[0] + L[1] * g[1] + L[2] * g[2];
  return g.map((c) => c / n);
}
