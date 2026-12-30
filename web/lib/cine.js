// A video is developed as a photo is (app.js), with a movie camera's film: its width, its speed, and what the camera and a projector-worn film add. All
// amounts are choices, by eye: nothing here is measured on real footage yet (the dirt's sizes and shapes are a photo's, dust.js). Sizes are on the film (µm), so a smaller film shows them larger, as its grain.
import { fibrePath, fibreUm, flakeUm, gritUm, lintUm, speckParts } from './dust.js';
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
// weave: how far the frame wanders in the gate, µm (sigma); flicker: EV (sigma); dust: specks a frame; scratch: share of the time a scratch runs;
// hair: share of the time one sits in the camera's gate.
export const GAUGES = [
  { mm: 5.79, name: 'Super 8', fps: 18, aspect: [3, 4], lens: { ca: 0.74, vignette: 0.6 }, weave: 9, flicker: 0.035, dust: 3, scratch: 0.25, hair: 0.12 },
  { mm: 10.26, name: '16 mm', fps: 24, aspect: [3, 4], lens: { ca: 0.65, vignette: 0.5 }, weave: 7, flicker: 0.018, dust: 2, scratch: 0.1, hair: 0.05 },
  { mm: 24.89, name: '35 mm cinema', fps: 24, aspect: [1, 1.85], lens: { ca: 0.45, vignette: 0.32 }, weave: 6, flicker: 0.008, dust: 1.2, scratch: 0.03, hair: 0.01 },
  { mm: 36, name: '35 mm foto', fps: 24, aspect: [2, 3], lens: { ca: 0.6, vignette: 0.45 }, weave: 0, flicker: 0, dust: 1.2, scratch: 0, hair: 0 },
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
const FIBRE = 0.03, FLAKE = 0.15;   // the shares of the dirt that are fibres and flakes: on a Super 8 as it starts, about two and eight a second. The rest is grit, which a phone hardly shows
const HAIR_S = 4;          // how long a hair stays in the gate, about
/** The share of the marks that is dark, by how the film is read: dirt on a negative stops the light that makes the picture and comes out white; on what is
 * projected, a slide or the print itself, it is a shadow. A print carries both, its negative's and its own (half each: a choice). */
const DARK = { print: 0.5, slide: 1 };
const SCRATCH_S = 1.2, SCRATCH_UM = 5;

const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

/** The wear of one clip (`seed`), for a W x H cut of a picture with `k` px a µm of film: `next()` gives each frame's in turn, { dx, dy (whole px: moved by a
 * part of one the grain would blur), ev, marks }. */
export function wearOf(gauge, amount, seed, W, H, k) {
  const R = rng(seed), sigma = gauge.weave * amount * k, step = Math.sqrt(1 - SLOW * SLOW);
  let x = 0, y = 0, scratch = null, hair = null;
  const near = (v) => Math.max(-3, Math.min(3, v));
  return {
    reach: Math.ceil(3 * sigma * (1 + JOLT)),   // the furthest a frame goes
    next() {
      x = near(SLOW * x + step * gauss(R)); y = near(SLOW * y + step * gauss(R));
      const marks = [], v = () => 0.55 + 0.4 * R();
      const fibre = (len, um, px, py, a, dark) => ({ pts: fibrePath(R, len, 0, 0, a).map(([u, w]) => [px + u * k, py + w * k]), w: Math.max(1, um * k), v: v() * Math.min(1, um * k), dark });
      for (let n = gauge.dust * amount; n > 0; n--) {   // sizes and shapes: a still photo's (dust.js)
        if (R() >= n) continue;
        const px = R() * W, py = R() * H;
        if (R() < FIBRE) { marks.push(fibre(fibreUm(R), 4 + 5 * R(), px, py, 2 * Math.PI * R(), R())); continue; }
        marks.push({ parts: speckParts(R, R() < FLAKE ? flakeUm(R) : gritUm(R)).map((p) => ({ x: px + p.dx * k, y: py + p.dy * k, rx: p.rx * k, ry: p.ry * k, a: p.rot })), v: v(), dark: R() });
      }
      // in the gate it hangs in from an edge and shades every frame it stays for: no light there, black on any reader
      if (hair && --hair.left <= 0) hair = null;
      const stay = HAIR_S * gauge.fps;
      if (!hair && R() < gauge.hair * amount / stay) {
        const low = R() < 0.5;
        hair = { left: stay * (0.4 + 1.2 * R()), mark: fibre(lintUm(R), 14 + 14 * R(), R() * W, low ? H : 0, (low ? -1 : 1) * (0.25 + 0.5 * R()) * Math.PI, -1) };
      }
      if (hair) marks.push(hair.mark);
      if (scratch && --scratch.left <= 0) scratch = null;
      const life = SCRATCH_S * gauge.fps, start = gauge.scratch * amount / life;
      if (!scratch && R() < start) scratch = { x: R() * W, left: life * (0.4 + 1.2 * R()), v: 0.1 + 0.22 * R(), dark: R() };
      if (scratch) { scratch.x += gauss(R) * 1.5 * k; marks.push({ scratch: true, x: scratch.x, r: Math.max(0.6, SCRATCH_UM * k / 2), v: scratch.v * (0.75 + 0.5 * R()), dark: scratch.dark }); }
      return { dx: Math.round(sigma * (x + JOLT * near(gauss(R)))), dy: Math.round(sigma * (y + JOLT * near(gauss(R)))), ev: gauge.flicker * amount * near(gauss(R)), marks };
    },
  };
}

/** The marks on the developed picture `px` (RGBA), read by `scanner` (DARK). */
export function drawMarks(px, W, H, marks, scanner) {
  const share = DARK[scanner] ?? 0;
  for (const m of marks) {
    const to = m.dark < share ? 14 : 238;   // not quite the ends: dirt lets a little light through, and has a little on it
    const put = (x, y, v) => { const i = 4 * (y * W + x); for (let c = 0; c < 3; c++) px[i + c] += (to - px[i + c]) * v; };
    if (m.scratch) {
      const x0 = Math.max(0, Math.floor(m.x - m.r - 1)), x1 = Math.min(W - 1, Math.ceil(m.x + m.r + 1));
      for (let x = x0; x <= x1; x++) { const v = m.v * Math.min(1, Math.max(0, m.r + 0.5 - Math.abs(x - m.x))); if (v > 0) for (let y = 0; y < H; y++) put(x, y, v); }
      continue;
    }
    // how much of each pixel the whole mark covers, then once on the picture: its parts overlap
    const spans = m.parts ? m.parts.map((p) => box(p.x, p.y, p.x, p.y, Math.max(p.rx, p.ry) + 1.5)) : m.pts.slice(1).map(([x, y], i) => box(x, y, ...m.pts[i], m.w / 2 + 1));
    const [X0, Y0, X1, Y1] = [0, 1, 2, 3].map((i) => (i < 2 ? Math.max(0, Math.min(...spans.map((b) => b[i]))) : Math.min(i === 2 ? W - 1 : H - 1, Math.max(...spans.map((b) => b[i])))));
    if (X1 < X0 || Y1 < Y0) continue;
    const w = X1 - X0 + 1, cover = new Float32Array(w * (Y1 - Y0 + 1));
    spans.forEach(([x0, y0, x1, y1], i) => {
      const at = m.parts ? inSpeck(m.parts[i]) : onLine(m.pts[i], m.pts[i + 1], m.w / 2);
      for (let y = Math.max(Y0, y0); y <= Math.min(Y1, y1); y++) for (let x = Math.max(X0, x0); x <= Math.min(X1, x1); x++) { const j = (y - Y0) * w + x - X0, c = at(x, y); if (c > cover[j]) cover[j] = Math.min(1, c); }
    });
    cover.forEach((c, j) => { if (c > 0) put(X0 + j % w, Y0 + Math.floor(j / w), m.v * c); });
  }
}
const box = (xa, ya, xb, yb, by) => [Math.floor(Math.min(xa, xb) - by), Math.floor(Math.min(ya, yb) - by), Math.ceil(Math.max(xa, xb) + by), Math.ceil(Math.max(ya, yb) + by)];
/** The cover of a pixel by an ellipse, soft over 1.5 px; one thinner than a pixel covers its share of it. */
function inSpeck({ x: cx, y: cy, rx, ry, a }) {
  const c = Math.cos(a), s = Math.sin(a), r = Math.max(rx, 0.7), q = Math.max(ry, 0.7), thin = rx * ry / (r * q);
  return (x, y) => thin * ((1 - Math.hypot((c * (x - cx) + s * (y - cy)) / r, (c * (y - cy) - s * (x - cx)) / q)) * Math.min(r, q) / 1.5 + 0.5);
}
/** The cover of a pixel by a line from `a` to `b`, `r` px to a side. */
function onLine([ax, ay], [bx, by], r) {
  const dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy || 1;
  return (x, y) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / n)); return r + 0.5 - Math.hypot(x - ax - t * dx, y - ay - t * dy); };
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
