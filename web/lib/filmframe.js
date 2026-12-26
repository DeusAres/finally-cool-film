// The film around the picture (Cornice): procedural, no textures, no canvas, no fonts.
//
// What a scan of a NEGATIVE shows outside the picture, once inverted the way a lab scanner does (dense = light):
//   - the rebate (unexposed clear base + fog) is the least dense film there is, so it inverts to near-black. It is not
//     flat #000: very dark, a touch warm, with fine grain and a slow unevenness of a few %;
//   - where no film is in the light path (sprocket holes) the scanner gets all its light: the deepest black;
//   - where the carrier's metal blocks the light nothing reaches the sensor, which inverts to paper white;
//   - the camera gate's edge, between picture and rebate, is soft (~1-2 px at 12 MP: the gate sits a hair off the
//     emulsion), very slightly wavy, rounded at the corners, and eats a few px into the picture.
// Styles (FRAME_STYLES):
//   - nero: the rebate as a thin band (0.5 % of the long side by default, user's choice; Spessore 0.25-3 %) on all sides, cut straight by
//     the scan crop;
//   - limato: the darkroom "filed carrier": a thinner band (0.25 % on average by default, Spessore 0.1-1 %), its outer edge the carrier opening filed
//     by hand (a few long straight cuts, each side its own width), its inner edge the gate's, nicked. No white of its own: beyond the filed edge the frame is transparent,
//     the app's mat shows (user, 2026-11-08: "la parte nera è troppo spessa e un po' troppo irregolare, senza bordo
//     bianco, tipo 0.25 %");
//   - intera: the whole 35 mm strip: rails with sprocket holes and latent-image edge numbers, the app's mat around (6.24:
//     it had the carrier's own off-white, a second, dirtier white inside the mat's). The
//     strip is cut in the gaps, just past the picture, as a frame cut from its roll (7.9, user: "un bel ritaglio sensato"; from 5.6 it ran on
//     into blank film until the canvas had the picture's aspect: two black blocks. A format for the whole is the Bordo's, mat.js);
//   - perforata (5.6): the picture spread over the whole width of the film, as a sprocket-hole camera or a scan of the
//     whole strip exposed to its edges (user's reference: an Instagram post of such a frame): the holes, the edge print and
//     the light fogging the film's edges drawn OVER the picture, nothing added around it (the aspect stays).
// No dust here: dust.js draws it over the frame as well, so the marks are one system everywhere. A mat around all of it
// is the app's.
//
// Geometry is in mm of film (util.js FRAME_UM: the picture's long side is the 36 mm frame), so the preview and an export
// look the same scaled; only the fine grain is per pixel. Film space is landscape (the film runs along x, the picture's
// long side); for a portrait picture the canvas is film space turned 90° clockwise. Every pixel is evaluated from its
// absolute coordinates (hashed noise, geometry built from the seed alone), so any split of the canvas into strips gives
// the same bytes as one call.

import { FRAME_UM } from './util.js';

export const FRAME_STYLES = ['none', 'nero', 'limato', 'intera', 'perforata'];
export const FRAME_NAMES = { none: 'Nessuna', nero: 'Bordo nero', limato: 'Carrier limato', intera: 'Pellicola intera', perforata: 'Perforata' };

const FRAME_MM = FRAME_UM / 1000;      // the picture's long side, mm of film
// The brief gave the gate's sizes in px at 12 MP: a 3:2 frame 4243 px long, so 1 px there is PX12 mm.
const PX12 = FRAME_MM / 4243;
// No ramp narrower than this many px: a smaller one shows stairs on a small preview.
const MIN_RAMP_PX = 0.8;

// Colours, display sRGB 8-bit (the app's output space).
const REBATE = [16, 13, 11];           // scanned rebate: very dark, a touch warm (Gold's orange mask is not fully cancelled). Visual, after the prototype (15/255 x (1, .8, .68)), unverified against a real Frontier scan
const REBATE_UNEVEN = 0.10;            // ± relative level, slow (fog, scanner light falloff): "a few %" of density reads as ~10 % this close to black. Visual
const REBATE_GRAIN = 0.32;             // ± relative level, per pixel: grain and scanner noise in the shadows. Visual
export const HOLE = [3, 3, 4];         // no film: the scanner's clipped black, a hair darker than the rebate. The default of the holes'
                                       // colour (frame options: the user picks it, 5.6, "anche il colore dei buchi dev'essere modificabile")
const HOLE_NOISE = 0.9;                // ± levels: the scanner's own noise in a hole (was 0.3 x HOLE's 3 levels, kept absolute for any colour)
const AMBER = [255, 180, 70];          // latent-image edge print, per the brief
// A silver film (opts.mono) has no mask and one layer: its rebate is neutral, at REBATE's level, and what light printed on it only lightens
// (white: a grey print or fog would darken a sky). Visual
const MONO = { rebate: [13, 13, 13], print: [240, 240, 240], rim: [130, 130, 130], fog: [[255, 255, 255], [255, 255, 255], [255, 255, 255]] };

// Camera gate (all styles), per the brief: it eats 1-3 px at 12 MP into the picture, edge ramp ~1.5 px at 12 MP.
const GATE_EAT = [1 * PX12, 3 * PX12];  // mm, min and max of the inward offset
const GATE_TILT = 1 * PX12;            // mm, the most two ends of a side differ (sides not quite parallel)
const GATE_RAMP = 1.5 * PX12;          // mm
const GATE_RADIUS = 0.3;               // mm, corner radius: "slightly rounded". A visual choice, unverified

// nero, limato: widths as fractions of the picture's long side (user's choice: "about 0.5 %").
export const NERO_DEFAULT = 0.005;     // nero: black rebate band (Spessore's default)
// limato, measured on scans of real prints (Winogrand 1964-73, Cohen 1974; 843 px wide, 2026-12-26): each side has its own width (0.15-0.39 % of the
// long side in one print) and tapers; the filed edge is a few long, nearly straight cuts, a step where two passes meet, at most one ragged patch;
// the fine roughness is on the gate's edge, towards the picture. It was the reverse until 7.12. Lengths and depths below: visual, from those.
// Spessore is the visible black's mean width (a fraction of the long side): the gate's bite + the band + the file's mean reach.
export const FILED_DEFAULT = 0.0025;   // Spessore's default: the 0.25 % of 2026-11-08
const FILED_ROUGH = 0.0045;            // the furthest the file reaches past the band. 0.6 % on every side was "un po' troppo irregolare" (user, 2026-11-08), 0.15 % a ruled line on a phone ("piu irregolare", 2026-12-26)
const FILED_ROUGH_OF = 1.8;            // and never more than this many times Spessore: a hairline is filed finely
const FILED_MEAN = 0.28;               // of that reach, its mean over the four sides. Measured (30 seeds, 1500 px)
const FILED_GATE = 0.0007;             // the gate's bite, mean (GATE_EAT, NICK). Measured as above
const FILED_MIN_BAND = 0.0003;         // the thinnest band: a side the file hardly touched still has its black
const filedRough = (filed) => Math.min(FILED_ROUGH, FILED_ROUGH_OF * filed);
const filedBand = (filed) => Math.max(FILED_MIN_BAND, filed - FILED_GATE - FILED_MEAN * filedRough(filed));
const FILED_SIDES = [0.14, 0.35, 0.6, 0.95];   // how much of the reach each side was filed, dealt out at random: one side hardly touched, one heavy
const FILED_CUT = [4, 14];             // mm, length of one file cut (straight)
const FILED_STEP = [3, 9];             // mm between the starts of successive cuts
const FILED_SLOPE = 0.006;             // mm per mm, the most a cut leans off the side's line
const FILED_TAPER = 0.05;              // mm per mm: how steeply a cut runs out past its ends
const FILED_LEAN = 0.7;                // share of a side's depth that is its own line: it leans and bows, the opposite side does not follow
const FILED_KNEE = 0.6;                // share of the most the file reaches where its depth starts to bend
const FILED_BURR = 0.002;              // mm, the file's teeth along the edge
const FILED_PASSES = [1, 3];           // in the whole frame: steps where a second pass of the file ended
const FILED_PASS = [0.12, 0.3];        // of the reach, their height (0.06-0.16 % of the long side)
const FILED_EDGE = [0.15, 0.7];        // mm, how fast they rise on one side,
const FILED_FADE = [3, 9];             // mm, and fade on the other
const FILED_RAGGED = 0.6;              // chance of the ragged patch, near a corner
const FILED_TEETH = [1, 2.4];          // mm, its length
// limato's gate, filed too: nicks and roughness into the picture
const NICK_FINE = 0.016;               // mm, at its roughest: ~0.012 % of the long side rms over a side, in patches of ~3 mm
const NICKS = [3, 8];                  // in the whole frame
const NICK_DEEP = [0.018, 0.036];      // mm (0.05-0.1 %)
const NICK_LONG = [0.08, 0.35];        // mm, half their length
const NICK_RADIUS = 0.15;              // mm, the corners: ~0.4 % of the long side on the prints
// Corner radius of the filed opening, in band widths. The opening is the picture's box grown by the band b: a corner of radius
// r keeps the picture's corner inside while r <= (2 + sqrt 2) b = 3.4 b, hence at most 2 b. (It was 0.25-0.7 mm, safe with the
// first 0.5 % band; on the 0.12 % band it cut the picture's corner: the photo showed square past the black, user 2026-11-08.)
const FILED_RADIUS = [0.5, 2];
const FILED_RAMP = 2.5 * PX12;         // mm: the carrier sits above the film, a little out of focus. Visual

// intera: 135 film (ISO 1007), mm.
const RAIL = 5.5;                      // film edge to picture: (35 - 24) / 2
const GAP = 2.0;                       // rebate past each end of the picture, up to the cut: the inter-frame gap (38 mm pitch - 36), so its holes are whole ones
const CARRIER_MM = 1.2;                // the mat's colour beyond the film's edges and the strip's ends (brief)
const PERF = { along: 1.98, across: 2.79, pitch: 4.75 };   // KS perforation and pitch (its corners: PERF_ROUND)
const PERF_EDGE = 3.4;                 // hole centre from the film edge: the hole starts 2.01 mm in (ISO 1007), outside it the edge print, inside it 0.7 mm to the
                                       // picture (7.10: it was 2.2, with the print between the holes and the picture; the user's Portra 400 negative: holes 2.1-4.9 mm)
const PERF_RAMP = [1 * PX12, 3.5 * PX12];   // mm: a punched edge, sharp (brief: "soft 1 px"); a hole where the film lies less flat is softer. Visual
// No two holes alike (7.8, user: "troppo puliti e uniformi"): the punch, the camera's teeth and the film's shrinkage. All visual, larger than a
// new film's tolerance (ISO 1007: ~0.01 mm) so that it shows at a screen's size.
const PERF_SHIFT = 0.05;               // mm, the most a hole sits off its place, each way
const PERF_SIZE = 0.05;                // mm, the most a side is longer or shorter
const PERF_TURN = 0.012;               // rad (~0.7 deg), the most it is turned
const PERF_ROUND = [0.32, 0.62];       // mm, its corners' radius (a KS hole's is 0.5)
const PERF_WAVE = 0.018, PERF_BURR = 0.004;   // mm, its edge's slow wave (over ~0.9 mm) and the burr on it (~0.1 mm; at 0.012 the holes looked torn by hand)
const PERF_WORN = 0.3;                 // share of holes a tooth has worn: one side dented by up to PERF_DENT
const PERF_DENT = 0.07;               // mm
const PERF_RIM = 0.32, PERF_RIM_MM = 0.03;   // the cut edge catching light: its most, how far it reaches
const RIM = [150, 122, 100];           // its colour: the bare base's; a silver film's is grey (MONO)
const FILM_EDGE_RAMP = 1.5 * PX12;     // mm: the film's slit edge, in focus like the gate's
const MASK_RAMP = 3 * PX12;            // mm: the carrier's mask at the strip's ends, above the film. Visual
// Edge print: frame numbers, the arrow, the stock's name (opts.name: the chip's short one, no maker's mark) and the DX edge code, drawn as vector
// strokes in the 2 mm between the film's edge and the holes.
const PRINT = {
  stroke: 0.15,                        // stroke width, in glyph heights
  ramp: 0.06,                          // mm, edge softness: the latent image is printed by a light source through the base
  glow: 0.11,                          // mm, halo falloff: light spread in the emulsion
  halo: 0.38,                          // halo strength relative to the core
  grain: 0.3,                          // ± relative strength: the print is an exposure, so it has the emulsion's grain
  peak: 0.85,                          // the strongest the print gets (screen over the rebate): dense but not white. Visual
};
// Where it lies, measured on the user's Portra 400 negative (2026-12-26; 5.1 px a mm: to ~0.1 mm). Mm along from the picture's start, `inset` of
// the line's middle from its film edge, `h` the glyphs' skeleton height (the stroke adds its width). '#' is the frame's number (opts.no), '@' the
// stock's name; `end`: the text ends there. A frame's pattern: it repeats every 38 mm (the frame pitch) with the next numbers, as far as the film shows.
const PRINT_TEXT = [
  { rail: 0, at: 6, text: '#', inset: 0.95, h: 1.03 }, { rail: 0, at: 13.4, text: '@', inset: 0.95, h: 1.03 },
  { rail: 1, at: 6.75, end: true, text: '#', inset: 0.98, h: 1.12 }, { rail: 1, at: 25.6, end: true, text: '#A', inset: 1.25, h: 0.75 }];
const PRINT_ARROW = { rail: 1, from: 21.9, to: 25.5, inset: 0.4, head: 0.75, half: 0.17, line: 0.09 };   // under the half frame's number: its line's width, its head
// The DX edge code, one per half frame (`half` 0, 1): two tracks of 31 modules, the clock by the holes and the data by the edge.
const PRINT_CODE = { rail: 1, at: [7.2, 26.1], module: 12.8 / 31, clock: [1.05, 2.15], data: [0.1, 1.05], gain: 0.82 };
const FRAME_PITCH = 38;                // mm, 135: picture 36 + gap 2

// perforata: the picture spans the film's width (FILM_W), the holes and print over it; light fogs the edges.
const FILM_W = 35;                     // mm, 135 film's width: the picture's short side
const OUTER = 0.2;                     // mm: the scan's black just past the film's slit edges and the frame's ends (the reference: ~0.7 % of the short side). Visual
// Light leaking onto the film's edge (the reference's orange glow), screen-like as the print: where it is faint only the deepest layer, the red
// one, has taken it; where it is strong the others too, up to a light orange (a yellow over a dark picture went to mustard). [faint, FOG, strong]. Visual
const FOG = [[214, 48, 22], [255, 122, 42], [255, 176, 88]];
const FOG_PEAK = 0.85;                 // its most. Visual: 0.35, then 0.75 all along (user, 5.6: "più forte", as the reference), now in places only
const FOG_REACH = 10;                  // mm from the film's edge: nothing further in (its tongues fade out before)
const FOG_DEEP = [0.45, 1.5];          // how far in the edge's own glow goes, x RAIL: it wanders along the film. Visual
const FOG_STEP = 0.1;                   // mm: the leak is drawn on a grid this fine and interpolated (it varies over mm; per pixel it tripled the frame's time)
const FOG_CLOUD = 0.9;                 // mm, how much its boundary bends (clouds of ~3 mm). Visual
const FOG_HOLE = [0.25, 0.9], FOG_HOLE_MM = [0.35, 1.2];   // light through a hole spreading in the film around it: strength and fall, each hole its own. Visual
const FOG_TONGUE = 0.45;               // share of holes whose light runs on into the picture, a slanted tongue. Visual
const FOG_GRAIN = 0.07;                // ± relative strength, per pixel: an exposure has the emulsion's grain; without it the 8-bit coverage showed as bands on a sky (0.12 glittered where the leak is strong). Visual
const FOG_PATCH = 11;                  // mm: the leak's strength wanders along the film on this scale, each edge its own (stronger in places). Visual

// ---------- noise ----------

function rng(seed) {                   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform [0, 1) from an integer lattice point: stateless, so any pixel in any order gets the same value. */
function hash(seed, i, j) {
  let h = seed ^ Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1], lattice step 1. */
function noise1(seed, x) {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f), a = hash(seed, i, 0);
  return 2 * (a + (hash(seed, i + 1, 0) - a) * s) - 1;
}
function noise2(seed, x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(seed, i, j), b = hash(seed, i + 1, j), c = hash(seed, i, j + 1), d = hash(seed, i + 1, j + 1);
  return 2 * (a + (b - a) * sx + (c - a + (a - b + d - c) * sx) * sy) - 1;
}

const between = (R, [a, b]) => a + (b - a) * R();
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Coverage of a shape from its signed distance `d` (px, > 0 outside) and the width of its edge ramp (px). */
const inside = (d, ramp) => smooth(0.5 - d / ramp);
const rampPx = (mm, u) => Math.max(MIN_RAMP_PX, mm * u);

// ---------- geometry ----------

/** Film-space layout: picture L x S px (long x short), u px per mm, margins ML along the film and MS across it. `width`:
 * Spessore, nero's and limato's visible black (fraction of the long side). */
function layout(style, W, H, width = style === 'nero' ? NERO_DEFAULT : FILED_DEFAULT) {
  const L = Math.max(W, H), S = Math.min(W, H), u = style === 'perforata' ? S / FILM_W : L / FRAME_MM;
  const reach = Math.ceil((filedBand(width) + filedRough(width)) * L + rampPx(FILED_RAMP, u) / 2);   // limato: the band's furthest, its soft edge whole
  const m = style === 'nero' ? [width * L, width * L]
    : style === 'limato' ? [reach, reach]
    : style === 'intera' ? [(GAP + CARRIER_MM) * u, (RAIL + CARRIER_MM) * u] : [0, 0];
  const ML = Math.round(m[0]), MS = Math.round(m[1]);
  return { portrait: H > W, L, S, u, ML, MS, FW: L + 2 * ML, FH: S + 2 * MS, band: filedBand(width) * L, rough: filedRough(width) * L };
}
/** Integer px added on each side of a W x H picture: left = right = mx, top = bottom = my. */
export function frameMargins(style, W, H, width) {
  const g = layout(style, W, H, width);
  return g.portrait ? { mx: g.MS, my: g.ML } : { mx: g.ML, my: g.MS };
}

/** An edge's offset (px) at every px along it: f(mm) at the px centre, mm counted from the canvas's film origin. */
function sampleEdge(n, u, f) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = f((i + 0.5) / u) * u;
  return a;
}

// The per-pixel code below is plain functions over plain data (no closures per scene): a new scene must not make the
// JIT throw away the hot code it compiled for the last one.

/**
 * A rectangle with rounded corners whose sides are moved inwards by per-px offsets (px): l / r indexed by the film row,
 * t / b by the film column. Corner radii (px) [top-left, top-right, bottom-right, bottom-left].
 */
const roughRect = (x0, y0, x1, y1, l, r, t, b, radii) => ({ x0, y0, x1, y1, l, r, t, b, radii, nx: t.length - 1, ny: l.length - 1 });
/** Signed distance (px, > 0 outside) from film px (x, y) to the rough rectangle `Q`. */
function rectDist(Q, x, y) {
  const iy = y <= 0 ? 0 : y >= Q.ny ? Q.ny : y | 0, ix = x <= 0 ? 0 : x >= Q.nx ? Q.nx : x | 0;
  const xl = Q.x0 + Q.l[iy], xr = Q.x1 - Q.r[iy], yt = Q.y0 + Q.t[ix], yb = Q.y1 - Q.b[ix];
  const left = 2 * x < xl + xr, top = 2 * y < yt + yb;
  const rad = Q.radii[top ? (left ? 0 : 1) : (left ? 3 : 2)];
  const qx = (left ? xl - x : x - xr) + rad, qy = (top ? yt - y : y - yb) + rad;
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - rad;
}

/** limato: the gate's `edges` (px inwards) roughened, with a few nicks into the picture. */
function nick(R, u, edges) {
  for (const a of edges) {
    const sd = (R() * 4294967296) >>> 0;
    for (let i = 0; i < a.length; i++) {
      const s = i / u, patch = smooth(0.5 + 0.8 * noise1(sd + 2, s / 3));
      a[i] += NICK_FINE * u * (0.15 + 0.85 * patch) * (0.4 + 0.7 * noise1(sd, s / 0.05) + 0.5 * noise1(sd + 1, s / 0.17));   // mostly into the picture: the black never breaks
    }
  }
  for (let n = Math.round(between(R, NICKS)); n > 0; n--) {
    const a = edges[(R() * 4) | 0], c = R() * a.length, half = between(R, NICK_LONG) * u, deep = between(R, NICK_DEEP) * u;
    for (let i = Math.max(0, Math.ceil(c - half)), e = Math.min(a.length, c + half); i < e; i++) a[i] += deep * (1 - Math.abs(i - c) / half);
  }
}

/**
 * The camera gate: the picture's window, its sides moved 1-3 px (at 12 MP) inwards along a slow wave and a slight tilt.
 * `safe`: film-space box where the picture is certainly whole (nothing to draw).
 */
function gate(R, g, filed) {
  const { u, ML, MS, L, S, FW, FH } = g, lenL = L / u, lenS = S / u;
  const eat = (along, origin, len) => {
    const sd = (R() * 4294967296) >>> 0, tilt = (R() - 0.5) * GATE_TILT;
    return sampleEdge(along, u, (s) => {
      // waves of ~9, 2.5 and 0.5 mm: a machined edge, straight to the eye, not to a ruler
      const n = 0.6 * noise1(sd, s / 9) + 0.3 * noise1(sd + 1, s / 2.5) + 0.1 * noise1(sd + 2, s / 0.5);
      const e = (GATE_EAT[0] + GATE_EAT[1]) / 2 + (GATE_EAT[1] - GATE_EAT[0]) / 2 * n + tilt * ((s - origin) / len - 0.5);
      return Math.max(GATE_EAT[0] / 2, e);
    });
  };
  const oL = ML / u, oS = MS / u;
  const l = eat(FH, oS, lenS), r = eat(FH, oS, lenS), t = eat(FW, oL, lenL), b = eat(FW, oL, lenL);
  if (filed) nick(R, u, [l, r, t, b]);
  const rad = (filed ? NICK_RADIUS : GATE_RADIUS) * u, ramp = rampPx(GATE_RAMP, u);
  const inset = (GATE_EAT[1] + GATE_TILT + (filed ? NICK_FINE + NICK_DEEP[1] : 0)) * u + rad + ramp + 2;
  return { rect: roughRect(ML, MS, ML + L, MS + S, l, r, t, b, [rad, rad, rad, rad]), ramp,
    safe: [ML + inset, MS + inset, ML + L - inset, MS + S - inset] };
}

/** The picture's coverage at film px (x, y): the gate's window (nothing outside the picture's box: no picture there). */
function pictureCover(F, x, y) {
  if (x < F.ML || y < F.MS || x > F.ML + F.L || y > F.MS + F.S) return 0;
  return inside(rectDist(F.gate.rect, x, y), F.gate.ramp);
}

/**
 * The filed opening (limato): the picture's box grown by the band, then by the file (its outer edge ends the black). Each side has its share of
 * the filing and its own line; the opening is the outer envelope of a few long straight cuts, with the rare step where a second pass ended and,
 * in some frames, one ragged patch near a corner.
 */
/** `d` up to `most`, bending from FILED_KNEE of it: a cut that would go deeper keeps its shape (cut off, it ran dead straight along the canvas). */
const roll = (most, d) => { const k = FILED_KNEE * most; return d <= k ? d : k + (most - k) * (1 - Math.exp((k - d) / (most - k))); };
function filedOpening(R, g) {
  const { u, ML, MS, L, S, FW, FH, band } = g, rough = g.rough / u;
  const share = FILED_SIDES.map((v) => [R(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v), passes = [0, 0, 0, 0];
  for (let n = Math.round(between(R, FILED_PASSES)); n > 0; n--) passes[(R() * 4) | 0]++;
  const ragged = R() < FILED_RAGGED ? (R() * 4) | 0 : -1;
  const side = (along, k) => {
    const len = along / u, a = new Float32Array(along), sd = (R() * 4294967296) >>> 0, most = rough * share[k];
    const each = (from, to, f) => { for (let i = Math.max(0, Math.ceil(from * u)), e = Math.min(along, to * u); i < e; i++) a[i] = Math.max(a[i], f((i + 0.5) / u)); };
    const lean0 = R(), lean1 = R(), bow = R() - 0.5;
    const line = (s) => { const t = s / len; return most * FILED_LEAN * Math.max(0, lean0 + (lean1 - lean0) * t + bow * 4 * t * (1 - t)); };
    let w = R();
    for (let s = -FILED_CUT[1] / 2; s < len; s += between(R, FILED_STEP)) {
      w = 0.6 * w + 0.4 * R();                                   // the hand's depth: mean-reverting
      // straight between its ends; past them it runs out at FILED_TAPER: where it meets its neighbour, a kink, not a step
      const n = between(R, FILED_CUT), c = s + n / 2, depth = line(c) + most * w * w, slope = (R() - 0.5) * 2 * FILED_SLOPE;
      const reach = n / 2 + (depth + FILED_SLOPE * n / 2) / FILED_TAPER;
      each(c - reach, c + reach, (p) => depth + slope * Math.max(-n / 2, Math.min(n / 2, p - c)) - FILED_TAPER * Math.max(0, Math.abs(p - c) - n / 2));
    }
    for (let n = passes[k]; n > 0; n--) {
      const p0 = between(R, [4, len - 4]), way = R() < 0.5 ? -1 : 1, fade = between(R, FILED_FADE), edge = between(R, FILED_EDGE);
      const high = rough * between(R, FILED_PASS), base = a[Math.min(along - 1, (p0 * u) | 0)];
      each(p0 - fade, p0 + fade, (p) => { const x = (p - p0) * way; return base + high * (x < 0 ? 1 + x / edge : 1 - x / fade); });
    }
    if (k === ragged) {
      const n = between(R, FILED_TEETH), p0 = R() < 0.5 ? between(R, [1, 4]) : len - n - between(R, [1, 4]);
      const base = a[Math.max(0, Math.min(along - 1, (p0 * u) | 0))];
      each(p0, p0 + n, (p) => base + rough * 0.45 * smooth(4 * (p - p0) / n) * smooth(4 * (p0 + n - p) / n) * Math.max(0, 0.4 + noise1(sd + 1, p / 0.22)));
    }
    for (let i = 0; i < along; i++) a[i] = -roll(rough, a[i] + FILED_BURR * noise1(sd, (i + 0.5) / u / 0.015)) * u;   // negative: the opening grows outwards
    return a;
  };
  const radii = [0, 1, 2, 3].map(() => (FILED_RADIUS[0] + (FILED_RADIUS[1] - FILED_RADIUS[0]) * R()) * band);
  return { rect: roughRect(ML - band, MS - band, ML + L + band, MS + S + band, side(FH, 0), side(FH, 1), side(FW, 2), side(FW, 3), radii),
    ramp: rampPx(FILED_RAMP, u) };
}

// ---------- colours ----------

const GRAIN_TILE = 512;                // px, side of the grain tile: repeats too far apart to show in near-black
const GRAIN_CELLS = 320;               // clump lattice cells across the tile: 1.6 px clumps (a 12 MP scan's grain), wrapping seamlessly
const GRAIN_MASK = GRAIN_TILE - 1;
/** A tile of film grain (≈ [-1, 1]): the soft clump plus per-pixel noise, the scanner's look of the rebate's grain. */
function grainTile(sd) {
  const n = GRAIN_TILE, c = GRAIN_CELLS, t = new Float32Array(n * n);
  const lat = (i, j) => 2 * hash(sd, i % c, j % c) - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x * c / n, fy = y * c / n, i = fx | 0, j = fy | 0, a = smooth(fx - i), b = smooth(fy - j);
    const clump = (lat(i, j) * (1 - a) + lat(i + 1, j) * a) * (1 - b) + (lat(i, j + 1) * (1 - a) + lat(i + 1, j + 1) * a) * b;
    t[y * n + x] = 0.65 * clump + 0.35 * (2 * hash(sd + 1, x, y) - 1);
  }
  return t;
}

/**
 * The film's colours: the grain tile and the slow field of the film-space canvas (rebate unevenness), sampled every ~0.1 mm and interpolated: they vary over mm, a per-pixel evaluation would cost most of the frame
 * for nothing.
 */
function palette(seed, g, mono) {
  const sd = seed >>> 0, { u, FW, FH } = g;
  const step = Math.max(1, Math.round(0.1 * u)), nx = Math.ceil(FW / step) + 2, ny = Math.ceil(FH / step) + 2;
  const reb = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const xm = i * step / u, ym = j * step / u;
    // 4 mm and 1 mm patches
    reb[j * nx + i] = 1 + REBATE_UNEVEN * (0.7 * noise2(sd, xm / 4, ym / 4) + 0.3 * noise2(sd + 1, xm, ym));
  }
  return { seed: sd, tile: grainTile(sd + 3), reb, nx, step, mono,
    ...(mono ? MONO : { rebate: REBATE, print: AMBER, rim: RIM, fog: FOG }) };
}
/** The slow field `f` of palette `P` at film px (x, y). */
function slowAt(P, f, x, y) {
  const fx = x / P.step, fy = y / P.step, i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, k = j * P.nx + i, n = P.nx;
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + n] * (1 - a) + f[k + n + 1] * a) * b;
}
const grainAt = (P, cx, cy) => P.tile[(cy & GRAIN_MASK) * GRAIN_TILE + (cx & GRAIN_MASK)];
// chroma grain: the same tile read elsewhere, so independent of the mono grain at this pixel
const chromaAt = (P, cx, cy) => P.tile[((cy + 211) & GRAIN_MASK) * GRAIN_TILE + ((cx + 347) & GRAIN_MASK)];

/** The rebate's colour at film px (x, y) / canvas px (cx, cy) into `c` (floats, 0-255). */
function rebateInto(P, c, x, y, cx, cy) {
  const k = slowAt(P, P.reb, x, y) * (1 + REBATE_GRAIN * grainAt(P, cx, cy)), ch = P.mono ? 0 : 0.3 * REBATE_GRAIN * chromaAt(P, cx, cy), R = P.rebate;
  c[0] = R[0] * k * (1 + ch); c[1] = R[1] * k; c[2] = R[2] * k * (1 - ch);
}
/** The hole's colour (`hole`, the user's) with the scanner's own noise at canvas px (cx, cy), into `h`. */
function holeInto(P, hole, h, cx, cy) {
  const d = HOLE_NOISE * chromaAt(P, cx, cy);
  h[0] = hole[0] + d; h[1] = hole[1] + d; h[2] = hole[2] + d;
}
/** Mix `c` towards the hole's colour by `t`. */
function holeMix(F, c, t, cx, cy) {
  const h = F.h;
  holeInto(F.P, F.hole, h, cx, cy);
  c[0] += (h[0] - c[0]) * t; c[1] += (h[1] - c[1]) * t; c[2] += (h[2] - c[2]) * t;
}

function put(out, o, c, a) { out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255 * a; }

// ---------- edge print (intera) ----------

const arc = (cx, cy, rx, ry, a0, a1, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const PI = Math.PI;
const SIX = [[...arc(0.31, 0.5, 0.29, 0.5, -0.3 * PI, -PI, 8), [0.02, 0.69]], arc(0.31, 0.69, 0.29, 0.31, 0, 2 * PI, 20)];
// Glyph skeletons: polylines in a box 1 high (y down), `w` wide.
const GLYPHS = {
  '0': { w: 0.6, lines: [arc(0.3, 0.5, 0.3, 0.5, 0, 2 * PI, 24)] },
  '1': { w: 0.36, lines: [[[0.02, 0.22], [0.28, 0], [0.28, 1]]] },
  '2': { w: 0.6, lines: [[...arc(0.3, 0.29, 0.29, 0.29, -0.95 * PI, 0.2 * PI, 14), [0.02, 1], [0.6, 1]]] },
  '3': { w: 0.6, lines: [arc(0.3, 0.25, 0.27, 0.25, -0.9 * PI, 0.5 * PI, 12), arc(0.3, 0.75, 0.3, 0.25, -0.5 * PI, 0.9 * PI, 12)] },
  '4': { w: 0.62, lines: [[[0.46, 1], [0.46, 0], [0, 0.7], [0.62, 0.7]]] },
  '5': { w: 0.6, lines: [[[0.56, 0], [0.1, 0], [0.06, 0.46], ...arc(0.3, 0.68, 0.3, 0.32, -0.75 * PI, 0.85 * PI, 16)]] },
  '6': { w: 0.6, lines: SIX },
  '7': { w: 0.6, lines: [[[0, 0], [0.6, 0], [0.2, 1]]] },
  '8': { w: 0.6, lines: [arc(0.3, 0.255, 0.25, 0.245, 0, 2 * PI, 20), arc(0.3, 0.735, 0.3, 0.265, 0, 2 * PI, 20)] },
  '9': { w: 0.6, lines: SIX.map((l) => l.map(([x, y]) => [0.62 - x, 1 - y])) },
  'A': { w: 0.66, lines: [[[0, 1], [0.33, 0], [0.66, 1]], [[0.13, 0.64], [0.53, 0.64]]] },
  'C': { w: 0.62, lines: [arc(0.34, 0.5, 0.34, 0.5, -0.28 * PI, -1.72 * PI, 20)] },
  'D': { w: 0.62, lines: [[[0, 0], [0.24, 0], ...arc(0.24, 0.5, 0.38, 0.5, -0.5 * PI, 0.5 * PI, 14), [0, 1], [0, 0]]] },
  'E': { w: 0.52, lines: [[[0.52, 0], [0, 0], [0, 1], [0.52, 1]], [[0, 0.48], [0.44, 0.48]]] },
  'F': { w: 0.5, lines: [[[0.5, 0], [0, 0], [0, 1]], [[0, 0.48], [0.42, 0.48]]] },
  'G': { w: 0.66, lines: [[...arc(0.34, 0.5, 0.34, 0.5, -0.28 * PI, -1.8 * PI, 20), [0.66, 0.54], [0.4, 0.54]]] },
  'H': { w: 0.62, lines: [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.48], [0.62, 0.48]]] },
  'I': { w: 0.04, lines: [[[0.02, 0], [0.02, 1]]] },
  'J': { w: 0.46, lines: [[[0.46, 0], [0.46, 0.76], ...arc(0.23, 0.76, 0.23, 0.24, 0, PI, 10)]] },
  'K': { w: 0.6, lines: [[[0, 0], [0, 1]], [[0.58, 0], [0, 0.6]], [[0.2, 0.4], [0.6, 1]]] },
  'L': { w: 0.5, lines: [[[0, 0], [0, 1], [0.5, 1]]] },
  'M': { w: 0.76, lines: [[[0, 1], [0, 0], [0.38, 0.7], [0.76, 0], [0.76, 1]]] },
  'N': { w: 0.62, lines: [[[0, 1], [0, 0], [0.62, 1], [0.62, 0]]] },
  'O': { w: 0.72, lines: [arc(0.36, 0.5, 0.36, 0.5, 0, 2 * PI, 24)] },
  'P': { w: 0.56, lines: [[[0, 1], [0, 0], [0.3, 0], ...arc(0.3, 0.27, 0.26, 0.27, -0.5 * PI, 0.5 * PI, 10), [0, 0.54]]] },
  'R': { w: 0.58, lines: [[[0, 1], [0, 0], [0.3, 0], ...arc(0.3, 0.27, 0.26, 0.27, -0.5 * PI, 0.5 * PI, 10), [0, 0.54]], [[0.3, 0.54], [0.58, 1]]] },
  'S': { w: 0.58, lines: [[...arc(0.29, 0.25, 0.27, 0.25, -0.12 * PI, -1.5 * PI, 14), ...arc(0.29, 0.75, 0.29, 0.25, -0.5 * PI, 0.88 * PI, 14)]] },
  'T': { w: 0.6, lines: [[[0, 0], [0.6, 0]], [[0.3, 0], [0.3, 1]]] },
  'U': { w: 0.62, lines: [[[0, 0], [0, 0.69], ...arc(0.31, 0.69, 0.31, 0.31, PI, 0, 14), [0.62, 0]]] },
  'X': { w: 0.62, lines: [[[0, 0], [0.62, 1]], [[0.62, 0], [0, 1]]] },
  '-': { w: 0.34, lines: [[[0, 0.52], [0.34, 0.52]]] },
  ' ': { w: 0.2, lines: [] },
};
const TRACKING = 0.32;                 // gap between glyphs, in glyph heights (stroke included)

/** Distance (mm) from (x, y) to segment a-b. */
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, px = x - ax, py = y - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
  const ex = px - dx * t, ey = py - dy * t;
  return Math.sqrt(ex * ex + ey * ey);
}

/** A mark of the print: segments (flat [ax, ay, bx, by, ...], `half` mm to each side), a filled triangle or a filled `rect`, and its box in film px. */
function mark(g, gain, x0, y0, x1, y1, { segs = [], half = 0, tri = null, rect = null }) {
  const { u, ML, MS } = g, r = half + 5 * PRINT.glow;
  return { segs, half, tri, rect, gain, box: [ML + (x0 - r) * u, MS + (y0 - r) * u, ML + (x1 + r) * u, MS + (y1 + r) * u] };
}
/** One glyph `h` mm high, its left end at `x0` and its middle at `ym`. */
function placeGlyph(g, gl, x0, ym, h, gain) {
  const top = ym - h / 2, segs = [];
  for (const line of gl.lines) {
    const pts = line.map(([x, y]) => [x0 + x * h, top + y * h]);
    for (let i = 1; i < pts.length; i++) segs.push(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  }
  return mark(g, gain, x0, top, x0 + gl.w * h, top + h, { segs, half: PRINT.stroke * h / 2 });
}
const textWidth = (text, h) => ([...text].reduce((w, ch) => w + GLYPHS[ch].w + TRACKING, 0) - TRACKING) * h;

/** The bars of a DX edge code, [first module, modules] of the clock and of the data: the data 101010, the stock's number (7 + 4 bits), the frame's (6)
 * and its half (1), a 0, the parity, 0101. The stock's is made up from its name: we have no list of the true ones (unverified). */
function dxCode(name, no, half) {
  let id = 0;
  for (const ch of name) id = (id * 31 + ch.charCodeAt(0)) % 2047;
  const bits = (v, n) => v.toString(2).padStart(n, '0').slice(-n), body = `${bits(id >> 4, 7)}0${bits(id, 4)}${bits(no, 6)}${half}0`, runs = (t) => [...t.matchAll(/1+/g)].map((m) => [m.index, m[0].length]);
  const data = `101010${body}${[...body].filter((b) => b === '1').length % 2}0101`;
  return { clock: runs(`11111${'01'.repeat(11)}0111`), data: runs(data) };
}

/** The edge print's marks, PRINT_TEXT and the rest repeated every FRAME_PITCH (the frame's number +1 each; none before 0) wherever they show from `from`
 * to `to` mm along the picture's start. `edges`: the film's two edges, mm across from the picture's top. */
function edgePrint(R, g, edges, from, to, { no, name }) {
  const marks = [], y = (rail, inset) => edges[rail] + (rail ? -inset : inset), shows = (a, b) => b > from && a < to;
  for (let k = Math.floor((from - FRAME_PITCH) / FRAME_PITCH); k * FRAME_PITCH < to; k++) {
    const x0 = k * FRAME_PITCH, n = no + k;
    if (n < 0) continue;
    const even = () => 0.85 + 0.15 * R();   // the printing head's flicker: each word's strength, then each glyph's
    for (const { rail, at, end, text, inset, h } of PRINT_TEXT) {
      const label = text.replace('#', n).replace('@', name), w = textWidth(label, h), gain = even();
      let xm = x0 + at - (end ? w : 0);
      if (!shows(xm, xm + w)) continue;
      for (const ch of label) {
        // each glyph a touch off the line too
        marks.push(placeGlyph(g, GLYPHS[ch], xm, y(rail, inset) + (R() - 0.5) * 0.03, h, gain * (0.92 + 0.08 * R())));
        xm += (GLYPHS[ch].w + TRACKING) * h;
      }
    }
    const A = PRINT_ARROW, a = x0 + A.from, b = x0 + A.to, ya = y(A.rail, A.inset);
    if (shows(a, b)) {
      const gain = even(), neck = b - A.head;
      marks.push(mark(g, gain, a, ya, neck, ya, { segs: [a, ya, neck, ya], half: A.line / 2 }), mark(g, gain, neck, ya - A.half, b, ya + A.half, { tri: [neck, ya - A.half, b, ya, neck, ya + A.half], segs: [neck, ya - A.half, b, ya, b, ya, neck, ya + A.half, neck, ya + A.half, neck, ya - A.half] }));
    }
    const C = PRINT_CODE;
    for (const half of [0, 1]) {
      const c0 = x0 + C.at[half], code = dxCode(name, n, half), gain = C.gain * even();
      for (const track of ['clock', 'data']) for (const [i, len] of code[track]) {
        const bx = c0 + i * C.module, bw = len * C.module, ys = C[track].map((m) => y(C.rail, m)).sort((p, q) => p - q);
        if (shows(bx, bx + bw)) marks.push(mark(g, gain * (0.95 + 0.05 * R()), bx, ys[0], bx + bw, ys[1], { rect: [bx, ys[0], bx + bw, ys[1]] }));
      }
    }
  }
  return marks;
}

/** The print's strength (0..1) at film mm (xm, ym) inside the mark `G`'s box. */
function glyphInk(G, xm, ym) {
  let d = Infinity;
  const s = G.segs;
  for (let i = 0; i < s.length; i += 4) d = Math.min(d, segDist(xm, ym, s[i], s[i + 1], s[i + 2], s[i + 3]));
  if (G.rect) { const [x0, y0, x1, y1] = G.rect; d = Math.max(x0 - xm, xm - x1, y0 - ym, ym - y1); }
  else if (G.tri && inTriangle(G.tri, xm, ym)) d = -d;
  else d -= G.half;
  const core = smooth(0.5 - d / PRINT.ramp), glow = PRINT.halo * Math.exp(-Math.max(0, d) / PRINT.glow);
  return Math.min(1, core + glow) * G.gain;
}
function inTriangle(t, x, y) {
  const a = (t[2] - t[0]) * (y - t[1]) - (t[3] - t[1]) * (x - t[0]);
  const b = (t[4] - t[2]) * (y - t[3]) - (t[5] - t[3]) * (x - t[2]);
  const c = (t[0] - t[4]) * (y - t[5]) - (t[1] - t[5]) * (x - t[4]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}

// ---------- the strip (intera) ----------

/** The film strip's geometry: slit edges, the mask past its ends, holes, edge print. */
function strip(R, g, o) {
  const { u, ML, MS, L, S, FW } = g;
  // the film's slit edges: straight, a ±0.005 mm wander over ~6 mm
  const edge = () => { const e = (R() * 4294967296) >>> 0; return sampleEdge(FW, u, (s) => 0.005 * noise1(e, s / 6)); };
  const top = edge(), bot = edge();
  // the carrier's mask past the strip's ends: straight, a little skewed (±0.04 mm across the film)
  const skew0 = (R() - 0.5) * 0.08, skew1 = (R() - 0.5) * 0.08;
  const filmRamp = rampPx(FILM_EDGE_RAMP, u), maskRamp = rampPx(MASK_RAMP, u);
  const byCol = printColumns(edgePrint(R, g, [-RAIL, S / u + RAIL], -GAP, L / u + GAP, o), FW);
  // boxes where the film certainly covers (fin) or certainly does not (fout): most pixels skip the edges' maths
  const wob = (0.005 + Math.max(Math.abs(skew0), Math.abs(skew1))) * u + Math.max(filmRamp, maskRamp) + 1;
  const ex = GAP * u, ey = RAIL * u;
  return { top, bot, skew0, skew1, filmRamp, maskRamp, holes: punch(R, u, [-RAIL + PERF_EDGE, S / u + RAIL - PERF_EDGE], L / u, GAP), byCol, Lm: L / u, Sm: S / u,
    fin: [ML - ex + wob, MS - ey + wob, ML + L + ex - wob, MS + S + ey - wob],
    fout: [ML - ex - wob, MS - ey - wob, ML + L + ex + wob, MS + S + ey + wob],
    // the print lies between the film's edge and the holes: rows from their centres out
    printBand: [MS - (RAIL - PERF_EDGE) * u, MS + S + (RAIL - PERF_EDGE) * u] };
}

/** The glyphs whose box reaches each of `FW` film columns (most columns: none). */
function printColumns(glyphs, FW) {
  const byCol = Array.from({ length: FW }, () => null);
  for (const G of glyphs) for (let x = Math.max(0, G.box[0] | 0); x <= Math.min(FW - 1, G.box[2]); x++) (byCol[x] ||= []).push(G);
  return byCol;
}

/** The film's coverage at film px (x, y) = film mm (xm, ym) from the picture's corner. */
function filmCover(F, x, y, xm, ym) {
  const T = F.strip, fin = T.fin, fout = T.fout;
  if (x > fin[0] && x < fin[2] && y > fin[1] && y < fin[3]) return 1;
  if (x < fout[0] || x > fout[2] || y < fout[1] || y > fout[3]) return 0;
  const ix = x <= 0 ? 0 : x >= F.FW - 1 ? F.FW - 1 : x | 0, u = F.u;
  const side = Math.max(F.MS - RAIL * u + T.top[ix] - y, y - (F.MS + F.S + RAIL * u - T.bot[ix]));
  const t = (ym - T.Sm / 2) / T.Sm;
  const end = Math.max(-GAP + T.skew0 * t - xm, xm - (T.Lm + GAP + T.skew1 * t)) * u;
  return inside(side, T.filmRamp) * inside(end, T.maskRamp);
}

/** The two rows of holes, centred at `rows` mm across, for a film `Lm` mm long and `ends` more at each end (holes symmetric about its middle): each
 * one's own place, size, turn, corners, wear, and the light that came through it. */
function punch(R, u, rows, Lm, ends = 0) {
  const r = rng(R() * 4294967296), n = 2 * Math.ceil((Lm / 2 + ends) / PERF.pitch) + 2, off = (m) => (2 * r() - 1) * m, of = ([a, b], t = r()) => a + (b - a) * t;
  const row = (yc) => Array.from({ length: n }, (_, k) => {
    const turn = off(PERF_TURN), lit = r();
    return { x: Lm / 2 + (k - n / 2 + 0.5) * PERF.pitch + off(PERF_SHIFT), y: yc + off(PERF_SHIFT), a: (PERF.along + off(PERF_SIZE)) / 2, b: (PERF.across + off(PERF_SIZE)) / 2,
      cos: Math.cos(turn), sin: Math.sin(turn), radii: [of(PERF_ROUND), of(PERF_ROUND), of(PERF_ROUND), of(PERF_ROUND)], ramp: rampPx(of(PERF_RAMP, r() ** 2), u), seed: (r() * 4294967296) >>> 0,
      dent: r() < PERF_WORN ? PERF_DENT * r() : 0, side: r() < 0.5 ? -1 : 1, at: off(0.8),
      glow: of(FOG_HOLE, lit * lit), fall: of(FOG_HOLE_MM), lean: 2 * PI * r(), tongue: r() < FOG_TONGUE ? 0.15 + 0.4 * r() : 0, slant: off(0.45), wide: 0.5 + 0.9 * r(), long: 2.5 + 4 * r() };
  });
  return { rows: rows.map(row), mid: Lm / 2, n, u };
}
/** The hole of row `i` nearest to `xm` mm along, `d` places on (undefined past the last). */
const holeAt = (H, i, xm, d = 0) => H.rows[i][Math.floor((xm - H.mid) / PERF.pitch) + H.n / 2 + d];
/** Signed distance (mm, > 0 outside) from film mm (xm, ym) to the hole `h`, as punched. */
function holeDist(h, xm, ym) {
  const dx = xm - h.x, dy = ym - h.y, x = dx * h.cos + dy * h.sin, y = dy * h.cos - dx * h.sin, r = h.radii[(x < 0 ? 0 : 1) + (y < 0 ? 0 : 2)];
  const qx = Math.abs(x) - h.a + r, qy = Math.abs(y) - h.b + r, ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}
/** The same with the edge as it is: waved, burred, dented where a tooth pulled. */
function wornDist(h, xm, ym) {
  const d = holeDist(h, xm, ym);
  if (d > 0.3 || d < -0.3) return d;
  const s = (ym - h.y - h.at) / 0.6, dent = h.dent && (xm - h.x) * h.side > 0 ? h.dent * Math.exp(-s * s) : 0;
  return d - dent + PERF_WAVE * noise2(h.seed, xm / 0.9, ym / 0.9) + PERF_BURR * noise2(h.seed + 1, xm / 0.1, ym / 0.1);
}
/** The hole of row `i` at film mm (xm, ym): its coverage, and into `rim[0]` how much of its cut edge shows there. */
function holeCover(H, i, xm, ym, rim) {
  rim[0] = 0;
  const h = holeAt(H, i, xm);
  if (!h || Math.abs(ym - h.y) > PERF.across) return 0;
  const d = wornDist(h, xm, ym);
  if (d > 0.3) return 0;
  // lit from one side, and not evenly along it
  if (d > -0.1) rim[0] = PERF_RIM * Math.exp(-Math.abs(d) / PERF_RIM_MM) * Math.max(0, 0.5 + 0.5 * Math.sin(Math.atan2(ym - h.y, xm - h.x) + h.lean) + 0.5 * noise2(h.seed + 2, xm / 0.3, ym / 0.3));
  return inside(d * H.u, h.ramp);
}

/** The edge print's strength (0..1) at film px (x, y) = film mm (xm, ym), canvas px (cx, cy). */
function inkAt(F, x, y, xm, ym, cx, cy) {
  const near = F.strip.byCol[x | 0];
  if (!near) return 0;
  let t = 0;
  for (let i = 0; i < near.length; i++) {
    const G = near[i];
    if (y >= G.box[1] && y <= G.box[3]) t = 1 - (1 - t) * (1 - glyphInk(G, xm, ym));
  }
  if (!t) return 0;
  // uneven: patches of 0.25 mm and a fine 0.04 mm mottle, and the emulsion's grain
  const sd = F.P.seed;
  return Math.min(1, PRINT.peak * t * (0.84 + 0.12 * noise2(sd + 7, xm / 0.25, ym / 0.25) + 0.08 * noise2(sd + 8, xm / 0.04, ym / 0.04))
    * (1 + PRINT.grain * grainAt(F.P, cx, cy)));
}

// ---------- over the picture (perforata) ----------

/** perforata's geometry: the holes' rows, the print (between the film's edge and the holes, as on intera),
 * the leak's grid, the outer black's ramp. Film mm from the picture's corner: x along, y across (0..FILM_W). */
function sprockets(R, g, o) {
  const { u, L, S, FW } = g, Lm = L / u, Sm = S / u;
  const T = { Lm, Sm, edgeRamp: rampPx(FILM_EDGE_RAMP, u), seed: (R() * 4294967296) >>> 0,
    byCol: printColumns(edgePrint(R, g, [0, Sm], 0, Lm, o), FW), holes: punch(R, u, [PERF_EDGE, Sm - PERF_EDGE], Lm) };
  const nx = T.nx = Math.ceil(Lm / FOG_STEP) + 2, ny = Math.ceil(FOG_REACH / FOG_STEP) + 2;
  T.fog = [0, 1].map((i) => Float32Array.from({ length: nx * ny }, (_, k) => { const e = Math.floor(k / nx) * FOG_STEP; return leak(T, i, (k % nx) * FOG_STEP, i ? Sm - e : e, e); }));
  return T;
}
/** The light on the film (0..1) at film mm (xm, ym), `edge` mm in from the slit edge of row `i`: the edge's own glow, of a strength and a depth that
 * wander along it, what came through each hole around it, and here and there a tongue running on into the picture. */
function leak(T, i, xm, ym, edge) {
  const sd = T.seed + i * 101;
  const deep = RAIL * (FOG_DEEP[0] + (FOG_DEEP[1] - FOG_DEEP[0]) * (0.5 + 0.5 * noise1(sd + 1, xm / 7)));
  const e = Math.max(0, edge + FOG_CLOUD * noise2(sd + 2, xm / 3, ym / 3));
  let dark = 1 - Math.max(0, 0.42 + 0.5 * noise1(sd, xm / FOG_PATCH) + 0.2 * noise1(sd + 3, xm / 3.1)) * (1 - smooth(e / deep));
  for (let k = -1; k <= 1; k++) {   // the neighbours' too: it reaches past the middle between two holes
    const h = holeAt(T.holes, i, xm, k);
    if (!h) continue;
    const dx = xm - h.x, dy = ym - h.y, d = Math.max(0, holeDist(h, xm, ym));
    dark *= 1 - h.glow * Math.exp(-d / h.fall) * (0.62 + 0.38 * Math.sin(Math.atan2(dy, dx) + h.lean));
    if (h.tongue) {
      const inwards = edge - PERF_EDGE, w = h.wide * (1 + 0.12 * Math.max(0, inwards)), s = (dx - h.slant * inwards) / w;
      if (inwards > 0) dark *= 1 - h.tongue * Math.exp(-s * s - inwards / h.long) * smooth(inwards / PERF.across);
    }
  }
  return FOG_PEAK * (1 - dark) * (1 + 0.16 * noise2(sd + 4, xm / 0.7, ym / 0.7)) * (1 - smooth((edge - RAIL) / (FOG_REACH - RAIL)));
}
/** The same from its grid. */
function fogAt(T, i, xm, edge) {
  const f = T.fog[i], n = T.nx, x = xm / FOG_STEP, y = edge / FOG_STEP, a = x | 0, b = y | 0, k = b * n + a, s = x - a, t = y - b;
  return (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + n] * (1 - s) + f[k + n + 1] * s) * t;
}
/** The leak's colour at strength `t`, into `col`. */
function fogInto(P, col, t) {
  const [lo, mid, hi] = P.fog, a = smooth(t / 0.38), b = smooth((t - 0.38) / 0.5);
  for (let i = 0; i < 3; i++) { const m = lo[i] + (mid[i] - lo[i]) * a; col[i] = m + (hi[i] - m) * b; }
}
/** `c` (straight colour, alpha `a` = c[3]) with `col` laid over it at coverage `t`. */
function over(c, col, t) {
  if (t <= 0) return;
  const a = t + c[3] * (1 - t), k = c[3] * (1 - t);
  for (let i = 0; i < 3; i++) c[i] = (col[i] * t + c[i] * k) / a;
  c[3] = a;
}

function shadePerforata(F, x, y, cx, cy, out, o) {
  const T = F.strip, c = F.c, u = F.u, xm = x / u, ym = y / u;
  c[0] = c[1] = c[2] = c[3] = 0;
  const edge = Math.min(ym, T.Sm - ym);   // mm to the nearer slit edge
  const i = ym < T.Sm / 2 ? 0 : 1;
  if (edge < FOG_REACH) {
    const t = Math.min(1, fogAt(T, i, xm, edge) * (1 + FOG_GRAIN * grainAt(F.P, cx, cy)));
    if (t > 0) { fogInto(F.P, F.h, t); over(c, F.h, t); }
  }
  if (edge < PERF_EDGE) { const t = inkAt(F, x, y, xm, ym, cx, cy); if (t) over(c, F.P.print, t); }
  // the holes (the user's colour) and their cut edge, then past the film's edges and the frame's ends the scan's black (no film, no choice)
  const hole = edge < PERF_EDGE + PERF.across ? holeCover(T.holes, i, xm, ym, F.rim) : 0;
  if (hole > 0) { holeInto(F.P, F.hole, F.h, cx, cy); over(c, F.h, hole); }
  if (edge < PERF_EDGE + PERF.across && F.rim[0] > 0) over(c, F.P.rim, F.rim[0]);
  const rim = (Math.min(edge, xm, T.Lm - xm) - OUTER) * u;
  if (rim < T.edgeRamp) { holeInto(F.P, HOLE, F.h, cx, cy); over(c, F.h, inside(rim, T.edgeRamp)); }
  put(out, o, c, c[3]);
}

// ---------- styles ----------
// shade(F, x, y, cx, cy, out, o): the RGBA at film px (x, y), canvas px (cx, cy), into out[o..o+3].

function shadeNero(F, x, y, cx, cy, out, o) {
  rebateInto(F.P, F.c, x, y, cx, cy);
  put(out, o, F.c, 1 - pictureCover(F, x, y));
}

function shadeLimato(F, x, y, cx, cy, out, o) {
  rebateInto(F.P, F.c, x, y, cx, cy);
  // beyond the filed edge: transparent, the mat's; never within the picture's box (the film is there: the opening is wider)
  const inBox = x >= F.ML && y >= F.MS && x <= F.ML + F.L && y <= F.MS + F.S;
  const black = inBox ? 1 : inside(rectDist(F.filed.rect, x, y), F.filed.ramp);
  put(out, o, F.c, black * (1 - pictureCover(F, x, y)));
}

function shadeIntera(F, x, y, cx, cy, out, o) {
  const c = F.c, P = F.P, xm = (x - F.ML) / F.u, ym = (y - F.MS) / F.u, f = filmCover(F, x, y, xm, ym);
  if (f <= 0) { c[0] = c[1] = c[2] = 0; put(out, o, c, 0); return; }   // past the film: the mat's
  rebateInto(P, c, x, y, cx, cy);
  if (y < F.MS || y > F.MS + F.S) {
    const band = F.strip.printBand;
    if (y < band[0] || y > band[1]) {
      const t = inkAt(F, x, y, xm, ym, cx, cy);
      if (t) for (let k = 0; k < 3; k++) c[k] = 255 - (255 - c[k]) * (1 - t * P.print[k] / 255);   // screen: light added
    }
    const p = holeCover(F.strip.holes, ym < 0 ? 0 : 1, xm, ym, F.rim), e = F.rim[0];
    if (p > 0) holeMix(F, c, p, cx, cy);
    if (e > 0) for (let k = 0; k < 3; k++) c[k] += (P.rim[k] - c[k]) * e;
  }
  put(out, o, c, f * (1 - pictureCover(F, x, y)));
}

const SHADE = { nero: shadeNero, limato: shadeLimato, intera: shadeIntera, perforata: shadePerforata };

/** Everything a style draws from (style, seed, W, H, the options). The same fields for every style, so every scene has one shape. */
function buildScene(style, seed, W, H, { width, hole, mono, no, name }) {
  const g = layout(style, W, H, width), R = rng(seed), G = gate(R, g, style === 'limato');
  const opening = style === 'limato' ? filedOpening(R, g) : null;
  const P = palette(R() * 4294967296, g, mono);
  const T = style === 'intera' ? strip(R, g, { no, name }) : style === 'perforata' ? sprockets(R, g, { no, name }) : null;
  // perforata: the picture is untouched between the rails' fog and the ends' black
  const safe = style === 'perforata' ? [OUTER * g.u + T.edgeRamp + 1, FOG_REACH * g.u + 1, g.L - OUTER * g.u - T.edgeRamp - 1, g.S - FOG_REACH * g.u - 1] : G.safe;
  return { ...g, gate: G, safe, filed: opening, strip: T, P, hole, c: new Float64Array(4), h: new Float64Array(3), rim: new Float64Array(1) };
}

/** The frame's options (the user's, Cornice): Spessore of nero and limato (fraction of the long side; undefined: the style's default), the
 * holes' colour (sRGB 0-255), the frame's number. And the film's: mono, a silver one. */
export const FRAME_OPTS = { width: undefined, hole: HOLE, mono: false, no: 12, name: '' };
export const frameOptsKey = (o) => `${o.width}|${+o.mono}|${o.hole.join(',')}|${o.no}|${o.name}`;

let cached = null;                     // the last scene: an export draws the same frame strip after strip
function scene(style, seed, W, H, opts) {
  const key = `${style}|${seed >>> 0}|${W}x${H}|${frameOptsKey(opts)}`;
  if (cached?.key !== key) cached = { key, s: buildScene(style, seed >>> 0, W, H, opts) };
  return cached.s;
}

/**
 * Draw the frame into `out` (RGBA, w*h*4): the region (x0, y0, w, h) of the canvas (W + 2 mx) x (H + 2 my) that holds the
 * W x H picture at (mx, my) (frameMargins). Straight RGBA: the frame's colour, alpha its coverage (255 on the frame, 0 on
 * the picture away from the gate's edge, partial along it); the caller composites it over the picture.
 */
export function drawFrame(out, style, seed, W, H, x0, y0, w, h, opts = FRAME_OPTS) {
  const shade = SHADE[style];
  if (!shade) { out.fill(0, 0, w * h * 4); return; }
  const F = scene(style, seed, W, H, { ...FRAME_OPTS, ...opts }), { portrait, FH, safe } = F;
  // the picture's untouched box on the canvas: rows (a, b), columns (lo, hi) (portrait: film y, reversed, along a row)
  const a = portrait ? safe[0] : safe[1], b = portrait ? safe[2] : safe[3];
  const lo = portrait ? FH - safe[3] : safe[0], hi = portrait ? FH - safe[1] : safe[2];
  for (let y = 0; y < h; y++) {
    const cy = y0 + y, row = y * w * 4;
    let s0 = w, s1 = w;
    if (cy + 0.5 > a && cy + 0.5 < b) {
      s0 = Math.min(w, Math.max(0, Math.ceil(lo - 0.5) - x0));
      s1 = Math.min(w, Math.max(s0, Math.floor(hi - 0.5) - x0));
    }
    for (let x = 0; x < w; x++) {
      if (x === s0) { out.fill(0, row + 4 * s0, row + 4 * s1); x = s1; if (x >= w) break; }
      const cx = x0 + x;
      if (portrait) shade(F, cy + 0.5, FH - cx - 0.5, cx, cy, out, row + 4 * x);
      else shade(F, cx + 0.5, cy + 0.5, cx, cy, out, row + 4 * x);
    }
  }
}

/** The film frame over an RGB strip (rows y0.. of the export's canvas): its colour by its coverage (the whole border, the gate's
 * edge). From app.js (4.45). */
export function frameIntoStrip(strip, style, seed, w, h, mx, my, y0, rows, opts = FRAME_OPTS) {
  if (style === 'none') return;
  const W = w + 2 * mx, f = new Uint8ClampedArray(W * rows * 4);
  drawFrame(f, style, seed, w, h, 0, y0, W, rows, opts);
  for (let p = 0, j = 0; p < f.length; p += 4, j += 3) {
    const a = f[p + 3];
    if (!a) continue;
    const t = a / 255;
    strip[j] += (f[p] - strip[j]) * t; strip[j + 1] += (f[p + 1] - strip[j + 1]) * t; strip[j + 2] += (f[p + 2] - strip[j + 2]) * t;
  }
}
