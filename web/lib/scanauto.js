// The scanner's Auto (6.25): the operator's keys a photo asks for, so that its tones fall where real lab scans have them.
// AutoSetup (engine) already sets the density and the colour as the machines do; Gradazione, the tones and Hyper Tone stayed at 0 on every
// photo, a flat one or a backlit one alike. Here the photo is rendered small with a few keys and the least movement that brings it within
// REAL's limits is taken; a photo already inside is left as the machine prints it.

import { LIN8 } from './color.js';

/** L* at QUANTILES of the frame in real scans: 20 Gold 200 frames of one lab's Frontier (samples/kg200), their 10th and 90th percentiles. The
 * lower quarter's low end is the lowest of the 20 (10): a photo with its dark side is not a fault. */
export const QUANTILES = [0.05, 0.25, 0.5, 0.95, 0.99];
const REAL = [[3, 27], [10, 54], [44, 71], [80, 96], [88, 98]];
// How much each counts: the mid tone least, a low-key photo is a choice of who took it (AutoSetup's density already weighed it). Choices.
const WEIGHT = [1, 1, 0.35, 1, 0.5];
const OUTSIDE = 10;      // L* outside a limit that costs 1
const ENOUGH = 0.05;     // cost under which the photo is left alone (one limit missed by ~2 L*): it does not show, and costs one render. By eye
const GAIN = 1e-3;       // the least a step must take off the cost to be kept
const MOVE = 0.12;       // cost of a key at its furthest (squared): a key moves only for what shows. By eye on nine photos
/** The keys, in the order Auto tries them (Hyper Tone first: it brings back the picture's own detail, the print's keys only move tones), and how
 * far it takes them: short of the sliders' ends, where a print shows the hand (Densità +2 washed skies, Gradazione Soft2 went flat). Choices, by
 * eye on nine photos. Hyper Tone is the Frontier's. */
const KEYS = { htLo: [0, 3], htHi: [0, 3], labLo: [-3, 3], labGrad: [-1, 3], labHi: [-3, 3], labD: [-1, 1] };
export const AUTO_KEYS = Object.keys(KEYS);
/** How far (L*) a step's effect may be from the one of the same step seen earlier in the search, with the other keys elsewhere: a part of the effect
 * `e`, and a fixed part. 96 % of 2085 repeats measured within it (20 photos, 3 stocks, both labs), and the bound it serves asks all five tones to err the
 * helpful way at once: the keys stayed the same on all of them. A fixed part of 0.1 sends the search elsewhere on 3 of those 120. */
const drift = (e) => 0.25 * Math.abs(e) + 0.25;
export const AUTO_PX = 240;   // long side of the trial renders: percentiles of the frame, no detail needed

/** L* (0-100) at QUANTILES of an RGBA display image. */
export function tones(data) {
  const n = data.length / 4, y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) y[i] = 0.2126 * LIN8[data[j]] + 0.7152 * LIN8[data[j + 1]] + 0.0722 * LIN8[data[j + 2]];
  y.sort();
  return QUANTILES.map((q) => { const v = y[Math.round(q * (n - 1))]; return v > 0.008856 ? 116 * Math.cbrt(v) - 16 : 903.3 * v; });
}

const SHOWS = 1.5;       // L* a part of the picture moves for Auto to say so: about what the eye tells on large areas. By eye
/** What Auto did in plain words (the start of the sentence is the interface's), from the tones before and after, not from the keys: they pull
 * against each other (a sunset's Tono ombre -1 with Gradazione +3 leaves its blacks where they were). */
export function autoDid({ from, to }) {
  const by = (...i) => i.reduce((s, k) => s + to[k] - from[k], 0) / i.length, say = (d, up, down) => (d > SHOWS ? up : d < -SHOWS && down);
  return [say(by(0, 1), 'aperto le ombre', 'scurito le ombre'), say(by(2), 'schiarito i mezzi toni', 'scurito i mezzi toni'), say(by(3, 4), 'ravvivato le luci', 'abbassato le luci')].filter(Boolean);
}

/** The keys for a photo. `measure(keys)`: its tones with them (async); `hyper`: the scanner has Hyper Tone; `dim`: the light was little (a night, a
 * sunset), its dark stays dark. Resolves { keys, from, to, tries }. */
export async function scanAuto(measure, { hyper, dim }) {
  const range = { ...KEYS, ...(hyper ? {} : { htLo: [0, 0], htHi: [0, 0] }), ...(dim ? { htLo: [0, 0], labD: [-1, 0] } : {}) }, seen = new Map();
  /** What the keys alone cost, whatever the photo. */
  const moving = (k) => AUTO_KEYS.reduce((a, i) => a + MOVE * (k[i] / Math.max(-KEYS[i][0], KEYS[i][1])) ** 2, 0);
  const low = (i) => (dim && i < 3 ? 0 : REAL[i][0]), idOf = (k) => AUTO_KEYS.map((i) => k[i]).join();
  /** The cost of the keys `k` with the tones `t`; `slack`: the least it can be with each tone that far from its `t`. */
  const costOf = (k, t, slack) => t.reduce((a, v, i) => a + WEIGHT[i] * (Math.max(low(i) - v - (slack?.[i] ?? 0), v - REAL[i][1] - (slack?.[i] ?? 0), 0) / OUTSIDE) ** 2, moving(k));
  const cost = async (k) => {
    const id = idOf(k);
    if (!seen.has(id)) { const t = await measure(k); seen.set(id, { t, c: costOf(k, t) }); }
    return seen.get(id);
  };
  const steps = new Map();   // what each step of a key (from its lower value to the next) last did to the tones
  let keys = Object.fromEntries(AUTO_KEYS.map((i) => [i, 0])), best = await cost(keys);
  const from = best.t;
  // key by key, each as far as it still helps, again until a whole round moves none. A photo within the limits costs one render.
  for (let moved = best.c > ENOUGH; moved;) {
    moved = false;
    for (const i of AUTO_KEYS) for (const d of [-1, 1]) {
      for (let v = keys[i] + d; v >= range[i][0] && v <= range[i][1]; v += d) {
        const k = { ...keys, [i]: v };
        if (moving(k) > best.c) break;   // it cannot win, whatever its picture: no render for it
        const step = `${i} ${Math.min(v, v - d)}`, did = steps.get(step);
        if (did && !seen.has(idOf(k)) && costOf(k, best.t.map((t, q) => t + d * did[q]), did.map(drift)) > best.c - GAIN) break;   // nor going by what the step did before
        const r = await cost(k);
        steps.set(step, r.t.map((t, q) => d * (t - best.t[q])));
        if (r.c > best.c - GAIN) break;
        keys = k; best = r; moved = true;
      }
    }
  }
  return { keys, from, to: best.t, tries: seen.size };
}
