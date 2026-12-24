// Griglia (Trasforma, its first tool; 4.87, user: "TUTTE le composizioni di griglia possibili anche strambe ma che
// funzionano"): the composition guide drawn over the crop box (lib/cropui.js) all the time Trasforma is open. A guide is an
// SVG drawn in the box's own px (w × h, any aspect: the spiral, the 45° diagonals and the triangles follow the real shape, not
// a stretched square). ⟲ mirrors the asymmetric ones (spiral: 4 ways, triangles: 2). The choice is a viewing aid, not part
// of the edit (no undo step, not exported); it is remembered on this device (store fcf_grid / fcf_grid_turn).
import { store } from './util.js';
import { reduced } from './motion.js';

const PHI = (1 + Math.sqrt(5)) / 2;
const SPIRAL_STEPS = 9;   // spiral quarter turns: the 9th piece is ~1/76 of the box (0.618^9), under a few px on a phone
const RADIAL_STEP = 15;   // Radiale: a ray every 15° (0 / 45 / 90 strong): a choice
const SQUARES = 8;        // Quadretti: cells per short side (a choice)

/** Line / path builders: `m` strong (the main lines) or faint. */
const L = (x1, y1, x2, y2, m = true) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${m ? 'gm' : 'gf'}"/>`;
const at = (fs, w, h, m) => fs.map((f) => L(f * w, 0, f * w, h, m) + L(0, f * h, w, f * h, m)).join('');
/** From (x, y) along the direction (dx, dy) to the box's edge. */
function ray(x, y, dx, dy, w, h, m) {
  const t = Math.min(dx > 0 ? (w - x) / dx : dx < 0 ? -x / dx : Infinity, dy > 0 ? (h - y) / dy : dy < 0 ? -y / dy : Infinity);
  return L(x, y, x + dx * t, y + dy * t, m);
}
/** The foot of the perpendicular from (px, py) on the line (ax, ay)-(bx, by). */
function foot(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  return [ax + t * dx, ay + t * dy];
}

/** Golden spiral of any box: each step cuts 1/φ of the box's current width or height (left, top, right, bottom, inward; the
 * first cut across the long side) and draws a quarter ellipse across the piece cut off, so the arcs join (a golden box gives
 * the classic spiral of squares). */
function spiral(w, h) {
  let x = 0, y = 0, out = '', d = '';
  const first = w >= h ? 0 : 1;
  for (let i = 0; i < SPIRAL_STEPS; i++) {
    const side = (i + first) % 4, a = w / PHI, b = h / PHI;
    let x0, y0, x1, y1, rx, ry;
    if (side === 0) { x0 = x; y0 = y + h; x1 = x + a; y1 = y; rx = a; ry = h; out += L(x + a, y, x + a, y + h, false); x += a; w -= a; }
    else if (side === 1) { x0 = x; y0 = y; x1 = x + w; y1 = y + b; rx = w; ry = b; out += L(x, y + b, x + w, y + b, false); y += b; h -= b; }
    else if (side === 2) { x0 = x + w; y0 = y; x1 = x + w - a; y1 = y + h; rx = a; ry = h; out += L(x + w - a, y, x + w - a, y + h, false); w -= a; }
    else { x0 = x + w; y0 = y + h; x1 = x; y1 = y + h - b; rx = w; ry = b; out += L(x, y + h - b, x + w, y + h - b, false); h -= b; }
    d += `${i ? '' : `M${x0} ${y0}`}A${rx} ${ry} 0 0 1 ${x1} ${y1}`;   // clockwise (y down): each arc bulges to the outer edge
  }
  return out + `<path d="${d}" class="gm"/>`;
}

/** The guides: id, name, how many mirrored ways (`turns`), and `draw(w, h)` (SVG in px, upright: the mirror is applied outside). */
export const GRIDS = [
  { id: 'none', name: 'Nessuna', draw: () => '' },
  // thirds strong and ninths faint: the grid the app had before 4.87 (user 2026-12-08: the same over Raddrizza and Ritaglia)
  { id: 'thirds', name: 'Terzi', draw: (w, h) => at([1 / 9, 2 / 9, 4 / 9, 5 / 9, 7 / 9, 8 / 9], w, h, false) + at([1 / 3, 2 / 3], w, h) },
  { id: 'phi', name: 'Sezione aurea', draw: (w, h) => at([1 / PHI ** 2, 1 / PHI], w, h) },
  { id: 'spiral', name: 'Spirale aurea', turns: 4, draw: spiral },
  { id: 'half', name: 'Metà', draw: (w, h) => at([1 / 2], w, h) },
  { id: 'quarters', name: 'Quarti', draw: (w, h) => at([1 / 4, 3 / 4], w, h, false) + at([1 / 2], w, h) },
  { id: 'diag', name: 'Diagonali', draw: (w, h) => at([1 / 2], w, h, false) + L(0, 0, w, h) + L(w, 0, 0, h) },
  // the diagonal method (Edwin Westhoff): 45° from each corner, whatever the box's shape
  { id: 'diag45', name: 'Diagonali 45°', draw: (w, h) => ray(0, 0, 1, 1, w, h) + ray(w, 0, -1, 1, w, h) + ray(0, h, 1, -1, w, h) + ray(w, h, -1, -1, w, h) },
  // golden triangles: one diagonal and the perpendiculars to it from the other two corners
  { id: 'triangles', name: 'Triangoli', turns: 2, draw: (w, h) => L(0, h, w, 0) + L(0, 0, ...foot(0, 0, 0, h, w, 0)) + L(w, h, ...foot(w, h, 0, h, w, 0)) },
  // rabatment: the square of the short side swung in from each end
  { id: 'rabat', name: 'Rabatment', draw: (w, h) => (w >= h ? L(h, 0, h, h) + L(w - h, 0, w - h, h) : L(0, w, w, w) + L(0, h - w, w, h - w)) },
  // harmonic armature: the diagonals, each corner to the middle of the two far sides, the middle lines
  { id: 'armature', name: 'Armatura', draw: (w, h) => at([1 / 2], w, h, false) + L(0, 0, w, h) + L(w, 0, 0, h)
      + [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => L(x, y, w - x, h / 2, false) + L(x, y, w / 2, h - y, false)).join('') },
  { id: 'radial', name: 'Radiale', draw: (w, h) => Array.from({ length: 360 / RADIAL_STEP }, (_, k) => {
      const a = (k * RADIAL_STEP * Math.PI) / 180;
      return ray(w / 2, h / 2, Math.cos(a), Math.sin(a), w, h, (k * RADIAL_STEP) % 45 === 0);
    }).join('') },
  // one-point perspective: the vanishing point in the middle, rays to the corners and to sixths of each side
  { id: 'persp', name: 'Prospettiva', draw: (w, h) => [1, 2, 3, 4, 5].map((k) => [[k * w / 6, 0], [k * w / 6, h], [0, k * h / 6], [w, k * h / 6]]
      .map(([x, y]) => L(w / 2, h / 2, x, y, false)).join('')).join('') + [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => L(w / 2, h / 2, x, y)).join('') },
  { id: 'circles', name: 'Cerchi', draw: (w, h) => at([1 / 2], w, h, false) + [1, 2, 3, 4].map((k) => `<circle cx="${w / 2}" cy="${h / 2}" r="${(k * Math.min(w, h)) / 8}" class="${k === 4 ? 'gm' : 'gf'}"/>`).join('') },
  // a triangular grid (0°, 60°, 120°), a sixth of the height apart: repeating shapes, architecture
  { id: 'iso', name: 'Isometrica', draw: (w, h) => {
      const s = h / 6, t = s / Math.sin(Math.PI / 3), k = Math.tan(Math.PI / 3), out = [];
      for (let y = s; y < h; y += s) out.push(L(0, y, w, y, false));
      for (let x = -h / k; x < w; x += t) out.push(L(x, h, x + h / k, 0, false), L(x, 0, x + h / k, h, false));
      return out.join('');
    } },
  { id: 'squares', name: 'Quadretti', draw: (w, h) => {
      const s = Math.min(w, h) / SQUARES, out = [at([1 / 2], w, h)];
      for (let x = w / 2 % s; x < w; x += s) out.push(L(x, 0, x, h, false));
      for (let y = h / 2 % s; y < h; y += s) out.push(L(0, y, w, y, false));
      return out.join('');
    } },
];
const byId = (id) => GRIDS.find((g) => g.id === id) ?? GRIDS[1];

/** SVG content of the guide `id` in a w × h box, mirrored by `turn` (bit 0: left-right, bit 1: top-bottom). */
export function gridSVG(id, w, h, turn = 0) {
  const g = byId(id), t = turn % (g.turns ?? 1), sx = t & 1 ? -1 : 1, sy = t & 2 ? -1 : 1;
  return `<g transform="matrix(${sx} 0 0 ${sy} ${sx < 0 ? w : 0} ${sy < 0 ? h : 0})">${g.draw(w, h)}</g>`;
}

/** The Griglia block: the guide chips (each drawn as itself), ⟲ and the name; `onChange(id, turn)` on every choice. */
export function initGridUI(onChange) {
  const $ = (id) => document.getElementById(id);
  let id = byId(store.get('fcf_grid') ?? 'thirds').id, turn = +(store.get('fcf_grid_turn') ?? 0) || 0;
  const THUMB_W = 40, THUMB_H = 28;   // a chip's drawing, px: the crop formats' size (cropui.js CROP_SHAPE_PX)
  function show() {
    for (const b of $('gridFormats').children) {
      b.setAttribute('aria-checked', String(b.dataset.grid === id));
      b.querySelector('svg').innerHTML = gridSVG(b.dataset.grid, THUMB_W, THUMB_H, b.dataset.grid === id ? turn : 0);
    }
    $('gridOut').textContent = byId(id).name;
    $('gridTurn').disabled = !byId(id).turns;
    store.set('fcf_grid', id); store.set('fcf_grid_turn', String(turn));
    onChange(id, turn);
  }
  for (const g of GRIDS) {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    b.setAttribute('role', 'radio'); b.dataset.grid = g.id;
    b.innerHTML = `<svg viewBox="0 0 ${THUMB_W} ${THUMB_H}" width="${THUMB_W}" height="${THUMB_H}"></svg>${g.name}`;
    b.addEventListener('click', () => { if (id !== g.id) { id = g.id; turn = 0; } show(); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); });
    $('gridFormats').append(b);
  }
  $('gridTurn').addEventListener('click', () => { turn = (turn + 1) % (byId(id).turns ?? 1); show(); });
  show();
  return { name: () => byId(id).name, modified: () => id !== 'thirds' };
}
