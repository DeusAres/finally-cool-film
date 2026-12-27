// Nikon NEF decoder (Bayer NEFs of the D and Z bodies, Df, Coolpix A, Nikon 1): Nikon's lossless / lossy compression at
// 12 and 14 bit, uncompressed 12-bit packed, 14-bit packed or 16-bit words.
// Dependency-free ES module; same output contract as dng.js decodeDNG:
//   decodeNEF(arrayBuffer, { maxLongSide }) -> { w, h, rgb (linear Rec.2020, D65), space, exposure: 0, meta }
//
// Pipeline (dcraw / LibRaw: tiff.cpp picks the unpacker, nikon.cpp reads the maker note, nikon_load_raw decompresses):
// TIFF (II or MM; the raw in a SubIFD: NewSubFileType 0, CFA) + Nikon MakerNote ('Nikon\0' + a TIFF of its own:
// NEFLinearizationTable 0x0096, WB_RBLevels 0x000c, BlackLevel 0x003d, crop 0x0045) -> unpack (nikon_load_raw: Huffman-coded
// differences from the same-colour pixel two columns left, a lossy file's codes through the table's curve; or the uncompressed
// packings, told apart by the strip's size) -> dng.js linearizeCFA -> dng.js developCFA, colour from the Adobe ColorMatrix of
// the model (XYZ D65 -> camera, /10000).
// Rejected with an error: High Efficiency NEF (HE / HE*, TicoRAW: Z 8, Z 9, Z f...), sRAW (YUV "RAW S" of D810 / D4S / Df...),
// the striped 12-bit packing, the D1 / D1X and the Coolpix bodies but the A (other raw formats: CMYG sensors, NRW quirks).
// Not applied: lens corrections, the encrypted WB of bodies without WB_RBLevels (D100, D70...: daylight instead).

import { parseTIFF, tiffMagic, huffLUT, cameraColour, developCFA, linearizeCFA, shotMeta, D65 } from './dng.js';

// The scene's light (raw.js `light`, color.js sceneLight) no more magenta than daylight, the CIE locus below (7.22). One D65 matrix per model reads
// the as-shot white too magenta: 15 of 18 NEFs at hand under the locus, by up to 0.024 in y, and the film took it for the light of the scene (lilac
// rocks). Not on DNGs: five of a phone, with its maker's matrices, are within 0.004 of the locus but one at dusk, 0.020 under it, whose purple sky is
// real. A NEF at dusk loses that purple: the price.
const daylightY = (x) => -3 * x * x + 2.87 * x - 0.275;

/**
 * Adobe ColorMatrix (D65) per Nikon model, x10000, from LibRaw's colordata (adobe_coeff; Adobe DNG Converter values), as
 * [model prefix, matrix, black] in LibRaw's order: the first prefix the model starts with wins (D810A before D810, D3S before
 * D3, Z fc before Z f; 'Z 6' also covers the Z 6_2). `black`: LibRaw's fallback black level (14-bit units, as BlackLevel
 * 0x003d) for a file without one. null: a body LibRaw lists whose files this decoder does not read (D1: WB as analog
 * balance; D1X: non-square pixels; Coolpix but the A: NRW / E-series formats). Left out: LibRaw's 4-colour (CMYG) and
 * E-series Coolpix entries.
 */
const ADOBE = [
  ['D3000', [8736, -2458, -935, -9075, 16894, 2251, -1354, 1242, 8263]],
  ['D3100', [7911, -2167, -813, -5327, 13150, 2408, -1288, 2483, 7968]],
  ['D3200', [7013, -1408, -635, -5268, 12902, 2640, -1470, 2801, 7379]],
  ['D3300', [6988, -1384, -714, -5631, 13410, 2447, -1485, 2204, 7318]],
  ['D3400', [6988, -1384, -714, -5631, 13410, 2447, -1485, 2204, 7318]],
  ['D3500', [8821, -2938, -785, -4178, 12142, 2287, -824, 1651, 6860]],
  ['D5000', [7309, -1403, -519, -8474, 16008, 2622, -2433, 2826, 8064]],
  ['D5100', [8198, -2239, -724, -4871, 12389, 2798, -1043, 2050, 7181]],
  ['D5200', [8322, -3112, -1047, -6367, 14342, 2179, -988, 1638, 6394]],
  ['D5300', [6988, -1384, -714, -5631, 13410, 2447, -1485, 2204, 7318]],
  ['D5500', [8821, -2938, -785, -4178, 12142, 2287, -824, 1651, 6860]],
  ['D5600', [8821, -2938, -785, -4178, 12142, 2287, -824, 1651, 6860]],
  ['D7000', [8198, -2239, -724, -4871, 12389, 2798, -1043, 2050, 7181]],
  ['D7100', [8322, -3112, -1047, -6367, 14342, 2179, -988, 1638, 6394]],
  ['D7200', [8322, -3112, -1047, -6367, 14342, 2179, -988, 1638, 6394]],
  ['D7500', [8813, -3210, -1036, -4703, 12868, 2021, -1054, 1940, 6129]],
  ['D100', [5902, -933, -782, -8983, 16719, 2354, -1402, 1455, 6464]],
  ['D200', [8367, -2248, -763, -8758, 16447, 2422, -1527, 1550, 8053]],
  ['D300', [9030, -1992, -715, -8465, 16302, 2255, -2689, 3217, 8069]],   // D300, D300S
  ['D500', [8813, -3210, -1036, -4703, 12868, 2021, -1054, 1940, 6129]],
  ['D600', [8178, -2245, -609, -4857, 12394, 2776, -1207, 2086, 7298]],
  ['D610', [8178, -2245, -609, -4857, 12394, 2776, -1207, 2086, 7298]],
  ['D700', [8139, -2171, -663, -8747, 16541, 2295, -1925, 2008, 8093]],
  ['D750', [9020, -2890, -715, -4535, 12436, 2348, -934, 1919, 7086], 600],
  ['D780', [9943, -3269, -839, -5323, 13269, 2259, -1198, 2083, 7557], 600],
  ['D800', [7866, -2108, -555, -4869, 12483, 2681, -1176, 2069, 7501]],   // D800, D800E
  ['D810A', [11973, -5685, -888, -1965, 10326, 1901, -115, 1123, 7169]],
  ['D810', [9369, -3195, -791, -4488, 12430, 2301, -893, 1796, 6872]],
  ['D850', [10405, -3755, -1270, -5461, 13787, 1793, -1040, 2015, 6785]],
  ['D40X', [8819, -2543, -911, -9025, 16928, 2151, -1329, 1213, 8449]],
  ['D40', [6992, -1668, -806, -8138, 15748, 2543, -874, 850, 7897]],
  ['D50', [7732, -2422, -789, -8238, 15884, 2498, -859, 783, 7330]],
  ['D60', [8736, -2458, -935, -9075, 16894, 2251, -1354, 1242, 8263]],
  ['D70', [7732, -2422, -789, -8238, 15884, 2498, -859, 783, 7330]],   // D70, D70s
  ['D80', [8629, -2410, -883, -9055, 16940, 2171, -1490, 1363, 8520]],
  ['D90', [7309, -1403, -519, -8474, 16008, 2622, -2434, 2826, 8064]],
  ['D1H', [7659, -2238, -935, -8942, 16969, 2004, -2701, 3051, 8690]],
  ['D1X', null],
  ['D1', null],
  ['D2H', [5733, -911, -629, -7967, 15987, 2055, -3050, 4013, 7048]],   // D2H, D2Hs
  ['D2X', [10231, -2768, -1254, -8302, 15900, 2551, -797, 681, 7148]],   // D2X, D2Xs
  ['D3S', [8828, -2406, -694, -4874, 12603, 2541, -660, 1509, 7587]],
  ['D3X', [7171, -1986, -648, -8085, 15555, 2718, -2170, 2512, 7457]],
  ['D3', [8139, -2171, -663, -8747, 16541, 2295, -1925, 2008, 8093]],
  ['D4', [8598, -2848, -857, -5618, 13606, 2195, -1002, 1773, 7137]],   // D4, D4S
  ['D5', [9200, -3522, -992, -5755, 13803, 2117, -753, 1486, 6338]],
  ['D6', [9028, -3423, -1035, -6321, 14265, 2217, -1013, 1683, 6928]],
  ['Df', [8598, -2848, -857, -5618, 13606, 2195, -1002, 1773, 7137]],
  ['Z 30', [10339, -3822, -890, -4183, 12023, 2436, -671, 1638, 7049]],
  ['Z50_2', [11640, -4829, -1079, -5107, 13006, 2325, -972, 1711, 7380]],
  ['Z 50', [11640, -4829, -1079, -5107, 13006, 2325, -972, 1711, 7380]],
  ['Z5_2', [13133, -5542, -1280, -4325, 12543, 1972, 34, 792, 7662]],
  ['Z 5', [8695, -2558, -648, -5015, 12711, 2575, -1279, 2215, 7514]],
  ['Z6_3', [11206, -4286, -941, -4879, 12847, 2251, -745, 1654, 7374]],
  ['Z 6', [9943, -3269, -839, -5323, 13269, 2259, -1198, 2083, 7557]],
  ['Z 7', [13705, -6004, -1400, -5464, 13568, 2062, -940, 1706, 7618]],
  ['Z 8', [11423, -4564, -1123, -4816, 12895, 2119, -210, 1061, 7282]],
  ['Z 9', [13389, -6049, -1441, -4544, 12757, 1969, 229, 498, 7390]],
  ['Z fc', [11640, -4829, -1079, -5107, 13006, 2325, -972, 1711, 7380]],
  ['Z f', [11607, -4491, -977, -4522, 12460, 2304, -458, 1519, 7616]],
  ['ZR', [11206, -4286, -941, -4879, 12847, 2251, -745, 1654, 7374]],
  ['COOLPIX A1000', null],
  ['COOLPIX A', [8198, -2239, -724, -4871, 12389, 2798, -1043, 2050, 7181]],
  ['COOLPIX', null],
  ['1 AW1', [6588, -1305, -693, -3277, 10987, 2634, -355, 2016, 5106]],
  ['1 J3', [6588, -1305, -693, -3277, 10987, 2634, -355, 2016, 5106]],
  ['1 J4', [5958, -1559, -571, -4021, 11453, 2939, -634, 1548, 5087]],
  ['1 J5', [7520, -2518, -645, -3844, 12102, 1945, -913, 2249, 6835]],
  ['1 S2', [6612, -1342, -618, -3338, 11055, 2623, -174, 1792, 5075], 200],
  ['1 V2', [6588, -1305, -693, -3277, 10987, 2634, -355, 2016, 5106]],
  ['1 V3', [5958, -1559, -571, -4021, 11453, 2939, -634, 1548, 5087], 200],
  ['1 ', [8994, -2667, -865, -4594, 12324, 2552, -699, 1786, 6260]],   // 1 J1, J2, S1, V1
];

/** The ADOBE entry of a model (EXIF Model without the 'NIKON ' prefix), or undefined. */
const adobeOf = (model) => ADOBE.find(([p]) => model.toUpperCase().startsWith(p.toUpperCase()));

/**
 * The image area of a raw `rawW` wide on bodies whose maker note has no crop (0x0045): LibRaw identify's per-model margins
 * (garbage columns at the right, a few at the left), [left_margin, width cut, height cut]: the image is the columns
 * left .. left + rawW - cut. Bodies not listed (D750, the Z...) use the whole raw.
 */
function margins(model, rawW) {
  if (/^D(40X|60|80|3000)$/.test(model)) return [0, 4, 3];
  if (/^D(3|3S|700)$/.test(model)) return [2, 4, 0];
  if (model === 'D3100') return [6, 28, 0];
  if (/^D(5000|90)$/.test(model)) return [0, 42, 0];
  if (/^(D5100|D7000|COOLPIX A)$/.test(model)) return [0, 44, 0];
  if (/^(D3200|D600|D610|D800)/.test(model)) return [0, 46, 0];
  if (/^(D4|Df)$/.test(model)) return [2, 52, 0];
  if (model === 'D500') return [0, 0, 0];
  if (/^D(40|50|70)/.test(model)) return [0, 1, 0];
  if (model === 'D200') return [1, 4, 0];
  if (/^D2H/.test(model)) return [6, 14, 0];
  if (/^D2X/.test(model)) return [0, rawW === 3264 ? 32 : 8, 0];   // 3264: the in-camera high-speed crop
  if (/^D300/.test(model)) return [0, 32, 0];
  if (/^1 /.test(model)) return [0, 0, 2];
  return [0, 0, 0];
}

/** A Nikon NEF: Make NIKON (TIFF magic 42), not a DNG (Adobe's DNGs of NEFs keep the camera's Make). */
export function isNEF(buf) {
  if (tiffMagic(new Uint8Array(buf, 0, 4)) !== 42) return false;
  const P = parseTIFF(buf);
  return /^NIKON/i.test(P.str(P.ifd0, 271)) && !P.ifd0.tags.has(50706);
}

/** The full-size CFA image: the largest NewSubFileType 0, PhotometricInterpretation CFA IFD among IFD0 and its SubIFDs (a
 * Z body also holds a reduced CFA, type 1). */
function rawIFD(P) {
  const all = [P.ifd0, ...(P.values(P.ifd0, 330) || []).map((o) => P.readIFD(o))];
  const size = (d) => P.one(d, 256, 0) * P.one(d, 257, 0);
  return all.filter((d) => P.one(d, 254, 0) === 0 && P.one(d, 262, 0) === 32803 && size(d) > 0)
    .reduce((a, d) => (!a || size(d) > size(a) ? d : a), null);
}

/** The Nikon MakerNote (Exif 0x927c: 'Nikon\0', version 2, then a TIFF whose offsets start at its own header), or null. */
function makerNote(P, exif) {
  const t = exif.tags.get(0x927c);
  if (!t || t.count < 18) return null;
  const sig = new Uint8Array(P.dv.buffer, t.at, 7);
  if (String.fromCharCode(...sig.subarray(0, 6)) !== 'Nikon\0' || sig[6] !== 2) return null;
  return parseTIFF(P.dv.buffer, t.at + 10);
}

/** Nikon's Huffman trees (dcraw / LibRaw nikon_tree): 16 counts of codes per length, then the symbols (low nibble: the
 * difference's bit length; high nibble: its left shift, lossy only). 32 bytes each as in LibRaw: tree 0 lists one symbol
 * fewer than its codes, the last one is the 0 of the padding. */
const NIKON_TREE = [
  [0, 1, 5, 1, 1, 1, 1, 1, 1, 2, 0, 0, 0, 0, 0, 0, 5, 4, 3, 6, 2, 7, 1, 0, 8, 9, 11, 10, 12],   // 12-bit lossy
  [0, 1, 5, 1, 1, 1, 1, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0x39, 0x5a, 0x38, 0x27, 0x16, 5, 4, 3, 2, 1, 0, 11, 12, 12],   // after split
  [0, 1, 4, 2, 3, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 4, 6, 3, 7, 2, 8, 1, 9, 0, 10, 11, 12],   // 12-bit lossless
  [0, 1, 4, 3, 1, 1, 1, 1, 1, 2, 0, 0, 0, 0, 0, 0, 5, 6, 4, 7, 8, 3, 9, 2, 1, 0, 10, 11, 12, 13, 14],   // 14-bit lossy
  [0, 1, 5, 1, 1, 1, 1, 1, 1, 1, 2, 0, 0, 0, 0, 0, 8, 0x5c, 0x4b, 0x3a, 0x29, 7, 6, 5, 4, 3, 2, 1, 0, 13, 14],   // after split
  [0, 1, 4, 2, 2, 3, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 7, 6, 8, 5, 9, 4, 10, 3, 11, 12, 2, 0, 1, 13, 14],   // 14-bit lossless
].map((t) => { const a = new Uint8Array(32); a.set(t); return a; });

/**
 * The NEFLinearizationTable (maker note 0x0096; 0x008c on older bodies), as LibRaw nikon_read_curve / nikon_load_raw read it:
 * version bytes (0x46: lossless; 0x44: lossy, 0x20 / 0x40 with a curve sampled every `step` codes and a row where the tree
 * changes), the four predictors' start values vpred[row parity][column parity], the curve (codes -> raw levels; identity when
 * lossless). Returns { tree, vpred, curve, max, split }.
 */
function linearization(M, bps) {
  const t = M.ifd0.tags.get(0x0096) || M.ifd0.tags.get(0x008c);
  if (!t) return null;
  const dv = M.dv, le = M.le, v0 = dv.getUint8(t.at), v1 = dv.getUint8(t.at + 1);
  const p = t.at + 2 + (v0 === 0x49 || v1 === 0x58 ? 2110 : 0);   // LibRaw: these versions start 2110 bytes further
  const vpred = [0, 1, 2, 3].map((i) => dv.getUint16(p + 2 * i, le)), csize = dv.getUint16(p + 8, le);
  const curve = new Uint16Array(0x10000).map((_, i) => i);
  let max = (1 << bps) & 0x7fff, step = max;
  if (csize > 1) step = Math.floor(max / (csize - 1));
  if (v0 === 0x44 && (v1 === 0x20 || (v1 === 0x40 && step > 3)) && step > 0) {
    if (v1 === 0x40) { step >>= 2; max >>= 2; }
    for (let i = 0; i < csize; i++) curve[i * step] = dv.getUint16(p + 10 + 2 * i, le);
    for (let i = 0; i < max; i++) {
      const k = i % step, a = i - k;
      curve[i] = Math.floor((curve[a] * (step - k) + curve[a + step] * k) / step);
    }
  } else if (v0 !== 0x46 && csize <= 0x4001) {
    for (let i = 0; i < csize; i++) curve[i] = dv.getUint16(p + 10 + 2 * i, le);   // the curve itself, one level per code
  }
  // nikon_load_raw: its own range for the error check; a lossy 0x20 / 0x40 table switches tree at row `split`
  let split = 0, top = (1 << bps) & 0x7fff;
  if (v0 === 0x44 && (v1 === 0x20 || v1 === 0x40)) {
    if (v1 === 0x40) top >>= 2;
    split = dv.getUint16(t.at + 562, le);
  }
  while (top > 2 && curve[top - 2] === curve[top - 1]) top--;
  return { tree: (v0 === 0x46 ? 2 : 0) + (bps === 14 ? 3 : 0), vpred, curve, max: top, split };
}

/**
 * Nikon compressed NEF (LibRaw nikon_load_raw), into a W x H Uint16Array (levels <= white). Bitstream MSB first, no byte
 * stuffing; per pixel a Huffman symbol (bit length, shift), that many bits of difference (JPEG sign rule), added to the
 * predictor of its column parity: vpred[row parity] for the first two columns of a row, then the previous same-colour pixel.
 */
function nikonDecompress(u8, off, end, W, H, white, lin) {
  const out = new Uint16Array(W * H), vpred = Int32Array.from(lin.vpred), curve = lin.curve;
  let lut = huffLUT(NIKON_TREE[lin.tree], 0).lut, max = lin.max, min = 0;
  let pos = off, buf = 0, vb = 0, errors = 0;
  const fill = () => { while (vb < 16) { buf = ((buf << 8) | (pos < end ? u8[pos++] : 0)) >>> 0; vb += 8; } };
  for (let row = 0; row < H; row++) {
    if (lin.split && row === lin.split) { lut = huffLUT(NIKON_TREE[lin.tree + 1], 0).lut; min = 16; max += 32; }
    let h0 = 0, h1 = 0;
    const o = row * W;
    for (let col = 0; col < W; col++) {
      fill();
      const e = lut[(buf >>> (vb - 16)) & 0xffff];
      if (!e) errors++;
      vb -= e >> 8;
      const len = e & 15, shl = (e >> 4) & 15, n = len - shl;
      fill();
      const bits = n > 0 ? (buf >>> (vb - n)) & ((1 << n) - 1) : 0;
      vb -= n > 0 ? n : 0;
      let diff = (((bits << 1) + 1) << shl) >> 1;
      if (len > 0 && (diff & (1 << (len - 1))) === 0) diff -= (1 << len) - (shl ? 0 : 1);
      let h;
      if (col < 2) {
        const k = (row & 1) * 2 + col;
        h = vpred[k] = (vpred[k] + diff) & 0xffff;
        if (col) h1 = h; else h0 = h;
      } else if (col & 1) h = h1 = (h1 + diff) & 0xffff;
      else h = h0 = (h0 + diff) & 0xffff;
      if (((h + min) & 0xffff) >= max) errors++;
      const s = (h << 16) >> 16, v = curve[s < 0 ? 0 : s > 0x3fff ? 0x3fff : s];
      out[o + col] = v > white ? white : v;
    }
  }
  return { out, errors };
}

/** `bits`-bit samples packed little-endian (the first sample in the low bits of the first byte), rows `stride` bytes
 * apart: LibRaw packed_load_raw with load_flags 80 (12 bit), nikon_load_padded_packed_raw (12 bit, rows padded to 16
 * bytes), nikon_14bit_load_raw (14 bit, likewise). */
function unpackLE(u8, off, W, H, bits, stride) {
  const out = new Uint16Array(W * H), mask = (1 << bits) - 1;
  for (let y = 0; y < H; y++) {
    let p = off + y * stride, acc = 0, n = 0;
    for (let x = 0, o = y * W; x < W; x++) {
      while (n < bits) { acc |= u8[p++] << n; n += 8; }
      out[o + x] = acc & mask; acc >>>= bits; n -= bits;
    }
  }
  return out;
}

/** 12-bit samples packed big-endian (MSB first), one stream over the rows (LibRaw packed_load_raw, load_flags 0); `pad10`:
 * a padding byte after every 10 samples, W a multiple of 10 (load_flags 1, the D100). */
function unpackBE12(u8, off, W, H, pad10) {
  const out = new Uint16Array(W * H);
  let p = off, acc = 0, n = 0;
  for (let i = 0; i < W * H; i++) {
    while (n < 12) { acc = ((acc << 8) | u8[p++]) & 0xffffff; n += 8; }
    out[i] = (acc >>> (n - 12)) & 0xfff; n -= 12;
    if (pad10 && i % 10 === 9) p++;   // 10 samples = 15 bytes, so n is 0 here
  }
  return out;
}

/** 16-bit words in byte order `le`, shifted right by `shift` (LibRaw unpacked_load_raw). */
function unpack16(buf, off, W, H, le, shift) {
  const out = new Uint16Array(W * H), dv = new DataView(buf, off, W * H * 2);
  for (let i = 0; i < out.length; i++) out[i] = dv.getUint16(2 * i, le) >> shift;
  return out;
}

/**
 * The raw mosaic of the CFA IFD `raw`, by LibRaw tiff.cpp's choice of unpacker (compression 34713 / 1, the strip's size):
 * { data, rawW, bits, errors } or an error for what is not read here.
 */
function unpack(P, raw, u8, model, mn) {
  const W = P.one(raw, 256), H = P.one(raw, 257), bps = P.one(raw, 258, 12), comp = P.one(raw, 259, 1);
  const offs = P.values(raw, 273) || [], cnts = P.values(raw, 279) || [];
  const off = offs[0], bytes = cnts.reduce((a, b) => a + b, 0);
  // the strips must follow each other (the unpackers read one stream, as LibRaw's from the first strip)
  if (offs.some((o, i) => i && o !== offs[i - 1] + cnts[i - 1])) throw new Error(`NEF: formato non supportato (${model}, strisce separate)`);
  // a cut-short file (interrupted copy / download) would decode its missing rows from zero bytes, without errors
  if (off + bytes > u8.length) throw new Error('NEF: file incompleto (troncato)');
  const pad16 = (n) => Math.ceil(n / 16) * 16;
  if (comp === 1) {
    if (bps > 12 && bytes === W * H * 2) return { data: unpack16(u8.buffer, off, W, H, P.le, 0), rawW: W, bits: bps, errors: 0 };
    if (bps === 12 && bytes * 2 === W * H * 3) {
      // LibRaw open_datastream: the D810 and D4S pack their uncompressed 12 bit little-endian (load_flags 80)
      const data = /^(D810|D4S)/.test(model) ? unpackLE(u8, off, W, H, 12, W * 3 / 2) : unpackBE12(u8, off, W, H, false);
      return { data, rawW: W, bits: 12, errors: 0 };
    }
    throw new Error(`NEF: formato non supportato (${model}, non compresso ${bps} bit)`);
  }
  if (comp !== 34713) throw new Error(`NEF: formato non supportato (${model}, compressione ${comp})`);
  // NEFCompression (maker note 0x0093, or NEFInfo 0x0051 byte 10 on the Z bodies): 13 / 14 = High Efficiency (HE / HE*), a
  // TicoRAW (JPEG XS) stream: its strip starts with the JPEG XS markers SOC + CAP (LibRaw nikon_he_load_raw)
  const info = mn.ifd0.tags.get(0x0051);
  const nefComp = mn.one(mn.ifd0, 0x0093, info && info.count >= 12 ? mn.dv.getUint16(info.at + 10, mn.le) : 0);
  const xs = u8[off] === 0xff && u8[off + 1] === 0x10 && u8[off + 2] === 0xff && u8[off + 3] === 0x50;
  if (xs || nefComp === 13 || nefComp === 14) throw new Error(`NEF High Efficiency non supportato (${model}): usa il NEF senza perdita o compresso`);
  if (bytes === Math.ceil(W / 10) * 16 * H) {   // D100: LibRaw identify, raw_width = (width += 3) + 3
    const rawW = Math.ceil(W / 10) * 10;
    return { data: unpackBE12(u8, off, rawW, H, true), rawW, bits: 12, errors: 0, cropW: W + 3 };
  }
  if (bytes === W * H * 3) throw new Error(`NEF piccolo (sRAW) non supportato (${model}): usa il RAW grande`);
  if (bytes === W * H * 2) return { data: unpack16(u8.buffer, off, W, H, false, 4), rawW: W, bits: 12, errors: 0 };   // big-endian, << 4
  for (const stride of [W * bps / 8, pad16(W * bps / 8)]) {
    if (Number.isInteger(stride) && bytes === stride * H) return { data: unpackLE(u8, off, W, H, bps, stride), rawW: W, bits: bps, errors: 0 };
  }
  if (offs.length > 1) throw new Error(`NEF: formato non supportato (${model}, 12 bit a strisce)`);
  const lin = linearization(mn, bps);
  if (!lin) throw new Error(`NEF: tabella di decompressione mancante (${model})`);
  const { out, errors } = nikonDecompress(u8, off, off + bytes, W, H, (1 << bps) - 1, lin);
  return { data: out, rawW: W, bits: bps, errors };
}

export async function decodeNEF(arrayBuffer, { maxLongSide, inParts } = {}) {
  const buf = ArrayBuffer.isView(arrayBuffer)
    ? arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength)
    : arrayBuffer;
  const P = parseTIFF(buf), ifd0 = P.ifd0, u8 = new Uint8Array(buf);
  const make = P.str(ifd0, 271), model = P.str(ifd0, 272).replace(/^NIKON\s+/i, '');
  const adobe = adobeOf(model);
  if (!adobe?.[1]) throw new Error(`NEF: modello non supportato (${model})`);
  const raw = rawIFD(P);
  if (!raw) throw new Error(`NEF: immagine raw non trovata (${model}: sRAW / formato non Bayer?)`);
  const cfaDim = P.values(raw, 33421) || [2, 2], cfaPat = P.values(raw, 33422);
  if (cfaDim[0] !== 2 || cfaDim[1] !== 2 || !cfaPat || cfaPat.length !== 4 || cfaPat.some((c) => c > 2)) {
    throw new Error(`NEF: mosaico non RGB 2x2 (${model})`);
  }
  const exifOff = P.one(ifd0, 34665, 0), exif = exifOff ? P.readIFD(exifOff) : null;
  const mn = exif && makerNote(P, exif);
  if (!mn) throw new Error('NEF: MakerNote Nikon mancante');

  const H = P.one(raw, 257), { data, rawW: W, bits, errors, cropW } = unpack(P, raw, u8, model, mn);
  if (errors > W * H * 1e-4) throw new Error('NEF: dati compressi non validi');
  const white = (1 << bits) - 1;
  const colorAt = (y, x) => cfaPat[(y & 1) * 2 + (x & 1)];

  // black: BlackLevel 0x003d (R, G, G, B) in 14-bit units, scaled to the data's bits (LibRaw open_datastream: /4 at 12 bit);
  // older bodies have none (black clipped in camera: 0), a few use LibRaw's per-model fallback
  const bl14 = mn.values(mn.ifd0, 0x003d) || Array(4).fill(adobe[2] || 0);
  const bl = bl14.slice(0, 4).map((v) => v / 2 ** (14 - bits));
  const black = [bl[0], (bl[1] + bl[2]) / 2, bl[3]];
  // white balance: WB_RBLevels 0x000c (R, B, G, G multipliers); without it (D100, D70...: the encrypted ColorBalance) daylight,
  // the camera's response to D65 white through its ColorMatrix (dcraw cam_xyz_coeff's pre_mul)
  const rb = mn.values(mn.ifd0, 0x000c);
  const cm = adobe[1].map((v) => v / 10000);
  let neutral;
  if (rb && rb[0] > 0 && rb[1] > 0) neutral = [1 / rb[0], 1, 1 / rb[1]];
  else {
    const n = [0, 1, 2].map((i) => cm[3 * i] * D65[0] + cm[3 * i + 1] * D65[1] + cm[3 * i + 2] * D65[2]);
    neutral = n.map((v) => v / n[1]);
  }
  const wb = neutral.map((v) => 1 / v);

  // crop: the camera's (maker note 0x0045: left, top, width, height), else LibRaw's per-model margins; origin rounded up to
  // even (keeps the CFA phase of the crop and the garbage column of an odd margin out: D200 1 -> 2, as LibRaw's 3899 px)
  const ic = mn.values(mn.ifd0, 0x0045);
  let [cx, cy, cw, ch] = ic && ic[0] + ic[2] <= W && ic[1] + ic[3] <= H && ic[2] >= W / 2 && ic[3] >= H / 2 ? ic
    : ((m) => [m[0], 0, cropW || W - m[1], H - m[2]])(margins(model, W));
  cw -= cx & 1; ch -= cy & 1; cx += cx & 1; cy += cy & 1;

  const { cfa, PW, PH, clip } = linearizeCFA(data, W, H, colorAt, black, white, wb);
  const col = cameraColour({ cm1: cm }, neutral);
  const [wx, wy] = col.whiteXY, whiteXY = [wx, Math.max(wy, daylightY(wx))];
  const meta = {
    make, model, orientation: P.one(ifd0, 274, 1), asShotNeutral: neutral, blackLevel: bl, whiteLevel: white, clipLevel: clip,
    cfaPattern: cfaPat, rawW: W, rawH: H, crop: [cx, cy, cw, ch], cct: col.cct, whiteXY,
    cameraToRec2020: col.M, gainMaps: 0, decodeErrors: errors, bits,
  };
  if (exif) Object.assign(meta, shotMeta(P, exif));
  const res = developCFA({ cfa, PW, PH, aW: W, aH: H, cx, cy, cw, ch, colorAt, wb, M: col.M, maps: [], maxLongSide, inParts });
  return { ...res, space: 'rec2020', exposure: 0, meta };
}
