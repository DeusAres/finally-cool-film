// Motion: the one place with the app's durations, curves and transitions. A screen says what comes, goes or turns into what; how it moves is here.
// - Web Animations, not JS frames: once started they run on the compositor, so a render that keeps the main thread busy does not stop them.
// - They move `translate`, `rotate`, `scale`, `opacity` (and `clip-path` in morph), never `transform`: that stays the element's own (a centring, the photo's
//   zoom) and the two add up. Nothing is laid out again; the sizes a motion needs are read once, before it starts.
// - Interruptible: a second call on an element that is moving starts from where it is on screen. The first promise then gives false.
// - Nothing is left behind: no inline style, no will-change; what is leaving takes no taps (class m-out), what is under it takes them at once.
// Checked by scripts/eval/areas/motion.cjs.

/** ms and curves (choices by eye, on what is usual for a phone: a change answered in 100-300 ms reads as one gesture). */
export const MOTION = {
  quick: 150,      // small things and whatever leaves: a chip, a message, a sheet closed (what the user is done with does not make them wait)
  standard: 220,   // a pane or a sheet comes in (was 200, 220 and 260 in three places)
  large: 300,      // something that crosses the screen: a thumbnail that becomes the photo, the picture that develops
  still: 120,      // "Riduci movimento": every motion is this cross-fade
  in: 'cubic-bezier(.2,.8,.2,1)',     // enter: most of the way at once, then settles (UI 2's curve since 4.25)
  out: 'cubic-bezier(.4,.2,.9,.6)',   // leave: off at once (a slow start reads as a tap not taken), faster as it goes
  mix: 'cubic-bezier(.4,0,.6,1)',     // one picture into another of the same thing: even, neither end is seen as a cut
};
const STAGGER = { items: 8, step: 20 };   // the first 8 one after the other, 140 ms in all; the rest with the eighth (a choice)
const NEAR = 0.96;                        // 'scale': the size it comes from / goes to: a hint of depth, not a zoom (a choice)
const SHORTEST = 0.4;                     // a motion turned back half way has less to go: as much less time, down to this share
const GLOW_MS = 1200;                     // a light to be found by the eye, not a transition: time to look there (was ui2.js's)
const BACKSTOP_MS = 1000;                 // a page in the background has no frames: a motion ends this long after it should have

const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
/** The user wants no movement ("Riduci movimento"), now. */
export const reduced = () => query.matches;

/** For the page's stylesheet: the same numbers for the CSS transitions, and what a leaving element does. */
export const MOTION_CSS = `
:root { --m-quick: ${MOTION.quick}ms; --m-standard: ${MOTION.standard}ms; --m-large: ${MOTION.large}ms; --m-in: ${MOTION.in}; --m-out: ${MOTION.out}; }
.m-out, .m-out * { pointer-events: none !important; }
.m-glow { position: absolute; inset: 0; background: rgb(232 163 61 / .16); }
`;

// ---------- one motion on one element ----------
const PROPS = ['translate', 'rotate', 'scale', 'opacity', 'clipPath'];
const WHOLE = 'inset(0% round 0px)';   // no clip, in a form that interpolates
const running = new WeakMap();         // element -> { anim, end(done) }
const held = new WeakSet();            // elements a finger holds: inline translate / opacity (hold)

const look = (el) => { const s = getComputedStyle(el); return Object.fromEntries(PROPS.map((p) => [p, s[p]])); };
/** The element back to its own style; where it was on screen, if something was moving or holding it (else null). */
function take(el) {
  const r = running.get(el);
  if (!r && !held.has(el)) return null;
  const at = look(el);
  if (held.delete(el)) { el.style.translate = ''; el.style.opacity = ''; }
  r?.end(false);
  return at;
}
/** `el` where a finger puts it, from now to the next motion. */
function hold(el, { y = 0, opacity = null }) {
  if (!held.has(el)) { take(el); held.add(el); }
  el.style.translate = `0px ${y}px`;
  if (opacity !== null) el.style.opacity = opacity;
}
const xy = (t) => (t === 'none' ? [0, 0] : [0, 1].map((i) => parseFloat(t.split(' ')[i]) || 0));
/** How far apart two looks are: px, or shares of opacity where neither moves. */
const apart = (a, b) => { const [p, q] = [xy(a.translate), xy(b.translate)]; return Math.hypot(p[0] - q[0], p[1] - q[1]) || Math.abs(a.opacity - b.opacity); };

/** From `from` to `to` ({ translate, rotate, scale, opacity, clipPath }; what is not named is the element's own), or from where it is if it is
 * moving. `leaving`: it stays there until the caller has hidden it. Gives true at its end, false if another motion took over. */
function play(el, from, to, { dur, easing, delay = 0, leaving = false, at = take(el) }) {
  const own = { translate: 'none', rotate: 'none', scale: 'none', opacity: getComputedStyle(el).opacity, clipPath: 'none' };
  const first = { ...own, ...from }, last = { ...own, ...to }, start = at ?? first;
  if (at) { dur *= Math.min(1, Math.max(SHORTEST, apart(at, last) / (apart(first, last) || 1))); delay = 0; }
  const a = {}, b = {};
  for (const p of PROPS) {
    if (start[p] === last[p]) continue;
    [a[p], b[p]] = p === 'clipPath' ? [start[p], last[p]].map((c) => (c === 'none' ? WHOLE : c)) : [start[p], last[p]];
  }
  if (leaving) el.classList.add('m-out');
  return new Promise((ok) => {
    const anim = el.animate([a, b], { duration: dur, easing, delay, fill: leaving ? 'both' : 'backwards' });
    const clear = () => { if (running.get(el) !== r) return; running.delete(el); anim.cancel(); el.classList.remove('m-out'); };
    const end = (done) => {
      clearTimeout(timer); ok(done);
      if (done && leaving) setTimeout(clear); else clear();   // later: after the caller's `then`, which hides it (else it would show again for a frame)
    };
    const r = { anim, end }, timer = setTimeout(() => end(true), dur + delay + BACKSTOP_MS);
    running.set(el, r);
    anim.onfinish = () => end(true);
  });
}

// ---------- the vocabulary ----------
/** Where `side` is: 'fade' in place, 'scale' a little smaller, else off by the element's own size, or by `by` px and faded (a nudge). */
function off(el, side, by) {
  if (reduced() || side === 'fade') return { opacity: 0 };
  if (side === 'scale') return { opacity: 0, scale: String(NEAR) };
  const [x, y] = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[side];
  return { translate: `${x * (by ?? el.offsetWidth)}px ${y * (by ?? el.offsetHeight)}px`, ...(by === undefined ? {} : { opacity: 0 }) };
}
const time = (dur) => (reduced() ? MOTION.still : dur);

/** `el`, already in the page and shown, comes in `from` a side; `after`: one it takes the place of while that is still leaving, from where that is. */
export function enter(el, { from = 'fade', dur = MOTION.standard, by, delay = 0, after = null } = {}) {
  return play(el, off(el, from, by), {}, { dur: time(dur), easing: MOTION.in, delay: reduced() ? 0 : delay, at: (after && take(after)) ?? take(el) });
}
/** `el` goes; hide or remove it when the promise gives true (`leave(el).then((gone) => { if (gone) el.remove(); })`): false is a change of mind. */
export function leave(el, { to = 'fade', dur = MOTION.quick, by, easing = to === 'fade' ? MOTION.in : MOTION.out } = {}) {   // (what only fades is gone early: two texts over each other read as neither)
  return play(el, {}, off(el, to, by), { dur: time(dur), easing, leaving: true });
}
/** The shared element: `to` grows out of `from`'s place (an element, or a rectangle kept from one that is gone), cropped to its shape;
 * `radius`: `from`'s corners, px. `back`: the other way, `from` shrinks into `to`'s place and is the caller's to hide, as in leave.
 * The one that moves turns about its centre (the default transform-origin). */
export function morph(from, to, { radius = 0, dur = MOTION.large, back = false } = {}) {
  const el = back ? from : to, small = back ? to : from;
  if (reduced()) return back ? leave(el) : enter(el);
  const s = small.getBoundingClientRect?.() ?? small, at = take(el), r = el.getBoundingClientRect();   // `el` measured in its own place
  if (!s.width || !s.height || !r.width || !r.height) return play(el, back ? {} : { opacity: 0 }, back ? { opacity: 0 } : {}, { dur: MOTION.quick, easing: MOTION.in, leaving: back, at });
  const k = Math.max(s.width / r.width, s.height / r.height), m = new DOMMatrix(getComputedStyle(el).transform);
  // the element's own transform is inside: its centre before it is where `scale` turns about
  const far = (a, len, b, blen, own) => { const c = b + blen / 2, o = c - own; return a + len / 2 - o - k * own; };
  const x = far(s.left, s.width, r.left, r.width, m.e), y = far(s.top, s.height, r.top, r.height, m.f);
  const cut = (len, blen) => `${Math.max(0, (1 - len / (k * blen)) * 50).toFixed(3)}%`, round = radius / (k * r.width / el.offsetWidth);
  const place = { translate: `${x}px ${y}px`, scale: String(k), clipPath: `inset(${cut(s.height, r.height)} ${cut(s.width, r.width)} round ${round}px)` };
  return back ? play(el, {}, place, { dur, easing: MOTION.in, leaving: true, at }) : play(el, place, {}, { dur, easing: MOTION.in, at });
}
/** `newEl` comes in as `oldEl` goes, both already in the page, one over the other. `dir` +1: the choice moved to the right, and the content
 * goes the way it moved (user, 4.25: "si vede che si sposta"), by `by` px; 0: a cross-fade. The promise is oldEl's, as leave's. */
export function swap(oldEl, newEl, dir = 0, { by = 0.3 * newEl.offsetWidth, dur = MOTION.standard } = {}) {
  const [from, to] = dir ? (dir > 0 ? ['left', 'right'] : ['right', 'left']) : ['fade', 'fade'];
  const way = { dur: time(dur), easing: MOTION.in };   // the same curve: they move as one
  play(newEl, off(newEl, from, by), {}, way);
  return play(oldEl, {}, off(oldEl, to, by), { ...way, leaving: true });
}
/** `fn(el, delay)` on each: enter(el, { from, delay }), one after the other. */
export function stagger(els, fn) {
  return Promise.all([...els].map((el, i) => fn(el, Math.min(i, STAGGER.items - 1) * STAGGER.step)));
}
/** `el` (at rest without a transform of its own) goes with something that was at `a` on screen and is now at `b` (rectangles of one shape):
 * the photo's layers when the zoom, the fit or the crop changes. From where it is seen: `a` is measured before the change, moving or not. */
export function flip(el, a, b, { dur = MOTION.standard } = {}) {
  const at = take(el), k = a.width / b.width, r = el.getBoundingClientRect();
  if (reduced() || !r.width || !(k > 0) || !isFinite(k)) return Promise.resolve(true);
  const by = (a, alen, b, blen, o, olen) => a + alen / 2 - (o + olen / 2) - k * (b + blen / 2 - (o + olen / 2));
  const x = by(a.left, a.width, b.left, b.width, r.left, r.width), y = by(a.top, a.height, b.top, b.height, r.top, r.height);
  if (Math.hypot(x, y) < 1 && Math.abs(k - 1) < 0.002) return Promise.resolve(true);   // nothing the eye sees
  return play(el, { translate: `${x}px ${y}px`, scale: String(k), ...(at && { opacity: at.opacity }) }, {}, { dur, easing: MOTION.in });   // (it may still be appearing)
}
/** `el`, whose content has just been turned by `quarters` (it is now `k` times as large as it was, its centre moved by `dx`, `dy` px), turns there
 * from how it was; turned again on its way, from the angle it is seen at. */
export function turn(el, quarters, { k = 1, dx = 0, dy = 0, dur = MOTION.standard } = {}) {
  const at = take(el) ?? { translate: 'none', rotate: 'none', scale: 'none' }, num = (v, none) => (v === 'none' ? none : parseFloat(v)), [x, y] = xy(at.translate);
  if (reduced()) return Promise.resolve(true);
  return play(el, { translate: `${x - dx}px ${y - dy}px`, rotate: `${num(at.rotate, 0) - 90 * quarters}deg`, scale: String(num(at.scale, 1) / k) }, {}, { dur, easing: MOTION.in });
}
/** `change()` lays `els` out anew, at once; each goes from where it was seen to its new place. Those out of `within`'s sight do not. */
export function reflow(els, within, change, { dur = MOTION.standard } = {}) {
  els = els.filter((el) => !held.has(el));   // a finger's own
  const was = els.map((el) => el.getBoundingClientRect());
  for (const el of els) take(el);
  change();
  if (reduced()) return;
  const w = within.getBoundingClientRect(), now = els.map((el) => el.getBoundingClientRect()), seen = (r) => r.right > w.left && r.left < w.right && r.bottom > w.top && r.top < w.bottom;
  els.forEach((el, i) => {
    const x = was[i].left - now[i].left, y = was[i].top - now[i].top;
    if ((Math.abs(x) >= 1 || Math.abs(y) >= 1) && (seen(was[i]) || seen(now[i]))) play(el, { translate: `${x}px ${y}px` }, {}, { dur, easing: MOTION.in });
  });
}
/** `el` (positioned) lights up and goes back: here is what was asked for. */
export function glow(el) {
  const i = Object.assign(document.createElement('i'), { className: 'm-glow' });
  el.append(i);
  leave(i, { dur: GLOW_MS }).then(() => i.remove());
}
/** No more motion on `el`: at rest now. */
export const settle = (el) => { take(el); };
export const moving = (el) => running.has(el);

// ---------- under a finger ----------
const PULL_PX = 70;         // a pull that ends past this closes: a clear one, not a slip (6.13's) …
const PROJECT_MS = 120;     // … counted where the finger was going, this much later: a flick closes from a few px, a pull taken back does not (a choice)
const SPEED_MS = 80;        // the speed is that of the last movements, in this time
const STEEP = 3;            // the steepest start of the settling curve, so a flick leaves the finger at the finger's speed
/** A curve that starts at `v` px/ms over `dist` px in the time it gives. */
function follow(v, dist, dur) {
  const slope = v * dur / dist;
  if (slope > STEEP) dur *= STEEP / slope;
  return { dur: Math.max(60, dur), easing: `cubic-bezier(.3,${Math.max(0, Math.min(STEEP, slope) * 0.3).toFixed(3)},.4,1)` };
}
/** `el` (a sheet at the bottom) follows a finger that pulls `handle` down, `veil` (what is dimmed behind) with it; let go, it closes
 * (`onClose()`, once `el` is on its way out; `gone()` when it is out) or goes back, from there and at the finger's speed. */
export function pullDown(el, handle, { veil = null, onClose, gone, when = () => true }) {
  let y0 = null, base = 0, high = 1, trail = [];
  handle.addEventListener('pointerdown', (e) => {
    if (y0 !== null || !when(e) || el.classList.contains('m-out')) return;
    handle.setPointerCapture(e.pointerId);
    high = el.offsetHeight; base = xy(getComputedStyle(el).translate)[1];   // caught while it was still coming in
    y0 = e.clientY; trail = [[e.timeStamp, e.clientY]];
  });
  handle.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    trail.push([e.timeStamp, e.clientY]); while (trail.length > 2 && e.timeStamp - trail[0][0] > SPEED_MS) trail.shift();
    const y = Math.max(0, base + e.clientY - y0);
    if (!y && !held.has(el) && !running.has(el)) return;
    hold(el, { y }); if (veil) hold(veil, { opacity: 1 - Math.min(1, y / high) });
  });
  for (const ev of ['pointerup', 'pointercancel']) handle.addEventListener(ev, (e) => {
    if (y0 === null) return;
    const y = Math.max(0, base + e.clientY - y0), [t, yt] = trail[0], v = (e.clientY - yt) / Math.max(1, e.timeStamp - t);
    y0 = null;
    if (!held.has(el)) return;   // a tap
    const shut = ev === 'pointerup' && y + v * PROJECT_MS > PULL_PX, still = reduced();
    if (!shut && still) { settle(el); if (veil) settle(veil); return; }
    if (!shut) {
      const { dur, easing } = follow(-v, y || 1, MOTION.standard);
      play(el, {}, {}, { dur, easing }); if (veil) play(veil, {}, {}, { dur, easing });
      return;
    }
    onClose();
    const { dur, easing } = follow(v, Math.max(1, high - y), MOTION.standard);
    if (veil) play(veil, {}, { opacity: 0 }, { dur, easing, leaving: true });
    (still ? leave(el) : play(el, {}, { translate: `0px ${high}px` }, { dur, easing, leaving: true })).then((done) => { if (done) gone(); });
  });
}
