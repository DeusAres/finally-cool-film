// The loupe (5.5, user: "a tasselli, che zoomando renderizza a full res i tasselli visibili"): zoomed past the preview's own
// pixels, the visible part of the photo is shown at full resolution, as the export's tiles (the same grid and render, app.js
// renderTile), each tile a canvas laid over the preview in its place. app.js decides when to render them; here: which tiles
// the view shows and the layer that holds them.
//
// The layer moves with the view (viewport.js layers) and spans it in preview px: a tile canvas holds its full-resolution
// pixels in CSS boxes of preview px, so the zoom's transform shows them at the screen's own resolution. One canvas per tile,
// never one big canvas (iOS crashes compositing canvases much over the preview's 2000 px, util.js PREVIEW_LONG_SIDE).

/** Tiles of a `w` × `h` frame of `tile` px cores: [{ tx, ty, cw, ch }], every one of them. */
export function tilesOf(w, h, tile) {
  const out = [];
  for (let ty = 0; ty < h; ty += tile) for (let tx = 0; tx < w; tx += tile) out.push({ tx, ty, cw: Math.min(tile, w - tx), ch: Math.min(tile, h - ty) });
  return out;
}

export function initLoupe({ layer, view, stage, rect }) {
  // rect(): where the image lies on the page (viewport.js), also while it is still gliding there
  let key = null;   // the render the tiles show (app.js loupeKey)
  const shown = new Map();   // `${tx},${ty}` -> canvas

  /** The part of the frame on screen, as fractions of the frame { x0, y0, x1, y1 }, and how many screen px a preview px
   * spans (`mag`); null when nothing of it is on screen. */
  function onScreen() {
    const v = rect(), s = stage.getBoundingClientRect();
    if (!v.width || !v.height) return null;
    const f = (a, lo, len) => Math.min(1, Math.max(0, (a - lo) / len));
    const r = { x0: f(s.left, v.left, v.width), x1: f(s.right, v.left, v.width), y0: f(s.top, v.top, v.height), y1: f(s.bottom, v.top, v.height) };
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return null;
    return { ...r, mag: v.width * devicePixelRatio / view.width };
  }

  return {
    /** The tiles of a `w` × `h` full frame the screen shows, the centre's first; null when the preview is not magnified (its
     * own pixels are as sharp as the screen), the full frame is no finer than the preview (a small photo: the preview is all
     * of it) or more than `max` tiles show (the preview stands in). */
    visible(w, h, tile, max) {
      const r = onScreen();
      if (!r || r.mag <= 1 || w <= view.width) return null;
      const cx = (r.x0 + r.x1) / 2 * w, cy = (r.y0 + r.y1) / 2 * h;
      const t = tilesOf(w, h, tile).filter((t) => t.tx < r.x1 * w && t.tx + t.cw > r.x0 * w && t.ty < r.y1 * h && t.ty + t.ch > r.y0 * h);
      if (t.length > max) return null;
      const d = (t) => Math.hypot(t.tx + t.cw / 2 - cx, t.ty + t.ch / 2 - cy);
      return t.sort((a, b) => d(a) - d(b));
    },
    /** The render the tiles show; a new one (`k`) drops them (the preview below is the new render). */
    sync(k) {
      if (k === key) return;
      key = k;
      for (const c of shown.values()) { c.remove(); c.width = c.height = 0; }   // the backing store now (4 MB a tile), not at the next collection (iOS)
      shown.clear();
    },
    key: () => key,
    has: (t) => shown.has(`${t.tx},${t.ty}`),
    /** Lay tile `t` (its core's pixels, an ImageData) of a `w` × `h` frame over the preview. */
    put(t, img, w, h) {
      const c = document.createElement('canvas');
      c.dataset.tx = t.tx; c.dataset.ty = t.ty;   // the tile's place in the full frame
      c.width = img.width; c.height = img.height;
      c.getContext('2d', { colorSpace: img.colorSpace }).putImageData(img, 0, 0);
      const sx = view.width / w, sy = view.height / h;
      Object.assign(c.style, { position: 'absolute', left: `${t.tx * sx}px`, top: `${t.ty * sy}px`, width: `${t.cw * sx}px`, height: `${t.ch * sy}px` });
      layer.append(c);
      shown.set(`${t.tx},${t.ty}`, c);
    },
    /** The layer at the view's size (a new photo, a turn, a crop: sizeView). */
    size() { layer.style.width = view.style.width; layer.style.height = view.style.height; },
    show(on) { layer.style.display = on ? 'block' : 'none'; },
  };
}
