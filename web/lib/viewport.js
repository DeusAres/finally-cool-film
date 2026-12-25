// Zoom & pan of the preview (CSS transform; the canvas stays centred in the stage): wheel, mouse drag, touch drag and pinch,
// double tap / double click between fit and 100 % (one image pixel per device pixel). From app.js (4.45).
// `layers`: the canvas and the overlays moved with it; `label`: the zoom percentage; `margins()`: the frame + mat around the
// image (a fit includes them); `active()`: a photo is open; `onChange()`: after every move (the crop box follows it);
// `keepFree()`: px a fit leaves under the image (the crop is edited: its bottom handles must not lie under the panel; 4.86, user: "devono
// essere sempre disponibili le prese").
// `still()`: one finger does not move the image now (it holds the original, UI 2).
// `movers`: what glides when a tap changes the view (a double tap, Adatta, another tool's fit; motion.js flip): boxes at rest around the
// layers and what lies on them. The transform is the final one at once, only the picture is still on its way: `rect()` is where it will be.
// Under a finger, a wheel or a window that changes size nothing glides; a finger that takes the photo mid-way takes it where it is.
import { flip, moving, settle } from './motion.js';

const MIN_ZOOM = 0.05, MAX_ZOOM = 6;
export const PAD_X = 7, PAD_Y = 4;       // px around a fitted photo (drawings E3, user 2026-12-24)
export const TOUCH_SLOP_PX = 8;   // a finger that moves less is still: a tap or a hold, not a pan (a choice, as iOS's ~10 pt)
const TAP_CLICK_MS = 700;         // the mouse events a browser makes up after a tap come within this (a choice: ~300 ms in Chromium)

export function initViewport({ stage, view, layers, label, margins, active, onChange, keepFree = () => 0, still = () => false, movers = [] }) {
  let zoom = 1, panX = 0, panY = 0, fitted = true;

  function applyTransform() {
    for (const l of layers) l.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    stage.classList.toggle('zoomed', active() && !fitted);   // UI 2 offers Adatta only then
    onChange();
    label.textContent = active() ? `${Math.round(zoom * devicePixelRatio * 100)}%` : '';
  }

  /** The image on the page (client px) as it is laid out, not as it is seen on its way there. */
  function rect() {
    const r = stage.getBoundingClientRect(), w = view.width * zoom, h = view.height * zoom;
    return new DOMRect(r.left + r.width / 2 + panX - w / 2, r.top + r.height / 2 + panY - h / 2, w, h);
  }
  const glide = (a, b) => { for (const el of movers) flip(el, a, b); };
  /** `change` the view; with `on`, or on its way already, the photo glides there. */
  function gliding(on, change) {
    const a = on || moving(movers[0]) ? view.getBoundingClientRect() : null;
    change();
    if (a?.width) glide(a, rect());
  }
  /** The photo stays where it is seen now, mid-way or not. */
  function catchIt() {
    if (!moving(movers[0])) return;
    const v = view.getBoundingClientRect(), r = stage.getBoundingClientRect();
    movers.forEach(settle);
    zoom = v.width / view.width; panX = v.left + v.width / 2 - r.left - r.width / 2; panY = v.top + v.height / 2 - r.top - r.height / 2;
  }

  /** The whole photo in sight; `change()`: gives the stage another room first, and the photo goes from where it was in the old one. */
  const fitToScreen = ({ smooth = false, change = null } = {}) => { if (active()) gliding(smooth, () => { change?.(); fit(); }); else change?.(); };
  function fit() {
    stage.classList.remove('zoomed');
    const r = stage.getBoundingClientRect(), m = margins(), side = m.film ? 0 : PAD_X;   // a film's frame goes to the edges (drawing E6)
    const fw = view.width + 2 * m.mx, fh = view.height + 2 * m.my;   // the image with its film frame
    const free = keepFree();
    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((r.width - side * 2) / fw, (r.height - free - PAD_Y * 2) / fh)));
    panX = 0; panY = -free / 2;   // the canvas is centred in the stage: panY moves it from there
    fitted = true;
    applyTransform();
  }

  const toFull = (x, y) => gliding(true, () => setZoom(1 / devicePixelRatio, x, y));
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

  stage.addEventListener('wheel', (e) => { if (!active()) return; e.preventDefault(); catchIt(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });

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
      if (now - lastTap < 300) { fitted ? toFull(lastX, lastY) : fitToScreen({ smooth: true }); lastTap = 0; }
      else lastTap = now;
    } else if (e.touches.length === 2) {
      dragging = false; catchIt(); pinchDist = dist(e.touches[0], e.touches[1]); pinchZoom = zoom;
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!active()) return;
    if (e.touches.length === 1 && dragging) {
      e.preventDefault();
      const t = e.touches[0];
      if (still() || (!panning && Math.hypot(t.clientX - lastX, t.clientY - lastY) < TOUCH_SLOP_PX)) return;
      if (!panning) { catchIt(); panning = true; lastX = t.clientX; lastY = t.clientY; }   // from here: no jump by the slop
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
    catchIt(); panX += e.clientX - lastX; panY += e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; fitted = false;
    applyTransform();
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  stage.addEventListener('dblclick', (e) => {
    if (!active() || performance.now() - lastTouch < TAP_CLICK_MS) return;   // a double tap is touchstart's: the browser's own dblclick after it undid it
    fitted ? toFull(e.clientX, e.clientY) : fitToScreen({ smooth: true });
  });
  // The stage also changes size when the slider panel is resized.
  new ResizeObserver(() => { if (fitted) fitToScreen(); }).observe(stage);

  return { fit: fitToScreen, isFitted: () => fitted, rect, glide, rest: () => movers.forEach(settle) };
}
