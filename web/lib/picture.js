// The picture on screen when it becomes another one: developed, turned, another photo, another film. What was seen stays a moment as a copy (one
// canvas over the photo's layers) and fades out over the new one, so nothing is rendered for it and the engine's time does not show as a
// jump. The new picture is on the canvases at once: the checks, an export, the loupe read what they always did.
import { MOTION, enter, leave, morph, settle, turn } from './motion.js';

const COPY_PX = 1200;     // the copy's long side at most: 5 MB for the time of a fade, and a third of a second hides what an iPhone's 1500 px would add (a choice)
const HOLD_MS = 4000;     // a new picture that takes longer than this (a slow render) is waited for no more: the undeveloped one shows, as it did

/** `wrap`: the box of the photo's layers; `parts()`: { rect: the image on the page (viewport.js), scale: screen px per canvas px, mat: { w, h, colour }
 * or null, layers: the canvases on, bottom first }, all centred on the image. */
export function initPicture({ stage, wrap, parts }) {
  const cv = Object.assign(document.createElement('canvas'), { id: 'was', width: 0, height: 0 });
  cv.hidden = true;
  wrap.append(cv);   // in it: it glides with the photo (viewport.js movers)
  document.head.insertAdjacentHTML('beforeend', '<style>#was { position: absolute; pointer-events: none; } #stage.waiting #wrap > :not(#was) { opacity: 0; }</style>');
  let box = null, key = '', timer = 0, turning = null;   // box: the copy's place in the stage; key: the view it lies on (once it is on its way out)
  const up = () => !cv.hidden, waiting = () => stage.classList.contains('waiting');
  const viewKey = () => { const { rect: r } = parts(); return [r.left, r.top, r.width].map(Math.round).join(); };

  function drop() {
    clearTimeout(timer); settle(cv); turning = null; box = null; key = '';
    cv.hidden = true; cv.width = cv.height = 0;   // its memory now, not at the next collection (iOS)
    stage.classList.remove('waiting');
  }
  /** The photo with its frame and mat as laid out now, in the stage's px. */
  function place({ rect: r, scale, mat, layers }) {
    const s = stage.getBoundingClientRect(), w = Math.max(mat?.w ?? 0, ...layers.map((l) => l.width)) * scale, h = Math.max(mat?.h ?? 0, ...layers.map((l) => l.height)) * scale;
    return { x: r.left - s.left + (r.width - w) / 2, y: r.top - s.top + (r.height - h) / 2, w, h };
  }
  function canvas(b) {
    const k = Math.min(devicePixelRatio, COPY_PX / Math.max(b.w, b.h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
    const g = c.getContext('2d', { colorSpace: 'display-p3' });   // the preview's (app.js ctx)
    g.scale(c.width / b.w, c.height / b.h); g.translate(-b.x, -b.y);
    return g;
  }
  function paint(g, b) {
    cv.width = g.canvas.width; cv.height = g.canvas.height;
    cv.getContext('2d', { colorSpace: 'display-p3' }).drawImage(g.canvas, 0, 0);
    box = b;
    Object.assign(cv.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  }
  const show = (g, b) => { settle(cv); paint(g, b); cv.hidden = false; };

  const pic = {
    /** What is on screen now is kept over the photo, while it changes under it. */
    keep() {
      if (waiting()) return;   // the copy is what is on screen
      clearTimeout(timer);
      const p = parts(), b = place(p), old = up() ? { b: box, a: +getComputedStyle(cv).opacity } : null;
      if (!(b.w > 0 && b.h > 0)) return;
      // one still fading is part of what is seen
      const x = Math.min(b.x, old?.b.x ?? b.x), y = Math.min(b.y, old?.b.y ?? b.y);
      const all = { x, y, w: Math.max(b.x + b.w, old ? old.b.x + old.b.w : 0) - x, h: Math.max(b.y + b.h, old ? old.b.y + old.b.h : 0) - y }, g = canvas(all);
      if (p.mat) { g.fillStyle = p.mat.colour; g.fillRect(b.x, b.y, b.w, b.h); }
      for (const l of p.layers) { const w = l.width * p.scale, h = l.height * p.scale; g.drawImage(l, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h); }
      if (old) { g.globalAlpha = old.a; g.drawImage(cv, old.b.x, old.b.y, old.b.w, old.b.h); }
      key = ''; show(g, all);
    },
    /** The new picture is there: the copy fades out over it. */
    async dissolve(dur) {
      if (!up()) return;
      clearTimeout(timer);
      if (turning) { const t = turning; await t; if (turning !== t) return; turning = null; }   // a turn is seen to its end
      stage.classList.remove('waiting'); key = viewKey();
      if (await leave(cv, { dur, easing: MOTION.mix })) drop();
    },
    /** The new picture is not ready to be seen: the copy stands in for it until dissolve(). */
    wait() {
      if (!up()) return;
      stage.classList.add('waiting'); clearTimeout(timer); timer = setTimeout(drop, HOLD_MS);
    },
    waiting,
    /** The photo under the copy has been turned by `q` quarters: the copy turns to its new place, and waits there. */
    turned(q) {
      if (!up()) return;
      const b = place(parts()), g = canvas(b), odd = q % 2 !== 0, was = box;
      g.translate(b.x + b.w / 2, b.y + b.h / 2); g.rotate(q * Math.PI / 2);
      const [w, h] = odd ? [b.h, b.w] : [b.w, b.h];   // the new place, in the copy's own axes
      g.drawImage(cv, -w / 2, -h / 2, w, h);
      paint(g, b); pic.wait();
      turning = turn(cv, q, { k: w / was.w, dx: b.x + b.w / 2 - was.x - was.w / 2, dy: b.y + b.h / 2 - was.y - was.h / 2 });
    },
    /** `img` (a thumbnail at rectangle `from`) grows into the photo it is of: where that one will lie, about (`fit`: its place on the page). */
    grow(img, from, fit) {
      drop();
      const s = stage.getBoundingClientRect(), b = { x: fit.left - s.left, y: fit.top - s.top, w: fit.width, h: fit.height }, g = canvas(b);
      g.drawImage(img, b.x, b.y, b.w, b.h);
      show(g, b); pic.wait(); turning = morph(from, cv);
    },
    /** The photo goes into rectangle `to`, over everything. */
    async shrink(to) {
      drop(); settle(wrap); pic.keep();
      if (!up()) return;
      cv.style.zIndex = 21;   // over the Libreria (library.js: 20)
      await morph(cv, to, { back: true });
      cv.style.zIndex = ''; drop();
    },
    /** The first photo: nothing to fade from. */
    appear: () => enter(wrap, { from: 'scale' }),
    /** The view moved (a zoom, a pan, a fit): a copy that no longer lies on the photo goes. */
    moved() { if (key && key !== viewKey()) drop(); },
    /** A slider moves, the render failed: the photo as it is, now. */
    drop: () => { if (up()) drop(); },
  };
  return pic;
}
