// Presets (user, 2026-11-26): a saved look, made of every tool of the Scanner and Effetti groups (the scanner and its keys,
// Hyper Tone, the lens, texture...); since 4.66 (user) also Base but the exposure and the frame around the picture (Bordo,
// its colour, Cornice, Spessore): ui2.js PRESET_IDS / lookOf, which Libreria's Copia uses too. The exposure, Raddrizza, the crop
// and the turns stay the photo's. Kept in this browser (localStorage),
// newest first; a name saved again replaces the old one. No DOM: the UI is lib/ui2.js.
import { store } from './util.js';
import { TONE_STEPS } from './look.js';

const KEY = 'fcf_presets';

// ver 2 (4.66): Tono luci / ombre in -5..+5 (look.js TONE_STEPS); a preset saved before holds -1..+1, the same level x 5.
const VER = 2;
const migrate = (p) => (p.ver >= VER ? p : { ...p, ver: VER,
  v: Object.fromEntries(Object.entries(p.v).map(([id, x]) => [id, id === 'labHi' || id === 'labLo' ? String(+x * TONE_STEPS) : x])) });

/** The saved presets: [{ name, ver, film (4.88; none: Gold 200), scanner, v: { inputId: value } }], newest first. A broken store reads as none. */
export function loadPresets() {
  try {
    const a = JSON.parse(store.get(KEY) || '[]');
    return Array.isArray(a) ? a.filter((p) => p && typeof p.name === 'string' && p.v && typeof p.v === 'object').map(migrate) : [];
  } catch { return []; }
}

/** Save `preset` under its name (trimmed), replacing one of the same name; returns the new list. */
export function savePreset(preset) {
  const name = preset.name.trim();
  const list = [{ ...preset, name, ver: VER }, ...loadPresets().filter((p) => p.name !== name)];
  store.set(KEY, JSON.stringify(list));
  return list;
}

/** Delete the preset called `name`; returns the new list. */
export function deletePreset(name) {
  const list = loadPresets().filter((p) => p.name !== name);
  store.set(KEY, JSON.stringify(list));
  return list;
}
