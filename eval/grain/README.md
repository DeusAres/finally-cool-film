# Grain: each stock's own, from its crystals (6.6)

The user's picture is the model: "l'analogica è come una tecnica di puntinismo". The image IS the grain: silver halide crystals
that develop or not, each leaving a dye cloud (colour) or a silver grain (black and white). What the app does, in order:

| stage | what | where |
|---|---|---|
| light in the emulsion | the image spreads by the lens and the stock's own scatter (../mtf/README.md) | engine halation / scatter |
| crystals | per pixel and dye layer a Poisson number of crystals develops; its mean is the layer's density. Bigger crystals = fewer = stronger grain (Selwyn: RMS density ~ sqrt(area)) | `grain_hash.rs` + mirror `grain_hash.wgsl`, `crystal_area_um2` |
| dye clouds | the deviation is blurred to the clouds' size: how fine the grain is | `cloud_um` |
| scanner | its optics blur the density it reads, image and grain alike | `ScannerParams.optics_um`, look.js `SCANNER_OPTICS_UM` |

The stocks' values are in `web/lib/films.js` (`grain`), what they share in `web/lib/look.js` (`GRAIN`, `GRAIN_BW`). Grana's default is
the film's own grain; the slider scales its amplitude.

## The measure
`spectrum.py`: the Lab power of a flat patch in three octaves (4-8, 8-16, 16-32 cycles / mm on the film), by tone. Strength = the
bands' sum, size = fine / coarse (4 = white noise: grain finer than the scan's pixels). The same function on the real scans and ours.

- `real.py CP_DIR OUT.json`: the Color Precision charts (15 stocks x Frontier, Noritsu x -1 / 0 / +1 EV; copyrighted, measured only,
  not in the repo: sources in ../frontier_cp/README.md). `table.py OUT.json` prints them.
- `edges.py CP_DIR`: the MTF of the charts' patch edges (film x lens x scanner: a floor for the film's own).
- `ours.py OUT_DIR --films .. --scanners .. [--over overrides.json]`: the same figures of the app on a grey wedge with two slanted
  edges, 12 µm per pixel (~5 s a render). The area check (`scripts/eval/areas/grain.py`) runs on it.
- `fit.py REAL.json OUT_DIR --write`: one Newton step on every stock's area and cloud, straight into films.js.

## What the real scans say
- The two machines show the same grain in the coarse band; the Frontier's falls off faster (a softness of ~6-7 µm), the Noritsu's is as
  fine as its pixels, so ~1.3-1.5x stronger. One number for the Frontier's optics gives both, on all 15 stocks.
- Spectral shape about constant along the tones: one cloud size per stock is enough (two were used until 6.5).
- Tones: in colour the shadows and mids carry the most and the lights little; in black and white the grain keeps growing to L* 80
  (variance ~ density: Siedentopf's law), so silver has one plain Poisson population and colour a second, fast one.
- Colour noise: on the Noritsu a* 0.5 and b* 0.7 of L*; on this Frontier 1.6 and 2.4 (independent layers). The app keeps the
  Noritsu's on both (`layer_coupling`): the user found coloured grain dirty three times, and Frontier scans of other labs
  (samples/kg200) show 0.6-0.7.
  - 7.19, 0.82 -> 0.70. Flat patches of whole photos at 1800 px (shadows / mids / lights; ratios to L*, another method than the charts' above):
    | | a* | b* |
    |---|---|---|
    | real Noritsu, 23 CP frames | 0.37 / 0.40 / 0.61 | 0.42 / 0.58 / 0.95 |
    | real Noritsu, 12 of A. Hourani | 0.41 / 0.48 / 0.49 | 0.49 / 0.60 / 0.67 |
    | ours, 5 raws, 0.82 | 0.30 / 0.31 / 0.43 | 0.34 / 0.28 / 0.55 |
    | ours, 5 raws, 0.70 | 0.34 / 0.47 / 0.58 | 0.40 / 0.43 / 0.77 |
    | real Frontier, 20 kg200 | 0.32 / 0.30 / 0.25 | 0.35 / 0.33 / 0.28 |
    | ours, 5 raws, 0.70 | 0.22 / 0.30 / 0.44 | 0.29 / 0.40 / 0.56 |

    0.62 fits these photos about as well, but on the check's wedge (`--area grain`) it gave the Noritsu a* 0.73 for the charts' 0.5.
    The L* grain hardly moves. The CP and Argall Frontiers show far more (1.0-2.2): not followed, coloured grain that strong is what the user called dirty.
  - 7.21, `layer_area` [1, 1, 3]: the balance of the two. On the charts b* is over a* for each of the 9 colour stocks we have, on both machines: mean Noritsu 0.47 / 0.73, Frontier 1.59 / 2.45. With equal layers ours
    was the other way round or even (wedge, Gold on the Noritsu 0.58 / 0.62; a flat card exported and seen at 1800 px, L* 48-61: a* 1.5, b* 1.0, where flat patches of Argall's Noritsu scans have 1.2 / 1.4). The blue-sensitive layer takes the biggest crystals (common knowledge of
    film making, no data sheet gives a number): areas x3 give 0.57 / 0.76 as the mean of 9, Gold 0.48 / 0.73 for 0.52 / 0.76. Tried: x3 with coupling 0.78 (0.35 / 0.54) and x5 with 0.80 (0.27 / 0.49), too grey. `fit.py` then
    brought the strength back, two steps; its new cloud sizes jumped about (Portra 160 2.3, then 4.4) for no gain in fine / coarse and were not taken.
- Edges at 20 cycles / mm: 0.2-0.4 on the Frontier, 0.4-0.5 on the Noritsu; ours was 0.92 until 6.5 ("bordi troppo netti").
