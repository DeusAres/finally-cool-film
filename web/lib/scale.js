// The scale under a slider (UI 2, the phone): where its values are, in ticks and a few names. Drawn once a tool, from the slider itself.
const MAX_TICKS = 32;                    // no closer than ~8 px on the narrowest phone's scale (a choice)
const EVERY = [1, 2, 5, 10, 20, 50];     // steps a tick may stand for
const NAMES = 6;                         // about so many names: a round number apart
const WIDTH = 236, CHAR = 6.8, GAP = 12; // the narrowest scale (360 px phone), a letter of the 12 px names and the room between two, px: names that would touch are left out

/** `el`: the range input; `base`: the value Azzera gives; `say(v)`: the value in words. Ticks at `--at` (0..1 of the thumb's way). */
export function scaleHTML(el, base, say) {
  const min = +el.min, max = +el.max, step = +el.step || (max - min) / 100, n = (max - min) / step;
  const unit = step * (EVERY.find((k) => n / k <= MAX_TICKS) ?? n), at = (v) => (v - min) / (max - min), room = (max - min) / NAMES, ten = 10 ** Math.floor(Math.log10(room));
  const round = Math.max(step, [1, 2, 5, 10].map((k) => k * ten).find((k) => k >= room - 1e-9)), named = [];
  for (let k = Math.ceil(min / round); k * round <= max; k++) named.push(+(k * round).toFixed(4));
  const placed = [];
  // the names by worth: nought, the ends, the round ones, then the film's own value (its tick is the strong one, named or not)
  for (const v of new Set([...(min <= 0 && max >= 0 ? [0] : [base]), min, max, ...named, base])) {
    const text = say(v).replace(/,0+$/, ''), half = text.length * CHAR / 2;
    if (v >= min && v <= max && placed.every((p) => Math.abs(at(p.v) - at(v)) * WIDTH >= half + p.half + GAP)) placed.push({ v, text, half });
  }
  const marks = new Map();
  for (let k = Math.ceil(min / unit - 1e-6); k * unit <= max + 1e-6; k++) marks.set(+(k * unit).toFixed(4), '');
  for (const p of placed) marks.set(+p.v.toFixed(4), p.text);
  return [...marks].map(([v, text]) => `<i style="--at:${at(v).toFixed(4)}"${v === base ? ' class="df"' : text ? ' class="mj"' : ''}>${text ? `<em>${text}</em>` : ''}</i>`).join('');
}
