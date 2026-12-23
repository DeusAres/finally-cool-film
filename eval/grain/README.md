# Grain: each stock's own, from its crystals (6.6)

The user's picture is the model: "l'analogica è come una tecnica di puntinismo". The image IS the grain: silver halide crystals
that develop or not, each leaving a dye cloud (colour) or a silver grain (black and white). What the app does, in order:

| stage | what | where |
|---|---|---|
| light in the emulsion | the image spreads by scatter (core 2.2 µm + tail 9.3 µm, spektrafilm's figures, at full size since 6.6) | engine halation / scatter |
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
- Edges at 20 cycles / mm: 0.2-0.4 on the Frontier, 0.4-0.5 on the Noritsu; ours was 0.92 until 6.5 ("bordi troppo netti").
