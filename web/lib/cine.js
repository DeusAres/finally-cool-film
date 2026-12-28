// The camera's film in the video trial (web/video.js): its width, its speed, and what a movie camera and a projector-worn film add. All amounts are
// choices, by eye: nothing here is measured on real footage yet. Sizes are on the film (µm), so a smaller film shows them larger, as its grain.
import { rng } from './util.js';
import { lensBase } from './phonelens.js';

// mm: the picture's width, from memory (not checked against the SMPTE standards). fps: home Super 8 ran at 18, sound film at 24 (common knowledge, likewise).
// aspect: the picture's shape on the screen (Super 8 and 16 mm 4:3, the cinema's widescreen 1.85, a photo's 3:2; user 2026-12-28: not 16:9), upright for a clip shot upright.
// weave: how far the frame wanders in the gate, µm (sigma); flicker: EV (sigma); dust: specks a frame; scratch: share of the time a scratch runs.
export const GAUGES = [
  { mm: 5.79, name: 'Super 8', fps: 18, aspect: 4 / 3, weave: 9, flicker: 0.035, dust: 1.4, scratch: 0.25,
    lens: { ca: 0.55, vignette: 0.6, falloff: 0.45, edge: 0.8 } },
  { mm: 10.26, name: '16 mm', fps: 24, aspect: 4 / 3, weave: 7, flicker: 0.018, dust: 0.6, scratch: 0.1,
    lens: { ca: 0.42, vignette: 0.5, falloff: 0.3, edge: 0.5 } },
  { mm: 24.89, name: '35 mm cinema', fps: 24, aspect: 1.85, weave: 6, flicker: 0.008, dust: 0.25, scratch: 0.03,
    lens: { ca: 0.2, vignette: 0.32, falloff: 0.2, edge: 0.25 } },
  { mm: 36, name: '35 mm foto', fps: 24, aspect: 3 / 2, weave: 0, flicker: 0, dust: 0.25, scratch: 0,
    lens: { ca: lensBase('ca', true) ** 2, vignette: lensBase('vignette', true), falloff: 0, edge: 0 } },
];
// lens: lib/lens.js's (ca, vignette, falloff: how late and hard the corners fall) and edge, how soft the corners are (softEdges). A small camera's zoom is the
// worst of them. The photo's is what the app starts a phone photo with (phonelens.js).
export const LENS = [['0', 'Pulita'], ['1', 'Normale'], ['1.5', 'Vecchia']];   // times the lens's amounts
export const WEAR = [['0', 'Nessuno'], ['1', 'Leggeri'], ['2.5', 'Vissuti']];   // times the amounts above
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

// The light that gets in, as [side (0 left, 1 right), height, amount, share over the whole frame], amount as light on the film (1 the mid grey): the reel's two
// ends, fogged as it was loaded, and in between a leak now and then.
export const LIGHT = [['', 'Nessuna'], ['ends', 'Inizio e fine'], ['often', 'Anche in mezzo']];
// By eye, as the rest.
const END_S = 0.7, END_LIGHT = 5, LEAK_EVERY_S = 3.5, LEAK_S = 0.9, LEAK_LIGHT = 1.4;
export function glowAt(kind, t, length, seed) {
  if (!kind) return [0, 0, 0, 0];
  const end = Math.min(t, length - t);
  if (end < END_S) return [t < length / 2 ? 0 : 1, 0.5, END_LIGHT * (1 - Math.max(0, end) / END_S) ** 2, 0.5];
  if (kind !== 'often') return [0, 0, 0, 0];
  const n = Math.floor(t / LEAK_EVERY_S), R = rng(seed + n * 7919), at = R() * (LEAK_EVERY_S - LEAK_S), f = (t - n * LEAK_EVERY_S - at) / LEAK_S;
  return f > 0 && f < 1 ? [R() < 0.5 ? 0 : 1, R(), LEAK_LIGHT * (0.5 + R()) * Math.sin(Math.PI * f) ** 2, 0] : [0, 0, 0, 0];
}

/** The gauge's lens at `amount` (LENS). */
export const lensAt = ({ lens }, amount) => Object.fromEntries(Object.entries(lens).map(([k, v]) => [k, Math.min(1, v * amount)]));

const EDGE_FROM = 0.45, EDGE_SIZE = 520;   // the softness starts at this share of the way to the corner; the blurred copy's long side, px (a choice: about a 4 px blur at 1080p)
/** The corners' lost sharpness, for a picture of cw x ch in the middle of the W x H one: a small copy of the picture on `ctx` drawn back over it, showing toward
 * the corners only. Before the film, unlike the rest of the lens (cinefinish.js): after it, it would blur the grain too. */
export function softEdges(ctx, W, H, edge, [cw, ch]) {
  if (!(edge > 0)) return;
  const k = EDGE_SIZE / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k), c = softEdges.canvas ??= new OffscreenCanvas(w, h);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d', { colorSpace: 'display-p3' }), R = Math.hypot(cw, ch) / 2 * k, g = x.createRadialGradient(w / 2, h / 2, R * EDGE_FROM, w / 2, h / 2, R);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${edge})`);
  x.globalCompositeOperation = 'copy'; x.imageSmoothingQuality = 'medium'; x.drawImage(ctx.canvas, 0, 0, w, h);
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0, W, H);
}
