// The photo as another film or scanner would leave it, while the bands are turned (filmbands.js; user, 2026-12-25: "l'anteprima è troppo piccola"):
// small developments made ahead, laid over the photo on screen, so a turn of the bands renders nothing. The one chosen is then rendered whole under
// it (app.js), and it goes.
import { MOTION, enter, leave } from './motion.js';

const STILL_MS = 300;    // the bands have stopped on one (a choice: longer than between two flicks, user 2026-12-25): what is missing may be developed
const DWELL_MS = 50;     // a band passed faster than this is not shown: the eye could not see it, and the phone has less to do (a choice)
const KEEP = 22;         // previews kept: every film with one scanner and the scanners of one, ~1 MB each (lib/films.js has 19)
const LATER_MS = 120;    // and it is looked at again this often while the engine is taken (a choice)
const GIVE_UP_MS = 4000; // chosen and closed: a render that does not come leaves the photo as it is

/** `host`: the box over the photo, as large as it; `develop({ film, scanner }, canvas)`: draws it in `canvas`, false: not now; `key()`: what else an image
 * depends on: another one, and they are all made again; `free()`: the engine is; `log`. */
export function initPeek({ host, develop, key, free, log }) {
  const idOf = (x) => `${x.film}|${x.scanner}`, made = new Map(), spare = [];   // made: id -> its canvas; null: it could not be made. The canvases are used again: while the bands turn nothing is decoded or allocated (user, 2026-12-25: turned fast the page closed)
  let of = '', list = () => [], want = null, screen = '', shown = '', on = false, busy = false, starved = false, down = false, at = 0, timer = 0, dwell = 0;

  /** All of them are of another photo or look: their canvases are for the next ones. */
  function fresh() {
    const k = key();
    if (k === of) return;
    for (const c of made.values()) if (c) spare.push(c);
    made.clear(); of = k;
  }
  /** A canvas to develop in: one already there, else a new one; with KEEP of them, the one made first. */
  function canvas() {
    if (spare.length) return spare.pop();
    if ([...made.values()].filter(Boolean).length < KEEP) return document.createElement('canvas');
    const [id, c] = [...made].find(([id, c]) => c && id !== shown); made.delete(id);
    return c;
  }
  /** Closed: none is held while the photo is edited or exported (a phone's memory). */
  function empty() {
    if (on || busy) { if (!on) setTimeout(empty, LATER_MS); return; }
    fresh(); for (const c of [...made.values(), ...spare]) if (c) c.width = c.height = 0;
    made.clear(); spare.length = 0;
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
    starved = !free();
    if (starved) { later(LATER_MS); return; }
    busy = true;
    const k = of, t0 = performance.now(), c = canvas(); let got = false;
    try {
      if (await develop(next, c) && of === k && key() === k) { made.set(idOf(next), c); got = true; log(`peek ${idOf(next)}: ${Math.round(performance.now() - t0)} ms`); }   // the log says what was under way if the page is closed
    } catch (e) { made.set(idOf(next), null); got = true; log(`peek ${idOf(next)}: ${e?.message || e}`); } finally { busy = false; if (made.get(idOf(next)) !== c) spare.push(c); }
    if (got && on && want && idOf(want) === idOf(next)) show();
    later(got ? 0 : LATER_MS);
  }
  // One canvas for all of them, each blended over the last: turned fast, a layer per band passed was too much for the phone (user, 2026-12-25: closed)
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  let blend = 0;
  function hide(dur = MOTION.quick) {
    shown = '';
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
  /** What is wanted, over what is seen; until it is there, what is seen stays. */
  function show() {
    const id = idOf(want);
    if (id === screen) { if (shown) hide(); return; }
    const src = made.get(id);
    if (!src || shown === id) return;
    if (shown) { shown = id; over(src); return; }
    clear(); shown = id; cv.width = src.width; cv.height = src.height;
    g.globalAlpha = 1; g.drawImage(src, 0, 0); host.append(cv); enter(cv, { dur: MOTION.quick });
  }
  return {
    /** The bands are there: `all()`, what they can choose now, in their order. */
    open(all) { on = true; list = all; fresh(); later(STILL_MS); },
    /** The one in the middle of the bands, or under the finger. */
    aim(x) { if (!on) return; want = x; at = performance.now(); clearTimeout(dwell); dwell = setTimeout(() => { if (on) { fresh(); show(); } }, DWELL_MS); later(STILL_MS); },
    /** A finger is on them, or they still turn. */
    hold(is) { down = is; if (!is) later(STILL_MS); },
    /** They are gone; what is shown stays until it is the photo. */
    close() { on = false; down = false; clearTimeout(timer); clearTimeout(dwell); setTimeout(empty, MOTION.large); if (shown) setTimeout(() => { if (!on && shown) hide(); }, GIVE_UP_MS); },
    up: () => !!shown,
    /** One is to be made and the engine is taken: whoever has it for something nobody asked for lets it go. */
    waits: () => on && starved,
    /** app.js: the photo has been rendered whole as `x`. */
    rendered(x) { screen = idOf(x); if (shown && (!on || !want || idOf(want) === screen)) hide(MOTION.standard); },
    /** Another photo is coming: nothing of the last one stays over it. */
    drop() { shown = ''; screen = ''; clear(); },
  };
}
