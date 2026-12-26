// Light leak: light that got to the film past the camera's back or the cassette, EXPOSURE added in linear light before the
// emulsion (the input pass's last step, lens-gpu.js), so each stock develops it its own way, under its own grain.
//
// Shapes and sizes from 20 real leaks on colour negative (2026-12-26, user: "prendi esempio da qualcosa di esistente"; lab and repair pages,
// measured on the scans, x along the film as a share of the frame's long side):
//   - banda: a band across the film, FWHM 0.024-0.15, one side 3-7 times softer than the other, 0-2 faint companions;
//   - vampata: from one end over 0.2-0.65 of the frame, flat, then an edge 0.01-0.05 wide, 1-4 degrees off square;
//   - bordo: from a long side, burnt to yellow in its first 0.01-0.08, a red tail to ~0.5, lumpy.
// The colour is the dose's: light from behind meets the red-sensitive layer first (LEAK_LIGHT), and the film turns more of it from red to orange
// to yellow by itself (the real ones: 44,11,12 -> 184,44,14 -> 238,148,10 -> 253,244,172 on a dark scene).
import { REC2020_TO_SRGB } from './color.js';
import { rng } from './util.js';

export const LEAK_KINDS = ['Banda', 'Vampata', 'Bordo'];
const MAX_LEAKS = 3;
const LEAK_LIGHT = [1, 0.27, 0];       // its R G B, linear Rec.2020 (a raw's engine input), fitted to that ladder on Gold 200 with the lab scanners; less green
                                       // stays pink, more goes to yellow at once
const LEAK_SRGB = REC2020_TO_SRGB.map((r) => r.reduce((a, m, i) => a + m * LEAK_LIGHT[i], 0));   // the same light in a JPEG's (sRGB primaries)
const DOSE = 2;                      // red exposure of the main leak's middle at amount 1 (mid grey is 0.18)
const WAVE = 0.2, SWELL = 0.35, WAVE_OF = 0.12;   // how far its line and its width wander, x its size (at most WAVE_OF of the frame) x `lump`. Visual, against the real ones

const between = (R, a, b) => a + (b - a) * R();
/** The leaks of draw `n` (its kind n mod 3) for the photo `seed`: [{ from, size, e0, e1, tilt, dose, lean, lump, across, ph }], in shares of the film's
 * long side (`across`: of its short side): light between `from` and `from + size`, its edges e0 and e1 wide (logistic). */
export function leaksOf(seed, n) {
  const R = rng((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0); for (let i = 0; i < 4; i++) R();
  const kind = n % LEAK_KINDS.length, far = R() < 0.5, ph = () => [R(), R(), R()];
  const flip = (l) => (far ? { ...l, from: 1 - l.from - l.size, e0: l.e1, e1: l.e0 } : l);
  if (kind === 0) {
    const size = between(R, 0.025, 0.11), soft = between(R, 3, 7), e = size * between(R, 0.05, 0.1), from = between(R, 0.08, 0.7);
    const main = { from, size, e0: e, e1: e * soft, tilt: between(R, -0.03, 0.03), dose: between(R, 0.7, 1.1), lean: between(R, -0.9, 0.9), lump: 0.35, across: 0, ph: ph() };
    const out = [flip(main)];
    for (let k = Math.floor(R() * MAX_LEAKS); k > 0; k--) {
      const s = size * between(R, 0.4, 1.4);
      out.push(flip({ ...main, from: from + (R() < 0.7 ? size + between(R, 0.03, 0.16) : -s - between(R, 0.03, 0.12)), size: s, e0: s * 0.25, e1: s * 0.35, dose: main.dose * between(R, 0.03, 0.12), ph: ph() }));
    }
    return out;
  }
  if (kind === 1) {
    const size = between(R, 0.2, 0.6);
    return [flip({ from: -0.3, size: size + 0.3, e0: 0.01, e1: between(R, 0.004, 0.02), tilt: between(R, -0.07, 0.07), dose: between(R, 0.35, 0.8), lean: between(R, -0.5, 0.5), lump: 0.15, across: 0, ph: ph() }),
      flip({ from: -0.2, size: 0.2 + size * between(R, 0.1, 0.5), e0: 0.01, e1: size * 0.15, tilt: 0, dose: between(R, 0.2, 0.9), lean: 0, lump: 0.3, across: 0, ph: ph() })];
  }
  const core = between(R, 0.0, 0.05), ps = ph();
  return [flip({ from: -0.3, size: 0.3 + core, e0: 0.01, e1: between(R, 0.02, 0.035), tilt: 0, dose: between(R, 1.6, 2.6), lean: between(R, -0.8, 0.8), lump: 0.9, across: 1, ph: ps }),
    flip({ from: -0.3, size: 0.3 + core, e0: 0.01, e1: between(R, 0.08, 0.13), tilt: 0, dose: between(R, 0.3, 0.6), lean: between(R, -0.6, 0.6), lump: 0.7, across: 1, ph: ps })];
}

/** The draw after `n` (#leakDraw, 0..998: 999 draws, so that the kinds keep their turn over the end). */
export const nextLeak = (n) => (n + 1) % 999;

/** Uniform floats of the pass (LEAK_STRUCT): the film's coordinates from an output px (the frame turned `rot` quarters), its light in the
 * engine input's primaries (`srgb`, else Rec.2020), then 3 vec4 a leak. */
export const LEAK_FLOATS = 12 + 12 * MAX_LEAKS;
export function leakUniform(leaks, amount, W, H, rot, srgb) {
  const u = new Float32Array(LEAK_FLOATS);
  if (!(amount > 0)) return u;
  // where the photo's own (0..1) axes are on the turned frame; then the long one is the film's travel
  const own = [[[1 / W, 0, 0], [0, 1 / H, 0]], [[0, 1 / H, 0], [-1 / W, 0, 1]], [[-1 / W, 0, 1], [0, -1 / H, 1]], [[0, -1 / H, 1], [1 / W, 0, 0]]][rot & 3];
  const wide = (rot & 1 ? H : W) >= (rot & 1 ? W : H), [x, y] = (wide ? own : [own[1], own[0]]).map(([a, b, c]) => [a, b, c + (a + b) / 2]);   // of a pixel's middle: the export's are smaller
  u.set([...x, leaks.length, ...y, 0, ...(srgb ? LEAK_SRGB : LEAK_LIGHT), 0]);
  leaks.forEach((l, i) => u.set([l.from, l.size, l.e0, l.e1, l.tilt, l.dose * DOSE * amount * amount, l.lean, l.lump, l.across, ...l.ph], 12 + 12 * i));   // squared: a faint veil has room on the slider
  return u;
}

/** Its members in the pass's uniform, after the others. */
export const LEAK_STRUCT = `ax: vec4<f32>, ay: vec4<f32>, al: vec4<f32>, lk: array<vec4<f32>, ${3 * MAX_LEAKS}>,   // Light leak (leak.js)`;
export const LEAK_WGSL = /* wgsl */`
fn leak(pos: vec2<f32>) -> vec3<f32> {
  let q = vec3<f32>(pos, 1.0); let film = vec2<f32>(dot(p.ax.xyz, q), dot(p.ay.xyz, q));
  var dose = 0.0;
  for (var i = 0; i < i32(p.ax.w); i++) {
    let a = p.lk[3 * i]; let b = p.lk[3 * i + 1]; let c = p.lk[3 * i + 2];
    let s = select(film.x, film.y, c.x > 0.5); let t = select(film.y, film.x, c.x > 0.5);
    let w1 = 0.6 * sin(6.2832 * (1.1 * t + c.y)) + 0.4 * sin(6.2832 * (2.7 * t + c.z));    // slow swellings along it: its line, its width, its light
    let w2 = 0.6 * sin(6.2832 * (1.7 * t + c.z)) + 0.4 * sin(6.2832 * (4.3 * t + c.w));
    let start = a.x + b.x * (t - 0.5) + ${WAVE} * b.w * min(a.y, ${WAVE_OF}) * w1;
    let size = a.y + ${SWELL} * b.w * min(a.y, ${WAVE_OF}) * w2;
    let v = 1.0 / ((1.0 + exp(-clamp((s - start) / a.z, -40.0, 40.0))) * (1.0 + exp(clamp((s - start - size) / a.w, -40.0, 40.0))));
    dose += b.y * v * max(0.0, 1.0 + b.z * (2.0 * t - 1.0)) * max(0.05, 1.0 + b.w * w1);
  }
  return dose * p.al.xyz;
}`;

/** LEAK_WGSL for the app without WebGPU: the leaks `u` (leakUniform) added to the region (x0, y0, w, h) in `rgb`. */
export function addLeakCPU(rgb, x0, y0, w, h, u) {
  const n = u[3], S = Math.sin, T = 2 * Math.PI, edge = (v) => 1 + Math.exp(Math.max(-40, Math.min(40, v)));
  if (!n) return;
  for (let y = 0, j = 0; y < h; y++) {
    for (let x = 0; x < w; x++, j += 3) {
      const X = x0 + x, Y = y0 + y, film = [u[0] * X + u[1] * Y + u[2], u[4] * X + u[5] * Y + u[6]];
      let sum = 0;
      for (let i = 0, k = 12; i < n; i++, k += 12) {
        const [from, len, e0, e1, tilt, dose, lean, lump, across, p0, p1, p2] = u.subarray(k, k + 12), s = film[across], t = film[1 - across];
        const w1 = 0.6 * S(T * (1.1 * t + p0)) + 0.4 * S(T * (2.7 * t + p1)), w2 = 0.6 * S(T * (1.7 * t + p1)) + 0.4 * S(T * (4.3 * t + p2));
        const start = from + tilt * (t - 0.5) + WAVE * lump * Math.min(len, WAVE_OF) * w1, size = len + SWELL * lump * Math.min(len, WAVE_OF) * w2;
        sum += dose / (edge(-(s - start) / e0) * edge((s - start - size) / e1)) * Math.max(0, 1 + lean * (2 * t - 1)) * Math.max(0.05, 1 + lump * w1);
      }
      for (let c = 0; c < 3; c++) rgb[j + c] += sum * u[8 + c];
    }
  }
}
