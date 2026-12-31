# Slides: Ektachrome 100 and Kodachrome 64

A slide is a positive, projected as it is: its own dyes in front of the lamp (D50), seen by an eye adapted to the clear film (engine projection.rs
`slide_lut`). No print, no lab, no AutoSetup. Profiles: spektrafilm's, unchanged. No real slide to check the colours on: they are the data's alone.

- **Exposure**: the app's Auto as it is, nothing added. The scene's 18 % grey lands at L* 55 (Ektachrome) / 59 (Kodachrome), the clear film from about +4 EV.
  The sheets (E-4000, E-88: curves in lux-seconds) would put a grey metered at box speed 0.7 EV darker still. On the five Indigo raws the median L* is 47 27 44 49 37
  (Ektachrome) and 50 30 47 55 40 (Kodachrome), Vision3 250D's print 61 39 58 64 50; over L* 97: 0-0.2 % of the frame.
  Tried: +0.35 EV (54 33 51 56 43; up to 1.9 % burnt) and +0.7 (the print's level; up to 6.5 % burnt). Left at 0: it is how a slide is exposed, for the lights;
  Esposizione does the rest, here a real one.
- **Thin light**: Auto limits a slow film in the dark by its ISO (app.js `cameraEv`). A slide is given at least what an ISO 200 film gets (`TRIPOD_ISO`, a choice). The
  sunset raw, opened on each: Kodachrome -0.3 EV without it, Ektachrome +0.3; +0.4 both with it, what the meter asks and Vision3 250D gets.
- **Greys** (0 to 100 % through the engine): Ektachrome a* 0 to -1.6, b* 0 to +2.6; Kodachrome a* +1 to +2.4, b* +1.6 in the blacks to -2.3 in the lights. Left in.
  Tried again after 8.20: Ektachrome's sheet (E-4000) claims a neutral balance, so its cast is ours; a curve a channel that makes the ramp neutral moves four photos
  by 0.9-1.8 (mean dE76), nothing to see side by side. Closed. Kodachrome's sheet claims nothing, users remember a blue-magenta cast, as here.
- **Black**: 0.05 % / 0.15 % of the white, then the projection's stray light (look.js FLARE, the print's): L* 3-5.
- **DIR couplers**: spektrafilm's set for the positives (its author: "just eyeballed"), about a third of the negatives'.
- **Grain**: `grain.py`, the crystal area from the sheets' rms granularity, 8 and 10. The same formula on our black-and-white areas, fitted on real scans, gives
  T-Max 100 9 (sheet 8), Tri-X 17 (17), T-Max 400 15 (10). As projected at 12 um a pixel, L* std between L* 20 and 80: 1.0 and 1.3 (films.js FILM_CARD).
  One population of crystals (look.js GRAIN_SLIDE) and the dye clouds' size (Ektar's) are assumed.
- **Sharpness**: `../mtf/fit.py`. Kodachrome's sheet has one curve, up to 1.21 at 10 c/mm (adjacency): ours stops at 0.96; from 20 c/mm on it is within 0.13.
- Kodachrome 64 is discontinued; the last sheet is 06/2009. Its profile is spektrafilm's reading of it: marked as an estimate in the app.
