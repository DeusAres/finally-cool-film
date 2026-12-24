// How noisy a photo is, from the photo itself (6.22): what Texture and Nitidezza (lens-gpu.js) must leave alone. A raw's own NoiseProfile says it for
// some DNGs only (dng.js noiseFloor); an ORF, a NEF and every JPEG say nothing.
import { LIN8, LUMA } from './color.js';

const BLOCK = 8, STRIDE = 24;      // px of the preview: ~2000-5000 blocks a photo, a few ms
const FLATTEST = 0.05;             // the share of blocks taken as flat: a photo of leaves has few (a choice)
const GRIT_MAX = 0.12;             // log2; above it what was measured is the subject's texture, not noise (a choice)
/** Noise in log2 light at level `l` (log2 of linear light) over that at mid grey: shot noise, sigma / y ~ y^-1/2. The same in WGSL: lens-gpu.js. */
const rise = (l) => Math.min(4, Math.max(0.5, 2 ** (0.5 * (-2.47 - l))));

/** The sigma of the noise at mid grey, log2 of linear light per pixel of `data` (RGBA, 8 bit, w x h): that of the flattest blocks. The second
 * difference across a pixel (Immerkaer 1996: blind to slopes) over its own gain on white noise, 6. */
export function gritOf({ data, w, h, p3 }) {
  const [r, g, b] = LUMA[p3 ? 'p3' : 'srgb'], found = [];
  const y = (i) => r * LIN8[data[i]] + g * LIN8[data[i + 1]] + b * LIN8[data[i + 2]], row = w * 4;
  for (let by = 1; by + BLOCK < h; by += STRIDE) for (let bx = 1; bx + BLOCK < w; bx += STRIDE) {
    let sum = 0, sq = 0;
    for (let yy = by; yy < by + BLOCK; yy++) for (let xx = bx; xx < bx + BLOCK; xx++) {
      const i = yy * row + xx * 4, m = y(i);
      const n = y(i - row - 4) + y(i - row + 4) + y(i + row - 4) + y(i + row + 4) - 2 * (y(i - row) + y(i + row) + y(i - 4) + y(i + 4)) + 4 * m;
      sum += m; sq += n * n;
    }
    const mean = sum / (BLOCK * BLOCK);
    if (mean < 0.01 || mean > 0.8 || !sq) continue;   // too dark for 8 bits, clipped, or drawn
    found.push(Math.sqrt(sq) / BLOCK / 6 / mean / Math.LN2 / rise(Math.log2(mean)));
  }
  if (!found.length) return 0;
  found.sort((p, q) => p - q);
  return Math.min(GRIT_MAX, found[Math.floor(FLATTEST * found.length)]);
}
