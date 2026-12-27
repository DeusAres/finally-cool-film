// Ritaglia (Trasforma): the crop box over the preview, its formats and lock (from app.js, 4.45).
// While the crop is edited (classic UI: the Trasforma tab; UI 2: its Raddrizza and Ritaglia tools) the whole turned frame renders and #cropUI lies on the canvas: the crop box
// (the Griglia guide, lib/grids.js), the cut-away part darkened, not removed (user). A corner resizes it (the opposite corner stays put), an edge
// handle one side (4.86, user: "oltre che negli angoli ... anche quelli laterali"), the box drags. A format (Libero, Originale, the usual print / screen ratios, user) or the lock (the box's own ratio) keeps its
// proportions; ⟲ turns the format (portrait <-> landscape). Moving it only moves the box (no render); leaving the editing renders
// the crop as the output frame (lib/tilt.js). Raddrizza turns about the whole frame's centre and the crop is a window of the
// turned frame, so a tilt over a cropped preview brings in what lies outside the crop. The grid is there all the time
// Trasforma is open (user 2026-12-08, was only while Raddrizza's dial moved): over the crop box while editing, over the
// cropped frame otherwise (guide), the guide chosen in Griglia (4.87; until then always the thirds + ninths). Azzera impostazioni and a new photo: where it starts from (phonelens.js), its ⟲ the whole frame, Libero; a quarter turn turns
// the box with the photo (app.js rotate). The crop is in fractions of the turned frame.
import { FULL } from './tilt.js';
import { gridSVG } from './grids.js';
import { reduced } from './motion.js';

const CROP_MIN_PX = 48;   // the smallest box side on screen (CSS px): two corner marks (15 px in) and an edge mark (18 px) fit (a choice)
// Libero, Originale (the frame's ratio), then [short, long] sides, shown short:long in portrait and long:short in landscape
// (the usual prints and screens: a choice)
const CROP_FORMATS = ['free', 'orig', [1, 1], [4, 5], [3, 4], [2, 3], [9, 16]];
const CROP_SHAPE_PX = 30;   // a format button's shape, its long side
const clamp01 = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** `c` resized from handle `h` by (dx, dy) (fractions of the frame): a corner ('nw' | 'ne' | 'sw' | 'se') keeps the opposite
 * corner fixed, an edge ('n' | 's' | 'w' | 'e') the opposite edge, the other axis keeping its span (a locked box: following the
 * pulled side, about the box's centre on that axis). In frame-height units (x × A, A = the frame's aspect) so that a locked
 * box keeps its shape on screen. `min`: the smallest side. */
export function resizedCrop(c, h, dx, dy, A, min, locked) {
  const west = h.includes('w'), north = h.includes('n'), sx = west || h.includes('e'), sy = north || h.includes('s');
  const cx = (c.x + c.w / 2) * A, cy = c.y + c.h / 2;
  const ax = west ? (c.x + c.w) * A : c.x * A, ay = north ? c.y + c.h : c.y;    // the fixed side (an axis the handle moves)
  // room up to the frame's edge: from the fixed side, or both ways about the centre (an axis the handle does not move)
  const roomW = sx ? (west ? ax : A - ax) : 2 * Math.min(cx, A - cx), roomH = sy ? (north ? ay : 1 - ay) : 2 * Math.min(cy, 1 - cy);
  let w = sx ? Math.min(roomW, Math.max(min, (west ? -1 : 1) * dx * A + c.w * A)) : c.w * A;
  let hh = sy ? Math.min(roomH, Math.max(min, (north ? -1 : 1) * dy + c.h)) : c.h;
  if (locked) {
    const r = (c.w * A) / c.h;
    if (!sy || (sx && w / hh > r)) hh = w / r; else w = hh * r;                   // the pulled side (a corner: the larger pull)
    const k = Math.min(1, roomW / w, roomH / hh);                                 // then back inside the frame
    w *= k; hh *= k;
  }
  const x = sx ? (west ? ax - w : ax) : cx - w / 2, y = sy ? (north ? ay - hh : ay) : cy - hh / 2;
  return { x: x / A, y, w: w / A, h: hh };
}
/** `c` re-fitted to the ratio `r` (W / H in px) in a frame of aspect A: as large as the frame allows, centred where it was. */
export function fitCrop(c, r, A) {
  const cx = (c.x + c.w / 2) * A, cy = c.y + c.h / 2;   // frame-height units, as resizedCrop
  const h = Math.min(1, A / r), w = h * r;
  return { x: clamp01(cx - w / 2, 0, A - w) / A, y: clamp01(cy - h / 2, 0, 1 - h), w: w / A, h };
}

/** The crop UI. `stage`: the preview's; `rect()`: where the image lies on the page (viewport.js); `active()`: a photo is open; `aspect()`: the turned frame's
 * W / H (Raddrizza keeps it); `onEdit()`: the tab opened / left (the output frame changes: render); `onMove()`: the box moved
 * (the histogram follows it). */
export function initCropUI({ stage, rect, active, aspect, onEdit, onMove }) {
  const $ = (id) => document.getElementById(id);
  let crop = FULL, editing = false, guiding = false, format = 'free', portrait = false;
  let grid = 'thirds', gridTurn = 0;   // the Griglia guide (grids.js), drawn in the box's px   // format: 'free' | 'orig' | 'lock' | [short, long]
  const locked = () => format !== 'free';
  const frameAspect = () => (active() ? aspect() : 1);   // no photo: shapes only
  const formatName = (f) => (f === 'free' ? 'Libero' : f === 'orig' ? 'Originale' : portrait ? `${f[0]}:${f[1]}` : `${f[1]}:${f[0]}`);

  function place() {
    const ui = $('cropUI'), on = (editing || guiding) && active(), c = editing ? crop : FULL;
    ui.hidden = !on;
    $('cropBox').classList.toggle('guide', !editing);   // the grid only: no handles, no darkening, no drag
    if (!on) return;
    const s = stage.getBoundingClientRect(), v = rect();
    Object.assign(ui.style, { left: `${v.left - s.left}px`, top: `${v.top - s.top}px`, width: `${v.width}px`, height: `${v.height}px` });
    Object.assign($('cropBox').style, { left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` });
    $('cropGrid').innerHTML = gridSVG(grid, c.w * v.width, c.h * v.height, gridTurn);
  }
  /** Crop editing on (`on`) or off: the whole frame with the box over it, or the crop rendered as the frame. */
  function setEditing(on) {
    if (on === editing) return;
    editing = on;
    place();
    if (active()) onEdit();   // the output frame changes size: render resizes the canvas (sizeView)
  }
  $('cropBox').addEventListener('pointerdown', (e) => {
    if (!active() || !e.isPrimary) return;   // a second finger is a pinch (viewport.js), not a second drag
    e.preventDefault(); e.stopPropagation();
    const box = e.currentTarget, h = e.target.dataset.h, v = rect(), start = { ...crop }, x0 = e.clientX, y0 = e.clientY;
    box.setPointerCapture(e.pointerId);
    const move = (m) => {
      const dx = (m.clientX - x0) / v.width, dy = (m.clientY - y0) / v.height;
      crop = h ? resizedCrop(start, h, dx, dy, v.width / v.height, CROP_MIN_PX / v.height, locked())
        : { ...start, x: clamp01(start.x + dx, 0, 1 - start.w), y: clamp01(start.y + dy, 0, 1 - start.h) };
      place();
      onMove();
    };
    const end = () => {
      box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', end); box.removeEventListener('pointercancel', end);
      window.removeEventListener('touchstart', pinch, true);
    };
    // a second finger down (on the box or off it): a pinch zoom, the box goes back to where the drag found it
    const pinch = (t) => { if (t.touches.length > 1) { crop = start; place(); onMove(); end(); } };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    window.addEventListener('touchstart', pinch, true);
  });
  /** W / H of the format `f` in the current orientation (null: free). */
  function formatRatio(f) {
    if (f === 'free') return null;
    if (f === 'lock') return (crop.w * frameAspect()) / crop.h;
    const r = f === 'orig' ? Math.min(frameAspect(), 1 / frameAspect()) : f[0] / f[1];   // short / long
    return portrait ? r : 1 / r;
  }
  /** A format's button: its shape (CROP_SHAPE_PX on the long side, in the current orientation; Libero a dashed square) and name. */
  function drawFormat(b, g, chosen) {
    const r = g === 'free' ? 1 : formatRatio(g) ?? 1, s = CROP_SHAPE_PX;
    b.setAttribute('aria-checked', String(String(g) === String(chosen))   /* by value: a kept state's format is a copy */);
    b.innerHTML = `<i style="width:${Math.round(r >= 1 ? s : s * r)}px;height:${Math.round(r >= 1 ? s / r : s)}px"></i>${formatName(g)}`;
  }
  /** The chips, the lock and the label show the format. */
  function showFormat() {
    for (const b of document.querySelectorAll('[data-crop-format]')) drawFormat(b, CROP_FORMATS[+b.dataset.cropFormat], format);
    $('cropLock').setAttribute('aria-pressed', String(locked()));
    $('cropOut').textContent = format === 'lock' ? 'Bloccato' : formatName(format);
    $('cropTurn').disabled = Array.isArray(format) && format[0] === format[1];   // a square has nothing to turn
  }
  /** Choose a format (`f` as in CROP_FORMATS, or 'lock'): the box takes its ratio (in the box's own orientation). */
  function setFormat(f) {
    format = f;
    if (active()) portrait = crop.h > crop.w * frameAspect();
    if (active() && f !== 'free' && f !== 'lock') crop = fitCrop(crop, formatRatio(f), frameAspect());
    showFormat();
    place();
    onMove();
  }
  CROP_FORMATS.forEach((f, i) => {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    b.setAttribute('role', 'radio'); b.dataset.cropFormat = i;
    b.addEventListener('click', () => { setFormat(f); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); });
    $('cropFormats').append(b);
  });
  $('cropLock').addEventListener('click', () => setFormat(locked() ? 'free' : 'lock'));
  $('cropTurn').addEventListener('click', () => {   // the box's proportions turned (portrait <-> landscape) about its centre
    if (!active()) return;
    crop = fitCrop(crop, crop.h / (crop.w * frameAspect()), frameAspect());
    setFormat(format);
  });
  const whole = () => { crop = FULL; setFormat('free'); };
  $('cropReset').addEventListener('click', whole);
  $('cropLabel').addEventListener('dblclick', whole);   // as Raddrizza's label: back to the start
  showFormat();   // Libero (no onMove: app.js builds this before its histogram)

  return {
    crop: () => crop, editing: () => editing, open: () => editing || guiding, setEditing, place,
    /** The Griglia guide (grids.js id, mirror). */
    setGrid(id, turn) { grid = id; gridTurn = turn; place(); },
    /** Trasforma open (`on`): the grid over the shown frame also when the crop is not edited. */
    guide(on) { guiding = on; place(); },
    /** Turn the box and its format's name with the photo (a quarter turn, tilt.js turnCrop). */
    turn: (f) => { crop = f(crop); portrait = !portrait; showFormat(); },
    /** UI 2's undo / redo: the box, its format and orientation. */
    state: () => ({ crop: { ...crop }, cropFormat: format, cropPortrait: portrait }),
    restore(st) { crop = { ...st.crop }; portrait = st.cropPortrait; format = st.cropFormat; showFormat(); place(); onMove(); },
  };
}
