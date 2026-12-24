// The mat (Trasforma > Bordo) around the picture and its film frame: its width, and the format it brings the file to.

/** The formats offered, width / height as the select's value; '0' the photo's own ('Foto': the row has no room for more on the desktop's column). What the social apps take whole: 1:1, 4:5 and 3:4 posts,
 * 9:16 stories. Upright ones only: a lying one needs no help to be posted. */
export const MAT_RATIOS = [['0', 'Foto'], ['1', '1:1'], ['0.8', '4:5'], ['0.75', '3:4'], ['0.5625', '9:16']];

/** Base mat width near `b` (±3 px, closest first) whose scaled side b·k is closest to a whole number (k = long / short side). */
const matBase = (b, k) => [0, -1, 1, -2, 2, -3, 3].map((d) => Math.max(1, b + d))
  .reduce((best, c) => (Math.abs(c * k - Math.round(c * k)) < Math.abs(best * k - Math.round(best * k)) - 1e-9 ? c : best));

/** The mat around a W×H canvas (the image with its film frame) at `bFrac` of the long side: { x, y } px on each side. The preview and the
 * export. `ratio` 0: the long edges' width bFrac, scaled by long / short across the short ones (the canvas keeps its aspect). Else: at least
 * bFrac on every side, and as much more on two of them as brings the whole to `ratio` (within a pixel: the picture stays centred). */
export function matMargins(W, H, bFrac, ratio = 0) {
  if (ratio) {
    const b = Math.round(Math.max(W, H) * bFrac), w = W + 2 * b, h = H + 2 * b;
    return { x: Math.round((Math.max(w, h * ratio) - W) / 2), y: Math.round((Math.max(h, w / ratio) - H) / 2) };
  }
  const border = bFrac ? matBase(Math.round(Math.max(W, H) * bFrac), Math.max(W, H) / Math.min(W, H)) : 0;
  return { x: W <= H ? border : Math.round(border * W / H), y: W <= H ? Math.round(border * H / W) : border };
}
