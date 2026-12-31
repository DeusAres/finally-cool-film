// Libreria's grid thumbnails off the main thread (module worker; library.js keeps a small pool of them, user 2026-12-07: "un
// piccolo parallelismo per il loading della libreria, basta sia veloce"). One request at a time per worker.
// Protocol: in { id, file, h } (a File, its thumbnail's height in px); out { id, blob } (a JPEG) or { id, error }.
// The fastest picture the file holds, the photo as shot, before any look:
//   JPEG / PNG / HEIC..., a developed TIFF (where the browser reads them: Safari): the browser's decode, scaled while decoding (createImageBitmap resizeHeight).
//   DNG, NEF: the largest embedded JPEG preview (a NEF's full-size one in its first SubIFD); ORF: the maker note's preview (Olympus CameraSettings 0x2020, tags 0x101 / 0x102,
//     offsets from the maker note's start; 3200x2400 at ~50 KB into the sample ORF). Only the IFDs and that JPEG are read
//     (small slices: the file is not loaded).
//   A raw without a preview (Indigo's DNGs hold only the raw and a 512x384 mask): a reduced decode (raw.js, longest side
//     RAW_SIDE) shown as the app's 'before' view (rawPreviewRGBA): ~0.5-0.9 s a file (node, one core, the samples).
import { decodeRaw, isRaw, rawPreviewRGBA } from './raw.js';
import { tiffMagic } from './dng.js';
import { isORFHeader } from './orf.js';
import { toJpeg } from './thumbjpeg.js';

const RAW_SIDE = 480;        // reduced decode's longest side, px (above the grid's 300 px thumbnail height for a landscape)
const PREVIEW_MAX = 12e6;    // an embedded JPEG larger than this is not a preview (bytes; a choice)

self.onmessage = async ({ data: { id, file, h } }) => {
  try { self.postMessage({ id, blob: await thumbOf(file, h) }); }
  catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};

async function thumbOf(file, h) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!tiffMagic(head) || !await isRaw(file)) {
    const bmp = await createImageBitmap(file, { resizeHeight: h, resizeQuality: 'medium' });   // EXIF orientation applied
    try { return await toJpeg(bmp, 1, h); } finally { bmp.close(); }
  }
  const pv = await embedded(file, isORFHeader(head));
  if (pv) {
    const bmp = await createImageBitmap(pv.blob);
    try { return await toJpeg(bmp, pv.orientation, h); } finally { bmp.close(); }
  }
  const r = await decodeRaw(await file.arrayBuffer(), { maxLongSide: RAW_SIDE });   // oriented
  const c = new OffscreenCanvas(r.w, r.h), g = c.getContext('2d', { colorSpace: 'display-p3' });
  g.putImageData(new ImageData(rawPreviewRGBA(r), r.w, r.h, { colorSpace: 'display-p3' }), 0, 0);
  const bmp = await createImageBitmap(c);
  try { return await toJpeg(bmp, 1, h); } finally { bmp.close(); }
}

/** A TIFF raw's embedded JPEG preview, read by slices: { blob, orientation } or null. DNG, NEF: the largest JPEG among IFD0's chain
 * and its SubIFDs (JPEG-compressed strips, or a JPEGInterchangeFormat pair; not the CFA / LinearRaw itself). ORF: the maker
 * note's preview. */
async function embedded(file, orf) {
  const at = async (off, len) => new DataView(await file.slice(off, off + len).arrayBuffer());
  const le = (await at(0, 2)).getUint16(0) === 0x4949;
  const TYPE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 13: 4 };
  /** The IFD at `off` (offsets in it relative to `base`): { tags: Map(tag -> number[] or { off, n }), next }. */
  async function ifd(off, base = 0) {
    const n = (await at(off, 2)).getUint16(0, le), dv = await at(off + 2, n * 12 + 4), tags = new Map();
    for (let i = 0; i < n; i++) {
      const e = i * 12, tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), cnt = dv.getUint32(e + 4, le);
      const size = (TYPE[type] || 1) * cnt;
      if (type !== 3 && type !== 4 && type !== 13) { tags.set(tag, { off: size <= 4 ? off + 2 + e + 8 : dv.getUint32(e + 8, le) + base, n: size }); continue; }
      const vals = size <= 4 ? new DataView(dv.buffer, e + 8, 4) : await at(dv.getUint32(e + 8, le) + base, Math.min(size, 64));
      tags.set(tag, Array.from({ length: Math.min(cnt, 16) }, (_, k) => (type === 3 ? vals.getUint16(2 * k, le) : vals.getUint32(4 * k, le))));
    }
    return { tags, next: dv.getUint32(n * 12, le) };
  }
  const one = (d, t) => d.tags.get(t)?.[0];
  const ifd0 = await ifd((await at(4, 4)).getUint32(0, le)), orientation = one(ifd0, 274) || 1;
  const jpegAt = async (off, len) => {
    if (!off || !len || len > PREVIEW_MAX || off + len > file.size) return null;
    const m = await at(off, 2);
    return m.getUint8(0) === 0xff && m.getUint8(1) === 0xd8 ? { off, len } : null;
  };
  let best = null;
  if (orf) {
    const exif = one(ifd0, 34665), mn = exif && (await ifd(exif)).tags.get(0x927c);
    if (!mn?.off) return null;
    const sig = new Uint8Array(await file.slice(mn.off, mn.off + 12).arrayBuffer());
    if (String.fromCharCode(...sig.subarray(0, 7)) !== 'OLYMPUS') return null;   // the new-style maker note (offsets from its start)
    const cs = one(await ifd(mn.off + 12, mn.off), 0x2020);
    if (!cs) return null;
    const set = await ifd(cs + mn.off, mn.off);
    best = await jpegAt(one(set, 0x101) + mn.off, one(set, 0x102));
  } else {
    const seen = new Set(), list = [];
    const walk = async (off) => {
      for (let n = 0; off && off < file.size && !seen.has(off) && n < 16; n++) {
        seen.add(off);
        const d = off === ifd0Off ? ifd0 : await ifd(off); list.push(d);
        for (const s of d.tags.get(330) || []) await walk(s);   // SubIFDs
        off = d.next;
      }
    };
    const ifd0Off = (await at(4, 4)).getUint32(0, le);
    await walk(ifd0Off);
    for (const d of list) {
      const photo = one(d, 262);
      if (photo === 32803 || photo === 34892) continue;   // the raw itself (CFA, LinearRaw)
      const comp = one(d, 259), off = one(d, 513) || (comp === 6 || comp === 7 ? one(d, 273) : 0), len = one(d, 514) || one(d, 279);
      const j = await jpegAt(off, len);
      if (j && (!best || j.len > best.len)) best = j;
    }
  }
  return best && { blob: file.slice(best.off, best.off + best.len, 'image/jpeg'), orientation };
}
