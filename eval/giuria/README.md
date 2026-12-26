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
