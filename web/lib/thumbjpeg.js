// A small JPEG of a decoded picture: Libreria's grid thumbnails (lib/library.js on the main thread, lib/thumb-worker.js in its
// workers). No DOM: OffscreenCanvas only.

const JPEG_Q = 0.82;   // the thumbnails' JPEG quality (a choice: small files for the index, no visible blocks at grid size)

/** `bmp` scaled to `H` px tall (its long side for a turned raw) and turned by a TIFF orientation (1, 3, 6, 8), as a JPEG blob. */
export async function toJpeg(bmp, orientation, H) {
  const side = orientation === 6 || orientation === 8, k = Math.min(1, H / (side ? bmp.width : bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(side ? h : w, side ? w : h), g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate({ 3: Math.PI, 6: Math.PI / 2, 8: -Math.PI / 2 }[orientation] || 0);
  g.drawImage(bmp, -w / 2, -h / 2, w, h);
  return c.convertToBlob({ type: 'image/jpeg', quality: JPEG_Q });
}
