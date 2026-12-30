// The look's tuned constants and the pure functions over them (from app.js, 4.45: one module per area). Every number keeps its
// measured reason next to it. app.js imports them; eval/appconst.py reads them (one source of truth for the eval scripts).
// Magenta ↔ Verde / Giallo ↔ Blu: Frontier C/M/Y keys are 0.01 density each (eval/frontier_model.json user_controls); since v3.34
// one slider step is half a key (a whole key per step was too strong), so ±30 reaches ±15 keys.
export const FRONTIER_KEY = 0.005;
// v2-calib: sign of frontier.cmy (+ = more filtration, i.e. the opposite colour); the sliders read +m greener, +y bluer.
export const frontierCmy = (u) => [0, -u.mshift * FRONTIER_KEY, -u.yshift * FRONTIER_KEY];

// Hyper Tone (Scanner, Frontier): a recovery for the extremes (user), with the machine's separate Highlight and Shadow levels,
// 5 steps each (SP-3000: Lower, Low, Normal, High, Higher; 0 here = off). Each level moves an area's light by level / 5 x
// HYPER_MAX of its map EV beyond the mids' dead zone (lib/hypertone.js DEAD_EV_HI / DEAD_EV_LO), in the input pass before the
// film (v4.9; it was a density lift in the scanner: milky, mottled shadows, hypertone.js). Fujifilm publishes no gains: HYPER_MAX
// (the top level) is a choice; with the dead zone the mids near grey are untouched (the first version flattened whole photos,
// user).
export const HYPER_MAX = 0.8, HYPER_LEVELS = 5;
export const hyperLevel = (v) => (v / HYPER_LEVELS) * HYPER_MAX;
export const HYPER_NAMES = ['off', 'molto basso', 'basso', 'normale', 'alto', 'molto alto'];
export const HYPER_THUMB_PX = 512;   // the map's source thumb: its resolution is the map's (lib/hypertone.js MAP_LONG)
// The lab operator's keys (Scanner tab, Frontier and Noritsu; SP-3000 manual, "Condition Setup and Maintenance" PP3-B1271E2:
// density key, Gradation Selection Hard2..Soft3 (Hard3..5 ours), Tone Adjustment highlight / shadow hard / soft, Saturation -9..+9, Bright Mode
// colour intensity -2..+4). The manual gives the levels, not what a step does: the step sizes below are choices.
// Densità: + = brighter print (v4.13, user: the lab's own sign, + = denser / darker, read backwards), 1/4 EV per step
// (FrontierParams.density, EV, + = brighter). Nessuno's Luminosità goes the same way and moves the inversion's mid grey by the
// same step (invert.js; a choice: one step size in the tab).
// Since 8.4 the end it goes to is spared, up the whites, down the blacks (frontier.rs Exposure). No published step for the SP-3000 or the Noritsu: a
// choice. Fuji's optical printer (US5001512A) has ~10 % of exposure per step, 0.14 EV; ours stays 0.25, saved photos and presets hold it.
export const LAB_D_EV = 0.25;
// Gradazione: what a level adds to the middle tones' slope (frontier.rs Tone, about L* 53, black and white still): Soft 3 x0.61 .. Hard 5 x1.65 at the
// very middle. No published step: a choice, close to the spread of the levels before 8.4 (whose Hard 4 / 5 whitened skies and pale walls).
// Hard3..5 are not on the SP-3000 (user asked for more, 4.32).
export const GRAD_STEP = 0.13, GRAD_NAMES = ['Soft 3', 'Soft 2', 'Soft 1', 'Normal', 'Hard 1', 'Hard 2', 'Hard 3', 'Hard 4', 'Hard 5'];
// Tono luci / ombre (Tone Adjustment, one level each way): highlight key +-0.5 (Hard: opener, brighter lights, 4.31 gentler, see
// frontier.rs HIGHLIGHT_UP; Soft, 4.56: a softer curve above mid grey, lights lower and more separation in the top stops, see
// frontier.rs SOFT_FULL); the frame's brightness is Densità's (the negative as a whole, the shoulder keeps the whites' detail);
// the shadows' own key (8.5, frontier.rs Shadow): Soft lighter, Hard deeper, black still black, mid grey and the lights where they were.
// 4.66 (user 2026-12-06: "staccano troppo tra poco e tanto, almeno 10 punti tra -5 e 5"): TONE_STEPS steps each way up to the
// same full level (Soft 5 / Hard 5 = the old Soft / Hard); the engine's keys are continuous (frontier.rs: highlight in -1..1,
// monotone; the shadows' gain linear), so each step is a fifth of the old one. Presets saved before store +-1 (presets.js migrates).
export const TONE_HI = 0.5, TONE_STEPS = 5;
export const toneName = (v) => (v ? `${v < 0 ? 'Soft' : 'Hard'} ${Math.abs(v)}` : 'Normal');
// Saturazione: 5 % per step on the scanner's saturation. Bright (Fujifilm: "saturation of primary colors ... without affecting
// the saturation of neutral colors or skin tones", IS&T ICIS 2006): +8 % per step on the green, cyan, blue and magenta knots of
// hue_saturation (red / yellow, where skin sits, untouched; greys have no hue).
export const LAB_SAT = 0.05, LAB_BRIGHT = 0.08;
export const labKeys = (u) => ({
  density: u.labD * LAB_D_EV, contrast: u.labGrad * GRAD_STEP, highlight: u.labHi / TONE_STEPS * TONE_HI,
  shadow: -u.labLo / TONE_STEPS, saturation: 1 + u.labSat * LAB_SAT,
});
export const labModel = (u, model) => (u.labBright === 0 ? model
  : { ...model, hue_saturation: model.hue_saturation.map((g, i) => (i >= 2 ? g * (1 + u.labBright * LAB_BRIGHT) : g)) });
// Hyper Sharpness (Scanner, Frontier; slider 0 = off): the engine's unsharp mask on the scan, gated by relative detail
// (ScannerParams.unsharp_threshold) so the grain is left alone and only structure is sharpened (the real machine's version
// fried the grain). Radius HS_UM on the film: about one Frontier scanner pixel (36 mm / ~3000 px; a choice). Amount at the
// slider's top HS_MAX (a choice: 1.0 until 6.5; 1.8 gives the same effect on the softer scan the Frontier's optics now leave). Gate t0 / t1 measured at the preview pitch on the v4 Frontier rock (grain 3.1x): relative
// detail at HS_UM in flat sky (grain) p99 0.032, on rock structure p50 0.085; scaled with the pixel pitch as Nitidezza's
// (finer export pixels carry stronger per-pixel grain).
export const HS_UM = 12, HS_MAX = 1.8, HS_T0 = 0.03, HS_T1 = 0.08;

// v4: the film alone. Pre-film modifiers that are not the film (Texture, the lens) start at 0, the user can still add them;
// grain and halation are the film's own and start (and reset, Azzera) at its values: Grana 2.2× (user 2026-12-06; since 6.6
// that is each stock's grain as real scans show it: the slider scales it), Halation at the stock's antihalation (1).
export const V4_FILM = { grain: 2.2, halation: 1 };

// DIR couplers (film stage): inter-image inhibition 1.0 / 1.0 (same layer / between layers), fitted on real Gold 200 (eval/gold200:
// the film's chroma on registered pixels 0.91 / 0.97 of the film's); core 7 um, the widest that keeps the edge rim within ~1 L* (the
// kg200 scans' p75 overshoot), the engine's 200 um tail kept. History: eval/V4.md, "Look constants", V4_DIR.
export const V4_DIR = { inhibition_samelayer: 1.0, inhibition_interlayer: 1.0, diffusion_size_um: 7 };
// v4 Scanner 'Nessuno': the narrowband scan with the film-type setup (engine NarrowbandParams.setup: each channel on the stock's
// grey axis, per level of its grey ramp, base and mask removed), inverted with one black / white for the three channels (invert.js,
// shared). The per-channel inversion it replaces took each channel's range from the frame and stretched the one with the least:
// on a sunset (IDG_20261022_182651_466) the grey-blue sky between the clouds came out cyan and the red clouds orange-pale
// (blue share of the upper sky 69 % vs the DNG's 19 %); on the barn of the gold200 dataset the white wall came out cyan. With the
// setup, both follow the DNG (the film's own rendering stays: Gold reads a blue sky deeper than its RGB, by its spectral layers).
export const NARROWBAND = { setup: true };
// Film layer speeds and shoulder (engine film_render, set when the engine is built). Red +0.75 EV: fitted on real Gold 200 for the
// mids' cast; the setups have since taken its colour effect, it stays for where the red layer sits on its curve (its grain; the v4
// grain was measured with it). Shoulder above logE 1.0 with tau 2.5: a +5 EV tripod bracket on a real Frontier (ikigai) keeps
// its contrast (-11 vs real -14) and level (+3 vs +2 L*); one scene, a fit. History: eval/V4.md, "Look constants", V4_STOCK.
export const V4_STOCK = { film_render: { layer_speed_ev: [0.75, 0, 0], shoulder_log_e: 1.0, shoulder_tau: 2.5 } };
// v4 Frontier AutoSetup reads the colour from near-neutral pixels (engine FrontierAutoParams.neutral_sigma, density): a frame
// filled by one colour no longer pulls it towards grey (the Frontier's "subject failure"). Measured (sf-eval, v4 Frontier):
// green park ORF Y key -0.065 -> -0.018 (its grey path no longer pink), tungsten cat C +0.035 -> +0.024 (a real cast still read),
// neutral frames within 0.01. 0.03 / 0.1 bracket it (-0.014 / -0.023 on the park); 0.06 is the middle, a choice.
export const V4_NEUTRAL_SIGMA = 0.06;
// Frontier AutoSetup, fitted on the real Frontier's Gold 200 frames (eval/frontier_cp, recon_model.py: each scene rebuilt and
// exposed as the camera did, -1..+2 EV; rms 3.25 L* on the 20 frames): strength 1.0 (the real machine compensates exposure in
// full), highlight_weight 0.6 on each pixel's densest channel (bright saturated subjects are guarded), target_offset -0.07,
// k_col 0.68 (a tungsten frame keeps the real lab's residual warmth; 3200 K assumed: a lower bound). Dense frames: clamp 1.0
// density (~7 EV; the real bracket is compensated to +5 EV). Thin frames: thin_lift 0.85 beyond thin_ev_lo, colour corrected as
// a normal frame (a real -1/-2/-3 EV bracket prints 2.0 / 3.7 / 7.9 L* darker; ours 0.6 / 3.6 / 6.6). ref_d_per_ev (5.1): the
// key in EV, the density constants read at Gold's slope (FrontierBase::d_per_ev of Gold in the Frontier's bands, the app's
// params: Halation 1, Rec.2020 input), so a steeper stock is not keyed darker; re-measure it if the bands or the development
// change. Low-key frames (5.8, a lit subject on a dark field): half of a lifting key (lowkey_lift 0.5) once the highlights sit
// 3.6 EV or more over the trimmed mean (none taken off below 2.6). The real Frontier prints the CP Studio (chart on black) and
// Night frames at -1 EV 3.9 / 3.8 L* darker than at 0 EV, the Charts / Daylight / Landscape ones at the same level; ours lifted
// all five in full (recon_model.py exposure check, the engine's spread 3.8-5.3 EV vs 1.4-2.4; the thresholds sit in the gap
// between them, a choice): Studio / Night at -1 EV 31.8 / 32.7 -> 29.0 / 27.1 L* (real 28.4 / 27.8), normal frames unchanged.
// History: eval/V4.md, "Look constants", V4_AUTO.
export const V4_AUTO = { strength: 1.0, k_col: 0.68, highlight_weight: 0.6, target_offset: -0.07, highlight_max_channel: true, clamp_density_dense: 1.0,
  thin_lift: 0.85, thin_k_col: 0.68, ref_d_per_ev: 0.14059, lowkey_lift: 0.5, lowkey_spread_lo: 2.6, lowkey_spread_hi: 3.6 };
// Film-type setup beyond the neutralised range, both ends (both scanners): red and blue at their native slope. 6.11; blue was 0.75, a compromise with the milky
// blue-grey blacks of the real -3 EV scans (chromatic dE00 there 7.2 with it, 8.5 without) made on a chart taken as evenly lit. With its real light (eval/frontier_cp/README.md,
// "The chart's light") 1.0 is closer on both machines at -1 / 0 / +1 EV: the Noritsu's shadows b* -5 -> -2, the whites' yellow gone, colours by 0.02-0.44 dE00.
// The -3 EV blacks are the price. History: eval/V4.md, "Look constants", V4_TOE_SLOPE.
export const V4_TOE_SLOPE = [1.0, 1.0];
// Frontier tone and colour, fitted on the Color Precision tool's Gold 200 chart frames (ColorChecker SG + Kodak grey scale,
// -1..+2 EV, eval/frontier_cp: fit_tone.py, proto_all.py) with the operator's keys as free nuisances. Tone: gradation_a 11.15,
// black 0.023, white 0.97 (grey L* rms 1.6-2.0), no shoulder (0.95); white_top: above the chart's brightest patch (encoded 0.92)
// the curve rises to 1.0 (the kg200 scans reach L* 98-100; a sun-lit white cat's fur kept its steps), nothing below moves.
// Colour: saturation 0.92 and per-hue lightness / saturation / rotation (knots R Y G C B M; Fujifilm documents its LUT acting by
// hue), the green sensor at 555 nm (red and orange apart), warm_hue_shift 6 for skin (faded on vivid ambers, frontier.rs
// WARM_VIVID): chromatic dE00 -1 / 0 / +1 / +2 EV 3.5 / 4.0 / 3.5 / 3.7, chroma 1.06 of the real. History: eval/V4.md, "Look constants",
// V4_FRONTIER. vivid_turn (6.18): the green-cyans, 8-13 deg (Lab) too green on six Kodaks, right on the Noritsu's scans of the same negatives, so the machine's.
// Their patches' dE00 4.4-4.7 -> 3.2-3.7, on nine films' Studio charts, unseen by the fit, -1.46 +- 0.27; greys and skin still (eval/frontier_cp/README.md, "The machines' own errors").
// deep_colour (6.9, each machine its own): dark colours deeper, duller, dark blues less violet. Fitted on the dark patches of six Kodaks'
// charts at -1 / 0 / +1 EV, the operator's keys free; dE00 on them, Frontier 6.4 -> 5.1, Noritsu 7.1 -> 5.3; fitted on three stocks and tested
// on the other three it gains as much (eval/frontier_cp/README.md, "Dark colours").
// What the two machines share in the engine's scanner model, neither refits it (both inherit v3's Gold look, v3.16-3.18, tuned by
// eye on 3 samples with a Gold 200 reviewer): the scanner sensors' widths (narrower B), the film-type setup's toe and its
// neutralised range (1.5 EV: the cast out of the deep shadows; V4_TOE_SLOPE above). highlight_neutral 0.6 from linear luma 0.38 (cream / yellow-green
// out of pale whites and light tones; v3.18's, the Noritsu too since 6.10: its whites were b* +2..+9 warmer than the real machine's on six Kodaks at -1 / 0 /
// +1 EV, their dE00 2.6-5.9 -> 1.7-3.7; 1.0 measured a little better but leaves no cream at all; eval/frontier_cp/README.md, "Vivid yellows, whites").
const LAB_SHARED = { sensor_fwhm_nm: [40, 50, 40], setup_toe_slope: V4_TOE_SLOPE, setup_neutral_ev: 1.5, highlight_neutral: 0.6 };
// The Frontier keeps one more of v3's ops (v3.18): balance Y 0.02 / M 0.005 (a step of warmth in mids and lights). Its warming of dark grey-blues, by eye for rocks,
// went in 7.23: it took dark blue clothes for grey, in blotches (eval/giuria/README.md); saturation_warm off (v3.19's sunset tuning
// turned yellow-orange fur pink). green_hue_shift off since 7.17: v3's 20, by eye for woods, turned the dull dark greens towards yellow, so foliage kept one hue from light to
// shadow (Lab 124-127 deg) where the real Frontier's Gold cools it (126-128 at L* 42-55, 142-149 at 10-20). With it hue_shift's green knot 6.0 -> 3.5 holds the vivid greens. Charts,
// dark greens' dE00 at 0 EV: six Kodaks 5.80 -> 5.48, three Fujis 6.34 -> 5.68; all colours 3.72 -> 3.72, 4.76 -> 4.72;
// 11 Frontier scans of another photographer's rolls, L* 10-20 to 42-55: 142 / 132 / 127 / 123 deg, our foliage 119 / 115 / 114 / 115 -> 128 / 121 / 118 / 116 (eval/frontier_cp/README.md, "Dark cyans").
export const V4_FRONTIER = { ...LAB_SHARED, balance_cmy: [0, 0.005, 0.02], saturation_warm: 0, gradation_a: 11.15, black_point: 0.023, white_point: 0.97, white_top: 1.0, white_top_from: 0.92, shoulder_start: 0.95, shoulder_sharpness: 0,
  saturation: 0.92, saturation_blue: 0.05, blue_hue_shift: 18, green_hue_shift: 0, sensor_peak_nm: [650, 555, 450], warm_hue_shift: 6,
  hue_lightness: [0.91, 0.93, 0.57, 0.80, 0.95, 0.93], hue_saturation: [0.86, 1.08, 0.94, 1.07, 0.77, 0.76], hue_shift: [2.4, 1.3, 3.5, 4.1, -2.9, 15.3],
  vivid_turn: { hue: 177.5, width: 34, shift: 13 },
  deep_colour: { luma: [0.03, 0.085], saturation: 0.68, lightness: 0.7, blue_shift: 12 } };
// v4 Noritsu (Scanner tab): the Frontier's scanner model with a Noritsu's tone, colour and AutoSetup, fitted as V4_FRONTIER on the
// same Color Precision Gold 200 frames scanned on their Noritsu (eval/frontier_cp). It overrides the v3 Gold-look ops not in LAB_SHARED (they
// are not the Noritsu's). Tone: a 9.26, black 0.025, white 1.0 (opener whites than the Frontier's 0.97), grey L* rms 1.25.
// Colour: per-hue lightness / saturation / rotation (6 knots, proto_all.py then the engine): dE00 6.4-6.7 -> 4.3-4.5 over
// -1..+2 EV, chroma 1.06 of the real. The magenta rotation (31 deg) is the machine's: on the same negatives the real Noritsu
// renders magentas / purples / violets 8-24 deg redder than the real Frontier (9 patches, every EV); here it takes dE00 4.75-4.93
// -> 4.31-4.49 at the 4 EVs, helps 7 patches (B4 9.6 -> 2.4, H3 11.0 -> 4.7), worsens none by more than 0.2. Balance: the Noritsu's greys are warm in the shadows / mids, neutral in the lights (mid b*
// +13 on the chart frame, +7 outdoors, against the Frontier's +4.5 / +2): C M Y +0.02 / +0.05 / +0.075 over the Frontier's
// balance, the mean of the chart-frame fit (0.03 / 0.068 / 0.103) and the outdoor frame's about half of it.
// vivid_turn (6.10): the real Noritsu prints vivid yellows lemon, ours were 6-9 deg (Lab) too orange on every Kodak; the ambers beside
// them right, so not a hue_shift knot. Yellow patches' dE00 at -1 / 0 / +1 EV 5.7 / 6.0 / 6.3 -> 2.9 / 2.5 / 3.0, the same on stocks and exposures
// left out of the fit; the Frontier's yellows need none (eval/frontier_cp/README.md, "Vivid yellows, whites").
// 4.16, skin: with each frame's light-grey cast removed, the Noritsu's skin is still +4..+5 deg yellow at every EV, the chain's
// error the Frontier corrects with warm_hue_shift 6 (WARM_VIVID keeps the ambers): the same here. Skin hue at 0 EV +7.6 -> +2.7
// deg, chromatic dE00 -3 / -1 / 0 / +1 / +2 7.31 / 4.48 / 4.42 / 4.49 / 4.58 -> 7.26 / 4.30 / 4.25 / 4.24 / 4.43, +3 / +4 4.71 /
// 4.93 -> 4.90 / 5.07 (the price; 4: 4.27 at 0 EV, 4.79 at +3, softer). A choice for the common exposures.
// The sensor peaks are v3's (v3.16: farther R), not refitted.
export const V4_NORITSU = { ...LAB_SHARED, sensor_peak_nm: [650, 540, 450], gradation_a: 9.26, black_point: 0.025, white_point: 1.0, shoulder_start: 0.95, shoulder_sharpness: 0,
  saturation: 1.0, saturation_blue: 0, blue_hue_shift: 0, green_hue_shift: 0, saturation_warm: 0, warm_hue_shift: 6,
  balance_cmy: [0.02, 0.055, 0.095],
  hue_shift: [2, -4.8, 3.1, 1.8, 1.6, 30.8], hue_lightness: [1.16, 0.99, 0.69, 0.86, 0.91, 0.94], hue_saturation: [0.84, 0.94, 0.96, 0.91, 0.62, 0.87],
  vivid_turn: { hue: 87.4, width: 30, shift: 16 },
  deep_colour: { luma: [0.03, 0.15], saturation: 0.95, lightness: 0.5, blue_shift: 11 } };
// Noritsu AutoSetup: highlight-anchored, as the real machine (it barely lifts a dark frame, compensates exposure in full): the
// highlight guard, target_offset 0.10 (rms 4.2 L* with margin -0.08 on scenes rebuilt from its 20 real Gold frames; the rest is
// per scene). Margin -0.02 since 7.16: with -0.08 a big bright sky kept the subject dark and stayed grey; on five of those frames both
// miss alike (rms 4.6 / 4.5), eight photos and a blind judge chose (+0.06 washed a sunset out; eval/giuria/README.md). k_col 1.15 with
// clamp_colour 0.3 (the real tungsten frame's residual warmth), the Frontier's dense clamp (no Noritsu bracket beyond +2 EV), ref_d_per_ev Gold's slope in the Noritsu's bands (5.1, as V4_AUTO). History: eval/V4.md, "Look
// constants", V4_NORITSU_AUTO.
export const V4_NORITSU_AUTO = { strength: 1.0, target_offset: 0.10, highlight_margin: -0.02, k_col: 1.15, clamp_colour: 0.3, clamp_density_dense: 1.0,
  ref_d_per_ev: 0.16102 };
/** The film camera's lens: gaussian sigma, µm on the film (engine CameraParams lens_blur_um). With each stock's emulsion from its data sheet,
 * the real charts' edges ask for one more blur of 8 µm, the same on four Kodaks and both scanners; the phone's own sharpest edges already
 * measure 5-8 µm (three sample raws), so 4 brings the sum there (eval/mtf/README.md). */
export const LENS_BLUR_UM = 4;
/** The scanner's own softness (optics and sensor, less its sharpening): sigma (µm on the film) of its blur on the film it reads, image and
 * grain alike (engine ScannerParams optics_um). Measured on the grain of the same negatives on both machines (eval/grain/README.md): the
 * Noritsu's is as fine as its pixels, the Frontier's falls off as through this. */
export const SCANNER_OPTICS_UM = { frontier: 6.7, noritsu: 0, none: 0 };
/** A movie negative printed and projected (engine ProjectionParams). LIGHT_KEY: a step of Magenta / Giallo, log10 of the printer's light: 30 of them do to a
 * mid grey what they do on Nessuno (about 0.33 of density, over the print's slope of ~3); about 4.5 of a lab's printer points, 0.025 each. FLARE: the
 * stray light of a cinema, share of the white: the 2383's black alone (L* 0.5) reads as a hole on a phone. A choice, by eye: not measured. */
const LIGHT_KEY = 0.0037, FLARE = 0.003;
/** The print's keys: `auto`: [the level (EV) that prints as mid grey, the light's cast on each layer] (app.js printLights). Luminosità moves the light
 * that grey is printed at, as on Nessuno; a layer with more of the printer's light has more dye, so + (verde, blu) is less of it. */
export const printKeys = (u, [aim_ev, r, g, b]) => ({ aim_ev, aim_y: 0.18 * 2 ** (u.nbBright * LAB_D_EV), lights: [r, g - u.mshift * LIGHT_KEY, b - u.yshift * LIGHT_KEY], flare: FLARE });
/** A projected slide's keys (engine projection.rs slide_lut). Nobody times a slide: at 0 it is as the film took it, exposure and light's cast in it. Luminosità,
 * Magenta and Giallo then move its middle tones as on a copy, black and clear white still: Luminosità by its step on the other readers, a key of colour by
 * what 30 of them do to a mid grey there (0.33 of density, LIGHT_KEY's note). FLARE as for the print: the same projection. */
const SLIDE_KEY = 0.33 / 30;
export const slideKeys = (u) => ({ aim_y: 0.18 * 2 ** (u.nbBright * LAB_D_EV), lights: [0, -u.mshift * SLIDE_KEY, -u.yshift * SLIDE_KEY], flare: FLARE });
/** What the stocks' grain shares (engine GrainParams); each stock's own crystals and dye clouds: films.js `grain`. How it runs along
 * the tones, fitted on real scans (eval/grain/README.md): in colour a few fast crystals carry the shadows and the mids (a fifth of the
 * density, saturating early); silver has one population whose noise grows with the density (variance ~ D, Siedentopf). layer_coupling:
 * the lab's software takes most of the colour noise out, down to a* 0.5 and b* 0.7 of the L* grain on a real Noritsu. 0.7 since 7.19: on
 * ten photos 0.82 left a* and b* 0.3 in the mids, a grey grain that three blind judges saw as laid on top (eval/grain/README.md, "Colour noise"). layer_area (7.21): the blue-sensitive
 * layer's crystals are bigger than the others', 3 times by area: with equal layers the Noritsu's b* noise came out as strong as its a* (0.62 / 0.58 of L*),
 * where every one of 11 real colour stocks has more b*; 3 gives Gold 0.49 / 0.74, the charts say 0.52 / 0.76. */
export const GRAIN = { fast_count_frac: 0.0068, fast_od_share: 0.22, fast_k: 4.3, layer_coupling: 0.7, layer_area: [1, 1, 3] };
/** A slide's: what the first developer left makes the dye, and it took the big fast crystals first, so one population, the slow ones, carries the tones
 * (the deep shadows aside, where the fast ones never developed: left out). From how the process works, not measured. */
export const GRAIN_SLIDE = { fast_od_share: 0 };
export const GRAIN_BW = { fast_od_share: 0, uniformity: [0, 0, 0], layer_area: [1, 1, 1] };
