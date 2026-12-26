# The blind jury (user, 2026-12-26)

"un piccolo team indipendente … che l'esperto dica che sia una foto analogica solo guardando la foto (no cheating ovviamente), altrimenti permetta di
scovare i difetti che tradiscono la nostra app". Three fresh judges (film photographer, minilab operator, image examiner) see one deck each, without
knowing of an app, how many are real or what the others said; they may only look, whole and enlarged.

## The deck, and what gave it away for the wrong reason
Same size, same JPEG, random names and order, no metadata; the key stays out of the judges' folders. Real scans are only looked at, never in the repo.
- The app's white border left one pixel on ours: two judges saw it and the round was void. Crop it off, then compare the edges of the two groups.
- Still open in round 1: ours were all upright (6 of 10 real ones on their side), three real scans carried web compression, ours were mostly phone photos (deep focus,
  HDR), and the scanner's Auto was on, which is off by default. Next deck: same orientations, camera raws, the defaults.

## Round 1 (7.14 / 7.15): 9 ours, 10 real; three judges, 19 of 19 right each
| named by all three | measured |
|---|---|
| grain of one tint, regular like a screen | the layers are tied on purpose (`layer_coupling`, ../grain/README.md: coloured grain was "sporca" for the user, three times). The user's decision |
| whites that stop short | brightest 1 %: ours 238 / 234 / 229, 20 Gold scans 247 / 243 / 237, 46 Color Precision 245-248 / 243-246 / 239-245. A higher white point was tried and left in 4.14 (../frontier_cp/README.md) |
| raised, brown blacks | darkest 1 %: ours 21 / 14 / 16, real 5 / 11 / 5; with Auto off ours 11 / 13 / 13. Auto had lifted 2 of the 9; the brown stays in the sunset (35 / 24 / 19) |

Medians of different scenes: a direction, not a target. Also named: greens of one hue, blue shadows (one photo), faint red halo, grain that lies on the
picture rather than making its edges. Of the camera, not ours: deep focus, HDR, noise reduction.

## After round 1: what is really behind it
- **The grain is not it.** On flat patches (30th percentile of the Lab residue, 1560 px frames, shadows to lights) ours, nine photos on mixed stocks, L* 1.9 / 3.3 / 2.1 / 1.4 / 0.7,
  a* 0.7 / 1.4 / 1.3 / 0.7 / 0.5; 20 real Gold scans L* 1.9 / 2.1 / 2.4 / 1.6 / 0.9, a* 0.8 / 0.7 / 1.0 / 0.6 / 0.35. `layer_coupling` 0.65 goes past the real colour and could not
  be told from 0.82 by eye. Left at 0.82.
- **Control decks** (two judges, 33 pictures, Auto off, both orientations, one JPEG history): 33 right. Mean probability of being film: real 88-97, ours 14, plain digital 1-3.
  Named first: the tone scale (subject buried, sky held at grey), then the colour. A group born on film, denoised and sent through the app, proves nothing:
  the denoiser left brush strokes and film contrast was applied twice.
- **Backlight on the Noritsu** (in the app since 7.16): `V4_NORITSU_AUTO.highlight_margin` -0.08 -> -0.02. Mean L* against five real Noritsu frames (recon_model.py),
  rms 4.6 -> 4.5: better at Night and Studio, Daylight worse (+4 -> +8). Of eight photos five open up, three stay to the pixel. One judge on blind pairs: new for
  statue, rocks, beach; old for the sunset (washed); "same" on the alley, which did change, and slight preferences between two identical pairs: that is the judge's noise.
  +0.06 washed the sunset out. On the Frontier `lowkey_lift` 1.0 changed little and undoes a fit on real -1 EV frames: left.
