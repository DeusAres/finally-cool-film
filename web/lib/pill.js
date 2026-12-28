// What the app is doing or has just done, in words, on the photo (UI 2): one pill at the top of the stage. The status line (#status)
// stays the app's own log line (render times, tiles; the checks read it); the pill says its messages in plain Italian and keeps
// quiet about the numbers. A tap on a message does what a tap on the status line does (the log, or a reload when it asks for one).

import { enter, leave } from './motion.js';

export const ACTION_MS = 6000;   // a note with an action to tap stays this long (a choice: time to decide)
const NOTE_MS = 2600;   // any other (a choice: time to read)
const SLOW_MS = 500;                      // a development shorter than this says nothing (a frame from the cache, a fast phone)
const GIVE_UP_MS = 20000;                 // a development that never reports back stops being announced

/** An export's status line in words and its share done: { text, pct } (null: not a line of a running export). */
export function exportSays(t) {
  if (!/^Esporto/.test(t)) return null;
  const v = t.match(/fotogramma (\d+)\/(\d+), mancano (\d+)/);
  if (v) { const pct = Math.floor(v[1] / v[2] * 100); return { text: `Sviluppo il video… ${pct}%, ${+v[3] < 2 ? 'quasi finito' : +v[3] < 90 ? `ancora ${v[3]} secondi` : `ancora ${Math.ceil(v[3] / 60)} minuti`}`, pct }; }
  if (/leggo il video/.test(t)) return { text: 'Leggo il video…', pct: 1 };
  const m = t.match(/tile (\d+)\/(\d+)/);
  // the tiles are ~90 % of the time, the JPEG the rest (4.50's bar)
  if (m) { const pct = Math.round((m[1] - 1) / m[2] * 90); return { text: `Sviluppo a piena risoluzione… ${pct}%`, pct }; }
  if (/JPEG|ridimensiono/.test(t)) return { text: 'Salvo il JPEG…', pct: 95 };
  return { text: 'Leggo la foto intera…', pct: 3 };
}
/** The finished export's line without the timing: "2432×3450 · 4,5 MB" (null: another line). */
export function exportedSays(t) {
  const m = t.match(/^Esportat[ao]: (\d+×\d+), ([\d.]+) MB/);
  return m && `${m[1]} · ${m[2].replace('.', ',')} MB`;
}

/** The pill for a status line `t` (`say`: its plain words, app.js status): { text, busy?, stay?, ms? }; null: nothing worth saying (render times, the loupe's tiles). */
function says(t, say) {
  if (say) return { text: say, stay: true };   // an error, said by its kind
  if (!t || /^\d+×\d+ · /.test(t) || /^Pronto/.test(t) || /^Lente 1:1: \d/.test(t)) return null;
  if (/^Caricamento motore/.test(t)) return { text: 'Preparo la camera oscura…', busy: true };
  if (/^Decodifica/.test(t)) return { text: /video/.test(t) ? 'Apro il video…' : 'Apro e sviluppo la foto…', busy: true };
  if (/^Lente 1:1/.test(t)) return { text: 'Lente 1:1: carico i dettagli…', busy: true };
  const ex = exportSays(t);
  if (ex) return { text: ex.text, busy: true };
  const done = exportedSays(t);
  if (done) return { text: `${t.split(':')[0]}: ${done}`, ms: NOTE_MS };
  return { text: t, stay: true };   // errors, an update waiting: until the next line
}

/** `stage`: the photo's container; `st`: the status line; `quiet(t)`: this line is already shown elsewhere (the export sheet, the
 * Libreria's column). Returns { note(text, { action, run }): a passing note, with a button if `action`; it returns { text(t), drop() }, which
 * reword it or take it away as long as it is the one shown; developing(): a
 * development was asked for: said only if it takes a while, until the next status line; sync() }. */
export function initPill(stage, st, quiet) {
  stage.insertAdjacentHTML('beforeend', '<div id="u2pill" role="status" aria-live="polite" hidden><i></i><span></span><button hidden></button></div>');
  const el = stage.querySelector('#u2pill'), text = el.querySelector('span'), btn = el.querySelector('button');
  let timer = 0, wait = 0, noteUntil = 0, shown = 0;   // shown: the number of the message on screen
  const offered = () => up && !btn.hidden && performance.now() < noteUntil;   // a way back is on screen: work going on does not take its place (Togli: the next photo opens at once)
  let up = false;   // said now; `el.hidden` follows once it has left
  const NUDGE = { by: 14 };   // px down from the top and back (a choice)
  const hide = () => {
    clearTimeout(timer); noteUntil = 0;
    if (!up) return;
    up = false; leave(el, { to: 'top', ...NUDGE }).then((gone) => { if (gone) el.hidden = true; });
  };
  function show({ text: t, busy = false, stay = false, ms = 0, action = '', run = null, tap = null }) {
    clearTimeout(timer); shown++;
    text.textContent = t; el.classList.toggle('busy', busy); el.classList.toggle('stay', stay);
    btn.hidden = !action; btn.textContent = action;
    btn.onclick = (e) => { e.stopPropagation(); hide(); run?.(); };
    el.onclick = tap; el.hidden = false;
    if (!up) { up = true; enter(el, { from: 'top', ...NUDGE }); }   // another message in its place: only the words change
    if (ms) timer = setTimeout(hide, ms);
  }
  const line = () => {
    clearTimeout(wait);
    const t = st.textContent, s = says(t, st.dataset.say);
    if (s?.busy && offered()) return;
    if (s && !quiet(t)) { noteUntil = 0; show({ ...s, tap: s.stay ? () => st.click() : null }); }
    else if (performance.now() >= noteUntil) hide();   // a render that lands under a note leaves it its time
  };
  new MutationObserver(line).observe(st, { childList: true, characterData: true, subtree: true });
  line();
  return {
    note(t, { action = '', run = null, stay = false } = {}) {
      const ms = stay ? 0 : action ? ACTION_MS : NOTE_MS;
      noteUntil = stay ? Infinity : performance.now() + ms;
      show({ text: t, ms, action, run });
      const my = shown, on = () => my === shown && up;
      return { text(x) { if (on()) text.textContent = x; }, drop() { if (on()) hide(); } };
    },
    developing() {
      clearTimeout(wait);
      wait = setTimeout(() => { if (offered()) return; noteUntil = 0; show({ text: 'Sviluppo la pellicola…', busy: true, ms: GIVE_UP_MS }); }, SLOW_MS);
    },
    /** Say the status line as it is now (what kept it quiet is gone). */
    sync: line,
  };
}

export const PILL_CSS = `
#u2pill { position: absolute; z-index: 25; top: 10px; left: 50%; transform: translateX(-50%); max-width: calc(100% - 24px); width: max-content; min-height: 40px;
  display: flex; align-items: center; gap: 9px; padding: 8px 16px; border-radius: 20px; background: rgb(23 21 19 / .94); color: var(--fg);
  border: 1px solid #3a342e; box-shadow: 0 4px 16px rgb(0 0 0 / .35); font: 500 14px/1.3 -apple-system, system-ui, sans-serif; pointer-events: none; }
#u2pill.stay { pointer-events: auto; cursor: pointer; border-color: var(--accent); }
/* at work: a safelight that breathes (opacity only: the compositor's, and only while something runs) */
#u2pill i { display: none; flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--accent); }
#u2pill.busy i { display: block; animation: u2breathe 1.1s ease-in-out infinite alternate; }
@keyframes u2breathe { to { opacity: .25; } }
#u2pill button { pointer-events: auto; flex: none; min-height: 44px; margin: -8px -12px -8px 0; padding: 0 12px; border: 0; background: none; color: var(--accent);
  font: 600 14px -apple-system, system-ui, sans-serif; cursor: pointer; }
@media (prefers-reduced-motion: reduce) { #u2pill.busy i { animation: none; } }
`;
