// A video file, read and written: what the app needs of it beside its photo path (app.js). Loaded with the first video opened. Decoding, the way to SDR and
// the HEVC colour tags are finally-compress-video's own (vendor/fcv).
import * as MB from '../vendor/fcv/vendor/mediabunny-1.65.1.min.mjs';
import { openSdrSource, pickSdrCodec, CS709, VUI709 } from '../vendor/fcv/app/lib/sdrpath.js';
import { colorPlan } from '../vendor/fcv/app/lib/colorinfo.js';
import { patchHvcC } from '../vendor/fcv/app/lib/hevc-vui.js';
import { newMade } from './catalog.js';
import { MARKER } from './exif.js';
import { STRIDE } from './cine.js';

export const SHORT_SIDE = 1080, LONG_SIDE = 1920;   // the finished video's, px; the long one only where a frame or a mat is around the picture (a story: 1080 x 1920)
const BITRATE = 40e6;        // of a whole 1920 x 1080 (a smaller cut: its share). The grain is new in every frame and the encoder throws it away first. Left of it in a
                             // flat sky (x265 without B frames standing in for the phone's encoder, Gold 200): 36 mm 9 % at 24 Mbps, 32 % at 40; 16 mm 59 % and 69 %; Super 8 77 % and 84 %
const KEY_S = 2;             // a key frame every 2 s (a choice)

const CLIPS = 2;               // kept open, each with up to 8 MB of its file read (mediabunny's own cache): the one on screen and one a thumbnail is made of
const clips = new Map();       // File -> its clip (a promise), the last used at the end
/** The clip of `file`: { times (µs), seconds, w, h (upright), src, rot, tracks, sound, tags (tagsOf) }. */
export function openClip(file, log) {
  const c = clips.get(file) ?? readClip(file, log).catch((e) => { clips.delete(file); throw unreadable(e, log); });
  clips.delete(file); clips.set(file, c);
  if (clips.size > CLIPS) clips.delete(clips.keys().next().value);
  return c;
}
/** A file that does not open, in plain words; the libraries' own go to the log. */
function unreadable(e, log) {
  log(`video: ${e?.name}: ${e?.message || e}`);
  return new Error('Questo video non si apre: è rovinato o di un tipo che non conosco');
}
async function readClip(file, log) {
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS }), track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('no video track');
  const times = [];
  for await (const p of new MB.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) if (p.timestamp >= 0) times.push(Math.round(p.timestamp * 1e6));
  times.sort((a, b) => a - b);
  const src = await openSdrSource({ MB, track, log: (t) => log(`video: ${t}`), plan: colorPlan('sdr', await track.getColorSpace()) }), rot = track.rotation / 90;
  const tracks = await input.getAudioTracks(), tags = tagsOf(await input.getMetadataTags().catch(() => ({})), file);
  // sound: 'yes', its AAC track (an iPhone's spatial one beside it is not for a browser), copied as it is; 'other': only of a kind that is not copied; 'none'
  return { times, src, rot, tracks, tags, sound: tracks.some((t) => t.codec === 'aac') ? 'yes' : tracks.length ? 'other' : 'none', seconds: (times.at(-1) - times[0]) / 1e6, w: rot & 1 ? src.height : src.width, h: rot & 1 ? src.width : src.height };
}
/** The source frames nearest to each tick of `fps`, from the share `at` of the clip: [{ ts, dur, at }] in µs, at most `most`. A slower clip keeps its own. */
export function pickFrames({ times }, fps, at = 0, most = Infinity) {
  const out = [], end = times.at(-1), t0 = Math.max(times[0], Math.min(times[0] + at * (end - times[0]), end - (most - 1) * 1e6 / fps));
  for (let k = 0, i = 0; t0 + k * 1e6 / fps <= end + 1 && out.length < most; k++) {
    const t = t0 + k * 1e6 / fps;
    while (i + 1 < times.length && Math.abs(times[i + 1] - t) <= Math.abs(times[i] - t)) i++;
    if (out.at(-1)?.ts !== times[i]) out.push({ ts: times[i], dur: 1e6 / fps, at: Math.round(k * 1e6 / fps) });
  }
  return out;
}
/** The clip's frames of `list` at `scale` of its size, turned by `turn` quarters more: (its canvas, n) to `each`, one at a time. */
export async function readFrames(clip, list, scale, turn, signal, each) {
  const cw = STRIDE * Math.floor(clip.src.width * scale / STRIDE + 1e-6), ch = 2 * Math.round(clip.src.height * scale / 2), rot = clip.rot + turn & 3, [w, h] = rot & 1 ? [ch, cw] : [cw, ch];
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true });
  let n = 0;
  for await (const vf of clip.src.frames(list, null, signal, { width: cw, height: ch })) {
    try { x.setTransform(1, 0, 0, 1, w / 2, h / 2); x.rotate(rot * Math.PI / 2); x.drawImage(vf, -cw / 2, -ch / 2, cw, ch); } finally { vf.close(); }
    if (signal?.aborted) throw signal.reason;
    await each(c, n++);
  }
}
/** A frame's canvas as the app's preview: display-p3 RGBA. */
export const pixelsOf = (c) => ({ data: c.getContext('2d').getImageData(0, 0, c.width, c.height, { colorSpace: 'display-p3' }).data, w: c.width, h: c.height, p3: true });
/** The frame at the share `at` of the clip, no larger than the finished video, as an opened photo is (createImageBitmap). */
export async function still(file, at, log) {
  if (!('VideoDecoder' in window) || !('VideoEncoder' in window)) throw new Error('Questo browser non sa leggere i video');
  const clip = await openClip(file, log);
  let bmp = null;
  await readFrames(clip, pickFrames(clip, 24, at, 1), Math.min(1, SHORT_SIDE / Math.min(clip.w, clip.h)), 0, null, async (c) => { bmp = await createImageBitmap(c); }).catch((e) => { throw unreadable(e, log); });
  return Object.assign(bmp, { seconds: clip.seconds, sound: clip.sound });
}

// ---------- 8-bit RGB -> video ----------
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

// ---------- when, where and with what it was shot ----------
const QT = 'com.apple.quicktime.', KEPT = ['creationdate', 'location.ISO6709', 'make', 'model'];   // what a saved photo keeps too (exif.js); the date has its time zone
/** What the finished video keeps of the shot video's: { when (a Date), keys: [[name, text]] }. Without the camera's own date, the file's. */
function tagsOf({ raw = {}, creationTime }, file) {
  const keys = KEPT.map((k) => [QT + k, raw[QT + k]]).filter(([, v]) => typeof v === 'string' && v);
  const shot = new Date(keys[0]?.[0] === `${QT}creationdate` ? keys[0][1].replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : NaN), when = +shot ? shot : creationTime ?? new Date(file.lastModified);
  if (!+shot) keys.unshift([`${QT}creationdate`, `${when.toISOString().slice(0, 19)}Z`]);
  return { when, keys: [...keys.filter(([k], i) => !i || k !== `${QT}creationdate`), [`${QT}software`, MARKER]] };
}
const u32 = (...n) => { const d = new DataView(new ArrayBuffer(4 * n.length)); n.forEach((v, i) => d.setUint32(4 * i, v)); return new Uint8Array(d.buffer); };
const text = (t) => new TextEncoder().encode(t);
async function box(type, ...parts) { const body = await new Blob(parts).arrayBuffer(); return new Blob([u32(body.byteLength + 8), type, body]); }
/** The `meta` box Apple's Photos reads (QuickTime File Format, "Metadata"): the keys, then a UTF-8 text each. Mediabunny drops keys such as these, or puts them
 * in moov/udta, where the iPhone may not look (not verified on one: finally-compress-video, docs/research/10); a camera's own are in moov/meta, as here. */
async function metaBox(tags) {
  const names = await Promise.all(tags.map(([k]) => box('mdta', text(k))));
  const items = await Promise.all(tags.map(async ([, v], i) => box(u32(i + 1), await box('data', u32(1, 0), text(v)))));
  return new Uint8Array(await (await box('meta', await box('hdlr', u32(0, 0), 'mdta', u32(0, 0, 0), new Uint8Array(1)), await box('keys', u32(0, tags.length), ...names), await box('ilst', ...items))).arrayBuffer());
}

// ---------- the finished file ----------
const IN_MEMORY = 150e6;   // bytes: a browser without a private folder (a private window) keeps the file in memory, up to half a minute of it (a choice: past it an iPhone's page is closed)
/** An MP4 being written (w, h even) to be saved as `name`, with the clip's own sound as it is (its AAC track). */
export async function openWriter(clip, w, h, fps, name, log) {
  let made = null, target, moov = null;   // moov: the index, the last box of the file: { at, size }
  const meta = await metaBox(clip.tags.keys);
  const bitrate = Math.round(BITRATE * Math.max(0.4, w * h / (1920 * 1080)));
  const need = clip.seconds * bitrate / 8, disk = await navigator.storage?.estimate?.().catch(() => null), room = `servono circa ${Math.ceil(need / 1e8) / 10} GB liberi per questo video`;
  if (disk?.quota && disk.quota - disk.usage < need) throw new Error(`Non c’è spazio: ${room}`);
  try {
    made = await newMade(name);
    const to = await made.handle.createWritable();
    target = new MB.StreamTarget(new WritableStream({
      write: (c) => to.write(c), abort: (e) => to.abort(e),
      async close() { if (moov) { await to.write({ type: 'write', position: moov.at + moov.size, data: meta }); await to.write({ type: 'write', position: moov.at, data: u32(moov.size + meta.length) }); } await to.close(); },
    }), { chunked: true, chunkSize: 2 ** 22 });   // 4 MB at a time (a choice)
  } catch (e) {
    await made?.drop(); made = null;
    log(`video: no disk (${e?.message || e}), kept in memory`);
    if (need > IN_MEMORY) throw new Error(`Qui non c’è spazio (è una finestra privata?): ${room}`);
    target = new MB.BufferTarget();
  }
  const codec = await pickSdrCodec(w, h, fps), out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: false, onMoov: (data, at) => { moov = { at, size: data.length }; } }), target });
  const cancel = async () => { await out.cancel().catch(() => {}); await made?.drop(); };
  const enc = new MB.VideoSampleSource({ codec: codec.kind, bitrate, keyFrameInterval: KEY_S, latencyMode: 'quality',
    onEncodedPacket: (_, meta) => {   // Safari's encoder does not say the colour (finally-compress-video): BT.709 in the container and in the stream
      const c = meta?.decoderConfig; if (!c) return;
      c.colorSpace = CS709;
      if (codec.kind === 'hevc') try { c.description = patchHvcC(new Uint8Array(c.description), VUI709); } catch (e) { log(`video: VUI ${e.message}`); }
    } });
  out.addVideoTrack(enc, { frameRate: fps }); out.setMetadataTags({ creationTime: clip.tags.when });
  let sound = null;
  for (const t of clip.tracks) if (!sound && t.codec === 'aac') sound = { config: await t.getDecoderConfig(), packets: new MB.EncodedPacketSink(t).packets(), to: new MB.EncodedAudioPacketSource('aac') };
  if (sound) out.addAudioTrack(sound.to); else log('video: no AAC sound');
  try { await out.start(); } catch (e) { await cancel(); throw e; }
  const nv = new Uint8Array(w * h * 1.5), lut = levelsOf709(), start = clip.times[0] / 1e6;
  let heard = await sound?.packets.next();
  /** The sound up to `till`, s. Over before the pictures, its track is closed: the file writer waits for a packet of every open one, and kept all the video still to come in memory. */
  async function hear(till) {
    for (; heard && !heard.done && heard.value.timestamp - start < till; heard = await sound.packets.next()) {
      const t = heard.value.timestamp - start;
      if (t >= 0) await sound.to.add(heard.value.clone({ timestamp: t }), { decoderConfig: sound.config });
    }
    if (heard?.done) { heard = null; sound.to.close(); }
  }
  return {
    codec: codec.kind,
    /** A developed frame (RGBA) at `at` µs, and the sound up to its end, a few packets at a time beside the pictures. */
    async add(px, at) {
      await hear(at / 1e6 + 1 / fps);
      const sample = new MB.VideoSample(toFrame(px, w, h, lut, nv, at, Math.round(1e6 / fps)));
      try { await enc.add(sample); } finally { sample.close(); }
    },
    async close() { await out.finalize(); await made?.keep(); return made ? made.handle.getFile() : new Blob([new Uint8Array(target.buffer, 0, moov.at), u32(moov.size + meta.length), new Uint8Array(target.buffer, moov.at + 4), meta]); },
    cancel,
  };
}
