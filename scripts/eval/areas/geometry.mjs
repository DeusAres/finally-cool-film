// Area check: geometry (Raddrizza, Ritaglia, quarter turns, film frame / mat margins). Pure functions of web/lib, no browser,
// no engine: invariants that must hold for every input (a broken transform fails here in milliseconds).
// node scripts/eval/areas/geometry.mjs   (exit 1 on a failure)
import { FULL, cropPx, turnCrop, tiltScale, frameMap, frameImage } from '../../../web/lib/tilt.js';
import { resizedCrop, fitCrop } from '../../../web/lib/cropui.js';
import { foreignRaw } from '../../../web/lib/raw.js';
import { cropBase, cropMoved, withBase } from '../../../web/lib/phonelens.js';
import { matMargins } from '../../../web/lib/mat.js';
import { autoDid, scanAuto } from '../../../web/lib/scanauto.js';
import { readShot } from '../../../web/lib/exif.js';
import { FILMS } from '../../../web/lib/films.js';
import { FRAME_OPTS, FRAME_STYLES, drawFrame, frameMargins } from '../../../web/lib/filmframe.js';
import { LEAK_KINDS, addLeakCPU, leakDose, leakUniform, leaksOf, nextLeak } from '../../../web/lib/leak.js';
import { turnRows } from '../../../web/lib/util.js';
import { CFA_WHITE, PAD, developCFA } from '../../../web/lib/dng.js';
import { f16Rows, rawObject, rawStrip } from '../../../web/lib/raw.js';

let fails = 0, checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails++; console.log('FAIL', what); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const inside = (c, e = 1e-9) => c.x >= -e && c.y >= -e && c.w > 0 && c.h > 0 && c.x + c.w <= 1 + e && c.y + c.h <= 1 + e;
const same = (a, b) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
const FRAMES = [[1500, 2000], [2000, 1500], [3648, 2736], [1000, 1000], [4032, 1816]];   // portrait, landscape, 4:3 raw, square, pano-ish
const CROPS = [FULL, { x: 0.1, y: 0.2, w: 0.5, h: 0.3 }, { x: 0, y: 0.125, w: 1, h: 0.75 }, { x: 0.7, y: 0.6, w: 0.3, h: 0.4 },
  { x: 0, y: 0, w: 0.6, h: 0.8 }];   // the last: corner at (0, 0), no offset (4.67: frameImage returned the whole frame for it)

// quarter turns: four the same way, or one each way, give the crop back; the area is kept
for (const c of CROPS) {
  let t = c; for (let i = 0; i < 4; i++) t = turnCrop(t, 1);
  ok(same(t, c), `turnCrop x4 ${JSON.stringify(c)}`);
  ok(same(turnCrop(turnCrop(c, 1), -1), c), `turnCrop +1 -1 ${JSON.stringify(c)}`);
  ok(inside(turnCrop(c, 1)) && near(turnCrop(c, 1).w * turnCrop(c, 1).h, c.w * c.h), `turnCrop inside / area ${JSON.stringify(c)}`);
}
// crops in px: inside the frame, at least 1 px; FULL is the whole frame
for (const [W, H] of FRAMES) {
  const f = cropPx(W, H, FULL); ok(f.ox === 0 && f.oy === 0 && f.w === W && f.h === H, `cropPx FULL ${W}x${H}`);
  for (const c of CROPS) { const p = cropPx(W, H, c); ok(p.ox >= 0 && p.oy >= 0 && p.w >= 1 && p.h >= 1 && p.ox + p.w <= W && p.oy + p.h <= H, `cropPx ${W}x${H} ${JSON.stringify(c)}`); }
}
// Raddrizza: no tilt = no transform; any tilt: every output pixel (its corners included) reads inside the source (no empty corner)
for (const [W, H] of FRAMES) {
  ok(tiltScale(W, H, 0) === 1 && frameMap(W, H, 0) === null, `tilt 0 ${W}x${H}`);
  for (const deg of [-45, -10, -0.5, 0.25, 3, 17, 45]) {
    for (const c of [FULL, CROPS[1]]) {
      const m = frameMap(W, H, deg, c), p = cropPx(W, H, c), o = [0, 0];
      for (const [x, y] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1], [p.w / 2, p.h / 2]]) {
        m(x, y, o);
        ok(o[0] >= -0.5 && o[1] >= -0.5 && o[0] <= W - 0.5 && o[1] <= H - 0.5, `tilt ${deg} ${W}x${H} crop ${JSON.stringify(c)} corner ${x},${y} -> ${o.map((v) => v.toFixed(2))}`);
      }
    }
  }
}
// frameImage (A/B 'before', Hyper Tone thumb): w×h×ch values, the same pixels as the crop (no tilt: exact copy)
for (const [W, H] of [[40, 30], [30, 40]]) {
  const src = new Uint8ClampedArray(W * H * 4).map((_, i) => (i * 7) & 255);
  for (const c of CROPS) {
    const r = frameImage(src, W, H, 4, 0, c), p = cropPx(W, H, c), at = (x, y) => r.data[(y * r.w + x) * 4], s = (x, y) => src[((y + p.oy) * W + x + p.ox) * 4];
    ok(r.w === p.w && r.h === p.h && r.data.length === p.w * p.h * 4, `frameImage size ${W}x${H} ${JSON.stringify(c)}`);
    ok(at(0, 0) === s(0, 0) && at(p.w - 1, p.h - 1) === s(p.w - 1, p.h - 1), `frameImage pixels ${W}x${H} ${JSON.stringify(c)}`);
    for (const deg of [-10, 3]) { const t = frameImage(src, W, H, 4, deg, c); ok(t.data.length === t.w * t.h * 4, `frameImage tilt ${deg} ${W}x${H} ${JSON.stringify(c)}`); }
  }
}
// a phone photo's start (phonelens.js): the largest centred 3:2 of a 4:3 frame, the whole of any other; what is the photo's own is filled in, nothing else
for (const [W, H] of FRAMES) for (const phone of [true, false]) {
  const b = cropBase(phone, W, H), p = cropPx(W, H, b.crop), cut = phone && near(Math.max(W, H) / Math.min(W, H), 4 / 3, 0.02);
  ok(inside(b.crop) && near(b.crop.x, (1 - b.crop.w) / 2) && near(b.crop.y, (1 - b.crop.h) / 2), `cropBase ${W}x${H} centred`);
  ok(cut ? Math.max(b.crop.w, b.crop.h) === 1 && near(Math.max(p.w, p.h) / Math.min(p.w, p.h), 1.5, 0.003) : same(b.crop, FULL), `cropBase ${W}x${H} phone ${phone}: ${p.w}x${p.h}`);
  ok(!cropMoved(b, phone, W, H) && cropMoved({ ...b, crop: CROPS[1] }, phone, W, H), `cropMoved ${W}x${H}`);
  const w = withBase({ crop: null, v: { ca: null, vignette: '0.2', grain: '1' } }, phone, W, H);
  ok(w.v.ca === (phone ? '0.6' : '0') && w.v.vignette === '0.2' && w.v.grain === '1' && same(w.crop, b.crop), `withBase ${W}x${H}`);
}
// crop box: a corner drag stays inside the frame, keeps the minimum side, keeps the ratio when locked, leaves the opposite corner
for (const A of [0.75, 1, 4 / 3, 2.2]) {
  for (const c of CROPS) {
    for (const h of ['nw', 'ne', 'sw', 'se']) {
      for (const [dx, dy] of [[0.3, 0.2], [-0.5, -0.5], [2, -2], [-0.9, 0.05]]) {
        for (const locked of [false, true]) {
          const r = resizedCrop(c, h, dx, dy, A, 0.05, locked), what = `resizedCrop A ${A} ${JSON.stringify(c)} ${h} ${dx},${dy} lock ${locked}`;
          ok(inside(r, 1e-9), what + ' inside');
          if (!locked) ok(r.w * A >= 0.05 - 1e-9 || near(r.w * A, (h[1] === 'w' ? c.x + c.w : 1 - c.x) * A), what + ' min side');
          if (locked) ok(near((r.w * A) / r.h, (c.w * A) / c.h, 1e-6), what + ' ratio');
          const fx = h[1] === 'w' ? c.x + c.w : c.x, fy = h[0] === 'n' ? c.y + c.h : c.y, gx = h[1] === 'w' ? r.x + r.w : r.x, gy = h[0] === 'n' ? r.y + r.h : r.y;
          ok(near(fx, gx, 1e-9) && near(fy, gy, 1e-9), what + ' fixed corner');
        }
      }
    }
    // a format: the exact ratio, inside the frame
    for (const ratio of [1, 4 / 5, 5 / 4, 2 / 3, 16 / 9]) {
      const f = fitCrop(c, ratio, A);
      ok(inside(f, 1e-9) && near((f.w * A) / f.h, ratio, 1e-9), `fitCrop A ${A} ${JSON.stringify(c)} ratio ${ratio.toFixed(3)} -> ${JSON.stringify(f)}`);
    }
  }
}
// film frame margins: none = 0, the others symmetric-looking (>= 0, whole px)
for (const [W, H] of FRAMES) for (const s of FRAME_STYLES) {
  const m = frameMargins(s, W, H);
  ok(Number.isInteger(m.mx) && Number.isInteger(m.my) && m.mx >= 0 && m.my >= 0 && (s !== 'none' || (m.mx === 0 && m.my === 0)), `frameMargins ${s} ${W}x${H} ${JSON.stringify(m)}`);
  // perforata is laid over the picture; intera is the frame cut from its roll: 40 x (24 + 11) mm of film for a 36 mm picture and 1.2 mm around
  if (s === 'perforata') ok(m.mx === 0 && m.my === 0, `frameMargins perforata ${W}x${H} over the picture ${JSON.stringify(m)}`);
  if (s === 'intera') { const u = Math.max(W, H) / 36, [a, b] = W >= H ? [m.mx, m.my] : [m.my, m.mx]; ok(Math.abs(a - 3.2 * u) <= 1 && Math.abs(b - 6.7 * u) <= 1, `frameMargins intera ${W}x${H} cut past the picture ${JSON.stringify(m)}`); }
}
// how a JPEG was shot (exif.js readShot), either byte order; null when a value is missing
for (const le of [true, false]) for (const full of [true, false]) {
  const b = new Uint8Array(200), dv = new DataView(b.buffer), T = 12, w = (o, v) => dv.setUint16(T + o, v, le), d = (o, v) => dv.setUint32(T + o, v, le);
  b.set([0xff, 0xd8, 0xff, 0xe1, 0, 186, 0x45, 0x78, 0x69, 0x66, 0, 0]); w(0, 0x4949); if (!le) dv.setUint16(T, 0x4d4d); w(2, 42); d(4, 8);
  w(8, 1); w(10, 0x8769); w(12, 4); d(14, 1); d(18, 40);   // IFD0: the Exif IFD at 40
  w(40, full ? 3 : 2); [[0x829a, 5, 100, 1, 30], [0x829d, 5, 108, 18, 10], [0x8827, 3]].forEach(([tag, type, at, x, y], i) => { const e = 42 + i * 12; w(e, tag); w(e + 2, type); d(e + 4, 1); if (at) { d(e + 8, at); d(at, x); d(at + 4, y); } else w(e + 8, 800); });
  const s = await readShot(new File([b], 'a.jpg', { type: 'image/jpeg' }));
  ok(full ? s?.iso === 800 && Math.abs(s.t - 1 / 30) < 1e-9 && Math.abs(s.n - 1.8) < 1e-9 : s === null, `readShot ${le ? 'II' : 'MM'} ${full}: ${JSON.stringify(s)}`);
}
// the edge print (filmframe.js): every stock's name can be written, from frame 0 to 36, and changes the film around the picture
{
  const draw = (o) => { const w = 300, h = 200, { mx, my } = frameMargins('intera', w, h), W = w + 2 * mx, H = h + 2 * my, a = new Uint8ClampedArray(W * H * 4); drawFrame(a, 'intera', 5, w, h, 0, 0, W, H, { ...FRAME_OPTS, ...o }); return a.reduce((s, v) => s + v, 0); };
  const bare = draw({});
  for (const f of FILMS) for (const no of [0, 36]) { let s = 0; try { s = draw({ name: f.short.toUpperCase(), no }); } catch (e) { s = String(e); } ok(s > bare, `edge print ${f.short} ${no}: ${s}`); }
}
// perforata (filmframe.js): no two holes alike, the light of the two edges not a mirror of each other's, nothing past the leak's reach, and the
// same bytes drawn whole or a strip at a time
{
  const w = 1200, h = 800, a = new Uint8ClampedArray(w * h * 4), o = { ...FRAME_OPTS, hole: [0, 0, 250] }; drawFrame(a, 'perforata', 7, w, h, 0, 0, w, h, o);
  const px = h / 35, sum = (y0, y1, f) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) n += f((y * w + x) * 4, ((h - 1 - y) * w + x) * 4); return n; }, blue = (i) => a[i + 2] > 200 && a[i] < 60;
  const sizes = Array.from({ length: 9 }, (_, k) => { const c = w / 2 + (k - 4) * 4.75 * px; let n = 0; for (let y = 0; y < 5 * px; y++) for (let x = Math.round(c - 2.3 * px); x < c + 2.3 * px; x++) if (blue((y * w + x) * 4)) n++; return n; });
  ok(new Set(sizes).size >= 8 && Math.min(...sizes) > 0.7 * Math.max(...sizes), `perforata's holes, px each: ${sizes}`);
  const apart = sum(8, Math.round(9 * px), (i, j) => (Math.abs(a[i + 3] - a[j + 3]) > 12 ? 1 : 0)) / (w * 9 * px); ok(apart > 0.3, `perforata's two edges differ on ${apart.toFixed(2)}`);
  ok(sum(Math.ceil(10.2 * px), h >> 1, (i) => (a[i + 3] && (i / 4) % w > 8 && (i / 4) % w < w - 8 ? 1 : 0)) === 0, 'perforata leaves the middle alone');
  let same = true; for (let y = 0; y < h; y += 170) { const n = Math.min(170, h - y), b = new Uint8ClampedArray(w * n * 4); drawFrame(b, 'perforata', 7, w, h, 0, y, w, n, o); for (let i = 0; i < b.length && same; i++) same = b[i] === a[y * w * 4 + i]; }
  ok(same, 'perforata in strips');
}
// intera, from the film's edge in: the edge print, the holes, a bare 0.7 mm, the picture (the user's Portra 400 negative)
{
  const w = 1440, h = 960, u = w / 36, { mx, my } = frameMargins('intera', w, h), W = w + 2 * mx, a = new Uint8ClampedArray(W * (h + 2 * my) * 4); drawFrame(a, 'intera', 5, w, h, 0, 0, W, h + 2 * my, { ...FRAME_OPTS, name: 'GOLD 200' });
  const lit = (mm0, mm1, up) => { let n = 0; for (let d = Math.round(mm0 * u); d < mm1 * u; d++) { const y = up ? my - 5.5 * u + d : my + h + 5.5 * u - d; for (let x = mx; x < mx + w; x++) if (a[(Math.round(y) * W + x) * 4] > 110) n++; } return n; };
  for (const up of [true, false]) ok(lit(0.2, 1.9, up) > 2000 && lit(4.95, 5.4, up) === 0, `intera's print ${up ? 'above' : 'below'}: ${lit(0.2, 1.9, up)} px outside the holes, ${lit(4.95, 5.4, up)} inside`);
}
// the mat's formats (mat.js): the whole at the ratio within a pixel a side, the asked width at least everywhere, no more than needed on one pair
for (const [W, H] of [[4243, 2828], [2736, 3648], [3000, 3000], [401, 1999]]) for (const r of [1, 0.8, 0.75, 0.5625]) for (const f of [0, 0.01, 0.1]) {
  const { x, y } = matMargins(W, H, f, r), b = Math.round(Math.max(W, H) * f), w = W + 2 * x, h = H + 2 * y;
  ok(Math.abs(w - h * r) <= 2 && x >= b && y >= b && Math.min(x, y) === b, `matMargins ${W}x${H} ${f} to ${r}: ${x} ${y}`);
}
// the scanner's Auto (scanauto.js) on made-up photos: tones that answer the keys the way a print does
{
  const print = (base) => async (k) => base.map((v, i) => v + 4 * k.labD + (i < 3 ? 5 * k.htLo : 0) - (i < 2 ? 2 * k.labLo + 2 * k.labGrad : 0) + (i > 2 ? k.labGrad + k.labHi : 0));
  const fine = await scanAuto(print([8, 30, 55, 90, 95]), { hyper: true, dim: false });
  ok(fine.tries === 1 && Object.values(fine.keys).every((v) => v === 0), `scanAuto leaves a good photo alone ${JSON.stringify(fine)}`);
  const back = await scanAuto(print([2, 4, 15, 90, 92]), { hyper: true, dim: false }), nor = await scanAuto(print([2, 4, 15, 90, 92]), { hyper: false, dim: false }), dusk = await scanAuto(print([2, 4, 15, 90, 92]), { hyper: true, dim: true });
  ok(back.keys.htLo > 0 && back.to[1] > back.from[1], `scanAuto opens a backlit photo ${JSON.stringify(back.keys)}`);
  ok(nor.keys.htLo === 0 && nor.keys.htHi === 0 && nor.to[1] > nor.from[1], `scanAuto: no Hyper Tone on the Noritsu ${JSON.stringify(nor.keys)}`);
  ok(dusk.keys.htLo === 0 && dusk.keys.labD <= 0, `scanAuto leaves the dark of a dim scene ${JSON.stringify(dusk.keys)}`);
  ok(autoDid(back)[0] === 'aperto le ombre' && !autoDid(fine).length, `autoDid ${autoDid(back)} / ${autoDid(fine)}`);
  const haze = await scanAuto(print([50, 60, 65, 75, 78]), { hyper: true, dim: false });
  ok(haze.keys.labGrad > 0 && haze.to[0] < haze.from[0], `scanAuto hardens a hazy photo ${JSON.stringify(haze.keys)}`);
}
// Light leak (leak.js): the same light on a turned photo, in tiles, at another size; none at 0; the kinds take turns over the end of the draws
{
  const W = 90, H = 60, field = (rot, w, h, n = 1) => { const u = leakUniform(leaksOf(7, n), 0.6, w, h, rot, false), a = new Float32Array(3 * w * h); addLeakCPU(a, 0, 0, w, h, u); return { u, red: a.filter((_, i) => i % 3 === 0) }; };
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const base = field(0, W, H, n).red;
    ok(Math.max(...base) > 0.18 && base.every((v) => v >= 0 && Number.isFinite(v)), `leak ${n}: light, never less than none (${Math.max(...base)})`);
    for (const q of [1, 2, 3]) {
      const [w, h] = q & 1 ? [H, W] : [W, H], out = new Uint32Array(w * h), got = field(q, w, h, n).red;
      turnRows(new Uint32Array(base.buffer.slice(0)), W, H, q, 0, h, out);
      ok(new Float32Array(out.buffer).every((v, i) => near(v, got[i], 1e-3 + 1e-3 * v)), `leak ${n} turns with the photo (${q})`);
    }
  }
  const { u, red } = field(0, W, H), tile = new Float32Array(3 * 20 * 10); addLeakCPU(tile, 40, 30, 20, 10, u);
  ok(tile.filter((_, i) => i % 3 === 0).every((v, i) => near(v, red[(30 + Math.floor(i / 20)) * W + 40 + i % 20], 1e-6)), 'leak: a tile is its part of the whole');
  const big = field(0, 3 * W, 3 * H).red; ok(red.every((v, i) => near(v, big[(3 * Math.floor(i / W) + 1) * 3 * W + 3 * (i % W) + 1], 1e-4 + 1e-3 * v)), 'leak: the same at another size');
  // the film's border goes on from the picture: lit where the picture beside it is, black where it is not, the photo turned or not
  for (let rot = 0; rot < 4; rot++) for (let draw = 0; draw < LEAK_KINDS.length; draw++) for (const style of ['intera', 'nero']) {
    const w = rot & 1 ? 480 : 720, h = rot & 1 ? 720 : 480, { mx, my } = frameMargins(style, w, h), fw = w + 2 * mx, a = new Uint8ClampedArray(fw * (h + 2 * my) * 4), u = leakUniform(leaksOf(5, draw), 1, w, h, rot, false);
    drawFrame(a, style, 5, w, h, 0, 0, fw, h + 2 * my, { ...FRAME_OPTS, leak: { draw, amount: 1, rot } });
    let lit = 0, off = 0; const at = (x, y) => { const d = leakDose(u, x, y), r = a[((y + my) * fw + x + mx) * 4]; if (d > 0.12) { lit++; off += r < 120; } else if (d < 0.003) off += r > 50; };
    for (let x = 20; x < w - 20; x++) { at(x, -2); at(x, h + 1); } for (let y = 20; y < h - 20; y++) { at(-2, y); at(w + 1, y); }
    ok(lit > 0 && !off, `${style}: the leak ${LEAK_KINDS[draw]} goes on past the picture, turned ${rot} (${lit} lit, ${off} wrong)`);
  }
  ok(leakUniform(leaksOf(7, 0), 0, W, H, 0, false).every((v) => v === 0), 'leak at 0: nothing'); ok(nextLeak(999) === 0 && 1000 % LEAK_KINDS.length === 0, 'leak kinds take turns');
}
// blown highlights of a raw (dng.js liftPixel): a patch with two channels at sensor white inside a flat field of one colour. An orange
// cloud (blue measured far below) keeps its colour, 7.25; an overcast sky and a white shirt on a sensor weak in red go white, 4.48
{
  const blown = (wb, scene, gain, patch = scene.map((v) => v * gain)) => {   // scene: white-balanced colour of the field, the patch is `gain` times it, clipped
    const n = 96, P = n + 2 * PAD, cfa = new Int16Array(P * P), top = Math.max(...wb), colorAt = (y, x) => (y & 1) + (x & 1);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const c = colorAt(y, x), v = (Math.abs(x - 48) < 12 && Math.abs(y - 48) < 12 ? patch : scene)[c];
      cfa[(y + PAD) * P + x + PAD] = Math.round(Math.min(wb[c] / top, v) * CFA_WHITE);
    }
    const r = developCFA({ cfa, PW: P, PH: P, aW: n, aH: n, cx: 0, cy: 0, cw: n, ch: n, colorAt, wb, M: [1, 0, 0, 0, 1, 0, 0, 0, 1], maps: [] });
    return [...r.rgb.slice((48 * n + 48) * 3, (48 * n + 48) * 3 + 3)];
  };
  const spread = (v) => Math.min(...v) / Math.max(...v);
  const cloud = blown([2.47, 1, 1.59], [0.85, 0.36, 0.22], 1.3), sky = blown([1.7, 1, 1.8], [0.5, 0.5, 0.52], 1.5), shirt = blown([2.4, 1, 1.4], [0.33, 0.36, 0.38], 1.7);
  ok(spread(cloud) < 0.4, `blown orange cloud keeps its colour ${cloud.map((v) => v.toFixed(2))}`);
  ok(spread(sky) > 0.9, `blown overcast sky is white ${sky.map((v) => v.toFixed(2))}`);
  // green and blue blown, red still measuring (a cloud in a blown blue sky, 8.23): more red is more light, and with red blown too it is white
  const wb = [2.2, 1, 1.82], sky2 = [0.5, 0.7, 0.8], steps = [0.55, 0.65, 0.78, 0.9, 1.1].map((r) => blown(wb, sky2, 1, [r, 1.2, 1.2]));
  ok(steps.every((v, i) => !i || v.every((c, k) => c >= steps[i - 1][k] - 1e-3) && v[1] > steps[i - 1][1] + 0.01), `blown sky: its clouds are still there ${steps.map((v) => v[1].toFixed(2))}`);
  ok(steps[0][2] > steps[0][0] + 0.1 && spread(steps[4]) > 0.99, `blown sky: blue beside the blue, white where all is blown ${steps[0].map((v) => v.toFixed(2))} ${steps[4].map((v) => v.toFixed(2))}`);
  ok(spread(shirt) > 0.9, `blown white shirt is white ${shirt.map((v) => v.toFixed(2))}`);
}
// a raw's full frame read a strip at a time (raw.js rawStrip, demosaiced from the CFA): the bits of the whole decode, for every
// orientation and turn, on a noisy field with clipped spots and a lens shading map
{
  const W = 62, H = 46, PW = W + 2 * PAD, PH = H + 2 * PAD, wb = [1.9, 1, 1.6], cx = 1, cy = 2, cw = 58, ch = 42, crop = [cx, cy, cw, ch];
  const cfa = Int16Array.from({ length: PW * PH }, (_, i) => (i * 7919 % 97 === 0 ? 1 : (i * 2654435761 % 1000) / 1600 - 0.01) * CFA_WHITE);
  const shade = { top: 0, left: 0, bottom: H, right: W, plane: 0, planes: 3, rowPitch: 1, colPitch: 1, nv: 3, nh: 4, spV: 0.5, spH: 1 / 3, orV: 0, orH: 0, mapPlanes: 1,
    gains: Float32Array.from([1.9, 1.3, 1.2, 1.8, 1.4, 1, 1.1, 1.5, 2, 1.3, 1.25, 1.7]) };
  const decode = (inParts) => developCFA({ cfa: cfa.slice(), PW, PH, aW: W, aH: H, cx, cy, cw, ch, colorAt: (y, x) => (y & 1) + (x & 1), wb,
    M: [1.5, -0.4, -0.1, -0.2, 1.3, -0.1, 0, -0.5, 1.5], maps: [shade], inParts });
  const whole = decode(false), parts = decode(true);
  ok(!parts.rgb && whole.rgb.length === cw * ch * 3, 'raw in parts: no float image');
  for (let orientation = 1; orientation <= 8; orientation++) for (let rot = 0; rot < 4; rot++) {
    const [a, b] = [whole, parts].map((d) => rawObject({ ...d, meta: { orientation, crop } }, rot));
    let good = true;
    for (let y0 = 0; y0 < a.h; y0 += 9) { const n = Math.min(9, a.h - y0), p = f16Rows(a, y0, n), q = rawStrip(b, y0, n); good &&= p.length === q.length && p.every((v, i) => v === q[i]); }
    ok(good, `raw in parts: orientation ${orientation}, turn ${rot}`);
  }
}

// grezzo (filmframe.js): the black never breaks around the picture, the middle is the picture's alone, each photo's its own
for (const [w, h] of [[720, 480], [480, 720], [600, 600]]) {
  const { mx, my } = frameMargins('grezzo', w, h), W = w + 2 * mx, H = h + 2 * my, seen = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const a = new Uint8ClampedArray(W * H * 4); drawFrame(a, 'grezzo', seed, w, h, 0, 0, W, H, FRAME_OPTS); const al = (x, y) => a[((y + my) * W + x + mx) * 4 + 3];
    let thin = 0; for (let x = 12; x < w - 12; x++) thin += (al(x, -2) < 200) + (al(x, h + 1) < 200); for (let y = 12; y < h - 12; y++) thin += (al(-2, y) < 200) + (al(w + 1, y) < 200);
    seen.add(a.reduce((s, v) => (s * 31 + v) | 0, 7)); let out = 0; for (let x = 0; x < W; x++) out += a[x * 4 + 3] + a[((H - 1) * W + x) * 4 + 3];
    ok(!thin && !out && !al(w >> 1, h >> 1), `grezzo ${w}x${h} seed ${seed}: ${thin} px of broken black, ${out} cut by the canvas`);
  }
  ok(seen.size === 12, `grezzo ${w}x${h}: each photo its own`);
}
ok(foreignRaw('DSC1.ARW') === 'Sony (ARW)' && foreignRaw('a.cr3') === 'Canon (CR3)' && ['a.dng', 'a.nef', 'a.orf', 'a.jpg', 'IDG_1', ''].every((n) => !foreignRaw(n)), 'foreignRaw: the makers the app cannot open, no other file');

console.log(`geometry: ${checks - fails}/${checks} ok`);
process.exit(fails ? 1 : 0);
