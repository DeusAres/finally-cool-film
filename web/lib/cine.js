// A video is developed as a photo is (app.js), with a movie camera's film: its width, its speed, and what the camera and a projector-worn film add. All
// amounts are choices, by eye: nothing here is measured on real footage yet. Sizes are on the film (µm), so a smaller film shows them larger, as its grain.
import { rng } from './util.js';

/** The app's word for a video among the photos. */
export const isMovie = (f) => /^video\//.test(f.type) || /\.(mp4|mov|m4v)$/i.test(f.name);
/** "3 foto", "1 video", "2 foto e 1 video": `n` of them, `movies` of which videos. */
export const howMany = (n, movies = 0) => [n > movies || !movies ? `${n - movies} foto` : '', movies ? `${movies} video` : ''].filter(Boolean).join(' e ');
/** `s` seconds as m:ss, or m:ss,d. */
export function clock(s, tenths = false) {
  const k = tenths ? 10 : 1, n = Math.round(s * k), m = Math.floor(n / (60 * k)), left = (n - m * 60 * k) / k;
  return `${m}:${left.toFixed(tenths ? 1 : 0).padStart(tenths ? 4 : 2, '0').replace('.', ',')}`;
}

// mm: the picture's width, from memory (not checked against the SMPTE standards). fps: home Super 8 ran at 18, sound film at 24 (common knowledge, likewise).
// aspect: the picture's shape on the screen, [short, long] as Ritaglia writes it (user 2026-12-28: not 16:9), upright for a clip shot upright: where the crop starts.
// lens: where Aberrazione and Vignettatura start (their sliders' values): a small camera's zoom is the worst; the photo camera's is a phone photo's (phonelens.js).
// weave: how far the frame wanders in the gate, µm (sigma); flicker: EV (sigma); dust: specks a frame; scratch: share of the time a scratch runs.
export const GAUGES = [
  { mm: 5.79, name: 'Super 8', fps: 18, aspect: [3, 4], lens: { ca: 0.74, vignette: 0.6 }, weave: 9, flicker: 0.035, dust: 1.4, scratch: 0.25 },
  { mm: 10.26, name: '16 mm', fps: 24, aspect: [3, 4], lens: { ca: 0.65, vignette: 0.5 }, weave: 7, flicker: 0.018, dust: 0.6, scratch: 0.1 },
  { mm: 24.89, name: '35 mm cinema', fps: 24, aspect: [1, 1.85], lens: { ca: 0.45, vignette: 0.32 }, weave: 6, flicker: 0.008, dust: 0.25, scratch: 0.03 },
  { mm: 36, name: '35 mm foto', fps: 24, aspect: [2, 3], lens: { ca: 0.6, vignette: 0.45 }, weave: 0, flicker: 0, dust: 0.25, scratch: 0 },
];
/** A video's own sliders and where they start: Formato (GAUGES; the 16 mm holds wide shots too, user 2026-12-28), Usura (WEAR_FULL times the amounts above at
 * 1; at the start, once), Punto (which moment of the clip is on screen, a share of it). */
export const CINE_BASE = { gauge: 1, wear: 0.4, moment: 0.5 };
export const WEAR_FULL = 2.5;
// Punto moves by a whole part of a second, the first of these that crosses the clip in STEPS or fewer (choices): a fifth of a second on 20 s, a second on a minute and a half.
const MOMENT_S = [0.1, 0.2, 0.5, 1, 2, 3, 6], STEPS = 100;
const secondsBy = (length) => MOMENT_S.find((s) => length / s <= STEPS) ?? length / STEPS;
/** Punto at the share `v` of a clip of `length` seconds, in words: with tenths where it moves by them. */
export const momentSays = (v, length) => clock(v * length, secondsBy(length) < 1);
/** Its step, a share of the clip: an even part of it, so that the middle, where it starts, is one of its places. */
export const momentStep = (length) => 1 / (2 * Math.max(1, Math.round(length / secondsBy(length) / 2)));
/** Its wheel (ruler.js tiltRuler): time from the clip's start, a number every ten steps. px a step: a short clip's steps are wider apart (choices, as wheelOf's). */
export function momentWheel(length) {
  const by = secondsBy(length) / length, few = by > 1 / 45;
  return { origin: 0, from: 0, snap: 0, tick: few ? by : 2 * by, big: 10 * by, px: (few ? 9 : 4.5) / by };
}
const SLOW = 0.9;          // the weave's memory from a frame to the next: it wanders, with a fresh jolt on top (JOLT of it)
const JOLT = 0.35;
const SPECK_UM = [5, 22];  // a speck's radius
const HAIR = 0.12;         // the share of specks that are a short hair
const SCRATCH_S = 1.2, SCRATCH_UM = 5;

const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

/** The wear of one clip (`seed`), for a W x H cut of a picture with `k` px a µm of film: `next()` gives each frame's in turn, { dx, dy (whole px: moved by a
 * part of one the grain would blur), ev, marks }. */
export function wearOf(gauge, amount, seed, W, H, k) {
  const R = rng(seed), sigma = gauge.weave * amount * k, step = Math.sqrt(1 - SLOW * SLOW);
  let x = 0, y = 0, scratch = null;
  const near = (v) => Math.max(-3, Math.min(3, v));
  return {
    reach: Math.ceil(3 * sigma * (1 + JOLT)),   // the furthest a frame goes
    next() {
      x = near(SLOW * x + step * gauss(R)); y = near(SLOW * y + step * gauss(R));
      const marks = [];
      for (let n = gauge.dust * amount; n > 0; n--) {
        if (R() >= n) continue;
        const r = (SPECK_UM[0] + (SPECK_UM[1] - SPECK_UM[0]) * R() ** 3) * k, a = R() * 2 * Math.PI;
        if (R() < HAIR) {   // specks in a row along a bent line
          let hx = R() * W, hy = R() * H, turn = a;
          for (let i = 0; i < 14; i++) { marks.push({ x: hx, y: hy, rx: 3.2 * k, ry: 3.2 * k, a: 0, v: 0.5 }); hx += Math.cos(turn) * 5 * k; hy += Math.sin(turn) * 5 * k; turn += (R() - 0.5) * 0.7; }
        } else marks.push({ x: R() * W, y: R() * H, rx: r, ry: r * (0.45 + 0.55 * R()), a, v: 0.55 + 0.4 * R() });
      }
      if (scratch && --scratch.left <= 0) scratch = null;
      const life = SCRATCH_S * gauge.fps, start = gauge.scratch * amount / life;
      if (!scratch && R() < start) scratch = { x: R() * W, left: life * (0.4 + 1.2 * R()), v: 0.1 + 0.22 * R() };
      if (scratch) { scratch.x += gauss(R) * 1.5 * k; marks.push({ scratch: true, x: scratch.x, r: Math.max(0.6, SCRATCH_UM * k / 2), v: scratch.v * (0.75 + 0.5 * R()) }); }
      return { dx: Math.round(sigma * (x + JOLT * near(gauss(R)))), dy: Math.round(sigma * (y + JOLT * near(gauss(R)))), ev: gauge.flicker * amount * near(gauss(R)), marks };
    },
  };
}

/** The marks on the developed picture `px` (RGBA): light, as dirt and scratches on a negative print. */
export function drawMarks(px, W, H, marks) {
  const put = (x, y, v) => { const i = 4 * (y * W + x); for (let c = 0; c < 3; c++) px[i + c] += (238 - px[i + c]) * v; };
  for (const m of marks) {
    if (m.scratch) {
      const x0 = Math.max(0, Math.floor(m.x - m.r - 1)), x1 = Math.min(W - 1, Math.ceil(m.x + m.r + 1));
      for (let x = x0; x <= x1; x++) { const v = m.v * Math.min(1, Math.max(0, m.r + 0.5 - Math.abs(x - m.x))); if (v > 0) for (let y = 0; y < H; y++) put(x, y, v); }
      continue;
    }
    const e = Math.max(m.rx, m.ry) + 1.5, c = Math.cos(m.a), s = Math.sin(m.a);
    for (let y = Math.max(0, Math.floor(m.y - e)); y <= Math.min(H - 1, m.y + e); y++) for (let x = Math.max(0, Math.floor(m.x - e)); x <= Math.min(W - 1, m.x + e); x++) {
      const u = (c * (x - m.x) + s * (y - m.y)) / m.rx, w = (c * (y - m.y) - s * (x - m.x)) / m.ry, d = (1 - Math.hypot(u, w)) * Math.min(m.rx, m.ry) / 1.5 + 0.5;   // soft over 1.5 px
      if (d > 0) put(x, y, m.v * Math.min(1, d));
    }
  }
}

// The light leak of a film that runs (Light leak, lib/leak.js: `amount` its slider): the reel's two ends, fogged as it was loaded, and one now and then between them.
// By eye, as the rest.
const END_S = 0.7, LEAK_EVERY_S = 3.5, LEAK_S = 0.9;
/** At `t` s of `length`: { amount: times the slider's, n: which leak (each its own drawing) }. */
export function leakAt(t, length, seed) {
  const end = Math.min(t, length - t);
  if (end < END_S) return { amount: (1 - Math.max(0, end) / END_S) ** 2, n: t < length / 2 ? 0 : 1 };
  const n = Math.floor(t / LEAK_EVERY_S), R = rng(seed + n * 7919), f = (t - n * LEAK_EVERY_S - R() * (LEAK_EVERY_S - LEAK_S)) / LEAK_S;
  return { amount: f > 0 && f < 1 ? Math.sin(Math.PI * f) ** 2 : 0, n: n + 2 };
}

// The width frames are read and written at is a multiple of this, px. The converter pads its rows to it (vendor/fcv nv12Stride) and says so in the frame's
// layout; Safari does not listen: at 1998 px (35 mm cinema from a 4K clip) every row slid by 2 (the user's iPhone, 2026-12-29). No padding, nothing to slide.
export const STRIDE = 4;
