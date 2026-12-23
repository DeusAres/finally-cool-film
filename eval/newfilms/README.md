# New stocks (6.5): six black-and-white films, Harman Phoenix 200, LomoChrome Color '92 Sun-kissed

Scripts: as run in a scratch folder (paths to adapt; they need eval/xtra/dsvg.py and pdftocairo SVGs / pdfimages of the sheets, not in the repo).
How sure each one is: black and white (data sheets, checked on real lab scans) > Phoenix (half data sheet) > Sun-kissed (an estimate).

## Black and white (bw.py -> web/data/profiles, engine channel_model "bw")
- Sources: Kodak F-4017 (Tri-X, D-76 in 35 mm), F-4016 (T-Max 100), F-4043 (T-Max 400), Ilford's Nov 2018 sheets (HP5 Plus, FP4 Plus, Delta 3200):
  characteristic curve and spectral sensitivity (Kodak's vectors, Ilford's plots traced; Ilford's spectrograms are to 2850 K tungsten: divided out).
- The metered grey sits 1.0 log H over the ISO speed point (0.10 over base + fog); Delta 3200 (ISO ~1000, sold at EI 3200) half a decade lower.
- Beyond the sheets' range the curves go on with their end slope, easing off: not data.
- UV cut (hanatos window 430 +- 26 nm): the sheets' sensitivity goes on below 400 nm, a lens does not. Without it blues came out too light. Fitted on the
  Color Precision black-and-white charts (win.py), within the 402-434 nm of spektrafilm's colour stocks. Coloured patches, rms L* against the
  real scans, a film with no spectrum / no cut / with it: Tri-X 7.0 / 5.7 / 1.4, HP5 6.8 / 9.2 / 4.0, FP4 7.0 / 6.5 / 1.7, Delta 3200 7.4 / 9.7 / 4.2,
  T-Max 100 5.3 / 5.2 / 2.5, T-Max 400 6.0 / 3.7 / 2.0. (T-Max: the charts are named Ektapan 100 / 400, taken as the same films: unverified.)
- Tone (bwfit.py): the grey steps on the Frontier come within 2-8 L* of the real scans with nothing fitted; the Noritsu is darker in the mids by as much
  as Gold's own render of that chart is against its real scan (the frame's exposure, not the film). So no `character`.
- Grain (goldref.py, graintgt.py: the real charts; grainr.py: the app's wedge): L* std at 23 um against Gold's, Frontier and Noritsu within ~15 % of each
  other: T-Max 100 1.15, T-Max 400 1.6, Tri-X 2.0, FP4 2.0, HP5 2.65, Delta 3200 4.15. `grain` in films.js brings the engine's to these.
- Neutral: the real Noritsu scans are exactly grey, the Frontier's within ~4 levels of 255. Engine: a "bw" film takes neither the machine's colour balance nor
  AutoSetup's colour, no R / B alignment, and the scanner's noise is grey; the operator's CMY keys still tone it.

## Harman Phoenix 200 (phxbuild.py)
- Sheet of Sep 2024: curves (Status M) and wedge spectrogram to 2856 K. The spectrogram's axis is read as log10: the three layers then balance in daylight
  (3.99 / 4.41 / 3.97), which a linear reading does not give. D-min R 0.50 G 0.91 B 0.51: no orange mask, a purple base.
- Assumed, no source: the dyes (Gold's C-41 dyes plus the side absorptions a mask would hide) and no interimage effect (`interimage: 0`; with Gold's the
  chroma was ~1.4x that of 14 real scans).
- Labs: `lab.contrast` -0.25. Harman's scanner sheet asks for a softer gradation on the SP-3000 (gamma shadows -4, mids -2, highlights 0; saturation
  -3) and the Noritsu's own channel; the size is ours, toward the real scans' burnt whites (0-9 % of the frame over L* 97; ours 21-25 % without).

## Sun-kissed (lomofit.py)
- No data sheet, curves or spectra exist. It borrows Gold's profile (`profile`) at ISO 400; its character is an interimage matrix fitted on two things:
  one chart (a screen with the primaries: Adam Insights' review), Sun-kissed against Kodacolor 100 taken as Gold's equal (unverified); and four natural
  colours (sky, skin, orange, foliage) kept at Gold's hue with the chart's mean chroma ratio, 0.71, as ~20 real photos look (Blue Moon Camera's review).
- The chart alone was tried first and dropped: skies went teal and orange hair crimson, the real photos show neither.
- Weighted rms of the fit 13.7 -> 5.8: magenta goes brick red, everything is duller. Greys and contrast: Gold's (reviews say firmer: not measured).
- Looked for again (6.9): no chart of Phoenix or Sun-kissed beside a film we have, on any scanner. Marrash's Phoenix bracket is a grey scale on an Epson
  with its own curves; Photrio's readings are of reversal-processed Phoenix; the "16 ISO 400 films" page (analog.cafe) refuses automated reading.
