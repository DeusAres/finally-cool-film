// DNG decoder for Adobe Project Indigo (and similar Bayer) raw files.
// Dependency-free ES module; runs in iOS Safari and node.
//
//   decodeDNG(arrayBuffer, { maxLongSide }) ->
//     { w, h, rgb: Float32Array (linear, interleaved RGB, Rec.2020 primaries, D65),
//       space: 'rec2020', exposure: BaselineExposure, meta: { orientation, crop: [x, y, w, h], whiteXY, exposureTime, fNumber, iso } }
//
// Pipeline: TIFF/IFD parse -> lossless JPEG (LJ92) tiles -> linearize (black/white,
// white balance from AsShotNeutral, highlight clip) -> Malvar-He-Cutler demosaic over
// the DefaultCrop only (or 2x2 superpixel binning when the target is <= half size)
// -> OpcodeList3 GainMap (lens shading) -> camera -> XYZ (ColorMatrix1/2 interpolated
// by CCT of AsShotNeutral, DNG spec; ForwardMatrix1/2 likewise when present, then
// no white estimate is needed) -> Bradford to D65 -> linear Rec.2020.
//
// Scale: the white-balanced sensor clip level of a neutral maps to 1.0 (diffuse
// white ~ 1 before BaselineExposure). Blown highlights are clipped to neutral. Orientation is NOT applied (see
// meta.orientation).
// Signed: below black the sensor's noise is kept as it is (negative values), never clamped to 0 per pixel. A clamp
// rectifies the noise around black into a positive floor, strongest in the noisiest channel: measured on the night frame
// IDG_20261028_222823_718 (dark crowd, preview size) blue 1.80e-3 clamped vs 0.43e-3 signed (red, green within 15%), the
// "blue" shadows Hyper Tone lifted into view. Consumers clamp after averaging (lens-gpu.js input pass, raw.js rawThumb).
//
// Unsupported (ignored): ProfileGainTableMap (52543/52544), semantic SubIFDs, XMP,
// opcodes other than GainMap, OpcodeList1/2.

// ---------------------------------------------------------------- TIFF / IFD

const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];

/** The TIFF magic of a header (its first 4 bytes, II or MM byte order): 42 (TIFF, DNG, NEF) or Olympus ORF's 0x4f52 'RO' /
 * 0x5352 'RS'; 0 for anything else (BigTIFF included). The one header check: parseTIFF, raw.js isRaw, exif.js, orf.js. */
export function tiffMagic(h) {
  const le = h[0] === 0x49 && h[1] === 0x49;
  if (!le && !(h[0] === 0x4d && h[1] === 0x4d)) return 0;
  const m = le ? h[2] | (h[3] << 8) : (h[2] << 8) | h[3];
  return m === 42 || m === 0x4f52 || m === 0x5352 ? m : 0;
}

/** The TIFF in `buf` (its header at byte `base`, every offset in it relative to `base`: 0 for a file, the embedded TIFF of a
 * Nikon MakerNote otherwise). readIFD takes an offset as the tags hold it; a tag's `at` is absolute in `buf`. */
export function parseTIFF(buf, base = 0) {
  const dv = new DataView(buf);
  const le = dv.getUint16(base, false) === 0x4949;
  if (!tiffMagic(new Uint8Array(buf, base, 4))) throw new Error('DNG: not a TIFF file (or BigTIFF / unknown variant)');

  function readIFD(off) {
    off += base;
    const n = dv.getUint16(off, le);
    const tags = new Map();
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      const tag = dv.getUint16(e, le), type = dv.getUint16(e + 2, le), count = dv.getUint32(e + 4, le);
      const size = (TYPE_SIZE[type] || 1) * count;
      const at = size <= 4 ? e + 8 : base + dv.getUint32(e + 8, le);
      tags.set(tag, { type, count, at });
    }
    return { tags, next: dv.getUint32(off + 2 + n * 12, le) };
  }

  function values(ifd, tag) {
    const t = ifd.tags.get(tag);
    if (!t) return null;
    const { type, count, at } = t;
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      switch (type) {
        case 1: case 7: out[i] = dv.getUint8(at + i); break;
        case 6: out[i] = dv.getInt8(at + i); break;
        case 3: out[i] = dv.getUint16(at + 2 * i, le); break;
        case 8: out[i] = dv.getInt16(at + 2 * i, le); break;
        case 4: case 13: out[i] = dv.getUint32(at + 4 * i, le); break;
        case 9: out[i] = dv.getInt32(at + 4 * i, le); break;
        case 5: { const d = dv.getUint32(at + 8 * i + 4, le); out[i] = d ? dv.getUint32(at + 8 * i, le) / d : 0; break; }
        case 10: { const d = dv.getInt32(at + 8 * i + 4, le); out[i] = d ? dv.getInt32(at + 8 * i, le) / d : 0; break; }
        case 11: out[i] = dv.getFloat32(at + 4 * i, le); break;
        case 12: out[i] = dv.getFloat64(at + 8 * i, le); break;
        default: out[i] = dv.getUint8(at + i);
      }
    }
    return out;
  }
  const one = (ifd, tag, def) => { const v = values(ifd, tag); return v ? v[0] : def; };
  const str = (ifd, tag) => {
    const t = ifd.tags.get(tag);
    if (!t) return '';
    let s = '';
    for (let i = 0; i < t.count; i++) { const c = dv.getUint8(t.at + i); if (!c) break; s += String.fromCharCode(c); }
    return s.trim();
  };
  const bytes = (ifd, tag) => {
    const t = ifd.tags.get(tag);
    return t ? new Uint8Array(buf, t.at, t.count * (TYPE_SIZE[t.type] || 1)) : null;
  };

  const ifd0 = readIFD(dv.getUint32(base + 4, le));
  return { dv, le, ifd0, readIFD, values, one, str, bytes };
}

// ---------------------------------------------------------------- LJ92

const lutCache = new Map();
let unstuffBuf = null;

/** Canonical Huffman table -> lookup by the next 16 bits (LJ92 here, Nikon's trees in nef.js). */
export function huffLUT(b, p) {
  // b[p..p+15] = counts per code length, followed by symbols. Returns 64K LUT: (len<<8)|ssss.
  let total = 0;
  for (let i = 0; i < 16; i++) total += b[p + i];
  let key = '';
  for (let i = 0; i < 16 + total; i++) key += String.fromCharCode(b[p + i]);
  let lut = lutCache.get(key);
  if (!lut) {
    lut = new Uint16Array(65536); // 0 => invalid code
    let code = 0, s = p + 16;
    for (let len = 1; len <= 16; len++) {
      for (let k = 0; k < b[p + len - 1]; k++) {
        const sym = b[s++], shift = 16 - len, base = code << shift;
        lut.fill((len << 8) | sym, base, base + (1 << shift));
        code++;
      }
      code <<= 1;
    }
    if (lutCache.size > 16) lutCache.clear();
    lutCache.set(key, lut);
  }
  return { lut, size: 16 + total };
}

// Decodes one LJ92 stream; writes samples sequentially (row-major, components
// interleaved) into `out`. Returns { w, h, nc, n } (frame width/height/components).
function decodeLJ92(b, start, end, out) {
  let p = start;
  if (b[p] !== 0xff || b[p + 1] !== 0xd8) throw new Error('LJ92: missing SOI');
  p += 2;
  const tables = [];
  let P = 0, H = 0, W = 0, NC = 0, ri = 0, psv = 1, pt = 0;
  const compTable = [];
  for (;;) {
    if (p + 4 > end) throw new Error('LJ92: truncated header');
    if (b[p] !== 0xff) throw new Error('LJ92: bad marker');
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; }
    const L = (b[p + 2] << 8) | b[p + 3];
    const q0 = p + 4;
    if (m === 0xc4) {
      for (let q = q0; q < p + 2 + L;) {
        const th = b[q] & 15;
        const t = huffLUT(b, q + 1);
        tables[th] = t.lut;
        q += 1 + t.size;
      }
    } else if (m === 0xc3) {
      P = b[q0]; H = (b[q0 + 1] << 8) | b[q0 + 2]; W = (b[q0 + 3] << 8) | b[q0 + 4]; NC = b[q0 + 5];
    } else if (m === 0xdd) {
      ri = (b[q0] << 8) | b[q0 + 1];
    } else if (m === 0xda) {
      const ns = b[q0];
      for (let i = 0; i < ns; i++) compTable[i] = tables[b[q0 + 2 + 2 * i] >> 4];
      psv = b[q0 + 1 + 2 * ns];
      pt = b[q0 + 3 + 2 * ns] & 15;
      p += 2 + L;
      break;
    } else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      throw new Error('LJ92: unsupported SOF ' + m.toString(16));
    }
    p += 2 + L;
  }
  if (!NC || !W || !H) throw new Error('LJ92: missing SOF3');
  if (NC > 4 || compTable.length < NC) throw new Error('LJ92: unsupported scan');
  for (let c = 0; c < NC; c++) if (!compTable[c]) throw new Error('LJ92: missing Huffman table');
  if (ri && ri % W) throw new Error('LJ92: restart interval not row-aligned');
  // A corrupt SOF3 (e.g. 65535 x 65535) would loop ~1e10 times on zero bits, the writes silently dropped.
  if (W * NC * H > out.length) throw new Error('LJ92: frame larger than its tile');
  end = Math.min(end, b.length);
  const rowRestart = ri ? ri / W : 0;

  const rowLen = W * NC;
  const initPred = 1 << (P - pt - 1);
  const mask = (1 << P) - 1;
  const t0 = compTable[0], t1 = compTable[1] || t0, t2 = compTable[2] || t0, t3 = compTable[3] || t0;
  // un-stuff the entropy-coded segment (drop 0xFF00 stuffing; remember RSTn positions)
  if (!unstuffBuf || unstuffBuf.length < end - p + 16) unstuffBuf = new Uint8Array(((end - p) * 1.25 | 0) + 16);
  const u = unstuffBuf, rst = [];
  let n = 0;
  for (let q = p; q < end; q++) {
    const v = b[q];
    if (v !== 0xff) { u[n++] = v; continue; }
    const nx = b[q + 1];
    if (nx === 0) { u[n++] = 0xff; q++; }
    else if (nx >= 0xd0 && nx <= 0xd7) { rst.push(n); q++; }
    else if (nx !== 0xff) break; // EOI / other marker
  }
  u.fill(0, n, n + 16);
  let acc = 0, bits = 0, q = 0, nRst = 0;
  let firstRow = true;

  for (let row = 0; row < H; row++) {
    if (rowRestart && row && row % rowRestart === 0) {
      bits = 0; acc = 0; q = nRst < rst.length ? rst[nRst++] : q;
      firstRow = true;
    }
    const rb = row * rowLen;
    for (let i = 0, c = 0; i < rowLen; i++, c = c + 1 === NC ? 0 : c + 1) {
      if (bits < 16) { acc = (acc << 16) | (u[q] << 8) | u[q + 1]; q += 2; bits += 16; }
      const lut = c === 0 ? t0 : c === 1 ? t1 : c === 2 ? t2 : t3;
      const e = lut[(acc >>> (bits - 16)) & 0xffff];
      if (!e) throw new Error('LJ92: invalid Huffman code');
      bits -= e >> 8;
      const s = e & 255;
      let diff = 0;
      if (s === 16) diff = 32768;
      else if (s) {
        if (bits < s) { acc = (acc << 16) | (u[q] << 8) | u[q + 1]; q += 2; bits += 16; }
        diff = (acc >>> (bits - s)) & ((1 << s) - 1);
        bits -= s;
        if (diff < (1 << (s - 1))) diff -= (1 << s) - 1;
      }
      const idx = rb + i;
      let pred;
      if (i < NC) pred = firstRow ? initPred : out[idx - rowLen];
      else if (firstRow) pred = out[idx - NC];
      else {
        const ra = out[idx - NC], rbv = out[idx - rowLen], rc = out[idx - rowLen - NC];
        switch (psv) {
          case 1: pred = ra; break;
          case 2: pred = rbv; break;
          case 3: pred = rc; break;
          case 4: pred = ra + rbv - rc; break;
          case 5: pred = ra + ((rbv - rc) >> 1); break;
          case 6: pred = rbv + ((ra - rc) >> 1); break;
          case 7: pred = (ra + rbv) >> 1; break;
          default: pred = ra;
        }
      }
      out[idx] = (pred + diff) & mask;
    }
    firstRow = false;
  }
  if (pt) for (let i = 0, n = H * rowLen; i < n; i++) out[i] <<= pt;
  return { w: W, h: H, nc: NC, n: H * rowLen };
}

// ---------------------------------------------------------------- colour math

const mul3 = (A, B) => {
  const C = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return C;
};
const mulv = (A, v) => [0, 1, 2].map(i => A[i * 3] * v[0] + A[i * 3 + 1] * v[1] + A[i * 3 + 2] * v[2]);
const diag = v => [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]];
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!det) throw new Error('DNG: singular colour matrix');
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
          B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
          C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

const XYZ_TO_REC2020 = [1.7166512, -0.3556708, -0.2533663, -0.6666844, 1.6164812, 0.0157685, 0.0176399, -0.0427706, 0.9421031];
const REC2020_LUMA = inv3(XYZ_TO_REC2020).slice(3, 6);   // Y row of Rec.2020 -> XYZ: the luminance weights (noiseFloor)
const BRADFORD = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
export const D65 = [0.95047, 1, 1.08883];
export const D50 = [0.96422, 1, 0.82521];

// EXIF LightSource -> CCT (as in the DNG SDK)
const ILLUM_TEMP = { 1: 5500, 2: 4150, 3: 2850, 4: 5500, 9: 5500, 10: 6500, 11: 7500, 12: 6430, 13: 5000,
  14: 4150, 15: 3450, 17: 2856, 18: 4874, 19: 6774, 20: 5503, 21: 6504, 22: 7504, 23: 5003, 24: 3200 };

// Robertson isotemperature lines: [mired, u, v, slope]
const ROBERTSON = [
  [0, 0.18006, 0.26352, -0.24341], [10, 0.18066, 0.26589, -0.25479], [20, 0.18133, 0.26846, -0.26876],
  [30, 0.18208, 0.27119, -0.28539], [40, 0.18293, 0.27407, -0.30470], [50, 0.18388, 0.27709, -0.32675],
  [60, 0.18494, 0.28021, -0.35156], [70, 0.18611, 0.28342, -0.37915], [80, 0.18740, 0.28668, -0.40955],
  [90, 0.18880, 0.28997, -0.44278], [100, 0.19032, 0.29326, -0.47888], [125, 0.19462, 0.30141, -0.58204],
  [150, 0.19962, 0.30921, -0.70471], [175, 0.20525, 0.31647, -0.84901], [200, 0.21142, 0.32312, -1.0182],
  [225, 0.21807, 0.32909, -1.2168], [250, 0.22511, 0.33439, -1.4512], [275, 0.23247, 0.33904, -1.7298],
  [300, 0.24010, 0.34308, -2.0637], [325, 0.24792, 0.34655, -2.4681], [350, 0.25591, 0.34951, -2.9641],
  [375, 0.26400, 0.35200, -3.5814], [400, 0.27218, 0.35407, -4.3633], [425, 0.28039, 0.35577, -5.3762],
  [450, 0.28863, 0.35714, -6.7262], [475, 0.29685, 0.35823, -8.5955], [500, 0.30505, 0.35907, -11.324],
  [525, 0.31320, 0.35968, -15.628], [550, 0.32129, 0.36011, -23.325], [575, 0.32931, 0.36038, -40.770],
  [600, 0.33724, 0.36051, -116.45]];

export function xyToCCT(x, y) {
  const den = -2 * x + 12 * y + 3;
  const u = 4 * x / den, v = 6 * y / den;
  let dPrev = 0;
  for (let i = 0; i < ROBERTSON.length; i++) {
    const [mr, ui, vi, ti] = ROBERTSON[i];
    const d = ((v - vi) - ti * (u - ui)) / Math.sqrt(1 + ti * ti);
    if (i > 0 && (d <= 0) !== (dPrev <= 0)) {
      const m0 = ROBERTSON[i - 1][0];
      const mired = m0 + (mr - m0) * dPrev / (dPrev - d);
      return 1e6 / Math.max(mired, 1e-3);
    }
    dPrev = d;
  }
  return 1e6 / 600;
}

// DNG spec interpolation of a matrix pair by CCT (weight in 1/T, the lower-temperature
// illuminant first). A single matrix is used as is.
function blendByCCT(m1, m2, T1, T2, T) {
  if (!m2 || T1 === T2) return m1;
  let [A, B, lo, hi] = T1 < T2 ? [m1, m2, T1, T2] : [m2, m1, T2, T1];
  if (T <= lo) return A;
  if (T >= hi) return B;
  const g = (1 / T - 1 / hi) / (1 / lo - 1 / hi);
  return A.map((a, i) => g * a + (1 - g) * B[i]);
}

function buildColour(P, ifd, neutral) {
  const cm1 = P.values(ifd, 50721), cm2 = P.values(ifd, 50722);
  if (!cm1) throw new Error('DNG: no ColorMatrix1');
  return cameraColour({
    cm1, cm2, cc1: P.values(ifd, 50723), cc2: P.values(ifd, 50724), ab: P.values(ifd, 50727),
    fm1: P.values(ifd, 50964), fm2: P.values(ifd, 50965),   // ForwardMatrix1/2: camera -> XYZ D50
    T1: ILLUM_TEMP[P.one(ifd, 50778, 21)] || 6504, T2: ILLUM_TEMP[P.one(ifd, 50779, 21)] || 6504,
  }, neutral);
}

/** Camera (white-balanced, clip = 1) -> linear Rec.2020 D65, from DNG-convention matrices (ColorMatrix =
 * XYZ -> camera; optional CameraCalibration, AnalogBalance, ForwardMatrix, illuminant CCTs) and AsShotNeutral. */
export function cameraColour({ cm1, cm2, cc1, cc2, ab, fm1, fm2, T1 = 6504, T2 = 6504 }, neutral) {
  cc1 = cc1 || diag([1, 1, 1]); cc2 = cc2 || diag([1, 1, 1]);
  const AB = diag(ab || [1, 1, 1]);
  const M1 = mul3(mul3(AB, cc1), cm1);
  const M2 = cm2 ? mul3(mul3(AB, cc2), cm2) : null;
  const interp = T => blendByCCT(M1, M2, T1, T2, T);
  // DNG SDK NeutralToXY: iterate CCT <-> matrix until the white point converges.
  let x = 0.3457, y = 0.3585, cct = 5003;
  for (let it = 0; it < 30; it++) {
    cct = xyToCCT(x, y);
    const XYZ = mulv(inv3(interp(cct)), neutral);
    const s = XYZ[0] + XYZ[1] + XYZ[2];
    const nx = XYZ[0] / s, ny = XYZ[1] / s;
    const done = Math.abs(nx - x) + Math.abs(ny - y) < 1e-7;
    x = nx; y = ny;
    if (done) break;
  }
  cct = xyToCCT(x, y);
  const maxN = Math.max(...neutral);
  let M;
  if (fm1) {
    // ForwardMatrix: white-balanced camera (neutral -> 1,1,1) straight to XYZ D50, so no
    // white estimate is needed. Our WB'd input is camera / neutral * maxN.
    const FM = blendByCCT(fm1, fm2, T1, T2, cct);
    M = mul3(mul3(mul3(XYZ_TO_REC2020, adaptBradford(D50, D65)), FM), diag([1 / maxN, 1 / maxN, 1 / maxN]));
  } else {
    const camToXYZ = inv3(interp(cct));
    const W = mulv(camToXYZ, neutral);
    const k = 1 / W[1];
    // camera WB'd RGB (clip=1) -> Rec.2020
    M = mul3(mul3(mul3(XYZ_TO_REC2020, adaptBradford([W[0] * k, 1, W[2] * k], D65)), camToXYZ), diag(neutral.map(n => n * k / maxN)));
  }
  return { M, whiteXY: [x, y] };
}

/** Bradford chromatic adaptation matrix from white `from` to white `to` (XYZ), row-major 9 numbers. */
export function adaptBradford(from, to) {
  const src = mulv(BRADFORD, from), dst = mulv(BRADFORD, to);
  return mul3(mul3(inv3(BRADFORD), diag([dst[0] / src[0], dst[1] / src[1], dst[2] / src[2]])), BRADFORD);
}

// ---------------------------------------------------------------- GainMap (opcode 9)

function parseGainMaps(bytes) {
  if (!bytes || bytes.length < 4) return [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); // opcode lists are big-endian
  const n = dv.getUint32(0);
  const maps = [];
  let p = 4;
  for (let k = 0; k < n && p + 16 <= bytes.length; k++) {
    const id = dv.getUint32(p), size = dv.getUint32(p + 12), q = p + 16;
    if (q + size > bytes.length || size < 76) break;
    if (id === 9) {
      const u = j => dv.getUint32(q + 4 * j);
      const g = {
        top: u(0), left: u(1), bottom: u(2), right: u(3), plane: u(4), planes: u(5),
        rowPitch: u(6) || 1, colPitch: u(7) || 1, nv: u(8), nh: u(9),
        spV: dv.getFloat64(q + 40), spH: dv.getFloat64(q + 48),
        orV: dv.getFloat64(q + 56), orH: dv.getFloat64(q + 64), mapPlanes: u(18),
      };
      const cnt = g.nv * g.nh * g.mapPlanes;
      if (76 + 4 * cnt > size) { p = q + size; continue; }
      g.gains = new Float32Array(cnt);
      for (let i = 0; i < cnt; i++) g.gains[i] = dv.getFloat32(q + 76 + 4 * i);
      maps.push(g);
    }
    p = q + size;
  }
  return maps;
}

// Prepares per-row gain evaluation for an output grid whose pixel (y, x) is centred at
// image coordinate (oy + step*(y+0.5), ox + step*(x+0.5)) of an imgW x imgH image.
function gainEvaluator(maps, imgW, imgH, ox, oy, step, outW) {
  const prepped = maps.map(g => {
    const i0s = new Int32Array(outW), i1s = new Int32Array(outW), colW = new Float32Array(outW), clamped = new Uint8Array(outW);
    let any = false;
    for (let x = 0; x < outW; x++) {
      const cx = ox + step * (x + 0.5);
      const ix = Math.floor(cx);
      if (ix < g.left || ix >= g.right || (step === 1 && (ix - g.left) % g.colPitch)) {
        i0s[x] = i1s[x] = g.nh + 1; continue; // not covered
      }
      let f = (cx / imgW - g.orH) / g.spH;
      clamped[x] = f <= 0 || f >= g.nh - 1 ? 1 : 0;
      f = Math.min(Math.max(f, 0), g.nh - 1);
      const i0 = Math.min(Math.floor(f), Math.max(g.nh - 2, 0));
      i0s[x] = i0; i1s[x] = Math.min(i0 + 1, g.nh - 1); colW[x] = g.nh > 1 ? f - i0 : 0; any = true;
    }
    // runs of columns sharing one map cell: gain is linear in x within a run
    const segs = [];
    for (let x = 0; x < outW;) {
      if (i0s[x] > g.nh) { x++; continue; }
      let e = x + 1;
      while (e < outW && i0s[e] === i0s[x] && i1s[e] === i1s[x] && clamped[e] === clamped[x] && step * (e - x) === Math.floor(ox + step * (e + 0.5)) - Math.floor(ox + step * (x + 0.5)) && g.colPitch === 1) e++;
      segs.push({ xs: x, xe: e, i0: i0s[x], i1: i1s[x], w0: colW[x], dw: e - x > 1 ? (colW[e - 1] - colW[x]) / (e - 1 - x) : 0 });
      x = e;
    }
    const rows = [];
    for (let mp = 0; mp < g.mapPlanes; mp++) rows.push(new Float32Array(g.nh));
    return { g, segs, any, rows };
  });
  const gR = new Float32Array(outW), gG = new Float32Array(outW), gB = new Float32Array(outW);
  const planesOut = [gR, gG, gB];
  const mulRow = (dst, row, segs, xa, xb) => {
    for (let k = 0; k < segs.length; k++) {
      const sg = segs[k];
      if (sg.xe <= xa || sg.xs >= xb) continue;
      const a = row[sg.i0], d = row[sg.i1] - a, xe = Math.min(sg.xe, xb);
      let gv = a + d * sg.w0, x = sg.xs;
      const dg = d * sg.dw;
      for (; x < xa; x++) gv += dg;   // added up from the run's start, not a product: a part of a row has the whole row's bits
      for (; x < xe; x++) { dst[x] *= gv; gv += dg; }
    }
  };
  /** The gains [R, G, B] of row y, valid for the columns xa ... xb - 1. */
  return function evalRow(y, xa = 0, xb = outW) {
    gR.fill(1, xa, xb); gG.fill(1, xa, xb); gB.fill(1, xa, xb);
    const cy = oy + step * (y + 0.5);
    const iy = Math.floor(cy);
    for (let k = 0; k < prepped.length; k++) {
      const pp = prepped[k], g = pp.g;
      if (!pp.any || iy < g.top || iy >= g.bottom || (step === 1 && (iy - g.top) % g.rowPitch)) continue;
      let f = (cy / imgH - g.orV) / g.spV;
      f = Math.min(Math.max(f, 0), g.nv - 1);
      const r0 = Math.min(Math.floor(f), Math.max(g.nv - 2, 0)), wv = g.nv > 1 ? f - r0 : 0;
      const r1 = Math.min(r0 + 1, g.nv - 1);
      const nh = g.nh, mps = g.mapPlanes, gains = g.gains;
      for (let mp = 0; mp < mps; mp++) {
        const row = pp.rows[mp];
        for (let h = 0; h < nh; h++) {
          const a = gains[(r0 * nh + h) * mps + mp], b = gains[(r1 * nh + h) * mps + mp];
          row[h] = a + (b - a) * wv;
        }
      }
      for (let pl = g.plane; pl < Math.min(g.plane + g.planes, 3); pl++)
        mulRow(planesOut[pl], pp.rows[Math.min(pl - g.plane, mps - 1)], pp.segs, xa, xb);
    }
    return planesOut;
  };
}

// ---------------------------------------------------------------- resample

// Area (box) resampling weights along one axis: per destination sample, the source samples it covers and their share.
function areaAxis(sn, dn) {
  const scale = sn / dn, idx = [], wts = [], start = new Int32Array(dn + 1);
  for (let d = 0; d < dn; d++) {
    start[d] = idx.length;
    const a = d * scale, b = a + scale;
    for (let s = Math.floor(a); s < Math.min(Math.ceil(b), sn); s++) {
      const w = Math.min(b, s + 1) - Math.max(a, s);
      if (w > 1e-6) { idx.push(s); wts.push(w / scale); }
    }
  }
  start[dn] = idx.length;
  return { idx: Int32Array.from(idx), wts: Float32Array.from(wts), start };
}

// Horizontal pass of one RGB row `src` into `to` (dw px).
function resizeRow(ax, src, dw, to) {
  const xIdx = ax.idx, xW = ax.wts, xSt = ax.start;
  for (let x = 0; x < dw; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = xSt[x], ke = xSt[x + 1]; k < ke; k++) {
      const i = xIdx[k] * 3, w = xW[k];
      r += src[i] * w; g += src[i + 1] * w; b += src[i + 2] * w;
    }
    to[x * 3] = r; to[x * 3 + 1] = g; to[x * 3 + 2] = b;
  }
}

/**
 * Streaming area resize sw×sh -> dw×dh: `push(row, y)` takes source rows in order (RGB float, sw px) and adds them into the
 * output; only the output and one resized row are held, never the full float image.
 */
function areaResizer(sw, sh, dw, dh) {
  const ax = areaAxis(sw, dw), ay = areaAxis(sh, dh), rowLen = dw * 3;
  const out = new Float32Array(dw * dh * 3), tmp = new Float32Array(rowLen);
  // per source row: the destination rows it feeds and with what weight (at most two when downscaling)
  const feeds = Array.from({ length: sh }, () => []);
  for (let d = 0; d < dh; d++) for (let k = ay.start[d]; k < ay.start[d + 1]; k++) feeds[ay.idx[k]].push(d, ay.wts[k]);
  return {
    out,
    push(row, y) {
      const f = feeds[y];
      if (!f.length) return;
      resizeRow(ax, row, dw, tmp);
      for (let j = 0; j < f.length; j += 2) {
        const oo = f[j] * rowLen, w = f[j + 1];
        for (let i = 0; i < rowLen; i++) out[oo + i] += tmp[i] * w;
      }
    },
  };
}

// Highlight recovery on camera RGB in CFA units (channel c hits sensor white at sat[c] = wb[c]/wbMax*CFA_WHITE).
// Local "colour propagation": satStats grids the frame (16 px cells) with, per cell, the mean ratio
// q_c = v_c / mean(other two) of bright but unclipped pixels (no channel above 0.92 sat, brightest above 0.5),
// weighted by brightness. Empty cells are filled by push-pull (sums pooled 2x2 up a pyramid, holes inherit the
// coarser level), so clipped areas take the colour of their nearest unclipped bright neighbours. A clipped
// channel is re-estimated as est = mean(others) * q_c (bilinear from the grid) and pulled toward it:
// v' = v + t * max(0, est - v), t = smoothstep(0.92*sat, sat, v), ORIGINAL values of the others. Continuous,
// unsaturated pixels untouched. No grid at all -> raise to min(others) (only when both exceed it).
// Memory: the grid only (3 floats per 16x16 cell).
function satLift(v, o1, o2, hi, q) {
  const lo = 0.92 * hi;
  if (v <= lo) return v;
  const e = q == null ? (o1 < o2 ? o1 : o2) : (o1 + o2) * 0.5 * q;
  if (e <= v) return v;
  const u = v >= hi ? 1 : (v - lo) / (hi - lo);
  return v + u * u * (3 - 2 * u) * (e - v);
}

// One pixel's camera RGB near sensor white, into sat.v: each channel pulled toward its estimate (satLift, from the
// ORIGINAL values of the others). With TWO channels at their sensor white only one is a measurement: the colour is unknown
// and the estimates come from wherever the grid found unclipped bright pixels, which in a large blown area is far away (on
// the user's P5282720, an Olympus DNG with a blown overcast sky over a street: green and blue clipped, red at 0.79 of its
// white; the grid filled the sky from the street's warm walls and printed a pink haze, a* p95 +9.6, that Hyper Tone brought
// into view). There the pixel leaves the lifts for its own measurement (blownLight; neutral at the clip level when green is the one left), by the second-largest of the three channels' clip
// weights (the same smoothstep over 0.92..1 of white): one clipped channel keeps the lift (a sky with only green blown stays
// blue), two make it white, as LibRaw's clip / blend modes do (its sky without clipping: a* up to +111).
// Unless the third channel, the one still measured, says it is not white: the light is coloured for certain, and the pixel
// keeps its lifts (the user's cloud at sunset, red and green clipped: until 7.24 it had blue-white patches with ragged edges
// inside the orange). Both must hold, each a fade [coloured, white]:
// - WHITE_SHARE, that channel over its own sensor white: 0.52 at most on the cloud (99th percentile), 0.72 and up on the overcast
//   skies above (1st). Alone it takes a white shirt for coloured (red at 0.47: a sensor weak in red, large red gain);
// - WHITE_RATIO, that channel over the brightest: 0.33 at most on the cloud, 0.55 and up on the shirt. Alone it fails when the
//   third channel is green, which clips first: at its white it is still half the others.
const WHITE_SHARE = [0.52, 0.72], WHITE_RATIO = [0.35, 0.55];
const fade = (v, [a, b]) => { const u = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return u * u * (3 - 2 * u); };
function liftPixel(sat, r, g, b, x, y) {
  const qq = satQ(sat, x, y) ? sat.q : null;
  const r0 = r, g0 = g, b0 = b;
  r = satLift(r, g, b, sat[0], qq && qq[0]); g = satLift(g, r0, b, sat[1], qq && qq[1]); b = satLift(b, r0, g0, sat[2], qq && qq[2]);
  const w = (v, c) => { const lo = 0.92 * sat[c]; if (v <= lo) return 0; const u = v >= sat[c] ? 1 : (v - lo) / (sat[c] - lo); return u * u * (3 - 2 * u); };
  const wr = w(r0, 0), wg = w(g0, 1), wb = w(b0, 2);
  const m = Math.max(r0, g0, b0), fr = r0 / sat[0], fg = g0 / sat[1], fb = b0 / sat[2], least = Math.min(fr, fg, fb);
  const white = Math.max(fade(least, WHITE_SHARE), fade((least === fr ? r0 : least === fg ? g0 : b0) / m, WHITE_RATIO));
  const two = (wr + wg + wb - Math.max(wr, wg, wb) - Math.min(wr, wg, wb)) * white;   // the middle weight, where white can be
  // The level, when green is left: the brightest ORIGINAL channel (the clip level), not the brightest lift. With two channels at their white the
  // lifts rest on q from wherever the grid found unclipped pixels, not on this pixel: on the user's P5282761 (an overcast sky
  // blown in all three channels or in green and blue, beside a statue) q 1.5-2 from the leaves raised the sky around the
  // head to 1.35x its clip level, brighter where red said there was LESS light, in 256 px blocks before the bilinear push.
  // Where red or blue still measures, it gives the level (blownLight).
  if (two > 0 && least !== fg) {
    const t = least === fr ? 0 : 2;
    blownLight(sat, t, t ? b0 : r0, x, y);
    r += two * (sat.n[0] - r); g += two * (sat.n[1] - g); b += two * (sat.n[2] - b);
  } else if (two > 0) {
    r += two * (m - r); g += two * (m - g); b += two * (m - b);
  }
  sat.v[0] = r; sat.v[1] = g; sat.v[2] = b;
}

const SAT_CELL = 16;
const qClamp = q => (q < 0.1 ? 0.1 : q > 10 ? 10 : q);

// Two channels blown, the third (`t`, red or blue) still measuring: it holds all the shape there is left (the user's IMG_4105, an iPhone DNG, a sky
// through an arch: clouds and mist in red from 0.48 to 0.78 of its white, green and blue blown over a quarter of the window). Until 8.23 such pixels
// went neutral at their brightest channel, the clip level: one flat white with a hard edge towards the blue beside it. Now the colour
// runs on a line by what `t` measures: from the colour at which the second channel blew nearby (t at `ref`, the second at its white; sat.near) to
// full white, all three at the clip level, when `t` blows too. Brighter in `t` is brighter, and both ends join what is beside them. The channel that blew first,
// of which nothing is known but that it is over its white, is the mean of the two (a daylight sky's and a cloud's green lies there). FAR_REF: `ref` where
// no such pixel is found in the frame (a choice: an overcast sky's red, P5282720, is at 0.79). NEAR_CLIP: how near its white the second must be to count.
const NEAR_CLIP = 0.8, FAR_REF = 0.7;
function blownLight(sat, t, v, x, y) {
  const s = sat[1] > sat[2 - t] ? 1 : 2 - t, o = 3 - t - s, N = sat.near[t], M = Math.max(sat[0], sat[1], sat[2]);
  let ref = FAR_REF;
  if (N) { bilinear(N.q, N.gw, N.gh, (x + 0.5) / SAT_CELL - 0.5, (y + 0.5) / SAT_CELL - 0.5, sat.n); ref = Math.min(0.9, sat.n[0]); }
  const u = Math.min(1, (v / sat[t] - ref) / (1 - ref));
  if (u > 0) { sat.n[t] = ref * sat[t] + (M - ref * sat[t]) * u; sat.n[s] = sat[s] + (M - sat[s]) * u; } else { sat.n[t] = v; sat.n[s] = sat[s]; }
  sat.n[o] = Math.max(sat[o], (sat.n[t] + sat.n[s]) / 2);
}

// Fills sat.grid ({gw, gh, q}) from a strided 2x2-superpixel pass over the CFA; sat.grid = null if no reference.
function satStats(cfa, PW, PAD, cx, cy, cw, ch, colorAt, sat) {
  sat.grid = null; sat.q = new Float32Array(3); sat.n = new Float32Array(3); sat.y = 0; sat.v = new Float64Array(3);
  sat.lo0 = 0.92 * sat[0]; sat.lo1 = 0.92 * sat[1]; sat.lo2 = 0.92 * sat[2];
  const pos = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([dy, dx]) => ({ c: colorAt(cy + dy, cx + dx), o: dy * PW + dx }));
  const oR = pos.find(q => q.c === 0).o, oB = pos.find(q => q.c === 2).o;
  const gs = pos.filter(q => q.c === 1).map(q => q.o);
  const g0 = gs[0], g1 = gs[1];
  const gw = Math.ceil(cw / SAT_CELL), gh = Math.ceil(ch / SAT_CELL);
  const hw = cw >> 1, hh = ch >> 1, st = Math.max(1, Math.round(Math.sqrt(hw * hh / 1e6)));
  const iR = 1 / sat[0], iG = 1 / sat[1], iB = 1 / sat[2];
  // sums of w*q (3 per cell) and w
  const cells = () => ({ w: gw, h: gh, S: new Float32Array(gw * gh * 3), W: new Float32Array(gw * gh) }), L0 = cells(), nearR = cells(), nearB = cells();
  for (let y = 0; y < hh; y += st) {
    let i = (cy + 2 * y + PAD) * PW + cx + PAD;
    const rowCell = ((2 * y) >> 4) * gw;
    for (let x = 0; x < hw; x += st, i += 2 * st) {
      const r = cfa[i + oR], g = (cfa[i + g0] + cfa[i + g1]) * 0.5, b = cfa[i + oB];
      const fr = r * iR, fg = g * iG, fb = b * iB;
      const fm = fr > fg ? (fr > fb ? fr : fb) : (fg > fb ? fg : fb);
      // green blown and a second channel about to: how much of its white the third has when that one goes (blownLight)
      if (fg > 0.985) {
        const c = rowCell + ((2 * x) >> 4);
        if (fb > NEAR_CLIP && fb < 0.98 && fr < fb) { nearR.S[3 * c] += fr / fb; nearR.W[c]++; } else if (fr > NEAR_CLIP && fr < 0.98 && fb < fr) { nearB.S[3 * c] += fb / fr; nearB.W[c]++; }
      }
      if (fm > 0.92 || fm < 0.5) continue;
      const mr = (g + b) * 0.5, mg = (r + b) * 0.5, mb = (r + g) * 0.5;
      if (mr < 1 || mg < 1 || mb < 1) continue;
      const w = fm * fm, c = rowCell + ((2 * x) >> 4);
      // ratios clamped: a saturated-colour edge (e.g. pure red, g≈b≈0) must not propagate a huge estimate
      L0.S[3 * c] += w * qClamp(r / mr); L0.S[3 * c + 1] += w * qClamp(g / mg); L0.S[3 * c + 2] += w * qClamp(b / mb); L0.W[c] += w;
    }
  }
  sat.grid = fillGrid(L0);
  sat.near = [fillGrid(nearR), null, fillGrid(nearB)];
}

/** A grid of 3-vectors { w, h, S (weighted sums), W (weights) } with its holes filled, as { gw, gh, q }; null when it is all hole. */
function fillGrid(first) {
  const lv = [first];
  // pull: pool 2x2 up to 1x1
  while (lv[lv.length - 1].w > 1 || lv[lv.length - 1].h > 1) {
    const p = lv[lv.length - 1], nw = (p.w + 1) >> 1, nh = (p.h + 1) >> 1;
    const n = { w: nw, h: nh, S: new Float32Array(nw * nh * 3), W: new Float32Array(nw * nh) };
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const a = y * p.w + x, c = (y >> 1) * nw + (x >> 1);
      n.S[3 * c] += p.S[3 * a]; n.S[3 * c + 1] += p.S[3 * a + 1]; n.S[3 * c + 2] += p.S[3 * a + 2]; n.W[c] += p.W[a];
    }
    lv.push(n);
  }
  const top = lv[lv.length - 1];
  if (top.W[0] <= 0) return null;
  // push: a cell's own mean, topped up to WMIN weight with the filled coarser level, sampled bilinearly. The coarser level
  // used to be copied as it is (each parent cell over its 2x2 children): a hole as large as a blown sky took one constant per
  // 16 * 2^k px block, and the lift printed those blocks as straight-edged rectangles of different brightness (the user's
  // P5282761, an overcast sky beside a statue: 256 px squares, 2.0 to 3.8 in linear, with liftPixel then still taking the
  // level from the lifts). The top-up instead of a switch at WMIN keeps the field continuous where data thins out into a hole.
  const WMIN = 2;
  let par = new Float32Array(3);
  par[0] = top.S[0] / top.W[0]; par[1] = top.S[1] / top.W[0]; par[2] = top.S[2] / top.W[0];
  let pw = 1, ph = 1;
  for (let l = lv.length - 2; l >= 0; l--) {
    const c = lv[l], f = new Float32Array(c.w * c.h * 3), up = new Float32Array(3);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
      const a = y * c.w + x, k = c.W[a] < WMIN ? WMIN - c.W[a] : 0;
      bilinear(par, pw, ph, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5, up);
      for (let j = 0; j < 3; j++) f[3 * a + j] = (c.S[3 * a + j] + k * up[j]) / (c.W[a] + k);
    }
    par = f; pw = c.w; ph = c.h;
  }
  return { gw: pw, gh: ph, q: par };
}

// Bilinear sample of a w x h grid of 3-vectors at cell coordinates (fx, fy) (cell centres at integers, clamped) into o.
function bilinear(q, w, h, fx, fy, o) {
  fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx; fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = x0 + 1 < w ? x0 + 1 : x0, y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = fx - x0, ty = fy - y0;
  const a = (y0 * w + x0) * 3, b = (y0 * w + x1) * 3, c = (y1 * w + x0) * 3, d = (y1 * w + x1) * 3;
  for (let k = 0; k < 3; k++) o[k] = (q[a + k] * (1 - tx) + q[b + k] * tx) * (1 - ty) + (q[c + k] * (1 - tx) + q[d + k] * tx) * ty;
}

// Sample of the filled grid at crop-relative sensor position (x, y) into sat.q; false if no grid.
function satQ(sat, x, y) {
  const G = sat.grid;
  if (!G) return false;
  bilinear(G.q, G.gw, G.gh, (x + 0.5) / SAT_CELL - 0.5, (y + 0.5) / SAT_CELL - 0.5, sat.q);
  return true;
}

// ---------------------------------------------------------------- Malvar-He-Cutler
// One CFA phase of one row: every other pixel starting at x0, CFA index i, output row offset ob.
// Fused with per-column gains (gR/gG/gB) and the 3x3 colour matrix M; signed (see the header).

function mhcGreen(a, w, rgb, i, ob, x0, n, swap, gR, gG, gB, M, sat) {
  const w2 = 2 * w;
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  for (let x = x0; x < n; x += 2, i += 2) {
    const C0 = a[i], c5 = 5 * C0;
    const N2 = a[i - w2], S2 = a[i + w2], W2 = a[i - 2], E2 = a[i + 2];
    const dg = a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1];
    const hv = (c5 + 4 * (a[i - 1] + a[i + 1]) - (W2 + E2) - dg + 0.5 * (N2 + S2)) * 0.125;
    const vv = (c5 + 4 * (a[i - w] + a[i + w]) - (N2 + S2) - dg + 0.5 * (W2 + E2)) * 0.125;
    let r = swap ? vv : hv, b = swap ? hv : vv;
    r *= gR[x]; b *= gB[x];
    let g = C0 * gG[x];
    if (r > sat.lo0 || g > sat.lo1 || b > sat.lo2) {
      liftPixel(sat, r, g, b, x, sat.y);
      r = sat.v[0]; g = sat.v[1]; b = sat.v[2];
    }
    const R = m0 * r + m1 * g + m2 * b, G = m3 * r + m4 * g + m5 * b, B = m6 * r + m7 * g + m8 * b;
    const o = ob + x * 3;
    rgb[o] = R; rgb[o + 1] = G; rgb[o + 2] = B;
  }
}

function mhcRB(a, w, rgb, i, ob, x0, n, swap, gR, gG, gB, M, sat) {
  const w2 = 2 * w;
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  for (let x = x0; x < n; x += 2, i += 2) {
    const C0 = a[i];
    const ax2 = a[i - w2] + a[i + w2] + a[i - 2] + a[i + 2];
    let g = (4 * C0 + 2 * (a[i - w] + a[i + w] + a[i - 1] + a[i + 1]) - ax2) * 0.125;
    let oo = (6 * C0 + 2 * (a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) - 1.5 * ax2) * 0.125;
    g *= gG[x];
    let r = (swap ? oo : C0) * gR[x], b = (swap ? C0 : oo) * gB[x];
    if (r > sat.lo0 || g > sat.lo1 || b > sat.lo2) {
      liftPixel(sat, r, g, b, x, sat.y);
      r = sat.v[0]; g = sat.v[1]; b = sat.v[2];
    }
    const R = m0 * r + m1 * g + m2 * b, G = m3 * r + m4 * g + m5 * b, B = m6 * r + m7 * g + m8 * b;
    const o = ob + x * 3;
    rgb[o] = R; rgb[o + 1] = G; rgb[o + 2] = B;
  }
}

// ---------------------------------------------------------------- main

export const PAD = 2;
/** The padded CFA (developCFA): an Int16Array, linearized and white balanced, sensor white of the strongest-gain channel =
 * CFA_WHITE; signed so the noise below black survives (see the header). 15 bits above black: the iPhone's DNG white level
 * (32767), and below the noise of any 16-bit raw. */
export const CFA_WHITE = 32767, CFA_MIN = -32768;
/** A linearized CFA value `f` as stored: rounded, clipped to the Int16 range. */
export const cfaValue = (f) => (f >= CFA_WHITE ? CFA_WHITE : f <= CFA_MIN ? CFA_MIN : Math.round(f));

/**
 * Raw level where the sensor saturates. Sensors clip below the format's maximum (Olympus XZ-1 at ISO 100: 3971 of 4095;
 * Nikon, Adobe's white levels in LibRaw's colordata: D3200 4025, D90 3840 of 4095), seen as a pile of pixels at the top of
 * the histogram, far denser than the bins just below it. Returns the bottom of that pile, or `white` when there is none
 * (nothing clipped). Without it a blown highlight stops at ~0.97 of the per-channel sensor white, the highlight recovery
 * (satLift) only half engages and the raw R/B WB gains turn it magenta.
 */
function clipLevel(raw, white) {
  const h = new Uint32Array(white + 1);
  for (let i = 0; i < raw.length; i++) h[raw[i]]++;   // decoder output is <= white
  let top = white;
  while (top > 0 && !h[top]) top--;
  if (top < 0.75 * white) return white;
  let ref = 0;
  for (let v = top - 24; v < top - 8; v++) ref += h[v];
  const thr = ref / 2 + 4;   // 8x the mean density of the 16 bins below
  let lo = top, pile = 0;
  while (lo > top - 8 && h[lo] > thr) pile += h[lo--];
  return pile >= 64 ? lo + 1 : white;
}

/**
 * The padded CFA of a non-DNG raw (orf.js, nef.js): `raw` is the W x H mosaic (levels <= `white`, colour colorAt(y, x)),
 * linearized as decodeDNG's `put` does: (v - black[c]) * wb[c] / max(wb), sensor white = CFA_WHITE, signed. Clipped
 * photosites (>= the measured clip level, clipLevel) go to exactly the channel's sensor white, the level the highlight
 * recovery expects; the scale of everything below is unchanged (white = the format's maximum). Returns { cfa, PW, PH }.
 */
export function linearizeCFA(raw, W, H, colorAt, black, white, wb) {
  const wbMax = Math.max(...wb), PW = W + 2 * PAD, PH = H + 2 * PAD, cfa = new Int16Array(PW * PH);
  const scale = [0, 1, 2].map((c) => (wb[c] / wbMax) * CFA_WHITE / (white - black[c]));
  const clip = clipLevel(raw, white), sat = wb.map((g) => Math.ceil((g / wbMax) * CFA_WHITE));
  for (let y = 0; y < H; y++) {
    const po = (y + PAD) * PW + PAD, ro = y * W;
    for (let x = 0; x < W; x++) {
      const v = raw[ro + x], c = colorAt(y, x), f = (v - black[c]) * scale[c];
      cfa[po + x] = v >= clip ? sat[c] : cfaValue(f);
    }
  }
  return { cfa, PW, PH };
}

/** The shot's EXIF fields every decoder keeps in meta (raw.js rawObject), from the Exif IFD `ex` of the TIFF `P`. */
export const shotMeta = (P, ex) => ({
  exposureTime: P.one(ex, 33434, undefined), fNumber: P.one(ex, 33437, undefined), iso: P.one(ex, 34855, undefined),
});

export async function decodeDNG(buf, { maxLongSide, inParts } = {}) {
  const P = parseTIFF(buf);
  const ifd0 = P.ifd0;

  // locate the raw CFA IFD (IFD0 or a SubIFD)
  let raw = null;
  const isRaw = ifd => P.one(ifd, 254, 0) === 0 && P.one(ifd, 262, 0) === 32803;
  if (isRaw(ifd0)) raw = ifd0;
  else for (const off of P.values(ifd0, 330) || []) { const s = P.readIFD(off); if (isRaw(s)) { raw = s; break; } }
  if (!raw) throw new Error('DNG: no CFA raw image found');

  const W = P.one(raw, 256), H = P.one(raw, 257);
  const bps = P.one(raw, 258, 16), comp = P.one(raw, 259, 1);
  const cfaDim = P.values(raw, 33421) || [2, 2];
  const cfaPat = P.values(raw, 33422);
  if (cfaDim[0] !== 2 || cfaDim[1] !== 2 || !cfaPat) throw new Error('DNG: only 2x2 Bayer CFA supported');
  const colorAt = (y, x) => cfaPat[(y & 1) * 2 + (x & 1)];

  // levels
  const blDim = P.values(raw, 50713) || [1, 1];
  const blv = P.values(raw, 50714) || [0];
  const blackAt = (y, x) => blv[((y % blDim[0]) * blDim[1] + (x % blDim[1])) % blv.length];
  const white = (P.values(raw, 50717) || [(1 << bps) - 1])[0];
  const dH = P.values(raw, 50715), dVv = P.values(raw, 50716);
  const linTable = P.values(raw, 50712);
  const aa = P.values(raw, 50829) || [0, 0, H, W]; // top, left, bottom, right
  const [aT, aL] = aa;
  const aW = aa[3] - aa[1], aH = aa[2] - aa[0];
  const cOrig = P.values(raw, 50719) || [0, 0]; // x, y (relative to active area)
  const cSize = P.values(raw, 50720) || [aW, aH];
  let cx = Math.round(cOrig[0]), cy = Math.round(cOrig[1]);
  let cw = Math.min(Math.round(cSize[0]), aW - cx), ch = Math.min(Math.round(cSize[1]), aH - cy);

  const neutral = (P.values(ifd0, 50728) || [1, 1, 1]).slice(0, 3);
  const maxN = Math.max(...neutral);
  const wb = neutral.map(n => maxN / n); // >= 1, min = 1
  const baseline = P.one(ifd0, 50730, 0);

  // ---- decode + linearize into the padded CFA (WB'd / wbMax, clip -> CFA_WHITE)
  const PW = aW + 2 * PAD, PH = aH + 2 * PAD;
  const cfa = new Int16Array(PW * PH);
  const u8 = new Uint8Array(buf);
  const lin = linTable ? Uint16Array.from(linTable) : null;
  // per-phase black & scale (black repeat dims dividing 2 are exact; DeltaH/V added per pixel)
  // Headroom: gains are divided by wbMax so CFA_WHITE = sensor-white of the strongest-gain channel and R/B
  // don't clip before the sensor does (cost: <= log2(wbMax) ~1.2 bits of green precision). wbMax is
  // multiplied back in at the float conversion (s below).
  const wbMax = Math.max(...wb);
  const scaleC = [0, 1, 2].map(c => (wb[c] / wbMax) * CFA_WHITE / (white - blackAt(0, 0)));
  const put = (tile, tw, th, x0, y0) => {
    const xe = Math.min(x0 + tw, W), ye = Math.min(y0 + th, H);
    for (let y = Math.max(y0, aT); y < Math.min(ye, aT + aH); y++) {
      const ay = y - aT;
      const dv = dVv ? dVv[ay] || 0 : 0;
      const po = (ay + PAD) * PW + PAD - aL;
      const to = (y - y0) * tw - x0;
      const b0 = blackAt(ay, 0) + dv, b1 = blackAt(ay, 1) + dv;
      const s0 = scaleC[colorAt(ay, 0)] * (white - blackAt(0, 0)) / (white - b0);
      const s1 = scaleC[colorAt(ay, 1)] * (white - blackAt(0, 0)) / (white - b1);
      const xs = Math.max(x0, aL), xe2 = Math.min(xe, aL + aW);
      if (!lin && !dH) {
        // hot path: per-phase constants
        let x = xs;
        if ((x - aL) & 1) { cfa[po + x] = cfaValue((tile[to + x] - b1) * s1); x++; }
        for (; x + 1 < xe2; x += 2) {
          cfa[po + x] = cfaValue((tile[to + x] - b0) * s0);
          cfa[po + x + 1] = cfaValue((tile[to + x + 1] - b1) * s1);
        }
        if (x < xe2) cfa[po + x] = cfaValue((tile[to + x] - b0) * s0);
        continue;
      }
      for (let x = xs; x < xe2; x++) {
        let v = tile[to + x];
        if (lin) v = lin[v < lin.length ? v : lin.length - 1];
        const odd = (x - aL) & 1;
        const f = (v - (odd ? b1 : b0) - (dH ? dH[x - aL] || 0 : 0)) * (odd ? s1 : s0);
        cfa[po + x] = cfaValue(f);
      }
    }
  };

  const tw = P.one(raw, 322, 0), th = P.one(raw, 323, 0);
  let offs, cnts, segW, segH;
  if (tw) { offs = P.values(raw, 324); cnts = P.values(raw, 325); segW = tw; segH = th; }
  else { offs = P.values(raw, 273); cnts = P.values(raw, 279); segW = W; segH = Math.min(P.one(raw, 278, H), H); }
  const across = Math.ceil(W / segW);
  const tileBuf = new Uint16Array(segW * segH * 2);
  for (let t = 0; t < offs.length; t++) {
    const x0 = (t % across) * segW, y0 = Math.floor(t / across) * segH;
    // a cut-short file (interrupted copy / download) would decode its missing bytes as zeros, without an error
    if (offs[t] + cnts[t] > u8.length) throw new Error('DNG: file incompleto (troncato)');
    if (comp === 7) {
      const r = decodeLJ92(u8, offs[t], offs[t] + cnts[t], tileBuf);
      if (r.n < segW * segH && r.n < segW * Math.min(segH, H - y0)) throw new Error('LJ92: tile size mismatch');
    } else if (comp === 1 && bps === 16) {
      const n = Math.min(cnts[t] >> 1, tileBuf.length);
      const dv = new DataView(buf, offs[t], n * 2);
      for (let i = 0; i < n; i++) tileBuf[i] = dv.getUint16(2 * i, P.le);
    } else throw new Error('DNG: unsupported compression ' + comp + '/' + bps + ' bit');
    put(tileBuf, segW, segH, x0, y0);
  }

  const col = buildColour(P, ifd0, neutral);
  const meta = { orientation: P.one(ifd0, 274, 1), crop: [cx, cy, cw, ch], whiteXY: col.whiteXY };
  const exifOff = P.one(ifd0, 34665, 0);
  if (exifOff) Object.assign(meta, shotMeta(P, P.readIFD(exifOff)));

  const maps = parseGainMaps(P.bytes(raw, 51022) || P.bytes(ifd0, 51022));
  const noiseProfile = P.values(raw, 51041) || P.values(ifd0, 51041);
  const out = developCFA({ cfa, PW, PH, aW, aH, cx, cy, cw, ch, colorAt, wb, M: col.M, maps, maxLongSide, noiseProfile, inParts });
  return { ...out, space: 'rec2020', exposure: baseline, meta };
}

/**
 * Shared back end of the raw decoders: `cfa` is the padded (PAD) Bayer image of the active area (aW x aH, CFA_WHITE),
 * linearized and white balanced as decodeDNG's `put` does (per channel wb[c] / max(wb)); `M` maps white-balanced camera RGB (clip = 1) to linear
 * Rec.2020; `maps` are GainMaps (or []); `noiseProfile` the DNG NoiseProfile (or null). Pads, demosaics (or bins) the
 * crop (cx, cy, cw, ch) and resizes to `maxLongSide`. Returns { w, h, rgb, noise } (noise: noiseFloor). `inParts`: a frame that is
 * not resized comes as { rgb: null, rect } instead (rectReader), its full float image never made (12 MP: 146 MB, the CFA is 24).
 */
export function developCFA({ cfa, PW, PH, aW, aH, cx, cy, cw, ch, colorAt, wb, M: Mcam, maps, maxLongSide, noiseProfile = null, inParts = false }) {
  const wbMax = Math.max(...wb);
  // reflect-101 padding (preserves CFA phase)
  for (let y = PAD; y < PH - PAD; y++) {
    const o = y * PW;
    for (let k = 1; k <= PAD; k++) { cfa[o + PAD - k] = cfa[o + PAD + k]; cfa[o + PW - 1 - PAD + k] = cfa[o + PW - 1 - PAD - k]; }
  }
  for (let k = 1; k <= PAD; k++) {
    cfa.copyWithin((PAD - k) * PW, (PAD + k) * PW, (PAD + k + 1) * PW);
    cfa.copyWithin((PH - 1 - PAD + k) * PW, (PH - 1 - PAD - k) * PW, (PH - PAD - k) * PW);
  }

  // ---- colour
  const s = wbMax / CFA_WHITE;
  const sat = wb.map(w => w / wbMax * CFA_WHITE); // per-channel sensor-white in CFA units
  satStats(cfa, PW, PAD, cx, cy, cw, ch, colorAt, sat);
  const M = Mcam.map(v => v * s);

  const halfW = cw >> 1, halfH = ch >> 1;
  const target = maxLongSide && maxLongSide < Math.max(cw, ch) ? maxLongSide : 0;
  // 2x2 superpixel binning when the target is at most half the size, else the Malvar-He-Cutler demosaic
  const useBin = target && target <= Math.max(halfW, halfH), srcW = useBin ? halfW : cw, srcH = useBin ? halfH : ch;
  const phase = [0, 1, 2, 3].map((k) => colorAt(cy + (k >> 1), cx + (k & 1)));
  const row = (useBin ? binner : demosaicer)({ cfa, PW, at: (cy + PAD) * PW + cx + PAD, phase, gain: gainEvaluator(maps, aW, aH, cx, cy, useBin ? 2 : 1, srcW), M, sat });
  const size = (w, h) => ({ w, h, noise: noiseFloor(noiseProfile, wb, Mcam, cw * ch / (w * h)) });
  if (target && Math.max(srcW, srcH) > target) {
    // resized: a row at a time, the image before the resize never exists (12 MP preview: 36 MB, and as much for a second pass)
    const k = target / Math.max(srcW, srcH), dw = Math.max(1, Math.round(srcW * k)), dh = Math.max(1, Math.round(srcH * k));
    const resizer = areaResizer(srcW, srcH, dw, dh), line = new Float32Array(srcW * 3);
    for (let y = 0; y < srcH; y++) { row(y, 0, srcW, line, 0); resizer.push(line, y); }
    return { ...size(dw, dh), rgb: resizer.out };
  }
  if (inParts) return { ...size(srcW, srcH), rgb: null, rect: rectReader(row) };
  const rgb = new Float32Array(srcW * srcH * 3);
  for (let y = 0; y < srcH; y++) row(y, 0, srcW, rgb, y * srcW * 3);
  return { ...size(srcW, srcH), rgb };
}

// The two readers of the crop, a row or a part of one: row(y, xa, xb, to, o) writes the pixels xa ... xb - 1 of row y (RGB) into
// `to` from index `o`, the same bits whatever the part. `at`: the crop's first photosite in the CFA; `phase`: the colours of its
// first 2x2 block. Functions of their own, not closures of the decoders: a reader outlives the decode (rectReader) and would keep the file's bytes.

// 2x2 superpixels: R, B and the mean of the two G of each block.
function binner({ cfa, PW, at, phase, gain, M: [m0, m1, m2, m3, m4, m5, m6, m7, m8], sat }) {
  const off = [0, 1, PW, PW + 1], oR = off[phase.indexOf(0)], oB = off[phase.indexOf(2)], oG1 = off[phase.indexOf(1)], oG2 = off[phase.lastIndexOf(1)];
  return (y, xa, xb, to, o) => {
    const [gR, gG, gB] = gain(y, xa, xb);
    for (let x = xa, i = at + 2 * (y * PW + xa); x < xb; x++, i += 2, o += 3) {
      let r = cfa[i + oR] * gR[x], g = (cfa[i + oG1] + cfa[i + oG2]) * 0.5 * gG[x], b = cfa[i + oB] * gB[x];
      if (r > sat.lo0 || g > sat.lo1 || b > sat.lo2) {
        liftPixel(sat, r, g, b, 2 * x, 2 * y);
        r = sat.v[0]; g = sat.v[1]; b = sat.v[2];
      }
      to[o] = m0 * r + m1 * g + m2 * b; to[o + 1] = m3 * r + m4 * g + m5 * b; to[o + 2] = m6 * r + m7 * g + m8 * b;
    }
  };
}

// Malvar-He-Cutler demosaic, fused with gain map and colour matrix.
function demosaicer({ cfa, PW, at, phase, gain, M, sat }) {
  return (y, xa, xb, to, o) => {
    const [gR, gG, gB] = gain(y, xa, xb), line = 2 * (y & 1);
    sat.y = y;
    for (let x = xa; x < xa + 2; x++) {
      const c = phase[line + (x & 1)];
      // green sites: swap=1 when R is vertical; R/B sites: swap=1 at blue
      const swap = c === 1 ? (phase[line + (x & 1 ^ 1)] === 0 ? 0 : 1) : (c === 2 ? 1 : 0);
      (c === 1 ? mhcGreen : mhcRB)(cfa, PW, to, at + y * PW + x, o - 3 * xa, x, xb, swap, gR, gG, gB, M, sat);
    }
  };
}

/** rect(x, y, w, h): that part of the crop, RGB float, read from the CFA when asked for; in one buffer, good until the next call. */
function rectReader(row) {
  let buf = new Float32Array(0);
  return (x, y, w, h) => {
    if (buf.length < w * h * 3) buf = new Float32Array(w * h * 3);
    for (let k = 0; k < h; k++) row(y + k, x, x + w, buf, k * w * 3);
    return buf;
  };
}

// The sensor's noise floor in the decoded image (lens-gpu.js colour-noise reduction, hypertone.js map): from the DNG's
// NoiseProfile (tag 51041: per CFA plane, variance = S x + O of the raw normalized to 0..1, measured by the maker for this shot's
// ISO), its read noise O alone (the floor: the darkest areas, where the noise matters). Propagated: x wb (white balance), a
// decoded pixel the mean of `area` photosites (a quarter of them red, a quarter blue, half green; demosaic and resize are
// linear, so their means are the plane's), through the colour matrix to linear Rec.2020 (planes independent). Measured the
// other way, on the image's darkest areas, it read texture as noise on frames without real blacks (100x on a lit cat).
/** [luminance (Rec.2020), R, G, B] noise sigma of the decode; zeros without a NoiseProfile (and for ORF, NEF). */
function noiseFloor(profile, wb, M, area) {
  if (!profile || profile.length < 2) return [0, 0, 0, 0];
  const O = [0, 1, 2].map((c) => profile[profile.length >= 6 ? 2 * c + 1 : 1]);
  const v = [0, 1, 2].map((c) => O[c] * wb[c] * wb[c] / Math.max(1, area * (c === 1 ? 0.5 : 0.25)));   // variance per plane
  const row = (r) => Math.sqrt(r[0] * r[0] * v[0] + r[1] * r[1] * v[1] + r[2] * r[2] * v[2]);
  const rows = [0, 1, 2].map((k) => [M[3 * k], M[3 * k + 1], M[3 * k + 2]]);
  const luma = [0, 1, 2].map((j) => REC2020_LUMA[0] * rows[0][j] + REC2020_LUMA[1] * rows[1][j] + REC2020_LUMA[2] * rows[2][j]);
  return [row(luma), ...rows.map(row)];
}
