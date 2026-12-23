// Zoom & pan of the preview (CSS transform; the canvas stays centred in the stage): wheel, mouse drag, touch drag and pinch,
// double tap / double click between fit and 100 % (one image pixel per device pixel). From app.js (4.45).
// `layers`: the canvas and the overlays moved with it; `label`: the zoom percentage; `margins()`: the frame + mat around the
// image (a fit includes them); `active()`: a photo is open; `onChange()`: after every move (the crop box follows it);
// `cover()`: px of the stage's bottom under a see-through panel (UI 2 on the phone, 0 elsewhere). A fit takes the whole stage:
// an image that fits above the panel is centred there (as without it), a taller one starts at the top and goes on under it.
// `keepAbove()`: null, or px: the fit keeps the whole image above the panel with that much free under it instead (the crop is
// edited: its bottom handles must lie neither under the panel nor under the chips over it; 4.86, user: "devono essere sempre
// disponibili le prese").
// `still()`: one finger does not move the image now (it holds the original, UI 2).
const MIN_ZOOM = 0.05, MAX_ZOOM = 6;
export const TOUCH_SLOP_PX = 8;   // a finger that moves less is still: a tap or a hold, not a pan (a choice, as iOS's ~10 pt)
const TAP_CLICK_MS = 700;         // the mouse events a browser makes up after a tap come within this (a choice: ~300 ms in Chromium)

export function initViewport({ stage, view, layers, label, margins, active, onChange, cover = () => 0, keepAbove = () => null, still = () => false }) {
  let zoom = 1, panX = 0, panY = 0, fitted = true;

  function applyTransform() {
    for (const l of layers) l.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    stage.classList.toggle('zoomed', active() && !fitted);   // UI 2 offers Adatta only then
    onChange();
    label.textContent = active() ? `${Math.round(zoom * devicePixelRatio * 100)}%` : '';
  }

  function fitToScreen() {
    if (!active()) return;
    stage.classList.remove('zoomed');   // before keepAbove() measures what floats over the stage
    const r = stage.getBoundingClientRect(), pad = 8, m = margins();
    const fw = view.width + 2 * m.mx, fh = view.height + 2 * m.my;   // the image with its film frame
    const c = cover(), above = r.height - c, keep = keepAbove(), room = keep == null ? r.height : above - keep;
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((r.width - pad * 2) / fw, (room - pad * 2) / fh)));
    const h = fh * zoom;   // the canvas is centred in the stage: panY moves it from there
    panX = 0; panY = keep != null ? room / 2 - r.height / 2 : h <= above - pad * 2 ? -c / 2 : pad + h / 2 - r.height / 2;
    fitted = true;
    applyTransform();
  }

  // Zoom keeping the viewport point (clientX, clientY) fixed; default: stage centre.
  function setZoom(z, clientX, clientY) {
    if (!active()) return;
    z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    const r = stage.getBoundingClientRect();
    const cx = (clientX ?? r.left + r.width / 2) - r.left - r.width / 2;
    const cy = (clientY ?? r.top + r.height / 2) - r.top - r.height / 2;
    const px = (cx - panX) / zoom, py = (cy - panY) / zoom;
    zoom = z; panX = cx - px * zoom; panY = cy - py * zoom; fitted = false;
    applyTransform();
  }

  stage.addEventListener('wheel', (e) => { if (!active()) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });

  let dragging = false, panning = false, lastTouch = -Infinity, lastX = 0, lastY = 0, pinchDist = 0, pinchZoom = 1, lastTap = 0;
  const dist = (a, b) => Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
  stage.addEventListener('touchstart', (e) => {
    lastTouch = performance.now();
    if (!active()) return;
    // one finger on an overlay (the crop box) is the overlay's; a second finger anywhere starts the pinch (a pinch with a
    // finger on the crop box kept a stale pinchDist and zoomed oddly)
    if (e.touches.length === 1 && !e.target.closest('.overlay')) {
      dragging = true; panning = false; lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
      // Double tap: toggle fit ↔ 100% at the tapped point.
      const now = performance.now();
      if (now - lastTap < 300) { fitted ? setZoom(1 / devicePixelRatio, lastX, lastY) : fitToScreen(); lastTap = 0; }
      else lastTap = now;
    } else if (e.touches.length === 2) {
      dragging = false; pinchDist = dist(e.touches[0], e.touches[1]); pinchZoom = zoom;
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!active()) return;
    if (e.touches.length === 1 && dragging) {
      e.preventDefault();
      const t = e.touches[0];
      if (still() || (!panning && Math.hypot(t.clientX - lastX, t.clientY - lastY) < TOUCH_SLOP_PX)) return;
      if (!panning) { panning = true; lastX = t.clientX; lastY = t.clientY; }   // from here: no jump by the slop
      panX += t.clientX - lastX; panY += t.clientY - lastY; lastX = t.clientX; lastY = t.clientY; fitted = false;
      applyTransform();
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const [a, b] = e.touches;
      setZoom(pinchZoom * dist(a, b) / pinchDist, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    }
  }, { passive: false });
  stage.addEventListener('touchend', (e) => { if (e.touches.length === 0) dragging = false; });
  stage.addEventListener('mousedown', (e) => { if (!active() || e.target.closest('.overlay')) return; dragging = true; lastX = e.clientX; lastY = e.clientY; });
  window.addEventListener('mousemove', (e) => {
    if (!dragging || e.buttons === 0) return;
    panX += e.clientX - lastX; panY += e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; fitted = false;
    applyTransform();
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  stage.addEventListener('dblclick', (e) => {
    if (!active() || performance.now() - lastTouch < TAP_CLICK_MS) return;   // a double tap is touchstart's: the browser's own dblclick after it undid it
    fitted ? setZoom(1 / devicePixelRatio, e.clientX, e.clientY) : fitToScreen();
  });
  // The stage also changes size when the slider panel is resized.
  new ResizeObserver(() => { if (fitted) fitToScreen(); }).observe(stage);

  return { fit: fitToScreen, isFitted: () => fitted };
}
