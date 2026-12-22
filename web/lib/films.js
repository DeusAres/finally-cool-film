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
// it). The lab's AutoSetup and Nessuno's inversion take out the light's cast only, never this tint (6.2: frontier.rs auto_setup,
// invert.js), so the same values hold on every scanner. Fitted (6.2, eval/V4.md "Stock character") through the app's chain on real
// scans: the Kodaks against Gold on the Color Precision chart frames (the same negatives on a Frontier and a Noritsu, -1 / 0 / +1
// EV), C200 against Gold on Emulsive's 16 pairs (Noritsu HS-1800), Pro 400H and X-Tra against C200 on Color Precision's Fujifilm
// chart session (same two scanners and exposures). The tints of the negative (all) and of the labs on the Fuji stocks are fitted on
// photos instead, to the same real differences from Gold (6.4, eval/xtra/README.md). Values: FILM_CHARACTER below.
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
// fit_cp.py (Kodaks, X-Tra, Pro 400H) / fit_pairs.py (C200), see eval/V4.md.
const FILM_CHARACTER = {
  kodak_ultramax_400: { contrast: 0.278, shadow_contrast: 0.248, matrix: [[-0.021, 0.002, 0.019], [0.011, -0.031, 0.02], [-0.031, 0.156, -0.125]],
    tint_r: [0.005, 0.005, -0.029, -0.038, -0.003], tint_b: [0.04, 0.04, 0.058, 0.05, -0.031],
    lab: { tint_r: [0.029, 0.029, 0.016, 0.005, -0.03], tint_b: [0.028, 0.028, -0.019, -0.056, 0.025] } },
  kodak_portra_160: { contrast: -0.005, shadow_contrast: -0.039, matrix: [[0.152, -0.276, 0.124], [-0.133, 0.124, 0.009], [-0.063, 0.108, -0.046]],
    tint_r: [-0.034, -0.034, -0.045, -0.032, 0.023], tint_b: [0.024, 0.024, 0.053, 0.038, -0.012],
    lab: { tint_r: [-0.037, -0.037, 0.026, 0.025, -0.03], tint_b: [0.015, 0.015, -0.015, -0.03, 0.02] } },
  kodak_portra_400: { contrast: -0.06, shadow_contrast: 0.032, matrix: [[0.09, -0.15, 0.06], [-0.089, 0.079, 0.01], [-0.064, 0.156, -0.092]],
    tint_r: [-0.023, -0.023, -0.028, -0.021, 0.014], tint_b: [0.012, 0.012, 0.03, 0.024, -0.007],
    lab: { tint_r: [-0.026, -0.026, 0.018, 0.01, -0.025], tint_b: [0.013, 0.013, -0.008, -0.02, 0.011] } },
  kodak_portra_800: { contrast: -0.012, shadow_contrast: 0.008, matrix: [[0.152, -0.168, 0.016], [-0.116, 0.11, 0.006], [-0.091, 0.206, -0.115]],
    tint_r: [-0.034, -0.034, -0.05, -0.028, 0.027], tint_b: [0.031, 0.031, 0.016, 0.005, -0.013],
    lab: { tint_r: [-0.017, -0.017, 0.003, 0.023, -0.032], tint_b: [0.036, 0.036, -0.024, -0.013, 0.005] } },
  kodak_ektar_100: { contrast: 0.041, shadow_contrast: 0.051, matrix: [[0.221, -0.294, 0.073], [-0.049, 0.061, -0.012], [-0.064, 0.222, -0.158]],
    tint_r: [-0.06, -0.06, -0.063, -0.043, 0.03], tint_b: [0.046, 0.046, 0.057, 0.033, -0.023],
    lab: { tint_r: [-0.039, -0.039, 0.045, 0.028, -0.045], tint_b: [0.024, 0.024, -0.031, -0.046, 0.01] } },
  fujifilm_c200: { contrast: -0.114, shadow_contrast: -0.092, matrix: [[0.091, -0.157, 0.067], [-0.003, -0.034, 0.036], [0.046, -0.086, 0.041]],
    tint_r: [-0.005, -0.005, 0.003, 0.012, 0.012], tint_b: [-0.011, -0.011, -0.002, -0.002, -0.002],
    lab: { tint_r: [-0.009, -0.009, 0.011, 0.013, 0.013], tint_b: [-0.021, -0.021, 0.003, -0.001, -0.001] } },
  fujifilm_xtra_400: { contrast: -0.192, shadow_contrast: -0.031, matrix: [[0.179, -0.263, 0.084], [-0.047, -0.02, 0.067], [0.031, -0.102, 0.071]],
    tint_r: [-0.005, -0.009, 0.008, 0.014, 0.014], tint_b: [-0.005, -0.005, -0.005, -0.01, -0.01],
    lab: { tint_r: [-0.035, -0.013, 0.007, 0.017, 0.017], tint_b: [-0.149, -0.034, 0.018, 0.018, 0.018] } },
  fujifilm_pro_400h: { contrast: -0.14, shadow_contrast: -0.057, matrix: [[0.127, -0.183, 0.056], [-0.032, 0.036, -0.004], [0.021, -0.127, 0.106]],
    tint_r: [-0.011, -0.011, -0.011, 0.001, 0.001], tint_b: [-0.018, -0.018, 0.016, 0.02, 0.02],
    lab: { tint_r: [-0.012, -0.012, -0.011, 0.005, 0.005], tint_b: [-0.024, -0.024, 0.003, -0.005, -0.005] } },
};

/** The stock `id` names, or the default one for an unknown / missing id (an old setting, a removed stock). */
export const filmOf = (id) => BY_ID.get(id) ?? BY_ID.get(FILM_DEFAULT);
/** The stock's character (engine film_render.character; {} = none, Gold 200). `lab`: read by a lab scanner (Frontier, Noritsu), which
 * adds a tint of its own on that stock (`lab`, density, same knots) to the one the negative has. Apart since 6.3 (X-Tra) / 6.4 (all): fitted
 * through the labs' curves, which compress the shadows, one tint came out 1.5-5x too strong on Nessuno. A real camera-scanned Superia
 * negative is neutral within ~0.02 density in the shadows once its base is out; the labs' scans are not (eval/xtra/README.md). */
export const filmCharacter = (id, lab = true) => {
  const { lab: add, ...character } = FILM_CHARACTER[filmOf(id).id] ?? {};
  if (!lab || !add) return character;
  const sum = (k) => character[k].map((v, i) => v + add[k][i]);
  return { ...character, tint_r: sum('tint_r'), tint_b: sum('tint_b') };
};
/** The profile's data file, as the engine looks it up (spektrafilm-wasm register_file). */
export const profilePath = (id) => `profiles/${id}.json`;
/** Engine overrides set when the engine is built for stock `id` (v4): V4_STOCK is fitted on Gold 200's own profile (look.js:
 * its red layer speed, and the shoulder where Gold's curves flatten by logE 1-2, gamma ~0.29 vs the mids' ~0.53; the other
 * stocks' profiles keep ~0.4-0.6 there, C200's red 0.24 and Pro 400H's red / green ~0.35 aside: their data, left as it is). */
export const stockParams = (id) => (id === FILM_DEFAULT ? V4_STOCK : {});
