// Crash-survivable log: every line is written through to localStorage, so if
// iOS kills the tab (out of memory: no JS event fires, nothing can be caught)
// the trail up to that instant is readable on the next load. A "busy" marker
// set around risky work (each render, a photo decode, the export) tells the next load that
// the previous session died in the middle of it. Each load starts a fresh log
// and keeps the previous session's as `prevLogText`.
import { store } from './util.js';
import { LOGS, logFolder, pickLogFolder, writeLog } from './android.js';

const KEY = 'fcf_log', PREV = 'fcf_log_prev', BUSY = 'fcf_busy', OPEN = 'fcf_open', MAX_LINES = 300;

const { get: read, set: write } = store;

const prev = read(KEY) || '';
write(PREV, prev);
write(KEY, null);
let lines = [];

// The buffer (~30 KB) is persisted at most every PERSIST_MS, not on every line (a slider drag logs per render, and each
// localStorage write is synchronous): a crash loses at most that much of the log; pagehide flushes it.
const PERSIST_MS = 200;
let persistTimer = 0;
const persist = () => { persistTimer = 0; write(KEY, lines.join('\n')); };
// pagehide, and hidden: iOS often kills a backgrounded tab without a pagehide.
const flushLog = () => { if (persistTimer) { clearTimeout(persistTimer); persist(); } };
addEventListener('pagehide', flushLog);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushLog(); });
export function log(msg) {
  const line = `${new Date().toISOString().slice(11, 23)} ${msg}`;
  lines.push(line);
  if (lines.length > MAX_LINES) lines = lines.slice(-MAX_LINES);
  if (!persistTimer) persistTimer = setTimeout(persist, PERSIST_MS);
  console.log(line);
}

export const logText = () => lines.join('\n');
export const prevLogText = () => prev;

/** Mark risky work in progress (e.g. 'export'); pass null when it finished. `flush`: also persist the log now (a decode or
 * an export, a whole render, so the lines leading up to a crash survive the persist throttle; not per step of a slider, that would undo it). */
export const setBusy = (what, flush = false) => {
  write(BUSY, what);
  if (flush) flushLog();
};

// On screen: a page left or sent to the background clears it, one the system closed does not (a tab killed at rest left no trace, user 2026-12-26).
const wasOpen = read(OPEN);
const onScreen = () => write(OPEN, document.visibilityState === 'visible' ? '1' : null);
onScreen();
document.addEventListener('visibilitychange', onScreen);
addEventListener('pagehide', () => write(OPEN, null));
addEventListener('pageshow', onScreen);

/** What the previous session was doing when it died, or null if it ended cleanly or at rest. In the log too: the log is what gets sent (the user's
 * of 2026-12-26 did not have what the panel's title said). */
export function takeCrashMarker() {
  const what = read(BUSY);
  write(BUSY, null);
  if (what || wasOpen) { log(`the previous session was closed while ${what ? `at work: ${what}` : 'at rest'}`); flushLog(); }   // at once: a page that dies again while starting keeps it
  return what;
}

window.addEventListener('error', (e) => log(`[error] ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => log(`[unhandled] ${e.reason?.stack || e.reason}`));
if (navigator.deviceMemory) log(`deviceMemory ${navigator.deviceMemory} GB`);

// The Android app (android.js LOGS; user 2026-12-11): Salva log writes the log panel's text (app.js openLog: this session and
// the previous one, as of opening it) as a file into a folder chosen on the tablet: asked on the first press, Cartella log…
// changes it.
const $ = (id) => document.getElementById(id);
if (LOGS && $('logCopy')) {
  $('logCopy').insertAdjacentHTML('afterend', '<button class="btn" id="logSave">Salva log</button><button class="btn ghost" id="logDir">Cartella log…</button>');
  const dirLabel = () => { const d = logFolder(); $('logDir').textContent = d ? `Cartella: ${d.name}` : 'Cartella log…'; };
  dirLabel();
  $('logDir').addEventListener('click', async () => { await pickLogFolder(); dirLabel(); });
  $('logSave').addEventListener('click', async () => {
    if (!logFolder() && !(await pickLogFolder())) return;
    dirLabel();
    const t = new Date(), p = (n) => String(n).padStart(2, '0');
    const name = `fcf-log_${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}.txt`;
    try { $('logTitle').textContent = `Log · salvato in ${writeLog(name, $('logText').textContent)}`; $('logSave').textContent = 'Salvato ✓'; }
    catch (e) { $('logTitle').textContent = `Log · non salvato: ${e.message}`; }
  });
}
