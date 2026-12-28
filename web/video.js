// A trial, apart from the app (user, 2026-12-28: "una cosa veloce"): how fast a phone develops a video. The first SECONDS of a clip, decoded and brought to
// SDR by finally-compress-video's own path (vendor/fcv), each frame through the engine with the app's starting look, HEVC out, no audio.
// `params` and `measure` are app.js renderParams / autoSetup / v4Anchors with every slider at its start: app.js exports nothing. If video enters the app
// they become one module and this file goes.
import { sf, bootEngine, loadFilm, PAPER, BASE_PARAMS, deepMerge, inputParams, jpegThumb } from './lib/common.js';
import { store, stripRows } from './lib/util.js';
import { DISPLAY_GAIN_LUT } from './lib/color.js';
import { CINE_FILMS, FILMS, FILM_DEFAULT, filmCharacter, filmDir, filmGrain, filmOf, filmScatter, profileOf, stockParams } from './lib/films.js';
import { LENS_BLUR_UM, NARROWBAND, SCANNER_OPTICS_UM, V4_AUTO, V4_FILM, V4_FRONTIER, V4_NEUTRAL_SIGMA, V4_NORITSU, V4_NORITSU_AUTO } from './lib/look.js';
import { INPUT_WGSL, inputUniform } from './lib/lens-gpu.js';
import { OUTPUT_WGSL, packParams } from './lib/output.js';
import { invertAnchors, invertUniform } from './lib/invert.js';
import { lensBase } from './lib/phonelens.js';
import { gritOf } from './lib/grit.js';
import { FULL } from './lib/tilt.js';
import * as MB from './vendor/fcv/vendor/mediabunny-1.65.1.min.mjs';
import { openSdrSource, pickSdrCodec, CS709, VUI709 } from './vendor/fcv/app/lib/sdrpath.js';
import { colorPlan } from './vendor/fcv/app/lib/colorinfo.js';
import { patchHvcC } from './vendor/fcv/app/lib/hevc-vui.js';

const SECONDS = 10, FPS = 24, SHORT_SIDE = 1080;
const BITRATE = 40e6;        // the grain is new in every frame and the encoder throws it away first. Left of it in a flat sky (x265 without B frames standing in for the
                             // phone's encoder, Gold 200): 36 mm 9 % at 24 Mbps, 32 % at 40; 16 mm 59 % and 69 %; Super 8 77 % and 84 %. Above, little more
const KEY_S = 2;             // a key frame every 2 s (a choice)
const SHOW_EVERY = 6;        // the page shows one frame in six: showing is not what is timed
// The camera's film: the width of its picture in mm, from memory (not checked against the SMPTE standards).
const GAUGES = [[5.79, 'Super 8'], [10.26, '16 mm'], [24.89, '35 mm cinema'], [36, '35 mm foto']], GAUGE_DEFAULT = 10.26;
const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const SCENE_GREY = 0.18, MEDIAN_EV = -1, GREY_PX = 8, GREY_RAMP_EV = Array.from({ length: 13 }, (_, i) => -4.5 + 0.75 * i);   // app.js v4Anchors
const AUTO_EV = [-2, 2.5];   // app.js AUTO_EV_MIN / MAX

const $ = (id) => document.getElementById(id);
const say = (t) => { $('status').textContent = t; };
const notes = [];
const note = (t) => { notes.push(t); };
const now = () => performance.now();
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
let busy = false, stop = null, file = null;

// ---------- the look: the app's, sliders at their start ----------
/** `gauge`: the film's long side, mm. The engine's grain, softness and halation are sizes on the film: on a smaller one they are larger in the picture. */
function params({ film, scanner, gauge }, auto, seed, w, h) {
  const nor = scanner === 'noritsu';
  return {
    settings: { lut_resolution: 17 },   // app.js SCAN_TABLE
    camera: { auto_exposure: false, film_format_mm: gauge, lens_blur_um: LENS_BLUR_UM },
    io: { output_color_space: 'ITU-R BT.2020', output_gamut_compress: { algorithm: 'off' }, scan_film: true, film_cache: false },
    scanner: scanner === 'none' ? { model: 'narrowband', narrowband: NARROWBAND, optics_um: SCANNER_OPTICS_UM.none, unsharp_mask: [0, 0] } : {
      model: 'frontier', optics_um: SCANNER_OPTICS_UM[scanner], black_correction: false, white_correction: false, unsharp_mask: [0, 0],
      frontier: { cmy: [0, 0, 0], auto, debug_contrast_mode: 3,
        model: { ...(nor ? V4_NORITSU : V4_FRONTIER), auto: { neutral_sigma: V4_NEUTRAL_SIGMA, ...(nor ? V4_NORITSU_AUTO : V4_AUTO) } } },
    },
    film_render: {
      grain: { active: seed !== null, ...filmGrain(film), amount: 1, seed: seed ?? 0, origin_px: [0, 0], frame_px: [w, h] },
      halation: { active: true, halation_amount: V4_FILM.halation, ...filmScatter(film) },
      dir_couplers: filmDir(film),
      character: filmCharacter(film, scanner),
    },
  };
}

/** Exposure and scanner setup on the clip's first frame, then held: measured again on each frame, the picture would breathe. */
function measure(eng, frame, look) {
  const { film, scanner } = look, set = (auto) => eng.update(JSON.stringify(params(look, auto, null, frame.w, frame.h)));
  set([0, 0, 0, 0]);
  const { rgb, w, h } = jpegThumb(frame);
  const ev = Math.max(AUTO_EV[0], Math.min(AUTO_EV[1], Math.round(eng.auto_exposure_ev(rgb.slice(), w, h) * 10) / 10));
  const lit = rgb.map((v) => v * 2 ** ev);
  if (scanner !== 'none') {
    const rgba = new Float32Array(w * h * 4).fill(1);
    for (let i = 0, j = 0; i < lit.length; i += 3, j += 4) rgba.set(lit.subarray(i, i + 3), j);
    return { ev, auto: Array.from(eng.frontier_auto_setup(rgba, w, h)), inv: null };
  }
  const greyAt = (e) => eng.process(new Float32Array(GREY_PX * GREY_PX * 3).fill(SCENE_GREY * 2 ** e), GREY_PX, GREY_PX).slice(0, 3);
  const a = invertAnchors(eng.process(lit, w, h), { shared: true, grey: greyAt(MEDIAN_EV), ramp: 'tint_r' in filmCharacter(film, 'none') ? GREY_RAMP_EV.map(greyAt) : null, silver: !!filmOf(film).grain.bw });
  return { ev, auto: [0, 0, 0, 0], inv: invertUniform(a) };
}

// ---------- 8-bit RGB <-> video ----------
/** The video levels this browser shows as each sRGB level: how it reads BT.709 is its own affair (Apple's is not a plain sRGB curve), so a grey ramp is
 * drawn and read back, and turned round. What goes in as it is seen comes out as it is seen. */
function levelsOf709() {
  const W = 220, H = 2, nv = new Uint8Array(W * H * 1.5).fill(128);
  for (let i = 0; i < W * H; i++) nv[i] = 16 + i % W;
  const f = new VideoFrame(nv, { format: 'NV12', codedWidth: W, codedHeight: H, timestamp: 0, colorSpace: CS709 });
  const c = new OffscreenCanvas(W, H).getContext('2d');
  c.drawImage(f, 0, 0); f.close();
  const px = c.getImageData(0, 0, W, 1).data, seen = Array.from({ length: W }, (_, i) => px[4 * i + 1]), lut = new Float32Array(256);
  for (let v = 0, i = 0; v < 256; v++) {
    while (i < W - 2 && seen[i + 1] < v) i++;
    const d = seen[i + 1] - seen[i];
    lut[v] = Math.max(0, Math.min(219, i + (d > 0 ? (v - seen[i]) / d : 0))) / 219;
  }
  return lut;
}
/** sRGB pixels -> a BT.709 NV12 frame, limited range. */
function toFrame(px, w, h, lut, nv, timestamp, duration) {
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      let R = 0, G = 0, B = 0;
      for (let k = 0; k < 4; k++) {
        const p = (y + (k >> 1)) * w + x + (k & 1), i = p * 4, r = lut[px[i]], g = lut[px[i + 1]], b = lut[px[i + 2]];
        nv[p] = 16.5 + 219 * (0.2126 * r + 0.7152 * g + 0.0722 * b);
        R += r; G += g; B += b;
      }
      const l = 0.2126 * R + 0.7152 * G + 0.0722 * B, o = w * h + (y >> 1) * w + x;
      nv[o] = 128.5 + 56 * (B - l) / 1.8556; nv[o + 1] = 128.5 + 56 * (R - l) / 1.5748;   // 224 / 4: the sums are of four pixels
    }
  }
  return new VideoFrame(nv, { format: 'NV12', codedWidth: w, codedHeight: h, timestamp, duration, colorSpace: CS709 });
}

// ---------- the clip ----------
/** The source frames nearest to each FPS tick of the first SECONDS: [{ ts, dur }] in µs. A slower clip keeps its own frames. */
async function pickFrames(track) {
  const all = [];
  for await (const p of new MB.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
    if (p.timestamp >= 0) all.push(Math.round(p.timestamp * 1e6));
    if (p.timestamp > SECONDS + 1) break;
  }
  all.sort((a, b) => a - b);
  const out = [], t0 = all[0], end = Math.min(all.at(-1), t0 + SECONDS * 1e6 - 1);
  for (let k = 0, i = 0; t0 + k * 1e6 / FPS <= end; k++) {
    const t = t0 + k * 1e6 / FPS;
    while (i + 1 < all.length && Math.abs(all[i + 1] - t) <= Math.abs(all[i] - t)) i++;
    if (out.at(-1)?.ts !== all[i]) out.push({ ts: all[i], dur: 1e6 / FPS, at: Math.round(k * 1e6 / FPS) });
  }
  return out;
}

async function develop(look, signal) {
  const { film, scanner, gauge } = look;
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('In questo file non trovo un video');
  await loadFilm(film);
  const frames = await pickFrames(track), rot = track.rotation / 90;
  const src = await openSdrSource({ MB, track, log: note, plan: colorPlan('sdr', await track.getColorSpace()) });
  const s = Math.min(1, SHORT_SIDE / Math.min(src.width, src.height)), even = (v) => 2 * Math.round(v * s / 2);
  const cw = even(src.width), ch = even(src.height), [w, h] = rot & 1 ? [ch, cw] : [cw, ch];
  const codec = await pickSdrCodec(w, h, FPS);

  const eng = new sf.Engine(profileOf(film), PAPER, JSON.stringify(deepMerge(BASE_PARAMS, inputParams(true), stockParams(film), { io: { output_gamut_compress: { algorithm: 'off' } } })));
  const target = new MB.BufferTarget(), out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const enc = new MB.VideoSampleSource({ codec: codec.kind, bitrate: BITRATE, keyFrameInterval: KEY_S, latencyMode: 'quality',
    onEncodedPacket: (_, meta) => {   // Safari's encoder does not say the colour (finally-compress-video): BT.709 in the container and in the stream
      const c = meta?.decoderConfig; if (!c) return;
      c.colorSpace = CS709;
      if (codec.kind === 'hevc') try { c.description = patchHvcC(new Uint8Array(c.description), VUI709); } catch (e) { note(`VUI: ${e.message}`); }
    } });
  out.addVideoTrack(enc, { frameRate: FPS });
  await out.start();

  const read = new OffscreenCanvas(w, h).getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true });
  const view = $('view'), vctx = view.getContext('2d'); view.width = w; view.height = h;
  const px = new Uint8ClampedArray(w * h * 4), bytes = new Uint8Array(px.buffer), nv = new Uint8Array(w * h * 1.5), lut = levelsOf709();
  const lens = { ca: lensBase('ca', true) ** 2, vignette: lensBase('vignette', true), falloff: 0 };   // app.js lensOf
  const T = { lettura: [], sviluppo: [], scrittura: [], totale: [] };
  let set = null, uniform, pack, n = 0, last = now(), t0 = last;
  sf.alloc_frame(0, w, h);
  try {
    for await (const vf of src.frames(frames, null, signal, { width: cw, height: ch })) {
      const a = now();
      try {
        read.setTransform(...[[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, w, 0], [-1, 0, 0, -1, w, h], [0, -1, 1, 0, 0, h]][rot & 3]);
        read.drawImage(vf, 0, 0, cw, ch);
      } finally { vf.close(); }
      const data = read.getImageData(0, 0, w, h, { colorSpace: 'display-p3' }).data;
      for (let y = 0, k = stripRows(w); y < h; y += k) sf.set_frame_rows(0, data.subarray(y * w * 4, Math.min(h, y + k) * w * 4), y);
      if (!set) {
        const frame = { data, w, h, p3: true };
        set = measure(eng, frame, look);
        uniform = inputUniform(w, h, 'p3', 0, 0, w, h, 1, lens, 2 ** set.ev, 0, 0, IDENTITY, 0, 0, 0, FULL, [0, 0, 0, 0], { w, h }, null, gritOf(frame));
        pack = packParams(set.inv);
        view.hidden = false; $('bar').hidden = false;
      }
      const b = now();
      eng.update(JSON.stringify(params(look, set.auto, (n * 0x9e3779b1) >>> 0, w, h)));   // every frame of film has its own grain
      sf.use_frame();
      await eng.process_frame(INPUT_WGSL, uniform, DISPLAY_GAIN_LUT, w, h, OUTPUT_WGSL, pack, bytes);
      const c = now();
      const sample = new MB.VideoSample(toFrame(px, w, h, lut, nv, frames[n].at, Math.round(1e6 / FPS)));
      await enc.add(sample); sample.close();
      if (n % SHOW_EVERY === 0) vctx.putImageData(new ImageData(px, w, h), 0, 0);
      const d = now();
      T.lettura.push(b - a); T.sviluppo.push(c - b); T.scrittura.push(d - c); T.totale.push(d - last); last = d; n++;
      if (n === 1) { t0 = d; T.totale[0] = 0; }   // the first one also compiles the shaders and measures the clip
      else { $('bar').value = n / frames.length; say(`Fotogramma ${n} di ${frames.length}, mancano circa ${Math.ceil((d - t0) / (n - 1) * (frames.length - n) / 1000)} s`); }
      if (signal.aborted) throw signal.reason;
    }
    await out.finalize();
  } catch (e) { await out.cancel().catch(() => {}); throw e; } finally { eng.free(); sf.free_frame(0); input.dispose?.(); }
  const sec = (now() - t0) / 1000, k = Math.max(2, n >> 2), avg = (x) => x.reduce((p, q) => p + q, 0) / x.length, f = (v) => Math.round(v);
  const report = [
    `${filmOf(film).short} · ${scanner} · ${GAUGES.find(([mm]) => mm === gauge)?.[1] ?? gauge} · ${w}×${h} · ${n} fotogrammi`,
    `Un fotogramma: ${f(avg(T.totale.slice(1)))} ms in media`,
    `  lettura ${f(median(T.lettura))} · sviluppo ${f(median(T.sviluppo))} · scrittura ${f(median(T.scrittura))}`,
    `All'inizio ${f(avg(T.totale.slice(1, k + 1)))} ms, alla fine ${f(avg(T.totale.slice(-k)))} ms`,
    `Un minuto di video: circa ${(avg(T.totale.slice(1)) * FPS * 60 / 60000).toFixed(1).replace('.', ',')} minuti`,
    `Durata della prova ${f(sec)} s · file ${(target.buffer.byteLength / 1e6).toFixed(1)} MB · ${codec.kind}`,
    '', ...notes, navigator.userAgent,
  ].join('\n');
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), report };
}

// ---------- the page ----------
const enable = (on) => { $('pick').disabled = !on; $('pickLabel').classList.toggle('off', !on); };
let url = '', made = null, again = false;
$('pick').onchange = () => { file = $('pick').files[0] ?? file; $('pick').value = ''; run(); };
/** Another film, gauge or scanner: the same clip again with it, in place of the one being developed. */
$('film').onchange = $('scanner').onchange = $('gauge').onchange = () => { if (busy) { again = true; stop.abort(new Error('cambiato')); } else run(); };
async function run() {
  if (!file || busy) return;
  busy = true; enable(false); stop = new AbortController(); notes.length = 0;
  for (const id of ['out', 'save', 'report', 'copy']) $(id).hidden = true;
  $('out').removeAttribute('src'); URL.revokeObjectURL(url); made = null; $('stop').hidden = false; $('bar').value = 0;
  say(`Apro il video: ${filmOf($('film').value).short}, ${$('gauge').selectedOptions[0].text}, scanner ${$('scanner').selectedOptions[0].text}…`);
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    const r = await develop({ film: $('film').value, scanner: $('scanner').value, gauge: +$('gauge').value }, stop.signal);
    made = new File([r.blob], `${file.name.replace(/\.[^.]+$/, '')}_film.mp4`, { type: 'video/mp4' });
    url = URL.createObjectURL(made); $('out').src = url; $('report').textContent = r.report;
    for (const id of ['out', 'save', 'report', 'copy']) $(id).hidden = false;
    say('Fatto. Mandami i tempi qui sotto.');
  } catch (e) {
    if (stop.signal.aborted) say('Fermato.');
    else { say('Non è riuscito. Mandami il testo qui sotto.'); $('report').textContent = [e?.stack || e, ...notes, navigator.userAgent].join('\n'); $('report').hidden = $('copy').hidden = false; }
  } finally { awake?.release(); busy = false; enable(true); $('stop').hidden = $('bar').hidden = $('view').hidden = true; }
  if (again) { again = false; run(); }
}
$('stop').onclick = () => { again = false; stop?.abort(new Error('fermato')); };
$('save').onclick = () => {
  if (navigator.canShare?.({ files: [made] })) navigator.share({ files: [made] }).catch((e) => { if (e?.name !== 'AbortError') say(`Condivisione non riuscita: ${e.message}`); });
  else Object.assign(document.createElement('a'), { href: url, download: made.name }).click();
};
$('copy').onclick = () => navigator.clipboard.writeText($('report').textContent).then(() => { $('copy').textContent = 'Copiati'; }, () => { $('copy').textContent = 'Seleziona il testo a mano'; });

for (const [label, films] of [['Da cinepresa', CINE_FILMS], ['Da fotografia', FILMS]]) {
  const g = document.createElement('optgroup'); g.label = label;
  g.append(...films.map((f) => new Option(f.name, f.id))); $('film').append(g);
}
for (const [mm, name] of GAUGES) $('gauge').add(new Option(name, mm));
$('gauge').value = GAUGE_DEFAULT;
$('film').value = store.get('fcf_film') || FILM_DEFAULT; if (!$('film').value) $('film').value = FILM_DEFAULT;
$('scanner').value = store.get('fcf_scanner') || 'none'; if (!$('scanner').value) $('scanner').value = 'none';
(async () => {
  if (!('VideoDecoder' in window) || !('VideoEncoder' in window)) throw new Error('Questo browser non legge o scrive i video');
  if (!await bootEngine()) throw new Error('Qui manca WebGPU');
  say('Pronto.'); enable(true);
})().catch((e) => say(`Non parte: ${e?.message || e}`));
