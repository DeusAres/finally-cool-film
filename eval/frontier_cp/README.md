# Real Frontier reference (v4 Frontier calibration)

Data (not in this repo: no licence stated, © O10 Media LLC, used for measurement only): the Color Precision
[film comparison tool](https://www.colorprecision.com/pages/film-comparison-tool). The same negatives are scanned on a "Frontier"
and a "Noritsu", 3128×2082 sRGB PNGs, exported from Lightroom. Per the page there were no colour adjustments, only "minor exposure
adjustments". The lab is not named. The Charts set has Gold 200 at -1 / 0 / +1 / +2 EV (and 0 EV tungsten, and a +1 push) with:
- a ColorChecker Digital SG (Calibrite);
- a SpyderCheckr 24;
- a Kodak Q-13 grey scale.

Files: `colorprecision-cdn.s3.us-east-1.amazonaws.com/Pictures-for-Slider-Comparison/Charts/Gold-0EV-Frontier.png` etc.
Fujifilm (another session: its own light and wall): `.../Exterior-Film-Scans-Tool/Charts/C200-plus0EV-Frontier.jpg` etc. (C200,
Superia-400, Pro-400H, ...; `minus1EV` / `plus0EV` / `plus1EV` / `plus2EV`), 2841×1937, `SET=Fuji` in measure_real.py.
SG reference: X-Rite Lab D50, November 2014 edition, from [zenodo.org/records/3245895](https://zenodo.org/records/3245895)
(`ColorCheckerSG_After_Nov2014.txt`, put it in WORK or set `SG_REF`).

Run from a WORK directory (needs sf-eval, scripts/eval/build-sf-eval.sh; python with numpy, scipy, opencv, Pillow):

    python3 -I measure_real.py CHARTS/Gold-0EV-Frontier.png CHARTS/Gold-*EV-*.png > real.json   # SG 140 + Kodak 20 patches
    python3 -I measure_real.py CHARTS/Gold-0EV-Frontier.png --check                            # sg_check.jpg: the boxes
    SET=Studio python3 -I measure_real.py STUDIO/Gold-0EV-Frontier.png STUDIO/Gold-*.png > real_studio.json   # SG on black
    python3 -I measure_charts.py CHARTS/Gold-0EV-Frontier.png CHARTS/*.png > charts_measure.json  # Spyder + Kodak (Charts)
    CP_SLIDER=SLIDER python3 -I recon.py && python3 -I autorecon.py NAME '{auto params}'      # Auto on the rebuilt real frames
    CP_SLIDER=SLIDER python3 -I recon_model.py NAME '{auto params}' [SET/FRAME ...]   # level error on any frame (SCAN=Noritsu)
    # (recon_model.py / sgref.py read ColorCheckerSG_After_Nov2014.txt and slider/ from the current directory: run in WORK)
    python3 -I sim.py ext '{"scanner":{"frontier":{"model":{"gradation_a":0.001,"shoulder_sharpness":0,"black_point":0,
        "white_point":1,"range_density":2.4,"highlight_neutral":0}}}}' -1 0 1 2   # linear curve: density per patch
    python3 -I fit_tone.py Frontier gradation_a,black_point,white_point '{"shoulder_sharpness":0,"shoulder_start":0.95}'
    python3 -I fit_colour.py NAME '{tone}' '[density,c,m,y]' saturation,saturation_blue,blue_hue_shift,green_hue_shift
    python3 -I colour.py NAME '{model}' EV        # nuisance keys fitted on the greys, then chroma / hue / L by hue family
    python3 -I probe.py NAME '{sf-eval overrides}'  # one render, fixed keys: lightness vs the grey of the same reference L*, by family
    python3 -I proto_hs.py col_0.json:Gold-0EV-Frontier col_m1.json:Gold-minus1EV-Frontier ...   # per-hue saturation prototype
    python3 -I grid.py out.png Gold-0EV-Frontier col_A.json col_B.json   # split patches: real | renders

## Method
- `sim.py` builds the chart as a scene-linear Rec.2020 frame:
  - the SG patches from the reference Lab (Bradford to D65), in the real layout at half the real pitch (36 mm = 1564 px);
  - the Kodak steps at reflection density 0.05 + 0.1 i (nominal, unverified);
  - a dense neutral ramp;
  - a neutral surround.

  The frame is rendered with sf-eval (`--gains`: AutoSetup runs on the frame), with the v4 Frontier params of `mkfrontier.py`.
  That mirror of app.js is written by hand, without V4_FRONTIER.
- Nuisances: the operator's / Lightroom's brightness (the Frontier density key, per frame), the colour balance (C M Y keys, fitted
  on the SG greys; the wall and the lab's AutoSetup are unknown), the Kodak card's light (it reads ~0.5 EV darker than the SG on
  both machines: lower in the frame).
  Since the density key fades towards the end it goes to (frontier.rs `Exposure`) the brightness nuisance is no longer a plain exposure: far from 0 it bends
  the tone. The fits below were made with the plain shift.
- Tone: the gradation stage is per channel after the film-type setup, so one render with a near-linear curve gives each patch's
  normalised density; `curve.py` (a port of frontier.rs Gradation, matches the engine to 0.004 encoded) then fits the curve in
  Python.
- Colour: Nelder-Mead on the mean CIEDE2000 of the 76 chromatic SG patches, one render per evaluation. I4 and M3 are left out:
  on this Calibrite chart they differ from the X-Rite data (both machines agree with each other, 45-90° away in hue from the
  reference).

## Results (2026-10-22)
- **Tone.** The real machines have a steeper gradation than the old guessed curve (a 9.6 Frontier / 9.3 Noritsu, 6.2 before):
  deeper lower mids and blacks (Kodak step 15: 7 L* real, 13 ours), firmer mids, no shoulder needed. Grey L* rms is 2.6 -> 1.2
  over -1..+2 EV.
- **Colour.** The real Frontier keeps 0.80 of the chart's chroma (Noritsu 0.90, the old v4 1.12): saturation 0.84. The cyan-blue
  boost of v3.16 goes (0.15 -> 0.05). v3's hue rotations are confirmed (fitted 22 / 20 deg vs 17 / 24). dE00 7.2 -> 6.6
  (0 EV, fitted), 7.5 / 7.2 / 7.6 -> 6.0 / 6.4 / 6.5 (-1 / +1 / +2 EV, held out).
- **Step 2: saturated greens and cyans.** After step 1 they were 5-11 L* (vivid greens up to 21 L*) lighter than on the real
  Frontier, measured against a grey of the same reference L* (`probe.py`, so the keys do not matter).
  - Ruled out by experiment:
    - DIR inhibition 0.6 helps but is film stage, and gold200 wants 1.0;
    - a steeper short-wavelength flank of the green layer only moves the cyans 9.9 -> 8.2 and makes greens / blues worse;
    - a green sensor band at 559 nm fits better with fixed keys, but with refitted keys the gain is only 0.3-0.5 dE00, the
      blue gets worse, and the second-hand LED graph says 537 nm.
  - Fix: a scanner-stage op that darkens saturated colours, chromaticity kept. Fujifilm documents its 3D LUT acting on
    "highly saturated cyan/green" (IS&T ICIS 2006).
    - First version: `cyan_green_darken`, opponent hues ~112-214 deg, in proportion to relative chroma (0.19-0.66),
      prototyped with `proto.py`, fitted 0.46.
    - It is now `hue_lightness` (step 4).
  - Result with that first version: greens / cyans lightness +3.8 / +9.9 -> +2.0 / +0.2 L*. dE00 at 0 / -1 / +1 / +2 EV:
    5.7 / 4.8 / 5.2 / 5.4 (step 1: 6.6 / 6.0 / 6.4 / 6.5).
- **Step 3: chroma by hue.** After step 2 reds / skin / magentas / blues were 1.2-1.4x the real chroma, yellows / greens 1.0.
  Engine `hue_saturation` adds a saturation gain per hue (6 knots on the opponent hue: red, yellow, green, cyan, blue, magenta).
  It was prototyped on the rendered patches (`proto_hs.py`, fit at 0 EV, tested on the others), then refitted with the engine:
  0.88 / 1.06 / 0.97 / 1.04 / 0.73 / 0.64. dE00 0 / -1 / +1 / +2 EV: 5.3 / 4.5 / 4.8 / 5.1 (step 2: 5.7 / 4.8 / 5.2 / 5.4);
  chroma 1.05 of the real overall.
- **AutoSetup (density and colour).** The PNGs' Lightroom settings (XMP) are all 0, with a linear curve and white balance as
  shot. So brightness and casts are the lab's, not a post adjustment.
  - Density, exposure. Over -1..+2 EV the real Frontier keeps the SG mid grey at L* 66.8-69.2: full compensation. v4 uses
    strength 1.0; v3's 0.85 drifted ~+11 L*.
  - Density, level: v3's (target_offset 0.0109) up to 4.0; 4.1 below ("Level since 4.1").
    - A first fit on the Charts frame alone (target 0.16, `autolevel.py` on a synthetic frame with the wall and the board)
      matched its 67 L* but made outdoor photos washed out (user; sea / rock mean L* 51 / 47 -> 67 / 60).
    - The other frames with charts show the lab's level depends on the scene. Mid grey: grey wall 67, black studio 80
      (`SET=Studio measure_real.py`), outdoors 53 (Spyder greys; their reflectance read off the Charts frame).
    - `recon.py` rebuilds each frame's scene from the scan through its own grey patches; `autorecon.py` runs our Auto on it:
      | AutoSetup | wall | black | outdoors |
      |---|---|---|---|
      | target 0.16 | 75 | 86 | 76 |
      | v3 target, strength 1.0 | 58 | 86 | 59 |
    - Ours tells the wall frame from the outdoor one much less than the lab does. The outdoor scan's clipped background hides
      how bright it really was, so the reconstruction is weakest there. The v3 level is the one closest outdoors, the app's
      use.
  - Colour, from the tungsten frame. Real Frontier, tungsten over daylight, greys dark / mid / light: b* +12 / +25 / +14, a* -4
    at mid (the red goes). The Noritsu corrects more. Ours, under a simulated 3200 K (`sim.run(..., gains=(1.486, 1, 0.439))`,
    the Planckian / D65 ratio in Rec.2020), with k_col x strength:
    - 0.26 (v3) leaves +29 / +35 / +26, a* +9;
    - 0.6 leaves +24 / +24 / +12;
    - 0.85 leaves +19 / +18 / +6.
  - v4 uses 0.68 (app.js V4_AUTO), a lower bound: the light's temperature is not known.
  - Level since 4.1: the key is read partly from the highlights (engine `highlight_weight`: the key that puts the G 95th
    percentile on the knee, blended with the trimmed-mean key; both move alike with exposure, so the compensation stays full).
    Grid on the three rebuilt frames (mid grey, wall / black / outdoors; real 67 / 80 / 53):
    | highlight_weight, target_offset | wall | black | outdoors | rms |
    |---|---|---|---|---|
    | 0, 0.0109 (v3) | 58 | 86 | 59 | 7.2 |
    | 0.5, -0.10 | 60 | 81 | 56 | 4.3 |
    | 0.6, -0.12 | 62 | 79 | 57 | 3.6 |
    | 0.7, -0.16 | 64 | 77 | 58 | 3.9 |
    | 0.8, -0.16 | 68 | 76 | 61 | 4.7 |
    v4 uses 0.6 / -0.12. The outdoor frame's mean and 95th percentile in EV sit within 0.1 / 0.4 of the wall frame's, so no
    statistic of the frame explains the lab printing it ~14 L* darker; it stays ~4 L* too bright.
  - Check on frames without grey patches (`EVS=-1,0,1,2 recon_model.py`): each scene's 0 EV scan is turned back into a scene
    through our own tone curve at zero keys (fitted to the real one), then exposed by 2^ev as the camera did; our render's mean
    L* is compared with the real frame at that EV. All 20 Gold Frontier frames, mean L* ours - real per scene (+ = brighter):
    | | Charts | Studio | Daylight | Landscape | Night | rms (20) |
    |---|---|---|---|---|---|---|
    | v3 level (4.0) | -8.7 | +3.0 | +2.1 | -12.4 | +8.6 | 8.2 |
    | 0.6 / -0.12 (4.1) | -3.1 | -0.5 | +3.7 | +2.0 | +0.5 | 2.8 |
    Landscape and Night were not in the fit. Left: at +2 EV the harbour is +4.8 (its highlights in the film's shoulder, where
    density per EV falls, under-correct). The highlight term read in EV along the grey ramp fixes it but over-corrects the
    other scenes at +2 EV (rms 3.2 / 3.4 / 3.5 at target -0.12 / -0.08 / -0.16): not taken.
    The default mode (each frame rebuilt from its own scan) loses the negative's exposure: it is a level check at 0 EV only.
    The Noritsu, exposure-faithful (`SCAN=Noritsu EVS=...`): rms 4.7 L* over the 20 frames (Charts -3.1, Studio -0.2,
    Daylight +6.3, Landscape +4.8, Night -4.4 mean). The Frontier's blend (highlight_weight 0.4-1.0, target -0.36..+0.12,
    margin back to 0.1672, fitted on Charts / Studio / Daylight) does not beat its highlight-anchored setup there (4.9-13.0 vs
    4.5 L*): its grey-wall vs outdoor gap (~12 L*) is not in those statistics either. Kept.
- **Step 4: lightness and hue by hue.** After step 3, saturated colours of every hue were still lighter than real (blues
  +4.8 L*), and the cyans were 24 deg greener.
  - Engine `hue_lightness` (6 knots, the same chroma ramp 0.19-0.66) replaces `cyan_green_darken`; `hue_shift` (6 knots, deg,
    luminance kept) is added.
  - Prototyped with `proto_hl.py` on renders without the old op (fit at 0 EV, tested on the others):
    - lightness 0.91 / 0.92 / 0.46 / 0.75 / 0.90 / 0.96;
    - rotation 3 / 1 / 6 / 7 / -5 / 12 deg.
  - Engine, keys refitted: dE00 0 / -1 / +1 / +2 EV 4.4 / 4.0 / 3.9 / 4.1 (step 3: 5.3 / 4.5 / 4.8 / 5.1). Chroma 1.06 and
    lightness +0.1 L* of the real; blues +1.8 L*; cyan hue -18 deg.
- **Open questions.**
  - Cyan, per patch (`colour.py` at the 4 EVs, sim - real hue): the "cyan family -18 deg" median was set by the dark /
    low-chroma patches (B7, E9, J2: chroma 7-18, their hue swings -63..+2 deg with EV) and by D9. Consistent errors: green-cyans
    C9 / D9 / F9 (opponent hue 155 / 169 / 183) -12 / -19 / -7 deg; the greens below 146 and the cyans / blues from 215 are within
    5 deg. `proto_rot.py` (an extra rotation, 12 knots, fit at 0 EV): all knots free -> dE00 -0.06..-0.17, D9 -20 -> -16; only the
    150 / 180 / 210 knots -> -0.03..-0.11, F9 overshoots before D9 is fixed. D9 sits 49 deg from C8 in our render, ~28 on both
    real machines and on the reference: an error of our film / sensor chain on that dye, not a hue-smooth scanner trait. Left as
    is (a scanner-stage patch would be the wrong stage and buys <= 0.1 dE00).
  - Violets -16..-27 deg (3-4 patches).
  - Red -> orange separation (a user's lantana DNG, IDG_20261018_182846_761: the orange florets came out red). On the chart,
    hue M4 (red) -> I7 (orange): reference 31 deg, real Frontier 33, ours 16 at every EV (reds +7..+15 deg towards orange,
    oranges -5..+3: too red); Nessuno shows the same squeeze on the DNG (orange 44 -> 31 deg), so it starts in our film /
    sensor chain. Tried in the scanner stage with `proto_rot.py` (an extra rotation, fit at 0 EV, SEP=M4,I7):
    | basis, knots, SMOOTH | dE00 0 / -1 / +1 / +2 EV (now 4.30 / 3.93 / 4.02 / 4.15) | separation (real 27-34) |
    |---|---|---|
    | opponent, 24 (15 deg), 0 | 3.96 / 3.82 / 3.82 / 3.91 | 26-33, but the knots swing +5.6 / -6.3 / +4.8: banding on gradients |
    | opponent, 24, 0.002 | 4.12 / 3.78 / 3.93 / 4.03 | 21-27 |
    | OkLab, 24, 0 | 4.19 / 3.85 / 4.07 / 4.14 | 21-26 |
    | OkLab, 24, 0.002 | 4.23 / 3.84 / 4.05 / 4.14 | 18-24 |
    No smooth hue rotation gives the separation back: left as is (the fix belongs to the spectral chain).
    Fixed in 4.6 in the scanner's spectral read instead: the Frontier's green sensor band. The real Frontier separates red and
    orange more than the real Noritsu on the same negatives (33 vs 22 deg), so the bands set it. `colour.py` at 0 EV, old hue
    ops: G peak 525 / 540 / 555 / 565 / 575 nm -> separation 12 / 16 / 23 / 28 / 32 deg, dE00 4.83 / 4.30 / 4.24 / 5.19 / 6.80
    (R 630 / 670 and narrower bands: no gain). At 555 nm the per-hue ops were refitted (`proto_all.py` on renders without them,
    fit at 0 EV) with `warm_hue_shift` 6 (skin, +8..+14 deg yellow before): engine dE00 3.93 / 4.30 / 4.02 / 4.15 -> 3.79 /
    4.17 / 3.89 / 3.85 (-1 / 0 / +1 / +2 EV), separation 14-19 -> 18-28, skin +2..+11 deg. 565 nm separates more but the ops
    cannot hold the rest (refit dE00 4.13-4.62). The new band moves the setup densities: AutoSetup target_offset -0.07 -> -0.04,
    the 20 frames' level rms 2.6 -> 3.2 L* (overexposed frames a little darker). The earlier rejection of a 559 nm band (step 2)
    was with the old hue ops.

## Noritsu (app.js V4_NORITSU, V4_NORITSU_AUTO)
The same frames on the tool's Noritsu, with the same method; the Frontier's scanner model takes the Noritsu's parameters.
- **Tone.** `fit_tone.py Noritsu`: a 9.26, black 0.025, white 1.0 (opener whites than the Frontier); grey L* rms 1.25.
- **Colour.**
  - Start: `SCAN=Noritsu colour.py` with neutral colour (no v3 ops), dE00 6.4-6.7.
  - `proto_all.py` fits the 18 per-hue values at 0 EV: dE00 4.3 / 4.5 / 4.5 / 4.5 in the engine (-1..+2 EV held out), chroma
    1.06 of the real.
  - The magenta rotation (31 deg), checked per patch (`SCAN=Noritsu colour.py` at the 4 EVs, with it and with the magenta knot
    at 0): dE00 4.75 / 4.86 / 4.87 / 4.93 -> 4.31 / 4.49 / 4.48 / 4.49 (0 / -1 / +1 / +2 EV). It is carried by H3 / B4 / C2 / B3
    (opponent hue 331-348, hue error -13..-30 deg without) and partly B2 / M2 / L4 (15-24); no patch worsens by more than 0.2.
    It is the machine's: the real Noritsu renders the same negatives' magentas / purples / violets 8-24 deg redder than the real
    Frontier (9 patches, every EV). Kept. Left: violets I2 / C3 (opponent 284) -20 deg, as on the Frontier (a narrow feature
    next to blues that are right, see the cyan note).
- **Balance.** The Noritsu's greys are warm in the shadows / mids and neutral in the lights:
  - chart frame: mid b* +13 (Frontier +4.5);
  - outdoors: Spyder greys +7 to +11 in the mids / darks, ~0 in the lights.

  So C M Y +0.02 / +0.05 / +0.075 over the Frontier's balance: the mean of the chart fit and about half of it outdoors.
- **AutoSetup.** The Noritsu compensates exposure fully but barely lifts the frame on black (mid grey 67 vs 70 on the wall; the
  Frontier 80 / 67).
  - A lower density clamp reproduces the frame on black but breaks the exposure compensation (+2 EV: 72); trimming the dark
    percentiles shifts every frame alike.
  - What fits is a highlight-anchored setup, the engine's highlight guard: margin -0.08, target 0.15.
  - Rebuilt frames, mid grey, wall / black / outdoors: 68.7 / 58.7 / 57.9 (real 69.7 / 66.9 / 54.0; the v3 setup 58.8 / 83.8 /
    59.5). On the Frontier the same scheme makes outdoors brighter (61-66 vs real 53), so the Frontier keeps v3's level.
  - Tungsten: the Noritsu leaves b* -3 / +7 / +5 over daylight. k_col 1.15 and clamp_colour 0.3 match (1.0 / 1.3 leave
    +11 / +9 / +7 and +3 / -5 / -5).
- **Ambers (4.14).** Per patch at 0 EV the orange-yellow band (Lab hue 55-82, the colour of autumn leaves: L6 G7 I7 I8 E3 D7)
  was 7.4 deg too red and 0.91 of the real chroma (dE00 4.73), pure yellows fine (user: sunlit leaves brown, IDG_20261029_161142_237).
  The cause is `warm_hue_shift` 6: its band weight grows with chroma, so it rotated vivid ambers fully and skin only partly.
  Without it ambers are right (-0.1 deg) but skin goes +16.9 deg yellow. Engine `WARM_VIVID` fades the rotation out over relative
  chroma 0.8-1.1 (skin 0.4-0.65, vivid ambers 1.1-1.6 on the real frames): chromatic dE00 -1 / 0 / +1 / +2 EV 3.79 / 4.17 / 3.89 /
  3.85 -> 3.80 / 3.82 / 3.70 / 3.70, ambers 2.79-3.01 (hue -0.3..+2.7 deg), skin hue +10.2 -> +8.9 deg at 0 EV.
- **Extremes (4.14): -3 / +3 / +4 EV.** The tool's PDFs (Charts set) carry -3 / +3 / +4 EV frames of both scanners (Frontier
  3112 px wide, Noritsu 2768: resized to 3128 x 2082 before measure_real.py, else the SG boxes land off the patches). Chromatic
  dE00 Frontier -3 / +3 / +4: 8.55 / 4.52 / 5.20, Noritsu 8.48 / 4.40 / 4.33. At -3 EV the real scans have milky blue-grey blacks
  (L* 19, b* -13), whites at 97 and chroma 0.75 of ours; ours had warm blacks (b* +5) and whites at 89. The v3 toe setting
  (setup_toe_slope R 0.9 / B 1.0, there to take the cast out of deep shadows) removed that cool cast: B 1.3 / 1.6 made the blacks
  yellower (dE00 9.7 / 10.9), B 0.5 matched them (b* -12.8, dE00 7.15) but cost 0.3-0.4 at normal exposures. app.js V4_TOE_SLOPE
  [1.0, 0.75]: Frontier -3 / -1 / 0 / +1 / +2 / +3 EV 8.55 / 3.80 / 3.82 / 3.70 / 3.70 / 4.52 -> 7.21 / 3.63 / 3.96 / 3.56 / 3.43 /
  4.18; Noritsu -3 / 0 / +2 8.48 / 4.31 / 4.49 -> 7.31 / 4.42 / 4.58. Still open: at -3 EV chroma ~1.2x real and whites ~8 L*
  low; whites 1-2.4 L* low at every exposure, 4-6 at +3 / +4; skin hue +3..+10 deg (both scanners).
  Level with that toe (recon_model.py EVS -1..+2, the 20 real frames): Frontier rms 3.15 -> 3.46 L*, mean +2.2 (brighter);
  V4_AUTO target_offset -0.04 -> -0.10 (-0.07: 2.89): rms 2.61, mean +0.2. Noritsu unchanged by it: rms 4.6, mean +0.7
  (highlight_margin -0.14: 6.1, worse).
- **Tried and left (4.14).** White point 0.97 -> 0.985 / 1.0: white patches at 0 EV -1.5 -> -0.2 / +0.7 L*, but chromatic dE00 worse at
  every exposure (0 EV 3.96 -> 3.99 / 4.13, +3 4.18 -> 4.25 / 4.33) and the large white errors at -3 / +3 EV stay (-7.7 / -4.1 ->
  -6.0 / -2.5 at best): not taken. warm_hue_shift 6 -> 9 / 12 (skin only now, WARM_VIVID): skin hue at 0 EV +8.9 -> +6.9 / -1.1 deg but
  -1 / +2 EV overshoot (-0.5 / -4.2) and their dE00 rise (3.63 / 3.43 -> 3.90 / 3.75): the 0 EV skin error is that frame's, not a
  constant offset; not taken. Chroma ours / real by exposure: -3 1.27, -1 0.99, 0 1.02, +2 1.00, +3 1.11: right in the normal range,
  too saturated only far out (one frame each): open.
- **4.16 (subagent round).**
  - Whites: the 555 nm green band (4.6) reads G with ~11 % less density per stop and the tone was never refitted (grey rms 2.29
    L*). `fit_tone.py` at 555 nm: gradation_a 11.15, per-hue ops refitted jointly on -1..+2 EV (`proto_all` multi-EV): grey rms
    -1..+2 2.52 / 1.81 / 2.43 / 2.37 -> 1.89 / 1.57 / 1.85 / 2.00, whites -1.3 -> -0.1 at 0 EV, chromatic mean unchanged,
    -3 / +3 / +4 better; blacks ~1.2 L* deeper. AutoSetup target -0.10 -> -0.07 to hold the 20 frames' level.
  - Skin: the real lab's skin hue follows each frame's light-grey cast; with it removed the Frontier is +0.1 deg (no change), the
    Noritsu +4..+5 at every EV: warm_hue_shift 6 there too (0 EV skin +7.6 -> +2.7, dE00 -3..+2 better by 0.05-0.25, +3 / +4
    worse by 0.14-0.19).
  - -3 EV: the real lab prints a thin frame with ~1.5x (Frontier) / 1.2x (Noritsu) the 0 EV tone contrast at the same output
    level, ours 1.1x, and keeps the light patches' chroma (ours +22 %: lower on a steeper curve). Contrast / highlight keys and a
    -3.5 EV render trade one for the other: left, a film-toe question.
  - Engine AutoSetup: an inherited ramp takes k_col to 0 above a 0.8 EV density lift (its doc said the opposite; fixed). Under a
    simulated 3200 K the mid grey keeps b* +35 at -1 EV with it, +26 without; but without it the Noritsu printed the user's dark
    sunset (IDG_20261022_182651_466) with a green-cyan sky (mids a* 14 -> 7). Kept: no real thin tungsten frame to weigh it.
  - Noritsu level: target_offset 0.15 -> 0.10 (rms 4.6 -> 4.2 L*, see app.js V4_NORITSU_AUTO).
- **-3 EV, film stage ruled out (subagent, 4.24).** Compared at equal film exposure (real frames inverted through our curve fitted
  on their 20 Kodak steps): the -3 EV Frontier frame prints the same negative with 1.5-2x the density contrast of the -1..+1
  frames (gamma 1.03 / 0.73 / 0.64 at logE -1.25 / -1.45 / -1.65 vs 0.50-0.57); toe and fog match across frames and ours (0.49 /
  0.28 / 0.18 / 0.03 vs 0.41 / 0.31 / 0.21 / 0.03). Our excess chroma follows the output level, not the film exposure (also at
  +3 EV, labs 0.81 F / 0.77 N of 0 EV, ours 0.92 / 0.88). Stock vs E-7022 (Status-M-like read): within 0.02-0.03 D; DIR, setup
  toe / neutral, base + fog, the G band: none selective at -3 EV. So it is the lab's per-frame handling of thin / dense
  negatives (scanner stage: a thin-negative tone boost keyed on AutoSetup's lift, chroma ~0.75-0.8 at the extremes). Left: one
  frame per exposure is not enough to fit it.


## Dark colours (6.9)
dark.py renders the SG for the six Kodaks (their own character) at -1 / 0 / +1 EV on both machines, the operator's four keys fitted on the greys,
and compares every patch. Mids and lights sat within dE00 ~3-6; the chart's dark patches (real L* < 42) were off the same way on every stock and
machine: too light (+2..+11 L*), chroma 1.2-1.8 of the real, dark teals and blues 7-38 deg too violet. The greys there were right, so no tone
curve does it. `deep_colour` (engine DeepColour) prints them deeper and duller below a luma; the two dark violets were already deep enough
and keep their light. dE00 on the dark patches Frontier 6.38 -> 5.10, Noritsu 7.07 -> 5.25, on all colours 4.23 -> 4.05 / 4.81 -> 4.56 (prototype on
the renders). A simpler version (violets not left out) fitted on Gold, Portra 400, Ultramax and tested on Portra 160 / 800, Ektar, and the other way
round: 6.81 -> 5.69 / 5.96 -> 5.37 and 7.45 -> 5.90 / 6.68 -> 5.67, with near-equal parameters. Why the machines do it is not known. The light gain starts at a relative chroma of 0.4 (DEEP_CHROMA):
lower, it took a dark grey's grain for a colour (Noritsu grain +10 %, now +3 %).

## Vivid yellows, whites on the Noritsu (6.10)
dark.py's frames again, all patches: what the six Kodaks share is the machine's error, 3.9 of the Noritsu's 4.4 mean dE00.
- **Vivid yellows** (H4 I3 K9 L7 L8 L9 M7 M8) 6-9 deg too orange in Lab (10-16 on the opponent axes, in linear light) on every stock; the ambers next to them and the greens right.
  Refitting the 18 per-hue values in the engine cannot do it (the knots are 60 deg wide: 4.46 -> 4.15 on three stocks, the yellows as before). One
  narrow rotation of 16 deg at opponent hue 87, vivid colours only: fitted on three stocks and tested on the other three, both ways and at -1 / 0 / +1 EV, the yellows
  5.3-6.8 -> 2.5-3.5; greys untouched. In the engine at 0 EV hues 80-120 6.1 -> 3.5, all colours 4.38 -> 4.02.
- **Whites** b* +2..+9 too warm: the Frontier's `highlight_neutral` 0.6 holds for the Noritsu too (chosen on Gold, Portra 400, Ultramax at 0 EV,
  tested on the rest and at -1 / +1): greys over L* 80 dE00 2.6 / 3.8 / 2.9 / 2.5 / 5.9 -> 1.7 / 2.8 / 1.8 / 2.1 / 3.7, colours as before.
- **Tried and left.** The same narrow rotation at 300 deg (violets +14): 0.1 better one way, worse the other. At 330 it would fold hues with the
  magenta knot. A chroma gain per saturation (pale 0.88, vivid 1.02): worse greys. All of it on the Frontier: +0.1..-0.4, worse at -1 EV.
- Still open: pale cyans (C5) 10 deg too cyan.

## The chart's light (6.11)
The real chart is not evenly lit: the SG's equal greys (L* 50 in the reference) read 62-65 in the bottom row and 69-71 in the top one, its blacks 2-3 and 5-7, on every
stock and both machines. Rendered flat, every patch carried an error by its place on the chart, up to 6 L*.
- **Fit** (light.py, the greys only): top to bottom -0.18 EV, left to right +0.11, 0.06 more at both ends, a 0.7 % veil of glare at the top row, the grey card -0.21 EV: means
  of Gold, Portra 400, Ultramax on both machines (v -0.05..-0.13, u +0.02..+0.09; the veil 0.2-1.1 %).
- **Test**, the colours of Portra 160, Portra 800, Ektar: 4.40 -> 3.75 Noritsu, 3.90 -> 3.78 Frontier; Portra 400 and Ektar at -1 / +1 EV 4.30 -> 3.89 / 5.16 -> 4.52
  and 4.09 -> 3.96 / 4.36 -> 4.05. The SG and the grey card now agree on the tone (within ~1 L* nearly everywhere). sim.py renders it (SIM_LIGHT=0: the even light).
- **Checked again with it**: 6.9's dark colours (without them the dark patches 4.7 -> 7.4, 5.0 -> 6.7) and 6.10's yellows (2.7 -> 6.1) and whites hold. The 18 per-hue values
  refitted on Gold and Portra 400 do not carry over (the other four 3.81 -> 4.08 Noritsu, 3.94 -> 3.87 Frontier): kept as they are.
- **Taken**: `setup_toe_slope` blue 0.75 -> 1.0. Colours / greys, Noritsu 0 EV 3.71 / 2.88 -> 3.58 / 2.65 and 3.67 / 3.45 -> 3.57 / 3.06 on the other three, -1 EV 3.94 / 3.62 ->
  3.92 / 2.60, +1 4.60 / 3.74 -> 4.16 / 3.21; Frontier 3.54 / 2.61 -> 3.40 / 2.15, 3.96 / 3.62 -> 3.90 / 3.29, 4.13 / 3.16 -> 3.90 / 2.84.
- **AutoSetup's cast** (engine `against_grey`): the chart cannot show it (its keys are fitted). Pixels beyond the setup's neutralised range carry the film's own grey tint, which
  was read as the light's: on an all-grey backlit or night frame a Y key of up to 0.03 (blue slope 0.75) and 0.06 (1.0), a lilac sky over dark rocks. Read against the
  film's grey of the same level it is under 0.002.
  The level reads its highlights the same way (on the densest channel the film's blue tint in the lights counted as brightness: a sea under a pale sky 3.4 L* darker, now
  2.0). Level on five real Gold frames (recon_model.py, blue slope 0.75 / 1.0): Frontier Daylight +4.5 / +3.9 L*, the others within 1.4 either way; Noritsu alike within 0.4.
- **The Fujis** (their own session; its light measured later, below) at 0 EV: greys better in 5 of 6 cases, colours within 0.1; the cost: C200's and Pro 400H's deepest greys b* +2..+5 over the real ones
  (-2..+3 before).
- Fits before 6.11 (tone, per-hue, stock characters) were made on the even light; the characters are differences of stocks patch by patch, where it cancels.

## The Fujis' light
The Fujis' charts are another session. Without any render: equal greys tilt left to right by -0.9..-1.9 L* on its 10 frames, by +1.0..+2.1 on the Kodaks' 12 (light from the
other side); top to bottom alike (-2.7..-3.5, -2.0..-4.3).
- **Fit** (light.py, the greys of C200 and Pro 400H at 0 EV, both machines): top to bottom -0.17 EV, left to right -0.06, 0.14 more at both ends, the card -0.32. The veil comes out with the
  opposite sign on the two machines: 0 (greys 3.03 / 2.88, with it 3.11 / 2.98). sim.py LIGHTS holds one light per session, fit_cp.py renders each stock in its own.
- **Test**, dE00 colours / greys with the characters of 6.12, even light -> the Kodaks' -> its own:

  | frames | Frontier | Noritsu |
  |---|---|---|
  | fit: C200, 400H 0 EV | 5.80/3.81 -> 5.64/3.41 -> 5.38/3.03 | 5.99/3.96 -> 5.18/3.25 -> 4.76/2.88 |
  | X-Tra 0 EV | 5.65/4.41 -> 5.42/3.95 -> 5.14/3.78 | 5.38/4.88 -> 4.92/4.44 -> 4.55/4.40 |
  | C200, 400H -1 EV | 5.54/4.06 -> 5.60/4.10 -> 5.31/3.63 | 6.53/5.55 -> 5.87/4.90 -> 5.51/4.65 |
  | all three +1 EV | 6.20/3.57 -> 6.05/3.28 -> 5.85/3.04 | 6.13/3.24 -> 5.29/2.59 -> 4.92/2.27 |

## The Fujis' own fit
Each Fuji fitted on its own charts, then judged on scenes no fit had used. Taken: Pro 400H. Not taken: C200, X-Tra 400.
- **Why.** Pro 400H and X-Tra were fitted against C200 (V4.md 6.2), whose interimage came from 16 photo pairs: an error of C200's went into all three (B from G about +0.14,
  R -> G -0.06, G +0.06; one common change fitted on two of the films helped the third in 17 of 18 chart frames).
- **Engine `toe`** (FilmCharacter): the R / B layers' own slope below -1.5 EV. A tint read on G corrects the deep greys but colours every dark red and blue with them (C200's dark patches on the
  Noritsu 5.3 -> 9.4 on the very frames it was fitted on); on the layer's own density a layer that the colour exposes stays put.
- **Fit**: eval/character/fit_abs.py, the film's two 0 EV charts, one step for both machines. Matrix and contrast are the negative's (Nessuno too), tints and toe the labs'; films.js holds the script's values to 3
  decimals. START is 6.12's character:

      git show eb0fd2a:web/lib/films.js > web/lib/films612.mjs
      node -e "import('./web/lib/films612.mjs').then(m => { const i = 'fujifilm_pro_400h'; console.log(JSON.stringify({ Frontier: m.filmCharacter(i, 'frontier'), Noritsu: m.filmCharacter(i, 'noritsu') })) })" > start.json
      CP_REAL=real_fuji.json SG_REF=ColorCheckerSG_After_Nov2014.txt CHAR_WORK=scratch python3 -I eval/character/fit_abs.py fujifilm_pro_400h start.json

  (delete films612.mjs after.) The render is read as floats: at 8 bits the toe's step never settled.
- **Pro 400H on the charts** (dE00 colours / dark colours / greys, 6.12 with the right light -> now; +2 EV chose nothing):

  | | -1 EV (held out) | 0 EV (fit) | +1 EV (held out) | +2 EV (held out) |
  |---|---|---|---|---|
  | Frontier | 4.63/6.53/3.07 -> 3.95/5.30/2.41 | 5.26/7.48/3.21 -> 4.25/5.79/2.54 | 5.70/8.93/3.63 -> 4.53/6.83/3.09 | 6.88/10.41/4.43 -> 5.79/8.35/3.79 |
  | Noritsu | 4.90/5.62/2.82 -> 3.46/3.93/1.87 | 4.76/5.72/2.56 -> 3.40/3.47/1.42 | 5.12/6.33/2.96 -> 3.56/3.59/2.39 | 5.53/8.89/2.98 -> 4.08/5.85/2.42 |

- **The scenes** (eval/character/scenes.py; the site's Exterior, Landscape, Studio, Night at 0 EV on the three films; V4.md's held-out check, no fit used them). `pairs`: one film's scan read back through our model of it, the
  other film rendered on that scene against its real scan, both ways round; an error common to the two films cancels. `studio`: the ColorChecker SG in Studio, known patches under another light. The rule was
  written before the results: taken if the held-out charts are better and neither test is worse by more than its noise (4 scenes; the patches); else shrunk or a term dropped; else left.

  | change, + = worse | pairs with C200: greys, hues | Studio: colours, greys |
  |---|---|---|
  | **Pro 400H** (C200 as it is) | +0.07 +- 0.20, -0.09 +- 0.28 | -0.93 +- 0.19, -0.77 +- 0.09 |
  | C200, X-Tra both new | +0.18 +- 0.17, +0.87 +- 0.46 | C200 -0.36 +- 0.18, -0.44 +- 0.14; X-Tra -0.60 +- 0.12, +0.24 +- 0.08 |
  | C200 new, X-Tra as it is | +0.39 +- 0.21, +1.39 +- 0.47 | |

  - X-Tra fails, though its charts are better (colours at 0 EV Frontier 5.33 -> 4.15, Noritsu 4.78 -> 3.81). Shrunk to 0.75 / 0.5 / 0.25 or without its matrix, toe, tints or contrast: none passes both (a scratch copy of
    the test on cached film densities, which agrees with scenes.py within the noise). A toe R of 0.5, picked by hand on the chart's -1 / 0 EV greys, is clearly worse: greys +0.49 +- 0.10, hues
    +0.82 +- 0.39. The free fit gives 0.14.
  - C200 passes alone, but with X-Tra left as it is the two films' difference gets clearly worse: they go together or not at all.
- **Skies.** The SG's sky-like blues (B5 B6 C5 C7 G2 J4) are cyaner on the real Pro 400H (hue 223 / 218, Frontier / Noritsu, in Studio) than on C200 (233 / 231). Ours against them, 6.12 -> now (charts: the scratch copy): charts -1..+2 EV
  Frontier +4..+9 -> -3..+3 deg, Noritsu +7..+10 -> 0..+2; Studio +15 -> +10, +18 -> +10. So its teal sky is the film's, and it was too violet before. C200's new fit went the wrong way on the charts
  (-3..0 -> -9..-5, Noritsu -3..+6 -> -10..-7) and the right one in Studio. Landscape's sky is nearly white (C* under 3): its hue says nothing.
- **What only the charts and Studio's chart support**: Pro 400H's absolute colours. The pairs cannot see an error it shares with C200.
- **X-Tra's shadows stay open.** With the right light its greys at L* 5-15 print a* +8.2 (Noritsu) / +5.0 (Frontier) over the real. The red density they miss follows the exposure on the film, not the print's
  level (-0.18 / -0.16 / -0.13 at 3.1 EV under mid grey in the -1 / 0 / +1 EV frames), so it is the film's red layer; the same session's Fujifilm 200 / 400 need the opposite sign. Shadows a* on the pairs improve with
  the new fit; its mids and hues do not. C200's deep greys stay b* +3.7 / +5.1 over the real.
- **Against it**: Richard Photo Lab's pairs (Pro 400H - Portra 400, Frontier; V4.md) go from 4.84 / 3.43 to 5.77 / 3.99 (rms greys a* b* / hue families): another lab, and against our Portra 400.
- **A level the chart cannot see**: a tint common to every level is the operator's keys', so fit_abs.py keeps the old mean of the tints at -1.5 / 0 / +1.5 EV.
- **Tried and left.** `setup_toe_slope` R 1.3 / 1.6 for the Fujis (greys at +1 EV 2.73 -> 3.52 / 4.08), B 1.3 (worse); the Frontier's `cool_neutral_warm` 0.5 / 0 (under 0.15; removed in 7.23, ../giuria/README.md).

## The machines' own errors
machines.py: every SG patch of the nine films at -1 / 0 / +1 EV on both machines, what is wrong alike on the stocks (the machine) and what is not. Four corrections tried under a
rule written before the fits: **the Frontier's green-cyans taken (6.18)**, three left.
- **How much is the machine's.** Weighted Lab error of the colours on the six Kodaks (rms), Frontier / Noritsu: all 4.01 / 4.11, alike on the 18 frames 2.71 / 3.08, the stock's 1.80 / 1.95, the single frame's
  2.35 / 1.91.
- **The map** (`machines.py map`; ours - real, the Kodaks' mean, then the Fujis'; X-Tra -1 EV Noritsu left out):

  | colours | Frontier | Noritsu | whose |
  |---|---|---|---|
  | green-cyans C9 D9 F9 J2 | hue -12 -13 -8 -10 (Fujis -20 -23 -12 -10) | -3 +1 0 +1 | the Frontier |
  | dark cyans E9 B7 | hue -28 -22 (-42 -56) | +2 +16 | the Frontier, mostly `green_hue_shift` |
  | vivid reds M4 G4 L3 M5 | L* +2.4..+3.3 (+6..+7); -1 / 0 / +1 EV 0 / +4 / +6 | -2.4..+1.2 | follows the exposure |
  | light blues C5 C7 B5 | hue -7 -9 +4 (-10 -8 +5) | -17 -18 -13 (-10 -5 -6) | partly the Noritsu; C5 C7 against B5 is off on both |
  | pale warm colours, skin | C* -4..+3 | C* +5..+8 (Fujis -3..+3, their vivid ones -12..-19) | the Noritsu, that session |
  | browns E2 I7 I8 | hue -7 -7 -9 (0) | -4 -3 -6 (0) | the Kodaks |
  | pinks L4 L5 | L* -4 (0) | -3 -4 (-3) | the Kodaks |

- **The rule.** One op per error, on a band of opponent hue and relative chroma, fitted at 0 EV on Gold / Portra 400 / Ultramax and on the other three, each half tested on the rest, at -1 / +1 EV and on the Fujis:
  all colours better, the target patches by 0.5, no other patch worse by 0.5, skin (0.03) and greys (no patch over 0.2) still, the films as far apart. One retry at half strength. Then Studio's SG and photos.
- **Tried** (dE00 all colours on the six at 0 EV; `machines.py fit`, bands fitted):

  | op | `fit` | at 0 EV | why not |
  |---|---|---|---|
  | Frontier green-cyans, +13 deg at 177.5 +- 34 | Frontier 172 shift 0.3,0.7 | 3.69 -> 3.63 | taken, below |
  | Frontier vivid reds, light x 0.85 | Frontier 34 light 1,2.6 | 3.69 -> 3.59 | -1 EV 3.94 -> 4.06, half 3.97: right there without it |
  | Noritsu light blues, +7 deg at 227 | Noritsu 228 shift 0.3,0.7 | 3.58 -> 3.54 | C6 +0.6..+1.2, Fujis up to +0.13; half: C6 +0.56 on one half |
  | Noritsu pale warm colours, saturation x 0.78 | Noritsu 48 sat 0.3,0.7,0.8,1.4 | 3.58 -> 3.45 | Fujis' skin at -1 EV 4.08 -> 4.55, greys 1.3, the films closer (Kodaks +1 EV 3.80 -> 3.73, real 4.55) |

- **The green-cyan turn (taken, 6.18; look.js `vivid_turn`).** First left out: single dark greys moved by up to 0.63. That was the eval's own 17-node table, which mixed them with the dark colours the turn moves; read through the
  app's table ("The LUT" below) the same turn, same rule, same keys moves no grey by more than 0.08 (up to 0.33 on one frame of 27 when the keys are searched again: the search). C9 D9 F9 H9 at 0 EV 4.54 / 4.39 -> 3.68 / 3.30 (the two
  halves), -1 / +1 EV 4.64 / 4.73 -> 3.27 / 3.22, Fujis 7.0-7.7 -> 5.1-5.3; all colours -0.05..-0.13 in every group, no other patch worse by more than 0.12, skin and the films' distance still. On what no fit had seen: Studio's SG
  -1.46 +- 0.27 on the patches it moves, better on 9 films of 9; 52 scene pairs, green-cyans -0.23 +- 0.28, greens -0.08 +- 0.05, the rest within 0.01. Such colours are rare: most photos do not change.
- **Dark cyans.** `green_hue_shift` 20 (v3's, by eye, for woods) turns dull dark greens whole and fades out only at opponent hue 165-195. Ending at 130-160: E9 / B7 4.15 -> 3.64 / 5.37 -> 4.76, all colours
  -0.01, F4 and I9 +0.2..+0.4; the two halves pick different ends. Left. **Taken, 7.17, whole:** the real Gold scans' foliage
  cools in the shade (Lab hue 126-128 deg at L* 42-55, 142-149 at 10-20), ours stayed at 124-127: shift 20 -> 0, the green knot 6.0 -> 3.5. Dark greens 5.80 -> 5.48 (Kodaks, 0 EV), 6.34 -> 5.68 (Fujis), all
  colours 3.72 -> 3.72 / 4.76 -> 4.72; F4 and I9 +0.2, the price. A photo's hedges go about half the way (131 / 130 / 128 / 126).
- **Vivid reds.** From -1 to +1 EV the real Frontier prints M4 5 L* darker against the same greys (49 / 46 / 44; Noritsu 57 / 56 / 55), ours stays (49 / 50 / 50). A scanner's constant cannot follow it: the film's layers
  or the lab's per-frame handling. Open.
- **The LUT: the eval now reads the app's.** The app's GPU reads a 49-node table trilinearly; the CPU scan, so every fit in eval/ until 6.17, read a 17-node PCHIP surface of its own, up to 0.9 dE00 off it on the
  colours and 1.3 on the greys (at most 5.8). One table and one reading now (engine `FrontierLut::apply`). The nine films measured again at -1 / 0 / +1 EV: colours of the six Kodaks 3.74 / 3.65 -> 3.76 / 3.72 on the
  Frontier at 0 EV, 3.59 / 3.57 -> 3.53 / 3.59 on the Noritsu, no film more than 0.13 worse or better except Pro 400H on the Noritsu, 3.48 -> 3.72: the fits stand. The key search of `dark.py` also stopped
  after three steps, 14 L* short on Portra 160's Noritsu frame at 0 EV under the new table; it now runs until the greys stop improving. The figures above this line are the old reading's.
- **Open: 6.10's Noritsu yellows.** On Studio's SG, which 6.10 did not have, its `vivid_turn` (16 deg on the yellows) is not confirmed: without it the colours are 0.15-0.24 better on four Kodaks, equal on Portra 160, 0.14 worse on Ektar, 0.18-0.28 worse on
  the three Fujis (yellows alone without it: +0.09 +- 0.46). Left as it is.
