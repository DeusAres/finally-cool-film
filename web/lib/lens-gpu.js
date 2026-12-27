// WebGPU input stage: lens (lens.js has the model and the CPU reference) + display→scene
// inverse (JPEG) + exposure + colour matrix, run by the engine as the first pass of its GPU chain
// (spektrafilm-wasm `process_frame`), so the photo crosses to the GPU once, as
// an 8-bit texture, and no float frame ever crosses JS↔wasm. The texture is
// rgba8unorm-srgb: the sampler decodes to LINEAR light before filtering, so
// every bilinear tap is interpolated in linear light, as in the CPU path.
// Output: linear Rec.2020 (p3) or linear sRGB floats, interleaved RGB, for the region.
import { LENS_CONST, lensGeometry } from './lens.js';
import { P3_TO_REC2020, LUMA, RGB_TO_XYZ, inv3, displayGainWGSL, DISPLAY_GAIN_LUT } from './color.js';
import { hyperWGSL } from './hypertone.js';
import { FRAME_UM, PREVIEW_KPX, NOISE_FLOOR_SIGMAS, wf, wv3 } from './util.js';
import { LEAK_FLOATS, LEAK_STRUCT, LEAK_WGSL } from './leak.js';
import { tiltCoef, cropPx, FULL } from './tilt.js';

const { CA_TAPS, ANISO_Y, VIG_T, VIG_KNEE } = LENS_CONST;

// Slider mapping (Texture, Chiarezza) and the stages they drive, in µm on the 36 mm frame.
// Colour-noise reduction (always on): ring radii (frame px), luminance range k (per stop²). Where Hyper Tone gives an area more
// light the sensor's colour noise is lifted with it, into blotches wider than the rings (blue / magenta on dark clothes, user
// v4.10 screenshot): per EV of lift the rings widen by CHROMA_LIFT_UM (inner; outer x2), on the film (µm), so preview and export
// agree, and the luminance range k falls by (1 + lift)^2 (the lifted luminance noise no longer shuts the neighbours out).
// 120 µm (~7 px per EV at the preview) is a choice, by eye on the pub frame IDG_20261026_204630_265 at Ombre 5.
// The chroma is the ratio of the weighted sums (RGB over luminance), not the mean of per-tap ratios: near black a tap's
// luminance is noise around 0 and its ratio explodes (simulated, 17 taps, SNR 1: median chroma error 45 vs 0.5; the night
// frame IDG_20261028_222823_718). The luminance range is measured on log2(y + the frame's noise floor) (util.js
// NOISE_FLOOR_SIGMAS, dng.js noiseFloor scaled to the pixel pitch): taps that differ by noise alone stay in, a real step still
// shuts them out (below the shifted zero: held at half the floor, one stop below it, not at log2(0)).
// Hyper Tone (lift > 0) lifts the area, not the sensor's noise: the pixel's deviation from the area's weighted mean keeps its
// unlifted size (x 2^-lift before the gain), so the lift reaches the film as light and the film's own grain is what shows
// (before: Ombre 5 on the night frame took the luminance noise from 6.3 to 28.7 levels, grain off or on alike).
// The mean it keeps the deviation from is dense (NR_GRID x NR_GRID taps NR_PITCH px apart, each 2x2 px: 64 px, noise / ~7,
// enough for ~3 EV of lift): the night frame's sigma of the area mean was 0.36 x its level with the rings alone (simulated).
// A deviation beyond NR_KEEP sigmas of the floor (smoothstep) is detail and is lifted whole: by eye on the night frame,
// [1, 1] (Wiener) let the noise back (sigma 10 -> 20 levels), [2, 4] some, [3, 6] none, and either keeps the lamps sharp
// (the floor is the read noise, under the shot noise a little above it).
// Night frame at Ombre 5 (dark crowd, output levels): luminance noise sigma 28.7 -> 9.1, colour 15.5 -> 5.1, its blue cast
// (R G B 40 51 97 -> 22 26 23) gone; with these and the denoised map (hypertone.js, raw.js rawThumb). Ombre 0: 6.3 -> 4.7.
// Gamut compression (inGamut in the input pass): the ACES Reference Gamut Compression curve (ACES 1.3, 2021: per channel the
// distance from the achromatic, compressed beyond a threshold so that a limit lands on the gamut edge; power 1.2, ACES's).
// Its own thresholds (0.80-0.88) would desaturate real colours: the samples' distances (Rec.2020, preview) are above 0.8 for
// 29 % of the autumn frame IDG_20261029_161142_237 and 46 % of the tungsten interior IDG_20261024_153100_228, above 0.95 for
// 0-1.2 % of the daylight / interior frames (autumn 4.7 %). So threshold 0.95; limit 1.35 covers the LED concert frame
// IDG_20261028_204614_966 (99.9th percentile 1.24); beyond it (the night crowd, the pub: up to 2-5) the clamp remains.
const GAMUT_THR = [0.95, 0.95, 0.95], GAMUT_LIM = [1.35, 1.35, 1.35], GAMUT_POWER = 1.2;
/** The RGC scale that maps distance `lim` onto 1 (the gamut edge) for threshold `thr`. */
const rgcScale = (thr, lim) => (lim - thr) / Math.pow(Math.pow((1 - thr) / (lim - thr), -GAMUT_POWER) - 1, 1 / GAMUT_POWER);
const CHROMA_R1 = 1.5, CHROMA_R2 = 3.0, CHROMA_K = 8.0, CHROMA_LIFT_UM = 120, NR_GRID = 4, NR_PITCH = 2;
export const NR_Y_MIN = 1e-5;
// The rings are in preview px and grow with finer pixels (as NR_PITCH): the export averages the same film area as the preview
// (before 4.34 they were px at any resolution: a 12 MP export averaged a quarter of the preview's area, its colour mottle showed).
// A JPEG (p.luma.w) brings its own colour mottle (4:2:0 chroma, the phone's noise reduction): the film
// doubles it into digital-looking blotches (user 2026-11-08, skin). Its rings x CHROMA_JPEG: on the cat JPEG, grain off, the
// colour mottle at 27-108 um (DoG, flat patches) 0.33 in the source -> 0.67 rendered -> 0.49 (x2) / 0.38 (x3); real Gold
// scans (HQ Noritsu) carry more with their grain, 0.66-2.4. No bleeding at iso-luminant edges by eye (pink flowers on leaves).
// Until 7.23 a raw without a noise floor (NEF, ORF, some DNGs) was taken for a JPEG: leaves and skin came out smeared into one
// colour, and the blind judges called them "worked by software" (eval/giuria/README.md).
const CHROMA_JPEG = 3;
const NR_KEEP = [3, 6];
// Texture = micro-contrast: scale (µm), range k (per stop²), midtone width (stops), strength at ±1.
const MICRO_UM = 60, MICRO_K = 0.4, MICRO_MID_STOPS = 2.5, MICRO_MAX = 0.8;
// Chiarezza (v3.26, bipolar, replaces the old Orton glow): local midtone contrast (Lightroom-like Clarity) at CLAR_UM, edge-aware
// (range k per stop²: taps ~1 stop away barely count, no halos), strength at +1 / -1, cap (EV), midtone width (stops). It works on areas of
// MICRO_UM, not on pixels: up to 6.21 it lifted the finest detail (60 um bars x1.82 at +1) more than Texture itself (x1.73) and the source's
// noise x2.1 (a chart of bars and noisy flats). In scene light
// before the film, so the film's own curve rolls the result off. Below 0 it flattens the local tones towards their base (softer,
// no veil, no blur of the edges).
const CLAR_UM = 500, CLAR_K = 1.0, CLAR_UP = 1.0, CLAR_DOWN = 0.6, CLAR_CAP = 0.7, CLAR_MID_STOPS = 3.5;
// Nitidezza (v3.30, one slider, -1..+1; 6.22: above 0 the slider is the share of the full sharpening: as its gain, the clamp had it at its
// full effect from 0.5 on, 60 um bars x1.32 at 0.5 and at 1): edge acutance in scene light BEFORE the film, so the film's grain (added in the negative,
// later) is never sharpened. Base = Gaussian-like 17 taps at SHARP_UM (1 + 2 rings), detail d = log luma - base.
//  > 0: d x SHARP_MAX, gated by a sensor-noise threshold (SHARP_T0 log2 at the preview pitch, x2 per 2 stops below mid
//       grey up to x4, x the pixel pitch vs preview: finer export pixels are noisier), result clamped to the local min / max (+-SHARP_TOL):
//       sharper edges, no halo, flat noisy areas untouched. No Amount / Radius / Detail / Masking to set.
//  < 0: towards the base (soft lens), d x SHARP_SOFT x slider, no gate.
// A noisy photo (grit.js: measured on it) raises that threshold, and Texture's too: detail within GRIT_SIGMAS of the noise is not lifted (6.22). Before,
// flat areas of the noisy ORF P6090399 took both sliders harder than its detail: Texture x1.70 against x1.26, Nitidezza x1.53 against x1.37.
const GRIT_SIGMAS = 2;
const SHARP_UM = 25, SHARP_MAX = 2.2, SHARP_SOFT = 0.8, SHARP_T0 = 0.03, SHARP_TOL = 0.04, SHARP_KPX_REF = PREVIEW_KPX;
// Vividezza (manual only: the slider is the only input, 0..100 -> p.vib.x 0..1; 0 skips the stage, bit-identical to the app without
// it). A vibrance on the scene light BEFORE the film, after the colour matrix and before the scene's light (l0..l2, so it acts
// on the subject's colours, never on a light colour); the Gold 200 film and the Frontier keep their own look on a more colourful
// scene. GPU path only (as Texture / Chiarezza / Nitidezza; preview and export share it). In OkLCh of the engine input (linear
// Rec.2020 or sRGB, scene-referred: mid grey 0.18 -> L 0.57, as on a display), L and hue kept, chroma only:
//   added = s x VIB_K x C x (1 - C / VIB_CREF)^2                strong on dull colours, ~0 on saturated ones
//           x smoothstep(N0(h), N1(h), C / L)                   near-greys (and their casts) untouched: grey stays grey. The film's
//                                                               neutral zone is much wider on the cool side, in the shadows above all
//                                                               (measured on the check renders: scene C / L up to 0.06-0.12 at hue
//                                                               250-300, L ~0.2-0.4, comes out grey (sky-lit rock shadows), ~0.015 for
//                                                               warm / green: the model's grey balance, toe, a warming of
//                                                               dark grey-blues gone in 7.23; not measured again since), so
//                                                               the ramp is VIB_N (warm / green) and, in VIB_COOL_H, VIB_N_COOL (dark
//                                                               to mid, L < VIB_COOL_L[0]) easing to VIB_N_COOL_LIGHT (L > [1])
//           x smoothstep(VIB_D0, VIB_D1, L)                     deep shadows (sensor chroma noise) untouched
//           x (1 - VIB_SKIN x skin band)                        scene OkLCh hue VIB_SKIN_H (skin of the check DNGs: ~-10..45 deg in
//                                                               the scene, 25-48 on the output, ~ Lab 20-60), smooth edges (red hair
//                                                               sits there too: attenuated alike, no hard cut)
//   then the added part alone is compressed into the room below the Gold 200 ceiling for the hue, in scene terms (VIB_SCENE_CEIL):
//   C' = C + room x tanh(added / room), room = max(ceil(h) - C, 0): never above the ceiling, never below the original chroma
//   (a pixel already over the ceiling gets 0). Last, if the result left the gamut (a channel < 0) it is blended back towards the
//   original in linear light just enough to stay >= 0.
// VIB_CEIL: OkLCh chroma ceiling per 10 deg hue bin (centres 5, 15, ... 355 deg), p99 of the 20 real Gold 200 scans in samples/kg200,
// smoothed (scripts/eval/kg200_chroma_ceiling.py). It is a pure limit (it decides no amount) and an approximation: measured on final
// scans (film + scanner, display sRGB) but applied here to the scene before the film, by scene hue. The film does not keep chroma
// (Gold 200 + Frontier lift warm / green scene chroma ~1.5-1.9x, blues ~1x), so the scene limit is VIB_CEIL x VIB_FILM x VIB_MARGIN, VIB_FILM = the
// scene chroma that came out at the ceiling / the ceiling (p25 per scene hue bin, capped at 1, smoothed; measured on the app's renders
// at Vividezza 0, same script --film). Exposure, scanner sliders and the scene move the real transfer: verified on output with
// scripts/eval/vibrance_stats.py. The magenta-violet bins (270-340 deg) are low because the scans hold few saturated purples:
// Vividezza adds little there.
const VIB_K = 1.5, VIB_CREF = 0.2, VIB_D0 = 0.1, VIB_D1 = 0.25;
const VIB_N = [0.015, 0.05], VIB_N_COOL = [0.08, 0.16], VIB_N_COOL_LIGHT = [0.05, 0.1], VIB_COOL_L = [0.4, 0.65];   // C / L ramps
const VIB_COOL_H = [195, 225, 300, 335];   // cool band, hue (deg): ramps in, full, ramps out
const VIB_SKIN = 0.85, VIB_SKIN_H = [-25, -5, 45, 65];   // hue (deg, -180..180): protection ramps in -25..-5, full -5..45, ramps out 45..65
export const VIB_CEIL = [0.1679, 0.1802, 0.1863, 0.1858, 0.1688, 0.1437, 0.1256, 0.1158, 0.1125, 0.1204, 0.1370, 0.1472, 0.1415, 0.1231,
  0.0997, 0.0813, 0.0755, 0.0792, 0.0841, 0.0849, 0.0806, 0.0737, 0.0678, 0.0677, 0.0754, 0.0822, 0.0762, 0.0608, 0.0492, 0.0443, 0.0414,
  0.0388, 0.0367, 0.0436, 0.0775, 0.1309];
export const VIB_FILM = [0.659, 0.660, 0.625, 0.599, 0.612, 0.642, 0.650, 0.636, 0.626, 0.623, 0.619, 0.630, 0.677, 0.756, 0.824, 0.831, 0.804, 0.825,
  0.884, 0.907, 0.886, 0.867, 0.868, 0.893, 0.939, 0.961, 0.923, 0.846, 0.789, 0.768, 0.765, 0.772, 0.762, 0.706, 0.642, 0.632];   // 9 DNG renders (samples/indigo, default sliders)
const VIB_MARGIN = 0.9;   // the film transfer varies from photo to photo (exposure, scene): aim below the ceiling, not at it
const VIB_SCENE_CEIL = VIB_CEIL.map((c, i) => +(c * VIB_FILM[i] * VIB_MARGIN).toFixed(5));
// Oklab (Ottosson): XYZ (D65) -> LMS, then cube root and LMS' -> Lab. Engine input RGB -> LMS from color.js's primaries.
const XYZ_TO_LMS = [[0.8189330101, 0.3618667424, -0.1288597137], [0.0329845436, 0.9293118715, 0.0361456387], [0.0482003018, 0.2643662691, 0.6338517070]];
const mul3 = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const TO_LMS = { rec2020: mul3(XYZ_TO_LMS, RGB_TO_XYZ.rec2020), srgb: mul3(XYZ_TO_LMS, RGB_TO_XYZ.srgb) };
const FROM_LMS = { rec2020: inv3(TO_LMS.rec2020), srgb: inv3(TO_LMS.srgb) };
const rows3 = (m, v) => `vec3<f32>(dot(${wv3(m[0])}, ${v}), dot(${wv3(m[1])}, ${v}), dot(${wv3(m[2])}, ${v}))`;
const VIB_WGSL = /* wgsl */`
var<private> VIB_CEIL: array<f32, ${VIB_CEIL.length}> = array<f32, ${VIB_CEIL.length}>(${VIB_SCENE_CEIL.map(wf).join(', ')});   // scene limit
fn vibrance(c: vec3<f32>) -> vec3<f32> {        // c: linear engine input (p.vib.y = 1: sRGB primaries, else Rec.2020)
  let srgb = p.vib.y > 0.5;
  let lms = select(${rows3(TO_LMS.rec2020, 'c')}, ${rows3(TO_LMS.srgb, 'c')}, srgb);
  let q = sign(lms) * pow(max(abs(lms), vec3<f32>(1e-30)), vec3<f32>(1.0 / 3.0));
  let L = dot(vec3<f32>(0.2104542553, 0.7936177850, -0.0040720468), q);
  let a = dot(vec3<f32>(1.9779984951, -2.4285922050, 0.4505937099), q);
  let b = dot(vec3<f32>(0.0259040371, 0.7827717662, -0.8086757660), q);
  let C = length(vec2<f32>(a, b));
  if (C < 1e-6 || L <= 0.0) { return c; }
  let h = degrees(atan2(b, a)) + select(0.0, 360.0, b < 0.0);   // 0..360
  let x = h / ${wf(360 / VIB_CEIL.length)} - 0.5;
  let i0 = (i32(floor(x)) + ${VIB_CEIL.length}) % ${VIB_CEIL.length};
  let cmax = mix(VIB_CEIL[i0], VIB_CEIL[(i0 + 1) % ${VIB_CEIL.length}], x - floor(x));
  let room = cmax - C;
  if (room <= 0.0) { return c; }
  let hs = select(h, h - 360.0, h > 180.0);
  let skin = smoothstep(${wf(VIB_SKIN_H[0])}, ${wf(VIB_SKIN_H[1])}, hs) * (1.0 - smoothstep(${wf(VIB_SKIN_H[2])}, ${wf(VIB_SKIN_H[3])}, hs));
  let cool = smoothstep(${wf(VIB_COOL_H[0])}, ${wf(VIB_COOL_H[1])}, h) * (1.0 - smoothstep(${wf(VIB_COOL_H[2])}, ${wf(VIB_COOL_H[3])}, h));
  let lit = smoothstep(${wf(VIB_COOL_L[0])}, ${wf(VIB_COOL_L[1])}, L);
  let dull = 1.0 - min(C / ${wf(VIB_CREF)}, 1.0);
  let add = p.vib.x * ${wf(VIB_K)} * C * dull * dull
    * smoothstep(mix(${wf(VIB_N[0])}, mix(${wf(VIB_N_COOL[0])}, ${wf(VIB_N_COOL_LIGHT[0])}, lit), cool), mix(${wf(VIB_N[1])}, mix(${wf(VIB_N_COOL[1])}, ${wf(VIB_N_COOL_LIGHT[1])}, lit), cool), C / L) * smoothstep(${wf(VIB_D0)}, ${wf(VIB_D1)}, L) * (1.0 - ${wf(VIB_SKIN)} * skin);
  let k = 1.0 + room * tanh(min(add / room, 10.0)) / C;   // min: tanh as (e^2x - 1) / (e^2x + 1) overflows
  let q2 = vec3<f32>(L + (0.3963377774 * a + 0.2158037573 * b) * k, L - (0.1055613458 * a + 0.0638541728 * b) * k,
                     L - (0.0894841775 * a + 1.2914855480 * b) * k);
  let lms2 = q2 * q2 * q2;
  let o = select(${rows3(FROM_LMS.rec2020, 'lms2')}, ${rows3(FROM_LMS.srgb, 'lms2')}, srgb);
  var t = 1.0;                                   // gamut: back towards c (>= 0) just enough to keep every channel >= 0
  for (var j = 0; j < 3; j++) { if (o[j] < 0.0 && c[j] >= 0.0) { t = min(t, c[j] / (c[j] - o[j])); } }
  return mix(c, o, t);
}`;


export const INPUT_WGSL = /* wgsl */`
struct P {
  frame: vec2<f32>, origin: vec2<f32>,      // frame size, region origin (frame px)
  axis: vec2<f32>, rMax: f32, falloff: f32,
  dR: f32, dB: f32, blur: f32, depth: f32,
  scale: f32, expo: f32, regionW: f32, regionH: f32,   // lens gain; scene exposure gain (Esposizione, Interno, DNG baseline)
  m0: vec4<f32>, m1: vec4<f32>, m2: vec4<f32>, // frame primaries → engine input primaries, rows (xyz)
  fx: vec4<f32>,                               // micro-contrast radius (px), Texture strength, Nitidezza, frame px per µm
  l0: vec4<f32>, l1: vec4<f32>, l2: vec4<f32>, // the scene's light, rows (xyz; engine input space: the raw's as-shot light x Temperatura); l0.w: Chiarezza contrast
  luma: vec4<f32>,                             // luma weights of the frame's primaries; w = 1: JPEG, apply the display→scene inverse
  vib: vec4<f32>,                              // x: Vividezza 0..1 (0: stage skipped), y = 1: engine input in sRGB primaries (else Rec.2020), z: the source's noise (grit.js) at this pitch
  tilt: vec4<f32>,                             // Raddrizza (tilt.js): x = k cos, y = k sin, z = 1 on (0: no turn)
  xf: vec4<f32>,                               // Ritaglia (tilt.js): xy = the crop's offset in the turned frame, zw = the source frame size (px)
  nr: vec4<f32>,                               // the frame's sensor noise floor at this pitch, sigma of: x luminance, yzw R G B (0: unknown, JPEG)
  held: vec4<f32>,                             // the frame as the engine holds it: xy = its size (px; the reduced preview reads it as a smaller one)
  win: vec4<f32>,                              // xy = the texture's first pixel in it; z = the texture's least side, for the engine (sourceWindow)
  ${LEAK_STRUCT}
};
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var<storage, read_write> outBuf: array<f32>;
@group(0) @binding(4) var<storage, read> inv: array<f32>;   // color.js DISPLAY_GAIN_LUT
${displayGainWGSL('inv')}
${VIB_WGSL}
${LEAK_WGSL}

fn src(pos: vec2<f32>) -> vec2<f32> {          // Raddrizza + Ritaglia: output frame px -> source frame px (tilt.js frameMap)
  let q = pos + p.xf.xy;
  if (p.tilt.z == 0.0) { return q; }
  let c = (p.xf.zw - 1.0) * 0.5; let d = q - c;
  return c + vec2<f32>(p.tilt.x * d.x + p.tilt.y * d.y, p.tilt.x * d.y - p.tilt.y * d.x);
}
// The signed frame (dng.js) below 0: within NOISE_FLOOR_SIGMAS of each channel's noise floor it is noise around black and
// stays (averaged by the reduction below); further down it is a colour outside the primaries (a blue LED: R and G at -0.05 on
// the concert frame IDG_20261028_204614_966, its luminance negative, printed as a black hole). A colour (its largest channel
// above the noise floor) is first brought inside by a gamut compression (GAMUT_*: per channel, the distance from the achromatic
// max(R,G,B) beyond a threshold is compressed so the limit lands on the gamut edge; hue kept), then what is still below the
// floor is clamped (as the decode did before 4.15). No noise floor (JPEG): in gamut already, clamped at 0.
fn rgcAxis(d: f32, thr: f32, s: f32) -> f32 {
  if (d < thr) { return d; }
  let x = (d - thr) / s;
  return thr + s * x / pow(1.0 + pow(x, ${wf(GAMUT_POWER)}), ${wf(1 / GAMUT_POWER)});
}
fn inGamut(c: vec3<f32>) -> vec3<f32> {
  let a = max(c.r, max(c.g, c.b));
  var o = c;
  if (a > ${wf(NOISE_FLOOR_SIGMAS)} * max(p.nr.y, max(p.nr.z, p.nr.w)) && a > 0.0) {
    let d = (vec3<f32>(a) - c) / a;
    o = vec3<f32>(a) - a * vec3<f32>(${GAMUT_THR.map((t, i) => `rgcAxis(d.${'rgb'[i]}, ${wf(t)}, ${wf(rgcScale(t, GAMUT_LIM[i]))})`).join(', ')});
  }
  return max(o, -${wf(NOISE_FLOOR_SIGMAS)} * p.nr.yzw);
}
fn chromaLift(pos: vec2<f32>) -> f32 { return 0.0; }   // EV of light added here (INPUT_WGSL_HT: Hyper Tone's), for the colour-noise rings
fn at(pos: vec2<f32>) -> vec4<f32> {           // pos in (output) frame pixel coords (pixel centres at integers)
  // the position in the held frame, px from its corner; past the frame: its edge. The texture is square, a power of two a side.
  let q = clamp((src(pos) + 0.5) / p.xf.zw * p.held.xy, vec2<f32>(0.5), p.held.xy - 0.5) - p.win.xy;
  return textureSampleLevel(tex, smp, q / vec2<f32>(textureDimensions(tex)), 0.0);
}
fn box4(q: vec2<f32>, o: f32) -> vec3<f32> {   // four diagonal bilinear taps at ±o, averaged
  return 0.25 * (at(q + vec2<f32>(o, o)).rgb + at(q + vec2<f32>(-o, o)).rgb
               + at(q + vec2<f32>(o, -o)).rgb + at(q + vec2<f32>(-o, -o)).rgb);
}
// The area's log luminance around pos as seen from the level l0: 3 rings x 8 taps, staggered, out to 1.8 R, each prefiltered (no aliasing
// at 48 MP); edge-aware, k per stop² (taps past an edge barely count: no halos). Texture's and Chiarezza's base.
fn areaMean(pos: vec2<f32>, l0: f32, R: f32, k: f32) -> f32 {
  let o = max(0.35 * R, 0.5);
  var sw = 1.0; var sl = l0;
  for (var t = 0; t < 24; t++) {
    let ring = t / 8;
    let ang = f32(t) * 0.7853982 + f32(ring) * 0.2617994;
    let lq = log2(max(dot(box4(pos + vec2<f32>(cos(ang), sin(ang)) * (0.5 + 0.65 * f32(ring)) * R, o), p.luma.xyz), 1e-5));
    let d = lq - l0;
    let w = exp(-d * d * k);
    sw += w; sl += w * lq;
  }
  return sl / sw;
}
// The source's noise at the log2 level l (grit.js: p.vib.z, at mid grey at this pitch).
fn gritAt(l: f32) -> f32 { return p.vib.z * clamp(exp2(0.5 * (-2.47 - l)), 0.5, 4.0); }
fn coverage(u: f32) -> f32 {                   // 0 on the axis, 1 at the farthest corner
  let raw = pow(1.0 + (u * ${VIG_T}) * (u * ${VIG_T}), -2.0);
  let r1 = pow(1.0 + ${VIG_T} * ${VIG_T}, -2.0);
  let soft = (1.0 - raw) / (1.0 - r1);
  let t = clamp((u - ${VIG_KNEE}) / (1.0 - ${VIG_KNEE}), 0.0, 1.0);
  return soft + (t * t * (3.0 - 2.0 * t) - soft) * p.falloff;
}

// Colour-noise reduction: the phone's sensor chroma noise is invisible
// in the photo, but the film's colour saturation amplifies it ~5× (measured: σC 0.6 → 2.9
// with every look stage off) into digital-looking colour speckle; Gold scans show σC 0.4-0.9.
// As a lab does: average the chroma (RGB / luminance) over two rings (CHROMA_R1/R2 px),
// luminance-edge-aware, and keep this pixel's own luminance: detail and grain are untouched.
// The frame is signed (raw: dng.js keeps the noise below black); from here on >= 0.
// It cleans the scene the lens looks at: run after the lens (up to 6.15) it took the outer half of the aberration's fringes for noise.
fn clean(pos: vec2<f32>) -> vec3<f32> {
  let c = inGamut(at(pos).rgb);
  let nf = max(${wf(NOISE_FLOOR_SIGMAS)} * p.nr.x, ${wf(NR_Y_MIN)});
  let y0 = dot(c, p.luma.xyz); let lift = chromaLift(pos);
  var sc = c; var sy = y0; var wt = 1.0; var w2 = 1.0; var lr = y0;
  let reach = lift * ${wf(CHROMA_LIFT_UM)} * p.fx.w; let ck = ${wf(CHROMA_K)} / ((1.0 + lift) * (1.0 + lift));
  let rs = max(1.0, p.fx.w / ${wf(PREVIEW_KPX)}) * select(1.0, ${wf(CHROMA_JPEG)}, p.luma.w > 0.5);
  var gq: array<vec3<f32>, ${NR_GRID * NR_GRID}>;
  if (lift > 0.0) {
    // Hyper Tone: a dense grid, NR_GRID² bilinear taps at pixel corners (each the mean of 2x2 px) NR_PITCH px apart at
    // the preview, finer pixels proportionally further (the rings below are sparse: a mean of them stamps every noisy
    // pixel 16 times around itself, blobs on the night frame). Its plain mean is the reference the taps are weighed
    // against: weighed against this pixel, a noise outlier shuts its neighbours out and keeps itself (specks).
    let s = ${wf(NR_PITCH)} * max(1.0, p.fx.w / ${wf(PREVIEW_KPX)});
    var ys = y0;
    for (var t = 0; t < ${NR_GRID * NR_GRID}; t++) {
      let g = vec2<f32>(f32(t % ${NR_GRID}), f32(t / ${NR_GRID})) - ${wf((NR_GRID - 1) / 2)};
      gq[t] = inGamut(at(pos + g * s + sign(g) * 0.5).rgb); ys += dot(gq[t], p.luma.xyz);
    }
    lr = ys / ${wf(NR_GRID * NR_GRID + 1)};
  }
  let l0 = log2(max(lr + nf, 0.5 * nf));
  for (var t = 0; t < 16; t++) {
    let ring = t / 8;
    let ang = f32(t) * 0.7853982 + f32(ring) * 0.3926991;
    let q = inGamut(at(pos + vec2<f32>(cos(ang), sin(ang)) * select(${wf(CHROMA_R1)} * rs + reach, ${wf(CHROMA_R2)} * rs + 2.0 * reach, ring == 1)).rgb);
    let yq = dot(q, p.luma.xyz);
    let dl = log2(max(yq + nf, 0.5 * nf)) - l0;
    let w = exp(-dl * dl * ck) * select(1.0, 0.6, ring == 1);
    sc += w * q; sy += w * yq; wt += w; w2 += w * w;
  }
  var y = y0;   // lift 0: this pixel's own luminance
  if (lift > 0.0) {
    var lw = 1.0; var ly = y0;
    for (var t = 0; t < ${NR_GRID * NR_GRID}; t++) {
      let yq = dot(gq[t], p.luma.xyz);
      let dl = log2(max(yq + nf, 0.5 * nf)) - l0;
      let w = exp(-dl * dl * ck);
      sc += w * gq[t]; sy += w * yq; ly += w * yq; lw += w; w2 += 0.25 * w * w;   // a tap: 4 px, a quarter of the variance
    }
    let ym = ly / lw;
    // The pixel's departure from the area: kept at its unlifted size where it is noise, lifted with the area where it
    // stands out of the noise (NR_KEEP x the luminance floor p.nr.x): a lamp or a lit face in the dark keeps its edge, no
    // halo of the area mean around it.
    let d = y0 - ym; let k = smoothstep(${wf(NR_KEEP[0])} * p.nr.x, ${wf(NR_KEEP[1])} * p.nr.x, abs(d));
    y = ym + d * mix(exp2(-lift), 1.0, k);
  }
  y = max(y, 0.0);
  // The neighbourhood's colour, each channel's departure from grey kept by how far it stands out of that mean's own noise
  // (Wiener: d² / (d² + noise²); the channels' noise floors p.nr.yzw, / the taps' weights): where the sensor cannot tell
  // the colour (a night crowd's blue at SNR ~0.2) it goes grey instead of into coloured blotches.
  let my = sy / wt; let dv = sc / wt - vec3<f32>(my); let sm = p.nr.yzw * sqrt(w2) / wt;
  let m = max(vec3<f32>(my) + dv * dv * dv / max(dv * dv + sm * sm, vec3<f32>(1e-30)), vec3<f32>(0.0));
  let ml = dot(m, p.luma.xyz);
  return select(vec3<f32>(y), y * m / ml, ml > ${wf(NR_Y_MIN)});   // nothing to tell: grey
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (f32(id.x) >= p.regionW || f32(id.y) >= p.regionH) { return; }
  let pos = p.origin + vec2<f32>(f32(id.x), f32(id.y));
  let d = pos - p.axis;
  let r = length(d);
  let g = coverage(min(r / p.rMax, 1.0));      // one curve drives both effects
  var c: vec3<f32>;
  if (p.dR > 0.0 && r > 0.5) {
    let u = vec2<f32>(d.x / r, d.y / r * ${ANISO_Y});
    let oR = p.dR * g; let oB = p.dB * g; let L = p.blur * g;
    if (L < 0.5) {
      c = vec3<f32>(clean(pos + u * oR).r, clean(pos).g, clean(pos + u * oB).b);
    } else {
      // Smear each channel along its own radial displacement (G too, at zero offset).
      let taps = i32(min(${CA_TAPS}.0, max(3.0, ceil(L) + 1.0)));
      let step = L / f32(taps - 1); let half = L * 0.5;
      var acc = vec3<f32>(0.0);
      for (var t = 0; t < taps; t++) {
        let o = f32(t) * step - half;
        acc += vec3<f32>(clean(pos + u * (oR + o)).r, clean(pos + u * o).g, clean(pos + u * (oB + o)).b);
      }
      c = acc / f32(taps);
    }
  } else {
    c = clean(pos);
  }
  // Nitidezza (SHARP_UM): see the constants. p.fx.z = the slider (> 0) / - SHARP_SOFT x slider.
  if (p.fx.z != 0.0) {
    let R = max(${wf(SHARP_UM)} * p.fx.w, 0.7);
    let lc = log2(max(dot(at(pos).rgb, p.luma.xyz), 1e-5));
    var s1 = 0.0; var s2 = 0.0; var lo = lc; var hi = lc;
    for (var t = 0; t < 8; t++) {
      let a1 = f32(t) * 0.7853982;
      let q1 = log2(max(dot(at(pos + vec2<f32>(cos(a1), sin(a1)) * R).rgb, p.luma.xyz), 1e-5));
      let q2 = log2(max(dot(at(pos + vec2<f32>(cos(a1 + 0.3926991), sin(a1 + 0.3926991)) * 2.0 * R).rgb, p.luma.xyz), 1e-5));
      s1 += q1; s2 += q2; lo = min(lo, q1); hi = max(hi, q1);
    }
    let d = lc - (lc + 0.6 * s1 + 0.25 * s2) / (1.0 + 0.6 * 8.0 + 0.25 * 8.0);
    var dl = p.fx.z * d;
    if (p.fx.z > 0.0) {
      let thr = max(${wf(GRIT_SIGMAS)} * gritAt(lc), ${wf(SHARP_T0)} * clamp(exp2(0.5 * (-2.47 - lc)), 1.0, 4.0) * max(p.fx.w / ${wf(SHARP_KPX_REF)}, 0.5));
      let gate = smoothstep(thr, 3.0 * thr, abs(d));
      dl = p.fx.z * (clamp(lc + ${wf(SHARP_MAX)} * d * gate, lo - ${wf(SHARP_TOL)}, hi + ${wf(SHARP_TOL)}) - lc);
    }
    c *= exp2(dl);
  }
  // Texture = micro-contrast (MICRO_UM): local contrast in log luminance at the
  // scale of film adjacency (developer / DIR inhibitor diffusion at edges).
  // Midtone-weighted. Bipolar: < 0 flattens micro-tones.
  if (p.fx.y != 0.0) {
    let l0 = log2(max(dot(c, p.luma.xyz), 1e-5));
    let mid = exp(-pow((l0 + 2.47) / ${wf(MICRO_MID_STOPS)}, 2.0));   // midtones (log2 0.18 = -2.47)
    var d = l0 - areaMean(pos, l0, p.fx.x, ${wf(MICRO_K)});
    if (p.fx.y > 0.0) { let n = max(${wf(GRIT_SIGMAS)} * gritAt(l0), 1e-7); d *= smoothstep(n, 3.0 * n, abs(d) + 1e-6); }   // the noise is not texture
    c *= exp2(clamp(d * p.fx.y * mid, -0.4, 0.4));
  }
  // Chiarezza = local midtone contrast (CLAR_UM): the small area's log luminance (la: what Texture calls the base) pushed away from (> 0) or
  // towards (< 0) the wider one's, midtone-weighted, capped; the detail within the small area rides along as it is.
  if (p.l0.w != 0.0) {
    let l0 = log2(max(dot(c, p.luma.xyz), 1e-5));
    let la = areaMean(pos, l0, p.fx.x, ${wf(CLAR_K)});
    let mid = exp(-pow((la + 2.47) / ${wf(CLAR_MID_STOPS)}, 2.0));
    c *= exp2(clamp((la - areaMean(pos, la, ${wf(CLAR_UM)} * p.fx.w, ${wf(CLAR_K)})) * p.l0.w * mid, -${wf(CLAR_CAP)}, ${wf(CLAR_CAP)}));
  }
  // JPEG: display → scene (color.js), a common gain on max(R,G,B). A raw frame is scene-linear already.
  if (p.luma.w > 0.5) { c *= displayGain(max(c.r, max(c.g, c.b))); }
  // Exposure: Esposizione, minus Interno's underexposure, plus the DNG baseline, as scene light before the film.
  c *= p.expo;
  var gainOut = p.scale;
  if (p.depth > 0.0) {
    let lost = p.depth * g;                    // fraction of light the lens loses here
    gainOut *= 1.0 - lost;
  }
  c = vec3<f32>(dot(p.m0.xyz, c), dot(p.m1.xyz, c), dot(p.m2.xyz, c));
  // Vividezza (VIB_*): on the light reaching the film (lens gain included), before the scene's light (l0..l2).
  if (p.vib.x > 0.0 && gainOut > 0.0) { c = vibrance(c * gainOut) / gainOut; }
  let i = (id.y * u32(p.regionW) + id.x) * 3u;
  c = vec3<f32>(dot(p.l0.xyz, c), dot(p.l1.xyz, c), dot(p.l2.xyz, c));
  c *= gainOut;
  if (p.ax.w > 0.0) { c += leak(pos); }
  outBuf[i] = c.r; outBuf[i + 1u] = c.g; outBuf[i + 2u] = c.b;
}`;

// Variants of the pass built by text substitution: every anchor must be found, or the variant would silently be the plain pass.
const patch = (src, from, to) => { if (!src.includes(from)) throw new Error(`INPUT_WGSL: anchor not found: ${from.trim()}`); return src.replace(from, to); };
// v4 Hyper Tone (Frontier): the same pass with its map's light part on the scene (hypertone.js hyperWGSL), riding after the LUT.
export const INPUT_WGSL_HT = patch(patch(INPUT_WGSL, 'fn chromaLift(pos: vec2<f32>) -> f32 { return 0.0; }',
  `${hyperWGSL('inv', DISPLAY_GAIN_LUT.length, 'p.frame')}\nfn chromaLift(pos: vec2<f32>) -> f32 { return hyperLift(pos); }`),
  '\n  c *= p.expo;\n', `\n  c *= hyperGain(pos, dot(c, p.luma.xyz) + max(${wf(NOISE_FLOOR_SIGMAS)} * p.nr.x, ${wf(NR_Y_MIN)}));\n  c *= p.expo;\n`);

const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const NO_LEAK = new Float32Array(LEAK_FLOATS);
const UNIFORM_FLOATS = 72 + LEAK_FLOATS;
/** Where INPUT_WGSL's `win` (x, y, side) sits in its uniform. */
export const WINDOW_AT = 68;

// The part of a full-resolution frame an export tile reads (INPUT_WGSL `win`): the engine keeps the frame in a buffer and copies
// this much of it into a texture for each tile (wgpu_backend.rs FullFrame).
/** How far (px) from its own position the pass samples: the farthest tap of the stages above, whichever are on, and the bilinear
 * footprint. `lift`: Hyper Tone's largest lift (EV), which widens the colour-noise rings. */
function tapReach(geo, kpx, { clarity, texture, sharp, jpeg, lift }) {
  const rs = Math.max(1, kpx / PREVIEW_KPX), rings = 0.5 + 0.65 * 2, box = 0.35 * Math.SQRT2;   // Texture / Chiarezza: 3 rings + box4
  const ringed = (um) => Math.max(um * kpx, 1) * (rings + box) + 1;
  return 2 + Math.max(
    (Math.max(geo.dR, Math.abs(geo.dB)) + geo.blur / 2) * ANISO_Y + Math.max(   // the lens's taps, each cleaned (`clean`)
      CHROMA_R2 * rs * (jpeg ? CHROMA_JPEG : 1) + 2 * lift * CHROMA_LIFT_UM * kpx,
      lift > 0 ? ((NR_GRID - 1) / 2 * NR_PITCH * rs + 0.5) * Math.SQRT2 : 0),
    sharp ? 2 * Math.max(SHARP_UM * kpx, 0.7) : 0,
    texture ? ringed(MICRO_UM) : 0,
    clarity ? ringed(CLAR_UM) : 0);
}
/** The window [x, y, side] of the W×H source frame for the tile (x0, y0, w, h) of its output frame, the largest tile being
 * `span` px a side: all of the frame the tile's taps (`reach` px away at most) fall on. The side is the same for every tile. */
function sourceWindow(W, H, tilt, { ox, oy }, x0, y0, w, h, span, reach) {
  const [a, b] = tiltCoef(W, H, tilt) || [1, 0], cx = (W - 1) / 2, cy = (H - 1) / 2;
  const side = Math.ceil((Math.abs(a) + Math.abs(b)) * span + 2 * reach);
  // the tile's centre in the source (tilt.js frameMap)
  const dx = x0 + (w - 1) / 2 + ox - cx, dy = y0 + (h - 1) / 2 + oy - cy, mx = cx + a * dx + b * dy, my = cy + a * dy - b * dx;
  const at = (m, max) => Math.max(0, Math.min(max - side, Math.round(m - (side - 1) / 2)));
  return [at(mx, W), at(my, H), side];
}

/**
 * Uniforms of INPUT_WGSL for the region (x0, y0, w, h) of a W×H frame, scaled by `scale`
 * (lens gain); same contract as lens.js extractLens. `space`: primaries of the frame,
 * 'srgb' | 'p3' | 'rec2020' (a raw frame, already scene-linear: no display→scene inverse).
 * `expo`: scene exposure gain; `light`: the scene's light, a 3x3 in the engine input space (rows); `vibrance`: Vividezza 0..1;
 * `tilt`: Raddrizza angle in degrees (tilt.js; 0: no transform); `crop`: Ritaglia (tilt.js; FULL: the whole frame). W×H is the
 * source frame, the region and the lens are in the output frame (the crop). `held`: the size of the frame the engine
 * holds, when W×H reads it as a smaller one (the reduced preview). `grit`: grit.js's noise, at the pitch of W×H. `tile`: null when the texture holds the whole frame (the
 * preview), or { span, lift } for a tile of the full-resolution one (sourceWindow, tapReach): the window it needs is at WINDOW_AT.
 */
export function inputUniform(W, H, space, x0, y0, w, h, scale, lens, expo, clarity = 0, texture = 0, light = IDENTITY, sharp = 0, vibrance = 0, tilt = 0, crop = FULL, noise = [0, 0, 0, 0], held = { w: W, h: H }, tile = null, grit = 0, leak = NO_LEAK) {
  // W×H: the source frame; the output frame (lens, region, µm scale) is its crop (tilt.js)
  const { ox, oy, w: OW, h: OH } = cropPx(W, H, crop);
  const kpx = Math.max(OW, OH) / FRAME_UM;   // frame px per µm
  const geo = lensGeometry(OW, OH, lens), M = space === 'p3' ? P3_TO_REC2020 : IDENTITY, ab = tiltCoef(W, H, tilt);
  const win = tile ? sourceWindow(W, H, tilt, { ox, oy }, x0, y0, w, h, tile.span, tapReach(geo, kpx, { clarity, texture, sharp, jpeg: space !== 'rec2020', lift: tile.lift })) : [0, 0, 0];
  const u = new Float32Array([
    OW, OH, x0, y0,
    geo.cx, geo.cy, geo.rMax, geo.falloff,
    geo.dR, geo.dB, geo.blur, geo.depth,
    scale, expo, w, h,
    ...M[0], 0, ...M[1], 0, ...M[2], 0,
    MICRO_UM * kpx, texture * MICRO_MAX, sharp * (sharp > 0 ? 1 : SHARP_SOFT), kpx,
    ...light[0], clarity * (clarity > 0 ? CLAR_UP : CLAR_DOWN), ...light[1], 0, ...light[2], 0,
    ...LUMA[space], space === 'rec2020' ? 0 : 1,
    Math.max(0, Math.min(1, vibrance)), space === 'srgb' ? 1 : 0, grit, 0,
    ...(ab ? [ab[0], ab[1], 1, 0] : [0, 0, 0, 0]),
    ox, oy, W, H,
    ...noise,
    held.w, held.h, 0, 0,
    ...win, 0,
    ...leak,
  ]);
  if (u.length !== UNIFORM_FLOATS) throw new Error('inputUniform: layout drift');
  return u;
}
