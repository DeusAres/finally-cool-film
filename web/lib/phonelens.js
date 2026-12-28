// What a phone photo starts from (7.27): a 35 mm camera's frame and lens. A phone shoots 4:3, sharp to the corners and with their falloff taken
// out of the file; film is 3:2 and its corners are darker. Ten phone photos before blind judges, "probability of film" (eval/giuria/README.md):
// 35 as they were, 49 in 3:2, 58 with these corners and aberration too. The real scans' corners lie 10 L* under the middle of their own band, a
// phone's 2. They are the controls' own values (Aberrazione, Vignettatura, Ritaglia): anyone can move or clear them.
import { FULL } from './tilt.js';
import { fitCrop } from './cropui.js';

const PHONE_LENS = { ca: 0.6, vignette: 0.45 };   // the sliders' values the judges saw (a choice: one strength tried)
export const LENS_IDS = Object.keys(PHONE_LENS);
const FILM_FORMAT = [2, 3];                        // 24 x 36 mm, as Ritaglia's formats write it
const PHONE_ASPECT = 4 / 3, ASPECT_TOL = 0.02;     // the whole phone sensor: a photo already cut (16:9, square) keeps its owner's cut

/** Slider `id`'s start on a photo (`phone`: exif.js isPhone; a video's is its film's gauge, cine.js GAUGES, with a lens and a frame of its own). */
export const lensBase = (id, phone) => (phone?.lens ?? (phone ? PHONE_LENS : {}))[id] ?? 0;
/** Ritaglia's start (cropui.js state) on a W x H photo: the largest 3:2 at its centre on a phone's, the gauge's on a video, else the whole frame. */
export function cropBase(phone, W, H) {
  const A = W / H, own = phone?.aspect, [s, l] = own ?? FILM_FORMAT;
  if (!phone || (!own && Math.abs(Math.max(A, 1 / A) - PHONE_ASPECT) > ASPECT_TOL)) return { crop: { ...FULL }, cropFormat: 'free', cropPortrait: A < 1 };
  return { crop: fitCrop(FULL, A < 1 ? s / l : l / s, A), cropFormat: own ?? FILM_FORMAT, cropPortrait: A < 1 };
}
/** The crop state `st` is not the one a W x H photo starts from (a turn there and back moves the box by rounding only). */
export function cropMoved(st, phone, W, H) {
  const b = cropBase(phone, W, H);
  return String(st.cropFormat) !== String(b.cropFormat) || ['x', 'y', 'w', 'h'].some((k) => Math.abs(st.crop[k] - b.crop[k]) > 1e-6);
}
/** An edit state (app.js UI2_SNAPSHOT) of a photo not opened yet, where null is "the photo's own" (its lens, its crop), filled in for a W x H one. */
export const withBase = (st, phone, W, H) => ({ ...st, ...(st.crop ? {} : cropBase(phone, W, H)),
  v: { ...st.v, ...Object.fromEntries(LENS_IDS.filter((id) => st.v[id] === null).map((id) => [id, String(lensBase(id, phone))])) } });
