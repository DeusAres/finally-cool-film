// The scale under a slider (UI 2, the phone): where its values are, in ticks and a few names. Drawn once a tool, from the slider itself.
const MAX_TICKS = 32;                    // no closer than ~8 px on the narrowest phone's scale (a choice)
const EVERY = [1, 2, 5, 10, 20, 50];     // steps a tick may stand for
const NAMES = 6;                         // about so many names: a round number apart
export const CHAR = 6.8;                 // a letter of the 12 px names, px
export const WIDTH = 236;                // the narrowest scale (360 px phone), px
const GAP = 12;                          // the room between two names, px: names that would touch are left out

// The long scales show a stretch at a time (drawings E3, E7): this much of them, in their own unit; the others are whole.
const SPAN = { ev: 2.4, borderPct: 5 };
const MARGIN = 2;                        // the value keeps this many steps from the stretch's ends, while the scale goes on (a choice)

/** The stretch of slider `el` ({ min, max, step, whole }) that shows value `v`: `was` (the one on screen) moved as little as needed, else around `base`. */
export function stretch(el, base, v, was = null) {
  const min = +el.min, max = +el.max, step = +el.step || (max - min) / 100, span = SPAN[el.id];
  if (!span || max - min <= span) return { min, max, step, whole: true };
  const edge = MARGIN * step, from = was ? was.min : base - span / 2;
  const lo = Math.min(max - span, Math.max(min, Math.min(v - edge, Math.max(v + edge - span, from))));
  const at = +(min + Math.round((lo - min) / step) * step).toFixed(4);
  return { min: at, max: +(at + span).toFixed(4), step, whole: false };
}

/** `el`: a range input or a stretch of it; `base`: the value Azzera gives; `say(v)`: the value in words. Ticks at `--at` (0..1 of the thumb's way). */
export function scaleHTML(el, base, say) {
  const min = +el.min, max = +el.max, step = +el.step || (max - min) / 100, n = (max - min) / step;
  const unit = step * (EVERY.find((k) => n / k <= MAX_TICKS) ?? n), at = (v) => (v - min) / (max - min), room = (max - min) / NAMES, ten = 10 ** Math.floor(Math.log10(room));
  const round = Math.max(step, [1, 2, 5, 10].map((k) => k * ten).find((k) => k >= room - 1e-9)), named = [];
  for (let k = Math.ceil(min / round); k * round <= max; k++) named.push(+(k * round).toFixed(4));
  const placed = [];
  // the names by worth: nought, the ends, the round ones, then the film's own value (its tick is the strong one, named or not)
  for (const v of new Set([...(min <= 0 && max >= 0 ? [0] : [base]), ...(el.whole === false ? [] : [min, max]), ...named, base])) {
    const text = say(v).replace(/,0+$/, ''), half = text.length * CHAR / 2;
    if (v >= min && v <= max && placed.every((p) => Math.abs(at(p.v) - at(v)) * WIDTH >= half + p.half + GAP)) placed.push({ v, text, half });
  }
  const marks = new Map();
  for (let k = Math.ceil(min / unit - 1e-6); k * unit <= max + 1e-6; k++) marks.set(+(k * unit).toFixed(4), '');
  for (const p of placed) marks.set(+p.v.toFixed(4), p.text);
  return [...marks].map(([v, text]) => `<i style="--at:${at(v).toFixed(4)}"${v === base ? ' class="df"' : text ? ' class="mj"' : ''}>${text ? `<em>${text}</em>` : ''}</i>`).join('');
}
