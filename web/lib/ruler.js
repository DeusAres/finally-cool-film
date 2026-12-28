// The dials of the app: a wheel seen from its edge (user, 2026-12-25: "come una rotella da slidare a destra a sinistra", "finto 3d"), its ticks
// under a fixed needle: Raddrizza (first, as in iPhone Photos), Bordo, Spessore, and on the phone every slider of the panel (ui2.js wire).
// The ticks between the home value and the one in hand are in the accent colour. Drag (touch / mouse / pen; let go moving, it runs on a little),
// wheel or trackpad, arrow keys (a step, Shift 1), PageUp / PageDown (a numbered tick), Home / End; a drag snaps to `home` within `snap`; a
// double tap / double click goes back to it.
// The value lives in an <input type=range> (`input`): every change is written there and announced with an 'input' event, so the
// app (and scripts/eval/render.cjs) treat it like any other slider; setting input.value from outside + 'input' (or sync()) turns the dial.
import { num, signed } from './util.js';
import { reduced } from './motion.js';

const PX_PER_DEG = 20,   // (Raddrizza: 10 until 7.3; a photo is straightened by a degree or two, and 30 px of finger were 2.6)
   BIG = 5, SNAP = 0.5;
const COAST_MS = 130;      // let go moving, the speed falls by e in this long: a flick goes on for about a third of a second (a choice)
const COAST_FROM = 0.15;   // px per ms: slower than this it stays where the finger left it (a choice)
const SETTLE_MS = 45;      // and it comes to rest on the value, or turns to one set from outside, this fast (a time constant, a choice)
const fmtDeg = (v) => (v === 0 ? '0°' : `${signed(v, 1)}°`);
const NICE = [1, 2, 5, 10, 20, 50, 100];
/** px, ticks and numbers of a wheel for a slider of `n` steps of `step`, as opts of tiltRuler. The px a step are choices: a finger feels each of a few
 * steps, and a long scale is about two turns of the hand; `named`: each step has a word of its own ("molto basso" is 70 px). A number every 44 px or more, a tick every 7. */
export function wheelOf(n, step, named = false) {
  const px = named ? 88 : n <= 20 ? 24 : n <= 45 ? 11 : n <= 70 ? 9 : 4.5;
  const big = NICE.find((k) => k * px >= 44), tick = NICE.find((k) => k * px >= 7 && big % k === 0) ?? big;
  return { px: px / step, tick: tick * step, big: big * step, snap: named || n <= 20 ? 0 : step };
}
// the page's tone changed (skin.js): the dials there read their colours again
addEventListener('fcf-tone', () => document.querySelectorAll('.dial').forEach((el) => el.dispatchEvent(new Event('tone'))));

/** `el`: the dial element (gets the class, `canvas` or one of its own, the needle); `input`: the range input (min, max, step); `out`: where the value is
 * written, if anywhere; `onDrag(active)`: moved by hand, until it is at rest.
 * Units (defaults: Raddrizza's degrees): `fmt(v)` the output, `tickLabel(d)` a big tick's number (or a name, on two lines at a \n), `tick` the small ticks' spacing,
 * `big` the big (numbered) ticks' spacing, `px` px per unit, `snap` the drag's snap distance to `home` (default 0), `origin` a value with a
 * numbered tick, `from` the value the coloured ticks count from (`home`), `step` if not the input's. `onReset`: what a double tap does; `coasts`: let go moving, it runs on. */
export function tiltRuler(el, input, out, { onDrag = () => {}, fmt = fmtDeg, tickLabel = num, tick = 1, big = BIG, px = PX_PER_DEG, snap: snapTo = SNAP, home = 0, origin = 0, from = home,
  step = +input.step || 0.1, onReset = null, coasts = true, canvas = document.createElement('canvas') } = {}) {
  const min = +input.min, max = +input.max, g = canvas.getContext('2d');
  el.classList.add('dial'); el.prepend(canvas);
  if (!el.querySelector('.needle')) el.append(Object.assign(document.createElement('span'), { className: 'needle' }));
  let C = null;   // the page's colours, read again when its tone changes (skin.js)
  const colours = () => { const css = getComputedStyle(el), of = (n) => css.getPropertyValue(n).trim(); return { fg: of('--fg'), muted: of('--soft'), accent: of('--accent'), font: css.fontFamily }; };
  el.addEventListener('tone', () => { C = null; draw(); });
  let value = +input.value || 0, pos = value;   // pos: what is under the needle now, between two steps or on its way to the value

  function draw() {
    const w = el.clientWidth, h = el.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    C ??= colours();
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // the wheel: what is `u` px along its rim is at the angle u / R, seen from the front
    const cx = w / 2, R = w / 2, base = h - 6, lo = Math.min(from, value), hi = Math.max(from, value), reach = R * 1.45 / px;   // 1.45 rad: the last ticks before the rim turns away
    const first = Math.ceil((Math.max(min, pos - reach) - origin) / tick - 1e-6), last = Math.floor((Math.min(max, pos + reach) - origin) / tick + 1e-6), every = Math.round(big / tick);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `500 12px ${C.font}`;
    for (let k = first; k <= last; k++) {
      const d = +(origin + k * tick).toFixed(6), isBig = k % every === 0, on = Math.abs(d - from) > 1e-6 && d >= lo - 1e-6 && d <= hi + 1e-6, isHome = Math.abs(d - home) < 1e-6;
      const a = (d - pos) * px / R, x = cx + R * Math.sin(a), face = Math.cos(a), len = isBig || isHome ? 14 : 8;
      g.strokeStyle = on ? C.accent : isBig || isHome ? C.fg : C.muted;
      g.globalAlpha = (isBig || on || isHome ? 0.95 : 0.7) * face;
      g.lineWidth = (isHome ? 2.5 : isBig ? 1.5 : 1.2) * (0.4 + 0.6 * face);
      g.beginPath(); g.moveTo(x, base); g.lineTo(x, base - len); g.stroke();
      if (!isBig) continue;
      g.fillStyle = on ? C.accent : C.muted;
      g.globalAlpha = Math.min(1, Math.max(0, (Math.abs(x - cx) - 8) / 16)) * face * face;   // no number under the needle
      g.save(); g.translate(x, base - len - 6); g.scale(face, 1); const words = tickLabel(d).split('\n').reverse(); words.forEach((t, i) => g.fillText(t, 0, words.length > 1 ? 3 - 11 * i : 0)); g.restore();   // (two lines closer to the tick: the rim is 46 px high)
    }
    g.globalAlpha = 1;
  }

  // ---------- on its own: running on after the finger, coming to rest on the value ----------
  let raf = 0, held = false;   // held: onDrag(true) has been said
  const hold = (is) => { if (is !== held) { if (!is) tell(); held = is; el.classList.toggle('drag', is); onDrag(is); } };
  function run(step) {
    cancelAnimationFrame(raf); let last = 0;
    const frame = (t) => { if (!el.isConnected) return; const dt = last ? Math.min(50, t - last) : 16; last = t; if (step(dt)) raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
  }
  function settle() {
    if (reduced()) { cancelAnimationFrame(raf); pos = value; draw(); return; }
    run((dt) => { pos += (value - pos) * (1 - Math.exp(-dt / SETTLE_MS)); const on = Math.abs(value - pos) * px > 0.3; if (!on) pos = value; draw(); return on; });
  }
  function coast(v) {   // v: px per ms, of the finger
    run((dt) => {
      pos = Math.min(max, Math.max(min, pos - v * dt / px)); v *= Math.exp(-dt / COAST_MS); set(pos, false, true);
      const on = Math.abs(v) > 0.03 && pos > min && pos < max;
      if (on) draw(); else rest();
      return on;
    });
    addEventListener('pointerdown', rest, { capture: true });
  }
  /** It stops running on: by itself, or because a finger touches anything (an undo, another photo: the value is said and done before). */
  function rest(e) { removeEventListener('pointerdown', rest, { capture: true }); if (e && el.contains(e.target)) return; hold(false); settle(); }   // (caught by the finger: it goes on)

  function show(drawn = true) {
    if (out) { out.textContent = fmt(value); out.classList.toggle('on', value !== home); }
    el.setAttribute('aria-valuenow', String(value));
    el.setAttribute('aria-valuetext', fmt(value).replace('−', '-'));
    if (drawn) draw();
  }

  // While it turns, the wheel is drawn first and the app told after, once a frame at most: what an 'input' sets going (a development) held the
  // wheel still for up to 83 ms (Esposizione, measured 2026-12-25).
  let due = false, asked = 0;
  const tell = () => { if (due) { due = false; input.dispatchEvent(new Event('input', { bubbles: true })); } };
  const soon = () => { asked ||= requestAnimationFrame(() => { setTimeout(() => { asked = 0; if (el.isConnected) tell(); }); }); };

  /** Set the value (clamped, on the step grid); `snap`: a drag near home lands on it. Fires 'input' when it changed; `turning`: soon, and the caller draws. */
  function set(v, snap = false, turning = false) {
    v = Math.min(max, Math.max(min, v));
    v = Math.round(v / step) * step;
    v = +v.toFixed(3) || 0;   // no -0, no float dust
    if (snap && Math.abs(v - home) < snapTo) v = home;
    if (v === value) return;
    if (v === home && snap && out) navigator.vibrate?.(8);   // (a slider's own ticks: ui2.js)
    value = v;
    input.value = String(v);
    due = true; show(!turning);
    if (turning) soon(); else tell();
  }

  /** Redraw from input.value (outside changes: reset, new photo; render.cjs sets the value and fires 'input'). */
  function sync() { if (+input.value !== value) { due = false; value = +input.value || 0; show(); if (!drag) { hold(false); settle(); } } }
  input.addEventListener('input', sync);

  // Drag: the tape follows the finger (drag left -> higher values under the needle). Taps (short, still) count for the double tap.
  let drag = null, lastTap = 0, speed = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    cancelAnimationFrame(raf); speed = 0;   // caught on its way
    drag = { id: e.pointerId, x: e.clientX, last: e.clientX, at: e.timeStamp, v: pos, t: e.timeStamp, moved: held };
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 4) return;
    if (!drag.moved) { drag.moved = true; drag.x += Math.sign(dx) * 4; hold(true); }   // from where it starts to turn: no jump
    const dt = e.timeStamp - drag.at;
    if (dt > 0) { speed += ((e.clientX - drag.last) / dt - speed) * Math.min(1, dt / 40); drag.last = e.clientX; drag.at = e.timeStamp; }   // over ~40 ms
    pos = Math.min(max, Math.max(min, drag.v - (e.clientX - drag.x) / px));
    set(pos, true, true); draw();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = !drag.moved && e.type === 'pointerup' && e.timeStamp - drag.t < 300;
    const moved = drag.moved, still = e.type !== 'pointerup' || e.timeStamp - drag.at > 60;   // it had stopped before it lifted
    drag = null;
    if (coasts && moved && !still && !reduced() && Math.abs(speed) > COAST_FROM) coast(speed); else if (moved) { hold(false); settle(); }
    if (!tap) { lastTap = 0; return; }
    if (lastTap && e.timeStamp - lastTap < 400) { lastTap = 0; if (onReset) onReset(); else { set(home); settle(); } } else lastTap = e.timeStamp;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  // Wheel / trackpad: 1° per mouse-wheel notch (100 px), trackpads in proportion; horizontal swipes move the tape like a drag.
  let wheelEnd = 0;
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    let d = horiz ? e.deltaX : -e.deltaY;
    if (e.deltaMode === 1) d *= 33; else if (e.deltaMode === 2) d *= 300;
    set(value + (horiz ? d / px : d / 100 * tick));
    settle(); hold(true); clearTimeout(wheelEnd); wheelEnd = setTimeout(() => hold(false), 700);
  }, { passive: false });

  el.addEventListener('keydown', (e) => {
    const k = e.key, s = e.shiftKey ? 1 : step;
    const v = k === 'ArrowRight' || k === 'ArrowUp' ? value + s : k === 'ArrowLeft' || k === 'ArrowDown' ? value - s
      : k === 'PageUp' ? value + big : k === 'PageDown' ? value - big : k === 'Home' ? min : k === 'End' ? max
        : k === '0' || k === 'Delete' || k === 'Backspace' ? 0 : null;
    if (v === null) return;
    e.preventDefault();
    set(v); settle();
  });

  new ResizeObserver(draw).observe(el);
  show();
  return { set, sync, rest: settle, get: () => value };
}
