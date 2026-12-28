// A trial, apart from the app (user, 2026-12-28: "una cosa veloce"): a video on film, in two steps (user, 2026-12-28: "permetti prima le impostazioni e
// l'elaborazione video dopo", the cut "alla fine"). First a few small frames from the middle, looping, to choose the film; then the whole clip, decoded and
// brought to SDR by finally-compress-video's own path (vendor/fcv), each frame through the engine with the app's starting look, to a file on the disk: the
// developed film. The cut and what hangs on it (lens, light, wear) are laid on that one live, and once more as it is saved (lib/cinefinish.js).
// `params` and `measure` are app.js renderParams / autoSetup / v4Anchors with every slider at its start: app.js exports nothing. If video enters the app
// they become one module and this file goes.
import { sf, bootEngine, loadFilm, PAPER, BASE_PARAMS, deepMerge, inputParams, jpegThumb } from './lib/common.js';
import { store, stripRows } from './lib/util.js';
import { DISPLAY_GAIN_LUT } from './lib/color.js';
import { CINE_FILMS, FILMS, FILM_DEFAULT, filmCharacter, filmDir, filmGrain, filmOf, filmScatter, profileOf, stockParams } from './lib/films.js';
import { LENS_BLUR_UM, NARROWBAND, SCANNER_OPTICS_UM, V4_AUTO, V4_FILM, V4_FRONTIER, V4_NEUTRAL_SIGMA, V4_NORITSU, V4_NORITSU_AUTO } from './lib/look.js';
import { INPUT_WGSL, inputUniform } from './lib/lens-gpu.js';
import { OUTPUT_WGSL, packParams, toSrgbCPU } from './lib/output.js';
import { invertAnchors, invertCPU, invertUniform } from './lib/invert.js';
import { GAUGES, LENS, LIGHT, WEAR, glowAt, lensAt, softEdges, wearOf } from './lib/cine.js';
import { ANSWER_EV, createFinish } from './lib/cinefinish.js';
import { gritOf } from './lib/grit.js';
import { FULL } from './lib/tilt.js';
import * as MB from './vendor/fcv/vendor/mediabunny-1.65.1.min.mjs';
import { openSdrSource, pickSdrCodec, CS709, VUI709 } from './vendor/fcv/app/lib/sdrpath.js';
import { colorPlan } from './vendor/fcv/app/lib/colorinfo.js';
import { patchHvcC } from './vendor/fcv/app/lib/hevc-vui.js';

const SHORT_SIDE = 1080, PREVIEW_SIDE = 360, PREVIEW_FRAMES = 12;   // px, px, frames: two thirds of a second at 18 fps, about a second of work on the phone (51 ms a frame at 1080p)
const BITRATE = 40e6;        // the grain is new in every frame and the encoder throws it away first. Left of it in a flat sky (x265 without B frames standing in for the
                             // phone's encoder, Gold 200): 36 mm 9 % at 24 Mbps, 32 % at 40; 16 mm 59 % and 69 %; Super 8 77 % and 84 %. Above, little more
const MASTER_BITRATE = 60e6;   // the developed film is encoded once more after the cut: more than the saved one, a choice
const KEY_S = 2;             // a key frame every 2 s (a choice)
const SHOW_EVERY = 6;        // the page shows one frame in six while it works
const GAUGE_DEFAULT = 10.26;
const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const SCENE_GREY = 0.18, MEDIAN_EV = -1, GREY_PX = 8, GREY_RAMP_EV = Array.from({ length: 13 }, (_, i) => -4.5 + 0.75 * i);   // app.js v4Anchors
const NO_LENS = { ca: 0, vignette: 0, falloff: 0 };   // the lens comes after the cut
const AUTO_EV = [-2, 2.5];   // app.js AUTO_EV_MIN / MAX

const $ = (id) => document.getElementById(id);
const say = (t) => { $('status').textContent = t; };
const notes = [];
const note = (t) => { notes.push(t); };
const now = () => performance.now();

// ---------- the look: the app's, sliders at their start ----------
/** `mm`: the picture's long side on the film. The engine's grain, softness and halation are sizes on the film: on a smaller one they are larger in the picture. */
function params({ film, scanner, mm }, auto, seed, w, h) {
  const nor = scanner === 'noritsu';
  return {
    settings: { lut_resolution: 17 },   // app.js SCAN_TABLE
    camera: { auto_exposure: false, film_format_mm: mm, lens_blur_um: LENS_BLUR_UM },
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

/** Exposure and scanner setup on the preview's first frame, then held for the clip: measured again on each frame, the picture would breathe. */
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

/** The film and scanner's grey at each exposure (cinefinish.js `answer`). */
function answerOf(eng, look, set) {
  eng.update(JSON.stringify(params(look, set.auto, null, GREY_PX, GREY_PX)));
  return ANSWER_EV.map((ev) => {
    const px = Array.from(eng.process(new Float32Array(GREY_PX * GREY_PX * 3).fill(SCENE_GREY * 2 ** ev), GREY_PX, GREY_PX).slice(0, 3));
    if (set.inv) invertCPU(px, set.inv);
    toSrgbCPU(px, !!set.inv);
    return { ev, rgb: px };
  });
}

// ---------- the clip ----------
/** The clip's sound as it is: its AAC track (an iPhone's spatial one beside it is not for a browser), or null. */
async function soundOf(input) {
  for (const t of await input.getAudioTracks()) if (t.codec === 'aac') return { config: await t.getDecoderConfig(), packets: new MB.EncodedPacketSink(t).packets() };
  return null;
}
const openInput = (blob) => new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
async function openClip(file) {
  const input = openInput(file), track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('In questo file non trovo un video');
  const times = [];
  for await (const p of new MB.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) if (p.timestamp >= 0) times.push(Math.round(p.timestamp * 1e6));
  times.sort((a, b) => a - b);
  const src = await openSdrSource({ MB, track, log: note, plan: colorPlan('sdr', await track.getColorSpace()) });
  return { file, input, times, src, rot: track.rotation / 90, seed: Math.random() * 2 ** 32, seconds: (times.at(-1) - times[0]) / 1e6 };
}
/** The source frames nearest to each tick of the film's speed, from `from` s: [{ ts, dur, at }] in µs, at most `most`. A slower clip keeps its own frames. */
function pickFrames(all, FPS, from = 0, most = Infinity) {
  const out = [], t0 = all[0] + from * 1e6, end = all.at(-1);
  for (let k = 0, i = 0; t0 + k * 1e6 / FPS <= end && out.length < most; k++) {
    const t = t0 + k * 1e6 / FPS;
    while (i + 1 < all.length && Math.abs(all[i + 1] - t) <= Math.abs(all[i] - t)) i++;
    if (out.at(-1)?.ts !== all[i]) out.push({ ts: all[i], dur: 1e6 / FPS, at: Math.round(k * 1e6 / FPS) });
  }
  return out;
}
/** The clip's size at `short` px, as coded (cw, ch) and as seen (w, h). */
function sizeAt({ src, rot }, short) {
  const s = Math.min(1, short / Math.min(src.width, src.height)), even = (v) => 2 * Math.round(v * s / 2), cw = even(src.width), ch = even(src.height);
  return { cw, ch, w: rot & 1 ? ch : cw, h: rot & 1 ? cw : ch };
}
const even = (v) => 2 * Math.floor(v / 2);
/** The largest cut of that aspect in W x H, even px. */
const fit = (W, H, a) => (W / H > a ? [even(H * a), even(H)] : [even(W), even(W / a)]);
/** The film's own shape in it, lying as the clip does: its long side is the gauge's. */
const filmCut = (gauge, W, H) => fit(W, H, W >= H ? gauge.aspect : 1 / gauge.aspect);
const pxPerUm = (gauge, W, H) => Math.max(...filmCut(gauge, W, H)) / (gauge.mm * 1000);

/** The engine on one clip and look: `run(pixels, n)` develops a W x H frame (P3 RGBA) into `px`. `set`: a measure to keep, else the first frame's. */
async function openLab(look, w, h, set = null) {
  await loadFilm(look.film);
  const eng = new sf.Engine(profileOf(look.film), PAPER, JSON.stringify(deepMerge(BASE_PARAMS, inputParams(true), stockParams(look.film), { io: { output_gamut_compress: { algorithm: 'off' } } })));
  const px = new Uint8ClampedArray(w * h * 4), bytes = new Uint8Array(px.buffer), full = { ...look, mm: Math.max(w, h) / pxPerUm(look.gauge, w, h) / 1000 };
  let light = null, pack = null, answer = null;
  sf.alloc_frame(0, w, h);
  return {
    px, get set() { return set; }, get answer() { return answer; },
    async run(data, n) {
      for (let y = 0, k = stripRows(w); y < h; y += k) sf.set_frame_rows(0, data.subarray(y * w * 4, Math.min(h, y + k) * w * 4), y);
      if (!light) {
        const frame = { data, w, h, p3: true };
        set ??= measure(eng, frame, full);
        answer = answerOf(eng, full, set);
        light = inputUniform(w, h, 'p3', 0, 0, w, h, 1, NO_LENS, 2 ** set.ev, 0, 0, IDENTITY, 0, 0, 0, FULL, [0, 0, 0, 0], { w, h }, null, gritOf(frame));
        pack = packParams(set.inv);
      }
      eng.update(JSON.stringify(params(full, set.auto, (n * 0x9e3779b1) >>> 0, w, h)));   // every frame of film has its own grain
      sf.use_frame();
      await eng.process_frame(INPUT_WGSL, light, DISPLAY_GAIN_LUT, w, h, OUTPUT_WGSL, pack, bytes);
      return px;
    },
    close() { eng.free(); sf.free_frame(0); },
  };
}
/** The clip's frames of `list`, upright at { cw, ch, w, h }: (P3 pixels, n) to `each`, the corners as soft as the gauge's lens. */
async function readFrames(clip, list, { cw, ch, w, h }, gauge, signal, each) {
  const read = new OffscreenCanvas(w, h).getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true });
  let n = 0;
  for await (const vf of clip.src.frames(list, null, signal, { width: cw, height: ch })) {
    try {
      read.setTransform(1, 0, 0, 1, w / 2, h / 2); read.rotate(clip.rot * Math.PI / 2);
      read.drawImage(vf, -cw / 2, -ch / 2, cw, ch);
    } finally { vf.close(); }
    softEdges(read, w, h, gauge.lens.edge, filmCut(gauge, w, h));
    await each(read.getImageData(0, 0, w, h, { colorSpace: 'display-p3' }).data, n++);
    if (signal.aborted) throw signal.reason;
  }
}

// ---------- files ----------
const MASTER = 'prova-video-sviluppato.mp4', MADE = 'prova-video-finito.mp4';   // in the browser's own storage: a minute of film is about 450 MB, too much to hold in memory
const folder = async () => navigator.storage.getDirectory();
const forget = async (name) => { try { await (await folder()).removeEntry(name); } catch { /* not there */ } };
/** An MP4 being written: on the disk where the browser can, else in memory. */
async function openOutput(name, w, h, FPS, bitrate, sound) {
  let handle = null, target;
  try {
    handle = await (await folder()).getFileHandle(name, { create: true });
    target = new MB.StreamTarget(await handle.createWritable(), { chunked: true, chunkSize: 2 ** 22 });
  } catch (e) { handle = null; note(`disco non disponibile (${e?.message || e}): tengo il video in memoria`); target = new MB.BufferTarget(); }
  const codec = await pickSdrCodec(w, h, FPS), out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: false }), target });
  const enc = new MB.VideoSampleSource({ codec: codec.kind, bitrate, keyFrameInterval: KEY_S, latencyMode: 'quality',
    onEncodedPacket: (_, meta) => {   // Safari's encoder does not say the colour (finally-compress-video): BT.709 in the container and in the stream
      const c = meta?.decoderConfig; if (!c) return;
      c.colorSpace = CS709;
      if (codec.kind === 'hevc') try { c.description = patchHvcC(new Uint8Array(c.description), VUI709); } catch (e) { note(`VUI: ${e.message}`); }
    } });
  out.addVideoTrack(enc, { frameRate: FPS });
  const voice = sound && new MB.EncodedAudioPacketSource('aac');
  if (sound) out.addAudioTrack(voice);
  await out.start();
  const nv = new Uint8Array(w * h * 1.5), lut = levelsOf709();
  let heard = await sound?.packets.next();
  return {
    codec: codec.kind,
    /** A frame at `at` µs, and the sound up to its end, a few packets at a time beside the pictures (`start`: where the clip's begins, s). */
    async add(px, at, start) {
      const till = at / 1e6 + 1 / FPS;
      for (; heard && !heard.done && heard.value.timestamp - start < till; heard = await sound.packets.next()) {
        const t = heard.value.timestamp - start;
        if (t >= 0) await voice.add(heard.value.clone({ timestamp: t }), { decoderConfig: sound.config });
      }
      const sample = new MB.VideoSample(toFrame(px, w, h, lut, nv, at, Math.round(1e6 / FPS)));
      await enc.add(sample); sample.close();
    },
    async close() { await out.finalize(); return handle ? handle.getFile() : new File([target.buffer], name, { type: 'video/mp4' }); },
    cancel: () => out.cancel().catch(() => {}),
  };
}

// ---------- the page ----------
let clip = null, small = null, film = null, made = null;   // the clip; the preview { look, w, h, frames, set, answer }; the developed film { look, w, h, n, ats, file, answer }; the saved file
let ctl = null, tail = Promise.resolve();
/** One thing at a time: a new one stops the one before and waits for it. */
function job(fn) {
  ctl?.abort(new Error('cambiato'));
  const c = ctl = new AbortController();
  return tail = tail.then(async () => {
    if (c.signal.aborted) return;
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    try { await fn(c.signal); } catch (e) {
      if (!c.signal.aborted) { say('Non è riuscito. Mandami il testo qui sotto.'); report([e?.stack || e]); }
      else if (c === ctl) say('Fermato.');
    } finally { awake?.release(); if (c === ctl) { ctl = null; steps(); } }
  });
}
const report = (lines) => { $('report').textContent = [...lines, '', ...notes, navigator.userAgent].join('\n'); };
let step = 'none';   // none, film (choosing it), developing, cut (choosing it), saving, done
/** What the page shows at each step. */
function steps(to = step) {
  step = to;
  const at = (...s) => !s.includes(step);
  $('filmStep').hidden = at('none', 'film'); $('cutStep').hidden = at('cut', 'done'); $('pickLabel').hidden = at('none', 'film');
  $('pickLabel').firstChild.data = clip ? 'Scegli un altro video' : 'Scegli un video'; $('pickLabel').classList.toggle('quiet', !!clip);
  $('develop').hidden = at('film') || !small?.frames.length; $('make').hidden = at('cut'); $('back').hidden = at('cut', 'done');
  $('stop').hidden = $('bar').hidden = at('developing', 'saving'); $('view').hidden = at('film', 'developing', 'cut', 'saving'); $('play').hidden = at('cut');
  $('out').hidden = $('save').hidden = at('done'); $('more').hidden = !$('report').textContent;
  $('scannerRow').hidden = isCine(); $('momentRow').hidden = at('film');
}
/** A movie stock never went through a photo lab's Frontier or Noritsu: it has none, and its row goes. */
const isCine = () => CINE_FILMS.some((f) => f.id === $('film').value);
const lookNow = () => ({ film: $('film').value, scanner: isCine() ? 'none' : $('scanner').value, gauge: GAUGES.find((g) => g.mm === +$('gauge').value) });
const minutes = (s) => (s <= 1 ? '1 secondo' : s < 90 ? `${Math.ceil(s)} secondi` : `${Math.ceil(s / 60)} minuti`);

// ----- the preview, and the finish laid on whatever is shown
let finish = null, centre = [0.5, 0.5], plan = null, shown = 0;
/** The cut of a W x H picture and each of its `n` frames' wear; made again only when what it comes from changes. */
function planOf({ look: { gauge }, w: W, h: H }, n) {
  const kind = $('cut').value, wear = +$('wear').value, zoom = +$('zoom').value, key = [W, H, gauge.mm, kind, wear, zoom, n].join();
  if (plan?.key !== key) {
    const k = pxPerUm(gauge, W, H), room = wearOf(gauge, wear, clip.seed, W, H, k).reach, w0 = W - 2 * room, h0 = H - 2 * room;   // room for the gate's play
    const [a, b] = kind === 'film' ? filmCut(gauge, w0, h0) : kind === 'whole' ? [w0, h0] : fit(w0, h0, +kind), w = even(a / zoom), h = even(b / zoom);
    const next = wearOf(gauge, wear, clip.seed, w, h, k);
    plan = { key, w, h, room, frames: Array.from({ length: n }, () => next.next()) };
  }
  const { w, h, room } = plan, put = (c, size, all) => Math.round(Math.max(room, Math.min(all - room - size, c * all - size / 2)));
  return { w, h, x: put(centre[0], w, W), y: put(centre[1], h, H), frames: plan.frames };
}
function draw(on, src, of, i, n, FPS, up) {
  const p = planOf(of, n), f = p.frames[Math.min(i, n - 1)];
  on.draw(src, of.w, of.h, { x: p.x - f.dx, y: p.y - f.dy, w: p.w, h: p.h },
    { lens: lensAt(of.look.gauge, +$('lens').value), ev: f.ev, marks: f.marks, glow: glowAt(of === small ? '' : $('light').value, i / FPS, n / FPS, clip.seed) }, up);
}
const tape = $('tape');
let drawn = 0;
/** The picture on the page: the preview's few frames in a loop, or the developed film playing. */
function show(t) {
  requestAnimationFrame(show);
  if (step === 'film' && small?.frames.length && t - drawn >= 1000 / small.look.gauge.fps) {
    drawn = t; shown = (shown + 1) % small.frames.length;
    draw(finish, small.frames[shown], small, shown, PREVIEW_FRAMES, small.look.gauge.fps, true);
  } else if (step === 'cut' && film && tape.readyState >= 2 && t - drawn >= 1000 / 30) {   // the screen's own pace is not needed: film runs at 24 at most
    drawn = t; draw(finish, tape, film, Math.round(tape.currentTime * film.look.gauge.fps), film.n, film.look.gauge.fps, true);
  }
}
function preview() {
  if (!clip) return;
  steps('film');
  return job(async (signal) => {
    const look = lookNow(), FPS = look.gauge.fps, size = sizeAt(clip, PREVIEW_SIDE), { w, h } = size;
    const list = pickFrames(clip.times, FPS, Math.max(0, $('moment').value * clip.seconds - PREVIEW_FRAMES / FPS), PREVIEW_FRAMES);
    say(`Anteprima: ${filmOf(look.film).short}, ${look.gauge.name}…`);
    const lab = await openLab(look, w, h), next = { look, w, h, frames: [] };
    try {
      await readFrames(clip, list, size, look.gauge, signal, async (data, n) => {
        const px = await lab.run(data, n);
        if (!n) { next.set = lab.set; next.answer = lab.answer; }
        next.frames.push(new ImageData(px.slice(), w, h));
      });
    } finally { lab.close(); }
    small = next; shown = 0; finish.answer(small.answer);
    say(`Video di ${minutes(clip.seconds)}. Scegli la pellicola, poi sviluppa: taglio e difetti si decidono dopo.`);
  });
}

// ----- the developed film
function develop() {
  const from = small, { look, set } = from, FPS = look.gauge.fps, size = sizeAt(clip, SHORT_SIDE), { w, h } = size;
  steps('developing'); $('bar').value = 0; closeFilm();
  return job(async (signal) => {
    let out = null, lab = null, developed = false;
    try {
      const need = clip.seconds * MASTER_BITRATE / 8 * 1.8, disk = await navigator.storage?.estimate?.().catch(() => null);   // the film, and the saved video beside it
      if (disk?.quota && disk.quota - disk.usage < need) throw new Error(`Spazio insufficiente: servono circa ${Math.ceil(need / 1e9)} GB liberi per questo video`);
      const list = pickFrames(clip.times, FPS), sound = await soundOf(clip.input), start = list[0].ts / 1e6, T = [];
      if (!sound) note('nessun audio AAC nel video');
      out = await openOutput(MASTER, w, h, FPS, MASTER_BITRATE, sound);
      lab = await openLab(look, w, h, set);
      let last = now(), t0 = 0;
      await readFrames(clip, list, size, look.gauge, signal, async (data, n) => {
        const px = await lab.run(data, n);
        await out.add(px, list[n].at, start);
        if (n % SHOW_EVERY === 0) finish.draw(new ImageData(px, w, h), w, h, { x: 0, y: 0, w, h }, null, true);
        const d = now(); T.push(d - last); last = d; if (!n) t0 = d;
        $('bar').value = (n + 1) / list.length;
        if (n) say(`Sviluppo: fotogramma ${n + 1} di ${list.length}, mancano circa ${minutes((d - t0) / n * (list.length - n - 1) / 1000)}`);
      });
      const file = await out.close(), k = Math.max(1, T.length >> 2), avg = (x) => Math.round(x.reduce((p, q) => p + q, 0) / Math.max(1, x.length));
      film = { look, w, h, n: list.length, ats: list.map((f) => f.at), answer: lab.answer, codec: out.codec, url: URL.createObjectURL(file), file,
        lines: [`${filmOf(look.film).short} · ${look.scanner} · ${look.gauge.name} · ${w}×${h} · ${list.length} fotogrammi a ${FPS} fps`,
          `Sviluppo: ${avg(T.slice(1))} ms a fotogramma (all'inizio ${avg(T.slice(1, k + 1))}, alla fine ${avg(T.slice(-k))})`, `Pellicola sviluppata: ${(file.size / 1e6).toFixed(0)} MB · ${out.codec}`] };
      out = null; developed = true;
      tape.src = film.url; finish.answer(film.answer); report(film.lines);
      steps('cut'); playing();
      say('Sviluppato. Ora il taglio e i difetti: trascina l\'immagine per spostare il taglio.');
    } finally { lab?.close(); await out?.cancel(); if (!developed) steps('film'); }
  }).then(() => { if (step === 'film') finish.answer(small.answer); });
}
function closeFilm() {
  tape.pause(); tape.removeAttribute('src'); tape.load(); closeMade();
  if (film) URL.revokeObjectURL(film.url);
  film = null; $('report').textContent = '';
}
function closeMade() { $('out').removeAttribute('src'); $('out').load(); if (made) URL.revokeObjectURL(made.url); made = null; }

// ----- the saved video: the developed film again, cut and finished
function make() {
  const FPS = film.look.gauge.fps, { w, h } = planOf(film, film.n);
  tape.pause(); steps('saving'); $('bar').value = 0;
  return job(async (signal) => {
    let out = null, done = false;
    const input = openInput(film.file);
    try {
      const track = await input.getPrimaryVideoTrack(), px = new Uint8Array(w * h * 4), t0 = now();
      out = await openOutput(MADE, w, h, FPS, BITRATE, await soundOf(input));
      let n = 0;
      for await (const s of new MB.VideoSampleSink(track).samples()) {
        const vf = s.toVideoFrame(); s.close();
        try { draw(finish, vf, film, n, film.n, FPS, false); } finally { vf.close(); }
        await out.add(finish.read(px), film.ats[n], 0);
        if (signal.aborted) throw signal.reason;
        $('bar').value = ++n / film.n;
        if (n % SHOW_EVERY === 0) say(`Preparo il video: mancano circa ${minutes((now() - t0) / n * (film.n - n) / 1000)}`);
      }
      const file = await out.close(); out = null;
      made = { url: URL.createObjectURL(file), file: new File([file], `${clip.file.name.replace(/\.[^.]+$/, '')}_film.mp4`, { type: 'video/mp4' }) };
      done = true; $('out').src = made.url;
      report([...film.lines, `Taglio e finitura: ${Math.round((now() - t0) / n)} ms a fotogramma · ${w}×${h} · ${(file.size / 1e6).toFixed(0)} MB`]);
      say('Pronto da salvare.');
    } finally { input.dispose?.(); await out?.cancel(); steps(done ? 'done' : 'cut'); }
  });
}

// ----- hands
$('pick').onchange = () => {
  const file = $('pick').files[0]; $('pick').value = ''; if (!file) return;
  notes.length = 0; closeFilm(); small = null; centre = [0.5, 0.5]; $('moment').value = 0.5; $('zoom').value = 1; steps('film');
  job(async (signal) => {
    say('Apro il video…'); clip?.input.dispose?.(); clip = null;
    const c = await openClip(file); if (signal.aborted) return;
    clip = c;
  }).then(() => clip?.file === file && preview());
};
for (const id of ['film', 'scanner', 'gauge', 'moment']) $(id).onchange = () => { steps(); preview(); };
/** Another cut or defect after the video was made: it is no longer that one. */
const recut = () => { if (step !== 'done') return; closeMade(); steps('cut'); say('Rifai il video quando il taglio va bene.'); };
for (const id of ['cut', 'zoom', 'lens', 'light', 'wear']) $(id).oninput = recut;
$('develop').onclick = develop;
$('make').onclick = make;
$('back').onclick = () => { closeFilm(); forget(MASTER); forget(MADE); finish.answer(small.answer); steps('film'); say('Cambia pellicola e sviluppa di nuovo.'); };
$('stop').onclick = () => ctl?.abort(new Error('fermato'));
const playing = () => { $('play').textContent = tape.paused ? 'Riproduci' : 'Pausa'; };
tape.onplay = tape.onpause = playing;
$('play').onclick = () => (tape.paused ? tape.play().catch((e) => say(`Non riesco a riprodurlo: ${e.message}`)) : tape.pause());
$('view').onpointerdown = (e) => {
  if (step !== 'cut' || !film) return;
  const v = $('view'), from = [e.clientX, e.clientY], was = planOf(film, film.n), at = [(was.x + was.w / 2) / film.w, (was.y + was.h / 2) / film.h], k = was.w / v.clientWidth;
  v.setPointerCapture(e.pointerId);
  v.onpointermove = (m) => { centre = [at[0] - (m.clientX - from[0]) * k / film.w, at[1] - (m.clientY - from[1]) * k / film.h]; };
  v.onpointerup = v.onpointercancel = () => { v.onpointermove = null; };
};
$('save').onclick = () => {
  if (navigator.canShare?.({ files: [made.file] })) navigator.share({ files: [made.file] }).catch((e) => { if (e?.name !== 'AbortError') say(`Condivisione non riuscita: ${e.message}`); });
  else Object.assign(document.createElement('a'), { href: made.url, download: made.file.name }).click();
};
$('copy').onclick = () => navigator.clipboard.writeText($('report').textContent).then(() => { $('copy').textContent = 'Copiati'; }, () => { $('copy').textContent = 'Seleziona il testo a mano'; });

for (const [label, films] of [['Da cinepresa', CINE_FILMS], ['Da fotografia', FILMS]]) {
  const g = document.createElement('optgroup'); g.label = label;
  g.append(...films.map((f) => new Option(f.name, f.id))); $('film').append(g);
}
for (const g of GAUGES) $('gauge').add(new Option(`${g.name}, ${g.fps} fps`, g.mm));
for (const [id, list] of [['wear', WEAR], ['lens', LENS], ['light', LIGHT]]) for (const [v, name] of list) $(id).add(new Option(name, v));
$('wear').value = $('lens').value = '1';
$('gauge').value = GAUGE_DEFAULT;
$('film').value = store.get('fcf_film') || FILM_DEFAULT; if (!$('film').value) $('film').value = FILM_DEFAULT;
$('scanner').value = store.get('fcf_scanner') || 'none'; if (!$('scanner').value) $('scanner').value = 'none';
steps();
(async () => {
  if (!('VideoDecoder' in window) || !('VideoEncoder' in window)) throw new Error('Questo browser non legge o scrive i video');
  if (!await bootEngine()) throw new Error('Qui manca WebGPU');
  finish = createFinish($('view')); await forget(MASTER); await forget(MADE);   // what a page closed halfway left behind
  requestAnimationFrame(show);
  say('Pronto.'); $('pick').disabled = false; $('pickLabel').classList.remove('off');
})().catch((e) => say(`Non parte: ${e?.message || e}`));
