// The film stocks (v4, Base > Pellicola; user 2026-12-17: "sfruttare il più possibile quello che c'è già dentro spektrafilm"):
// spektrafilm's colour negative still-camera profiles (web/data/profiles, copied unchanged from
// github.com/andreavolpato/spektrafilm src/spektrafilm/data/profiles @ 3bb2c2d, 2026-06-07; profile format 0.3.2 like Gold 200's,
// whose file is byte for byte the same there; CC BY-SA 4.0).
// Left out: the Fuji slides (Velvia, Provia),
// Vericolor and Portra 800's push
// profiles (a development choice, not a stock).
// Not from there (6.5, eval/newfilms/README.md): the black-and-white stocks and Phoenix 200, built from their makers' data sheets, and
// Sun-kissed, which has none and borrows Gold's profile (`profile`).
// What follows each stock from its profile alone (the engine reads it): spectral sensitivities, density curves, dyes, mask,
// halation (the profile's antihalation, engine pipeline.rs antihalation_scale), the DIR couplers (spektrafilm's negative set),
// the grain's density range, and the scanners' film-type setup (Frontier / Noritsu / Nessuno fit their grey axis on the
// stock's own grey ramp). That setup also took out each stock's own tint, and the profiles alone (datasheet curves) do not
// carry the stocks' look as real lab scans show it: until 6.0 the stocks came out near copies of Gold (user 2026-12-20:
// "nessuna prende mai la sua caratteristica"). Since 6.0 each stock's measured character (`character`, below) is put back
// after the setup, so every scanner adds its own look on top of the stock's, as a real lab does. The scanners' and the lab's
// fits (look.js) are Gold's (its character is the reference, none); the fits of Gold's own profile (V4_STOCK) stay Gold's.
import { LIGHT_REF } from './color.js';
import { GRAIN, GRAIN_BW, GRAIN_SLIDE, V4_DIR, V4_STOCK } from './look.js';

export const FILM_DEFAULT = 'kodak_gold_200';
// id: the profile's name (web/data/profiles/<id>.json); name: its info.name (export metadata; here too: a profile is fetched
// only when chosen); short: the chip's label; tag: the exported file's suffix.
// grain: the stock's own crystals and clouds (filmGrain below): area, the developed crystal's effective area in um2 (how strong the grain is),
// cloud, the dye cloud's (or silver's) size in um (how coarse), bw: silver. Fitted on real lab scans, eval/grain/README.md; Phoenix and
// Sun-kissed are estimates.
// scatter: how the emulsion spreads light, so the stock's own sharpness (filmScatter below): two gaussians' sigma in um and the share each
// layer (R, G, B) takes of the wide one. Fitted on the data sheets' MTF, eval/mtf/README.md; no sheet publishes one for Gold, Ultramax (from the
// real charts' edges, against Portra 400's), the Ilfords, Phoenix and Sun-kissed (a like stock's: estimates).
// interimage: the share of Gold's interimage effect the film has (none given: 1).
// cine: a movie camera's stock (user, 2026-12-28: for videos, and for photos too): no photo lab's scanner ever read it (readersOf below). The grain and the
// scatter are the like Portra's (160's for 50D and for 200T, "the image structure of a 100-speed film" by its sheet; 400's for 250D and Verita 200D; between 400's and 800's for 500T), and they have no
// character: estimates, no real scans to fit.
// light: the light it is balanced for, K (filmLight below), where it is not daylight.
// slide: a reversal film: a positive, projected as it is, no print and no lab (readersOf below). In the movie stocks' group (`cine`: both ran in movie cameras
// too). Grain from the sheets' rms granularity (eval/slides/grain.py: 8 and 10), scatter from their MTF (eval/mtf/README.md); the clouds are Ektar's, the
// finest here: an estimate. The colours are the profiles' alone, no real slide to check them on; Kodachrome's is spektrafilm's reading of the last sheet
// (06/2009, the film is discontinued).
// iso: the box speed (ISO, as each stock is named), what a film camera's meter is set to: app.js cameraEv.
// character: the stock's own rendering as real lab scans show it, relative to Gold 200 (engine FilmCharacter: contrast and
// shadow contrast about mid grey, an interimage matrix on the colour, the grey tint by level), applied where the scanners'
// film-type channel is, so no scanner (Frontier, Noritsu, Nessuno) neutralises it; Gold's is none (the scanners' fits are on
// it); none either on the black-and-white stocks (nothing to tint, their sheets' contrast matches the real scans). The lab's AutoSetup and Nessuno's inversion take out the light's cast only, never this tint (6.2: frontier.rs auto_setup,
// invert.js), so the same values hold on every scanner. Fitted (6.2, eval/V4.md "Stock character") through the app's chain on real
// scans: the Kodaks against Gold on the Color Precision chart frames (the same negatives on a Frontier and a Noritsu, -1 / 0 / +1
// EV), C200 against Gold on Emulsive's 16 pairs (Noritsu HS-1800), Pro 400H and X-Tra against C200 on Color Precision's Fujifilm
// chart session (same two scanners and exposures). The tints of the negative (all) and of the labs on the Fuji stocks are fitted on
// photos instead, to the same real differences from Gold (6.4, eval/xtra/README.md); since 6.5 each lab has its own on the Kodaks
// and Pro 400H (on C200 and X-Tra both keep 6.4's: their targets are estimates, the fit gained 0.1-0.3). Values: FILM_CHARACTER below.
// halo: the light its base throws back (engine HalationParams), where it is not what the profile's antihalation says. CineStill 800T (8.15) is Vision3 500T sold without its remjet, the
// black backing that takes that light: same emulsion, grain and sharpness, and a red ring around every lamp. Rated 800 and developed in C-41 by its maker, so the labs' scanners
// read it. No real scan to fit: an estimate. The 50D (8.24) is Vision3 50D in the same way. The 400D is taken for Vision3 250D: what most reviews say
// (Petapixel, Emulsive, read 2027-01-02), while its maker says it is not; rated 400, it is exposed as it is sold.
/** The base bare (choices, on a night market with bulbs and coloured lamps, eval/halo/README.md). strength: the engine takes a quarter of it, the profile is still 500T's with its
 * backing: 1 of the red layer's light over the threshold comes back, the red layer being the nearest to the base; the green gets a little (the ring turns orange next to the lamp).
 * first_sigma: the light turned back by a 0.12 mm base lands up to ~0.2 mm away. threshold: from 2.2 EV over mid grey: lamps, not a white coat (at 1.5 its edge was red too). */
const HALO_BARE = { halation_strength: [4, 0.6, 0.05], halation_first_sigma_um: [110, 110, 110], halation_threshold_ev: 2.2 };
export const FILMS = [
  { id: 'kodak_gold_200', name: 'Kodak Gold 200', short: 'Gold 200', tag: 'gold200', grain: { area: 0.166, cloud: 3.2 }, scatter: [[4.8, 7.8], [0.75, 0.55, 0.53]], iso: 200 },
  { id: 'kodak_ultramax_400', name: 'Kodak Ultramax 400', short: 'Ultramax 400', tag: 'ultramax400', grain: { area: 0.0858, cloud: 2.6 }, scatter: [[4.2, 7.4], [0.75, 0.55, 0.53]], iso: 400 },
  { id: 'kodak_portra_160', name: 'Kodak Portra 160', short: 'Portra 160', tag: 'portra160', grain: { area: 0.0581, cloud: 2.5 }, scatter: [[2.37, 7.54], [0.75, 0.4, 0.55]], iso: 160 },
  { id: 'kodak_portra_400', name: 'Kodak Portra 400', short: 'Portra 400', tag: 'portra400', grain: { area: 0.0741, cloud: 2.6 }, scatter: [[1.95, 6.42], [0.75, 0.55, 0.53]], iso: 400 },
  { id: 'kodak_portra_800', name: 'Kodak Portra 800', short: 'Portra 800', tag: 'portra800', grain: { area: 0.164, cloud: 3.5 }, scatter: [[2.47, 7.44], [0.76, 0.46, 0.37]], iso: 800 },
  { id: 'kodak_ektar_100', name: 'Kodak Ektar 100', short: 'Ektar 100', tag: 'ektar100', grain: { area: 0.0341, cloud: 1.7 }, scatter: [[2.06, 6.91], [0.82, 0.67, 0.64]], iso: 100 },
  { id: 'kodak_vision3_50d', name: 'Kodak Vision3 50D', short: 'Vision3 50D', tag: 'v50d', grain: { area: 0.0581, cloud: 2.5 }, scatter: [[2.37, 7.54], [0.75, 0.4, 0.55]], iso: 50, cine: true },
  { id: 'kodak_vision3_250d', name: 'Kodak Vision3 250D', short: 'Vision3 250D', tag: 'v250d', grain: { area: 0.0741, cloud: 2.6 }, scatter: [[1.95, 6.42], [0.75, 0.55, 0.53]], iso: 250, cine: true },
  { id: 'kodak_vision3_200t', name: 'Kodak Vision3 200T', short: 'Vision3 200T', tag: 'v200t', grain: { area: 0.0581, cloud: 2.5 }, scatter: [[2.37, 7.54], [0.75, 0.4, 0.55]], iso: 200, cine: true, light: 3200 },
  { id: 'kodak_vision3_500t', name: 'Kodak Vision3 500T', short: 'Vision3 500T', tag: 'v500t', grain: { area: 0.11, cloud: 3 }, scatter: [[2.21, 6.93], [0.75, 0.5, 0.45]], iso: 500, cine: true, light: 3200 },
  { id: 'kodak_verita_200d', name: 'Kodak Verita 200D', short: 'Verita 200D', tag: 'verita200d', grain: { area: 0.0741, cloud: 2.6 }, scatter: [[1.95, 6.42], [0.75, 0.55, 0.53]], iso: 200, cine: true },
  { id: 'kodak_ektachrome_100', name: 'Kodak Ektachrome 100', short: 'Ektachrome 100', tag: 'ektachrome100', grain: { area: 0.101, cloud: 1.7 }, scatter: [[2.8, 7.86], [0.81, 0.61, 0.39]], iso: 100, cine: true, slide: true },
  { id: 'kodak_kodachrome_64', name: 'Kodak Kodachrome 64', short: 'Kodachrome 64', tag: 'kodachrome64', grain: { area: 0.242, cloud: 1.7 }, scatter: [[3.48, 7.66], [0.83, 0.6, 0.53]], iso: 64, cine: true, slide: true },
  { id: 'fujifilm_c200', name: 'Fujifilm C200', short: 'Fuji C200', tag: 'c200', grain: { area: 0.0717, cloud: 3.6 }, scatter: [[2.34, 7.82], [0.76, 0.53, 0.5]], iso: 200 },
  { id: 'fujifilm_xtra_400', name: 'Fujifilm X-Tra 400', short: 'X-Tra 400', tag: 'xtra400', grain: { area: 0.0818, cloud: 4 }, scatter: [[2.43, 8.03], [0.76, 0.53, 0.49]], iso: 400 },
  { id: 'fujifilm_pro_400h', name: 'Fujifilm Pro 400H', short: 'Pro 400H', tag: 'pro400h', grain: { area: 0.105, cloud: 2.5 }, scatter: [[2.35, 8.83], [0.77, 0.56, 0.55]], iso: 400 },
  { id: 'cinestill_800t', name: 'CineStill 800T', short: 'CineStill 800T', tag: 'cinestill800t', profile: 'kodak_vision3_500t', grain: { area: 0.11, cloud: 3 }, scatter: [[2.21, 6.93], [0.75, 0.5, 0.45]], iso: 800, light: 3200, halo: HALO_BARE },
  { id: 'cinestill_50d', name: 'CineStill 50D', short: 'CineStill 50D', tag: 'cinestill50d', profile: 'kodak_vision3_50d', grain: { area: 0.0581, cloud: 2.5 }, scatter: [[2.37, 7.54], [0.75, 0.4, 0.55]], iso: 50, halo: HALO_BARE },
  { id: 'cinestill_400d', name: 'CineStill 400D', short: 'CineStill 400D', tag: 'cinestill400d', profile: 'kodak_vision3_250d', grain: { area: 0.0741, cloud: 2.6 }, scatter: [[1.95, 6.42], [0.75, 0.55, 0.53]], iso: 400, halo: HALO_BARE },
  { id: 'harman_phoenix_200', name: 'Harman Phoenix 200', short: 'Phoenix 200', tag: 'phoenix200', grain: { area: 0.627, cloud: 3.2 }, scatter: [[4.8, 7.8], [0.75, 0.55, 0.53]], iso: 200, interimage: 0 },
  { id: 'lomochrome_92_sunkissed', name: "LomoChrome Color '92 Sun-kissed", short: 'Sun-kissed', tag: 'sunkissed', grain: { area: 0.28, cloud: 3.2 }, scatter: [[4.8, 7.8], [0.75, 0.55, 0.53]], iso: 400, profile: 'kodak_gold_200' },
  { id: 'kodak_trix_400', name: 'Kodak Tri-X 400', short: 'Tri-X 400', tag: 'trix400', grain: { area: 0.5, cloud: 2.4, bw: true }, scatter: [[3.69, 3.69], [0, 0, 0]], iso: 400 },
  { id: 'kodak_tmax_100', name: 'Kodak T-Max 100', short: 'T-Max 100', tag: 'tmax100', grain: { area: 0.113, cloud: 1.7, bw: true }, scatter: [[1.76, 3], [0.06, 0.06, 0.06]], iso: 100 },
  { id: 'kodak_tmax_400', name: 'Kodak T-Max 400', short: 'T-Max 400', tag: 'tmax400', grain: { area: 0.325, cloud: 2.2, bw: true }, scatter: [[0.2, 3.5], [0.72, 0.72, 0.72]], iso: 400 },
  { id: 'ilford_hp5', name: 'Ilford HP5 Plus', short: 'HP5 Plus', tag: 'hp5', grain: { area: 0.9, cloud: 1.8, bw: true }, scatter: [[3.69, 3.69], [0, 0, 0]], iso: 400 },
  { id: 'ilford_fp4', name: 'Ilford FP4 Plus', short: 'FP4 Plus', tag: 'fp4', grain: { area: 0.58, cloud: 1.7, bw: true }, scatter: [[0.2, 3.5], [0.72, 0.72, 0.72]], iso: 125 },
  { id: 'ilford_delta_3200', name: 'Ilford Delta 3200', short: 'Delta 3200', tag: 'delta3200', grain: { area: 6.6, cloud: 2.6, bw: true }, scatter: [[3.69, 3.69], [0, 0, 0]], iso: 3200 },
];
const BY_ID = new Map(FILMS.map((f) => [f.id, f]));
// The fitted characters (engine FilmCharacter fields; density units): from eval/character fit_cp.py (Kodaks, X-Tra), fit_pairs.py (C200), see eval/V4.md;
// Pro 400H from fit_abs.py on its own charts (0 EV), tested on -1 / +1 / +2 EV and on photos (eval/frontier_cp/README.md "The Fujis' own fit"; there too
// why the same fit of C200 and X-Tra is not here). Its tint on Nessuno stays the photos' (eval/xtra/README.md). `toe` (the R / B layers falling at another
// rate below -1.5 EV) is with the labs: seen only through them.
const FILM_CHARACTER = {
  kodak_ultramax_400: { contrast: 0.278, shadow_contrast: 0.248, matrix: [[-0.021, 0.002, 0.019], [0.011, -0.031, 0.02], [-0.031, 0.156, -0.125]],
    tint_r: [0.005, 0.005, -0.029, -0.038, -0.003], tint_b: [0.04, 0.04, 0.058, 0.05, -0.031],
    lab: { frontier: { tint_r: [0.01, 0.01, 0.014, -0.008, -0.071], tint_b: [-0.014, -0.014, -0.033, -0.038, 0.011] },
      // 7.18: the shadows' tint (0.049 / 0.043) made a thin frame magenta: the chart's greys from 0 to -1 EV a* +6.0, the real Noritsu's -1.5 (other stocks within the machines'
      // spread). Refitted by hand on the -1 / 0 / +1 EV charts: greys 5.67 -> 5.59, colours 6.86 -> 6.81; at -2 EV a* +11.6 -> +4.0, as Gold's (eval/giuria/README.md).
      noritsu: { tint_r: [-0.005, -0.005, 0.026, 0.007, -0.068], tint_b: [0.003, 0.003, -0.013, -0.013, 0.014] } } },
  kodak_portra_160: { contrast: -0.005, shadow_contrast: -0.039, matrix: [[0.152, -0.276, 0.124], [-0.133, 0.124, 0.009], [-0.063, 0.108, -0.046]],
    tint_r: [-0.034, -0.034, -0.045, -0.032, 0.023], tint_b: [0.024, 0.024, 0.053, 0.038, -0.012],
    lab: { frontier: { tint_r: [-0.024, -0.024, 0.016, 0.014, -0.016], tint_b: [0.033, 0.033, -0.018, -0.02, 0.001] },
      noritsu: { tint_r: [-0.037, -0.037, -0.002, 0.015, -0.029], tint_b: [-0.009, -0.009, -0.004, 0.002, 0.023] } } },
  kodak_portra_400: { contrast: -0.06, shadow_contrast: 0.032, matrix: [[0.09, -0.15, 0.06], [-0.089, 0.079, 0.01], [-0.064, 0.156, -0.092]],
    tint_r: [-0.023, -0.023, -0.028, -0.021, 0.014], tint_b: [0.012, 0.012, 0.03, 0.024, -0.007],
    lab: { frontier: { tint_r: [-0.005, -0.005, 0.014, 0.007, -0.021], tint_b: [0.019, 0.019, -0.01, -0.012, 0.005] },
      noritsu: { tint_r: [-0.02, -0.02, 0.009, 0.009, -0.026], tint_b: [-0.006, -0.006, -0.001, -0.002, 0.006] } } },
  kodak_portra_800: { contrast: -0.012, shadow_contrast: 0.008, matrix: [[0.152, -0.168, 0.016], [-0.116, 0.11, 0.006], [-0.091, 0.206, -0.115]],
    tint_r: [-0.034, -0.034, -0.05, -0.028, 0.027], tint_b: [0.031, 0.031, 0.016, 0.005, -0.013],
    lab: { frontier: { tint_r: [-0.021, -0.021, 0.011, 0.009, -0.022], tint_b: [0.024, 0.024, -0.017, -0.017, -0.004] },
      noritsu: { tint_r: [-0.022, -0.022, 0.006, 0.01, -0.015], tint_b: [0.03, 0.03, 0.008, 0.005, -0.008] } } },
  kodak_ektar_100: { contrast: 0.041, shadow_contrast: 0.051, matrix: [[0.221, -0.294, 0.073], [-0.049, 0.061, -0.012], [-0.064, 0.222, -0.158]],
    tint_r: [-0.06, -0.06, -0.063, -0.043, 0.03], tint_b: [0.046, 0.046, 0.057, 0.033, -0.023],
    lab: { frontier: { tint_r: [-0.018, -0.018, 0.045, 0.03, -0.068], tint_b: [-0.003, -0.003, -0.067, -0.058, -0.053] },
      noritsu: { tint_r: [-0.055, -0.055, 0.01, 0.012, -0.081], tint_b: [0.046, 0.046, 0.023, 0.015, -0.025] } } },
  fujifilm_c200: { contrast: -0.114, shadow_contrast: -0.092, matrix: [[0.091, -0.157, 0.067], [-0.003, -0.034, 0.036], [0.046, -0.086, 0.041]],
    tint_r: [-0.005, -0.005, 0.003, 0.012, 0.012], tint_b: [-0.011, -0.011, -0.002, -0.002, -0.002],
    lab: { frontier: { tint_r: [-0.009, -0.009, 0.011, 0.013, 0.013], tint_b: [-0.021, -0.021, 0.003, -0.001, -0.001] },
      noritsu: { tint_r: [-0.009, -0.009, 0.011, 0.013, 0.013], tint_b: [-0.021, -0.021, 0.003, -0.001, -0.001] } } },
  fujifilm_xtra_400: { contrast: -0.192, shadow_contrast: -0.031, matrix: [[0.179, -0.263, 0.084], [-0.047, -0.02, 0.067], [0.031, -0.102, 0.071]],
    tint_r: [-0.005, -0.009, 0.008, 0.014, 0.014], tint_b: [-0.005, -0.005, -0.005, -0.01, -0.01],
    lab: { frontier: { tint_r: [-0.035, -0.013, 0.007, 0.017, 0.017], tint_b: [-0.149, -0.034, 0.018, 0.018, 0.018] },
      noritsu: { tint_r: [-0.035, -0.013, 0.007, 0.017, 0.017], tint_b: [-0.149, -0.034, 0.018, 0.018, 0.018] } } },
  fujifilm_pro_400h: { contrast: -0.124, shadow_contrast: -0.056, matrix: [[0.142, -0.214, 0.072], [-0.088, 0.111, -0.023], [0.014, 0.051, -0.065]],
    tint_r: [-0.011, -0.011, -0.011, 0.001, 0.001], tint_b: [-0.018, -0.018, 0.016, 0.02, 0.02],
    lab: { frontier: { tint_r: [0.031, -0.001, 0.026, 0.015, 0.016], tint_b: [-0.06, -0.006, -0.037, -0.018, 0.049], toe: [0.238, -0.184] },
      noritsu: { tint_r: [-0.001, -0.033, -0.025, -0.02, 0.016], tint_b: [-0.057, -0.003, -0.006, 0.024, 0.058], toe: [0.238, -0.184] } } },
  // Sun-kissed (6.5, on Gold's profile: no data sheet exists): Adam Insights' chart (a screen with the primaries) on it against the
  // same on Kodacolor 100, taken as Gold's equal (unverified), and natural colours kept at Gold's hue, duller; eval/newfilms/README.md.
  // Phoenix: nothing on the negative; in the labs the softer gradation Harman's own scanner settings ask for (SP-3000 gamma
  // -4 / -2 / 0): the size is ours, toward 14 real scans' burnt whites (0-9 % over L* 97; 21-25 % without).
  harman_phoenix_200: { lab: { frontier: { contrast: -0.25 }, noritsu: { contrast: -0.25 } } },
  lomochrome_92_sunkissed: { matrix: [[-0.373, 0.364, 0.009], [-0.054, 0.081, -0.027], [-0.125, 0.639, -0.514]] },
};

// How the interface shows each stock (filmCard, ui2.js Base > Pellicola).
// label: its band's colour: ours, by family (the Portras' pinks, the Fujis' greens, the movie stocks' blues, greys for silver), never a maker's artwork,
// and light enough for the label's dark ink (4.5:1 at least).
// grain: how strong its grain is as rendered: L* std on the Frontier, mean of the tones L* 20-80 (eval/grain/ours.py). Measured, not the
// crystals' area above: a contrasty film shows the same crystals more (Ultramax's area is half Gold's, its grain comes out stronger).
// The movie stocks' is an estimate: no Frontier reads them, so the like Portra's, times what ours.py gives them over it on Nessuno (50D 0.97 of 160's, 250D 0.94 of 400's).
// The slides' is measured as projected (eval/slides/README.md).
// line: its rendering in a few words (one line beside its name on the band), from what this project measured
// (FILM_CHARACTER, `scatter`, the data sheets) or the film's common reputation.
// estimate: a rendering not backed by a full data sheet (eval/newfilms/README.md). The rest (group, ISO, the grain's step) is derived.
const FILM_CARD = {
  kodak_gold_200: { label: '#e9b63a', grain: 1.8, line: 'Calda e solare' },
  kodak_ultramax_400: { label: '#ec8a3c', grain: 2.4, line: 'Contrastata, piena' },
  kodak_portra_160: { label: '#eec0b6', grain: 1.3, line: 'Naturale, fresca' },
  kodak_portra_400: { label: '#dd9c98', grain: 1.7, line: 'Morbida, pelle calda' },
  kodak_portra_800: { label: '#c47f8c', grain: 2.2, line: 'Per la poca luce' },
  kodak_ektar_100: { label: '#e8604c', grain: 1.2, line: 'Satura e nitida' },
  kodak_vision3_50d: { label: '#93a9e6', grain: 1.3, line: 'Cinema, al sole' },
  kodak_vision3_250d: { label: '#7990d8', grain: 1.6, line: 'Cinema, di giorno' },
  kodak_vision3_200t: { label: '#8fc3e8', grain: 1.3, line: 'Cinema, interni' },
  kodak_vision3_500t: { label: '#6fa6d6', grain: 2.0, line: 'Cinema, di notte' },
  kodak_verita_200d: { label: '#a9a2ea', grain: 1.6, line: 'Cinema, piena' },
  kodak_ektachrome_100: { label: '#5fb3c9', grain: 1.0, line: 'Dia limpida' },
  kodak_kodachrome_64: { label: '#cfa98a', grain: 1.3, line: 'Dia calda', estimate: true },
  fujifilm_c200: { label: '#8cc06a', grain: 2.0, line: 'Delicata' },
  fujifilm_xtra_400: { label: '#4faa78', grain: 2.3, line: 'Dolce, ombre verdi' },
  fujifilm_pro_400h: { label: '#93cdbd', grain: 1.8, line: 'Pastello' },
  cinestill_800t: { label: '#e08a86', grain: 2.0, line: 'Alone rosso', estimate: true },
  cinestill_50d: { label: '#eaa27c', grain: 1.4, line: 'Sole, aloni rossi', estimate: true },
  cinestill_400d: { label: '#dc8f9a', grain: 1.6, line: 'Giorno, aloni rossi', estimate: true },
  harman_phoenix_200: { label: '#b48ad6', grain: 3.2, line: 'Forti aloni', estimate: true },
  lomochrome_92_sunkissed: { label: '#d98a6a', grain: 2.3, line: 'Smorzata', estimate: true },
  kodak_trix_400: { label: '#d8d0c4', grain: 3.2, line: 'Il classico' },
  kodak_tmax_100: { label: '#b5aea4', grain: 1.6, line: 'Nitida' },
  kodak_tmax_400: { label: '#a39c92', grain: 2.3, line: 'Nitida e veloce' },
  ilford_hp5: { label: '#dfe2e4', grain: 4.1, line: 'Versatile' },
  ilford_fp4: { label: '#b9bfc4', grain: 3.1, line: 'Da pieno giorno' },
  ilford_delta_3200: { label: '#8f969c', grain: 6.9, line: 'Notte e concerti' },
};
// The grain's five steps, fine to coarse: the first up to GRAIN_STEP1 (L* std), each next one 1.5x as strong. Chosen so that the photo stocks
// spread over all five.
const GRAIN_STEP1 = 1.3, GRAIN_RATIO = 1.5;
export const GRAIN_STEPS = 5;

/** The stock `id` names, or the default one for an unknown / missing id (an old setting, a removed stock). */
export const filmOf = (id) => BY_ID.get(id) ?? BY_ID.get(FILM_DEFAULT);
/** The stock's character (engine film_render.character; {} = none, Gold 200) as `scanner` reads it: the negative's own ('none'), to which
 * each lab scanner adds its part on that stock (`lab`, added field by field). Apart since 6.3 (X-Tra) / 6.4 (all): fitted through the labs'
 * curves, which compress the shadows, one tint came out 1.5-5x too strong on Nessuno. A real camera-scanned Superia negative is neutral
 * within ~0.02 density in the shadows once its base is out; the labs' scans are not (eval/xtra/README.md). One per machine since 6.5: a
 * Frontier and a Noritsu have a channel per film of their own, and on the same negatives they differ by up to 12 b*. */
export const filmCharacter = (id, scanner) => {
  const { lab, ...character } = FILM_CHARACTER[filmOf(id).id] ?? {};
  const plus = (a, b) => (Array.isArray(b) ? b.map((v, i) => v + (a?.[i] ?? 0)) : b + (a ?? 0));
  if (scanner === 'none' && !filmOf(id).grain.bw && filmOf(id).interimage !== 0) character.matrix = blueEased(character.matrix);
  return { ...character, ...Object.fromEntries(Object.entries(lab?.[scanner] ?? {}).map(([k, v]) => [k, plus(character[k], v)])) };
};
/** Nessuno's negative has too much blue against green: the engine's DIR couplers are one eyeballed set for every C-41 stock (V4_DIR scales it as a whole). On three
 * scenes shot on Gold 200 and in raw, greys taken out, B - G is 1.20-1.30 of the light's where the real negative has 0.90-1.00; R - G is right on two of them. This share
 * of it goes: fitted leaving each scene out 0.16-0.24, the scene left out better each time (eval/gold200/README.md, "Blue against green"). On every stock alike: the
 * characters are measured from Gold, on Gold alone it would pass Portra 160. Not on the lab scanners, whose colours are fitted on charts with it in. */
const BLUE_EASE = 0.18;
/** `matrix` (FilmCharacter's, or none) after B has moved BLUE_EASE of the way to G; both have zero-sum rows, so the greys stay. */
const blueEased = (matrix = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]) => matrix.map(([r, g, b], c) => {
  const blue = b + (c === 2 ? 1 : 0);
  return [r, g + BLUE_EASE * blue, b - BLUE_EASE * blue];
});
/** How stock `id` can be read, first to last: a slide is projected, nothing to choose; a photo film alone or by a lab's scanner; a movie's, that no photo lab ever scanned, alone or printed
 * on Kodak 2383 and projected (engine projection.rs). */
export const readersOf = (id) => (filmOf(id).slide ? ['slide'] : filmOf(id).cine ? ['none', 'print'] : ['none', 'frontier', 'noritsu']);
/** Stock `id` is read by the movie negatives' choice (`cineScan`): a slide has none. */
export const choosesCine = (id) => !!filmOf(id).cine && !filmOf(id).slide;
/** What stock `id` is read with: a slide's projector, the lab scanner chosen for the photo films, `cineScan` for the movie ones. Two choices, each kept while the other is in
 * use (the edit states, the presets and the store hold both). A state from before the print (8.6) has no `cineScan`: 'none', as it was. */
export const scannerFor = (id, chosen, cineScan = 'none') => (filmOf(id).slide ? 'slide' : choosesCine(id) ? cineScan : chosen);
/** The light stock `id` is balanced for, K: tungsten lamps for the T stocks (their makers' 3200 K), daylight for the rest. */
export const filmLight = (id) => filmOf(id).light ?? LIGHT_REF;
/** The print film of stock `id`'s engine: the movie negatives' 2383. The others' is never printed on (the scanner reads the negative), but the engine needs one. */
export const paperOf = (id) => (choosesCine(id) ? 'kodak_2383' : PAPER);
export const PAPER = 'kodak_portra_endura';
/** What the interface shows of stock `id`: its FILM_CARD, the group (kind: 'color' / 'bw'), the ISO, the name without the ISO (under) and the grain's step (step: 1, fine, .. GRAIN_STEPS). */
export const filmCard = (id) => {
  const { id: key, short, name, iso, grain: { bw } } = filmOf(id), kind = bw ? 'bw' : 'color', { grain, ...card } = FILM_CARD[key];
  const step = 1 + Math.ceil(Math.log(grain / GRAIN_STEP1) / Math.log(GRAIN_RATIO));
  return { ...card, kind, name, iso, under: short.replace(new RegExp(` ${iso}$`), ''), step: Math.min(GRAIN_STEPS, Math.max(1, step)) };
};
/** The DIR couplers of stock `id`: Gold's fitted ones (look.js V4_DIR), scaled between the layers by its `interimage` (none on Phoenix). */
export const filmDir = (id) => ({ ...V4_DIR, inhibition_interlayer: V4_DIR.inhibition_interlayer * (filmOf(id).interimage ?? 1) });
/** The grain of stock `id` (engine GrainParams): its crystals' area and its dye clouds' (or silver grains') size. */
export const filmGrain = (id) => {
  const { slide, grain: { area, cloud, bw } } = filmOf(id);
  return { ...GRAIN, ...(bw ? GRAIN_BW : slide ? GRAIN_SLIDE : null), crystal_area_um2: area, cloud_um: cloud };
};
/** The emulsion's spread of stock `id` (engine HalationParams scatter_um, scatter_wide). */
export const filmScatter = (id) => { const [um, wide] = filmOf(id).scatter; return { scatter_um: um, scatter_wide: wide, ...filmOf(id).halo }; };
/** The engine profile of stock `id`: its own, or the one it borrows (`profile`: a film without a data sheet). */
export const profileOf = (id) => filmOf(id).profile ?? filmOf(id).id;
/** The profile's data file, as the engine looks it up (spektrafilm-wasm register_file). */
export const profilePath = (id) => `profiles/${profileOf(id)}.json`;
/** Engine overrides set when the engine is built for stock `id` (v4): V4_STOCK is fitted on Gold 200's own profile (look.js:
 * its red layer speed, and the shoulder where Gold's curves flatten by logE 1-2, gamma ~0.29 vs the mids' ~0.53; the other
 * stocks' profiles keep ~0.4-0.6 there, C200's red 0.24 and Pro 400H's red / green ~0.35 aside: their data, left as it is). */
export const stockParams = (id) => (profileOf(id) === FILM_DEFAULT ? V4_STOCK : {});
