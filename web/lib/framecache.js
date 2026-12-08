// Rendered frames kept for a slider dragged back and forth (user 2026-12-08: "una piccola cache... quando scorro avanti e
// indietro sullo stesso slider"). A frame is the render's pixels as shown (RGBA8), filed under a key that holds EVERY input
// of that render (app.js renderKey: the engine's parameters, the input pass, the output pass, the frame's size and the
// uploaded frame's generation), so a hit is the same image a render would give, never another state's.
//
// Small, by memory: BUDGET_MB_PER_GB of the device's RAM (navigator.deviceMemory, Chrome / Edge: 0.25..8 GB, capped there by
// the browser), between MIN_MB and MAX_MB; UNKNOWN_MB where the browser does not say (Safari, Firefox). The user's PC (4 GB) gets
// 64 MB: ~20 reduced frames (1000x750, 3 MB) or ~5 full ones (2000x1500, 12 MB). The numbers are a choice: a frame of the
// preview is at most 12 MB, the app's own peak (a decode, the kept photos of the library) stays well above the cache.
//
// Least recently used first out: a Map in use order (a hit moves its entry to the end), evicted by bytes after every put.
// Plain typed arrays only (no ImageBitmap: those hold GPU memory until close()), so a dropped entry is ordinary garbage.
// Emptied (clear): a new photo or a turn (a new frame upload), the page hidden (a phone may kill a backgrounded tab), and
// whenever the scene moves under the slider (scope: the dragged slider's id and every other input; a new scope empties
// the cache, its frames could never be asked for again).

const BUDGET_MB_PER_GB = 16, MIN_MB = 16, MAX_MB = 128, UNKNOWN_MB = 32;

/** The cache's size in bytes for a device with `gb` of RAM (undefined: unknown). */
export function budgetBytes(gb) {
  const mb = gb > 0 ? Math.min(MAX_MB, Math.max(MIN_MB, gb * BUDGET_MB_PER_GB)) : UNKNOWN_MB;
  return mb << 20;
}

/** A frame cache of `budget` bytes; `onClear(stats)`: what it did, told before it empties (if it held anything). */
export function frameCache(budget, onClear = () => {}) {
  let map = new Map(), bytes = 0, scope = null, hits = 0, misses = 0;
  const api = {
    /** Start or keep the scope `s` (a string): a different one empties the cache. */
    scope(s) { if (s !== scope) { api.clear(); scope = s; } },
    /** The frame filed under `key` ({ data, w, h, cs }), now the most recently used; undefined if absent. */
    get(key) {
      const f = map.get(key);
      if (!f) { misses++; return undefined; }
      hits++;
      map.delete(key); map.set(key, f);
      return f;
    },
    /** File a COPY of `data` (RGBA8 of w x h, colour space cs) under `key`; then the oldest out until within the budget. A frame
     * larger than the whole budget is not kept. */
    put(key, data, w, h, cs) {
      if (data.byteLength > budget) return;
      const old = map.get(key);
      if (old) { bytes -= old.data.byteLength; map.delete(key); }
      map.set(key, { data: new Uint8ClampedArray(data), w, h, cs });
      bytes += data.byteLength;
      for (const [k, f] of map) {
        if (bytes <= budget) break;
        map.delete(k); bytes -= f.data.byteLength;
      }
    },
    clear() {
      if (map.size) onClear(api.stats());
      map = new Map(); bytes = 0; scope = null; hits = misses = 0;
    },
    stats: () => ({ entries: map.size, bytes, budget, hits, misses }),
  };
  return api;
}
