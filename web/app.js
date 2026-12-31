import { sf, gpuErrors, gpuEvents, bootEngine, loadFilm, BASE_PARAMS, deepMerge, inputParams, decodeRGBA, turnRGBA, forEachStrip, extractLinear, jpegThumb, THUMB_PX } from './lib/common.js';
import { sleep, store, stripRows, PREVIEW_LONG_SIDE, PREVIEW_REDUCED, PREVIEW_KPX, FRAME_UM, DESK, NOISE_FLOOR_SIGMAS } from './lib/util.js';
import { drawHistogram as paintHistogram } from './lib/histogram.js';
import { initViewport, PAD_X, PAD_Y } from './lib/viewport.js';
import { initLoupe } from './lib/loupe.js';
import { initPicture } from './lib/picture.js';
import { MOTION, enter, leave, settle } from './lib/motion.js';
import { initPanel, PANEL_DEFAULT_VH } from './lib/panel.js';
import { initCropUI } from './lib/cropui.js';
import { initGridUI } from './lib/grids.js';
import { FORMAT, onThumbDoubleTap } from './lib/sliders.js';
import { JPEG_QUALITY_DEFAULT, jpegDistance, PROGRESSIVE_PIXEL_LIMIT, startEncoder, openEncoder, download } from './lib/encoder.js';
import { DISPLAY_GAIN_LUT } from './lib/color.js';
import { log, logText, prevLogText, setBusy, takeCrashMarker } from './lib/debuglog.js';
import { isPhone, readShot, withMetadata } from './lib/exif.js';
import { LENS_IDS, cropBase, cropMoved, lensBase, withBase } from './lib/phonelens.js';
import { foreignRaw, isRaw, loadRaw, uploadRaw, previewThumb, withRotation } from './lib/raw.js';
import { invertAnchors, invertUniform, invertCPU } from './lib/invert.js';
import { iccSegment } from './lib/icc.js';
import { addLeakCPU, leaksOf, leakUniform } from './lib/leak.js';
import { extractLens, lensGeometry, lensActive } from './lib/lens.js';
import { INPUT_WGSL, INPUT_WGSL_HT, WINDOW_AT, inputUniform, NR_Y_MIN } from './lib/lens-gpu.js';
import { LUMA, lightGains, sceneLight } from './lib/color.js';
import { igCanvas, fitInside } from './lib/igout.js';
import { dustField, borderFields, drawDustFramed, dustIntoStrip, releaseDustStrip } from './lib/dust.js';
import { AUTO_KEYS, AUTO_PX, scanAuto, tones } from './lib/scanauto.js';
import { FRAME_MOVIE, FRAME_STYLES, FRAME_OPTS, frameMargins, frameOptsKey, drawFrame, frameIntoStrip } from './lib/filmframe.js';
import { OUTPUT_WGSL, packParams, toSrgbCPU } from './lib/output.js';
import { frameMap, frameImage, cropPx, turnCrop, isFull, FULL } from './lib/tilt.js';
import { matMargins } from './lib/mat.js';
import { tiltRuler } from './lib/ruler.js';
import { hyperAreas, hyperToneMap, hyperYMin, hyperArray, hyperMaxLift, hyperGainCPU } from './lib/hypertone.js';
import { attachTips, tipText } from './lib/tips.js';
import { initUI2, lookOf, MAT_IDS } from './lib/ui2.js';
import { initPeek } from './lib/peek.js';
import { awake, developRoll } from './lib/roll.js';
import { CINE_BASE, GAUGES, STRIDE, WEAR_FULL, drawMarks, isMovie, leakAt, momentStep, wearOf } from './lib/cine.js';
import { initLibrary } from './lib/library.js';
import { initResume } from './lib/resume.js';
import { initRoll } from './lib/rollview.js';
import { gritOf } from './lib/grit.js';
import { frameCache, budgetBytes } from './lib/framecache.js';
import { FILMS, FILM_DEFAULT, filmCharacter, filmDir, filmGrain, filmLight, filmScatter, filmOf, choosesCine, paperOf, profileOf, readersOf, scannerFor, stockParams } from './lib/films.js';
import { HS_MAX, HS_T0, HS_T1, HS_UM, HYPER_THUMB_PX, LAB_D_EV, NARROWBAND, printKeys, slideKeys, LENS_BLUR_UM, SCANNER_OPTICS_UM, V4_AUTO, V4_FILM, V4_FRONTIER, V4_NEUTRAL_SIGMA, V4_NORITSU, V4_NORITSU_AUTO, frontierCmy, hyperLevel, labKeys, labModel } from './lib/look.js';

const EXPORT_TILE = 1024;         // export tile core size (px)
// Tile overlap (px): covers halation and the DIR core at 12 MP. The DIR tail (exponential, decay 200 um ≈ 23 px at 12 MP,
// widest Gaussian σ ≈ 64 px since 4.84) reaches further: the mass beyond 128 px is (1 + r/d)·e^(-r/d) ≈ 2.5 % of a 6 % tail,
// ~1e-3 of the coupler correction, ~1e-4 density at a seam (estimate, not measured), well under one 8-bit step.
const EXPORT_PAD = 128;
const MAX_EXPORT_PIXELS = 12.5e6; // keeps native 12 MP iPhone frames; 48 MP gets downscaled (20 MP crashed the grain exporter)
const IG_W = 1080, IG_H = 1440;    // Instagram canvas: 3:4, the profile grid's ratio since 2025 (the whole photo fits inside, mat around)
const IG_SUPER = 2;                // IG: the film is rendered at this × the posted size, then downscaled + output-sharpened (lib/igout.js)
const NO_AUTO = [0, 0, 0, 0];   // scanner AutoSetup result [d, c, m, y]: neutral
const BORDER_FRACTION = 0.01;     // mat (white, MAT_WHITE), fraction of the long side; normal export: thicker across the short side so the aspect is kept

const $ = (id) => document.getElementById(id);
const stage = $('stage'), view = $('view');
const ctx = view.getContext('2d', { colorSpace: 'display-p3' });

let gpu = false;
let engine = null;          // sf.Engine, kept while the stock and the input colour space stay (syncEngine)
let engineParams = '';      // JSON last given to `engine.update` (re-sending it is a no-op)
let engineFilm = '';        // the stock `engine` was built for
let engineP3 = false;       // and the photo's colour space
// The app (v4, eval/V4.md): what the photo impresses on the film, shown with a neutral inversion of the negative (lib/invert.js)
// or through a Frontier / Noritsu (Scanner tab). The earlier apps (?v3, ?v2) were removed in 5.2; their links open
// this one.
const QUERY = new URLSearchParams(location.search);
// UI 2 (lib/ui2.js): the default since 4.25 (user). ?ui1 or its menu (Interfaccia classica) switches to the classic UI and
// remembers it (a home-screen app keeps its own storage: also File > Nuova interfaccia, back), ?ui2 back.
if (QUERY.has('ui2')) store.set('fcf_ui2', null);
if (QUERY.has('ui1')) store.set('fcf_ui2', '0');
const UI2 = store.get('fcf_ui2') !== '0';
if (!UI2) document.body.classList.add('ui1');   // index.html: the classic panel shows (ui2.js marks its own)
let ui2 = null;   // its handle once started (end of this file)
let lib = null;   // Libreria (desktop, UI 2: lib/library.js), its handle once started
let resume = null;   // Riprendi (phone, UI 2: lib/resume.js), likewise
let roll = null;     // the phone's photos (UI 2: lib/rollview.js), likewise
const READY = 'Pronto. Scegli una foto o un video.';
let photo = null;           // { file, size: { w, h } of the full decode, preview, after, auto: scanner AutoSetup [d, c, m, y], rot: quarter turns clockwise, ... }
// The full-resolution decode of a JPEG / HEIC is not kept (24-48 MP = 96-195 MB for the photo's whole life): the export decodes
// the file again and closes it.
const decodeFull = (file, at = CINE_BASE.moment) => (isMovie(file) ? movies().then((m) => m.still(file, at, log)) : createImageBitmap(file));   // export only (rotate turns the preview's pixels); a video: its frame at `at`
let rendering = false, dirty = false, exporting = false, renderCount = 0, renderErrors = 0, enginePanicked = false;

// ---------- params ----------

/** The sliders' values: the ones on screen, or an edit state's (`v`: UI2_SNAPSHOT().v; `tilt` apart, as there). */
const uiOf = (at) => ({
  ev: +at('ev'),
  mshift: +at('mshift'), yshift: +at('yshift'), vibrance: +at('vibrance'), temp: +at('temp'),
  grain: +at('grain'), halation: +at('halation'), texture: +at('texture'), clarity: +at('clarity'), sharp: +at('sharp'),
  leak: +at('leak'), leakDraw: +at('leakDraw'),
  ca: +at('ca'), vignette: +at('vignette'), falloff: +at('falloff'), tilt: +at('tilt'), htHi: +at('htHi'), htLo: +at('htLo'), hypersharp: +at('hypersharp'),
  labD: +at('labD'), labGrad: +at('labGrad'), labHi: +at('labHi'), labLo: +at('labLo'), labSat: +at('labSat'), labBright: +at('labBright'),
  nbBright: +at('nbBright'),
});
const ui = () => uiOf((id) => $(id).value);
// CA slider is quadratic: realistic (subtle) amounts get most of the travel.
const lensOf = (u) => ({ ca: u.ca * u.ca, vignette: u.vignette, falloff: u.falloff });


/** All a render reads: the sliders, the crop, the stock, the scanner, the photo and what the scanner measured of it. The preview and the
 * loupe take it from the controls as they are at that render; an export takes one at its start and gives it to every tile (6.14: the
 * tiles read the crop, and Hyper Tone's map the exposure, from the controls, so what moved during an export changed the tiles still
 * to come). Below here nothing on a render's path reads a control, `film` or `scanner` itself. */
const shot = (u = ui(), crop = viewCrop()) => ({ u, crop, film, scanner, photo, auto: photo.auto, inv: photo.inv });

const baselineEv = (p = photo) => p?.preview.raw?.baseline ?? 0;
/** Scene exposure gain of the input pass: Esposizione plus the DNG baseline (physical, before the film). */
const sceneGain = ({ u, photo }) => 2 ** (u.ev + baselineEv(photo));

// Everything else is read at render time and goes through `engine.update`.
// The film model and the Frontier scanner are the engine's (the positive comes out of it);
// our input pass only conditions the light (display→scene, exposure, lens, Texture, Chiarezza, Nitidezza, Vividezza).
// Ritaglia (Trasforma; lib/tilt.js): the crop of the turned frame (fractions); while it is edited (classic UI: the Trasforma tab;
// UI 2: its Raddrizza and Ritaglia tools, ui2.js syncCrop) the whole frame renders and the crop is drawn over it, elsewhere the crop is the
// output frame.
const cropUI = initCropUI({ stage, rect: () => viewport.rect(), active: () => !!photo, aspect: () => photo.preview.w / photo.preview.h,
  onEdit: () => render(), onMove: () => histoSoon() });
initGridUI((id, turn) => cropUI.setGrid(id, turn));   // Griglia: the guide over the crop box (lib/grids.js)
const viewCrop = () => (cropUI.editing() ? FULL : cropUI.crop());
/** The output frame of a W×H source cropped to `c` (as rendered now): { ox, oy, w, h } (tilt.js cropPx). */
const outFrame = (W, H, c = viewCrop()) => cropPx(W, H, c);
// Output space: sRGB (the photos end on the web / Instagram). The engine renders Rec.2020 and the output pass maps it softly into
// sRGB (output.js GAMUT).
const OUT_SPACE = 'srgb';

// `region` {x0, y0, fw, fh, W, H}: the rendered region's origin in the frame, the size the engine's grain pitch is
// relative to (fw, fh: the tile's own size in an export, see exportFull), and the whole frame's size (W, H), in px. The grain
// is a hash of the frame position, so every tile of an export gets the same grain as the whole frame.
/** The render's top-left and the WHOLE frame's size (Hyper Tone's map spans the frame; Hyper Sharpness' pitch is the frame's). */
const wholeFrame = ({ photo, crop }, region) => {
  const o = outFrame(photo.preview.w, photo.preview.h, crop);
  return { origin_px: region ? [region.x0, region.y0] : [0, 0], frame_px: region ? [region.W, region.H] : [o.w, o.h] };
};
function renderParams(s, { noGrain = false, region = null } = {}) {
  const { u, film, scanner, photo, auto } = s;
  return {
    settings: { lut_resolution: region?.lowTable ? SCAN_TABLE_LOW : SCAN_TABLE },   // always sent: the engine merges updates
    camera: { auto_exposure: false, film_format_mm: photo.phone?.mm ?? FRAME_UM / 1000, lens_blur_um: LENS_BLUR_UM },
    // Rec.2020, where the film's colours fit, with the engine's own gamut compression off (it squeezed saturated reds / oranges /
    // yellows by ~20%, measured): the output pass takes them into sRGB (output.js GAMUT).
    io: { output_color_space: 'ITU-R BT.2020', output_gamut_compress: NO_GAMUT, scan_film: true },
    // The engine's scanner unsharp mask works in pixels (0.7 px: crisper at
    // preview size than on a 12 MP export) and inflated pixel-level detail
    // ×1.3–1.6 (measured): a phone's crunch, not film. Texture comes from the
    // film-adjacency clarity in the input pass instead (lens-gpu.js), in µm.
    // v4 Scanner 'Nessuno': no scanner look, the engine returns the negative read in three narrow bands (engine narrowband.rs:
    // the bands of the real Gold 200 reference scans, eval/V4.md), inverted in the output pass (lib/invert.js).
    // optics_um: the machine's own softness, on image and grain alike (look.js).
    scanner: neutralScan(scanner) ? { model: 'narrowband', narrowband: NARROWBAND, optics_um: SCANNER_OPTICS_UM.none, unsharp_mask: [0, 0] }
    // a movie negative's print or a slide, projected (engine projection.rs): a positive already, as the labs'
    : scanner === 'print' || scanner === 'slide' ? { model: 'projection', projection: scanner === 'slide' ? slideKeys(u) : printKeys(u, auto), unsharp_mask: [0, 0] } : {
      model: 'frontier', optics_um: SCANNER_OPTICS_UM[scanner], black_correction: false, white_correction: false,
      // always sent: the engine merges updates; the Noritsu has none (they are the Frontier's)
      ...(scanner === 'noritsu' ? { unsharp_mask: [0, 0] }
        : hyperSharp(s, region)),
      frontier: {
        cmy: frontierCmy(u),
        ...labKeys(u),
        auto,
        model: { ...labModel(u, scanner === 'noritsu' ? V4_NORITSU : V4_FRONTIER),
                 auto: { neutral_sigma: V4_NEUTRAL_SIGMA, ...(scanner === 'noritsu' ? V4_NORITSU_AUTO : V4_AUTO) } },
      },
    },
    film_render: {
      // The engine's grain (a pure function of seed + frame position, eval/grain/README.md): the stock's own crystals and dye clouds
      // (films.js `grain`), as they are at Grana's default (V4_FILM); the slider only scales the amount.
      grain: {
        active: !noGrain && u.grain > 0, ...filmGrain(film),
        amount: u.grain / V4_FILM.grain, seed: photo.grainSeed,
        ...(region ? { origin_px: [region.x0, region.y0], frame_px: [region.fw, region.fh] } : wholeFrame(s, null)),
      },
      // v2-calib: strength comes from the profile's antihalation; halation_amount is a multiplier on it (Halation slider).
      // The emulsion's spread is the film's own sharpness (films.js `scatter`): there with the slider at 0 too.
      halation: { active: true, halation_amount: u.halation, ...filmScatter(film) },
      dir_couplers: filmDir(film),
      character: filmCharacter(film, scanner),   // the negative's own rendering, plus the lab scanner's part (lib/films.js)
    },
  };
}

function renderParamsJson(s, noGrain = false, tileMm = 0, region = null, filmCache = !tileMm) {
  const p = renderParams(s, { noGrain, region });
  p.io.film_cache = filmCache;   // a preview (full or reduced): the engine may keep its developed film; an export tile not
  return JSON.stringify(tileMm ? deepMerge(p, { camera: { film_format_mm: tileMm } }) : p);
}

/** The engine set up for the shot `s` (kept from photo to photo; built again for another stock or input
 * colour space, fixed at construction), updated with the render params; the parse / merge / rebuild is skipped when they did not change (most sliders are ours: exposure, lens,
 * grain, texture). Calibration inputs (camera EV, enlarger filters, ... see spektrafilm-wasm Engine.update) are ignored by
 * update: none of ours change after the build. */
// The engine's output gamut compression stays off (renderParams). Also at construction: the engine would otherwise build its
// default compressor's table first (~0.55 s of desktop wasm, once per session), which the first update then drops.
const NO_GAMUT = { algorithm: 'off' };
/** Give the engine up (the next syncEngine builds a new one). After a panic it is still borrowed and free() throws:
 * it is left where it is, a reload clears it. */
function dropEngine() {
  if (!enginePanicked) engine?.free();
  engine = null;
}
function syncEngine(s, { noGrain = false, tileMm = 0, region = null, filmCache = !tileMm } = {}) {
  // another stock chosen while a photo loaded (setFilm leaves the loading photo's engine to it): its own engine
  // and one for a photo of another colour space (a roll's thumbnails, developThumb)
  if (engine && (engineFilm !== s.film || engineP3 !== !!s.photo.preview.p3)) dropEngine();
  if (!engine) {
    engine = new sf.Engine(profileOf(s.film), paperOf(s.film), JSON.stringify(deepMerge(BASE_PARAMS, inputParams(s.photo.preview.p3), stockParams(s.film),
      { io: { output_gamut_compress: NO_GAMUT } })));
    engineParams = ''; engineFilm = s.film; engineP3 = !!s.photo.preview.p3;
  }
  const json = renderParamsJson(s, noGrain, tileMm, region, filmCache);
  if (json !== engineParams) { engine.update(json); engineParams = json; }
  return engine;
}

/** For the log: the GPU memory the engine holds and has freed (sf.gpu_memory), so the next tab killed for memory shows it. */
const gpuMemory = () => (gpu ? ` · ${sf.gpu_memory()}` : '');

// The engine's photo frames (5.5): the preview, a texture, and the full-resolution frame of the loupe's tiles and the export
// (fullFrame), kept side by side: a tile does not replace the preview's upload.
const PREVIEW_SLOT = 0, FULL_SLOT = 1;
/** A GPU frame slot as raw.js loadRaw / uploadRaw fill it (half-float). `live()`: false once the slot was given up
 * (dropFullFrame) while a decode still streams into it: its next strip throws, which ends that decode. */
const frameSlot = (slot, live = () => true) => ({
  alloc_frame_f16: (w, h) => { if (!live()) throw SUPERSEDED; sf.alloc_frame_f16(slot, w, h); },
  set_frame_rows_f16: (a, y0) => { if (!live()) throw SUPERSEDED; sf.set_frame_rows_f16(slot, a, y0); },
});
const previewSlot = frameSlot(PREVIEW_SLOT);
// The frame goes to the GPU a strip at a time: the wasm heap (which never
// shrinks) only ever holds one strip, not the whole frame.
function uploadFrame(data, w, h) {
  sf.alloc_frame(PREVIEW_SLOT, w, h);
  for (let y = 0, n = stripRows(w); y < h; y += n) {
    const rows = Math.min(h, y + n) - y;
    sf.set_frame_rows(PREVIEW_SLOT, data.subarray(y * w * 4, (y + rows) * w * 4), y);
  }
}

// ---------- lens & input ----------
// Applied to the light reaching the film (engine input), in frame coordinates.
// GPU: the whole input stage (lens, display→scene, exposure, matrix) runs inside the engine's
// chain from the frame texture (sf.set_frame), see lens-gpu.js. CPU fallback
// below (no WebGPU): float input built here, float output converted here.

/** The preview `pv`'s frame in the preview's slot, unless it is the one there: a roll's thumbnails (developThumb) pass through the same slot, and
 * the photo on screen goes back into it at its next render. */
let inSlot = null;
function bindPreview(pv) {
  if (!gpu || inSlot === pv) return;
  inSlot = null;   // a failed upload leaves neither
  if (pv.raw) uploadRaw(previewSlot, pv.raw); else uploadFrame(pv.data, pv.w, pv.h);
  inSlot = pv;
}

/** The sensor noise floor of `frame` (the preview `pv`'s or an export's decode of its photo) at its pixel pitch, [luminance, R, G,
 * B] (noiseAt). Zeros: a JPEG. */
function frameNoise(frame, pv) {
  return frame.raw ? noiseAt(pv, Math.max(frame.w, frame.h)) : [0, 0, 0, 0];
}
/** A photo's noise floor (dng.js noiseFloor, of its preview decode `pv`) for an image of it `longSide` px long: x the pitch ratio
 * (white noise: sigma per pixel ~ 1 / the pixel's side). Zeros: a JPEG, an ORF, a DNG without a NoiseProfile (the noise-aware
 * parts then do what they did before). */
function noiseAt(pv, longSide) {
  const nz = pv.raw?.noise;
  return nz ? nz.map((v) => v * longSide / Math.max(pv.w, pv.h)) : [0, 0, 0, 0];
}

/** The photo's own noise (grit.js, of its preview `pv`) for `frame`: with the pitch, as noiseAt. */
function frameGrit(frame, pv) {
  pv.grit ??= gritOf(pv);
  return pv.grit * Math.max(frame.w, frame.h) / Math.max(pv.w, pv.h);
}

/** 8-bit render of the shot `s`: a region (x0, y0, w, h: in the output frame, outFrame) of `frame` into `target` (RGBA, w×h×4 bytes). */
async function renderRegion(frame, x0, y0, w, h, target, s, g = gpu ? gpuInput(frame, x0, y0, w, h, s) : null) {
  const { u, crop: c } = s, lens = lensOf(u), expo = sceneGain(s), o = outFrame(frame.w, frame.h, c), at0 = DISPLAY_GAIN_LUT.length;
  if (gpu) {
    if (frame.slot === FULL_SLOT) sf.use_full_window(...g.uniform.subarray(WINDOW_AT, WINDOW_AT + 3)); else { bindPreview(s.photo.preview); sf.use_frame(); }
    return engine.process_frame(g.wgsl, g.uniform, g.arr, w, h, OUTPUT_WGSL, packParams(invUniform(s)), target);
  }
  const map = frameMap(frame.w, frame.h, u.tilt, c);   // Raddrizza / Ritaglia (tilt.js); null when neither
  const rgb = lensActive(lens) || map
    ? extractLens(frame.data, frame.w, frame.h, frame.p3, x0, y0, w, h, expo, lensGeometry(o.w, o.h, lens), map)
    : extractLinear(frame.data, frame.w, frame.p3, x0, y0, w, h, expo, true);
  applyMatrix(rgb, lightOf(s, frame.p3 ? 'rec2020' : 'srgb'));   // the scene's light (the GPU: the input pass's l0..l2)
  const ip = inputPass(s);
  if (ip.ht) {   // Hyper Tone: the map's light part on the scene (hypertone.js hyperGainCPU, as the GPU pass)
    const g = new Float32Array(3), L = LUMA[frame.raw || frame.p3 ? 'rec2020' : 'srgb'], nf = Math.max(NOISE_FLOOR_SIGMAS * frameNoise(frame, s.photo.preview)[0], NR_Y_MIN);   // as the GPU pass
    for (let y = 0, j = 0; y < h; y++) {
      for (let x = 0; x < w; x++, j += 3) {
        hyperGainCPU(ip.arr, at0, x0 + x, y0 + y, o.w, o.h, L[0] * rgb[j] + L[1] * rgb[j + 1] + L[2] * rgb[j + 2] + nf, g);
        rgb[j] *= g[0]; rgb[j + 1] *= g[1]; rgb[j + 2] *= g[2];
      }
    }
  }
  addLeakCPU(rgb, x0, y0, w, h, leakOf(s, frame));
  const out = engine.process(rgb, w, h), d32 = new Uint32Array(target.buffer, target.byteOffset, w * h);
  const px = new Float32Array(3), inv = invUniform(s);
  for (let p = 0, j = 0; p < w * h; p++, j += 3) {
    px[0] = out[j]; px[1] = out[j + 1]; px[2] = out[j + 2];
    if (inv) invertCPU(px, inv);   // v4: negative -> positive, as the GPU output pass
    toSrgbCPU(px, !!inv);   // Rec.2020 → sRGB, as the GPU output pass (compressed: the inversion's colours)
    d32[p] = (q8(px[0]) | (q8(px[1]) << 8) | (q8(px[2]) << 16) | 0xff000000) >>> 0;
  }
}
/** The photo's leaks (leak.js), on the output frame as the lens: its own seed, so a look copied to a roll does not leak the same way twice. */
function leakOf({ u, crop, photo }, frame) {
  const o = outFrame(frame.w, frame.h, crop);
  return leakUniform(leaksOf(photo.leakSeed ?? photo.grainSeed, u.leakDraw), u.leak, o.w, o.h, photo.rot, !(frame.raw || frame.p3));
}
/** The GPU input pass of a render of that region of `frame`: its WGSL, uniform and storage array. `frame` is sampled through
 * normalised coordinates, so a frame smaller than the uploaded one (the reduced preview, render) reads the texture scaled. The
 * full-resolution frame (FULL_SLOT) is read through a window around the tile (lens-gpu.js sourceWindow). */
function gpuInput(frame, x0, y0, w, h, s) {
  const { u, crop, photo } = s, space = frame.raw ? 'rec2020' : frame.p3 ? 'p3' : 'srgb', light = lightOf(s, space === 'srgb' ? 'srgb' : 'rec2020');
  const ip = inputPass(s), tile = frame.slot === FULL_SLOT ? { span: EXPORT_TILE + 2 * EXPORT_PAD, lift: ip.lift ?? 0 } : null;
  return { wgsl: ip.wgsl, arr: ip.arr, uniform: inputUniform(frame.w, frame.h, space, x0, y0, w, h, 1, lensOf(u), sceneGain(s), u.clarity, u.texture, light, u.sharp, u.vibrance / 100, u.tilt, crop, frameNoise(frame, photo.preview), tile ? frame : photo.preview, tile, frameGrit(frame, photo.preview), leakOf(s, frame)) };
}
/** A fresh copy of the shot's scene-linear thumb at `longSide`: the raw's own (decoded with it, raw.js previewThumb) under its
 * light (what the film is exposed to, so what the meter, the lab's AutoSetup and Hyper Tone read), or the JPEG preview's. */
function thumbOf({ film, photo: { preview } }, longSide = THUMB_PX, mean = false) {
  if (!preview.raw) return jpegThumb(preview, longSide);
  const t = previewThumb(preview.raw, longSide, mean);
  if (preview.raw.light) applyMatrix(t.rgb, sceneLight(preview.raw.light, filmLight(film)));
  return t;
}
/** The scene's light (scene stage) as a 3x3 in the engine input space `space` ('rec2020' | 'srgb'): a raw's as-shot light
 * (color.js sceneLight; a JPEG carries none), then Temperatura (lightGains), the user's change of it. */
function lightOf({ u, film, photo }, space) {
  const L = photo.preview.raw?.light ? sceneLight(photo.preview.raw.light, filmLight(film)) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const g = lightGains(u.temp, space);
  return L.map((r, i) => r.map((v) => v * g[i]));
}
/** `rgb` (interleaved) through the 3x3 `m` (rows), in place; the identity leaves it untouched. */
function applyMatrix(rgb, m) {
  if (m.every((r, i) => r.every((v, j) => v === (i === j ? 1 : 0)))) return;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
    for (let k = 0; k < 3; k++) rgb[i + k] = m[k][0] * r + m[k][1] * g + m[k][2] * b;
  }
}

/** The input pass of this render: its WGSL and storage array (DISPLAY_GAIN_LUT, then Hyper Tone's header and map when it is on:
 * Frontier, hypertone.js); else the plain pass. */
function inputPass(s) {
  if (htOn(s)) { const { arr, lift } = hyperPass(s); return { wgsl: INPUT_WGSL_HT, arr, lift, ht: true }; }
  return { wgsl: INPUT_WGSL, arr: DISPLAY_GAIN_LUT };
}
const q8 = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));

// ---------- auto ----------
// Auto = the engine's own exposure metering on a thumb of the photo (Esposizione), then the
// scanner's AutoSetup on that thumb as the film will see it (frontier.auto).
// Auto exposure = engine meter on the thumb, clamped to the Esposizione slider range. AutoSetup is a function of the exposure it
// ran at (and the stock, the scanner): cached per photo, never touches the sliders.

// The camera's limit (5.4): a film camera can always give the film less light than its meter asks (faster shutter, smaller
// aperture), but not more than the photo's own shot could get: its shutter time, or HANDHELD_T if that is slower, and its aperture, or
// OPEN_N if that is wider. On film at the stock's box speed that light is the raw's x film ISO / phone ISO x the longer time x the wider aperture; RAW_GREY_EV turns
// the raw's level into the film's: Auto's gain over the raw (exposure + baseline) when the phone's own meter is right, the median
// over the daylight DNGs of the check set (EV100 >= 9.5, 18 frames: -1.9..+2.9, median +0.6; the spread is where the iPhone's
// meter and the engine's centre-weighted one disagree). Daylight: the limit is 1.5-4 EV over Auto (ISO 32-64 vs 200), Auto wins.
// Night: Auto metered a black sky to grey (IDG_20261217_175000_839, ISO 640 1/59 s: Auto +2.8, the sky blue-grey, where real Gold
// at night has it black and its lit subjects bright, eval/frontier_cp Night). An Esposizione sweep of that frame on Frontier:
// -1.3 best (dark sky, full spire), -2 / -2.6 a dim facade, -0.7 and up the sky turns blue. HANDHELD_T 1/30 s, the usual slowest
// hand-held speed of a 35 mm compact (a choice), gives it -1.6; at the phone's own 1/59 s -2.6 (its ProRAW merges several frames,
// so its EXIF time understates the light: unverified). The frame's own statistics cannot tell this night from day (its top 2 %
// would sit at grey; on daylight DNGs +1..+4 EV over it): the light level the EXIF gives can. JPEGs, no EXIF: Auto alone.
// OPEN_N (7.18) f/2.8, the usual widest aperture of a 35 mm compact or zoom (a choice): a DSLR's shot at f/7.1 1/80 s ISO 1600 in a wood's shade gave Ultramax 400
// 2 EV less than the meter asked, and the scanners pulled a thin negative up: magenta rocks. Phones are at f/2.8 or wider already: nothing moves there.
const RAW_GREY_EV = 0.6, HANDHELD_T = 1 / 30, OPEN_N = 2.8;
// A slide's slow film goes on a tripod, and thin light is lost on it (nobody prints it up): it is given at least what an ISO 200 film gets in hand, the speed the
// night frame above was judged at. A choice: at its own 64 Kodachrome would lose 1.6 EV more, a sunset (EV100 7.7) 0.7 under the meter.
const TRIPOD_ISO = 200;
const DIM_EV100 = 9;   // under this much light the dark is the scene's (night, sunset 7.7), over it (10.1 and up) a fault of the light. Between nine sample shots; a choice
/** The light photo `p` was shot in, EV at ISO 100, from its EXIF (a JPEG's or HEIC's too, 6.28: only for this, its Esposizione is the phone's);
 * Infinity without. */
const sceneEv100 = async (p) => { const x = p.preview.raw ? p.preview.raw.shot : (p.shot ??= readShot(p.file), await p.shot); return x?.n ? Math.log2(x.n * x.n / x.t * 100 / x.iso) : Infinity; };
/** The Esposizione the photo's shot allows an ISO 1 film (see above; each stock's ISO is on top: autoEvOn), or Infinity without its EXIF. */
function cameraRoom(photo) {
  const s = photo.preview.raw?.shot;
  if (!s) return Infinity;
  const wider = s.n > OPEN_N ? (s.n / OPEN_N) ** 2 : 1;   // (a lens that tells no aperture: as it is)
  return Math.log2(1 / s.iso * Math.max(s.t, HANDHELD_T) / s.t * wider) + RAW_GREY_EV - baselineEv(photo);
}

/** Auto's Esposizione on stock `id`: what the meter asks, down to what the camera gives (cameraRoom) and to the slider's end. `m`: { meterEv, room }, as autoSetup measured them:
 * neither is the stock's, so a photo's Auto follows it to another film without measuring again (8.16: it kept the first one's; in thin light a stop and more from Portra 800
 * to Ektar). Undefined before it is measured. */
function autoEvOn(id, { meterEv, room }) {
  if (meterEv === undefined) return undefined;
  const { iso, slide } = filmOf(id);
  return Math.max(+$('ev').min, Math.min(meterEv, Math.round((room + Math.log2(slide ? Math.max(iso, TRIPOD_ISO) : iso)) * 10) / 10));
}
/** Esposizione `ev` of a photo measured as `m` (autoEvOn), taken from stock `from` to stock `to`: as far from Auto as it was. */
const evOnFilm = (ev, from, to, m) => { const a = autoEvOn(from, m), b = autoEvOn(to, m); return a === b ? ev : clampEv(+ev + b - a); };

/** Auto's exposure and the scanner's AutoSetup of the shot `s`'s photo (`evIn`: at that exposure). */
function autoSetup(evIn = null, s = shot()) {
  const { photo } = s, eng = syncEngine(s);   // a fresh engine has the library defaults (camera auto-exposure on, no scanner model)
  const { rgb, w, h } = thumbOf(s);
  const scale = (k) => { for (let i = 0; i < rgb.length; i++) rgb[i] *= k; };
  scale(2 ** baselineEv(photo));
  // Auto keeps its own -2..+2.5 range (the slider's before v3.33, when it became -3..+3): a wider slider must not change what Auto picks.
  const meterEv = evIn !== null ? evIn : Math.max(AUTO_EV_MIN, Math.min(AUTO_EV_MAX, Math.round(eng.auto_exposure_ev(rgb.slice(), w, h) * 10) / 10));
  const room = cameraRoom(photo), ev = evIn ?? autoEvOn(s.film, { meterEv, room });
  if (!labScan(s.scanner)) return { ev, meterEv, room, auto: null };   // no scanner AutoSetup: the neutral inversion and the print have their own anchors (v4Anchors, printLights)
  scale(2 ** ev);
  // Engine.frontier_auto_setup takes linear RGBA f32 (w*h*4), not RGB.
  const rgba = new Float32Array(w * h * 4);
  for (let i = 0, j = 0; i < w * h * 3; i += 3, j += 4) { rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 1; }
  const auto = Array.from(eng.frontier_auto_setup(rgba, w, h));
  return { ev, meterEv, room, auto };
}

function hyperSharp(s, region) {
  const { u } = s;
  if (!(u.hypersharp > 0)) return { unsharp_mask: [0, 0] };
  const [W, H] = wholeFrame(s, region).frame_px, kpx = Math.max(W, H) / FRAME_UM, gate = Math.max(kpx / PREVIEW_KPX, 0.5);
  return { unsharp_mask: [HS_UM * kpx, u.hypersharp * HS_MAX], unsharp_threshold: [HS_T0 * gate, HS_T1 * gate] };
}

const htOn = ({ u, scanner }) => scanner === 'frontier' && (u.htHi > 0 || u.htLo > 0);
/** photo.hyper: the Hyper Tone map of the output frame (lib/hypertone.js): built from the thumb at HYPER_THUMB_PX once per photo
 * and scanner density (photo.hyperBase, whose `areas` are the costly part), then turned and cropped like the render, a cheap
 * resample of the smooth map, so a Raddrizza drag or a crop does not rebuild it. */
function syncHyperMap(s) {
  const { u, crop, photo, auto } = s;
  // The thumb as the scanner renders it, as on the machine (Hypertone dodges the scanned image): Auto's exposure + baseline (v4 has
  // no exposure slider) and the AutoSetup's density key (EV). Without the key a dark backlit frame that AutoSetup lifts by 2 EV
  // left its sky outside the map's dead zone: Hyper Tone luci 5 did nothing while the sky lost its blue (sunset, measured).
  // Not the operator's Densità (4.69, user: "effetto molla"): with it the map followed the slider and undid part of each step
  // (a darker print, lights less recovered, brighter again), shown when the slider rested; Densità now acts on top of the map.
  const gain = 2 ** (u.ev + baselineEv(photo) + (auto?.[0] ?? 0));
  if (photo.hyperBase?.gain !== gain) {
    const { preview } = photo, noise = noiseAt(preview, Math.min(HYPER_THUMB_PX, Math.max(preview.w, preview.h)))[0], yMin = hyperYMin(gain, noise);
    let areas = photo.hyperBase?.areas;
    if (areas?.yMin !== yMin) {
      const { rgb, w, h } = thumbOf(s, HYPER_THUMB_PX, true);   // a raw's mean thumb (raw.js rawMeanThumb)
      areas = hyperAreas(rgb, w, h, LUMA[preview.raw || preview.p3 ? 'rec2020' : 'srgb'], yMin, noise);   // a P3 JPEG's thumb is Rec.2020 (extractLinear)
    }
    photo.hyperBase = { ...hyperToneMap(areas, gain), gain, areas: noise > 0 ? areas : null };   // without a noise floor every gain has its own
    log(`hyper tone map ${photo.hyperBase.w}x${photo.hyperBase.h}`);
  }
  // the map spans the output frame as rendered (turned and cropped like it: the input pass samples it in output-frame px)
  const b = photo.hyperBase, key = `${u.tilt}|${JSON.stringify(crop)}`;
  if (photo.hyper?.base !== b || photo.hyper.key !== key) {
    const { data: map, w, h } = frameImage(b.map, b.w, b.h, 2, u.tilt, crop);   // (move, base) per pixel
    photo.hyper = { map, w, h, base: b, key };
  }
}
/** The Hyper Tone pass's storage array (hypertone.js hyperArray) and its largest lift, kept while the map and the levels stay (a slider elsewhere
 * re-renders without rebuilding the ~1 MB array). */
function hyperPass(s) {
  syncHyperMap(s);
  const { u, photo } = s;
  const kHi = hyperLevel(u.htHi), kLo = hyperLevel(u.htLo), c = photo.hyperArr;
  if (c?.hyper !== photo.hyper || c.kHi !== kHi || c.kLo !== kLo) photo.hyperArr = { hyper: photo.hyper, kHi, kLo, arr: hyperArray(DISPLAY_GAIN_LUT, photo.hyper, kHi, kLo), lift: hyperMaxLift(photo.hyper, kLo) };
  return photo.hyperArr;
}

// Nessuno's mid grey (what lands on display mid grey, invert.js): a level of the scene's light set by the exposure, not by the
// frame. Until 4.39 it was the frame's median density: a low-key frame, a room in shade with the sun on a face
// (IDG_20261108_155937_321, ~7 stops), had its room lifted to mid grey (median L* 49, the iPhone's 15) and the black -> mid
// slope ~3x steeper than the film's, which turned the room's small colour differences into regional casts (blue / orange walls).
// Now: the meter's grey (Auto puts the metered scene at SCENE_GREY, 18 % linear, on the film) MEDIAN_EV lower, moved with
// Esposizione (a denser negative is not a brighter print, as the lab scanners; Luminosità moves the print), read as the density
// of a uniform GREY_PX-square patch through the same engine (uniform: halation and DIR diffusion do nothing to it; 8 px: small
// and cheap, a choice). MEDIAN_EV: the engine's meter averages light, so an ordinary frame's median sits under its grey;
// measured on the check photos (sea / rock / cat / ORF / sunset: -0.7 / -1.65 / -0.7 / -1.1 / -1.0 EV, mean -1.0; the IDG room
// above -3.4): -1 keeps the old median anchor's brightness on average (the look the user approved), each frame now within its
// own +-0.6 EV of it. Tried: the meter's grey itself (check cases 6-12 L* darker) and the DNG's grey (18 % after its
// BaselineExposure; 10-17 L* darker: the phone exposes for the highlights and its renderer lifts the mids).
// Moved from the meter's exposure (photo.meterEv), not Auto's: a night shot the camera could not expose (cameraRoom) prints as thin
// as its negative, as on the Frontier (5.4).
const SCENE_GREY = 0.18, MEDIAN_EV = -1.0, GREY_PX = 8;
// The stock's grey ramp (invert.js `ramp`), EV about SCENE_GREY: the character's tint knots (engine CHARACTER_TINT_EV, -3 .. +3) with
// room for the film's toe and shoulder, twice as fine (a knot of the tint may fall between two levels). A choice.
const GREY_RAMP_EV = [-4.5, -3.75, -3, -2.25, -1.5, -0.75, 0, 0.75, 1.5, 2.25, 3, 3.75, 4.5];
/** The level of the scene, EV about SCENE_GREY on the film, that lands on display mid grey. */
const greyEv = (ev, { photo }) => ev - (photo.meterEv ?? ev) + MEDIAN_EV;
/** v4: the inversion anchors of this frame (lib/invert.js), from the engine's negative scan of the metered thumb (no grain,
 * lens, dodge or Temperatura: the frame's own range, the sliders act on top) and of a mid-grey patch at the same exposure. */
function v4Anchors(ev, s) {
  const { film, photo } = s, { rgb, w, h } = thumbOf(s);
  const g = 2 ** (ev + baselineEv(photo));
  for (let i = 0; i < rgb.length; i++) rgb[i] *= g;
  const eng = syncEngine(s, { noGrain: true }), scan = eng.process(rgb, w, h);
  const greyAt = (e) => eng.process(new Float32Array(GREY_PX * GREY_PX * 3).fill(SCENE_GREY * 2 ** e), GREY_PX, GREY_PX).slice(0, 3);
  const grey = greyAt(greyEv(ev, s));
  const ramp = 'tint_r' in filmCharacter(film, 'none') ? GREY_RAMP_EV.map(greyAt) : null;   // Gold's greys are the setup's neutral
  return invertAnchors(scan, { shared: true, grey, ramp, silver: !!filmOf(film).grain.bw });   // the scan is on the stock's grey axis (NARROWBAND)
}
/** The printer lights of a movie stock's print, as a lab's timer sets them on the shot: [the level that prints as mid grey: Nessuno's, the light's cast on the
 * print's R, G, B layers, taken out as Nessuno takes it (its anchors differ by it alone)]. */
function printLights(ev, s) {
  const { lo } = v4Anchors(ev, { ...s, scanner: 'none' });
  return [greyEv(ev, s), ...lo.map((d) => d - lo[1])];
}
const invUniform = ({ u, scanner, inv }) => (neutralScan(scanner) ? invertUniform(inv, { mshift: u.mshift, yshift: u.yshift, ev: u.nbBright * LAB_D_EV }) : null);

// ---------- preview ----------

// A slider counts as dragged until SLIDER_REST_MS after its last input event (a choice: longer than the gap between a drag's
// input events, short enough that the exact render follows at once); then one render if the drag left a reduced preview on
// screen (render).
const SLIDER_REST_MS = 250;
// The engine's scan tables (settings.lut_resolution; the Frontier / Noritsu's has 3x its nodes a side): built again at each value of the
// sliders below, ~90 ms of the main thread at the full size. While one of them turns the reduced preview has a smaller one: 13 halves
// the time (Esposizione 2.7 -> 1.2 s for one drag) at a mean 0.13-0.28/255 from the full table, at most 4.7 (9: 0.8 s, at most 8).
// At rest, in the loupe and in an export: always the full one, the engine's default.
const SCAN_TABLE = 17, SCAN_TABLE_LOW = 13;
const LAB_TABLE = new Set(['ev', 'halation', 'labD', 'labGrad', 'labHi', 'labLo', 'labSat', 'labBright', 'mshift', 'yshift']), PRINT_TABLE = new Set(['ev', 'nbBright', 'mshift', 'yshift']), SLIDE_TABLE = new Set(['nbBright', 'mshift', 'yshift']);
/** The slider `id` changes the scanner's table ('Nessuno': its bands read a table that only the halation touches). */
const turnsTable = (id) => (neutralScan() ? id === 'halation' : (labScan() ? LAB_TABLE : scanner === 'slide' ? SLIDE_TABLE : PRINT_TABLE).has(id));
let sliderMovedAt = 0, sliderMoved = '', sliderRest = 0;
const sliding = (id = sliderMoved) => sliderMoved === id && performance.now() - sliderMovedAt < SLIDER_REST_MS;
function sliderInput(id) {
  sliderMovedAt = performance.now(); sliderMoved = id;
  clearTimeout(sliderRest);
  sliderRest = setTimeout(() => { if (photo?.reduced) render(); }, SLIDER_REST_MS);
}
// While any slider is dragged, the preview renders at LOW_SCALE of its side (a choice, user: half the long side, ~4x fewer
// pixels; the user's PC (integrated GPU) took ~270-340 ms a film step at 1500x2000; measured on SwiftShader, an Esposizione step
// on the IDG 1500x2000 preview: 2.8 s at 750x1000 vs 13-15 s full) and is drawn scaled up; the engine works in physical units
// (pixel = film_format_mm / long side), so grain and halation keep their size, softer. 4.71 (user: "su tutti gli slider"):
// the scanner, lab and output sliders too (until then full size, ~0.5 s a step on SwiftShader): the engine keeps the reduced
// developed film beside the full one (wgpu_backend FILM_SLOTS, io.film_cache), so their reduced steps skip the film and the
// full render at rest still finds its own.
const LOW_SCALE = 0.5;
// 4.76: a slider whose reduced steps stay slow drags at LOWER_SCALE (1/3 of the side, ~2.2x fewer pixels than 1/2). Measured
// per slider and per device: SLOW_STEPS reduced steps in a row over SLOW_STEP_MS at LOW_SCALE, then for the session (the
// user's 4.73 log, an integrated GPU: the film sliders 110-150 ms a step at 1/2, ~7 fps; the scanner / lab ones 13-25 ms,
// left at 1/2). Two in a row: the first step after a rest also develops the reduced film once (one slow step alone is not
// the slider's pace). SLOW_STEP_MS: ~12 fps, below it a drag stutters (a choice).
const LOWER_SCALE = 1 / 3, SLOW_STEP_MS = 80, SLOW_STEPS = 2;
const slowSteps = new Map();   // slider id -> slow reduced steps in a row at LOW_SCALE
const lowScale = (id) => ((slowSteps.get(id) ?? 0) >= SLOW_STEPS ? LOWER_SCALE : LOW_SCALE);
function noteLowStep(id, ms, scale) {
  if (scale === LOW_SCALE) slowSteps.set(id, ms > SLOW_STEP_MS ? (slowSteps.get(id) ?? 0) + 1 : 0);
}

// Frames already rendered (lib/framecache.js, user 2026-12-08): a slider dragged back over values it showed draws them again
// without rendering. The key holds every input of the render, so a hit is the very image the render would give: the engine's
// parameters (renderParamsJson: what syncEngine sends), the input pass (its shader, uniform and storage array: lens, exposure,
// Hyper Tone's map...), the output pass (packParams), the size, the colour space and the uploaded frame (frameGen: a new
// photo, a turn). The scope (what empties it): the dragged slider and everything else; any other change makes the frames
// useless. GPU renders only (the CPU fallback is not interactive). Emptied on a new frame (showPreview) and with the page
// hidden (a phone may kill a backgrounded tab; its memory first).
let frameGen = 0;
const frames = frameCache(budgetBytes(navigator.deviceMemory), (st) =>
  log(`frame cache: ${st.hits} hits / ${st.hits + st.misses}, ${st.entries} frames ${(st.bytes / 1048576).toFixed(0)} of ${(st.budget / 1048576).toFixed(0)} MB, emptied`));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') frames.clear(); });
const INPUT_SHADERS = [INPUT_WGSL, INPUT_WGSL_HT];
/** Two FNV-1a hashes of a typed array's bytes (64 bits: two frames' inputs that differ never share a key in practice). */
function digest(a) {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ b.length;
  for (let i = 0; i < b.length; i++) { h1 = Math.imul(h1 ^ b[i], 0x01000193); h2 = Math.imul(h2 ^ b[i], 0x5bd1e995); }
  return `${(h1 >>> 0).toString(36)}.${(h2 >>> 0).toString(36)}.${b.length}`;
}
// the input pass's storage array is built once per state and reused (DISPLAY_GAIN_LUT, photo.hyperArr), never changed in place
const arrDigests = new WeakMap();
const arrDigest = (a) => { let d = arrDigests.get(a); if (!d) arrDigests.set(a, (d = digest(a))); return d; };
const renderKey = (s, region, g, r, cs) => [frameGen, s.film, r.w, r.h, cs, INPUT_SHADERS.indexOf(g.wgsl), digest(g.uniform), arrDigest(g.arr),
  digest(packParams(invUniform(s))), renderParamsJson(s, false, 0, region)].join('|');
const cacheScope = ({ u, film, scanner, crop, photo }, cs) => JSON.stringify([frameGen, cs, sliderMoved, { ...u, [sliderMoved]: null }, film, scanner, crop, photo.rot]);

let lowCtx = null;   // the reduced render's canvas, drawn scaled onto the view
/** Draw `img` (a reduced render) over the whole view canvas, scaled up. */
function drawReduced(img) {
  const cs = img.colorSpace;
  if (lowCtx?.getContextAttributes().colorSpace !== cs) lowCtx = document.createElement('canvas').getContext('2d', { colorSpace: cs });
  lowCtx.canvas.width = img.width; lowCtx.canvas.height = img.height;
  lowCtx.putImageData(img, 0, 0);
  ctx.drawImage(lowCtx.canvas, 0, 0, view.width, view.height);
}

// Libreria's open (4.76): the decode, Auto, the photo's turn, scanner and sliders land one after another, each used to render
// (2-3 renders an open, the user's log: 0.4-0.8 s of renders before the last one); inside quietly() they render nothing and
// one render follows. False from `fn` (an open superseded by a newer one): no render, the newer open does it.
// Two opens can overlap (Libreria's background looks): the render waits for the last one out, if any of them asked for it.
let renderHold = 0, heldRender = false;
async function quietly(fn) {
  renderHold++;
  let ok;
  try { ok = await fn(); } finally { renderHold--; }
  if (ok) heldRender = true;
  if (!renderHold && heldRender && photo) { heldRender = false; sliderMoved = ''; await render(); }   // an open is not a drag: the full render
  return ok;
}

// ---------- loupe (lib/loupe.js) ----------
// Zoomed in past the preview's own pixels, the export's tiles on screen are rendered (renderTile on fullFrame at the export's
// scale: pixel for pixel the export) and laid over the preview; at most LOUPE_MAX_TILES of them (user's choice, 6), more and
// the preview stands in. After SLIDER_REST_MS of rest (a pan, a zoom, a render), centre first, one tile at a time, the next
// always from the view as it is then (a pan mid-pass re-aims it): a slider,
// a render asked for in between or another photo stops the pass. GPU only (the CPU path is not interactive).
const LOUPE_MAX_TILES = 6;
const loupe = initLoupe({ layer: $('loupeLayer'), view, stage, rect: () => viewport.rect() });
let loupeTimer = 0, loupeBusy = false;
let loupeFailed = null;   // the key of a pass that failed: not tried again until something changes (a frame that cannot be decoded
                          // was decoded again every SLIDER_REST_MS, for as long as the view stayed zoomed)
/** What a tile's pixels depend on: the render's inputs (cacheScope's, without the drag), the scanner's measurements of the
 * photo and the full frame's scale. */
const loupeKey = (u) => JSON.stringify([frameGen, OUT_SPACE, u, film, scanner, viewCrop(), photo.rot, photo.auto, photo.inv?.key, exportScale()]);
/** The tiles the loupe should show now (loupe.visible), null for none. */
function loupeWanted() {
  if (!gpu || !photo || showingBefore || PREVIEW_REDUCED || onMovie()) return null;
  const { fw, fh } = fullSize(), c = viewCrop(), k = exportScale();
  return loupe.visible(Math.round(fw * k * c.w), Math.round(fh * k * c.h), EXPORT_TILE, LOUPE_MAX_TILES);
}
function scheduleLoupe() { clearTimeout(loupeTimer); loupeTimer = setTimeout(runLoupe, SLIDER_REST_MS); }
const loupeBlocked = () => rendering || exporting || loadingPhoto || engineBusy || rotBusy || renderHold || dirty || sliding() || photo?.reduced;
async function runLoupe() {
  if (loupeBusy || !photo) return;
  if (loupeBlocked()) { scheduleLoupe(); return; }   // render() and an export's end ask again
  const want = loupeWanted(), key = loupeKey(ui());
  if (!want?.some((t) => !loupe.has(t)) || loupe.key() !== key || loupeFailed === key) return;   // nothing new, or the preview on screen is not this render yet
  loupeBusy = true;
  const p = photo, t0 = performance.now();
  let buf = null, n = 0;
  try {
    if (!p.full) status('Lente 1:1: decodifica a piena risoluzione…');
    const frame = await fullFrame(exportScale()), { w, h } = outFrame(frame.w, frame.h);
    // the next tile from what the screen shows NOW (5.6): a pan or a zoom during the pass moves on to the tiles in view, centre first
    for (;;) {
      while (rendering && !exporting) await sleep(20);   // a preview render in flight: the engine is shared
      if (photo !== p || loupeBlocked() || loupeKey(ui()) !== key || loupe.key() !== key) break;
      const t = loupe.visible(w, h, EXPORT_TILE, LOUPE_MAX_TILES)?.find((v) => !loupe.has(v));
      if (!t) break;
      rendering = true;
      let r;
      try { r = await renderTile(frame, shot(), t.tx, t.ty, buf); } finally { rendering = false; }
      buf = r.buf;
      const img = new ImageData(t.cw, t.ch, { colorSpace: OUT_SPACE }), src = new Uint32Array(r.tile.buffer, r.tile.byteOffset, r.tw * r.th);
      const dst = new Uint32Array(img.data.buffer);
      for (let y = 0; y < t.ch; y++) dst.set(src.subarray((t.ty - r.y0 + y) * r.tw + t.tx - r.x0, (t.ty - r.y0 + y) * r.tw + t.tx - r.x0 + t.cw), y * t.cw);
      if (loupe.key() === key) { loupe.put(t, img, w, h); n++; }
      if (dirty) break;
    }
    if (n) { status(`Lente 1:1: ${n} tasselli ${w}×${h} in ${Math.round(performance.now() - t0)} ms`); log(`loupe ${n} tiles in ${Math.round(performance.now() - t0)} ms`); }
  } catch (e) {
    if (e === SUPERSEDED) log(`loupe: ${e.message}`);
    else { loupeFailed = key; log('loupe error: ' + (e?.stack || e)); status('Lente 1:1 non riuscita: ' + (e?.message || e), '', 'La lente 1:1 non è riuscita (tocca qui per il log)'); }
  } finally {
    loupeBusy = false;
    if (dirty) render(); else scheduleLoupe();   // a render asked for during the pass; or the view moved meanwhile
  }
}

async function render() {
  if (!photo || renderHold) return;
  reel.stop();
  if (rendering || exporting) { dirty = true; return; }   // export: re-rendered when it ends
  rendering = true;
  try {
    do {
      dirty = false;
      const u = ui(), look = UI2 ? { key: defaultKey(), atDefault: atDefault(u) } : null;   // the mascot's, as this frame is rendered
      const low = gpu && sliding();   // the reduced preview, and the setup between two knots: decided once, before the setup takes its time
      if (!loadingPhoto) prepareScanner(u.ev, u, undefined, low && sliding('ev'));   // the scanner re-reads the negative when Esposizione moved (cached)
      const s = shot(u);
      loupe.sync(loupeKey(u));   // the loupe's tiles are of the render on screen: new settings drop them
      const pv = photo.preview, { w, h } = outFrame(pv.w, pv.h), t0 = performance.now(), n = ++renderCount;
      // the reduced preview (LOW_SCALE): the same frame texture read as a smaller frame (gpuInput); GPU only (the CPU path reads pixels)
      const scale = low ? lowScale(sliderMoved) : 1;
      const frame = low ? { ...pv, w: Math.round(pv.w * scale), h: Math.round(pv.h * scale) } : pv, r = outFrame(frame.w, frame.h);
      photo.reduced = low;   // from the start: a rest timer during this render must still ask for the full one
      const cs = OUT_SPACE, region = { x0: 0, y0: 0, fw: r.w, fh: r.h, W: r.w, H: r.h, lowTable: low && turnsTable(sliderMoved) };
      const g = gpu ? gpuInput(frame, 0, 0, r.w, r.h, s) : null, key = g && renderKey(s, region, g, r, cs);
      if (g) frames.scope(cacheScope(s, cs));
      const hit = key && frames.get(key);
      // the histogram, the mascot and the 'after' image (photo.after) are full renders only
      const img = low ? (hit ? new ImageData(hit.data, r.w, r.h, { colorSpace: cs }) : new ImageData(r.w, r.h, { colorSpace: cs }))
        : photo.after?.width === w && photo.after.height === h && photo.after.colorSpace === cs ? photo.after : (photo.after = new ImageData(w, h, { colorSpace: cs }));
      if (hit && !low) img.data.set(hit.data);
      if (!hit) {
        // Breadcrumb: if iOS kills the tab mid-render, the next load says so.
        setBusy(`anteprima #${n} ${r.w}x${r.h} ${s.film} ${s.scanner} ${JSON.stringify(u)}`, !low);
        syncEngine(s, { region });
        await renderRegion(frame, 0, 0, r.w, r.h, new Uint8Array(img.data.buffer), s, g);
        if (key) frames.put(key, img.data, r.w, r.h, cs);
      }
      if (!low) setBusy(`anteprima #${n} sullo schermo`);   // the engine is done: which half a crash fell in
      const t1 = performance.now();
      if (low && !hit) noteLowStep(sliderMoved, t1 - t0, scale);
      const fade = low ? 0 : dissolve;
      if (low) pic.drop();
      if (view.width !== w || view.height !== h) {   // the crop changed the output frame: what both show stays in its place, and goes to the new one
        const was = pic.waiting() ? null : wholeRect(view.getBoundingClientRect(), shownCrop);
        viewport.rest(); sizeView();
        if (was) viewport.glide(was, wholeRect(viewport.rect(), viewCrop()));
      } else if (fade && !showingBefore && !peek.up()) pic.keep();   // (the bands' preview is what is on screen, and fades itself)
      shownCrop = viewCrop();
      if (!low) dissolve = 0;
      if (!low && frameLayer.dataset.key && frameLayer.dataset.key !== frameKey()) drawOverlays();   // a stock of the other kind, another light leak: its film around it (~0.1 s: not while a slider moves)
      if (!showingBefore && low) drawReduced(img);
      else if (!showingBefore) { ctx.putImageData(photo.after, 0, 0); drawHistogram(photo.after); ui2?.rendered(photo.after, look); lib?.rendered(photo); roll?.rendered(photo); resume?.changed(); peek.rendered(s); pic.dissolve(fade || MOTION.standard); }
      const t2 = performance.now(), ms = (v) => Math.round(v);
      status(`${r.w}×${r.h} · ${ms(t2 - t0)} ms (${hit ? 'cache' : 'render'} ${ms(t1 - t0)} · display ${ms(t2 - t1)})${gpu ? '' : ' CPU'}`);
      // a reduced step names its slider and scale (4.76: which slider is slow, from the user's log)
      log(`render #${n} ${ms(t1 - t0)}+${ms(t2 - t1)} ms${hit ? ' cache' : ''}${low ? ` ${sliderMoved} 1/${Math.round(1 / scale)}` : ''}`);
    } while (dirty && !exporting);
    renderErrors = 0;
  } catch (e) {
    const why = gpuErrors.splice(0).join(' | ');   // WebGPU's own messages (common.js: validation, memory, device lost)
    pic.drop();
    log('render error: ' + (e?.stack || e) + (why ? `\n  webgpu: ${why}` : ''));
    // A GPU error or a lost device leaves the engine dead (every later render fails the same way): after the second in a
    // row the status line offers a reload, which keeps nothing but recovers. A panic of the engine (wasm "unreachable") at
    // once: its state is left borrowed (the next scanner switch's free() threw, the user's tablet log 2026-12-11).
    if (e instanceof WebAssembly.RuntimeError) { enginePanicked = true; renderErrors = 1; }
    const reload = ++renderErrors >= 2;
    status('Errore: ' + (e?.message || e) + (reload ? ' — tocca qui per ricaricare' : ''), reload ? 'reload' : '', `Lo sviluppo non è riuscito — tocca qui per ${reload ? 'ricaricare' : 'il log'}`);
  } finally {
    rendering = false;
    setBusy(exporting ? 'export' : loadingPhoto ? loadMark : null, !photo?.reduced);   // a decode in flight gets its marker back
    warmHyper();
    warmKnots();
    scheduleLoupe();
    reel.soon();
  }
}

// Hyper Tone's input shader, compiled at rest once a photo is on the Frontier: at its first use it was compiled inside the render that needed it (here
// 2.9 s against 0.7 for the next ones, SwiftShader), and both iPhone logs of a closed page (6.10, 7.14) end in a render with a new Hyper Tone map:
// this one in the session's first. Not proven to be the cause. HYPER_REST_MS: after the last render (a choice: between two taps).
const HYPER_REST_MS = 600;
let hyperTimer = 0, hyperWarm = false;
function warmHyper() {
  clearTimeout(hyperTimer);
  if (hyperWarm || !gpu || scanner !== 'frontier') return;
  hyperTimer = setTimeout(() => { if (!idle()) { warmHyper(); return; } hyperWarm = true; sf.warm_up(INPUT_WGSL_HT, OUTPUT_WGSL); log('hyper tone shader ready'); }, HYPER_REST_MS);
}

/** Every slider of `u` (ui()) at its default (sliderBase); the frame (turn, Raddrizza, crop) is not a slider. */
const atDefault = (u) => Object.keys(FORMAT).every((id) => OVERLAY_ONLY.has(id) || Math.abs(u[id] - sliderBase(id)) < 1e-9);
/** What the default render below depends on: the stock, the scanner, the frame as rendered now. */
const defaultKey = () => JSON.stringify([film, scanner, viewCrop(), $('tilt').value, photo?.rot]);
/** The photo as the current scanner gives it with every slider at its default, at the frame as rendered now: UI 2's mascot judges the final render's colour against it (mascot.js), so a cast or a saturation is the sliders',
 * never another scanner's look. One render off screen, at the reduced preview's scale on the GPU (LOW_SCALE: 1/4 of the
 * pixels; the mascot reads every 4th pixel of the full frame, mascot.js analyse samples the same points of this one) and
 * without the engine's film cache (its slots are the previews': a third size evicted one, and the next preview developed
 * its film again); null without a photo or when `key` (defaultKey) is no longer what is shown. */
async function renderDefault(key) {
  while (rendering || exporting || loadingPhoto || engineBusy || rotBusy) await sleep(20);   // the engine is shared
  const p = photo;
  if (!p || defaultKey() !== key) return null;
  rendering = true;
  try {
    const u = { ...ui(), ...Object.fromEntries(Object.keys(FORMAT).map((id) => [id, sliderBase(id)])) };
    prepareScanner(u.ev);
    // its own breadcrumb: a tab killed here looked like one killed at rest (user 2026-12, iPhone 15)
    setBusy('anteprima di base (mascotte)');
    const pv = photo.preview, frame = gpu ? { ...pv, w: Math.round(pv.w * LOW_SCALE), h: Math.round(pv.h * LOW_SCALE) } : pv;
    const s = shot(u), { w, h } = outFrame(frame.w, frame.h, s.crop);
    syncEngine(s, { region: { x0: 0, y0: 0, fw: w, fh: h, W: w, H: h }, filmCache: false });
    const img = new ImageData(w, h, { colorSpace: OUT_SPACE });
    await renderRegion(frame, 0, 0, w, h, new Uint8Array(img.data.buffer), s);
    return img;
  } finally {
    if (photo === p && !loadingPhoto) prepareScanner();   // the sliders' exposure again (cached); the next render syncs the engine
    rendering = false;
    setBusy(exporting ? 'export' : loadingPhoto ? loadMark : null);   // as render()
    if (dirty) render();   // an edit that arrived meanwhile
  }
}

// ---------- histogram (overlay, top left; lib/histogram.js) ----------
// While the crop is drawn (Trasforma), only the crop box's pixels.
const histo = $('histo');
const drawHistogram = (img) => paintHistogram(histo, img, cropUI.editing() ? cropPx(img.width, img.height, cropUI.crop()) : null);
/** The histogram of the crop box, once per frame however many pointer moves arrive (iPhone: up to 120 a second; a pass reads
 * ~0.75 M pixels of the preview). */
let histoFrame = 0;
function histoSoon() {
  if (!histoFrame) histoFrame = requestAnimationFrame(() => { histoFrame = 0; if (photo?.after && !showingBefore) drawHistogram(photo.after); });
}

// ---------- dust & scratches (separate layer, dust.js) and the film frame (Cornice, filmframe.js) ----------
// Drawn over the preview by the compositor and into the export strips; never
// touches the engine render, so moving the slider or reseeding is instant.
// The frame is the output stage's, like the dust: the film around the picture (its rebate, the carrier) added around the
// rendered image, the mat (Bordo) outside it; the dust lies on the film, so it covers the frame too (dust.js drawDustFramed).

const dustLayer = $('dustLayer'), dctx = dustLayer.getContext('2d');
const frameLayer = $('frameLayer'), fctx = frameLayer.getContext('2d'), matLayer = $('matLayer');
// a video has no still dust (its film's wear is lib/cine.js's)
const dustAmount = () => (onMovie() ? 0 : +$('dust').value);
const frameStyle = () => { const st = FRAME_STYLES[+$('frame').value] ?? 'none'; return onMovie() && !FRAME_MOVIE.includes(st) ? 'none' : st; };
/** Spessore (Cornice, ui2.js), nero's or limato's, fraction of the long side; undefined for the others. */
const frameWidth = () => ({ nero: +$('neroPct').value / 100, limato: +$('filedWidth').value / 100 })[frameStyle()];
/** The frame's options (filmframe.js FRAME_OPTS) from the Cornice's controls (ui2.js): Spessore, the holes' colour, the number; the stock's kind and the light leak on it. */
const frameOpts = () => ({ width: frameWidth(), hole: hexRgb($('holeColor')?.value, FRAME_OPTS.hole), mono: !!filmOf(film).grain.bw, no: +$('frameNo').value, name: filmOf(film).short.toUpperCase(),
  leak: +$('leak').value > 0 ? { draw: +$('leakDraw').value, amount: +$('leak').value, rot: photo.rot } : null });
const frameKey = () => `${frameStyle()}|${photo.grainSeed}|${view.width}x${view.height}|${frameOptsKey(frameOpts())}`;
let frameM = { mx: 0, my: 0 };   // the preview's frame + mat margins (fitToScreen fits the image with both)
/** The photo's dust for a w×h image (its aspect: the marks are in fractions of it), the same in the preview and in the export. */
function dustMarks({ w, h }) {
  const key = `${photo.dustSeed}|${w}x${h}`;
  if (photo.dustKey !== key) {
    const aspect = Math.max(w, h) / Math.min(w, h);
    photo.dust = { marks: dustField(photo.dustSeed, aspect), around: borderFields(photo.dustSeed, aspect) };
    photo.dustKey = key;
  }
  return photo.dust;
}
/** A layer canvas centred on the view (an abs-pos flex child, same transform) at W×H; dropLayer: one not in use, its pixels
 * (12 MB at the preview's size) given back until the next sizeLayer. */
function sizeLayer(c, W, H) {
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = W + 'px'; c.style.height = H + 'px'; }
}
function dropLayer(c) { if (c.width) { c.width = c.height = 0; delete c.dataset.key; } }
/** The preview's overlays: the film frame (the photo's own seed: the same frame on every load and export) and the dust. Around the
 * image on the canvas, not the output frame asked for: leaving Ritaglia for Cornice the two differ until the render lands (6.12:
 * the cropped photo's frame lay across the whole photo for that long); sizeView draws them again with the new canvas. */
function drawOverlays() {
  if (!photo) return;
  resume?.changed(); lib?.overlaid();   // no render follows Polvere, Cornice, Bordo
  const w = view.width, h = view.height, style = frameStyle();
  const { mx, my } = frameMargins(style, w, h, frameWidth()), W = w + 2 * mx, H = h + 2 * my;
  const showFrame = style !== 'none' && !showingBefore;
  // the mat (Bordo, Trasforma) around the image and its frame, as the export adds it (matMargins)
  const mat = showingBefore ? { x: 0, y: 0 } : matMargins(W, H, borderFrac(), matRatio());
  frameM = { mx: mx + mat.x, my: my + mat.y, film: showFrame };
  matLayer.style.display = mat.x || mat.y || (style !== 'none' && !showingBefore) ? 'block' : 'none';
  matLayer.style.width = W + 2 * mat.x + 'px'; matLayer.style.height = H + 2 * mat.y + 'px';
  matLayer.style.background = `rgb(${matColour().join(',')})`;
  frameLayer.style.display = showFrame ? 'block' : 'none';
  const fkey = frameKey();
  if (showFrame && frameLayer.dataset.key !== fkey) {
    sizeLayer(frameLayer, W, H);
    const img = fctx.createImageData(W, H);
    drawFrame(img.data, style, photo.grainSeed, w, h, 0, 0, W, H, frameOpts());
    fctx.putImageData(img, 0, 0);
    frameLayer.dataset.key = fkey;
  } else if (style === 'none') dropLayer(frameLayer);
  const a = dustAmount();
  dustLayer.style.display = a > 0 && !showingBefore ? 'block' : 'none';
  if (!(a > 0)) { dropLayer(dustLayer); return; }
  sizeLayer(dustLayer, W, H);
  dctx.clearRect(0, 0, W, H);
  const d = dustMarks({ w, h });
  drawDustFramed(dctx, d.marks, d.around, a, w, h, mx, my);
}
const newDustSeed = () => (Math.random() * 2 ** 32) >>> 0;
// Grain is the film's own: the same photo gets the same grain on every load
// and every export (FNV-1a of name, size, date).
const fileSeed = (f) => { let h = 2166136261; for (const ch of `${f.name}|${f.size}|${f.lastModified}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
// So is the dust, until Mescola draws another set (6.23: drawn at each load, a photo opened again, a batch's too, was exported with other dust than
// the one looked at). Another number than the grain's and the frame's, any odd constant.
const dustSeedOf = (f) => (fileSeed(f) ^ 0x9e3779b9) >>> 0;


let showingBefore = false;
/** The 'before' view (A/B, a fresh preview): the source as decoded, turned and cropped like the render (Raddrizza, Ritaglia). */
function beforeImage() {
  const pv = photo.preview, deg = +$('tilt').value, c = viewCrop();
  if (!deg && isFull(c)) return pv.before;
  const key = `${deg}|${JSON.stringify(c)}`;
  if (photo.beforeTilt?.pv !== pv || photo.beforeTilt.key !== key) {
    const t = frameImage(pv.before.data, pv.w, pv.h, 4, deg, c);
    photo.beforeTilt = { pv, key, img: new ImageData(t.data, t.w, t.h, pv.p3 ? { colorSpace: 'display-p3' } : undefined) };
  }
  return photo.beforeTilt.img;
}
function showBefore(on) {
  if (on === showingBefore || (on && !photo?.after)) return;
  showingBefore = on; pic.drop(); peekLayer.style.visibility = reelLayer.style.visibility = on ? 'hidden' : '';
  $('badge').style.display = on ? 'block' : 'none';
  loupe.show(!on);   // the tiles are the render's
  drawOverlays();
  if (!photo?.after) return;   // let go while the next photo opens: its first render draws itself (the Originale label stayed)
  const img = on ? beforeImage() : photo.after;
  ctx.putImageData(img, 0, 0);
  drawHistogram(img);
}
const compare = $('compare');
compare.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); showBefore(true); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) compare.addEventListener(ev, () => showBefore(false));
compare.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- zoom & pan (lib/viewport.js) ----------
const CROP_GAP = 16;
const peekLayer = Object.assign(document.createElement('div'), { id: 'peek' });
view.after(peekLayer);
const reelLayer = Object.assign(document.createElement('canvas'), { id: 'reel' });   // a video's few frames running (reel)
view.after(reelLayer);
const viewport = initViewport({ stage, view, layers: [view, reelLayer, peekLayer, $('loupeLayer'), dustLayer, frameLayer, matLayer], label: $('zoomLabel'),
  margins: () => frameM, active: () => !!photo, movers: [$('wrap'), $('cropUI')], onChange: () => { cropUI.place(); scheduleLoupe(); pic.moved(); },
  still: () => showingBefore,   // a finger holding the original (ui2.js) does not drag it away
  // Ritaglia: a handle sits on the box's corner; half of its 44 px reach stays off the phone's panel (a choice)
  keepFree: () => (cropUI.open() && !DESK.matches ? CROP_GAP : 0) });
const fitToScreen = viewport.fit;
// The picture's own transitions (lib/picture.js). `dissolve`: how the next full render replaces what is on screen, ms (0: at once, so a slider, an
// undo, A/B show exactly what changed; a photo that develops, another film or scanner fade: the whole picture is another one).
const pic = initPicture({ stage, wrap: $('wrap'), parts: () => {
  const on = (c) => c.width && c.style.display === 'block', r = viewport.rect();
  return { rect: r, scale: r.width / view.width, layers: [view, frameLayer, dustLayer].filter(on),
    mat: matLayer.style.display === 'block' ? { w: parseFloat(matLayer.style.width), h: parseFloat(matLayer.style.height), colour: matLayer.style.background } : null };
} });
let dissolve = 0;
let shownCrop = FULL;   // the part of the frame the canvas shows
/** The whole frame's rectangle, of which `r` shows the part `c`. */
const wholeRect = (r, c) => new DOMRect(r.left - c.x * r.width / c.w, r.top - c.y * r.height / c.h, r.width / c.w, r.height / c.h);
$('fit').addEventListener('click', () => fitToScreen({ smooth: true }));

// ---------- resizable slider panel (lib/panel.js) ----------
const controls = $('controls');
const setPanel = initPanel(controls, $('grip'));

// Bottom tab bar: one section of sliders at a time; tapping while collapsed expands the sheet.
/** A slider's default, what Azzera gives it (UI 2): the photo's Auto exposure, the film's grain / halation, a phone photo's lens (phonelens.js), else 0. */
/** The exposure the shown one counts from: the photo's Auto; until it is measured, where the slider was left by the photo before (so it reads 0, not a number of nobody's). */
const evBase = () => (photo && autoEvOn(film, photo)) ?? (photo ? +$('ev').value : 0);
function sliderBase(id) { return id === 'ev' ? evBase() : id in CINE_BASE ? CINE_BASE[id] : id in V4_FILM ? V4_FILM[id] : LENS_IDS.includes(id) ? lensBase(id, photo?.phone) : 0; }
// Magenta ↔ Verde / Giallo ↔ Blu are the scanner's colour keys (the inversion's, or the Frontier's cmy): in the Scanner tab
// (index.html). Esposizione (and its Auto) is the camera's: how much light the film gets, at the top of Pellicola. Measured on a
// dim indoor DNG (IDG_20261024_153100_228): at the phone's exposure Gold's green layer sits in its toe on orange light and Nessuno
// split the pumpkin flesh into red and yellow; 1-2 EV more film exposure keeps it one orange (the scanner re-reads the denser
// negative). Grain and halation start at the film's (look.js V4_FILM).
for (const [id, v] of Object.entries(V4_FILM)) $(id).value = v;
{
  const tabBtns = [...document.querySelectorAll('#tabs button')], panes = [...document.querySelectorAll('.pane')];
  const showTab = (t) => {
    tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    panes.forEach((p) => { p.hidden = p.dataset.pane !== t; });
    controls.scrollTop = 0;
    if (!UI2) cropUI.setEditing(t === 'transform');   // Ritaglia: the whole frame with the crop box while Trasforma is open
  };
  const savedTab = store.get('fcf_tab');
  if (tabBtns.some((b) => b.dataset.tab === savedTab)) showTab(savedTab);
  tabBtns.forEach((b) => b.addEventListener('click', () => {
    showTab(b.dataset.tab); store.set('fcf_tab', b.dataset.tab);
    if (!DESK.matches && controls.getBoundingClientRect().height <= 8) store.set('fcf_panel', String(setPanel(innerHeight * PANEL_DEFAULT_VH) || 1));
  }));
}

// ---------- photo ----------

// loadSeq: the newest pick (an older load that resumes after it returns without touching anything); loadAbort stops an
// older pick's raw decode (raw.js); loadMark: the decode's crash breadcrumb (a render during the decode puts it back).
let loadSeq = 0, loadingPhoto = false, loadAbort = null, loadMark = null;
// Libreria's neighbours (4.76): the raws next to the shown one decode ahead (the user's log: 640-750 ms of a library open was
// the decode). The same decode loadPhoto asks for (preview size, no turn), kept by file; loadPhoto takes it when its file
// comes. At most PREFETCH_MAX at once (~40 MB each: the half-float frame, the 'before' view and thumbs); asking for others
// drops the ones not asked again (garbage), and so does their open. JPEGs are not decoded ahead (createImageBitmap is quick).
const PREFETCH_MAX = 2;
let prefetched = new Map();   // File -> { p: Promise of loadRaw's result, ac: its AbortController }
function prefetch(files) {
  const want = files.filter(Boolean).slice(0, PREFETCH_MAX), next = new Map();
  for (const f of want) {
    let e = prefetched.get(f);
    if (!e) {
      const ac = new AbortController();
      e = { ac, p: isRaw(f).then((raw) => (raw ? loadRaw(f, PREVIEW_LONG_SIDE, 0, { signal: ac.signal, thumbs: [THUMB_PX], means: [HYPER_THUMB_PX] }) : null)) };
      e.p.catch(() => {});   // a failed or dropped decode ahead is decoded again when opened
    }
    next.set(f, e);
  }
  for (const [f, e] of prefetched) if (!next.has(f)) e.ac.abort(new Error('decode ahead dropped'));   // its worker ends now
  prefetched = next;
}
/** The decode of `file` done ahead (null: none, or it failed); taken (no longer kept here). */
async function takePrefetched(file) {
  const e = prefetched.get(file);
  if (!e) return null;
  prefetched.delete(file);
  return e.p.catch(() => null);
}

/** `fresh`: false when settings of its own follow (Libreria, Riprendi). */
async function loadPhoto(file, fresh = true) {
  if (!file || exporting) return;   // a drop during an export would decode on top of it (memory) and race its finally
  const my = ++loadSeq, prev = photo;
  loadingPhoto = true;   // from here: the update check must not reload under it (also during the boot wait)
  loadAbort?.abort(new Error('decodifica annullata'));   // a raw still decoding for an older pick is replaced, not queued
  fullAbort?.abort(SUPERSEDED);   // and the shown photo's full-resolution decode for the loupe (it asks again if this load fails)
  const abort = loadAbort = new AbortController();
  if (!engineReady) {
    status('Caricamento motore…');
    await booted;
    if (my !== loadSeq) return;   // a newer pick waited too and loads instead
    if (!engineReady) { status(bootError, 'reload', BOOT_SAY); loadingPhoto = false; return; }   // boot failed: show its error again
  }
  status(isMovie(file) ? 'Decodifica video…' : 'Decodifica…');
  const phone = await kindOf(file, +$('gauge').value);
  await smallDecode?.catch(() => {});   // a thumbnail being read (smallOf)
  if (my !== loadSeq) return;
  // Nothing exportable until this photo has loaded and been auto-measured; stays disabled on error.
  $('export').disabled = $('exportIG').disabled = $('auto').disabled = true;
  // Breadcrumb: a decode killed for memory (a 48 MP HEIC, a 20 MP raw) is reported on the next load.
  loadMark = `decodifica ${file.name} ${(file.size / 1e6).toFixed(1)} MB`;
  setBusy(loadMark, true);
  try {
    log(`photo: ${file.name} ${file.type} ${(file.size / 1e6).toFixed(1)} MB`);
    if (photo?.full || loupeBusy) {   // the last one's full frame and its tiles (~70 MB, zoomed in): not under this decode
      while (rendering || loupeBusy) await sleep(20);
      if (my !== loadSeq) return;
      loupe.sync(null); dropFullFrame();
    }
    const maker = foreignRaw(file.name);
    if (maker) throw new Error(`I raw ${maker} qui non si aprono: convertili in DNG`);
    if (isMovie(file) && !gpu) throw new Error('I video richiedono WebGPU');
    if (await isRaw(file)) {
      // DNG (raw.js): scene-linear Rec.2020, half-float frame.
      if (!gpu) throw new Error('I file RAW (DNG / ORF / NEF) richiedono WebGPU');
      // the 'before' view, half-float frame and thumbs come converted (raw.js previewOf); the view lives on as preview.data only
      const t = performance.now(), ahead = await takePrefetched(file);
      const { view, ...raw } = ahead ?? await loadRaw(file, PREVIEW_LONG_SIDE, 0, { signal: abort.signal, thumbs: [THUMB_PX], means: [HYPER_THUMB_PX] });
      if (abort.signal.aborted) throw abort.signal.reason;   // a decode done ahead is not aborted: a newer pick still wins
      while (rendering || exporting) await sleep(20);
      if (my !== loadSeq) return;
      const preview = { data: view, w: raw.w, h: raw.h, p3: true, raw };
      preview.before = new ImageData(preview.data, preview.w, preview.h, { colorSpace: 'display-p3' });
      log(`raw ${raw.fullW}x${raw.fullH}, preview ${raw.w}x${raw.h}, orientation ${raw.orientation}, baseline ${raw.baseline} EV, ${Math.round(performance.now() - t)} ms (${ahead ? 'decoded ahead' : raw.decodedIn})`);
      rotPending = 0;
      photo = { file, size: null, preview, auto: NO_AUTO, dustSeed: dustSeedOf(file), grainSeed: fileSeed(file), rot: 0, phone };
      bindPreview(preview); startFrame(prev);
    } else {
      const bitmap = await decodeFull(file);
      // A render or export in flight still uses the current photo, engine and GPU frame.
      while (rendering || exporting) await sleep(20);
      if (my !== loadSeq) { bitmap.close(); return; }
      let preview;
      const size = { w: bitmap.width, h: bitmap.height };   // read before close(): a closed bitmap reports 0 x 0
      try {
        preview = decodeRGBA(bitmap, PREVIEW_LONG_SIDE);
        preview.before = new ImageData(preview.data, preview.w, preview.h, preview.p3 ? { colorSpace: 'display-p3' } : undefined);
      } finally { bitmap.close(); }
      log(`decoded ${size.w}x${size.h}, preview ${preview.w}x${preview.h}, p3=${preview.p3}`);
      rotPending = 0;
      photo = { file, size, preview, auto: NO_AUTO, dustSeed: dustSeedOf(file), grainSeed: fileSeed(file), rot: 0, phone, seconds: bitmap.seconds, sound: bitmap.sound, at: CINE_BASE.moment };
      bindPreview(preview); startFrame(prev);
    }
    if (gpu) log(`loaded${gpuMemory()}`);
    if (enginePanicked) dropEngine();   // (syncEngine builds another for a photo of another stock or colour space)
    // Where the photo starts from (Libreria's base and first undo step), taken before it shows: a slider moved while it develops is an edit.
    // The exposure is the first Auto's (runAuto).
    photo.opened = UI2_SNAPSHOT(); photo.opened.v.ev = null;
    syncOutputs(); showPreview();
    await runAuto(fresh);
    if (my !== loadSeq) return;   // a newer pick is decoding: its load enables the buttons
    photoUsable();
    ui2?.photoLoaded(photo.opened);   // not after a failed load: the photo still shown keeps its undo
  } catch (e) {
    if (my !== loadSeq) { log(`load superseded: ${file.name} (${e?.message || e})`); return; }   // the newer pick owns the status
    log('load error: ' + (e?.stack || e));
    status('Errore: ' + (e?.message || e), '', fileError(e, isMovie(file)));
    if (photo === prev && prev) { photoUsable(); loupe.sync(loupeKey(ui())); scheduleLoupe(); }   // failed decode: the previous photo is still shown, keep it usable
  } finally {
    if (my === loadSeq) { loadingPhoto = false; loadMark = null; if (!rendering && !exporting) setBusy(null); }
  }
}

/** No photo any more: the welcome, as at the start (the roll's "Togli tutte"). False when something else holds the photo, or a newer pick came. */
async function closePhoto() {
  if (exporting) return false;
  const my = ++loadSeq;   // a photo still decoding does not come
  loadAbort?.abort(new Error('decodifica annullata'));
  loadingPhoto = false; loadMark = null;
  while (rendering || loupeBusy || engineBusy || rotBusy) await sleep(20);
  if (my !== loadSeq || exporting) return false;
  peek.drop(); reel.stop(); frames.clear(); frameGen++; smalls.clear();
  loupe.sync(null); dropFullFrame();
  photo = null;
  pic.drop(); view.style.display = 'none'; for (const l of [frameLayer, dustLayer, matLayer]) l.style.display = 'none';
  movieRows(); resetTransform();
  $('export').disabled = $('auto').disabled = $('exportIG').disabled = true; $('exportIG').hidden = $('newPhoto').hidden = true;
  $('tools').hidden = true; $('empty').style.display = ''; enter($('empty'));
  setBusy(null); status(READY);
  return true;
}

/** A failed open in plain words, by the error's kind, never its text (each browser has its own); '' for the decoders' own Italian messages
 * (raw.js, dng.js, orf.js, nef.js: which camera, which format), said as they are. */
function fileError(e, movie) {
  if (e instanceof DOMException) return movie ? 'Questo video non si apre: serve un MP4 o un MOV' : 'Questo file non si apre: serve una foto JPEG, HEIC, DNG, ORF o NEF';
  return e?.name === 'Error' && / (non|incompleto|mancante|richiedono)\b/.test(e.message) ? '' : movie ? 'Questo video è rovinato o di un tipo che non conosco' : 'Questo file raw è rovinato o di un tipo che non conosco';
}

/** The current photo's buttons enabled and shown (a load that finished, or a failed one that kept the previous photo, even one
 * whose own load was superseded before it got here). */
function photoUsable() {
  $('export').disabled = $('auto').disabled = $('exportIG').disabled = false;
  $('exportIG').hidden = $('newPhoto').hidden = false;
}

/** Libreria (lib/library.js): show `p`, a photo decoded earlier and kept (its preview, AutoSetup, maps), without decoding it
 * again: its frame back on the GPU. Its settings are the library's to
 * restore; the render follows them. False when a newer pick replaced it. */
async function adoptPhoto(p) {
  if (exporting) return false;
  const my = ++loadSeq;
  loadingPhoto = true;
  loadAbort?.abort(new Error('decodifica annullata'));
  try {
    while (rendering || exporting || engineBusy || rotBusy) await sleep(20);   // the engine and the GPU frame are shared
    if (my !== loadSeq) return false;
    photo = p;
    bindPreview(p.preview); movieRows();
    if (enginePanicked) dropEngine();   // as loadPhoto
    rotPending = 0;   // the turn is the photo's (photo.rot)
    showPreview({ later: true });
    photoUsable();
    ui2?.photoLoaded(UI2_SNAPSHOT());   // its own history follows (library.js)
    return true;
  } finally {
    if (my === loadSeq) { loadingPhoto = false; if (!rendering && !exporting) setBusy(null); }
  }
}

/** The canvas at the output frame's size (the preview cropped as rendered now), fitted to the screen. */
function sizeView() {
  const { w, h } = outFrame(photo.preview.w, photo.preview.h);
  view.width = w; view.height = h; reel.clear();
  for (const l of [view, reelLayer, peekLayer]) { l.style.width = w + 'px'; l.style.height = h + 'px'; }
  loupe.size();
  drawOverlays();
  fitToScreen();
}
/** Canvas, dust layer, 'before' image and fit for the current photo.preview: a new photo, a turn (`turned`, quarters), a photo developed
 * before (`later`: its first render is what is shown, not the source). */
function showPreview({ turned = 0, later = false } = {}) {
  const first = view.style.display !== 'block';
  if (!first) { pic.keep(); viewport.rest(); }
  peek.drop(); reel.stop(); frames.clear(); frameGen++;   // a new photo or a turn: the frames of the old one can never be asked for again
  loupe.sync(null); dropFullFrame();   // and its full-resolution frame and tiles
  view.style.display = 'block'; $('tools').hidden = false;
  const away = () => { $('empty').style.display = 'none'; };
  if (!first || DESK.matches) away(); else leave($('empty')).then(away);   // the desktop's column comes in beside it: nothing to fade over
  sizeView();
  const before = beforeImage();
  ctx.putImageData(before, 0, 0);
  drawHistogram(before);
  shownCrop = viewCrop(); dissolve = MOTION.large;
  if (turned) { pic.turned(turned); if (!$('cropUI').hidden) enter($('cropUI'), { dur: MOTION.large }); }
  else if (pic.waiting()) return;   // its thumbnail is on its way there (Libreria)
  else if (first) pic.appear();
  else if (later) pic.wait();
  else pic.dissolve(MOTION.quick);
}

// ---------- transform: quarter turns ----------
// The turn is applied at the source (raw.js withRotation / common.js decodeRGBA, forEachStrip): the preview,
// the dodging base, AutoSetup thumbs and the export tiles all see an upright frame of the turned size.
// Sliders and the auto exposure stay (they do not depend on the frame's orientation).
let rotPending = 0, rotBusy = false;
async function rotate(quarters) {
  if (!photo) return;
  rotPending += quarters;
  if (rotBusy) return;   // folded into the running turn
  rotBusy = true;
  try {
    const target = photo;
    while (rotPending) {
      while (rendering || exporting || engineBusy) await sleep(20);
      if (photo !== target) return;   // a new photo arrived during the wait: the turn was for the old one
      const q = rotPending; rotPending = 0;
      const rot = (photo.rot + q + 4) & 3;
      // the preview's own pixels turned (exact copy, no await: an export cannot start in between); a raw's frame is turned
      // as it uploads, its thumbs are looked up by the turn (raw.js)
      const pv = photo.preview, t = turnRGBA(pv.data, pv.w, pv.h, q);
      const preview = { data: t.data, w: t.w, h: t.h, p3: pv.p3 };
      preview.before = new ImageData(preview.data, preview.w, preview.h, preview.p3 ? { colorSpace: 'display-p3' } : undefined);
      if (pv.raw) {
        preview.raw = withRotation(pv.raw, rot);
      }
      bindPreview(preview);
      Object.assign(photo, { rot, preview, hyper: null, hyperBase: null });   // Hyper Tone map: rebuilt from the turned thumb
      for (let i = 0; i < Math.abs(q); i++) cropUI.turn((c) => turnCrop(c, Math.sign(q)));   // the same part of the photo stays cropped
      log(`rotate ${rot * 90}°, preview ${preview.w}x${preview.h}${gpuMemory()}`);
      showPreview({ turned: q }); dissolve = MOTION.quick;
    }
    await render();
  } catch (e) {
    pic.drop();
    log('rotate error: ' + (e?.stack || e));
    status('Errore: ' + (e?.message || e), '', 'La rotazione non è riuscita (tocca qui per il log)');
  } finally {
    rotBusy = false;
    if (rotPending && photo) rotate(0);   // a turn tapped for a newer photo while the old loop was ending
  }
}
/** An edit that lands later (a turn, a scanner, Auto wait for the render in flight), its undo step once it has. An undo still being put
 * on screen goes first; an undo or an export asked for meanwhile waits (landed). */
let landing = 0;
let opening = 0;   // photos of the Libreria or the roll on their way to the screen, their settings and undo with them (whileOpening)
/** `fn` opens a photo. The one asked for is already the one marked, so a film, a scanner or a turn chosen meanwhile is its own: it waits (edit), or its
 * settings, put back at the end, would undo it. `held`: it has settings of its own already, and the dials do not take a value they would lose (skin.js). */
async function whileOpening(fn, held) {
  opening++; if (held) document.body.classList.add('u2opening');
  try { return await fn(); } finally { if (!--opening) document.body.classList.remove('u2opening'); }
}
async function edit(fn) {
  landing++;
  try { while (restoring || opening) { hurry(); await sleep(20); } await fn(); ui2?.edited(); } finally { landing--; }
}
async function landed() { while (landing || restoring || engineBusy || rotBusy) { hurry(); await sleep(20); } }
// The 90° turns (their buttons sit in Raddrizza's header since 4.36)
const turn = (q) => edit(() => rotate(q));
$('rotL').addEventListener('click', () => turn(-1));
$('rotR').addEventListener('click', () => turn(1));

// ---------- transform: Raddrizza (tilt) ----------
// Tape-measure dial (lib/ruler.js) over the hidden #tilt range input: the angle goes into the input pass (lib/tilt.js) of the
// preview and the export. It is relative to the displayed frame, so it stays across the quarter turns (rotations about the same
// centre commute); a new photo and Azzera impostazioni set it to 0. While it is dragged, a ninths grid lies over the frame.
const tiltDial = tiltRuler($('tiltRuler'), $('tilt'), $('tiltOut'), { coasts: false });   // it stays where the finger leaves it: a precise one (user, 2026-12-26)
for (const [id, d] of [['tiltLess', -1], ['tiltMore', 1]]) $(id).onclick = () => { tiltDial.set(+$('tilt').value + d * +$('tilt').step); tiltDial.rest(); };
   // the grid: cropUI.guide, all the time Trasforma is open
$('tilt').addEventListener('input', () => { sliderInput('tilt'); if (photo) render(); });   // a dial drag: the reduced preview too
$('tiltLabel').addEventListener('dblclick', () => tiltDial.set(0));
/** Back to no tilt and the crop the photo starts from (phonelens.js) without a render (new photo: its own first render follows). */
function resetTransform() { $('tilt').value = 0; tiltDial.sync(); cropUI.restore(photo ? cropBase(photo.phone, photo.preview.w, photo.preview.h) : cropBase()); }
/** The controls as `photo`, just opened after `prev`, starts: upright, its crop, and its lens where the sliders still held the last one's. */
function startFrame(prev) {
  if (onMovie()) photo.phone = GAUGES[+$('gauge').value];   // moved while it was decoding
  for (const id of LENS_IDS) if (+$(id).value === lensBase(id, prev?.phone)) $(id).value = lensBase(id, photo.phone);
  $('moment').value = CINE_BASE.moment; movieRows();
  resetTransform();
}


/** Auto for the exposure; `fresh`: a photo just opened with no settings of its own, the scanner's Auto too. */
async function runAuto(fresh = false) {
  // render() returns early while another render / export is in flight: wait first (the engine is shared).
  while (rendering || exporting) await sleep(20);
  const a = autoSetup();
  photo.meterEv = a.meterEv; photo.room = a.room; photo.autoCache = a.auto ? { [autoKey(a.ev)]: a.auto } : {}; photo.inv = null;
  $('ev').value = a.ev;
  syncOutputs();
  photo.opened.v.ev ??= $('ev').value;
  log(`auto: ev ${a.ev} (meter ${a.meterEv})`);
  prepareScanner();
  if (fresh && scanAutoOn()) { if (labScan()) await scanKeys(); else setKeys(null); for (const id of AUTO_KEYS) photo.opened.v[id] = $(id).value; }
  await render();
}

// The scanner's Auto (6.25, lib/scanauto.js): the operator's keys the photo asks for, found on small trial renders. A switch in the Scanner
// tab, remembered: on, every photo opened gets its own, and so does a change of scanner or stock while its keys are still Auto's.
const scanAutoOn = () => store.get('fcf_scanAuto') === '1';
const setKeys = (keys) => { for (const id of AUTO_KEYS) $(id).value = keys?.[id] ?? 0; syncOutputs(); };
/** The keys on the sliders are the ones Auto gave this photo with this scanner and stock (each pair's kept: an undo goes back to them); on Nessuno and on the print, which have
 * none of their own, with any: a photo film after a movie one, a lab after Nessuno, has its own looked for. */
const autoGave = () => photo?.scanKeys?.[`${film}:${scanner}`];
const keysAreAuto = () => (!labScan() ? Object.values(photo?.scanKeys ?? {}) : [autoGave()]).some((a) => a && AUTO_KEYS.every((id) => +$(id).value === a.keys[id]));
/** The keys the shot `s0`'s photo asks for, from small trial renders; `ev100`: sceneEv100. The engine is the caller's to hold. */
async function trialKeys(s0, ev100) {
  const pv = s0.photo.preview, o = outFrame(pv.w, pv.h, s0.crop);
  const k = gpu ? Math.min(1, AUTO_PX / Math.max(o.w, o.h)) : 1;   // the CPU path reads the preview's own pixels
  const frame = k < 1 ? { ...pv, w: Math.round(pv.w * k), h: Math.round(pv.h * k) } : pv, r = outFrame(frame.w, frame.h, s0.crop), buf = new Uint8Array(r.w * r.h * 4);
  const region = { x0: 0, y0: 0, fw: r.w, fh: r.h, W: r.w, H: r.h };
  return scanAuto(async (keys) => {
    const s = { ...s0, u: { ...s0.u, ...keys } };
    syncEngine(s, { region });
    await renderRegion(frame, 0, 0, r.w, r.h, buf, s);
    return tones(buf);
  }, { hyper: s0.scanner === 'frontier' && !onMovie(s0.photo), dim: ev100 < DIM_EV100 });
}
/** Measure and set them (no render). */
async function scanKeys() {
  while (rendering || exporting) await sleep(20);
  if (!photo || !labScan()) return;
  const p = photo, t0 = performance.now(), u0 = ui(), ev100 = await sceneEv100(p);
  while (rendering || exporting) await sleep(20);   // one may have begun during the read
  if (photo !== p) return;
  prepareScanner();
  status('Auto: guardo la foto…');
  rendering = true;   // the engine is shared, as the loupe's tiles take it
  let a;
  try { a = await trialKeys(shot(u0), ev100); } finally { rendering = false; }
  if (photo !== p || AUTO_KEYS.some((id) => +$(id).value !== u0[id])) return;   // another photo, or a key moved by hand meanwhile: that one stays
  (p.scanKeys ??= {})[`${film}:${scanner}`] = a; setKeys(a.keys);
  const f = (t) => t.map(Math.round).join(' ');
  log(`scanner auto: EV100 ${ev100.toFixed(1)} ${JSON.stringify(a.keys)} L* ${f(a.from)} -> ${f(a.to)}, ${a.tries} renders ${Math.round(performance.now() - t0)} ms`);
}
/** `change` (another scanner or stock), then Auto's keys for it when the ones shown are Auto's. */
async function withScanAuto(change) {
  const mine = scanAutoOn() && (keysAreAuto() || AUTO_KEYS.every((id) => +$(id).value === 0));
  await change();
  if (mine && labScan() && !loadingPhoto) { await scanKeys(); await render(); ui2?.redraw(); }
}
/** The switch: on, this photo's keys at once; off, they go back to 0. Moved by hand since, a tap looks for them again: off would show nothing. */
const toggleScanAuto = () => edit(async () => {
  const on = !scanAutoOn() || !keysAreAuto(); store.set('fcf_scanAuto', on ? '1' : '0');
  if (on) await scanKeys(); else setKeys(null);
  await render(); ui2?.redraw();
});

/** The film's exposure the scanner reads: the Esposizione slider (the lab scans the negative it gets: a denser one is not a
 * brighter print, its dark colours are cleaner). */
const scanEv = () => +$('ev').value;

/** What the current scanner needs for this photo at exposure `ev` (default: the slider's; `u`: the sliders the engine is set to), measured once each: the neutral
 * inversion's anchors, the print's lights, or the Frontier / Noritsu AutoSetup. `turning`: Esposizione is under the finger: between two measured knots, EV_KNOT apart (a measure
 * is ~28 ms of the main thread, and there was one every 0.1 EV); the render at rest measures its own. */
const EV_KNOT = 0.5;
const measureScanner = (e, s) => (neutralScan(s.scanner) ? v4Anchors(e, s) : labScan(s.scanner) ? autoSetup(e, s).auto : s.scanner === 'slide' ? NO_AUTO : printLights(e, s));   // a slide is as it was exposed
// The knots Esposizione will need first, measured at rest, one at a time: its first touch measured two in one go, before its first
// frame. Kept apart from photo.autoCache, by what they were measured with (the film's own halation is in them, no other slider), and
// taken only by the drag that asks for one: the same numbers it would measure itself.
const knotKey = (e, s) => `${autoKey(e, s)}:${s.u.halation}`;
let knotTimer = 0;
function warmKnots(wait = HYPER_REST_MS) {
  clearTimeout(knotTimer);
  if (!gpu || !photo) return;
  knotTimer = setTimeout(() => {
    if (!photo) return;   // taken away meanwhile
    if (!idle()) { warmKnots(); return; }
    const s = shot(), ev = s.u.ev, a = Math.floor(ev / EV_KNOT) * EV_KNOT, { min, max } = $('ev');
    const e = [ev - a < 1e-6 ? a - EV_KNOT : a, a + EV_KNOT].find((k) => k >= +min && k <= +max && !photo.autoCache[autoKey(k, s)] && !photo.knots?.[knotKey(k, s)]);
    if (e === undefined) return;
    (photo.knots ??= {})[knotKey(e, s)] = measureScanner(e, s);
    syncEngine(s);   // the render's own parameters back (Nessuno's measure takes the grain off): the next slider does not pay for it
    warmKnots(0);
  }, wait);
}
function prepareScanner(ev = scanEv(), u = ui(), s = shot(u), turning = false) {
  const { photo: p } = s, key = autoKey(ev, s), none = neutralScan(s.scanner), quiet = p !== photo;   // a roll's thumbnail (developThumb): not in the log
  const measure = (e) => p.autoCache[autoKey(e, s)] ??= p.knots?.[knotKey(e, s)] ?? measureScanner(e, s);
  const put = (m, k = key) => { if (none) p.inv = { ...m, key: k }; else p.auto = m; };
  if (turning && !p.autoCache[key]) {
    const a = Math.floor(ev / EV_KNOT) * EV_KNOT, f = (ev - a) / EV_KNOT, mix = (x, y) => (Array.isArray(x) ? x.map((v, i) => mix(v, y[i])) : x + (y - x) * f);
    if (f > 1e-6 && f < 1 - 1e-6) {
      const m = measure(a), n = measure(a + EV_KNOT);
      put(none ? Object.fromEntries(Object.keys(m).map((k) => [k, mix(m[k], n[k])])) : mix(m, n), `${key}~`); return;
    }
  }
  const known = p.autoCache[key];
  put(measure(ev));
  if (known || quiet) return;
  if (none) { const f = (v) => v.map((x) => x.toFixed(2)).join('/'); log(`scanner none: density black ${f(p.inv.lo)} white ${f(p.inv.hi)} mid ${p.inv.xm.toFixed(2)}`); }
  else log(`scanner ${s.scanner}: ${labScan(s.scanner) ? 'autosetup' : 'lights'} ${p.auto.map((v) => v.toFixed(3)).join(' ')}`);
}

// ---------- scanner (Scanner tab) ----------
// 'none': the negative read in narrow bands and inverted neutrally (the film alone); 'frontier': the Frontier SP-3000 model on
// the same negative; 'noritsu': the same scanner model with a Noritsu's tone, colour
// and AutoSetup (V4_NORITSU, fitted on real Noritsu scans); 'print': a movie negative's own way, 'slide': a slide's, the only one (films.js readersOf). Both choices are remembered.
const SCANNERS = ['none', 'frontier', 'noritsu'];
let scanChoice = SCANNERS.includes(store.get('fcf_scanner')) ? store.get('fcf_scanner') : 'none';
let cineScan = store.get('fcf_cineScan') === 'none' ? 'none' : 'print';   // a movie stock's: printed, unless Nessuno was chosen
let scanner = 'none';   // the one the stock is read with (films.js scannerFor); set by showScanner alone
function neutralScan(s = scanner) { return s === 'none'; }
function labScan(s = scanner) { return s === 'frontier' || s === 'noritsu'; }
const autoKey = (ev, s = { film, scanner }) => `${s.film}:${s.scanner}:${ev}`;   // the scanner's setup: the stock, the scanner, the exposure
/** `lab` is the choice for the photo films, `cine` for the movie ones: the one the stock is read with is shown (its buttons and its own rows); no engine change. */
function showScanner(lab = scanChoice, cine = cineScan) {
  scanChoice = lab; store.set('fcf_scanner', lab);
  cineScan = cine; store.set('fcf_cineScan', cine);
  scanner = scannerFor(film, lab, cine);
  for (const b of document.querySelectorAll('[data-scanner]')) { b.setAttribute('aria-checked', String(b.dataset.scanner === scanner)); b.hidden = !readersOf(film).includes(b.dataset.scanner); }
  $('frontierRows').hidden = scanner !== 'frontier';   // Hyper Tone / Hyper Sharpness are the Frontier's
  $('labRows').hidden = !labScan();   // the operator's keys of a lab scanner (Frontier, Noritsu)
  $('neutralRows').hidden = labScan();   // Luminosità: the neutral inversion's mid grey, and the print's
}
/** A change of stock or scanner (`change`: sets them): applied once the engine is idle, then the scanner's measurements of the
 * photo for it, a render. A scanner keeps the engine (each update is complete, spektrafilm-wasm Engine.update) and so the developed
 * film: only the scan runs again. A stock is fixed at construction: syncEngine builds its engine. */
async function switchEngine(change) {
  engineBusy++;   // an export waits for the switch
  try {
    while (rendering || exporting) await sleep(20);   // the engine is shared
    change();
    if (!photo || loadingPhoto) return;   // a photo still loading measures for them in its own runAuto (syncEngine: the stock)
    prepareScanner();
  } finally { engineBusy--; }
  dissolve ||= MOTION.standard;
  render();
}
const setScanner = (lab, cine) => switchEngine(() => showScanner(lab, cine));
for (const b of document.querySelectorAll('[data-scanner]')) b.addEventListener('click', () => {
  edit(async () => {   // compared once it lands: another photo or stock may be on its way
    const s = b.dataset.scanner;
    if (s === scanner) return;
    await withScanAuto(() => (choosesCine(film) ? setScanner(undefined, s) : setScanner(s)));
  });
});

// ---------- film stock (Base > Pellicola; lib/films.js) ----------
// The choice is remembered, like the scanner's, and is part of the edit state (undo, Libreria, a preset's look).
let film = filmOf(store.get('fcf_film')).id;
let filmSeq = 0;   // the last stock asked for: a slower profile fetch for an earlier tap does not win
function showFilm(id) { film = id; store.set('fcf_film', id); $('stock').value = id; showScanner(); if (photo) syncOutputs(); }
showScanner();
// A profile's fetch may hang (weak signal): alone it is waited for, but what else is asked meanwhile (an undo, an export, a turn, another photo)
// waits PROFILE_GRACE more, ms (a choice: a fetch that works takes less), then the stock on screen stays.
const PROFILE_GRACE = 1000;
const profileWaits = new Set();
/** Stock `id`'s profile here: true, or false when it could not be had (offline, or given up: hurry). */
function fetchProfile(id) {
  return new Promise((done) => {
    let timer = 0;
    const end = (ok) => { clearTimeout(timer); profileWaits.delete(soon); done(ok); };
    const soon = () => { timer ||= setTimeout(() => { log(`film ${id}: still not here, given up`); end(false); }, PROFILE_GRACE); };
    profileWaits.add(soon);
    if (restoreNext) soon();   // asked for before this wait began
    loadFilm(id).then(() => end(true), (e) => { log(`film ${id}: ${e?.message || e}`); end(false); });
  });
}
const hurry = () => { for (const soon of profileWaits) soon(); };
/** Stock `id` for the photo (its profile fetched the first time); the one on screen stays when it could not be loaded. */
async function setFilm(id) {
  const my = ++filmSeq;   // also back to the stock on screen: another one's profile still on the way does not land over it
  if (id === film) return;
  $('stock').value = id;   // the choice shows at once; the render follows the profile
  const here = await fetchProfile(id);
  if (my !== filmSeq) return;
  if (!here) { $('stock').value = film; ui2?.redraw(); status('Pellicola non disponibile (sei offline?)'); return; }
  await withScanAuto(() => switchEngine(() => { if (photo && !loadingPhoto) $('ev').value = evOnFilm($('ev').value, film, id, photo); showFilm(id); }));
  log(`film ${id}`);
}
$('stock').innerHTML = [['Colore', false], ['Bianco e nero', true]].map(([name, bw]) => `<optgroup label="${name}">${
  FILMS.filter((f) => !!f.grain.bw === bw).map((f) => `<option value="${f.id}">${f.short}</option>`).join('')}</optgroup>`).join('');
$('stock').value = film;
// an edit like the scanner's: an undo, an export or another photo asked for meanwhile waits for it (its profile may need a fetch first)
$('stock').addEventListener('change', () => { const id = $('stock').value; edit(() => setFilm(id)); });

// ---------- video ----------
// A video is a photo that runs (user, 2026-12-28: "uguale a quello che abbiamo sulla nostra app per le foto"): one of its frames is opened, framed and edited as
// any photo; its film is a movie camera's (lib/cine.js, in photo.phone: the kind of thing the photo is). A few of its frames run in place of the still
// one while nothing is touched (reel); the export develops them all with the same shot. What the scanner measured on the open frame holds for the clip:
// measured on each, the picture would breathe. Hyper Tone alone is mapped on each frame (8.17): it follows what moves, and with
// the gain and the scanner's keys held it moves with nothing else. Around it the frames a movie can have (FRAME_MOVIE) and the mat; no still dust.
let movieLib = null;
/** lib/movie.js, with the first video. */
const movies = () => (movieLib ??= import(`./lib/movie.js${new URL(import.meta.url).search}`).catch((e) => { movieLib = null; log(`movie.js: ${e?.message || e}`); throw new Error('Per il primo video serve la rete: ora non è raggiungibile'); }));
const onMovie = (p = photo) => !!p && isMovie(p.file);
/** What `file` starts from (phonelens.js): a phone's photo, a video's gauge (its Formato), or neither. */
const kindOf = async (file, gauge) => (isMovie(file) ? GAUGES[gauge] : isPhone(file));
/** The rows a video has of its own, and those it does not have. */
function movieRows() {
  const on = onMovie(), row = (id) => $(id).closest('.row');
  document.body.classList.toggle('movie', on);
  for (const id of Object.keys(CINE_BASE)) row(id).hidden = !on;
  row('dust').hidden = on;
  ui2?.matKind(on);
  if (on) $('moment').dataset.step = momentStep(photo.seconds);
}
/** Another Formato: its lens and its frame in place of the last one's, where they had not been moved. */
function gaugeMoved() {
  if (!onMovie()) return;
  const was = photo.phone, now = GAUGES[+$('gauge').value], { w, h } = photo.preview;
  if (was === now) return;
  photo.phone = now;
  for (const id of LENS_IDS) if (Math.abs(+$(id).value - lensBase(id, was)) < 1e-6) $(id).value = lensBase(id, now);
  if (!cropMoved(cropUI.state(), was, w, h)) cropUI.restore(cropBase(now, w, h));
  syncOutputs();
}
let seekSeq = 0;   // the last moment asked for: a slower read of an earlier one does not land over it
/** The frame at Punto in place of the one on screen, its own Auto where the exposure was Auto's. `show`: rendered here (else by who asks). */
async function seekMovie(show = true) {
  const p = photo, at = +$('moment').value, my = ++seekSeq;
  if (!onMovie() || at === p.at) return;
  while (exporting) await sleep(20);   // not a second decoder beside the export's
  if (photo !== p || my !== seekSeq) return;
  let bmp;
  try { bmp = await decodeFull(p.file, at); } catch (e) {
    if (photo === p && my === seekSeq) { $('moment').value = p.at; syncOutputs(); ui2?.redraw(); }   // the frame on screen stays, and its place
    throw e;
  }
  while (rendering || exporting) await sleep(20);
  if (photo !== p || my !== seekSeq) { bmp.close(); return; }
  const preview = decodeRGBA(bmp, PREVIEW_LONG_SIDE, p.rot); bmp.close();
  preview.before = new ImageData(preview.data, preview.w, preview.h, preview.p3 ? { colorSpace: 'display-p3' } : undefined);
  const auto = Math.abs(+$('ev').value - evBase()) < 0.05;
  Object.assign(p, { at, preview, inv: null, autoCache: {}, knots: null, hyper: null, hyperBase: null });
  bindPreview(preview); frames.clear(); frameGen++;
  const a = autoSetup(); p.meterEv = a.meterEv; p.room = a.room;
  if (show && auto) $('ev').value = a.ev;
  syncOutputs();
  if (show) await render();
}
const seeds = (p, n) => (p.grainSeed + Math.imul(n + 1, 0x9e3779b1)) >>> 0;   // every frame of film has its own grain
/** The shot of the running film: the photo as it is now, since another Formato or Punto chosen during an export changes the one on screen, and Usura, which only it reads. */
const movieShot = (u, crop) => ({ ...shot(u, crop), photo: { ...photo }, wear: +$('wear').value * WEAR_FULL });
/** How the shot `s`'s film goes through the camera, its frames read at W x H: { w, h (the video's: even, w a multiple of STRIDE), frames: n of them, each with its place and its wear }. */
function runOf(s, W, H, n) {
  const o = outFrame(W, H, s.crop), g = s.photo.phone, { wear } = s, k = Math.max(o.w, o.h) / (g.mm * 1000), down = (v, n) => n * Math.floor(v / n);
  const { reach } = wearOf(g, wear, 0, 1, 1, k), w = down(o.w - 2 * reach, STRIDE), h = down(o.h - 2 * reach, 2), gate = wearOf(g, wear, s.photo.grainSeed, w, h, k);   // room for the gate's play inside the crop
  return { w, h, frames: Array.from({ length: n }, () => { const f = gate.next(); return { ...f, crop: { x: (o.ox + reach + f.dx) / W, y: (o.oy + reach + f.dy) / H, w: w / W, h: h / H } }; }) };
}
/** Frame `n` of the run, its pixels in `pv` (as a preview), developed into `px` (RGBA). `leak`: leakAt's. */
async function developFrame(s, pv, run, n, px, leak) {
  const f = run.frames[n], { w, h } = run, u = { ...s.u, ev: s.u.ev + f.ev, leak: s.u.leak * leak.amount, leakDraw: s.u.leakDraw + leak.n };
  pv.grit = frameGrit(pv, s.photo.preview);
  const one = { ...s, u, crop: f.crop, photo: { ...s.photo, preview: pv, hyperBase: null, hyper: null, hyperArr: null, grainSeed: seeds(s.photo, n), leakSeed: s.photo.grainSeed } };
  syncEngine(one, { region: { x0: 0, y0: 0, fw: w, fh: h, W: w, H: h }, filmCache: false });
  await renderRegion(pv, 0, 0, w, h, new Uint8Array(px.buffer), one);
  drawMarks(px, w, h, f.marks, s.scanner);
}

// The preview runs (user, 2026-12-28: "invece di una foto statica in anteprima, è quella piccola anteprima"): REEL_N frames from the open one on, as large as it is (at
// 640 px, a phone's screen drew them 2.4 times larger: "così tanta sfocatura", user, 2026-12-28), round and round. Any render stops it (the still frame answers a finger at once) and it starts again REEL_REST_MS after the last, each frame on screen as soon as it is developed, at speed once they are all there (8.18: waiting for the twelve it stood still for a second and more); one frame alone while the crop is edited.
const REEL_N = 12, REEL_REST_MS = 250;   // choices: half a second of film (the developed ones held: ~75 MB at 1440 x 1080; the clip's own are read again each time, not kept), between two steps of a slider
const reel = (() => {
  let timer = 0, turn = 0, shots = [], my = 0, reading = null, up = false;   // up: on screen, or coming
  const c = reelLayer.getContext('2d', { colorSpace: OUT_SPACE });
  const may = () => gpu && onMovie() && photo.after && !cropUI.editing() && !showingBefore && document.visibilityState === 'visible';
  const seen = () => !document.body.matches('.u2roll, .lblib');   // not behind the roll's sheet or the Libreria
  // it comes and goes over the still frame as a fade; at once where what is under it changes size (sizeView)
  const clear = () => { up = false; settle(reelLayer); reelLayer.style.display = 'none'; reelLayer.width = reelLayer.height = 0; };   // its memory too (iOS)
  const hide = () => { clearInterval(turn); turn = 0; shots = []; if (!up) return; up = false; leave(reelLayer).then((gone) => { if (gone) clear(); }); };
  const rise = () => { if (up) return; up = true; reelLayer.style.display = 'block'; enter(reelLayer); };
  const put = (img) => { if (reelLayer.width !== img.width || reelLayer.height !== img.height) { reelLayer.width = img.width; reelLayer.height = img.height; } c.putImageData(img, 0, 0); rise(); };
  async function start() {
    timer = 0;
    if (!may()) return;
    if (!idle() || !seen()) { soon(); return; }
    const run = ++my, p = photo, live = () => run === my && photo === p && may(), { fps } = p.phone;
    try {
      const { openClip, pickFrames, pixelsOf, readFrames } = await movies(), clip = await openClip(p.file, log);
      if (!live()) return;
      const s = movieShot(), list = pickFrames(clip, fps, p.at, REEL_N), next = [], ac = reading = new AbortController();
      let film = null;
      await readFrames(clip, list, Math.min(1, Math.max(p.preview.w, p.preview.h) / Math.max(clip.w, clip.h)), p.rot, ac.signal, async (x, n) => {
        while (live() && (!idle() || peek.waits())) await sleep(20);
        if (!live()) return;   // stopped: the signal ends the reading
        const pv = pixelsOf(x); film ??= runOf(s, pv.w, pv.h, list.length);
        const img = new ImageData(film.w, film.h, { colorSpace: OUT_SPACE });
        rendering = true;   // held as by a render, as developThumb
        try { await developFrame(s, pv, film, n, img.data, { amount: 1, n: 0 }); } finally { rendering = false; if (dirty) render(); }
        next.push(img);
        if (live() && seen()) put(img);
      });
      if (!live() || !next.length) return;
      shots = next;
      let i = 0;
      const step = () => { if (seen()) put(shots[i++ % shots.length]); };
      step(); turn = setInterval(step, 1000 / fps);
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) enginePanicked = true;   // as render
      if (live()) log(`reel: ${e?.message || e}`);
    }
  }
  function soon() { clearTimeout(timer); if (onMovie()) timer = setTimeout(start, REEL_REST_MS); }
  function stop() { my++; clearTimeout(timer); reading?.abort(new Error('altra anteprima')); hide(); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); else stop(); });
  return { soon, clear, stop, /** One of the export's frames. */ show(img) { if (!may()) return; clearInterval(turn); put(img); } };
})();
$('gauge').addEventListener('input', gaugeMoved, true);
$('wear').addEventListener('input', () => { reel.stop(); reel.soon(); });
$('moment').addEventListener('change', () => edit(() => withScanAuto(() => seekMovie())).catch((e) => { log('seek error: ' + (e?.stack || e)); status('Errore: ' + (e?.message || e), '', 'Quel punto del video non si apre'); }));

/** What is around the finished video, as around a photo (exportFull): its film's frame and its mat, the same on every frame. `e`: { style, fo, bFrac, ratio, mat, seed }. */
function marginsOf(e, w, h) {
  const f = frameMargins(e.style, w, h, e.fo.width), W = w + 2 * f.mx, H = h + 2 * f.my, m = matMargins(W, H, e.bFrac, e.ratio);
  return { ...f, W, H, x: m.x, y: m.y, w: W + 2 * m.x, h: H + 2 * m.y };
}
/** The whole for pictures of w x h: { w, h (an encoder's: even, w a multiple of STRIDE; what is over goes from the edges), put(px): the picture laid in, the RGBA of the whole }. */
function surround(e, w, h) {
  const m = marginsOf(e, w, h);
  if (m.w === w && m.h === h) return { w, h, put: (px) => px };
  const W = STRIDE * Math.floor(m.w / STRIDE), H = 2 * Math.floor(m.h / 2), ox = m.x - ((m.w - W) >> 1), oy = m.y - ((m.h - H) >> 1), px0 = ox + m.mx, py0 = oy + m.my;   // where the frame's canvas starts, and the picture
  const out = new Uint8ClampedArray(W * H * 4), film = new Uint8ClampedArray(m.W * m.H * 4), at = [], lay = (i, j) => { const t = film[j + 3] / 255; for (let c = 0; c < 3; c++) out[i + c] += (film[j + c] - out[i + c]) * t; };
  for (let i = 0; i < out.length; i += 4) { out.set(e.mat, i); out[i + 3] = 255; }
  drawFrame(film, e.style, e.seed, w, h, 0, 0, m.W, m.H, e.fo);
  for (let y = 0, j = 0; y < m.H; y++) for (let x = 0; x < m.W; x++, j += 4) {
    const X = ox + x, Y = oy + y;
    if (!film[j + 3] || X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const i = 4 * (Y * W + X);
    if (x >= m.mx && x < m.mx + w && y >= m.my && y < m.my + h) at.push(i, j); else lay(i, j);   // over the picture (the gate's edge): on every frame
  }
  const x0 = Math.max(0, -px0), x1 = Math.min(w, W - px0);
  return { w: W, h: H, put(px) {
    for (let y = Math.max(0, -py0), n = Math.min(h, H - py0); y < n; y++) out.set(px.subarray(4 * (y * w + x0), 4 * (y * w + x1)), 4 * ((py0 + y) * W + px0 + x0));
    for (let k = 0; k < at.length; k += 2) lay(at[k], at[k + 1]);
    return out;
  } };
}
/** Every frame of the video with the shot on screen, its sound beside it. `deliver`: exportFull's. */
let movieStop = null;
const SHOW_EVERY = 8;   // one developed frame in eight is shown as it goes (a choice)
async function exportMovie(deliver) {
  if (!photo || exporting || loadingPhoto) return;
  const { signal } = movieStop = new AbortController();   // Ferma is there from the tap on
  await landed();
  if (!photo || exporting || loadingPhoto) return;
  exporting = true; lockExport(true); setBusy('export video', true);
  reel.stop(); frames.clear();   // minutes of work: nothing kept beside it
  let out = null, left = false;
  const leaves = () => { left ||= document.visibilityState === 'hidden'; };
  document.addEventListener('visibilitychange', leaves);
  try {
    const key = exportKey(), u = ui(), crop = cropUI.crop(), e = { style: frameStyle(), fo: frameOpts(), bFrac: borderFrac(), ratio: matRatio(), mat: matColour(), seed: photo.grainSeed };
    while (rendering) await sleep(20);
    prepareScanner(u.ev, u);
    const s = movieShot(u, crop), { file, rot, phone: { fps } } = s.photo, name = `${photoName()}_${filmOf(s.film).tag}.mp4`, t0 = performance.now();
    status('Esporto: leggo il video…');
    const { LONG_SIDE, SHORT_SIDE, openClip, openWriter, pickFrames, pixelsOf, readFrames } = await movies(), clip = await openClip(file, log);
    signal.throwIfAborted();
    if (gpu) sf.drop_films();
    const list = pickFrames(clip, fps), turned = rot & 1, cw = (turned ? clip.h : clip.w) * crop.w, ch = (turned ? clip.w : clip.h) * crop.h;
    const all = marginsOf(e, cw, ch), scale = Math.min(1, SHORT_SIDE / Math.min(all.w, all.h), all.w > cw || all.h > ch ? LONG_SIDE / Math.max(all.w, all.h) : 1);   // the whole of a video's size, the picture smaller in it
    let run = null, whole = null, px = null, from = 0;
    await awake(() => readFrames(clip, list, scale, rot, signal, async (c, n) => {
      const pv = pixelsOf(c);
      if (!run) {
        run = runOf(s, pv.w, pv.h, list.length); px = new ImageData(run.w, run.h, { colorSpace: OUT_SPACE });
        whole = surround(e, run.w, run.h); out = await openWriter(clip, whole.w, whole.h, fps, name, log);
      }
      await developFrame(s, pv, run, n, px.data, leakAt(list[n].at / 1e6, clip.seconds, s.photo.grainSeed));
      await out.add(whole.put(px.data), list[n].at);
      if (n % SHOW_EVERY === 0) reel.show(px);
      if (!n) from = performance.now();   // the first one also compiles the shaders
      else status(`Esporto video ${whole.w}×${whole.h}: fotogramma ${n + 1}/${list.length}, mancano ${Math.ceil((performance.now() - from) / n * (list.length - n - 1) / 1000)} s`);
    }));
    const made = await out.close(); out = null;
    const secs = (performance.now() - t0) / 1000;
    log(`export video ${whole.w}x${whole.h} ${list.length} frames at ${fps} fps, ${(made.size / 1e6).toFixed(1)} MB in ${secs.toFixed(1)} s (${Math.round(1000 * secs / list.length)} ms a frame)`);
    status(`Esportato: ${whole.w}×${whole.h}, ${(made.size / 1e6).toFixed(1)} MB in ${secs.toFixed(1)} s`);
    deliver(new Blob([made], { type: 'video/mp4' }), name, key);
  } catch (e) {
    await out?.cancel();
    if (signal.aborted) status('Fermato');
    else { log('export error: ' + (e?.stack || e)); status('Export fallito: ' + (e?.message || e) + ' (tocca qui per il log)', '', e?.name === 'Error' && /spazio/.test(e.message) ? e.message : e?.name === 'QuotaExceededError' ? 'Lo spazio su questo dispositivo è finito: il video non è stato salvato'
      : left ? 'Il video si è fermato quando hai lasciato questa pagina: tienila aperta e riprova' : 'Video non riuscito, riprova (tocca qui per il log)'); }
  } finally {
    document.removeEventListener('visibilitychange', leaves); reel.stop();
    movieStop = null; setBusy(null); exporting = false; lockExport(false);
    if (engine) syncEngine(shot());
    if (dirty) render(); else reel.soon();   // (a render's own line would hide the one just said)
  }
}

// ---------- export ----------
/** The controls an export must not meet, off while it runs. */
const lockExport = (on) => { for (const id of ['export', 'exportIG', 'auto', 'newPhoto', 'pick', 'rotL', 'rotR']) $(id).disabled = on; };
// Full resolution rendered in tiles, one strip of tiles at a time; each strip
// is streamed to jpegli in a worker (lib/encoder.js) and dropped. Neither the full float image
// nor the full RGB image ever exists (in JS, wasm or on the GPU).
// Each tile keeps the frame's physical pixel size (film_format_mm scaled to the
// tile) and the same engine parameters as the preview, with an overlap margin cropped away.
startEncoder();
// Export JPEG quality (File tab): only read by exportFull, never re-renders. Double tap the label: back to the default.
{
  const q = $('quality'), out = () => { q.nextElementSibling.textContent = `${q.value}%`; };
  q.addEventListener('input', out);
  q.previousElementSibling.addEventListener('dblclick', () => { q.value = JPEG_QUALITY_DEFAULT; out(); });
  out();
}

// The mat (Bordo bianco, IG canvas) is pure white (user, v4.10): it was the scanner's own paper white, ~244 / 244 / 246 on the
// Frontier, which read as a grey-blue border; the photo's brightest whites may now look a touch less white beside it.
const MAT_WHITE = [255, 255, 255];
/** The export's mat: its width as a fraction of the long side and its colour. UI 2: its border slider (0 = none, % of the long
 * side) and colour (#borderPct / #borderColor, lib/ui2.js); classic: the switch, BORDER_FRACTION, white. */
const borderFrac = () => (UI2 && $('borderPct') ? +$('borderPct').value / 100 : $('border').checked ? BORDER_FRACTION : 0);
/** The format the mat brings the file to (width / height), 0 the photo's own. */
const matRatio = () => (UI2 ? +$('matRatio').value : 0);
/** '#rrggbb' as [r, g, b] (0-255), or `fallback`. */
const hexRgb = (h, fallback) => (h && /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : fallback);
const matColour = () => (UI2 ? hexRgb($('borderColor')?.value, MAT_WHITE) : MAT_WHITE);

// `ig`: Instagram export (v3.27, any orientation): an IG_W × IG_H (3:4) sRGB canvas, the whole photo fitted inside it (mat colour
// around, so Instagram never crops it), rendered at IG_SUPER × the posted size, then Lanczos-downscaled in linear light and
// output-sharpened for screen (lib/igout.js), like Lightroom's Resize to fit + Sharpen for Screen.
/** The photo's full size as turned (the export's and the loupe's frame before the crop), px. */
function fullSize() {
  const rawPv = photo.preview.raw, size = photo.size, turned = (photo.rot || 0) & 1;
  return { fw: rawPv ? rawPv.fullW : turned ? size.h : size.w, fh: rawPv ? rawPv.fullH : turned ? size.w : size.h };
}
/** The export's scale of the full frame (and the loupe's: its tiles are the export's): native up to MAX_EXPORT_PIXELS of the
 * frame cropped to `c`. */
function exportScale(c = viewCrop()) {
  const { fw, fh } = fullSize();
  return Math.min(1, Math.sqrt(MAX_EXPORT_PIXELS / (fw * c.w * fh * c.h)));
}

// The full-resolution frame (5.5): the photo decoded again at `scale` of its full size, in the GPU's FULL_SLOT (the CPU path:
// its pixels in JS). Kept (photo.full) while the photo, its turn and the scale stay, so the loupe's tiles and an export share
// one decode (a 12 MP raw: seconds, 97 MB of half floats on the GPU); dropFullFrame gives it up (a new photo or turn, an export
// the loupe does not need). One decode at a time (fullQueue): two would write the same slot.
// A raw decode still running for a frame given up, or when another photo is opened from the zoomed view (loadPhoto), is stopped
// there and then (fullAbort): the two decodes were in memory together.
let fullQueue = Promise.resolve(), fullGen = 0, fullAbort = null;
const SUPERSEDED = new Error('frame superseded');
function fullFrame(scale) {
  const run = fullQueue.then(() => loadFullFrame(scale));
  fullQueue = run.catch(() => {});
  return run;
}
async function loadFullFrame(scale) {
  const p = photo, rot = p.rot || 0;
  if (gpu && p.full?.scale === scale && p.full.rot === rot) return p.full.frame;
  dropFullFrame();
  await smallDecode?.catch(() => {});   // a thumbnail being read (smallOf): not two whole decodes at once
  if (photo !== p) throw SUPERSEDED;
  const gen = fullGen, live = () => gen === fullGen, { fw, fh } = fullSize(), longCap = Math.round(Math.max(fw, fh) * scale);
  let frame;
  if (p.preview.raw) {
    // decoded at full size, uploaded as it decodes (half-float strips from the worker: raw.js loadRaw `sink`)
    const raw = await loadRaw(p.file, scale < 1 ? longCap : undefined, rot, { sink: frameSlot(FULL_SLOT, live), signal: (fullAbort = new AbortController()).signal });
    log(`full frame raw ${raw.w}x${raw.h} (${raw.decodedIn})`);
    frame = { data: null, w: raw.w, h: raw.h, p3: true, raw: true, slot: FULL_SLOT };
  } else {
    const bitmap = await decodeFull(p.file);
    try {
      if (!live()) throw SUPERSEDED;
      if (gpu) {
        // Decoded and uploaded a strip at a time, so the full frame (~50 MB at 12 MP, plus its canvas) is never in memory.
        const k = Math.min(1, longCap / Math.max(fw, fh));
        frame = { data: null, w: Math.round(fw * k), h: Math.round(fh * k), p3: false, slot: FULL_SLOT };
        sf.alloc_frame(FULL_SLOT, frame.w, frame.h);
        forEachStrip(bitmap, (data, y0, rows, p3) => { sf.set_frame_rows(FULL_SLOT, data, y0); frame.p3 = p3; }, rot, longCap);
      } else frame = { ...decodeRGBA(bitmap, longCap, rot), slot: FULL_SLOT };
    } finally { bitmap.close(); }
  }
  if (gpu && live() && photo === p && (p.rot || 0) === rot) p.full = { frame, scale, rot };
  return frame;
}
/** Give the full frame up: its GPU slot freed, a decode still streaming into it stopped (frameSlot `live`). */
function dropFullFrame() {
  fullGen++;
  fullAbort?.abort(SUPERSEDED); fullAbort = null;
  if (photo) photo.full = null;
  if (gpu) sf.free_frame(FULL_SLOT);
}

/** Render the export tile of the shot `s` at (tx, ty) of `frame`'s output frame (outFrame): its EXPORT_TILE core with EXPORT_PAD around (the
 * engine's halation and DIR reach across the seam), into `buf` (reused when big enough). The export's and the loupe's tiles. */
async function renderTile(frame, s, tx, ty, buf) {
  const { w, h } = outFrame(frame.w, frame.h, s.crop);
  const x0 = Math.max(0, tx - EXPORT_PAD), y0 = Math.max(0, ty - EXPORT_PAD);
  const tw = Math.min(w, tx + EXPORT_TILE + EXPORT_PAD) - x0, th = Math.min(h, ty + EXPORT_TILE + EXPORT_PAD) - y0;
  syncEngine(s, { tileMm: FRAME_UM / 1000 * Math.max(tw, th) / Math.max(w, h), region: { x0, y0, fw: tw, fh: th, W: w, H: h } });   // frame_px = the tile's dims: film_format_mm is already scaled to the tile, the engine's grain pitch is film_format_mm / max(frame_px)
  if (!(buf?.length >= tw * th * 4)) buf = new Uint8Array(tw * th * 4);
  const tile = buf.subarray(0, tw * th * 4);
  await renderRegion(frame, x0, y0, tw, th, tile, s);
  return { tile, buf, x0, y0, tw, th };
}

/** The export's one reading of the controls: nothing after it looks at them again. The crop is the box, also while it is edited (the
 * screen then shows the whole frame: viewCrop; until 6.14 so did the export). */
function exportState() {
  const { w, h } = photo.preview, crop = cropUI.crop();
  return { key: exportKey(), u: ui(), crop, dust: dustAmount(), dustD: dustMarks(outFrame(w, h, crop)), style: frameStyle(), fo: frameOpts(),
    bFrac: borderFrac(), ratio: matRatio(), mat: matColour(), quality: +$('quality').value };
}
/** Which picture an export made now would give (a string): the photo, its edits, its dust, the JPEG quality. An export's file goes
 * with its own (deliver), so that UI 2 knows a file made before a change or of another photo. */
function exportKey() {
  const { cropFormat: _, cropPortrait: __, ...edits } = UI2_SNAPSHOT();   // the format's name changes no pixel
  return JSON.stringify([photo?.grainSeed, dustAmount() > 0 && photo?.dustSeed, $('quality').value, edits]);
}

/** The photo's file name without its extension. */
const photoName = () => (photo.file.name || 'foto').replace(/\.[^.]+$/, '');

/** `deliver(blob, name, key)`: what to do with the file (`key`: exportKey as it started). */
async function exportFull(ig = false, deliver = download) {
  if (onMovie()) return exportMovie(deliver);
  // not during a photo load: its decode and the export's would be in memory together
  if (!photo || exporting || loadingPhoto) return;
  await landed();   // a pending stock / scanner switch, turn or undo must land before the snapshot
  if (!photo || exporting || loadingPhoto) return;
  exporting = true;
  lockExport(true);
  setBusy('export', true);
  let enc = null;
  try {   // from `exporting = true` on: anything that throws must reach the finally (it re-enables the buttons)
    const ex = exportState();   // before the first wait: the export is of what the controls say now
    // A preview render in flight shares the engine and the GPU frame: let it finish first.
    while (rendering) await sleep(20);
    prepareScanner(ex.u.ev, ex.u);   // (cached) an Esposizione that render had not reached yet: its loop stops for the export
    const s = shot(ex.u, ex.crop), { dust, dustD, style, fo, bFrac, ratio, mat, quality } = ex, fseed = photo.grainSeed;   // fixed for every tile and strip
    const t0 = performance.now();
    const { fw, fh } = fullSize(), c = s.crop, cw = fw * c.w, chh = fh * c.h;   // the output frame (Ritaglia) at full resolution
    // IG: the posted image (iw × ih) fits inside the canvas with a bFrac mat; the film renders at IG_SUPER × that.
    const fm = frameMargins(style, cw, chh, fo.width), ecw = cw + 2 * fm.mx, ech = chh + 2 * fm.my;   // with the film frame (Cornice)
    const igFit = ig ? fitInside(ecw, ech, IG_W, IG_H, Math.round(bFrac * IG_H)) : null;
    const scale = ig ? Math.min(1, IG_SUPER * Math.max(igFit.iw, igFit.ih) / Math.max(ecw, ech)) : exportScale(c);
    enc = await openEncoder();   // before the decode: a dead encoder fails the export at once
    status('Esporto: decodifica…');
    if (gpu) sf.drop_films();   // the preview's, ~72 MB: the decode and the tiles are the most the page ever holds
    const frame = await fullFrame(scale);   // { data (CPU path only), w, h, p3, raw, slot }
    const { w, h } = outFrame(frame.w, frame.h, c), { p3 } = frame;   // the output frame: the crop of the decoded source
    // v3.36: the mat keeps the photo's aspect (a 3:4 photo exports at exactly 3:4): bFrac of the long side on the long edges,
    // scaled by long / short across the short ones (portrait 2736x3648: 36 px left / right, 48 px top / bottom -> 2808x3744).
    // The base width moves by up to ±3 px to the value that makes the thick side a whole number (3:4 -> a multiple of 3: exact).
    // The film frame (Cornice) around the image: the canvas is W×H, the image at (mx, my); the mat goes around the canvas.
    const { mx, my } = frameMargins(style, w, h, fo.width), W = w + 2 * mx, H = h + 2 * my;
    const { x: borderX, y: borderY } = ig ? { x: 0, y: 0 } : matMargins(W, H, bFrac, ratio), border = borderX || borderY, outPx = (W + 2 * borderX) * (H + 2 * borderY);
    const progressive = outPx > PROGRESSIVE_PIXEL_LIMIT ? 0 : 2;   // of what the encoder gets, the frame and the mat too
    log(`export start ${w}x${h} p3=${p3} progressive=${progressive} frame=${style} ${mx}x${my} border=${borderX}x${borderY}`);

    const strips = Math.ceil(h / EXPORT_TILE), cols = Math.ceil(w / EXPORT_TILE);

    let tileBuf = null;   // reused across tiles
    enc.check();
    const done = enc.result();
    const distance = jpegDistance(quality);
    log(`export quality ${quality} (distance ${distance.toFixed(2)})`);
    const igFull = ig ? new Uint8Array(W * H * 3) : null;   // IG: the whole supersampled render, downscaled at the end
    if (!ig) enc.post({ cmd: 'start', width: W, height: H, distance, progressive, yuv444: 1, border: borderX, borderY, mat });

    // a strip of canvas rows from ey0: the frame over it, the dust, then to the encoder (IG: into the whole canvas)
    const emit = (strip, ey0, rows) => {
      frameIntoStrip(strip, style, fseed, w, h, mx, ey0, rows, fo);
      dustIntoStrip(strip, w, h, mx, my, ey0, rows, dust, dustD);
      if (ig) igFull.set(strip, ey0 * W * 3);
      else enc.post({ cmd: 'rows', rgb: strip.buffer }, [strip.buffer]);
    };
    // a new strip: the mat's colour where the frame leaves its margin uncovered (Carrier limato outside the filed edge), the
    // image's rows written over it
    const matStrip = (rows) => { const a = new Uint8Array(W * rows * 3); if (mx || my) for (let i = 0; i < a.length; i += 3) a.set(mat, i); return a; };
    const frameRows = (ey0, rows) => { for (let y = 0; y < rows; y += EXPORT_TILE) emit(matStrip(Math.min(EXPORT_TILE, rows - y)), ey0 + y, Math.min(EXPORT_TILE, rows - y)); };
    frameRows(0, my);   // the frame above the image
    for (let n = 0; n < strips; n++) {
      const ty = n * EXPORT_TILE, ch = Math.min(EXPORT_TILE, h - ty);
      const strip = matStrip(ch);
      for (let i = 0; i < cols; i++) {
        if (enc.failed()) throw new Error(enc.failed());
        const tx = i * EXPORT_TILE;
        status(`Esporto ${w}×${h}: tile ${n * cols + i + 1}/${strips * cols}…`);
        const { tile, buf, x0, y0, tw, th } = await renderTile(frame, s, tx, ty, tileBuf);
        tileBuf = buf;
        const cw = Math.min(EXPORT_TILE, w - tx);
        const t32 = new Uint32Array(tile.buffer, tile.byteOffset, tw * th);
        for (let y = 0; y < ch; y++) {   // RGBA tile → RGB strip (one 32-bit read per pixel; little-endian, as the CPU path)
          let src = (ty - y0 + y) * tw + (tx - x0), dst = (y * W + mx + tx) * 3;
          for (let x = 0; x < cw; x++) { const v = t32[src++]; strip[dst] = v; strip[dst + 1] = v >> 8; strip[dst + 2] = v >> 16; dst += 3; }
        }
      }
      emit(strip, my + ty, ch);
      log(`strip ${n + 1}/${strips} sent`);
    }
    frameRows(my + h, my);   // and below it
    if (ig) {
      status('Esporto IG: ridimensiono e rendo nitido…');
      const canvas = igCanvas(igFull, W, H, igFit, IG_W, IG_H, mat);
      log(`IG ${w}x${h} -> ${igFit.iw}x${igFit.ih} on ${IG_W}x${IG_H}`);
      enc.post({ cmd: 'start', width: IG_W, height: IG_H, distance, progressive: 2, yuv444: 1, border: 0 });
      for (let y = 0; y < IG_H; y += 256) {
        const rows = canvas.slice(y * IG_W * 3, Math.min(IG_H, y + 256) * IG_W * 3);
        enc.post({ cmd: 'rows', rgb: rows.buffer }, [rows.buffer]);
      }
    }
    status('Esporto: JPEG (jpegli)…');
    enc.post({ cmd: 'finish' });
    const result = await done;
    const stock = filmOf(s.film);
    const desc = `${stock.name}${{ none: '', print: ', Kodak 2383 print', frontier: ', Frontier scan', noritsu: ', Noritsu scan' }[s.scanner]}`;
    const bytes = await withMetadata(result, photo.file, desc, iccSegment(), log);
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    log(`export done ${(blob.size / 1e6).toFixed(1)} MB in ${secs} s`);
    status(`Esportata: ${result.width}×${result.height}, ${(blob.size / 1e6).toFixed(1)} MB in ${secs} s`);
    deliver(blob, `${photoName()}_${stock.tag}${ig ? '_ig' : ''}${border || (ig && bFrac) ? '_bordo' : ''}.jpg`, ex.key);
  } catch (e) {
    enc?.post({ cmd: 'abort' });
    log('export error: ' + (e?.stack || e));
    status('Export fallito: ' + (e?.message || e) + ' (tocca qui per il log)', '', 'Esportazione non riuscita, riprova (tocca qui per il log)');
  } finally {
    startEncoder();   // a fresh worker: the old one's wasm heap kept this export's peak
    setBusy(null);
    exporting = false;
    releaseDustStrip();
    lockExport(false);
    if (!loupeWanted()) dropFullFrame();   // its memory back, unless the loupe shows it (the preview kept its own slot)
    if (engine) syncEngine(shot());   // back to preview params
    if (dirty) render();   // sliders moved during the export
    else scheduleLoupe();
  }
}

// ---------- log panel ----------

// Current session first, then the previous one (where a crash's trail ends).
const fullLog = () => `── sessione attuale ──\n${logText() || '(vuoto)'}\n\n── sessione precedente ──\n${prevLogText() || '(vuoto)'}`;
function openLog(title) {
  $('logTitle').textContent = title;
  $('logText').textContent = fullLog();
  $('logPanel').style.display = 'flex';
}
// The status line opens the log; a message shown with an action (status(msg, 'reload'): a waiting update, a broken GPU, a
// failed boot) reloads instead, until the next message replaces it. One action per tap; never during an export.
const reloadNow = () => { if (!exporting) freshReload(); };
$('status').addEventListener('click', () => { if ($('status').dataset.action === 'reload') reloadNow(); else openLog('Log'); });
const closeLog = () => { $('logPanel').style.display = 'none'; };
$('logClose').addEventListener('click', closeLog);
// (listening before UI 2 and the Libreria: this Escape is the log's alone)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('logPanel').style.display === 'flex') { e.stopImmediatePropagation(); closeLog(); } });
$('logCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(fullLog()); $('logCopy').textContent = 'Copiato ✓'; } catch { $('logCopy').textContent = 'Seleziona il testo'; }
});

// ---------- wiring ----------

/** The status line. `say`: the same in plain words for UI 2's pill (pill.js), where `msg` holds an error's own text (the browser's or
 * the GPU's, in English and different in every browser). */
function status(msg, action = '', say = '') { const el = $('status'); el.dataset.action = action; el.dataset.say = say; el.textContent = msg; }

const DUST_RESEED = 0.27;   // Mescola with Polvere off turns it on at this amount (the default before v3.33)
const AUTO_EV_MIN = -2, AUTO_EV_MAX = 2.5;   // Auto's exposure range, see autoSetup
const OVERLAY_ONLY = new Set(['dust', 'frame', 'wear', 'moment']);   // drawn as layers: no engine render (a video's wear is its running frames', its moment another frame: seekMovie)
/** What the shown values count from (sliders.js FORMAT). */
const shownOf = () => ({ light: photo?.preview.raw?.light, filmLight: filmLight(film), autoEv: evBase(), seconds: photo?.seconds });
function syncOutputs() { for (const id of Object.keys(FORMAT)) $(id).nextElementSibling.textContent = FORMAT[id](+$(id).value, shownOf()); }

for (const id of Object.keys(FORMAT)) {
  const update = () => {
    syncOutputs();
    if (!OVERLAY_ONLY.has(id)) { render(); return; }
    drawOverlays();
    if (id === 'frame' && viewport.isFitted()) fitToScreen({ smooth: true });   // the frame changes the fitted size
  };
  $(id).addEventListener('input', () => { if (!OVERLAY_ONLY.has(id)) sliderInput(id); update(); });
  const zero = () => { $(id).value = 0; update(); if (id === 'moment') $(id).dispatchEvent(new Event('change')); };
  $(id).previousElementSibling.addEventListener('dblclick', zero);
  onThumbDoubleTap($(id), zero);
}
for (const id of ['borderPct', 'borderColor', 'matRatio', 'neroPct', 'filedWidth', 'holeColor', 'frameNo']) $(id).addEventListener('input', () => { drawOverlays(); if (viewport.isFitted()) fitToScreen({ smooth: id === 'matRatio' }); });
$('reseed').addEventListener('click', () => {
  if (!photo) return;
  photo.dustSeed = newDustSeed();
  if (!dustAmount()) { $('dust').value = DUST_RESEED; syncOutputs(); }
  drawOverlays();
});
/** Photos picked or dropped: the desktop's Libreria takes them all, the phone's roll (lib/rollview.js; one photo is a roll of one), else the first is
 * opened (the classic UI). */
const addFiles = (files) => { if (lib && DESK.matches) lib.add(files); else if (roll && files.length) roll.start(files); else if (files[0]) loadPhoto(files[0]); };

// ---------- a roll's photos (lib/rollview.js), one on screen at a time ----------
// A photo of the roll: { file, state, hist, at, meterEv, room, off, autoKeys, scanKeys }. `state`: an edit state (UI2_SNAPSHOT) in which v.ev null is
// "this photo's Auto" (and `off` EV over it) and the operator's keys null "the ones the scanner's Auto finds", the lens' sliders and the crop null "the photo's own" (phonelens.js), until the photo is opened.
/** `st` with the lens and the crop of the photo on screen where it says "its own" (null). */
const ownBase = (st) => withBase(st, photo.phone, photo.preview.w, photo.preview.h);
const clampEv = (v) => String(Math.max(+$('ev').min, Math.min(+$('ev').max, Math.round(v * 10) / 10)));
/** Open the roll's photo `it` with its settings and its undo; false when another was asked for meanwhile, or it does not open. */
async function openItem(it) {
  const { file, state } = it, mine = () => photo?.file === file;
  if (!state) { await loadPhoto(file); return mine(); }   // the roll's first: with what the controls say, as any photo opened alone
  const ok = await quietly(async () => {   // its settings render once, with the photo
    await loadPhoto(file, false);
    if (!mine()) return false;
    const measure = state.v[AUTO_KEYS[0]] === null, v = { ...state.v, ev: state.v.ev ?? clampEv(autoEvOn(filmOf(state.film).id, photo) + (it.off || 0)) };
    if (measure) for (const id of AUTO_KEYS) v[id] = '0';
    await ui2Restore(ownBase({ ...state, v }));
    if (it.scanKeys) photo.scanKeys = it.scanKeys;
    if (mine() && measure) await scanKeys();
    return mine();
  });
  if (!ok || !mine()) return false;
  const now = UI2_SNAPSHOT();
  if (!it.hist) it.past = pastOf(it.past ?? [], now);
  ui2.setHistory(it.hist ? { hist: it.hist, at: it.at } : { hist: [...it.past, now], at: it.past.length });
  return true;
}
/** The states `past` a photo had before it was opened (what was given to the whole roll since), as steps of its undo before `now`: Auto's values are the ones it
 * has now. The operator's keys are Auto's for one stock and one scanner: a state with another's is not a step, nor are those before it. */
function pastOf(past, now) {
  const found = (st) => ({ ...st, v: Object.fromEntries(Object.entries(st.v).map(([id, x]) => [id, x ?? now.v[id]])) });
  const lost = (st) => AUTO_KEYS.some((id) => st.v[id] === null) && (st.scanner !== now.scanner || st.film !== now.film);
  return past.slice(past.findLastIndex(lost) + 1).map((st) => found(ownBase(st)));
}
/** What the photo on screen has now, to be opened again with (openItem). */
const itemNow = () => ({ ...ui2.history(), state: ui2.settling() ?? UI2_SNAPSHOT(), meterEv: photo.meterEv, room: photo.room, off: 0, scanKeys: photo.scanKeys, autoKeys: scanAutoOn() && keysAreAuto(), seconds: photo.seconds });

// Its thumbnails, developed one at a time while nothing else is: from a small decode of the file, kept up to SMALL_BYTES (a JPEG ~0.8 MB, a raw ~7:
// its frame, its view and its thumbs; twelve were 170 at 14 each) so that another film does not read them all again. SMALL_PX: Hyper Tone's thumb (look.js), the largest of what is measured on it.
const SMALL_PX = HYPER_THUMB_PX, SMALL_BYTES = 32e6;   // (a choice: four raws, or every JPEG of a long roll)
const bytesOf = (x) => (ArrayBuffer.isView(x) ? x.byteLength : x && typeof x === 'object' ? Object.values(x).reduce((n, y) => n + bytesOf(y), 0) : 0);
const smalls = new Map();   // File -> its preview, the last used at the end
let smallDecode = null;     // the one being read: a photo asked for waits for it (loadPhoto), never two decodes in memory at once
async function smallOf(file, at) {   // `at`: a video's Punto
  let pv = smalls.get(file);
  if (!pv || pv.at !== at) {
    smallDecode = (async () => {
      if (await isRaw(file)) {
        const { view, ...raw } = await loadRaw(file, SMALL_PX, 0, { thumbs: [THUMB_PX], means: [HYPER_THUMB_PX] });
        return { data: view, w: raw.w, h: raw.h, p3: true, raw };
      }
      const bitmap = await decodeFull(file, at);
      try { return { ...decodeRGBA(bitmap, SMALL_PX), at, seconds: bitmap.seconds }; } finally { bitmap.close(); }
    })();
    try { pv = await smallDecode; } finally { smallDecode = null; }
  }
  smalls.delete(file); smalls.set(file, pv);
  while (smalls.size > 1 && bytesOf([...smalls.values()]) > SMALL_BYTES) smalls.delete(smalls.keys().next().value);
  return pv;
}
/** Nothing of the user's is under way: the engine may be used for something they did not ask for. */
const idle = () => engineReady && !(rendering || exporting || loadingPhoto || engineBusy || rotBusy || renderHold || landing || restoring || dirty || loupeBusy || sliding());
/** The roll's photo `it` developed small with its settings (ImageData), its Auto measured on the way; null when something else wants the engine. */
async function developThumb(it) {
  const { file } = it, stock = filmOf(it.state.film).id, small = await smallOf(file, isMovie(file) ? +(it.state.v.moment ?? CINE_BASE.moment) : undefined), phone = await kindOf(file, +(it.state.v.gauge ?? CINE_BASE.gauge));
  it.seconds ??= small.seconds;   // a video's: its cell says it
  if (!await fetchProfile(stock) || !idle()) return null;
  rendering = true;   // held as by a render: what the user asks for meanwhile follows (dirty)
  try {
    const q = it.state.rot, t = q && turnRGBA(small.data, small.w, small.h, q);
    const preview = t ? { data: t.data, w: t.w, h: t.h, p3: small.p3, ...(small.raw ? { raw: withRotation(small.raw, q) } : {}) } : small;
    const state = withBase(it.state, phone, preview.w, preview.h);
    const p = { file, preview, auto: NO_AUTO, autoCache: {}, inv: null, meterEv: it.meterEv, grainSeed: fileSeed(file), rot: q, phone };
    const s = { u: uiOf((id) => (id === 'tilt' ? state.tilt : state.v[id])), crop: state.crop, film: stock, scanner: scannerFor(stock, state.scanner, state.cineScan), photo: p, auto: NO_AUTO, inv: null };
    if (it.room === undefined) { const a = autoSetup(null, s); it.room = a.room; it.meterEv = p.meterEv = a.meterEv; }
    if (state.v.ev === null) s.u.ev = +clampEv(autoEvOn(stock, it) + (it.off || 0));
    const measure = () => { prepareScanner(s.u.ev, s.u, s); s.auto = p.auto; s.inv = p.inv; };
    measure();
    if (state.v[AUTO_KEYS[0]] === null && labScan(s.scanner)) Object.assign(s.u, (await trialKeys(s, await sceneEv100(p))).keys);
    const { w, h } = outFrame(preview.w, preview.h, s.crop), img = new ImageData(w, h, { colorSpace: OUT_SPACE });
    syncEngine(s, { region: { x0: 0, y0: 0, fw: w, fh: h, W: w, H: h }, filmCache: false });
    await renderRegion(preview, 0, 0, w, h, new Uint8Array(img.data.buffer), s);
    return img;
  } finally {
    rendering = false;
    if (dirty) render();
  }
}

// ---------- the bands' previews (lib/peek.js): the photo on screen as another film or scanner leaves it ----------
// PEEK_PX: long side. The phone gives the photo about half its height beside the bands (~1000 of an iPhone's px): a little soft while it turns, a
// sixth of the preview's pixels to develop (a choice).
const PEEK_PX = 640;
let peekPixels = null;   // where each is read back, the same memory for all of them
const autoKeysOn = () => scanAutoOn() && (keysAreAuto() || AUTO_KEYS.every((id) => +$(id).value === 0));   // as withScanAuto: the keys are looked for again
const peek = initPeek({ host: peekLayer, free: () => gpu && photo && idle(), log,
  key: () => { const u = ui(); if (autoKeysOn()) for (const id of AUTO_KEYS) delete u[id]; return JSON.stringify([frameGen, u, viewCrop(), autoKeysOn()]); },
  async develop({ film: id, scanner: sc }, c) {
    if (!await fetchProfile(id) || !idle()) return false;
    rendering = true;   // held as by a render, as developThumb
    try {
      const p = { ...photo, auto: NO_AUTO, inv: null }, pv = p.preview, s = { u: ui(), crop: viewCrop(), film: id, scanner: sc, photo: p, auto: NO_AUTO, inv: null };
      s.u.ev = +evOnFilm(s.u.ev, film, id, p);
      prepareScanner(s.u.ev, s.u, s); s.auto = p.auto; s.inv = p.inv;
      if (autoKeysOn() && labScan(sc)) Object.assign(s.u, (await trialKeys(s, await sceneEv100(p))).keys);
      const o = outFrame(pv.w, pv.h, s.crop), k = Math.min(1, PEEK_PX / Math.max(o.w, o.h));
      const frame = { ...pv, w: Math.round(pv.w * k), h: Math.round(pv.h * k) }, r = outFrame(frame.w, frame.h, s.crop);
      const img = peekPixels?.width === r.w && peekPixels.height === r.h ? peekPixels : (peekPixels = new ImageData(r.w, r.h, { colorSpace: OUT_SPACE }));
      syncEngine(s, { region: { x0: 0, y0: 0, fw: r.w, fh: r.h, W: r.w, H: r.h }, filmCache: false });
      await renderRegion(frame, 0, 0, r.w, r.h, new Uint8Array(img.data.buffer), s);
      if (c.width !== r.w || c.height !== r.h) { c.width = r.w; c.height = r.h; }
      c.getContext('2d', { colorSpace: OUT_SPACE }).putImageData(img, 0, 0);
    } finally { rendering = false; if (dirty) render(); }
    return true;
  } });

let rolling = false;   // exportRoll at work: the photos it opens are not the last one worked on (resume.js)
/** Every photo of the roll exported with its own settings (`hooks`: lib/roll.js at, stopped); then the one on screen is back as it was. */
async function exportRoll(hooks) {
  await landed();
  const all = roll.all(), { live } = all, items = all.items.filter((it) => !isMovie(it.file));   // a video is developed alone: minutes, not seconds
  if (!photo || exporting || loadingPhoto) return { done: [], failed: items.map((it) => it.file.name) };
  rolling = true;
  try {
    let out;
    await quietly(async () => {   // no preview of the photos passing by: only the export's own render
      out = await developRoll(items.map((it) => it.file), { ...hooks, show: (f, i) => photo.file === f || openItem(items[i]), exportFull });
      if (photo.file === live.file) return false;
      return openItem(live);
    });
    return out;
  } finally { rolling = false; }
}
$('pick').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); });
// the desktop's layout (index.html body.desk) and library (the phone's picker stays one photo)
const desk = () => { document.body.classList.toggle('desk', DESK.matches); $('pick').multiple = UI2 && DESK.matches; };
desk();
DESK.addEventListener('change', desk);
// Drag & drop photos anywhere on the page (desktop): same path as Scegli foto. Only file drags are taken.
{
  const isFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  let depth = 0;
  addEventListener('dragenter', (e) => { if (!isFiles(e)) return; e.preventDefault(); depth++; document.body.classList.add('dropping'); });
  addEventListener('dragover', (e) => { if (!isFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  addEventListener('dragleave', (e) => { if (!isFiles(e)) return; if (--depth <= 0) { depth = 0; document.body.classList.remove('dropping'); } });
  addEventListener('drop', (e) => {
    if (!isFiles(e)) return;
    e.preventDefault(); depth = 0; document.body.classList.remove('dropping');
    addFiles([...e.dataTransfer.files]);
  });
}
$('newPhoto').addEventListener('click', () => $('pick').click());
// UI 2's undo step once measured (it waits for a render in flight), and its Esposizione slider at the new value
$('auto').addEventListener('click', () => edit(() => runAuto().then(() => ui2?.redraw())).catch((e) => { log('auto error: ' + (e?.stack || e)); status('Errore: ' + (e?.message || e), '', 'Auto non riuscito (tocca qui per il log)'); }));
let engineBusy = 0;   // a stock / scanner switch in progress (switchEngine): an export or a turn waits for it
// Azzera impostazioni (File): every slider to its zero / off position, whatever its default (Qualità JPEG, the switches, rotation
// and the photo's Auto stay as they are).
$('resetAll').addEventListener('click', () => {
  for (const id of Object.keys(FORMAT)) if (id !== 'frame') $(id).value = 0;
  // the Cornice's buttons and what is remembered of it follow its event (ui2.js); it was off here and back at the next start
  if (+$('frame').value) { $('frame').value = 0; $('frame').dispatchEvent(new Event('input')); }
  for (const id of Object.keys(CINE_BASE)) if (id !== 'moment' || !onMovie()) $(id).value = CINE_BASE[id];   // the moment stays, as a turn does
  if (onMovie()) photo.phone = GAUGES[CINE_BASE.gauge];
  if (photo) for (const id of ['ev', ...LENS_IDS]) $(id).value = sliderBase(id);   // the exposure and the lens are the photo's, grain and halation the film's
  for (const [id, v] of Object.entries(V4_FILM)) $(id).value = v;
  syncOutputs();
  resetTransform();
  if (photo) { drawOverlays(); render(); }
});
$('export').addEventListener('click', () => exportFull());
// UI 2 (lib/ui2.js): the edit state it snapshots for undo / redo is every slider, the scanner, Raddrizza and the crop; a tool
// resets to what Azzera impostazioni gives it (the photo's exposure, the film's grain / halation, else 0).
// 4.66: with the frame around the picture (ui2.js MAT_IDS: Bordo, its colour, Spessore; Cornice is a FORMAT slider), part of a
// preset and of each Libreria photo's settings
const UI2_IDS = () => [...new Set([...Object.keys(FORMAT), ...MAT_IDS])];
$('resetAll').insertAdjacentHTML('afterend', `<button class="btn ghost wide" id="ui2toggle">${UI2 ? 'Interfaccia classica' : 'Nuova interfaccia'}</button>`);
$('ui2toggle').addEventListener('click', () => { store.set('fcf_ui2', UI2 ? '0' : null); location.reload(); });
/** UI 2's edit state (undo / redo, Libreria's per-photo settings): every slider, Raddrizza, the crop, the stock, the scanner
 * chosen (a movie stock has its own, cineScan: scannerFor), the turn. The stock only when it is not Gold 200: a state without one is Gold's (every state saved before 5.0), so those
 * stay equal to a Gold photo's (Libreria's "edited" mark compares them). */
const UI2_SNAPSHOT = () => ({ v: Object.fromEntries(UI2_IDS().map((id) => [id, $(id).value])), tilt: $('tilt').value, ...cropUI.state(),
  ...(film !== FILM_DEFAULT ? { film } : {}), scanner: scanChoice, ...(choosesCine(film) ? { cineScan } : {}), rot: photo?.rot ?? 0,
  ...(dustAmount() && photo && photo.dustSeed !== dustSeedOf(photo.file) ? { dust: photo.dustSeed } : {}) });   // Mescola's marks, where there are any
let restoring = null, restoreNext = null;   // the restore under way (a promise), the state asked for since
/** One restore at a time, the last one asked for wins: two at once (fast undos while a render ran) each worked out their turn from a
 * photo the other was still turning, and the wrong turn stayed. */
function ui2Restore(st) {
  restoreNext = st;
  hurry();
  return restoring ??= (async () => {
    try { while (restoreNext) { const s = restoreNext; restoreNext = null; await restoreState(s); } } finally { restoring = null; }
  })();
}
async function restoreState(st) {
  const p = photo;
  while (rotBusy) await sleep(20);   // a turn on its way changes photo.rot
  // the 90° turn first (it turns the crop with it), then the crop as it was in that turn
  const q = photo ? (st.rot - photo.rot + 4) & 3 : 0;
  if (q) await rotate(q === 3 ? -1 : q);
  if (photo !== p) return;   // another photo opened meanwhile: the state was the last one's
  if (photo) photo.dustSeed = st.dust ?? dustSeedOf(photo.file);
  for (const [id, v] of Object.entries({ leak: '0', leakDraw: '0', ...Object.fromEntries(Object.entries(CINE_BASE).map(([k, v]) => [k, String(v)])), matRatio: '0', frameNo: String(FRAME_OPTS.no), ...st.v })) {   // a state from before these (7.15, 6.26, 6.27) had no leak, the photo's own format, frame 12
    if (!$(id)) continue;   // a slider removed since the state was saved (5.2: the v3 light sliders, always 0 in v4)
    if (!MAT_IDS.includes(id)) { $(id).value = v; continue; }
    // the frame's controls: their dials, swatches and remembered values follow their input events (ui2.js)
    if ($(id).value !== String(v)) { $(id).value = v; $(id).dispatchEvent(new Event('input')); }
  }
  if (onMovie()) { photo.phone = GAUGES[+$('gauge').value]; await seekMovie(false).catch((e) => log('seek error: ' + (e?.stack || e))); if (photo !== p) return; }   // that moment cannot be read: the rest of the state is put back
  syncOutputs();
  $('tilt').value = st.tilt; tiltDial.sync();
  cropUI.restore(st);
  if (photo) drawOverlays();   // the dust and the frame, whichever way the render goes below
  // the stock and the scanner in one engine switch; a state without a stock is Gold 200's (UI2_SNAPSHOT)
  const f = filmOf(st.film).id;
  const my = ++filmSeq;   // a tap's profile fetch still in flight (an undo right after it) does not land over the restored state
  const fOk = f === film || await fetchProfile(f);   // without it the stock stays
  if (photo !== p) return;
  // a newer restore or tap while the profile came: its stock is the one that stays (this state's scanner still applies)
  const cs = choosesCine(f) ? st.cineScan ?? 'none' : cineScan, moved = st.scanner !== scanChoice || cs !== cineScan;   // a photo film's state says nothing of the movie ones' (scannerFor)
  if (my !== filmSeq) { if (moved) await setScanner(st.scanner, cs); return; }
  if ((fOk && f !== film) || moved) await switchEngine(() => { if (fOk) showFilm(f); showScanner(st.scanner, cs); });
  else { $('stock').value = film; if (photo) render(); }   // the select back from a tap that did not land
  if (!fOk) { ui2?.redraw(); while (rendering && photo === p) await sleep(20); status('Pellicola non disponibile (sei offline?)'); }   // after the render: its own line would hide it
}
/** Libreria: a photo opened for the first time starts from the defaults (Azzera impostazioni's, without its render: the load
 * renders), not from the last photo's sliders; the frame around the picture (MAT_IDS) stays, remembered across photos (ui2.js). */
function quietDefaults() {
  for (const id of UI2_IDS()) if (!MAT_IDS.includes(id)) $(id).value = sliderBase(id);
  syncOutputs(); resetTransform();
}
/** The state a photo opens in after that, its exposure (and the scanner's Auto) still to measure, its lens and its crop to be told from the file (null: developThumb). */
function freshState() {
  const { dust: _, ...st } = UI2_SNAPSHOT(), auto = scanAutoOn();
  return { ...st, tilt: '0', rot: 0, crop: null,
    v: Object.fromEntries(Object.entries(st.v).map(([id, v]) => [id, MAT_IDS.includes(id) ? v : id === 'ev' || LENS_IDS.includes(id) || (auto && AUTO_KEYS.includes(id)) ? null : String(sliderBase(id))])) };
}
if (UI2) {
  ui2 = initUI2({
    baseOf: sliderBase, renderDefault,
    snapshot: UI2_SNAPSHOT, restore: ui2Restore, evFor: (id) => evOnFilm($('ev').value, film, id, photo),
    openTab: (t) => document.querySelector(`#tabs [data-tab="${t}"]`)?.click(),
    cropEditing: (on) => { cropUI.setEditing(on); if (viewport.isFitted()) fitToScreen({ smooth: true }); },   // keepFree changes with it
    cropGrid: (on) => cropUI.guide(on), cropMoved: () => !!photo && cropMoved(cropUI.state(), photo.phone, photo.preview.w, photo.preview.h), fit: (how) => fitToScreen(how), peek, library: () => lib,
    scannerWith: (id) => scannerFor(id, scanChoice, cineScan),
    format: (id, v) => FORMAT[id](v, shownOf()),
    landed, exportFull, exportRoll, movie: () => onMovie(), clip: () => ({ seconds: photo.seconds, sound: photo.sound, fps: photo.phone.fps }), stopMovie: () => movieStop?.abort(new Error('fermato')), exportKey, photoName, addFiles,
    scanAuto: { on: scanAutoOn, toggle: toggleScanAuto, find: async () => { await scanKeys(); await render(); }, applied: () => scanAutoOn() && keysAreAuto(), moved: autoGave, keys: AUTO_KEYS },
  });
  /** Between a cell and the editor (the Libreria's, the roll's). */
  const between = {
    /** `img` at `from` (null: in its place already) grows where the photo will lie (`here`: it is the one there already) and stands in for it until
     * it is developed; grown: it will not come. */
    grow(img, from, here) {
      const s = stage.getBoundingClientRect(), k = Math.min((s.width - 2 * PAD_X) / img.naturalWidth, (s.height - 2 * PAD_Y) / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
      const to = here ? viewport.rect() : new DOMRect(s.left + (s.width - w) / 2, s.top + (s.height - h) / 2, w, h);
      pic.grow(img, from ?? to, to);
      if (here) pic.dissolve(MOTION.quick);
    },
    /** The photo here goes into `to`. */
    grown: () => pic.drop(), shrink: (to) => pic.shrink(to),
  };
  lib = initLibrary({
    load: loadPhoto, adopt: adoptPhoto, current: () => photo, defaults: quietDefaults,
    snapshot: () => ui2.settling() ?? UI2_SNAPSHOT(), restore: ui2Restore, edited: () => ui2.edited(),
    history: () => ui2.history(), setHistory: (h) => ui2.setHistory(h),
    exportFull, exporting: () => exporting, download, status,
    landed, whileOpening, lookOf, quietly, prefetch, note: ui2.note, counted: ui2.counted, idle, develop: developThumb, fresh: freshState,
    ...between,
  });
  roll = initRoll({
    ui: ui2, baseOf: sliderBase, open: openItem, now: itemNow, develop: developThumb, idle, landed, whileOpening, waiting: () => resume?.waiting(), autoOn: scanAutoOn, exporting: () => exporting, clampEv, autoEvOn, evOnFilm, log, ...between, close: closePhoto, forget: () => resume.forget(),
    live: () => (loadingPhoto ? null : photo),
  });
  resume = initResume($('helloResume'), {
    photo: () => photo, steady: () => !(rolling || loadingPhoto || renderHold || landing || restoring || exporting),
    open: (r) => roll.reopen(r), log,
    roll: () => roll.kept(),
  });
  roll.onChange(() => resume.changed());
}
$('exportIG').addEventListener('click', () => exportFull(true));
$('border').checked = store.get('fcf_border') !== '0';   // on by default
$('border').addEventListener('change', () => store.set('fcf_border', $('border').checked ? '1' : '0'));
syncOutputs();

// Build stamp: replaced at deploy (scripts/stamp-version.sh) with the version and
// its time; it lives in app.js itself, so a stale cached app.js shows a stale stamp.
const BUILD = '__BUILD__';
$('ver').textContent = BUILD.startsWith('__') ? 'dev' : BUILD;

const crashed = takeCrashMarker();
if (crashed) openLog(`La sessione precedente si è interrotta durante: ${crashed}. Copia il log e mandamelo.`);
log(`boot ${BUILD} ${navigator.userAgent}`);

// Update check: the deploy writes version.txt (commit id). index.html is cached (GitHub Pages ~10 min, and an iOS
// home-screen app stays in memory), so at start and whenever the app comes back to the foreground we read
// version.txt past every cache; on a new deploy we reload (without a photo open) or offer a tap to update.
const BUILD_ID = '__BUILD_ID__';
let updating = false;
addEventListener('pagehide', () => { if (updating) setBusy(null); });
async function freshReload() {
  updating = true;   // the busy marker is cleared on pagehide: a reload in the middle of a render or a decode is not a crash
  try { await fetch('index.html', { cache: 'reload' }); } catch { /* offline: plain reload */ }
  location.reload();
}
async function checkUpdate() {
  if (BUILD_ID.startsWith('__') || updating) return;
  try {
    const r = await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const id = (await r.text()).trim();
    if (!id || id === BUILD_ID) return;
    log(`update available ${BUILD_ID} -> ${id}`);
    // one automatic reload per new id: the CDN may still serve the old index.html for a few minutes (no loop)
    let tried = null; try { tried = sessionStorage.getItem('fcf_reload_for'); } catch { /* storage blocked */ }
    if (!photo && !loadingPhoto && !exporting && tried !== id) {   // not while the first photo decodes
      try { sessionStorage.setItem('fcf_reload_for', id); } catch { /* storage blocked */ }
      return freshReload();
    }
    offerUpdate();
  } catch { /* offline */ }
}
// The status line says so until the next message replaces it; the version label keeps the offer (tap to update).
function offerUpdate() {
  status('Nuova versione disponibile — tocca qui per aggiornare', 'reload');
  const v = $('ver');
  if (v.classList.contains('update')) return;
  v.classList.add('update'); v.textContent += ' · aggiorna ↻'; v.addEventListener('click', reloadNow);
}
attachTips();   // after every row exists
// Offline (sw.js): only the deployed app registers it (a local / headless run keeps the plain network). persist() asks the
// browser not to evict the cached app under storage pressure (granted or not is the browser's call; logged).
if ('serviceWorker' in navigator && !BUILD_ID.startsWith('__')) {
  navigator.serviceWorker.register('sw.js').catch((e) => log('sw: ' + (e?.message || e)));
  navigator.storage?.persist?.().then((ok) => log(`storage persist: ${ok}`), () => {});
}
checkUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
addEventListener('pageshow', (e) => { if (e.persisted) checkUpdate(); });

// A photo picked or dropped while the engine still downloads waits for it (loadPhoto): decoding before the boot took the
// CPU path for a GPU device and left the GPU frame unset.
let engineReady = false, bootError = '';
const BOOT_SAY = 'La camera oscura non è partita — tocca qui per ricaricare';
const booted = bootEngine().then(async (ok) => {
  // the remembered stock's profile before any photo (the default one comes with the boot); unreachable: back to the default
  if (film !== FILM_DEFAULT) await loadFilm(film).catch((e) => { log(`film ${film}: ${e?.message || e}`); showFilm(FILM_DEFAULT); });
  gpu = ok; engineReady = true;
  // the GPU and the limits the engine got: the first thing to read in a device's failing render (the tablet, 2026-12-11)
  const ai = gpu ? (await navigator.gpu.requestAdapter().catch(() => null))?.info : null;
  log(`engine ready, gpu=${gpu}${gpu ? ` · ${[ai?.vendor, ai?.architecture, ai?.device, ai?.description].filter(Boolean).join(' ') || '?'} · ${sf.gpu_info()}` : ''}`);
  gpuEvents.on = (m) => log(`webgpu ${m}`);   // logged when it happens, not only at the next render error
  status(gpu ? READY : 'WebGPU non disponibile: userò la CPU (lento).');
}).catch((e) => { log('boot error: ' + (e?.stack || e)); bootError = 'Errore avvio: ' + (e?.message || e) + ' — tocca qui per ricaricare'; status(bootError, 'reload', BOOT_SAY); });
