# X-Tra 400 rebuilt from its data sheet (work in progress, NOT released)

State: X-Tra has new density curves and character (films.js: the negative's tint, plus `lab`, what Frontier and Noritsu add); C200 is back to its
6.2 profile (its new curves were only the fits' reference: build.py). Not deployed: look to be judged; check.py --auto passes. Scripts: as run in a scratch folder (paths to adapt).
- Sources: Fujifilm AF3-0217E (X-Tra 400, 2006), AF3-151E (its earlier version), AF3-0249E (C200): not in the repo.
- Defect: the upstream curves did not give the sheet's Status M densities: X-Tra 1.8 log H below 0 reads blue 0.37 over base, sheet
  0.69; blue gamma 0.78 vs 0.70. The dye and mask spectra match. Status M weights (sm.py) are from memory of ISO 5-3: to verify.
- Checks of the new curves: an 18 % grey reads red ~0.88 (sheet: 0.75-0.95); C200 -> X-Tra 0.83 stop (ISO 200 -> 400: 1).
- They do not improve the chart fit by themselves (X-Tra - C200, greys / colours 2.39 / 3.35 -> 2.45 / 3.76 after the refit).
- Rejected: one fixed inversion (Gold's) for every stock: greys go magenta (+0.4..+1.5 a*), real shadows go green (-1.6..-2.8).
- Nessuno, near-neutral pixels, X-Tra - Gold a*/b* at L* 5-20, 20-35, 35-50, 50-65, 65-80 (sea, rock, chimney):
  real -3.4/+7.6 -3.2/+1.7 -1.7/+1.1 +0.4/+0.1 +1.8/+1.5 (chained: X-Tra - C200 charts + C200 - Gold pairs, both through scanners)
  6.2 -12.0/+21.3 -15.1/+24.4 -13.0/+20.0 -4.6/+3.7 -1.2/-0.1; char_none.json -3.2/+5.9 -3.1/+3.0 -1.7/+1.1 +0.3/+0.5 +1.6/+1.0
  held out (dusk, cat, bridge): 6.2 -9.5/+7.3 -11.3/+12.2 -8.6/+14.1 -2.4/+3.5 -0.1/+1.2; char_none.json -2.9/-0.1 -2.2/-1.9 +0.1/-1.1
  +1.3/+0.9 +1.4/+1.4 (a* holds, the shadows' warmth does not).
- Cause: the tint was fitted through the scanners' curves, which compress the shadows, so it came out too large for Nessuno.
- Second round (char_none.json now holds this one; the lines above are the first round's): fitted on six scenes (+ dusk, alley, statue):
  -3.2/+5.1 -3.2/+3.5 -1.5/+0.7 +0.3/+0.7 +1.4/+1.0; held out (three other photos): -1.9/+0.3 -2.6/+0.1 -1.0/+0.2 +0.5/+1.6 +1.0/+1.9.
  Open: the deep shadows' warmth is still short on the held-out photos.
- Not usable: the "DSC_4823_Superia400.NEF" of TriX93/Rodinal-Studio is a generated JPEG (Google C2PA signature; its lights are bright
  on the "negative"), no film in it.
- Real camera raw of a sibling stock (Superia Premium 400, one autumn scene, white light, CC BY-NC-SA: measured only, not in the repo):
  discuss.pixls.us/t/38713. Inverted plainly its shadows are neutral to cool.
- Scanners (scanfit.py -> char_scan.json): one tint for both, fitted on X-Tra - Gold per scanner (chart X-Tra - C200 + pairs C200 - Gold);
  contrast and matrix from fit_cp.py against the new C200. Nessuno's tint there loses the stock (shadows a* 0..+1.7, real ~-3): the
  same density tint shows ~3x as strongly on Nessuno.
- That chart fit was too green on photos (Frontier L* 35-50 a* -6.5, real -3.6; Noritsu 50-65 -4.3, real +1.5), so the scanners' tint is
  fitted on photos too (tune3.py: rock, sea, alley, statue; char_scan.json now holds it). Held out (three other photos), Frontier
  -2.1/+3.1 -3.5/+3.9 -1.7/+3.7 +1.5/+1.6 +2.7/+0.3 (real -3.6/+6.6 -5.2/+4.1 -3.6/+1.8 -0.6/+1.5 +1.2/+1.9), Noritsu -1.6/+6.7 -4.4/+5.2
  -3.0/+2.8 +1.8/-3.1 +3.0/-2.8 (real -3.0/+9.9 -3.0/+2.9 -1.4/-0.9 +1.5/-2.7 +3.1/-2.4).
- The real negative (Superia Premium 400, 38713 above; the user supplied the same file), real.py: density over its clear rebate, camera
  R / G / B. Median R - G within -0.018..+0.018 and B - G +0.002..+0.031 from 0 to 0.5 over base (the shadows and mids; above it, sky). So once
  the base is out the film's shadows are neutral, as Nessuno's small tint, not the labs' (B down to -0.15). Limits: a sibling
  stock, one scene, white light (its cross-talk shrinks the channel differences), no digital reference.
- Our inversion on it (realinv.mjs, shared anchors) and one anchored on the base give nearly the same picture, shadows within
  a* / b* 2: Nessuno's stretch to black is not a fault. Kept, so Gold does not change.
- Therefore the tint is split: the negative's (char_none.json, its -3 EV B knot -0.043 -> -0.005, neutral blacks) and `lab` = the scanners'
  fit minus it (Frontier / Noritsu render as before the split). Six photos, X-Tra - Gold: Nessuno -1.5/-0.2 -2.5/-0.1 -1.8/+0.8 +0.1/+1.1
  +1.1/+1.3; Frontier -1.9/+4.1 -3.8/+4.4 -2.6/+2.9 +0.5/+0.7 +2.0/+0.1; Noritsu -1.8/+5.7 -4.4/+4.1 -2.4/+1.5 +0.6/-1.1 +2.3/-0.6.
