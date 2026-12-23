# X-Tra 400 rebuilt from its data sheet (6.3)

State: X-Tra has new density curves and character (films.js: the negative's tint, plus `lab`, what Frontier and Noritsu add); C200 is back to its
6.2 profile (its new curves were only the fits' reference: build.py). Released in 6.3. Scripts: as run in a scratch folder (paths to adapt).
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

## The other stocks (6.4)

- Curves against the makers' sheets (sheets.py: vector plots, Status M over D-min, green matched by exposure). Kodak E-4051 (Portra 160),
  E-4050 (Portra 400), E-4040 (Portra 800), E-4046 (Ektar), E-7023 (Ultramax), E-7022 (Gold): within 0.10 (rms 0.02-0.07), kept.
  Pro 400H (AF3-176E): red -0.23, blue +0.21 in the dense end (rms 0.11 / 0.10): re-derived (mk.py), as C200's (AF3-0249E, build.py).
- C200 is not Gold: Fujicolor C200 has its own sheet, and on Color Precision's charts (same session) the 2022 "Fujifilm 200" differs
  from it by 3.5 / 5.6 dE (Frontier / Noritsu). The Gold-in-a-Fuji-box reports are about the latter (not confirmed by Fujifilm).
- Characters on the new curves: C200 fit_pairs.py, Pro 400H fit_cp.py against it (greys / colours 1.71 / 3.54).
- Tints on photos (meas.py, tintfit.py, hifit.py): stock - Gold on near-neutral pixels per L* band, target the real one (CP charts; Fuji
  chained through C200 - Gold's pairs; Nessuno: the mean of the two machines, there is no reference of its own). Five photos fitted,
  three held out. Nessuno's rms, online -> new, fitted / held out: Ultramax 3.1 -> 1.4 / 2.6 -> 1.8, Portra 160 2.8 -> 1.3 / 3.3 -> 1.3,
  Portra 400 2.2 -> 0.8 / 2.0 -> 1.0, Portra 800 2.8 -> 0.8 / 3.1 -> 1.3, Ektar 3.0 -> 1.0 / 3.5 -> 2.4 (bands to L* 99); C200
  6.2 -> 0.9 / 5.1 -> 2.4, Pro 400H 3.9 -> 1.7 / 3.3 -> 2.1 (bands to L* 80).
- Whites: with the +3 EV knot tied to +1.5's, the Kodaks' whites went cyan (Ektar L* 90+ a* -6.4 / b* -6.2, real -1.3 / 0.0); freed and fitted on
  L* 80-99 too (hifit.py), they are neutral as the real ones.
- Labs: C200 held out 4.3 -> 2.0 (Frontier), 3.3 -> 1.8 (Noritsu); Pro 400H 2.1 -> 2.1, 4.2 -> 3.6. The Kodaks' keep the chart's fit (a refit
  on photos would gain at most 0.6 rms). Open: Ektar is ~5 rms off on the Noritsu and ~3 on the Frontier: the real machines differ by
  up to 12 b* on it, one tint for both cannot follow.

## One tint per lab scanner (6.5)
- perlab.py: the labs' tint fitted for each machine apart (knots -1.5 / 0 / +1.5 / +3 EV) on five photos, stock - Gold on near-neutral pixels, L* 5-99,
  against the same machine's real chart scans. Rms on three photos left out, 6.4 -> 6.5, Frontier | Noritsu: Ultramax 3.1 -> 1.5 | 1.8 -> 1.5,
  Portra 160 1.5 -> 0.9 | 3.0 -> 1.6, Portra 400 0.8 -> 0.6 | 1.7 -> 1.2, Portra 800 1.3 -> 0.9 | 2.3 -> 1.1, Ektar 2.5 -> 1.9 | 4.7 -> 1.7,
  Pro 400H 1.9 -> 1.5 | 3.3 -> 2.5.
- Not taken: C200 (1.9 -> 1.8 | 1.6 -> 1.5) and X-Tra (1.9 -> 1.7 | 2.8 -> 2.5: orange shadows and pink clouds on a photo): their targets are estimates.
- Harman's scanner sheets confirm that the real machines have a channel per film (custom, or from the DX code) besides a generic one.
