# The blind jury (user, 2026-12-26)

"un piccolo team indipendente … che l'esperto dica che sia una foto analogica solo guardando la foto (no cheating ovviamente), altrimenti permetta di
scovare i difetti che tradiscono la nostra app". Three fresh judges (film photographer, minilab operator, image examiner) see one deck each, without
knowing of an app, how many are real or what the others said; they may only look, whole and enlarged.

## The test in force (user, 2026-12-27)
"Il giurato non dev'essere più in grado di dire che sia digitale con certezza": one fresh `giurato`, only our photos (nobody tells it), "film, maybe or digital?", one line each. "Film" and "maybe" pass. The decks below,
ours among real scans, are the older test: most likely told by the picture as much as by the rendering (not proved).

Rounds, ten raws (r06 ... r24), one judge each, "digital" out of ten: 7.23 as a 1200 px preview 2 (portrait r16, maples r24); 7.23 at 2000 px, nearer the export, 3 (also the snowy street r19); with a 3 % veil 2 (r16, r24);
7.24 at 2000 px 2 (r16, r19). One judge's noise is about one picture: read which fall every time, not the count. Show them the big render: the preview smears fine detail more.
- **Found, 7.24: raws taken for JPEGs.** r24 fell at each of the first three votes, "smeared, as after noise reduction". The colour cleaning (lens-gpu.js `clean`) chose its wide JPEG rings by "no noise floor", which a NEF, an ORF and
  some DNGs do not have either: colour averaged over three times the reach. With the raw's own rings leaves and skin get their different hues back (a* / b* detail on the maples 2.71 / 5.78 -> 2.92 / 6.53) and r24 passes.
  No cleaning at all gives still more, with blue specks on the leaves: not taken.
- **Ten phone raws of the user (Indigo DNGs from the git history, 7.24, nine film / scanner pairs)**: 5 film, 4 maybe, 1 digital: the orange cloud, "blue-white patches with ragged edges, a clipped channel". Right, and ours, but
  the raw decoder's, not the film's: `liftPixel` (dng.js) made every pixel with two clipped channels white. Fixed in 7.25 (WHITE_SHARE, WHITE_RATIO: the third channel, still measured, says when it cannot be white).
  Shown again alone to a fresh judge: "maybe", for grain "too fine and even, the same in the sky and in the lights" (Gold 200, Noritsu; one judge).
  All ten again on 7.25, a fresh judge: **5 film, 5 maybe, 0 digital**: these ten pass. The cloud is "film", grain "continuous".
- **Six judges, six questions, three sets of ten (user, 2026-12-27: "piu' giurati con prompt diversi ... set diversi")**: the 20 pictures above and ten more phone raws, mixed; each set seen by two judges.
  | set | question | film / maybe / digital |
  |---|---|---|
  | A | the usual one | 3 / 5 / 2 |
  | A | "be suspicious, hunt for the proof" | 2 / 6 / 2, the same two |
  | B | probability of film, 0-100 | mean 39, from 22 to 78 |
  | B | film or digital, no "maybe" | 3 / - / 7, none "sure" (6 "fairly", 1 "at random") |
  | C | first glance, as on a phone | 4 / 5 / 1 |
  | C | photo editor of a film-only magazine | 3 / 6 / 1, another one |

  Suspicion changes little, taking "maybe" away changes a lot: most of our "maybe" lean to digital. Only two pictures fall with both their judges, both new and both dark: woman with cat by a window (Portra 160, Frontier), concert (Gold 200,
  Noritsu). Named most: blacks smooth and without grain; fine detail too crisp on fur, leaves, stone. The concert's open shadows are the phone's night mode, already in the raw. Beside a flat development both follow their raw: the concert's crowd is as
  detailed there and brighter than ours, half of the window picture is nearly black in the raw and prints at L* 3-5, where the real scans' blacks are (1st percentile 3.3-4.4). Nothing of ours to turn there.
- **The cause before the cure (user, 2026-12-27: "non ricerchi a fondo la causa prima di testare i fix miratamente e poi nel complessivo").** The order from now on: many measures at once on all real scans and all ours (AUC, with the real
  scans split in two as the method's own noise); the same photo followed raw -> ours, to see which stage makes the gap; the fix tried on that measure alone; then all measures, the full check and the six judges.
  First run, 61 real scans against our 30, 1500 px:
  - **"Too crisp" is not too much detail**: our fine texture is weaker than the real one (AUC 0.28).
  - **Colour separates most** (spread of hues 0.10 against 0.33, 95th percentile of chroma 24 against 35), and against a flat development of the same raw ours loses spread in 23 of 30. Known (greens of one family, the Noritsu's warmth, above), and
    neither more chroma nor a real scan's tint changed the votes: a fault, not what says "digital".
  - **Phone raws have less fine texture, and we pass it on** (first written "cleaned and sharpened": sharpened is wrong, see the end). Fine texture / kurtosis of the fine band / halo at the edges: real scans 3.8 / 4.4 / 0.029, camera raws through us 3.4 / 4.2 / 0.028, phone raws through us 2.1 / 5.8 / 0.040, already 2.2 / 6.9 / 0.037
    in the raw. Half of it is the subjects: without the five sky pictures 2.9 / 5.6 / 0.034. Tried on the finished picture: holding back detail far over its surroundings' mean (4, 2.5, 1.5 times) brings the kurtosis to 4.1-3.3 but lowers the
    texture (2.5-1.9) and raises the halo (0.035-0.041): not taken. **No halo to take away**: mean profile of the isolated strong edges in the
    linear raw at 1500 px (log2 luminance, 278-837 edges a photo): overshoot on the light side -0.16..+0.03 on the 20 phone raws, -0.03..+0.09 on the 10 camera ones; on the dark side over 0.1 only on t04 and t08. Edges 10-90 % wide 1.7-9 px and 1.7-3.2 px: the phone's are
    not sharper. The "halo" figure above (band 3 over gradient) rises with soft wide edges and smooth subjects, it is not proof of sharpening. So no cure at the input for sharpening. Not measured: halos under a pixel at 1500 px, seen only at full size.
- **Our pictures were shown duller than they are (found 2026-12-27).** The view's canvas is Display P3; the scratch script that made the decks saved it with `toDataURL` and OpenCV read the PNG without its profile. t08's flowers: chroma 47 as read, 57 in sRGB, 57 from the
  engine alone. The decks of the six judges and of the grain test were made so, and the colour figures of ours taken from those PNGs (chroma, spread of hues) are too low; earlier decks not checked one by one. check.py and render.cjs read it right, exports were never touched;
  `eval/grain/ours.cjs` had the same fault, fixed. Read right, 30 photos against 61 real scans: 95th percentile of chroma 25 (as read before 22, real 32), AUC .29 -> .37; median 9.0 (7.6, real 10.4); spread of hues .08 (.06, real .30).
  **The same 30 photos, right colours, six fresh judges, the same questions** (film / maybe / digital): A usual 3 / 5 / 2, suspicious 3 / 6 / 1; B probability mean 37, forced 3 / - / 7 (one "certain"); C glance 2 / 7 / 1, editor 2 / 7 / 1. As before: colour strength is not what tells.
  Open: grain's colour was tuned on the dull reading. On the wedge a* / b* over L* is now .57-.62 / .82-1.02 (read before .47-.50 / .74-.90) against .5 / .7 on the real Noritsu.
- **Shaded rocks "green-black" (t06), chimney "flat brown" (t07): as the real machines print** (charts, operator's keys fitted on the greys). Portra 160 on the Frontier at 0 EV, greys L* 20-35: a* -2.2, real -5.7; darkest brown patch L* a* b* 15 13 10, real 14 13 14. Ektar on the Noritsu: 10 19 13,
  real 7 17 10. Vivid reds on the Frontier, six Kodaks: hue within 0-1 deg on the four most vivid patches. Left.
- **Three full reports on the 30 photos, then four departments, one fault each (2026-12-27): nothing to change.** The faults the judges name are not there when the same thing is measured on real scans.
  - *Detail "too incised"* (7 photos): fine texture 3.11 against 3.11 real, edge width 3.9 / 3.8 px, light rim .02 / .02 (62 real scans, 1600 px): the failed photos are our nearest to the real ones. Only the textured shadows (L* 15-35) differ: in real scans light points stand out of the dark, in ours
    up and down alike (asymmetry .29 failed, .43 all ours, .69 real); it follows the raw (r .91) and digging the shadows by 3 / 6 / 9 L* did not cure it.
  - *Blacks "empty", lights "that jump"*: tone scale as the charts (Gold Frontier at -3 / -2 / -1 / +1 / +2 EV L* 4 10 28 70 84, ours 4 10 27 69 85); 1st percentile within the real ones'. The scenes are dark: u07 has 81 % of its raw over 3 EV under mid grey.
  - *Greys "petrol", "lilac"*: no single cause. The stock's tint (X-Tra on the Frontier a* -6 -> +1 from L* 30 to 80 on the charts, ours -6 -> 0), blue or pink already in the raw, shade light on t08. Open: mids with a* >= 5 on 9 of our 15 Noritsu photos, 4 of 30 real ones; the charts say the opposite.
  - *Grain "laid on top"*: by tone, clumping, spectrum and colour as the real one. Deepest blacks (L* 1.5-4) .05-.13 in the exports against .30-.60. The view the judges see has 15-18 % less grain than the export at 1600 px (t05), one cause being `CLOUD_MIN_PX`.
  - **What the votes do follow: the camera.** Full reports: 10 camera raws mean 59, 7 over 50; 20 phone raws mean 38, 3 over 50. Subjects differ too, and every phone photo is 4:3, every camera one 3:2.
- **The first thing that moves the votes: the frame and the lens, not the film (2026-12-27).** Ten phone photos (t01 t02 t03 t04 t07 t08 t09 u01 u03 u09), "probability of film", rule set before: +10 on the mean and most photos up. As they were against 3:2 centre crop + Vignettatura .45 + Aberrazione .6
  + `LENS_BLUR_UM` 4 -> 9: **35 -> 62, 9 of 10 up** (two judges a deck, second deck swapped). Then the parts, each photo in all four forms over four decks, one judge a deck: 3:2 alone 49 (10 of 10 up), lens alone in 4:3 50, 3:2 + blur 51, 3:2 + corners and aberration 58. So the blur is not needed (the charts ask for 4);
  corners and aberration were not split. The parts were read by other judges than the 35 and the 62. The chimney (t07) does not move.
  Corners darker than the middle of their own band (top and bottom 12 % of the height), mean L*: 62 real scans -10.4 +-1.9, our camera raws -7.1 +-6.6, our phone raws -2.1 +-2.1 (composition counts too). Phones correct the falloff in the file. In the app since 7.27 (web/lib/phonelens.js; user: "il ritaglio non è definitivo ... centralo").
- **7.27 on all 30 photos, saved by the app at full size, six fresh judges, the same six questions (film / maybe / digital):** usual 5 / 4 / 1, suspicious 5 / 5 / 0, glance 6 / 4 / 0, editor 5 / 5 / 0, forced 7 / - / 3 (none "certain"), probability mean 51 (was 37).
  The 20 phone photos, all the words together: **3 / 20 / 10 -> 21 / 11 / 1**, 17 up, none down, probability 36 -> 55 (7 photos). The 10 camera photos, which the release does not touch, are the control: 10 / 5 / 2 -> 7 / 7 / 3, probability 38 -> 41 (3 photos). These decks also carry the app's white border and are exports, not previews:
  on the camera photos neither helped. The only "digital" given with certainty is a camera's: Gr09, the waterfall (Ultramax, Frontier), for its hard fine contrast and violet greys; both judges had called it film the round before. Left among the camera's: Gr16 (faces that jump to white), Gr24 (acid greens).
- **The three camera photos left (Gr09, Gr16, Gr24): left alone (2026-12-27).** Three faults, not one: violet rock, foreheads near white, vivid leaves. Fine detail, highlights and the greys' tint were measured against the real scans in round 13 and are as theirs, and a colour fixed on one photo moves the others (rule 5).
- **Amount of grain: closed (2026-12-27).** L* std of the finest band in the smoothest tenth of each tone, 1500 px, L* 5-15 / 15-30 / 30-45 / 45-60 / 60-75 / 75-92:
  | | |
  |---|---|
  | 19 kg200 | .85 1.23 1.39 1.45 1.07 .57 |
  | 42 other real scans, other labs | .68 1.29 1.43 1.42 1.06 .59 |
  | Color Precision, whole frames, Frontier (34) / Noritsu (35) | .66 1.08 .97 .87 .65 .31 / .89 1.32 1.46 1.23 .88 .50 |
  | ours, Frontier (15) / Noritsu (15) | .46 1.06 1.18 1.06 .69 .33 / .64 1.31 1.61 1.29 .85 .43 |
  | 20 phone raws through us with the grain off | .16 .30 .32 .22 .12 .08 (10 camera raws .31 .63 .84 .66 .39 .18) |

  Ours is Color Precision's, the lab it was fitted on; other labs' lights carry up to twice as much, scene or scanner, not separated. In a phone's smooth areas nearly all the texture is our grain. The blacks are a third short on both machines.
  Judges: ten phone photos, grain x1 against x1.5 (mixed in the deck, two judges a deck, the second deck swapped; probability of film; rule set before: +10 on the mean and most photos up): **46 -> 45**, 5 up of 10. Not taken.
  The vote follows the photo (means 21-62), and the four judges point at the same places: t06's shaded rocks "green-black, smooth", t07's chimney side "flat brown", t08's flowers "one red".
- **"The red flowers are flat, one tint" (t08, Gold on the Frontier): traced stage by stage (2026-12-27).** Share of the raw's fine detail that arrives (regression of log2 on log2, so grain does not count):
  - *Lightness of the petals*: half of the leaves' (0.93 against 1.74), also with colour cleaning, halation, interlayer couplers and lens blur all off. Not a fault of the reds: at the same L* they pass about what greys do (Nessuno .82 / .89 at L* 50-60, .69 / .62 at 60-70;
    Frontier 1.02 / 1.17 at 50-60, less only at 40-50, 1.02 / 1.45). It is the print's curve, flatter in the lights.
  - *Colour detail*: lens-gpu.js `clean` averages the colour over 16 neighbours in full sun too, where there is no noise to clean: 0.57 -> 0.80 on the flowers without it, median 0.63 -> 0.77 on the 20 phone photos, up on all 20. But with it off altogether, the most any finer rule
    could give, the difference is hardly visible at 180 % on the crops where it is largest (t08, t09, u05). Not taken (rule 5).
  - *Pink to brick*: the Frontier's own hue keys (`hue_shift`, `blue_hue_shift`, `warm_hue_shift`): median hue 32 without them, 40 with; Nessuno 24, the raw 29. They are fitted on the real charts, whose reds are less vivid than these flowers: not verified there. Open.
- **Grain missing in the deepest blacks: true, too small to see.** On the charts, three stocks, ours / real by L* 1.5-4, 4-7, 7-11, 11-16: Frontier 0.30 / 0.82 / 0.74 / 0.83, Noritsu 0.39 / 0.70 / 0.95 / 1.10. (fit.py starts at L* 8 and does not see it.) More base fog
  (`density_min` 0.03 -> 0.06 ... 0.25) hardly moves it (Frontier 0.30 -> 0.33 ... 0.41). The whole missing amount added to two dark photos cannot be told at normal size, barely at 100 %: left.
- **Grain "too fine and even": measured, no fault from L* 8 up, not touched.** Seven colour stocks on the charts (`eval/grain/fit.py`, 7.25): fine / coarse ours over real 0.99 on both machines, strength -15 to +15 % by stock, by tone 0.85-1.03 with the lights at 0.89;
  it falls towards the lights as the real one does (Gold on the Noritsu, L* 35-50 to over 80: 3.4 -> 1.1, real 3.2 -> 1.3). In flat areas of whole photos at 1600 px the coarse share is 0.09 against 0.10 on the Frontier, 0.09 against 0.15 on the
  Noritsu: there the real photos may still hold structure of the scene and JPEG, which the charts do not.
- **r16's bright faces: known, not ours to fix by the margin.** The raw puts them 2.5 stops over the frame's mean (2 % brightest). `highlight_margin` back to -0.08 takes its mean L* from 58 to 50 and p90 from 92 to 89, but touches only
  r16 and r13 of five Noritsu frames, and -0.02 is what fits the real scans (rms 0.74 -> 0.65). 6 of 30 real Noritsu scans have more than 8.8 % over L* 93. Left.
- **Open: r16 and r19** ("local contrast too hard, lights that end in white without density"). Both are a 400 on the Noritsu, but it is neither: on the Frontier r16 digital, r19 maybe; with Gold on the Noritsu r16 maybe, r19
  digital (one judge). r16 has 8.8 % of its pixels over L* 93, real scans 0.4-4.5 (medians of four sources); r19 is within them. Look next at the lights of r16, before touching a constant.
- **Tried, not taken: a lens veil.** A veil over the finished scan (6 % of the light spread) turned r16, r19, r24 from "digital" into film / maybe / maybe, but its blacks (L* 2nd percentile 12-13) are not the real scans' (3.5-7.9).
  In the scene, before the film, 8 % gives 12 as well and 3 % 7.4, and there r16 and r24 stayed digital; our shadows are already the more open (10th percentile 15 against 8-17).
- **Measured, no fault**: edges (10-90 % width at 1600 px 2.9 px, real 2.4-2.7), grain strength, tone percentiles. Coloured grain: only Argall's scans have a* and b* near L*'s; kg200 and the LS-1100 are as grey as ours.

## From a vote to a fix (user, 2026-12-27: the jury must help find where the error is, with someone in between who understands both)
1. `giurato` (.claude/agents), first sitting: the vote, then for each fault where, which tone, which direction, what film would do. It can only read pictures.
2. `interprete`: gets the reports and the key; is the fault ours, which stage makes it, was it closed already, which test proves it. It edits nothing.
3. The fix, one fault at a time, measured on the charts and on photos.
4. `giurato`, fresh, second sitting: the same photo in versions, one pair identical (the judge's noise). If they do not prefer the new one, it does not ship.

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

## The departments (2026-12-27): each fault named by the judges, looked for on real scans
- **Tone: a large white sky counted as the subject; a cure tried and dropped.** On the 90 real scans at hand, rebuilt as scenes, our Auto printed frames with a white sky or a sunlit wall 0.5-1.4 EV too
  dark. A rule that lets such a sky go past the highlight guard (spread over the mean and bright area gate it) took the Frontier's rms from 0.49 to 0.46 EV and a blind judge liked it a little (60 of 100, three pairs).
  Then 12 Frontier scans of other rolls, never seen by any fit: 0.35 -> 0.43. The thresholds stood on ~4 scenes of one lab. **New rules for Auto are tested on those first** (below). Dropped, engine and all.
  The same new scans side with 7.16 on the Noritsu: 30 frames, margin -0.08 -> -0.02, rms 0.74 -> 0.65, mean -0.23 -> +0.02.
  A clipped phone sky is not the cause: raised 1 EV before the film, Auto darkens the frame further. Blacks: 1st percentile L* ours 4.9, Gold 3.9, CP 3.3: no general fault.
- **Colour: one real fault, the Frontier's dark greens** (7.17, ../frontier_cp/README.md "Dark cyans"; the other rolls confirm it). The Noritsu's mids are 2 a* too pink against the Frontier, too little to see.
  Blue shadows on "Nessuno" are mostly in the raw. Median a* and chroma of the whole frame differ because the scenes do.
- **Detail: nothing taken.** Foliage against foliage the contrast is the real one; the halo is thin and red as on the real scans, the pale wide one is the camera's lens; brush strokes are in the
  phone's DNG. Real outdoor edges have an 8-10 % rim, ours 1 %: `V4_DIR.diffusion_size_um` 7 -> 14 gives part of it, hardly visible at 100 %, and makes edges harder, which the user disliked. Left.

## First look at DSLR raws (2026-12-27): two faults the phone's files had hidden (7.18)
- **A thin negative that need not be.** The camera's limit on Auto (app.js `cameraEv`, made for nights) held a wood's shade at f/7.1 1/80 s ISO 1600 2 EV under the meter: AutoSetup key +2.6 / +2.8 EV, broken
  colours on Nessuno, magenta rocks on the Noritsu. The film photographer may open up to f/2.8 (`OPEN_N`): key +1.1. Of 33 raws at hand it can move only the ones stopped down with a high ISO.
- **Ultramax on the Noritsu.** Grey rocks a* 13.7 where Gold gave 5.4, X-Tra 4.4, Portra 400 2.7. On the charts, greys L* 25-65 from 0 to -1 EV: real Noritsu a* -1.5, ours +6.0; no other stock or scanner is
  off by more than ~4. Its lab tint in the shadows was steep and a thin frame falls whole into it (films.js). Checked against Gold's frames on the same charts at -1 / 0 / +1 EV: nothing gets worse on the mean.
- Open: under sodium light Nessuno turns a face blood red (LastSummer 22-01-58, ISO 6400); real daylight film there is expected orange (unverified).

## Second jury (2026-12-27, 7.18): ten DSLR raws among ten real scans, three fresh judges
- They still tell them apart: 19, 20 and 19 right of 20; both misses are the same real scan (nearly grainless) taken for ours, none of ours passed for film. All three did better than chance by far: goal 6 is not met.
- Named by all three, and what the real scans say:
  - **Grain "laid on top", nearly without colour**: true. In the mids a* was about two thirds and b* half of a real Noritsu's; 7.19 (../grain/README.md, "Colour noise").
  - **Lights and greys pink or lilac on the Noritsu**: not ours to change. On the chart frames the real machine's Gold greys are a* +3.8, ours +3.4 (six Kodaks: +1.4 / +0.9); taking the magenta
    out of `balance_cmy` (-0.025 / -0.035) raises the greys' error over six Kodaks and three EVs from 6.7 to 9.3. The lilac rocks are partly in the raws.
  - **Heavy shadows without colour**: the colour half is true, small, and left. Chart greys at L* 14-45 with the operator's keys fitted (9 stocks, -1 / 0 / +1 EV): the real Frontier's are a* 2.5 greener than
    ours in 24 frames of 26, so it is the machine's; the real Noritsu's are b* ~4 warmer on the six Kodaks, though on photos ours are already the warmer (b* +9.8, Argall's +6.8). `setup_neutral_ev` 0 / 3 and
    `cool_neutral_warm` 0 do not give it. A tint of a* -2 on the Frontier's shadows, fitted leaving each stock out: greys' dE00 better on 8 of 9, but 3.72 -> 3.44 at best, dark colours still, and hardly
    visible on six photos: not worth a new operation in the engine. How dark they print is Auto's: see "Tone" above, a cure tried and dropped.
  - **Heavy shadows against the light (7.20): closed, the Auto is not at fault.** Each of the 12 Argall Frontier scans rebuilt as a scene and keyed by our Auto (0 = printed as the real one): the two whose lights sit
    more than 3 EV over the mean ask +0.49 and +0.32 EV, so the real machine printed them darker than we would. `lowkey_lift` 0.5 -> 1 makes them +0.64 and +0.61, rms 0.35 -> 0.40. Two frames, but both the
    same way. Our raws in that class reach a spread of 3.2-4.6 EV, the real ones 3.5 at most: the scenes differ. For a deck, take raws under 3 EV.
- `gold200-dataset` (../gold200) holds three scenes, camera-scanned, not lab-scanned: good for the negative, not for a deck.
- Bias of the deck: people and cities on ours, one photographer's cars and gardens on the film side; two judges said so. Until the same scenes exist on film and in raw, a judge can sort by subject and by lens.

## Third jury (2026-12-27, 7.20): people, streets, trees on both sides, no raw over 3 EV of spread
- 20, 19 and 20 right of 20; the one miss is again a real scan (A. Hourani's street, nearly grainless) taken for ours. None of ours passed, with subjects matched: the deck was not the reason.
- Named by all three, and measured:
  - **Grain laid on top, light and dark only**: on a flat test card the balance of its colours was wrong (7.21, ../grain/README.md, `layer_area`).
  - **Shadows without a colour of their own**: partly. On the charts with the operator's keys fitted, patches at L* 3-17: the Kodaks' colours are right but for the Frontier's dark greens (a* -8 for -13) and the Noritsu's
    browns (b* 4 too low); the Fujis' greys and blacks are a* -10 on both real machines, ours 0: that session's own, the tints were fitted on photos instead (../xtra/README.md). With the Frontier's greys a* 2.5 greener (second jury).
    The greens were tried a second time (`deep_colour.saturation` 0.68 -> 0.85 / 1 / 1.15, four Kodaks at -1 / 0 EV): dark greens dE00 5.72 -> 5.40 at best, the other dark colours 5.03 -> 5.46, and 1-3 a* at L* 10
    is not to be seen. Closed.
  - **Digital detail under the grain** (rocks, hair, signs): not found. The sharpest edges of each photo at 1800 px, 10-90 % width: real 2.05-2.40 px over six groups of scans, ours 1.96 on the Frontier, 2.70 on the
    Noritsu (five photos each); the light rim 0.02-0.09, ours 0.07 / 0.02. Left.

## Fourth jury, split (2026-12-27, 7.21): which half gives us away
The third deck's kind of photos in two decks, two fresh judges each. A: whole photos at 600 x 400 (no grain to be seen). B: grey crops at 100 % (grain and detail only).
- **A, colour and light: 19 and 19 right of 20** (AUC 0.99 / 1.00), the one miss again A. Hourani's real street. **B, grain and detail: 16 and 5 of 20** (AUC 0.74 / 0.21): the judges contradict each other,
  the second took ours for film more than the film. Two judges only, but the work is in the colour, not in the grain.
- Named by both on A: one tint from the shadows to the lights; greens of one family; skin and greys lifeless, rocks lilac.
  - **Lilac greys on camera raws**: the camera's white, not the film. 19 of 27 raws at hand have an as-shot white more magenta than daylight, up to 0.024 in y; `sceneLight` gave it to the film as the scene's
    light. Held at the daylight locus, on NEFs only (nef.js, 7.22): near-greys L* 45-65 a* +5.5 -> +3.1, +2.8 -> +0.9, +4.9 -> +2.3 on three D700 frames on the Frontier; +1.5 -> +0.3, +4.3 -> +3.0 on two on the Noritsu. Real scans: -2.6..+1.8.
    On every raw it also took the real purple out of a phone's dusk (0.020 under the locus; the same phone by day within 0.004), so DNGs keep their own.
    Less magenta in the Noritsu's `balance_cmy` (0.055 -> 0.035) was tried again on photos and dropped: the charts had refused it already (second jury, above).
  - **Greens of one family**: found, and left. Hue spread of the foliage inside a photo (Lab, 15-85 %): real 27-39 deg, ours 11-19, but the scenes differ: our own raws developed flat have 15-25.
    The same leaves followed from the flat raw (Gold, four photos): Nessuno keeps their differences (slope of our hue on the raw's 0.87-1.22), the Frontier 0.52-0.66, the Noritsu 0.12-0.62. On the Noritsu, switching off one
    operation at a time on two photos: `hue_shift`, `vivid_turn`, `warm_hue_shift` hardly count; `balance_cmy` at 0 gives 0.12 -> 0.96 and 0.35 -> 0.46. That warmth is the real machine's (chart greys, above; refused twice
    already), and on the charts, same negatives, our greens spread as the real ones at L* 55-75 (slope 0.96 / 1.08), less only in the dark (0.58 / 0.67, some twenty patches; dark greens closed in the third jury).
    So most of the gap is not shown to be ours: only the same scene on film and in raw could tell. The Frontier's own loss was not taken apart.

### The go-between's first round on it (2026-12-27)
- **One warm tint, Frontier**: ours by the charts, light greys less dark ones a* +5.7 on the real machine, +1.6 on ours (18 Kodak frames, 18 of 18). A tint on every stock (`tint_r` -0.017 -0.017 0.007 0.031 -0.003, `tint_b`
  -0.013 -0.013 0.014 0.046 0.017) takes the greys' dE00 from 2.93 to 2.14, but Auto then prints up to 5.6 L* darker. With the brightness made equal, two fresh judges on four pairs: one took the new on 3 (sure 25-60
  of 100), the other on none (rocks and wall "towards pink"). They cannot see it: **closed**.
- **The same, Noritsu**: partly ours (the shape, not the warmth), no fix ready: a tint by tone helps the greys (2.48 -> 2.33) and harms the colours (3.72 -> 4.02). **Lifeless skin**: mostly in the raw.
  **Empty whites**: clipped in the raw on the two photos checked. Closed.
- **Found by a judge on the way: a blue blotch on a dark blue shirt, Frontier.** Even in the raw and on Nessuno (b* -24 shoulder, -13 mid back), on the Frontier b* -14 and 0: `cool_neutral_warm` 1.0 (v3's, by eye)
  takes all the blue out of dark, dull tones and stops at the livelier ones. At 0 the shirt is even. Charts, 18 frames: greys 2.93 -> 3.03, colours 3.77 -> 3.75, dark ones 4.97 -> 4.84, skin still. On seven photos it shows
  on three (shirt, wet street, hill in the shade), 0-4 % of the pixels over dE 3. Fewer than the 2 in 3 CLAUDE.md asks for a colour, but the user
  wants it if it is closer to film (2026-12-27), and film has no blotch: the operation is out of the engine (7.23). Its limit was a fixed chroma (0.03-0.06, linear), which a dark blue never reaches.

### What gives us away, by taking one thing out at a time (2026-12-27)
Deck A of the fourth jury (same twenty pictures, 600 x 400), changed in one respect each time, two fresh judges a deck.

| Deck | Right of 20 | AUC | Mean vote, real / ours |
|---|---|---|---|
| no colour at all (grey) | 16, 15 | 0.94, 0.83 | 65 / 43 |
| ours given the near-grey tint, tone by tone, of ten real scans (drawn at random) | 19, 19 | 0.93, 0.99 | 80 / 18, 85 / 16 |
| ours with 1.5 times the chroma (mids' median 11.5, the real scans' 18.6) | 19, 19 | 0.97, 0.99 | 82 / 17, 83 / 17 |
| the other way round: the real scans given our near-grey tint and their chroma divided by 1.5, ours untouched | 19, 20 | 1.00, 1.00 | 79 / 16, 80 / 20 |

- **Colour weighs most, but not the tint of the greys**: with a real scan's own tint along the scale ours are found out as before. No more work on casts for the jury's sake.
- **Nor the saturation**: ours are duller, but so are the raws (median chroma 5-10 developed flat on four of five; the film and scanner raise it), and livelier they are found out as before.
- **Real scans wearing our tint and our dull colour still pass for film** (both judges): on this deck the vote follows something else than those two, most likely the picture itself (subject, light, lens; not proved). Such a deck cannot say when goal 6 is met;
  the same scene on both sides, or a choice between versions of one photo, can.
- **Same photo, ours (7.21) against the camera's own JPEG**, seven raws that carry one, two fresh judges: ours taken 14 times of 14, sure 68-88. So the engine moves a picture towards film; how far is not said by this.
- **"Light skies and sunsets lose their colour"** (both, on that deck): not shown to be ours. In the lights (L* 80-97) our photos have median chroma 2.8, the real scans 4.2-8.3, but the subjects differ; on the
  charts, same negatives, our light colours (L* 72-97) have 0.97-1.10 of the real chroma on the Frontier, 1.13-1.23 on the Noritsu. Closed.
- **"Fine detail too incised, local contrast too high"** (both, on the grey deck): not found. Local contrast by scale at 600 px, ours (Frontier 3.8-5.3, Noritsu 3.4-4.4) is inside the real rolls' (3.1-6.3).
- **Noritsu greys too pink, third try, closed.** New evidence for it: on 33 negatives scanned on both machines the real Noritsu's near-greys at L* 60-75 / 75-90 are a* -0.4 / -1.5 against the Frontier's, ours
  +2.6 / +1.2 (b* agrees). `balance_cmy` 0.035 / 0.05 / 0.1 (same lightness) brings them to +0.9 / 0.0, and on the charts it was not measured (0.02 / 0.035 / 0.085, the same tint but lighter, leaves the scores as they
  are; those let the operator's keys absorb a balance, so they cannot tell). Three fresh judges on five photos: 7 for the new, 7 for the old, 1 the same (identical pairs told, 3 of 3): better on
  a pink wall (3-0), worse on a wet street that turned green (0-3). One balance for every scene does not do it.
- **Same scene on film and in raw**: looked for again, nothing to download beyond gold200's three scenes (the Cinestill pairs of arXiv 2411.15967 are not released).

## Material for the next decks (outside the repo; to be fetched again if the scratch is gone)
Scans, archive.org: M. P. Argall's rolls (CC BY 4.0, scanner in the EXIF: 12 Frontier SP500 / SP-3000, 18 Noritsu; Gold, Ultramax, X-Tra, Superia; often plain compacts: dark corners, soft lenses), A. Hourani's
(public domain, 12 Noritsu LS-1100, stock not stated). Camera raws, archive.org: Toskin, Leung (CC BY-SA 4.0), Wilfredor (CC0), 18 NEF, which the app opens. Subjects differ (people on ours, cars and houses on film).
