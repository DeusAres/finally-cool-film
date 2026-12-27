// The sRGB ICC profile (v2, the most widely read version), built in code, and its
// JPEG APP2 segment: the export says it is sRGB rather than leaving the viewer to assume it.
//
// Contents: D50 PCS; media white D50 with a `chad` tag holding the D65→D50
// Bradford matrix; the primaries (color.js) Bradford-adapted to D50, as ICC
// requires; the sRGB transfer curve as a 1024-entry
// `curv`, shared by the three channels.

import { srgbToLinear, RGB_TO_XYZ, mul } from './color.js';
import { adaptBradford, D65, D50 } from './dng.js';

let cache = null;

/** The ICC profile's bytes. */
function profile() {
  if (cache) return cache;
  const A = adaptBradford(D65, D50), C = [A.slice(0, 3), A.slice(3, 6), A.slice(6, 9)], M = mul(C, RGB_TO_XYZ.srgb);      // colorants, D50-adapted
  const col = (j) => [M[0][j], M[1][j], M[2][j]];

  const enc = (s) => Array.from(s, (ch) => ch.charCodeAt(0));
  const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const s15 = (v) => u32(Math.round(v * 65536) >>> 0);
  const pad4 = (a) => { while (a.length % 4) a.push(0); return a; };
  const xyz = (v) => [...enc('XYZ '), 0, 0, 0, 0, ...s15(v[0]), ...s15(v[1]), ...s15(v[2])];
  const desc = (t) => {
    const a = [...enc('desc'), 0, 0, 0, 0, ...u32(t.length + 1), ...enc(t), 0];
    a.push(0, 0, 0, 0, 0, 0, 0, 0);                     // unicode: language, count 0
    a.push(0, 0, 0, ...new Array(67).fill(0));          // scriptcode: code, count 0, 67 bytes
    return a;
  };
  const text = (t) => [...enc('text'), 0, 0, 0, 0, ...enc(t), 0];
  const sf32 = (m) => [...enc('sf32'), 0, 0, 0, 0, ...m.flat().flatMap(s15)];
  const curv = () => {
    const n = 1024, a = [...enc('curv'), 0, 0, 0, 0, ...u32(n)];
    for (let i = 0; i < n; i++) {
      const v = Math.round(srgbToLinear(i / (n - 1)) * 65535);
      a.push(v >> 8, v & 255);
    }
    return a;
  };

  const trc = pad4(curv());
  const tags = [
    ['desc', pad4(desc('sRGB'))],
    ['cprt', pad4(text('No copyright, use freely'))],
    ['wtpt', xyz(D50)],
    ['chad', sf32(C)],
    ['rXYZ', xyz(col(0))], ['gXYZ', xyz(col(1))], ['bXYZ', xyz(col(2))],
    ['rTRC', trc], ['gTRC', trc], ['bTRC', trc],         // same data, written once
  ];
  const tableSize = 4 + 12 * tags.length;
  let offset = 128 + tableSize;
  const table = [...u32(tags.length)], data = [], seen = new Map();
  for (const [sig, bytes] of tags) {
    let at = seen.get(bytes);
    if (at === undefined) { at = offset; seen.set(bytes, at); data.push(...bytes); offset += bytes.length; }
    table.push(...enc(sig), ...u32(at), ...u32(bytes.length));
  }
  const size = 128 + tableSize + data.length;
  const header = [
    ...u32(size), 0, 0, 0, 0, 2, 0x10, 0, 0, ...enc('mntr'), ...enc('RGB '), ...enc('XYZ '),
    0x07, 0xea, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0,            // 2026-01-01
    ...enc('acsp'), ...enc('APPL'), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,                  // attributes, rendering intent
    ...s15(D50[0]), ...s15(D50[1]), ...s15(D50[2]), 0, 0, 0, 0,
  ];
  while (header.length < 128) header.push(0);
  return (cache = new Uint8Array([...header, ...table, ...data]));
}

/** The profile as a JPEG APP2 ICC_PROFILE segment (FFE2 + length + payload). */
export function iccSegment() {
  const prof = profile();
  const len = 2 + 14 + prof.length;
  const seg = new Uint8Array(2 + len);
  seg.set([0xff, 0xe2, len >> 8, len & 255], 0);
  seg.set([...'ICC_PROFILE'].map((c) => c.charCodeAt(0)), 4);
  seg.set([0, 1, 1], 15);                               // NUL, sequence 1 of 1
  seg.set(prof, 18);
  return seg;
}
