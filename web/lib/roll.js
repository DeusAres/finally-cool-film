// Più foto insieme (6.29, the phone; the desktop has its Libreria): photos picked together, all exported with the look of the one on screen and
// saved in one go. One photo is open at a time and only the finished JPEGs are kept, in this browser's storage (catalog.js keepDone): a page
// that iOS closes half way gives them back at the next start.
import { keepDone } from './catalog.js';
import { uniqueName } from './util.js';

/** The screen on while `work` runs: a phone that locks itself stops the page. Where the browser cannot (or will not), it runs all the same. */
export async function awake(work) {
  let lock = null, over = false;
  const ask = async () => {   // the browser lets it go whenever the page is hidden
    if (document.visibilityState !== 'visible') return;
    try { const l = await navigator.wakeLock?.request('screen'); if (over) l?.release(); else lock = l; } catch { /* not allowed: low battery, an older system */ }
  };
  document.addEventListener('visibilitychange', ask); ask();
  try { return await work(); } finally { over = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); }
}

/** Export each of `files` in turn. `show(file, i)`: opens it with its settings, false when it does not open; `exportFull(ig, deliver)`: app.js;
 * `at(i)`: photo i begins; `stopped()`: no other one is to begin. Resolves to { done: [File], failed: [name] }. */
export const developRoll = (files, { show, exportFull, at, stopped }) => awake(async () => {
  const names = new Set(), done = [], failed = [];
  for (const [i, file] of files.entries()) {
    if (stopped()) break;
    at(i);
    let got = null;
    if (await show(file, i)) await exportFull(false, (blob, name) => { got = new File([blob], uniqueName(names, name), { type: 'image/jpeg' }); });
    if (got) done.push(await keepDone(got, !done.length)); else failed.push(file.name);
  }
  return { done, failed };
});
