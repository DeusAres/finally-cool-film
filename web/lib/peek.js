// The photo as another film or scanner would leave it, while the bands are turned (filmbands.js; user, 2026-12-25: "l'anteprima è troppo piccola"):
// small developments made ahead, laid over the photo on screen, so a turn of the bands renders nothing. The one chosen is then rendered whole under
// it (app.js), and it goes.
import { MOTION, enter, leave } from './motion.js';

const STILL_MS = 160;    // the bands have stopped on one (a choice: longer than between two steps of a slow turn): what is missing may be developed
const LATER_MS = 120;    // and it is looked at again this often while the engine is taken (a choice)
const GIVE_UP_MS = 4000; // chosen and closed: a render that does not come leaves the photo as it is

/** `host`: the box over the photo, as large as it; `develop({ film, scanner })`: its image's Blob, or null (not now); `key()`: what else an image
 * depends on: another one, and they are all made again; `free()`: the engine is; `log`. */
export function initPeek({ host, develop, key, free, log }) {
  const idOf = (x) => `${x.film}|${x.scanner}`, made = new Map();   // id -> its URL; null: it could not be made
  let of = '', list = () => [], want = null, screen = '', shown = '', on = false, busy = false, down = false, at = 0, timer = 0, seq = 0;

  function fresh() {
    const k = key();
    if (k === of) return;
    for (const url of made.values()) if (url) URL.revokeObjectURL(url);
    made.clear(); of = k;
  }
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(pump, ms); };
  /** The next to develop: the one wanted; the others, the nearest to it first, only while no finger is on the bands. */
  async function pump() {
    clearTimeout(timer);
    if (!on || busy) return;
    const wait = STILL_MS - (performance.now() - at);
    if (wait > 0) { later(wait); return; }
    fresh();
    const lacks = (x) => idOf(x) !== screen && !made.has(idOf(x)), all = list(), i = Math.max(0, all.findIndex((x) => want && idOf(x) === idOf(want)));
    const next = want && lacks(want) ? want : down ? null : all.map((x, j) => [Math.abs(j - i), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x).find(lacks);
    if (!next) return;
    if (!free()) { later(LATER_MS); return; }
    busy = true;
    const k = of, t0 = performance.now(); let got = false;
    try {
      const blob = await develop(next);
      if (blob && key() === k) { made.set(idOf(next), URL.createObjectURL(blob)); got = true; log(`peek ${idOf(next)}: ${Math.round(performance.now() - t0)} ms`); }   // the log says what was under way if the page is closed
    } catch (e) { made.set(idOf(next), null); got = true; log(`peek ${idOf(next)}: ${e?.message || e}`); } finally { busy = false; }
    if (got && on && want && idOf(want) === idOf(next)) show();
    later(got ? 0 : LATER_MS);
  }
  // One canvas for all of them, each blended over the last: turned fast, a layer per band passed was too much for the phone (user, 2026-12-25: closed)
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  let blend = 0;
  function hide(dur = MOTION.quick) {
    seq++; shown = '';
    leave(cv, { dur, easing: MOTION.mix }).then((gone) => { if (gone) clear(); });
  }
  function clear() { cancelAnimationFrame(blend); cv.remove(); cv.width = cv.height = 0; }   // its memory too (iOS)
  /** `img` over what the canvas has, in MOTION.quick. */
  function over(img) {
    cancelAnimationFrame(blend);
    let last = performance.now(), left = MOTION.quick;
    const step = (t) => {
      const dt = Math.max(1, t - last); last = t;
      g.globalAlpha = Math.min(1, dt / left); left -= dt;   // the same share of what is left each time: even, whatever the frame rate
      g.drawImage(img, 0, 0, cv.width, cv.height);
      if (left > 0) blend = requestAnimationFrame(step);
    };
    blend = requestAnimationFrame(step);
  }
  /** What is wanted, over what is seen; until it is there, what is seen stays. One is decoded at a time: those passed meanwhile are skipped. */
  let decoding = false;
  async function show() {
    const id = idOf(want);
    if (id === screen) { if (shown) hide(); return; }
    const url = made.get(id);
    if (!url || shown === id || decoding) return;
    const my = seq, img = new Image(); img.src = url;
    decoding = true;
    try { await img.decode(); } catch { return; } finally { decoding = false; }
    if (my !== seq) { if (want && on) show(); return; }
    if (idOf(want) !== id) { show(); return; }
    if (shown) { shown = id; over(img); return; }
    clear(); shown = id; cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    g.globalAlpha = 1; g.drawImage(img, 0, 0); host.append(cv); enter(cv, { dur: MOTION.quick });
  }
  return {
    /** The bands are there: `all()`, what they can choose now, in their order. */
    open(all) { on = true; list = all; fresh(); later(STILL_MS); },
    /** The one in the middle of the bands, or under the finger. */
    aim(x) { if (!on) return; want = x; at = performance.now(); fresh(); show(); later(STILL_MS); },
    /** A finger is on them, or they still turn. */
    hold(is) { down = is; if (!is) later(STILL_MS); },
    /** They are gone; what is shown stays until it is the photo. */
    close() { on = false; down = false; clearTimeout(timer); if (shown) setTimeout(() => { if (!on && shown) hide(); }, GIVE_UP_MS); },
    up: () => !!shown,
    /** app.js: the photo has been rendered whole as `x`. */
    rendered(x) { screen = idOf(x); if (shown && (!on || !want || idOf(want) === screen)) hide(MOTION.standard); },
    /** Another photo is coming: nothing of the last one stays over it. */
    drop() { seq++; shown = ''; screen = ''; clear(); },
  };
}
