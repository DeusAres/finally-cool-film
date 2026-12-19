// The film stocks (v4, Base > Pellicola; user 2026-12-17: "sfruttare il più possibile quello che c'è già dentro spektrafilm"):
// spektrafilm's colour negative still-camera profiles (web/data/profiles, copied unchanged from
// github.com/andreavolpato/spektrafilm src/spektrafilm/data/profiles @ 3bb2c2d, 2026-06-07; profile format 0.3.2 like Gold 200's,
// whose file is byte for byte the same there; CC BY-SA 4.0).
// Left out: the slides (Ektachrome, Kodachrome, Velvia, Provia: a positive is not inverted, the scanners here read negatives),
// the cine stocks (Vision3, Vericolor: not what a Frontier / Noritsu lab scans) and Portra 800's push profiles (a development
// choice, not a stock).
// What follows each stock from its profile alone (the engine reads it): spectral sensitivities, density curves, dyes, mask,
// halation (the profile's antihalation, engine pipeline.rs antihalation_scale), the DIR couplers (spektrafilm's negative set),
// the grain's density range, and the scanners' film-type setup (Frontier / Noritsu / Nessuno fit their grey axis on the
// stock's own grey ramp). What does not: the v4 look's measured fits (look.js) were all made on Gold 200 (no reference
// scans of the others); the scanners and the lab apply to every stock as they are, only the fits of Gold's own profile
// (V4_STOCK) stay Gold's, and the grain is brought to Gold's (`grain`, below).
import { V4_STOCK } from './look.js';

export const FILM_DEFAULT = 'kodak_gold_200';
// id: the profile's name (web/data/profiles/<id>.json); name: its info.name (export metadata; here too: a profile is fetched
// only when chosen); short: the chip's label; tag: the exported file's suffix.
// grain: multiplier on the grain amount that brings the stock's grain to Gold 200's measured one (V4_GRAIN_SCALE). The
// engine's grain (spektrafilm's model) has one crystal size for every stock and grows with the profile's density range, so
// the other profiles came out 1.2-1.5x grainier than Gold in the wrong order (Ektar 100 over Gold 200, Portra 160 = Portra
// 800). Measured 5.0 on scripts/eval/areas/grain.py's grey wedge at 2000 px, L* std of the high-pass on patches 2-7 (L* 17-79),
// stock / Gold, mean of Nessuno and Frontier (within 0.08 of each other): Ultramax 1.23 / 1.22, Portra 160 1.26 / 1.19,
// Portra 400 1.35 / 1.32, Portra 800 1.26 / 1.24, Ektar 1.32 / 1.23, C200 1.44 / 1.43, X-Tra 1.53 / 1.55, Pro 400H 1.25 /
// 1.24; grain = 1 / that. Per-stock graininess is not modelled: Kodak's Print Grain Index (Portra 400 37, Ultramax 400 46 on
// their datasheets; the others only from secondary sources, in conflict; Fuji publishes another measure) is not enough for it.
// iso: the box speed (ISO, as each stock is named), what a film camera's meter is set to: app.js cameraEv.
// toe (5.9, X-Tra 400 only): the lab scanner's film-type setup below its neutralised range for this stock, [G, R, B] slopes per
// machine (engine setup_toe_g, setup_toe_slope; every other stock keeps look.js V4_TOE_SLOPE and G's native toe). Measured on
// real lab scans of the same scenes on Superia X-Tra 400 and Ultramax 400 (Ikigai Film Lab, Noritsu HS-1800, 7 pairs, no
// correction, eval/V4.md 5.9): Superia's near-neutral shadows are greener, a* -3.5 / -1.4 at L* 5-20 / 20-35 (b* -0.7 / -1.0),
// highlights as Ultramax's (no yellow there); ours had X-Tra = Ultramax (-0.4 / -0.3). Fitted on 4 test DNGs, X-Tra minus
// Ultramax: Noritsu 0.75 / 0.9 / 0.8 -> a* -2.7 / -1.4, b* -0.2 / -1.2. The Frontier (no real pair: the same relation
// assumed) needs a softer G toe for the deep band and cannot reach L* 20-35 (its neutralised range ends lower):
// 0.55 / 0.9 / 0.8, between the measured 0.5 / 0.9 / 0.85 (a* -3.2, b* +0.9) and 0.6 / 0.9 / 0.8 (-2.2 / -0.3) at L* 5-20.
export const FILMS = [
  { id: 'kodak_gold_200', name: 'Kodak Gold 200', short: 'Gold 200', tag: 'gold200', grain: 1, iso: 200 },
  { id: 'kodak_ultramax_400', name: 'Kodak Ultramax 400', short: 'Ultramax 400', tag: 'ultramax400', grain: 0.82, iso: 400 },
  { id: 'kodak_portra_160', name: 'Kodak Portra 160', short: 'Portra 160', tag: 'portra160', grain: 0.82, iso: 160 },
  { id: 'kodak_portra_400', name: 'Kodak Portra 400', short: 'Portra 400', tag: 'portra400', grain: 0.75, iso: 400 },
  { id: 'kodak_portra_800', name: 'Kodak Portra 800', short: 'Portra 800', tag: 'portra800', grain: 0.8, iso: 800 },
  { id: 'kodak_ektar_100', name: 'Kodak Ektar 100', short: 'Ektar 100', tag: 'ektar100', grain: 0.78, iso: 100 },
  { id: 'fujifilm_c200', name: 'Fujifilm C200', short: 'Fuji C200', tag: 'c200', grain: 0.7, iso: 200 },
  { id: 'fujifilm_xtra_400', name: 'Fujifilm X-Tra 400', short: 'X-Tra 400', tag: 'xtra400', grain: 0.65, iso: 400,
    toe: { frontier: [0.55, 0.9, 0.8], noritsu: [0.75, 0.9, 0.8] } },
  { id: 'fujifilm_pro_400h', name: 'Fujifilm Pro 400H', short: 'Pro 400H', tag: 'pro400h', grain: 0.8, iso: 400 },
];
const BY_ID = new Map(FILMS.map((f) => [f.id, f]));

/** The stock `id` names, or the default one for an unknown / missing id (an old setting, a removed stock). */
export const filmOf = (id) => BY_ID.get(id) ?? BY_ID.get(FILM_DEFAULT);
/** The lab scanner's film-type setup toe for stock `id` on `scanner` ('frontier' | 'noritsu'), as engine model keys ({} = the
 * shared V4_TOE_SLOPE, G native). */
export function labToe(id, scanner) {
  const t = filmOf(id).toe?.[scanner];
  return t ? { setup_toe_g: t[0], setup_toe_slope: [t[1], t[2]] } : {};
}
/** The profile's data file, as the engine looks it up (spektrafilm-wasm register_file). */
export const profilePath = (id) => `profiles/${id}.json`;
/** Engine overrides set when the engine is built for stock `id` (v4): V4_STOCK is fitted on Gold 200's own profile (look.js:
 * its red layer speed, and the shoulder where Gold's curves flatten by logE 1-2, gamma ~0.29 vs the mids' ~0.53; the other
 * stocks' profiles keep ~0.4-0.6 there, C200's red 0.24 and Pro 400H's red / green ~0.35 aside: their data, left as it is). */
export const stockParams = (id) => (id === FILM_DEFAULT ? V4_STOCK : {});
