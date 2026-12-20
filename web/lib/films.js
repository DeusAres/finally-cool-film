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
// stock's own grey ramp). That setup also took out each stock's own tint, and the profiles alone (datasheet curves) do not
// carry the stocks' look as real lab scans show it: until 6.0 the stocks came out near copies of Gold (user 2026-12-20:
// "nessuna prende mai la sua caratteristica"). Since 6.0 each stock's measured character (`character`, below) is put back
// after the setup, so every scanner adds its own look on top of the stock's, as a real lab does. The scanners' and the lab's
// fits (look.js) are Gold's (its character is the reference, none); the fits of Gold's own profile (V4_STOCK) stay Gold's,
// and the grain is brought to Gold's (`grain`, below).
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
// character: the stock's own rendering as real lab scans show it, relative to Gold 200 (engine FilmCharacter: contrast and
// shadow contrast about mid grey, an interimage matrix on the colour, the grey tint by level), applied where the scanners'
// film-type channel is, so no scanner (Frontier, Noritsu, Nessuno) neutralises it; Gold's is none (the scanners' fits are on
// it). Fitted (6.0, eval/V4.md "Stock character") through the app's chain on real scans of the same scenes on both stocks:
// the Kodaks on the Color Precision chart frames (the same negatives on a Frontier and a Noritsu, -1 / 0 / +1 EV), C200 on
// Emulsive's 16 Gold 200 / C200 pairs (Noritsu HS-1800), X-Tra on Ikigai's 7 Superia / Ultramax pairs (Noritsu HS-1800), Pro
// 400H on Richard Photo Lab's Pro 400H / Portra 400 exposure series. Values: FILM_CHARACTER below.
export const FILMS = [
  { id: 'kodak_gold_200', name: 'Kodak Gold 200', short: 'Gold 200', tag: 'gold200', grain: 1, iso: 200 },
  { id: 'kodak_ultramax_400', name: 'Kodak Ultramax 400', short: 'Ultramax 400', tag: 'ultramax400', grain: 0.82, iso: 400 },
  { id: 'kodak_portra_160', name: 'Kodak Portra 160', short: 'Portra 160', tag: 'portra160', grain: 0.82, iso: 160 },
  { id: 'kodak_portra_400', name: 'Kodak Portra 400', short: 'Portra 400', tag: 'portra400', grain: 0.75, iso: 400 },
  { id: 'kodak_portra_800', name: 'Kodak Portra 800', short: 'Portra 800', tag: 'portra800', grain: 0.8, iso: 800 },
  { id: 'kodak_ektar_100', name: 'Kodak Ektar 100', short: 'Ektar 100', tag: 'ektar100', grain: 0.78, iso: 100 },
  { id: 'fujifilm_c200', name: 'Fujifilm C200', short: 'Fuji C200', tag: 'c200', grain: 0.7, iso: 200 },
  { id: 'fujifilm_xtra_400', name: 'Fujifilm X-Tra 400', short: 'X-Tra 400', tag: 'xtra400', grain: 0.65, iso: 400 },
  { id: 'fujifilm_pro_400h', name: 'Fujifilm Pro 400H', short: 'Pro 400H', tag: 'pro400h', grain: 0.8, iso: 400 },
];
const BY_ID = new Map(FILMS.map((f) => [f.id, f]));
// The fitted characters (engine FilmCharacter fields; density units). Written from eval/character
// fit_cp.py (Kodaks) / fit_pairs.py (Fuji), see eval/V4.md.
const FILM_CHARACTER = {
  kodak_ultramax_400: { contrast: 0.329, shadow_contrast: 0.115, matrix: [[-0.036, 0.025, 0.011], [0.017, -0.03, 0.013], [-0.029, 0.164, -0.135]],
    tint_r: [-0.068, -0.068, -0.115, -0.144, -0.144], tint_b: [0.129, 0.129, 0.096, 0.044, 0.044] },
  kodak_portra_160: { contrast: 0.022, shadow_contrast: -0.039, matrix: [[0.125, -0.256, 0.131], [-0.116, 0.105, 0.011], [-0.066, 0.173, -0.106]],
    tint_r: [-0.161, -0.161, -0.102, -0.087, -0.087], tint_b: [0.078, 0.078, 0.056, 0.009, 0.009] },
  kodak_portra_400: { contrast: -0.005, shadow_contrast: -0.134, matrix: [[0.11, -0.186, 0.075], [-0.074, 0.068, 0.006], [-0.059, 0.135, -0.076]],
    tint_r: [-0.109, -0.109, -0.058, -0.055, -0.055], tint_b: [0.042, 0.042, 0.044, 0.016, 0.016] },
  kodak_portra_800: { contrast: -0.003, shadow_contrast: -0.057, matrix: [[0.154, -0.185, 0.032], [-0.134, 0.147, -0.012], [-0.096, 0.204, -0.108]],
    tint_r: [-0.114, -0.114, -0.108, -0.055, -0.055], tint_b: [0.094, 0.094, 0.026, 0.03, 0.03] },
  kodak_ektar_100: { contrast: 0.039, shadow_contrast: 0.131, matrix: [[0.181, -0.273, 0.092], [-0.046, 0.054, -0.008], [-0.06, 0.239, -0.178]],
    tint_r: [-0.138, -0.138, -0.075, -0.053, -0.053], tint_b: [0.095, 0.095, 0.025, -0.008, -0.008] },
  fujifilm_c200: { contrast: -0.13, shadow_contrast: -0.248, matrix: [[0.129, -0.239, 0.11], [-0.088, 0.028, 0.06], [0.019, -0.128, 0.11]],
    tint_r: [0.006, 0.006, 0.043, 0.081, 0.081], tint_b: [-0.088, -0.088, -0.044, 0, 0] },
  fujifilm_xtra_400: { contrast: -0.031, shadow_contrast: -0.182, matrix: [[-0.047, -0.286, 0.332], [-0.027, -0.178, 0.206], [-0.035, 0.066, -0.031]],
    tint_r: [0.021, 0.021, 0.01, 0, 0], tint_b: [0.104, 0.104, 0.06, 0.016, 0.016] },
  fujifilm_pro_400h: { contrast: -0.03, shadow_contrast: -0.228, matrix: [[0.084, -0.194, 0.111], [-0.1, 0.043, 0.057], [-0.073, 0.093, -0.02]],
    tint_r: [-0.119, -0.119, -0.09, -0.062, -0.062], tint_b: [0.045, 0.045, 0.051, 0.056, 0.056] },
};

/** The stock `id` names, or the default one for an unknown / missing id (an old setting, a removed stock). */
export const filmOf = (id) => BY_ID.get(id) ?? BY_ID.get(FILM_DEFAULT);
/** The stock's character (engine film_render.character; {} = none, Gold 200). */
export const filmCharacter = (id) => FILM_CHARACTER[filmOf(id).id] ?? {};
/** The profile's data file, as the engine looks it up (spektrafilm-wasm register_file). */
export const profilePath = (id) => `profiles/${id}.json`;
/** Engine overrides set when the engine is built for stock `id` (v4): V4_STOCK is fitted on Gold 200's own profile (look.js:
 * its red layer speed, and the shoulder where Gold's curves flatten by logE 1-2, gamma ~0.29 vs the mids' ~0.53; the other
 * stocks' profiles keep ~0.4-0.6 there, C200's red 0.24 and Pro 400H's red / green ~0.35 aside: their data, left as it is). */
export const stockParams = (id) => (id === FILM_DEFAULT ? V4_STOCK : {});
