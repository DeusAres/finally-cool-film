//! Frontier SP-3000 scanner model: developed negative -> positive.
//!
//! Inferred model, see `eval/FRONTIER.md` / `eval/frontier_model.json`; every
//! constant is a named field of [`FrontierModelParams`] (calibration targets).
//!
//! Per pixel, from the film dye densities `cmy` (relative to the unexposed film):
//!
//! 1. **Sensor RGB.** `T(l) = 10^-(cmy . channel_density(l) + base_density(l))`,
//!    `T_c = sum_l T(l) w_c(l)` with `w_c` the normalised Gaussian sensitivity of
//!    channel c (peak/FWHM params; LED light x CCD response are folded into it, so
//!    the scanner light is flat). `D_c = -log10(max(T_c, tmin_floor))`.
//! 2. **D-min.** `Dn_c = D_c - Dmin_c`, `Dmin_c` = the reading at `cmy = 0`
//!    (film base; the stock's fog is already the zero of `cmy`, see
//!    `normalize_density_curves`).
//! 3. **Film-type setup.** `D'_c = slope_c Dn_c + offset_c`, fitted once on the
//!    stock's grey ramp (18 % grey at -fit..+fit EV): channel G is the reference
//!    (identity), R and B get the least-squares slope against G through the
//!    mid-grey point, so grey is neutral at mid-scale and in slope; the curvature
//!    left over along the scale is the film's.
//! 4. **Keys.** `D'_c += auto.d * d_per_ev - (cmy_c + auto.c_c + balance_c)`, `balance` being the
//!    stock's film-type balance (`model.balance_cmy`), a fixed offset AutoSetup does not touch.
//!    `d_per_ev` is the grey-ramp G density change per EV at mid-scale. The density key is an exposure compensation in the
//!    same unit, fading towards the end of the print it pushes against (`Exposure`). A positive C/M/Y key adds that
//!    colour, i.e. lowers the density of its complementary channel (R/G/B).
//! 5. **Gradation.** `x = 0.5 + (D'_c - d_ref) / range_density`, clamped to
//!    0..1, then a sigmoid `1/(1+exp(-a (x-m)))` rescaled to 0..1 (`m` solved so x = 0.5 gives
//!    `mid_grey_out`), a C1 soft
//!    shoulder above `shoulder_start` (plus the highlights key: up, a smooth output bump above mid grey; down, a softer
//!    sigmoid above mid grey),
//!    black/white points, the contrast key on the pixel's mean level (`Tone`), and the shadow key (`Shadow`). The output is
//!    sRGB-encoded.
//!    Above mid grey the dimmer channels are pulled towards their mid-slope level so
//!    bright saturated colours keep their chroma (greys unchanged).
//! 6. **Colour.** Saturation about the Rec.709 luminance in linear light, re-encoded.
//!
//! The result is baked into a 3*(steps-1)+1 node table over the film density (49^3 at the default
//! `settings.lut_resolution` 17) for the GPU trilinear lookup; the CPU scan builds a 17^3 PCHIP LUT,
//! like the legacy scanner LUT, on first use. Steps 1-3 of the nodes are cached across key steps
//! (`FrontierBase::raw_density_nodes`).

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

use rayon::prelude::*;
use spektrafilm_math::pow_table::PowTable;
use spektrafilm_math::spectral::N_WAVELENGTHS;

use crate::params::{CHARACTER_TINT_EV, CHARACTER_TOE_EV, DeepColour, FilmCharacter, FrontierAutoParams, FrontierModelParams, FrontierParams, VividTurn};
use crate::profile::Profile;

/// Highlights key, as functions of the output level above mid grey (u: 0 = mid grey, 1 = white).
/// Up (h = +1): (gain, rise width): the remaining distance to white shrinks by `gain * smoothstep`.
/// Both are linear in the key.
/// Up gain 0.85 -> 0.5 (4.31, user: Tono luci Hard "alza troppo le luci e le brucia"): at Hard (key 0.5, app.js TONE_HI) the
/// distance to white shrank by up to 42 %, so the tones above u 0.6 kept 57 % of their separation and white fur / clouds went
/// flat. Now 25 %: they keep 75 %, the lights still rise (+0.12 of the upper range at u 0.5, was +0.20). Any lift with a fixed
/// white compresses somewhere; a bump that returns to zero at white was tried and compresses its falling part harder (slope
/// 0.16-0.38). Brightness itself is Densità's.
const HIGHLIGHT_UP: (f64, f64) = (0.5, 0.6);
/// Highlights key down (Tono luci Soft): the upper half of the curve (above mid grey) becomes a softer sigmoid, steepness
/// `a * SOFT_FULL^s` (s = -key), C1 at mid grey and reaching the same white at the end of the range, so the lights come down
/// and the top stops get more of the output (the Frontier's steep sigmoid packs +2.5..+5 EV into its last ~4 L*: a white cat's
/// fur in sun or a cloud lose their local contrast there, user 2026-11-14). Mid grey and shadows untouched, hue kept (a curve,
/// the same for R G B). The film is not what flattens the lights: its density per EV stays on the straight line up to +5 EV
/// (gamma 0.43 at mid grey, 0.36-0.45 at +2..+5, the 4.28 shoulder); the scanner's curve is (dL*/dD 167 at mid grey, 44 / 21 / 8
/// at +2 / +3 / +4 EV). History: until 4.46 a bump subtracted from the output above mid grey (grey, flat lights); 4.47-4.55 the
/// negative's mean density compressed above the curve's level 0.6 (SOFT_FROM / SOFT_TO / SOFT_RANGE), which compressed the
/// lights it meant to open: L* per EV at +2 / +3 / +4 EV over mid grey (neutral ramp, sf-eval, v4 Frontier at D+1 Hard1,
/// AutoSetup of the chart frame; scratch hl/ramp.py) Standard 5.0 / 1.8 / 0.8, that Soft 4.0 / 1.6 / 1.3.
/// SOFT_FULL: the upper half's steepness ratio at the full key (-1); the app's Soft (key -0.5, look.js TONE_HI) gets
/// SOFT_FULL^0.5 = 0.54, a 11.15 -> 6.0 (a choice on the prototype, scratch hl/proto.py). Same ramp, with V4_FRONTIER's white
/// top: Standard 5.4 / 3.6 / 1.0, Soft 6.3 / 4.1 / 3.9 (at +2.5 / +3.5: 5.1 / 2.2 -> 4.8 / 4.8); the price is the mid lights,
/// +1 EV 11.2 -> 10.1 and L* 83.8 -> 79.2 (a white cat's fur at +1.3 EV, IDG_20261008_160856_907: detail Standard 11.4, Soft
/// 10.4, the 4.47 Soft 9.3).
const SOFT_FULL: f64 = 0.29;
/// A softer half than this cannot leave mid grey with the curve's own slope and still end on white (the limit is an
/// exponential approach, slope a / (1 - e^-a/2) at mid grey): the steepness stays this much above that limit (a margin for
/// the solve, not a look choice; reached only by keys below about -0.6, past the app's Soft).
const SOFT_FLOOR: f64 = 1.02;
/// The tone the density and contrast keys turn about: sRGB-encoded level 0.5 (L* 53, print density 0.67), a little over mid grey, inside the
/// 0.5-0.7 Fuji's US6101273A gives for its range compression (about skin). Chosen there by measure: on 8 raws the frame's mean L* moves least
/// between Soft 2 and Hard 5 (+0.4 .. -0.3; at density 0.6, L* 57: +0.9 .. -0.8).
const PIVOT: f64 = 0.5;
/// How fast the density key fades on the side it pushes against, `room^EXPOSURE_FADE`: up, the lights towards white; down, the shadows towards black.
/// The other side moves whole, as with a longer or shorter exposure: up is what opens a dark subject (faded at both ends, as Fuji's EP0691627B1
/// blends a gradation correction, +3 left rocks in shade closed). The power is a choice: on 8 raws a plain shift at -3 steps put 7.4 % more of the
/// frame under L* 3, one that fades 1.2 %. The app's +-9 steps stay increasing (slope >= 0.27).
const EXPOSURE_FADE: i32 = 3;
/// How fast the contrast key fades towards black and white, powers of `room`: softer; harder, below the pivot; harder, above it. A harder print deepens
/// the shadows and spares the lights (the sky). A choice on 8 raws, to keep the key's reach on every picture: a power growing with the key held
/// both ends so still that Hard 5 added nothing on a frame of dark rocks and bright sky (spread of L* +0.3 on one, where Hard 5 before 8.4 gave +2.9).
const GRAD_FADE: [f64; 3] = [1.25, 2.0, 2.5];
/// The channel gaps' gain with the contrast key, `(1 + c)^GRAD_GAP`: a harder print is more saturated. The value keeps the chroma the key
/// had before 8.4 (mean chroma on 8 raws, Soft 2 x0.97, Hard 2 x1.02, Hard 5 x1.02; before 0.99, 1.02, 0.99). One gain at every level: hues stay, every channel stays increasing.
const GRAD_GAP: f64 = 0.25;
/// Shadow key: what it adds to the deepest tones' light over the machine's black at the full key, lighter and darker; it dies out at `PIVOT`. Choices
/// on 8 raws, for the reach of the key before 8.5 (at L* 11, +4 and -3), which added or took the same black from every tone: up, the blacks went
/// milky; down, 15 % of the frame fell under L* 2 (4 % now, 0.3 at 0).
const SHADOW_GAIN: (f64, f64) = (1.0, -0.7);
/// Contrast key limits within which the print stays increasing (the app's go from -0.39 to 0.65).
const GRAD_LIMITS: (f64, f64) = (-1.0, 1.2);
/// Whites key: max shift of the normalized density (`WHITES_SHIFT`), acting from `WHITES_REACH`
/// below the shoulder knee up to the top of the range.
const WHITES_SHIFT: f64 = 0.12;
const WHITES_REACH: f64 = 0.1;

const IDENTITY: [[f64; 3]; 3] = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
const LUMA: [f64; 3] = [0.2126, 0.7152, 0.0722];
/// Chroma-preserving highlights: encoded level where the blend starts / is complete, gain on
/// the mid-tone slope used for the channel gaps, and the largest pull on one channel.
const CHROMA_FROM: f64 = 0.5;
const CHROMA_TO: f64 = 0.7;
const CHROMA_SLOPE_GAIN: f64 = 2.0;
const CHROMA_MAX_STEP: f64 = 0.03;
const FIRST_WL_NM: f64 = 380.0;
const STEP_WL_NM: f64 = 5.0;

fn srgb_decode(v: f64) -> f64 {
    srgb_decode_by(v, |x| x.powf(2.4))
}

/// The sRGB decode with `pow24` for x^2.4.
fn srgb_decode_by(v: f64, pow24: impl Fn(f64) -> f64) -> f64 {
    if v <= 0.04045 { v / 12.92 } else { pow24((v + 0.055) / 1.055) }
}

fn srgb_encode(v: f64) -> f64 {
    srgb_encode_by(v, |x| x.powf(1.0 / 2.4))
}

/// The sRGB encode with `root24` for x^(1/2.4).
fn srgb_encode_by(v: f64, root24: impl Fn(f64) -> f64) -> f64 {
    if v <= 0.0031308 { 12.92 * v } else { 1.055 * root24(v) - 0.055 }
}

/// Grey-ramp exposures of the film-type fit: EVs (scene grey = 0.18 * 2^ev), the middle
/// one is 18 % grey at ev 0.
pub fn ramp_evs(m: &FrontierModelParams) -> Vec<f64> {
    let n = (m.setup_fit_steps.max(3) | 1) as usize;
    (0..n)
        .map(|i| -m.setup_fit_ev + 2.0 * m.setup_fit_ev * i as f64 / (n - 1) as f64)
        .collect()
}

/// The film's dye spectral densities (per wavelength: c, m, y) and its base density, on the
/// 380-780 nm / 5 nm grid; NaN where the profile's dye data does not reach (UV/NIR edges).
pub fn film_spectra(film: &Profile) -> (Vec<[f64; 3]>, Vec<f64>) {
    let cd: Vec<[f64; 3]> = film
        .data
        .channel_density
        .iter()
        .take(N_WAVELENGTHS)
        .map(|r| {
            [
                r.first().copied().unwrap_or(0.0),
                r.get(1).copied().unwrap_or(0.0),
                r.get(2).copied().unwrap_or(0.0),
            ]
        })
        .collect();
    let base: Vec<f64> = (0..cd.len())
        .map(|i| film.data.base_density.get(i).copied().unwrap_or(0.0))
        .collect();
    (cd, base)
}

/// Per-wavelength weights of three Gaussian bands (peak, FWHM in nm), each normalised to sum 1:
/// how a scanner's (or a densitometer's) channel c reads the film's transmittance. Wavelengths
/// without dye data carry no weight (the bands are narrow).
pub fn band_weights(cd: &[[f64; 3]], base: &[f64], peak_nm: [f64; 3], fwhm_nm: [f64; 3]) -> Vec<[f64; 3]> {
    let n = cd.len();
    let valid: Vec<bool> = (0..n)
        .map(|i| base[i].is_finite() && cd[i].iter().all(|v| v.is_finite()))
        .collect();
    let mut weights = vec![[0.0f64; 3]; n];
    for c in 0..3 {
        let sigma = |fwhm: f64| fwhm / (2.0 * (2.0 * std::f64::consts::LN_2).sqrt());
        let s = sigma(fwhm_nm[c]).max(1e-6);
        let mut sum = 0.0;
        for (i, w) in weights.iter_mut().enumerate() {
            let wl = FIRST_WL_NM + STEP_WL_NM * i as f64;
            let z = (wl - peak_nm[c]) / s;
            w[c] = if valid[i] { (-0.5 * z * z).exp() } else { 0.0 };
            sum += w[c];
        }
        for w in weights.iter_mut() {
            w[c] /= sum;
        }
    }
    weights
}

/// Band transmittance `T_c = sum_l w_c(l) 10^-(cmy . cd(l) + base(l))` of a film density.
pub fn band_transmittance(cd: &[[f64; 3]], base: &[f64], weights: &[[f64; 3]], cmy: [f64; 3]) -> [f64; 3] {
    let mut t = [0.0f64; 3];
    for i in 0..cd.len() {
        let w = &weights[i];
        if w[0] + w[1] + w[2] == 0.0 {
            continue; // no data at this wavelength
        }
        let c = &cd[i];
        let tr = 10f64.powf(-(cmy[0] * c[0] + cmy[1] * c[1] + cmy[2] * c[2] + base[i]));
        t[0] += tr * w[0];
        t[1] += tr * w[1];
        t[2] += tr * w[2];
    }
    t
}

/// A `FilmCharacter` tint at `ev` (linear between the `CHARACTER_TINT_EV` knots, held beyond).
fn tint_at(t: &[f64; 5], ev: f64) -> f64 {
    let x = &CHARACTER_TINT_EV;
    if ev <= x[0] {
        return t[0];
    }
    for i in 1..5 {
        if ev <= x[i] {
            let f = (ev - x[i - 1]) / (x[i] - x[i - 1]);
            return t[i - 1] + f * (t[i] - t[i - 1]);
        }
    }
    t[4]
}

/// Everything that depends on the film and the model constants but not on the
/// operator keys: sensor, D-min, film-type setup.
#[derive(Clone, Debug)]
pub struct FrontierBase {
    cd: Vec<[f64; 3]>,
    base: Vec<f64>,
    weights: Vec<[f64; 3]>,
    pub model: FrontierModelParams,
    pub dmin: [f64; 3],
    pub slope: [f64; 3],
    pub offset: [f64; 3],
    /// Mid-grey density (setup space), the gradation's mid-scale anchor.
    pub d_ref: f64,
    /// Setup-space density change per EV at mid-scale (>0).
    pub d_per_ev: f64,
    /// Per-channel monotone map `Dn_c -> Dn_G` through the grey ramp points
    /// (film-type LUT); empty = the linear `slope`/`offset` fit.
    lut_x: [Vec<f64>; 3],
    lut_y: Vec<f64>,
    /// The grey ramp through the setup (`map_channel`), rising G: what a grey reads at each level (`against_grey`).
    grey: Vec<[f64; 3]>,
    /// The stock's character, put back on the setup densities (`params::FilmCharacter`).
    character: FilmCharacter,
    /// A black-and-white film (one silver image): the machine prints it neutral.
    mono: bool,
}

impl FrontierBase {
    /// `ramp_cmy[i]` is the developed film density of the grey ramp at
    /// `ramp_evs(model)[i]`.
    pub fn new(film: &Profile, model: &FrontierModelParams, character: &FilmCharacter, ramp_cmy: &[[f64; 3]]) -> Self {
        let (cd, base) = film_spectra(film);
        let weights = band_weights(&cd, &base, model.sensor_peak_nm, model.sensor_fwhm_nm);
        let mut b = Self {
            cd,
            base,
            weights,
            model: model.clone(),
            dmin: [0.0; 3],
            slope: [1.0; 3],
            offset: [0.0; 3],
            d_ref: 0.0,
            d_per_ev: 1.0,
            lut_x: [Vec::new(), Vec::new(), Vec::new()],
            lut_y: Vec::new(),
            grey: Vec::new(),
            character: character.clone(),
            mono: film.is_bw(),
        };
        b.dmin = b.raw_density([0.0; 3]);
        b.fit_setup(ramp_cmy);
        for &c in ramp_cmy {
            let d = b.map_channel(b.normalised_density(c));
            if b.grey.last().is_none_or(|k: &[f64; 3]| d[1] > k[1] + 1e-4) {
                b.grey.push(d);
            }
        }
        // the keys' density per EV follows the stock's contrast (an EV of exposure key moves the print as an EV of light)
        b.d_per_ev *= 1.0 + character.contrast;
        b
    }

    /// Sensor densities `D_c` (before D-min removal).
    pub fn raw_density(&self, cmy: [f64; 3]) -> [f64; 3] {
        let t = band_transmittance(&self.cd, &self.base, &self.weights, cmy);
        [
            -t[0].max(self.model.tmin_floor).log10(),
            -t[1].max(self.model.tmin_floor).log10(),
            -t[2].max(self.model.tmin_floor).log10(),
        ]
    }

    /// `Dn_c = D_c - Dmin_c`.
    pub fn normalised_density(&self, cmy: [f64; 3]) -> [f64; 3] {
        let d = self.raw_density(cmy);
        [d[0] - self.dmin[0], d[1] - self.dmin[1], d[2] - self.dmin[2]]
    }

    /// Film-type-setup density `D'_c`, before the keys.
    pub fn setup_density(&self, cmy: [f64; 3]) -> [f64; 3] {
        self.map_setup(self.normalised_density(cmy))
    }

    /// `setup_density` from the sensor density `raw` (`raw_density`) of the same film density.
    pub fn setup_density_of_raw(&self, raw: [f64; 3]) -> [f64; 3] {
        self.map_setup([raw[0] - self.dmin[0], raw[1] - self.dmin[1], raw[2] - self.dmin[2]])
    }

    /// `raw_density` at every node of an `n`^3 grid (`lut_node`), with the spectral sum factored per axis
    /// (`10^-(r a + g b + y c + base) = 10^-(r a + base) 10^-(g b) 10^-(y c)`): a node costs a few multiply-adds per wavelength
    /// instead of a `powf` (equal to `raw_density` to rounding: 4.4e-16 at most on Gold 200, the narrowband scan's f32 GPU table
    /// unchanged bit for bit; a cold narrowband bake 128 -> 28 ms native single-threaded). It is most of a cold scan LUT bake (the
    /// Frontier's: ~12 of ~60 ms) and depends only on the film's spectra, the bands and the domain, not on the film-type setup (which the halation and the development change) nor on
    /// the scanner keys: cached process-wide by those inputs, so a key step, a Halation step or the next photo's engine only redo
    /// the setup map and the encode.
    pub fn raw_density_nodes(&self, data_min: [f64; 3], data_max: [f64; 3], n: usize) -> Arc<Vec<[f64; 3]>> {
        use std::hash::{Hash, Hasher};
        static CACHE: OnceLock<Mutex<HashMap<u64, Arc<Vec<[f64; 3]>>>>> = OnceLock::new();
        // Bounded memory: an entry is n^3 * 24 bytes, 2.82 MB (49^3 at lut_resolution 17). The app holds two band sets (the Frontier's
        // sensor, the narrowband scan) of one film and one domain, and a second film's while it compares: 4 entries, at most
        // ~11.3 MB; a fifth (another domain, film or lut resolution) starts over.
        const MAX_ENTRIES: usize = 4;
        let mut h = std::collections::hash_map::DefaultHasher::new();
        let bits = |v: &[f64], h: &mut std::collections::hash_map::DefaultHasher| v.iter().for_each(|x| x.to_bits().hash(h));
        self.cd.iter().for_each(|c| bits(c, &mut h));
        bits(&self.base, &mut h);
        self.weights.iter().for_each(|w| bits(w, &mut h));
        bits(&[self.model.tmin_floor], &mut h);
        bits(&data_min, &mut h);
        bits(&data_max, &mut h);
        n.hash(&mut h);
        let key = h.finish();
        let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
        if let Some(t) = cache.lock().unwrap().get(&key) {
            return t.clone();
        }
        let lam: Vec<usize> = (0..self.cd.len())
            .filter(|&i| self.weights[i].iter().sum::<f64>() > 0.0)
            .collect();
        let nl = lam.len();
        // axis[a][i * nl + l]: 10^-(v_i cd_a(l)) at the axis' node i (lut_node's coordinates), the base folded into the R axis
        let mut axis = vec![vec![0.0f64; n * nl]; 3];
        for a in 0..3 {
            for i in 0..n {
                let v = data_min[a] + (data_max[a] - data_min[a]) * i as f64 / (n - 1) as f64;
                for (l, &wl) in lam.iter().enumerate() {
                    let base = if a == 0 { 10f64.powf(-self.base[wl]) } else { 1.0 };
                    axis[a][i * nl + l] = 10f64.powf(-v * self.cd[wl][a]) * base;
                }
            }
        }
        let mut t = vec![[0.0f64; 3]; n * n * n];
        t.par_iter_mut().enumerate().for_each(|(idx, d)| {
            let (i, j, k) = (idx / (n * n), (idx / n) % n, idx % n);
            let (e0, e1, e2) = (&axis[0][i * nl..], &axis[1][j * nl..], &axis[2][k * nl..]);
            let mut tr = [0.0f64; 3];
            for (l, &wl) in lam.iter().enumerate() {
                let x = e0[l] * e1[l] * e2[l];
                let w = &self.weights[wl];
                tr[0] += x * w[0];
                tr[1] += x * w[1];
                tr[2] += x * w[2];
            }
            *d = tr.map(|v| -v.max(self.model.tmin_floor).log10());
        });
        let t = Arc::new(t);
        let mut c = cache.lock().unwrap();
        if c.len() >= MAX_ENTRIES {
            c.clear();
        }
        c.insert(key, t.clone());
        t
    }

    /// Film-type setup map of normalised densities `Dn` (linear fit or LUT), then the stock's character.
    fn map_setup(&self, dn: [f64; 3]) -> [f64; 3] {
        self.with_character(self.map_channel(dn))
    }

    /// The stock's character on densities of the bare setup (`map_channel`).
    fn with_character(&self, d: [f64; 3]) -> [f64; 3] {
        if self.character.is_identity() { d } else { self.apply_character(d) }
    }

    /// `params::FilmCharacter` on setup densities: the R / B layers' toe, contrast about mid grey, interimage on the deviations from
    /// neutral, the tint by level. `d_per_ev` already carries the contrast (`new`): the level is read on the stock's own ramp.
    fn apply_character(&self, d: [f64; 3]) -> [f64; 3] {
        let ch = &self.character;
        let toe_from = self.d_ref + CHARACTER_TOE_EV * self.d_per_ev / (1.0 + ch.contrast); // the bare setup's density there
        let toe = |v: f64, k: f64| v + k * (v - toe_from).min(0.0);
        let d = [toe(d[0], ch.toe[0]), d[1], toe(d[2], ch.toe[1])].map(|v| {
            let k = 1.0 + ch.contrast + if v < self.d_ref { ch.shadow_contrast } else { 0.0 };
            self.d_ref + k * (v - self.d_ref)
        });
        let mean = (d[0] + d[1] + d[2]) / 3.0;
        let dev = d.map(|v| v - mean);
        let mut out = d;
        for c in 0..3 {
            out[c] += (0..3).map(|j| ch.matrix[c][j] * dev[j]).sum::<f64>();
        }
        let ev = (out[1] - self.d_ref) / self.d_per_ev;
        out[0] += tint_at(&ch.tint_r, ev);
        out[2] += tint_at(&ch.tint_b, ev);
        out
    }

    /// The setup's per-channel map (linear fit or LUT).
    fn map_channel(&self, dn: [f64; 3]) -> [f64; 3] {
        if self.mono {
            return dn; // one image: nothing to align, and the LUT's slopes beyond the ramp (R and B only) would tint it
        }
        if self.lut_y.is_empty() {
            return [
                self.slope[0] * dn[0] + self.offset[0],
                self.slope[1] * dn[1] + self.offset[1],
                self.slope[2] * dn[2] + self.offset[2],
            ];
        }
        // G is the reference (identity), R and B are mapped onto it
        [self.lut(0, dn[0]), dn[1], self.lut(2, dn[2])]
    }

    /// Piecewise-linear `Dn_c -> Dn_G` through the ramp points (ends extrapolated with the end slopes).
    fn lut(&self, c: usize, d: f64) -> f64 {
        let (x, y) = (&self.lut_x[c], &self.lut_y);
        let n = x.len();
        let i = x.partition_point(|&v| v < d).clamp(1, n - 1);
        if d < x[0] {
            return y[0] + self.model.setup_toe_slope[if c == 0 { 0 } else { 1 }] * (d - x[0]); // below the neutralised range: native slope, offset held
        }
        if d > x[n - 1] {
            return y[n - 1] + self.model.setup_toe_slope[if c == 0 { 0 } else { 1 }] * (d - x[n - 1]);
        }
        let t = (d - x[i - 1]) / (x[i] - x[i - 1]);
        y[i - 1] + t * (y[i] - y[i - 1])
    }

    /// Setup densities (`map_channel`) less what a grey of the same G density deviates from neutral there: 0 deviation for a grey at every level the
    /// ramp covers (its ends held beyond), not only inside the setup's neutralised range.
    fn against_grey(&self, d: [f64; 3]) -> [f64; 3] {
        let g = &self.grey;
        if self.mono || g.len() < 2 {
            return d;
        }
        let i = g.partition_point(|v| v[1] < d[1]).clamp(1, g.len() - 1);
        let (a, b) = (g[i - 1], g[i]);
        let t = ((d[1] - a[1]) / (b[1] - a[1])).clamp(0.0, 1.0);
        std::array::from_fn(|c| d[c] - (a[c] - a[1]) * (1.0 - t) - (b[c] - b[1]) * t)
    }

    fn fit_setup(&mut self, ramp_cmy: &[[f64; 3]]) {
        let evs = ramp_evs(&self.model);
        if ramp_cmy.len() != evs.len() {
            return; // identity setup
        }
        let dn: Vec<[f64; 3]> = ramp_cmy.iter().map(|&c| self.normalised_density(c)).collect();
        let mid = dn.len() / 2;
        let m = dn[mid];
        let mut sgg = 0.0;
        let mut sxx = [0.0f64; 3];
        let mut sxg = [0.0f64; 3];
        for d in &dn {
            let dg = d[1] - m[1];
            sgg += dg * dg;
            for c in 0..3 {
                let dx = d[c] - m[c];
                sxx[c] += dx * dx;
                sxg[c] += dx * dg;
            }
        }
        self.d_ref = m[1];
        // Mid-scale slope: regression of G density on EV through the mid point, over +-2 EV only
        // (a wide ramp would average in the toe and shoulder).
        let (mut sge2, mut see2) = (0.0, 0.0);
        for (d, ev) in dn.iter().zip(&evs) {
            if ev.abs() <= 2.0 + 1e-9 {
                sge2 += (d[1] - m[1]) * ev;
                see2 += ev * ev;
            }
        }
        self.d_per_ev = if sge2.abs() > 1e-12 && sgg > 0.0 { (sge2 / see2).abs().max(1e-3) } else { 1.0 };
        if self.model.setup_lut {
            // Film-type LUT: R and B densities are mapped onto G's along the whole ramp, so a grey
            // scene is neutral at every level the ramp covers, not only at mid-scale.
            // Keep the ramp points where every channel is still rising (toe/shoulder plateaus drop out).
            let mut kept: Vec<[f64; 3]> = Vec::new();
            for (d, ev) in dn.iter().zip(&evs) {
                if ev.abs() > self.model.setup_neutral_ev + 1e-9 {
                    continue;
                }
                if kept.last().is_none_or(|k| (0..3).all(|c| d[c] > k[c] + 1e-4)) {
                    kept.push(*d);
                }
            }
            if kept.len() >= 3 {
                self.lut_x = [kept.iter().map(|d| d[0]).collect(), Vec::new(), kept.iter().map(|d| d[2]).collect()];
                self.lut_y = kept.iter().map(|d| d[1]).collect();
                return;
            }
        }
        for c in 0..3 {
            self.slope[c] = if c == 1 || sxx[c] < 1e-12 { 1.0 } else { sxg[c] / sxx[c] };
            self.offset[c] = self.d_ref - self.slope[c] * m[c];
        }
    }

    /// Encoded positive at the `steps^3` nodes of the density box (r-major, 3 per node): `encode` from the cached sensor
    /// densities of the nodes (`raw_density_nodes`), so a key step costs the setup map and the encode only. Neighbouring nodes
    /// of equal density on the curve (`Stage::on_curve`) are encoded once: a black-and-white film's are a few dozen different greys.
    pub fn node_table(&self, stage: &Stage, data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> Vec<f32> {
        let raw = self.raw_density_nodes(data_min, data_max, steps);
        let curve = CurveTable::of(&stage.curve);
        let mut out = vec![0.0f32; steps * steps * steps * 3];
        out.par_chunks_exact_mut(3 * steps).zip(raw.par_chunks_exact(steps)).for_each(|(row, raw)| {
            let mut last = ([f64::NAN; 3], [0.0f32; 3]);
            for (dst, r) in row.chunks_exact_mut(3).zip(raw) {
                let x = stage.on_curve(self.setup_density_of_raw(*r));
                if x != last.0 {
                    last = (x, stage.encode_f32(x, &curve));
                }
                dst.copy_from_slice(&last.1);
            }
        });
        out
    }

    /// Operator keys resolved to a per-pixel stage.
    pub fn stage(&self, keys: &FrontierParams) -> Stage {
        let m = &self.model;
        let mut shift = [0.0f64; 3];
        for c in 0..3 {
            // a black-and-white film: no cast to take out and no colour balance of the machine, only the operator's CMY (a toning)
            let machine = if self.mono { 0.0 } else { keys.auto[1 + c] as f64 + m.balance_cmy[c] };
            shift[c] = keys.auto[0] as f64 * self.d_per_ev - (keys.cmy[c] as f64 + machine);
        }
        // Highlights key (-1..+1, + = brighter, more open: a smooth bump on the output; - = a softer sigmoid), both above mid
        // grey only, so mid grey and shadows keep the model curve. Exactly the model curve at 0.
        let h = (keys.highlight as f64).clamp(-1.0, 1.0);
        let sh = m.shoulder_sharpness;
        Stage {
            d_ref: self.d_ref,
            range: m.range_density.max(1e-6),
            shift,
            curve: Gradation::solve(m.gradation_a, sh, m).with_highlight(h.max(0.0)).with_soft((-h).max(0.0)),
            exposure: Exposure::new(keys.density as f64 * self.d_per_ev / m.range_density.max(1e-6), m),
            tone: Tone::new(keys.contrast as f64),
            shadow: Shadow::new(keys.shadow as f64, m.black_point),
            mid_slope: {
                let g = Gradation::solve(m.gradation_a, m.shoulder_sharpness, m);
                (g.curve(0.52) - g.curve(0.48)) / 0.04
            },
            sat: (m.saturation * keys.saturation as f64).max(0.0),
            sat_blue: m.saturation_blue,
            blue_shift: m.blue_hue_shift,
            green_shift: m.green_hue_shift,
            sat_warm: m.saturation_warm,
            warm_shift: m.warm_hue_shift,
            hl_neutral: m.highlight_neutral,
            hue_shift: m.hue_shift,
            hue_light: m.hue_lightness.map(|g| g.max(0.0)),
            hue_sat: m.hue_saturation.map(|g| g.max(0.0)),
            vivid_turn: m.vivid_turn,
            deep: m.deep_colour,
            whites: (keys.whites as f64).clamp(-1.0, 1.0),
            whites_x0: Gradation::solve(m.gradation_a, sh, m).knee_x() - WHITES_REACH,
            out: IDENTITY,
        }
    }

    /// Setup-space G density that lands on the paper shoulder knee (zero keys): the
    /// brightest density a large-area highlight may have before it compresses.
    pub fn knee_density(&self) -> f64 {
        let g = Gradation::solve(self.model.gradation_a, self.model.shoulder_sharpness, &self.model);
        self.d_ref + self.model.range_density * (g.knee_x() - 0.5)
    }

    /// sRGB-encoded positive for a film density.
    pub fn encode(&self, cmy: [f64; 3], stage: &Stage) -> [f64; 3] {
        stage.encode(self.setup_density(cmy))
    }
}

/// A `Gradation` as a table of cubics, for the bake: a node reads the curve up to nine times and its exponentials were ~a quarter of the time in
/// wasm. It knows nothing of the formula: a cell where the cubic misses the curve (a knee, a change of formula) reads the curve itself.
struct CurveTable {
    curve: Gradation,
    /// Per cell the cubic's coefficients in 0..1 across it; None: `curve`.
    cells: Vec<Option<[f64; 4]>>,
}

impl CurveTable {
    /// Cells over x = 0..1: the cubic's own error is then ~1e-14 on the app's curves, under `TOLERANCE`.
    const CELLS: usize = 4096;
    /// Largest miss accepted at the points checked: 1000 times under `encode_f32`'s ROUNDING_GUARD.
    const TOLERANCE: f64 = 1e-13;

    /// The table of `curve`, kept until another curve asks (only the highlights key and the model change it: a drag of any other key, and
    /// Auto's trials, build it once).
    fn of(curve: &Gradation) -> Arc<Self> {
        static LAST: Mutex<Option<Arc<CurveTable>>> = Mutex::new(None);
        let mut last = LAST.lock().unwrap();
        match &*last {
            Some(t) if t.curve == *curve => t.clone(),
            _ => last.insert(Arc::new(Self::new(*curve))).clone(),
        }
    }

    fn new(curve: Gradation) -> Self {
        let cells = (0..Self::CELLS).map(|i| {
            let at = |t: f64| curve.curve((i as f64 + t) / Self::CELLS as f64);
            // Newton's cubic through the cell's ends and thirds, in powers of t
            let (y0, y1, y2, y3) = (at(0.0), at(1.0 / 3.0), at(2.0 / 3.0), at(1.0));
            let (d1, d2, d3) = (y1 - y0, y2 - 2.0 * y1 + y0, y3 - 3.0 * y2 + 3.0 * y1 - y0);
            let c = [y0, 3.0 * d1 - 1.5 * d2 + d3, 4.5 * (d2 - d3), 4.5 * d3];
            [1.0 / 6.0, 0.5, 5.0 / 6.0].iter().all(|&t| (Self::cubic(&c, t) - at(t)).abs() <= Self::TOLERANCE).then_some(c)
        });
        Self { curve, cells: cells.collect() }
    }

    #[inline]
    fn cubic(c: &[f64; 4], t: f64) -> f64 {
        c[0] + t * (c[1] + t * (c[2] + t * c[3]))
    }

    /// `curve.curve(x)`, x in 0..1.
    #[inline]
    fn at(&self, x: f64) -> f64 {
        let f = x * Self::CELLS as f64;
        let i = (f as usize).min(Self::CELLS - 1);
        match &self.cells[i] {
            Some(c) => Self::cubic(c, f - i as f64),
            None => self.curve.curve(x),
        }
    }
}

/// Gradation curve: x in 0..1 -> encoded 0..1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gradation {
    a: f64,
    m: f64,
    ys: f64,
    sh: f64,
    bp: f64,
    wp: f64,
    /// `white_top` / `white_top_from` (FrontierModelParams); `top` <= `wp` = off.
    top: f64,
    top_from: f64,
    shoulder_one: f64,
    /// sigmoid at x = 0 and x = 1 (rescale to 0..1)
    s0: f64,
    s1: f64,
    /// Normalized sigmoid level at x = 0.5 (mid grey), where the highlights key starts (set by `with_highlight`).
    ya: f64,
    /// Highlights key: alternative shoulder (knee, sharpness, its white normalization) blended in
    /// above mid grey; `hl_on` is false at 0 (the curve is then untouched).
    hl_on: bool,
    hl: f64,
    /// Highlights key down: the softer upper half (None at 0).
    soft: Option<SoftHalf>,
}

/// Highlights key down (`SOFT_FULL`): above mid grey the level follows its own sigmoid (steepness `a`, midpoint `m`), from the
/// level `o0` at mid grey to white at x = 1, with the curve's slope at mid grey.
#[derive(Clone, Copy, Debug, PartialEq)]
struct SoftHalf {
    a: f64,
    m: f64,
    o0: f64,
}

impl SoftHalf {
    /// sigmoid(x) - sigmoid(y), written so two values near 1 do not cancel.
    fn diff(a: f64, m: f64, x: f64, y: f64) -> f64 {
        let (ex, ey) = ((-a * (x - m)).exp(), (-a * (y - m)).exp());
        (ey - ex) / ((1.0 + ex) * (1.0 + ey))
    }

    /// Slope at x = 0.5 of the sigmoid rescaled to 0..1 over x = 0.5..1; decreasing in `m`.
    fn rel_slope(a: f64, m: f64) -> f64 {
        let e = (-a * (0.5 - m)).exp();
        a * e / ((1.0 + e) * (1.0 + e)) / Self::diff(a, m, 1.0, 0.5)
    }

    /// The half for a curve of steepness `a0` at level `o0` and slope `d0` at mid grey, key `s` (0..1).
    fn new(a0: f64, o0: f64, d0: f64, s: f64) -> Self {
        let rel = d0 / (1.0 - o0).max(1e-9);
        // softest steepness that can still match: the exponential limit a / (1 - e^(-a/2)) = rel (it is 2 at a -> 0)
        let (mut lo, mut hi) = (1e-6f64, a0.max(1.0) * 4.0);
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if mid / (1.0 - (-mid / 2.0).exp()) < rel { lo = mid } else { hi = mid }
        }
        let a = (a0 * SOFT_FULL.powf(s)).max(SOFT_FLOOR * hi);
        let (mut lo, mut hi) = (-20.0f64, 20.0f64);
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if Self::rel_slope(a, mid) > rel { lo = mid } else { hi = mid }
        }
        Self { a, m: 0.5 * (lo + hi), o0 }
    }

    fn at(&self, x: f64) -> f64 {
        self.o0 + (1.0 - self.o0) * Self::diff(self.a, self.m, x, 0.5) / Self::diff(self.a, self.m, 1.0, 0.5)
    }
}

impl Gradation {
    fn new(a: f64, m_mid: f64, sh: f64, p: &FrontierModelParams) -> Self {
        let mut g = Self {
            a,
            m: m_mid,
            ys: p.shoulder_start.clamp(0.0, 0.999),
            sh,
            bp: p.black_point,
            wp: p.white_point,
            top: p.white_top,
            top_from: p.white_top_from.min(p.white_point - 1e-3),   // a ramp of some width (no division by zero)
            shoulder_one: 1.0,
            s0: 1.0 / (1.0 + (a * m_mid).exp()),
            s1: 1.0 / (1.0 + (-a * (1.0 - m_mid)).exp()),
            ya: 0.0,
            hl_on: false,
            hl: 0.0,
            soft: None,
        };
        g.shoulder_one = g.shoulder(1.0);
        g
    }

    /// Midpoint solved so that `curve(0.5) == mid_grey_out`.
    fn solve(a: f64, sh: f64, p: &FrontierModelParams) -> Self {
        let (mut lo, mut hi) = (-2.0f64, 3.0f64);
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            // curve(0.5) decreases as the midpoint grows
            if Self::new(a, mid, sh, p).curve(0.5) > p.mid_grey_out {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        Self::new(a, 0.5 * (lo + hi), sh, p)
    }

    fn shoulder(&self, y: f64) -> f64 {
        Self::shoulder_with(y, self.ys, self.sh)
    }

    fn shoulder_with(y: f64, ys: f64, sh: f64) -> f64 {
        if y <= ys {
            return y;
        }
        let t = (y - ys) / (1.0 - ys);
        // C1 at the knee: slope 1, then compressing; sh -> 0 is the identity.
        let f = if sh < 1e-6 { t } else { (1.0 - (-sh * t).exp()) / sh };
        ys + (1.0 - ys) * f
    }

    /// Highlights key up (`HIGHLIGHT_UP`) applied to the shouldered output above mid grey: h > 0 opens them towards paper
    /// white without a clip (the key down is `with_soft`). Mid grey, shadows and h = 0 are untouched.
    fn with_highlight(mut self, h: f64) -> Self {
        if h == 0.0 {
            return self;
        }
        self.hl_on = true;
        self.hl = h;
        self.ya = self.pre(0.5);
        self
    }

    /// Highlights key down (`SOFT_FULL`), s = -key in 0..1: above mid grey a softer sigmoid to the same white, C1 at mid grey
    /// (level and slope of this curve there). Mid grey, shadows and s = 0 are untouched.
    fn with_soft(mut self, s: f64) -> Self {
        if s <= 0.0 {
            return self;
        }
        let h = 1e-5;
        let d0 = (self.level(0.5 + h) - self.level(0.5 - h)) / (2.0 * h);
        self.soft = Some(SoftHalf::new(self.a, self.level(0.5), d0, s.min(1.0)));
        self
    }

    /// Curve before the shoulder (sigmoid), normalized 0..1.
    fn pre(&self, x: f64) -> f64 {
        let s = |x: f64| 1.0 / (1.0 + (-self.a * (x - self.m)).exp());
        (s(x) - self.s0) / (self.s1 - self.s0)
    }

    /// x at which the sigmoid reaches the shoulder knee (`shoulder_start`).
    fn knee_x(&self) -> f64 {
        let s = |x: f64| 1.0 / (1.0 + (-self.a * (x - self.m)).exp());
        let (mut lo, mut hi) = (0.0f64, 1.0f64);
        for _ in 0..50 {
            let mid = 0.5 * (lo + hi);
            if (s(mid) - self.s0) / (self.s1 - self.s0) < self.ys { lo = mid } else { hi = mid }
        }
        0.5 * (lo + hi)
    }

    /// x at which the curve reaches the output `y`.
    fn x_at(&self, y: f64) -> f64 {
        let (mut lo, mut hi) = (0.0f64, 1.0f64);
        for _ in 0..50 {
            let mid = 0.5 * (lo + hi);
            if self.curve(mid) < y { lo = mid } else { hi = mid }
        }
        0.5 * (lo + hi)
    }

    pub fn curve(&self, x: f64) -> f64 {
        let y = self.bp + (self.wp - self.bp) * self.level(x);
        if self.top > self.wp && y > self.top_from {
            // the top: white_point raised to white_top along a smoothstep from top_from (the curve's own slope at both ends,
            // steeper between: increasing)
            let t = ((y - self.top_from) / (self.wp - self.top_from)).min(1.0);
            return y + (self.top - self.wp) * t * t * (3.0 - 2.0 * t);
        }
        y
    }

    /// The curve's level, 0..1 between the black and white points.
    fn level(&self, x: f64) -> f64 {
        let x = x.clamp(0.0, 1.0);
        if let Some(soft) = &self.soft {
            if x > 0.5 {
                return soft.at(x);
            }
        }
        let y = self.pre(x);
        let mut o = self.shoulder(y) / self.shoulder_one;
        if self.hl_on {
            let sm = |t: f64| {
                let t = t.clamp(0.0, 1.0);
                t * t * (3.0 - 2.0 * t)
            };
            let o0 = self.ya / self.shoulder_one;
            let u = ((o - o0) / (1.0 - o0)).clamp(0.0, 1.0);
            // the remaining distance to white shrinks by g: smooth approach, never past white
            let (gain, rise) = HIGHLIGHT_UP;
            o = 1.0 - (1.0 - o) * (1.0 - self.hl * gain * sm(u / rise));
        }
        o
    }
}

/// Operator keys + model, resolved for the per-pixel encode.
#[derive(Clone, Copy, Debug)]
pub struct Stage {
    d_ref: f64,
    range: f64,
    shift: [f64; 3],
    curve: Gradation,
    /// Shadow key (None at 0).
    shadow: Option<Shadow>,
    sat: f64,
    /// Extra chroma gain on cyan-blue hues (see `FrontierModelParams::saturation_blue`).
    sat_blue: f64,
    /// Hue rotation of the cyan-blue band towards cyan, degrees (see `FrontierModelParams::blue_hue_shift`).
    blue_shift: f64,
    /// Hue rotation of the greens towards yellow, degrees (see `FrontierModelParams::green_hue_shift`).
    green_shift: f64,
    /// Extra chroma gain on the yellow-orange band (see `FrontierModelParams::saturation_warm`).
    sat_warm: f64,
    /// Hue rotation of the yellow-orange band towards red, degrees (see `FrontierModelParams::warm_hue_shift`).
    warm_shift: f64,
    /// Share of the warm chroma removed from pale light tones (see `FrontierModelParams::highlight_neutral`).
    hl_neutral: f64,
    /// Hue rotation per hue, degrees (see `FrontierModelParams::hue_shift`).
    hue_shift: [f64; 6],
    /// Light gain of saturated colours per hue (see `FrontierModelParams::hue_lightness`).
    hue_light: [f64; 6],
    /// Saturation gain per hue (see `FrontierModelParams::hue_saturation`).
    hue_sat: [f64; 6],
    /// A narrow band of vivid colours turned (see `FrontierModelParams::vivid_turn`).
    vivid_turn: VividTurn,
    /// Dark colours (see `FrontierModelParams::deep_colour`).
    deep: DeepColour,
    /// Encoded slope of the gradation at mid grey (the film's mid-tone density -> level slope).
    mid_slope: f64,
    /// Linear sRGB (the model's working primaries) -> linear output primaries.
    out: [[f64; 3]; 3],
    /// Density key (None at 0).
    exposure: Option<Exposure>,
    /// Contrast key (None at 0).
    tone: Option<Tone>,
    /// Whites key and the normalized density where it starts.
    whites: f64,
    whites_x0: f64,
}

/// Whites key: normalized density shift for a pixel of mean density `xm`, 0 below `x0`.
/// - : the whole top comes down (white too); + : a bump that is 0 at the top (no new clip).
fn whites_shift(w: f64, x0: f64, xm: f64) -> f64 {
    let t = ((xm - x0) / (1.0 - x0)).clamp(0.0, 1.0);
    let s = t * t * (3.0 - 2.0 * t);
    w * WHITES_SHIFT * if w < 0.0 { s } else { 4.0 * s * (1.0 - t) }
}

/// The room `v` (0..1) has around `pivot`: 1 there, 0 at the two ends, smooth. The keys fade with its powers.
fn room(v: f64, pivot: f64) -> f64 {
    let u = (v - pivot) / if v > pivot { 1.0 - pivot } else { pivot };
    (1.0 - u * u).max(0.0)
}

/// Density key on the normalized density `x`: the print's longer or shorter exposure, `x + shift`, times `room(x)^EXPOSURE_FADE` past the
/// pivot on the side it goes to: up keeps the whites' texture, down the blacks'. One shift for the three channels, from the pixel's mean: hue kept, greys neutral.
#[derive(Clone, Copy, Debug)]
struct Exposure {
    shift: f64,
    /// `PIVOT` as a normalized density of the machine's curve
    pivot: f64,
}

impl Exposure {
    fn new(shift: f64, m: &FrontierModelParams) -> Option<Self> {
        (shift != 0.0).then(|| Self { shift, pivot: Gradation::solve(m.gradation_a, m.shoulder_sharpness, m).x_at(PIVOT) })
    }

    fn at(&self, x: f64) -> f64 {
        let against = (x > self.pivot) == (self.shift > 0.0);
        x + self.shift * if against { room(x, self.pivot).powi(EXPOSURE_FADE) } else { 1.0 }
    }

    fn apply(&self, x: [f64; 3]) -> [f64; 3] {
        let m = (x[0] + x[1] + x[2]) / 3.0;
        let d = self.at(m) - m;
        x.map(|v| v + d)
    }
}

/// Contrast key on the print's encoded level `y`: `y + c (y - PIVOT) room(y)^n`, slope `1 + c` at the pivot, black and white fixed. It is applied to
/// the pixel's mean level and the channels keep their gaps, scaled by `gap` (per channel, a blue sky's hue turned).
#[derive(Clone, Copy, Debug)]
struct Tone {
    c: f64,
    /// `GRAD_FADE` below and above the pivot
    fade: [f64; 2],
    gap: f64,
}

impl Tone {
    fn new(c: f64) -> Option<Self> {
        let c = c.clamp(GRAD_LIMITS.0, GRAD_LIMITS.1);
        let [soft, shadows, lights] = GRAD_FADE;
        (c != 0.0).then(|| Self { c, fade: if c < 0.0 { [soft; 2] } else { [shadows, lights] }, gap: (1.0 + c).powf(GRAD_GAP) })
    }

    fn at(&self, y: f64) -> f64 {
        y + self.c * (y - PIVOT) * room(y, PIVOT).powf(self.fade[(y > PIVOT) as usize])
    }

    fn apply(&self, y: [f64; 3]) -> [f64; 3] {
        let m = (y[0] + y[1] + y[2]) / 3.0;
        let t = self.at(m);
        y.map(|v| (t + self.gap * (v - m)).clamp(0.0, 1.0))
    }
}

/// Shadow key: a pixel's levels over the machine's black times `1 + gain (1 - y / PIVOT)^2`, `y` their mean, up to `PIVOT`. One factor for the three channels: black stays
/// black, greys neutral, hue kept, and mid grey and the lights are not touched.
#[derive(Clone, Copy, Debug)]
struct Shadow {
    gain: f64,
    /// `black_point`: no tone goes under it, and it does not rise
    black: f64,
}

impl Shadow {
    /// `key` -1 (darker) .. 1 (lighter)
    fn new(key: f64, black: f64) -> Option<Self> {
        let key = key.clamp(-1.0, 1.0);
        (key != 0.0).then(|| Self { gain: if key > 0.0 { key * SHADOW_GAIN.0 } else { -key * SHADOW_GAIN.1 }, black })
    }

    fn apply(&self, y: [f64; 3]) -> [f64; 3] {
        let v = (1.0 - (y[0] + y[1] + y[2]) / 3.0 / PIVOT).max(0.0);
        y.map(|c| self.black + (c - self.black) * (1.0 + self.gain * v * v))
    }
}

impl Stage {
    /// Final conversion to the output primaries (identity for sRGB output).
    pub fn with_output(mut self, m: [[f64; 3]; 3]) -> Self {
        self.out = m;
        self
    }

    /// Setup densities `D'` -> encoded positive RGB (0..1).
    pub fn encode(&self, d: [f64; 3]) -> [f64; 3] {
        self.encode_with(self.on_curve(d), |x| self.curve.curve(x), srgb_decode, srgb_encode)
    }

    /// Setup densities, the density keys added, on the curve's 0..1.
    fn on_curve(&self, d: [f64; 3]) -> [f64; 3] {
        let x = [0, 1, 2].map(|c| 0.5 + (d[c] + self.shift[c] - self.d_ref) / self.range);
        // the density key before the clamp: what was past an end comes back in range first
        self.exposure.map_or(x, |e| e.apply(x)).map(|v| v.clamp(0.0, 1.0))
    }

    /// `encode` (of densities already `on_curve`) rounded to f32, for the GPU's table (~10^5 nodes a bake), with the sRGB curves' powers from a table (`PowTable`: libm's
    /// were ~40 % of the bake in wasm) and the curve from `curve`. They differ from the formulas' in the last digits of an f64: the node is `encode`'s own wherever
    /// that could change its f32, i.e. nearer than `ROUNDING_GUARD` to where the f32 rounds the other way.
    fn encode_f32(&self, x: [f64; 3], curve: &CurveTable) -> [f32; 3] {
        /// 1000 times the tables' own error (`CurveTable::TOLERANCE`): room for what the steps after them make of it. Measured on Gold 200, 7 nodes in
        /// 100 are that near (most have a channel at 0) and are computed twice.
        const ROUNDING_GUARD: f64 = 1e-10;
        static POWERS: OnceLock<(PowTable, PowTable)> = OnceLock::new();
        let (dec, enc) = POWERS.get_or_init(|| (PowTable::new(2.4), PowTable::new(1.0 / 2.4)));
        let o = self.encode_with(x, |x| curve.at(x), |v| srgb_decode_by(v, |x| dec.get(x)), |v| srgb_encode_by(v, |x| enc.get(x)));
        let safe = o.iter().all(|v| (v - ROUNDING_GUARD) as f32 == (v + ROUNDING_GUARD) as f32);
        (if safe { o } else { self.encode_with(x, |x| self.curve.curve(x), srgb_decode, srgb_encode) }).map(|v| v as f32)
    }

    /// `encode` from densities `on_curve`, with these evaluations of the gradation and the sRGB curves.
    fn encode_with(&self, mut x: [f64; 3], curve: impl Fn(f64) -> f64, srgb_decode: impl Fn(f64) -> f64, srgb_encode: impl Fn(f64) -> f64) -> [f64; 3] {
        let mut y = [0.0f64; 3];
        if self.whites != 0.0 {
            // one shift for the three channels (hue kept), from the pixel's mean density; its slope
            // stays far below 3, so every channel stays non-decreasing in its own density
            let d = whites_shift(self.whites, self.whites_x0, (x[0] + x[1] + x[2]) / 3.0);
            x = x.map(|v| (v + d).clamp(0.0, 1.0));
        }
        for c in 0..3 {
            y[c] = curve(x[c]);
        }
        if let Some(tone) = &self.tone {
            y = tone.apply(y);
        }
        if let Some(shadow) = &self.shadow {
            y = shadow.apply(y);
        }
        // Chroma-preserving highlights. The sigmoid and its shoulder flatten the density
        // differences between the channels, so bright saturated colours come out pale.
        // From mid grey up to about the shoulder knee, the channels are pushed towards the
        // gaps the mid-tone slope would give them. Greys (equal x) are untouched.
        let (xm, ym) = ((x[0] + x[1] + x[2]) / 3.0, (y[0] + y[1] + y[2]) / 3.0);
        let t = ((ym - CHROMA_FROM) / (CHROMA_TO - CHROMA_FROM)).clamp(0.0, 1.0);
        let w = t * t * (3.0 - 2.0 * t);
        if w > 0.0 {
            // Spread about the channel mean, each channel's step soft-limited by tanh.
            let cap = CHROMA_MAX_STEP * ((1.0 - ym) / 0.2).clamp(0.05, 1.0);
            let mut e = [0.0f64; 3];
            for c in 0..3 {
                let want = CHROMA_SLOPE_GAIN * self.mid_slope * (x[c] - xm);
                // the step fades with the channel's own curve slope (flat top: no step), which
                // keeps every output channel non-decreasing in its density
                let h = 0.01;
                let sl = ((curve((x[c] + h).min(1.0)) - curve((x[c] - h).max(0.0)))
                    / (((x[c] + h).min(1.0) - (x[c] - h).max(0.0)).max(1e-9)) / self.mid_slope.max(1e-9))
                .clamp(0.0, 1.0);
                e[c] = sl * sl * cap * ((want - (y[c] - ym)) / cap).tanh();
            }
            // smooth max: no channel is pushed up, so the brightest one (and the clipping) stays put
            let em = 0.01 * (e.iter().map(|v| (v / 0.01).exp()).sum::<f64>()).ln();
            for c in 0..3 {
                y[c] = (y[c] + w * (e[c] - em)).clamp(0.0, 1.0);
            }
        }
        // Saturation about the luminance, in linear light (Y-preserving). Scaling
        // about a gamma-encoded luma compressed bright saturated yellows.
        let mut lin = y.map(srgb_decode);
        let l = LUMA[0] * lin[0] + LUMA[1] * lin[1] + LUMA[2] * lin[2];
        let gw = if self.green_shift != 0.0 { green_weight(&lin) } else { 0.0 };
        if gw > 0.0 {
            // greens that are dull (low chroma, low-to-mid luma: woods, shadows) take the full rotation; vivid or light foliage keeps only
            // GREEN_VIVID_KEEP of it
            let wv = 1.0 - (1.0 - smooth(0.03, 0.08, opp_chroma(&lin))) * (1.0 - smooth(0.12, 0.30, l));
            lin = rotate_hue(&lin, l, -self.green_shift * gw * (GREEN_VIVID_KEEP + (1.0 - GREEN_VIVID_KEEP) * (1.0 - wv)));
        }
        if self.blue_shift != 0.0 {
            // mid / deep blues only (deep sky, sea): pale skies near the horizon keep their hue
            let bw = blue_weight(&lin) * (1.0 - smooth(BLUE_SHIFT_L.0, BLUE_SHIFT_L.1, l));
            if bw > 0.0 {
                lin = rotate_hue(&lin, l, -self.blue_shift * bw);
            }
        }
        let ww = if self.sat_warm != 0.0 || self.warm_shift != 0.0 { warm_weight(&lin, l) } else { 0.0 };
        if ww > 0.0 && self.warm_shift != 0.0 {
            lin = rotate_hue(&lin, l, -self.warm_shift * ww * (1.0 - smooth(WARM_VIVID[0], WARM_VIVID[1], rel_chroma(&lin, l))));
        }
        if self.hl_neutral != 0.0 {
            lin = pale_light_neutral(&lin, l, self.hl_neutral);
        }
        if self.hue_shift != [0.0; 6] {
            if let Some(h) = opp_hue(&lin) {
                lin = rotate_hue(&lin, l, knots(h, &self.hue_shift));
            }
        }
        if self.hue_light != [1.0; 6] {
            let w = smooth(HUE_LIGHT_CHROMA.0, HUE_LIGHT_CHROMA.1, opp_chroma(&lin) / l.max(1e-6));
            if let Some(h) = opp_hue(&lin) {
                let k = 1.0 + w * (knots(h, &self.hue_light) - 1.0);
                lin = lin.map(|v| v * k);
            }
        }
        let sat = if self.sat_blue != 0.0 {
            // cyan-blue hues, light ones only: the gain fades out below SAT_BLUE_L (linear luma), so dark blues (the chart's
            // blue sky, deep shadows) keep their chroma while a bright sky gets the full boost
            let t = ((l - SAT_BLUE_L.0) / (SAT_BLUE_L.1 - SAT_BLUE_L.0)).clamp(0.0, 1.0);
            self.sat * (1.0 + self.sat_blue * blue_weight(&lin) * t * t * (3.0 - 2.0 * t))
        } else {
            self.sat
        } * (1.0 + self.sat_warm * ww)
            * if self.hue_sat == [1.0; 6] { 1.0 } else { opp_hue(&lin).map_or(1.0, |h| knots(h, &self.hue_sat)) };
        let lin = vivid_turn(lin.map(|v| (l + sat * (v - l)).clamp(0.0, 1.0)), &self.vivid_turn);
        let lin = deep_colour(lin, &self.deep);
        // Working space = sRGB primaries, whatever the output: only this last matrix
        // (and the sRGB transfer) knows the output space.
        let o = |r: &[f64; 3]| (r[0] * lin[0] + r[1] * lin[1] + r[2] * lin[2]).clamp(0.0, 1.0);
        [srgb_encode(o(&self.out[0])), srgb_encode(o(&self.out[1])), srgb_encode(o(&self.out[2]))]
    }
}

/// Relative chroma ramp (opponent chroma / linear luma) of `hue_lightness`: fitted on the Gold 200 chart frames of a real Frontier
/// (eval/frontier_cp: the excess lightness of saturated colours, none on pastels below 0.1).
const HUE_LIGHT_CHROMA: (f64, f64) = (0.19, 0.66);

/// `v.rem_euclid(360.0)` for -360 < v < 720, the same bits without the division (it was ~5 % of a scan LUT's bake in wasm).
fn deg360(v: f64) -> f64 {
    if v >= 360.0 { v - 360.0 } else if v < 0.0 { v + 360.0 } else { v }
}

/// Hue angle (deg) on the opponent axes of linear light (red 30, yellow 90, green 150, cyan 210, blue 270, magenta 330); None on a grey.
fn opp_hue(lin: &[f64; 3]) -> Option<f64> {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    (o1 * o1 + o2 * o2 >= 1e-12).then(|| deg360(o2.atan2(o1).to_degrees()))
}

/// A per-hue value at hue `h` from its 6 knots (red 30, yellow 90, ... magenta 330 deg): each knot weighs smoothstep(1 - |d| / 60)
/// of its hue distance d, normalised.
fn knots(h: f64, g: &[f64; 6]) -> f64 {
    let (mut sw, mut sg) = (0.0, 0.0);
    for (i, gi) in g.iter().enumerate() {
        let d = (deg360(h - (30.0 + 60.0 * i as f64) + 180.0) - 180.0).abs();
        let w = smooth(0.0, 1.0, 1.0 - d / 60.0);
        sw += w;
        sg += w * gi;
    }
    if sw > 0.0 { sg / sw } else { 0.0 }
}

/// Relative chroma ramp of `VividTurn`: under it greys keep the stock's tint, and their grain. Fitted on six Kodaks' charts for the Noritsu's
/// yellows (eval/frontier_cp/README.md, "Vivid yellows, whites"); the Frontier's green-cyans want it too (wider ones moved pale greys by 1.4 dE00).
const VIVID_CHROMA: (f64, f64) = (0.3, 0.7);

/// Vivid colours of one narrow hue band turned (`VividTurn`), luminance kept.
fn vivid_turn(lin: [f64; 3], t: &VividTurn) -> [f64; 3] {
    if t.shift == 0.0 {
        return lin;
    }
    let Some(h) = opp_hue(&lin) else { return lin };
    let band = smooth(0.0, 1.0, 1.0 - (deg360(h - t.hue + 180.0) - 180.0).abs() / t.width);
    let l = LUMA[0] * lin[0] + LUMA[1] * lin[1] + LUMA[2] * lin[2];
    let c = smooth(VIVID_CHROMA.0, VIVID_CHROMA.1, rel_chroma(&lin, l));
    rotate_hue(&lin, l, t.shift * band * c).map(|v| v.clamp(0.0, 1.0))
}

/// Relative chroma ramp of `DeepColour::lightness`. Over the grain's own chroma in a dark grey (with `HUE_LIGHT_CHROMA` the Noritsu's grain came out 10 %
/// stronger there), under the chart's dark patches' (0.78 and up; their dE00 5.25 -> 5.27).
const DEEP_CHROMA: (f64, f64) = (0.4, 0.8);

/// Dark colours (`DeepColour`): cyans and blues turned towards cyan, saturated colours darker, all duller. The hue bands (opponent
/// hue, `opp_hue`) end between blue and magenta: the chart's dark violets, unlike its other dark patches, are not too light.
fn deep_colour(lin: [f64; 3], d: &DeepColour) -> [f64; 3] {
    let luma = |v: &[f64; 3]| LUMA[0] * v[0] + LUMA[1] * v[1] + LUMA[2] * v[2];
    let l = luma(&lin);
    if l >= d.luma[1] {
        return lin;
    }
    let Some(h) = opp_hue(&lin) else { return lin };
    let w = 1.0 - smooth(d.luma[0], d.luma[1], l);
    let mut lin = rotate_hue(&lin, l, -d.blue_shift * w * smooth(198.0, 223.0, h) * (1.0 - smooth(275.0, 300.0, h)));
    if let Some(h) = opp_hue(&lin) {
        let magenta = smooth(275.0, 300.0, h) * (1.0 - smooth(345.0, 360.0, h));
        let c = smooth(DEEP_CHROMA.0, DEEP_CHROMA.1, rel_chroma(&lin, l));
        lin = lin.map(|v| v * (1.0 + (d.lightness - 1.0) * w * c * (1.0 - magenta)));
    }
    let l = luma(&lin);
    lin.map(|v| (l + (1.0 + (d.saturation - 1.0) * w) * (v - l)).clamp(0.0, 1.0))
}

/// Linear-luma ramp (full below, none above) of the `blue_hue_shift` rotation.
const BLUE_SHIFT_L: (f64, f64) = (0.15, 0.35);

/// Linear-luma ramp (from, to) of the `saturation_blue` gain.
const SAT_BLUE_L: (f64, f64) = (0.06, 0.18);

/// Weight (0..1) of the cyan-blue hue band, from the hue angle on the opponent axes of linear
/// light (red 30, yellow 90, green 150, cyan 210, blue 270, magenta 330 deg): 1 from 223 to 251
/// (cyan, sky), smooth ramps 198-223 and 251-266, 0 elsewhere (skin, reds, yellows, greens,
/// magentas).
fn blue_weight(lin: &[f64; 3]) -> f64 {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    if o1 * o1 + o2 * o2 < 1e-12 {
        return 0.0;
    }
    let h = deg360(o2.atan2(o1).to_degrees());
    let ss = |a: f64, b: f64, x: f64| {
        let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    };
    ss(198.0, 223.0, h) * (1.0 - ss(251.0, 266.0, h))
}

/// Share of `green_hue_shift` kept by vivid / light greens.
const GREEN_VIVID_KEEP: f64 = 0.15;

fn smooth(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Chroma on the opponent axes of linear light.
fn opp_chroma(lin: &[f64; 3]) -> f64 {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    (o1 * o1 + o2 * o2).sqrt()
}

/// Relative chroma (opponent chroma / linear luma) over which `warm_hue_shift` fades out: the rotation is for skin and dull warm
/// tones (relative chroma ~0.4-0.65 on the real Frontier's chart frames), not for vivid amber / golden oranges (1.1-1.6: autumn
/// leaves), which the real Frontier keeps where they are (chart, Gold 0 EV: amber patches 7 deg too red with the full rotation,
/// -0.1 without; user's autumn DNG, IDG_20261029_161142_237: leaves brown instead of gold).
const WARM_VIVID: [f64; 2] = [0.8, 1.1];
fn rel_chroma(lin: &[f64; 3], l: f64) -> f64 {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    (o1 * o1 + o2 * o2).sqrt() / l.max(1e-6)
}

/// Weight (0..1) of the yellow-orange band (golden / orange clouds of a low sun, amber): opponent hue 44-52 up / 80-100 down
/// (skin ~42-45 and pure orange / red below stay), relative chroma (opponent chroma / linear luma) 0.15-0.35 up (greys, cream
/// whites and dull warm interiors stay).
fn warm_weight(lin: &[f64; 3], l: f64) -> f64 {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    let c = (o1 * o1 + o2 * o2).sqrt();
    if c < 1e-9 || l < 1e-6 {
        return 0.0;
    }
    let h = deg360(o2.atan2(o1).to_degrees());
    smooth(44.0, 52.0, h) * (1.0 - smooth(80.0, 100.0, h)) * smooth(0.15, 0.35, c / l)
}

/// Weight (0..1) of the green hue band (same opponent-axis hue angle as `blue_weight`: yellow 90,
/// green 150, cyan 210): smooth ramp 95-120 up, 1 from 120 to 165, ramp 165-195 down, so that yellows
/// (90), skin / reds (< 80) and the cyan-blue band (>= 190, `blue_weight`) are untouched.
fn green_weight(lin: &[f64; 3]) -> f64 {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    if o1 * o1 + o2 * o2 < 1e-12 {
        return 0.0;
    }
    let h = deg360(o2.atan2(o1).to_degrees());
    let ss = |a: f64, b: f64, x: f64| {
        let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    };
    ss(95.0, 120.0, h) * (1.0 - ss(165.0, 195.0, h))
}

/// Pale, light, warm-hued tones (whites that come out cream / yellow: sunlit rails, walls, clouds) lose the share
/// `k * weight` of their chroma, luminance kept. Weights: linear luma ramps up 0.38-0.62 (L* ~68-82: mids stay as they are),
/// chroma 1 below 0.20 and 0 above 0.32 (saturated yellows, skin, oranges untouched), opponent hue 62-74 up / 105-125 down
/// (yellow-orange band only).
fn pale_light_neutral(lin: &[f64; 3], l: f64, k: f64) -> [f64; 3] {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    let c = (o1 * o1 + o2 * o2).sqrt();
    if c < 1e-9 {
        return *lin;
    }
    let ss = |a: f64, b: f64, x: f64| {
        let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    };
    let h = deg360(o2.atan2(o1).to_degrees());
    let w = ss(0.38, 0.62, l) * (1.0 - ss(0.20, 0.32, c)) * ss(62.0, 74.0, h) * (1.0 - ss(105.0, 125.0, h));
    if w <= 0.0 {
        return *lin;
    }
    let f = 1.0 - k * w;
    // yellow-green whites (hue > 72) are also pulled back towards the warm-neutral side (a* -> 0), by up to 0.8 deg per deg, 20 deg
    let (sn, cs) = (-0.8 * k * w * (h - 72.0).clamp(0.0, 25.0)).to_radians().sin_cos();
    let (r1, r2) = (cs * o1 - sn * o2, sn * o1 + cs * o2);
    let m = (lin[0] + lin[1] + lin[2]) / 3.0;
    let (a, b) = (r1 * f * std::f64::consts::FRAC_1_SQRT_2, r2 * f / 6f64.sqrt());
    let mut out = [m + a + b, m - a + b, m - 2.0 * b];
    let lo = LUMA[0] * out[0] + LUMA[1] * out[1] + LUMA[2] * out[2];
    for v in out.iter_mut() {
        *v += l - lo;
    }
    out
}

/// Rotates the chroma of linear RGB `lin` by `deg` degrees on the opponent axes (+ = rising hue angle: yellow
/// -> green -> cyan), keeping the linear luma `l` (Rec.709); the result may leave [0, 1], the caller clamps.
fn rotate_hue(lin: &[f64; 3], l: f64, deg: f64) -> [f64; 3] {
    let o1 = (lin[0] - lin[1]) * std::f64::consts::FRAC_1_SQRT_2;
    let o2 = (lin[0] + lin[1] - 2.0 * lin[2]) / 6f64.sqrt();
    let m = (lin[0] + lin[1] + lin[2]) / 3.0;
    let (s, c) = deg.to_radians().sin_cos();
    let (p1, p2) = (c * o1 - s * o2, s * o1 + c * o2);
    let (a, b) = (p1 * std::f64::consts::FRAC_1_SQRT_2, p2 / 6f64.sqrt());
    let mut out = [m + a + b, m - a + b, m - 2.0 * b];
    let lo = LUMA[0] * out[0] + LUMA[1] * out[1] + LUMA[2] * out[2];
    for v in out.iter_mut() {
        *v += l - lo;
    }
    out
}
/// Film density at node `idx` (r-major: R slowest) of an `n`^3 grid over `data_min..data_max`: the scan LUTs' layout.
pub fn lut_node(data_min: [f64; 3], data_max: [f64; 3], n: usize, idx: usize) -> [f64; 3] {
    let at = |a: usize, i: usize| data_min[a] + (data_max[a] - data_min[a]) * i as f64 / (n - 1) as f64;
    [at(0, idx / (n * n)), at(1, (idx / n) % n), at(2, idx % n)]
}


/// The baked scanner LUT: film density (cmy) -> encoded output (the Frontier's sRGB-encoded positive, or the
/// narrowband scan's encoded band transmittance). One table, read the same way by the GPU (`scan_lut.wgsl`) and the CPU
/// (`apply`): until 6.17 the CPU, so every fit of eval/, read a 17-node PCHIP surface of its own, about 1 dE00 off the app's
/// (eval/frontier_cp/README.md).
pub struct FrontierLut {
    /// The nodes (r-major, 3 per node).
    table: Vec<f32>,
    steps: usize,
    data_min: [f32; 3],
    /// Domain -> grid coordinate (0..steps - 1) per axis.
    inv: [f32; 3],
}

impl FrontierLut {
    pub fn build(
        base: &Arc<FrontierBase>,
        keys: &FrontierParams,
        data_min: [f64; 3],
        data_max: [f64; 3],
        steps: usize,
        out_matrix: [[f64; 3]; 3],
    ) -> Self {
        let stage = base.stage(keys).with_output(out_matrix);
        Self::from_grid(|n| base.node_table(&stage, data_min, data_max, n), data_min, data_max, steps)
    }

    /// A scan LUT of any density -> encoded-output function `f` (the narrowband scan), with the same
    /// node layout, interpolation and density as the Frontier's.
    pub fn from_fn(f: impl Fn([f64; 3]) -> [f64; 3] + Sync, data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> Self {
        let nodes = |n: usize| -> Vec<f32> {
            let mut out = vec![0.0f32; n * n * n * 3];
            out.par_chunks_exact_mut(3).enumerate().for_each(|(idx, dst)| {
                dst.copy_from_slice(&f(lut_node(data_min, data_max, n, idx)).map(|v| v as f32));
            });
            out
        };
        Self::from_grid(nodes, data_min, data_max, steps)
    }

    /// A scan LUT from its node values at an `n`^3 grid (`lut_node`), for callers with per-node tables. `steps`: the setting
    /// `lut_resolution`; the table has three times its cells (at 17 nodes the toe was ~1.5/255 off the direct evaluation).
    pub fn from_grid(nodes: impl Fn(usize) -> Vec<f32>, data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> Self {
        let steps = 3 * (steps - 1) + 1;
        Self {
            table: nodes(steps),
            steps,
            data_min: data_min.map(|v| v as f32),
            inv: [0, 1, 2].map(|c| ((steps - 1) as f64 / (data_max[c] - data_min[c])) as f32),
        }
    }

    /// Node table, `steps` and domain for the GPU's scan pass.
    pub fn gpu_table(&self) -> (&[f32], u32, [f32; 3], [f32; 3]) {
        (&self.table, self.steps as u32, self.data_min, self.inv)
    }

    /// Encoded output for a film density: the GPU's scan pass on the CPU.
    #[inline]
    pub fn apply(&self, cmy: [f64; 3]) -> [f64; 3] {
        trilinear(&self.table, self.steps, self.data_min, self.inv, cmy.map(|v| v as f32)).map(f64::from)
    }
}

/// The GPU scan pass in Rust: `scan_lut.wgsl` line for line (f32 trilinear in
/// the node table, encoded output).
fn trilinear(
    table: &[f32],
    steps: usize,
    data_min: [f32; 3],
    inv: [f32; 3],
    cmy: [f32; 3],
) -> [f32; 3] {
    let top = (steps - 1) as f32;
    let mut i0 = [0usize; 3];
    let mut t = [0f32; 3];
    for c in 0..3 {
        let p = ((cmy[c] - data_min[c]) * inv[c]).clamp(0.0, top);
        i0[c] = (p.floor() as usize).min(steps - 2);
        t[c] = p - i0[c] as f32;
    }
    let node = |i: usize, j: usize, k: usize| {
        let b = ((i * steps + j) * steps + k) * 3;
        [table[b], table[b + 1], table[b + 2]]
    };
    let mix = |a: [f32; 3], b: [f32; 3], t: f32| [0, 1, 2].map(|c| a[c] * (1.0 - t) + b[c] * t);
    let (i, j, k) = (i0[0], i0[1], i0[2]);
    let c00 = mix(node(i, j, k), node(i, j, k + 1), t[2]);
    let c01 = mix(node(i, j + 1, k), node(i, j + 1, k + 1), t[2]);
    let c10 = mix(node(i + 1, j, k), node(i + 1, j, k + 1), t[2]);
    let c11 = mix(node(i + 1, j + 1, k), node(i + 1, j + 1, k + 1), t[2]);
    mix(mix(c00, c01, t[1]), mix(c10, c11, t[1]), t[0])
}


/// AutoSetup (guessed LATD-style structure, see `eval/FRONTIER.md`).
///
/// `cmy` is the developed film density of a thumbnail (`width * height * 3`).
/// Returns `[density_ev, c, m, y]` in the units of `scanner.frontier.auto`: the
/// keys that bring the frame to the mid-scale density (G) and neutral mean
/// colour (grey world relative to G), softened by `k_den`, `k_col`, `strength`
/// and the clamps.
pub fn auto_setup(base: &FrontierBase, cmy: &[f32], width: usize, height: usize) -> [f32; 4] {
    let p: &FrontierAutoParams = &base.model.auto;
    if width == 0 || height == 0 || cmy.len() < width * height * 3 {
        return [0.0; 4];
    }
    // Box downsample to <= thumb_size.
    let ts = p.thumb_size.max(1) as usize;
    let max_dim = width.max(height);
    let (sw, sh) = if max_dim > ts {
        let s = ts as f64 / max_dim as f64;
        (
            ((width as f64 * s).round() as usize).max(1),
            ((height as f64 * s).round() as usize).max(1),
        )
    } else {
        (width, height)
    };
    let bx = ((sw as f64 * p.border_mask_frac).round() as usize).min(sw.saturating_sub(1) / 2);
    let by = ((sh as f64 * p.border_mask_frac).round() as usize).min(sh.saturating_sub(1) / 2);
    // The frame's densities against the film's grey (`against_grey`): its tint beyond the neutralised range is neither the light's cast nor, on the
    // densest channel (`highlight_max_channel`), a brighter highlight (a pale sky darkened the sea's frame by 3 L*).
    let mut px: Vec<[f64; 3]> = Vec::with_capacity(sw * sh);
    // The same pixels before the stock's character: the colour is read there (below).
    let mut bare: Vec<[f64; 3]> = Vec::with_capacity(sw * sh);
    for oy in by..sh - by {
        let y0 = oy * height / sh;
        let y1 = ((oy + 1) * height / sh).max(y0 + 1);
        for ox in bx..sw - bx {
            let x0 = ox * width / sw;
            let x1 = ((ox + 1) * width / sw).max(x0 + 1);
            let mut acc = [0.0f64; 3];
            for y in y0..y1 {
                for x in x0..x1 {
                    let i = (y * width + x) * 3;
                    acc[0] += cmy[i] as f64;
                    acc[1] += cmy[i + 1] as f64;
                    acc[2] += cmy[i + 2] as f64;
                }
            }
            let n = ((y1 - y0) * (x1 - x0)) as f64;
            let d = base.map_channel(base.normalised_density([acc[0] / n, acc[1] / n, acc[2] / n]));
            let d = base.against_grey(d);
            px.push(base.with_character(d));
            bare.push(d);
        }
    }
    if px.is_empty() {
        return [0.0; 4];
    }
    // Exclude G-density outliers (both tails).
    let mut g: Vec<f64> = px.iter().map(|d| d[1]).collect();
    g.sort_by(|a, b| a.total_cmp(b));
    let lo = percentile(&g, p.exclude_pct);
    let hi = percentile(&g, 100.0 - p.exclude_pct);
    let inside = |d: &[f64; 3]| d[1] >= lo && d[1] <= hi;
    let kept: Vec<&[f64; 3]> = px.iter().filter(|d| inside(d)).collect();
    let kept_bare: Vec<&[f64; 3]> = px.iter().zip(&bare).filter(|(d, _)| inside(d)).map(|(_, b)| b).collect();
    let trimmed_mean = |px: &[&[f64; 3]]| -> [f64; 3] {
        std::array::from_fn(|c| {
            let mut v: Vec<f64> = px.iter().map(|d| d[c]).collect();
            v.sort_by(|a, b| a.total_cmp(b));
            let n = v.len();
            let i0 = (p.trim_lo_pct / 100.0 * (n - 1) as f64).floor() as usize;
            let i1 = ((p.trim_hi_pct / 100.0 * (n - 1) as f64).ceil() as usize).min(n - 1);
            let s = &v[i0.min(i1)..=i1];
            s.iter().sum::<f64>() / s.len() as f64
        })
    };
    let mean = trimmed_mean(&kept);
    // Colour: the trimmed mean, or (neutral_sigma > 0) a mean weighted towards near-neutral pixels, before the stock's character:
    // a grey is neutral there on every stock, so what is read (and taken out) is the light's cast, not the stock's grey tint.
    // Real Frontier and Noritsu scans show the stock's tint alike (eval/V4.md 6.2); read after the character (6.0), k_col took
    // 68 % of it out on the Frontier and 115 % on the Noritsu. `bare` holds each pixel against the film's grey of its
    // level (6.11): beyond the setup's neutralised range that grey is not neutral, and its tint, read as the light's, cooled a backlit frame's
    // sky (an all-grey one: Y key -0.02..-0.06).
    let colour = if p.neutral_sigma > 0.0 {
        let (mut acc, mut wsum) = ([0.0f64; 3], 0.0);
        for d in &kept_bare {
            let chroma = (d[0] - d[1]).abs().max((d[2] - d[1]).abs());
            let w = 1.0 / (1.0 + (chroma / p.neutral_sigma).powi(2));
            for c in 0..3 {
                acc[c] += w * d[c];
            }
            wsum += w;
        }
        acc.map(|a| a / wsum)
    } else {
        trimmed_mean(&kept_bare)
    };
    // the cast as the character prints it: its colour against a grey of the same level
    let (cast, grey) = (base.with_character(colour), base.with_character([colour[1]; 3]));
    // The density key in EV: the frame's densities at the stock's own slope, the constants (fitted in one stock's density)
    // at `ref_d_per_ev` (equal when it is 0 or the stock is the fitted one).
    let own = base.d_per_ev;
    let rf = if p.ref_d_per_ev > 0.0 { p.ref_d_per_ev } else { own };
    let ev = |d: f64| (d - base.d_ref) / own;
    let target = p.target_offset / rf;
    let k_den = p.k_den * p.strength;
    let k_col0 = p.k_col * p.strength;
    // Density: bring the trimmed mean to mid-scale, but never past the highlight guard. A lab
    // operator prints for the subject's highlights: the bright, large-area part of the frame
    // (the `highlight_pct` percentile of G, which skips specular points and whiskers) must sit
    // at or below the paper shoulder knee. A backlit white subject on a dark room has a low
    // mean but a dense subject; the mean alone would brighten it into the shoulder. The guard
    // only limits brightening (it can also pull a frame down), and never loosens the mean term.
    // `highlight_weight` > 0 reads the frame partly by its highlights: the key that puts the same percentile on the knee
    // is blended in. Both terms move alike with exposure (compensated in full), but a frame on black (thin mean, normal
    // highlights) is lifted less and a frame with a large bright background is printed darker, as the lab does.
    // The highlights read on G, or (highlight_max_channel) on each pixel's densest channel: a bright saturated subject (an
    // orange: red dense, green mid) sits in the curve's shoulder on R while G reads a mid tone.
    let hi = if p.highlight_max_channel {
        let mut m: Vec<f64> = px.iter().map(|d| d[0].max(d[1]).max(d[2])).collect();
        m.sort_by(|a, b| a.total_cmp(b));
        percentile(&m, p.highlight_pct)
    } else {
        percentile(&g, p.highlight_pct)
    };
    let knee = (base.knee_density() - base.d_ref) / rf;
    let w = p.highlight_weight;
    let mut d_ev = k_den * ((1.0 - w) * (target - ev(mean[1])) + w * (knee - ev(hi)));
    if p.highlight_pct > 0.0 {
        let cap = knee + p.highlight_margin / rf - ev(hi);
        d_ev = d_ev.min(p.strength * cap);
    }
    // thin frames: the lift beyond thin_ev_lo applied in part (thin_lift), before the clamp
    let lo = p.thin_ev_lo;
    if d_ev > lo {
        d_ev = lo + p.thin_lift * (d_ev - lo);
    }
    // low-key frames: a lit subject on a dark field (highlights far over the mean) is lifted in part
    let spread = ev(hi) - ev(mean[1]);
    if d_ev > 0.0 {
        d_ev *= 1.0 - (1.0 - p.lowkey_lift) * smooth(p.lowkey_spread_lo, p.lowkey_spread_hi.max(p.lowkey_spread_lo + 1e-6), spread);
    }
    let dense = if p.clamp_density_dense > 0.0 { p.clamp_density_dense } else { p.clamp_density };
    let d_ev = d_ev.clamp(-dense / rf, p.clamp_density / rf);
    let k_col = thin_k_col(p, d_ev, k_col0);
    let mut out = [d_ev as f32, 0.0, 0.0, 0.0];
    for c in 0..3 {
        let dd = (k_col * ((cast[1] - cast[c]) - (grey[1] - grey[c]))).clamp(-p.clamp_colour, p.clamp_colour);
        out[1 + c] = (-dd) as f32; // a density gain is the opposite colour key
    }
    out
}

/// Colour-correction strength for a frame whose density key lifts `ev` EV: `k_col0` up to `thin_ev_lo`,
/// smoothly `thin_k_col * strength` from `thin_ev_hi` (params.rs: with the default 0 a thin negative's colour is left alone).
fn thin_k_col(p: &FrontierAutoParams, ev: f64, k_col0: f64) -> f64 {
    let t = ((ev - p.thin_ev_lo) / (p.thin_ev_hi - p.thin_ev_lo).max(1e-6)).clamp(0.0, 1.0);
    let t = t * t * (3.0 - 2.0 * t);
    k_col0 + t * (p.thin_k_col * p.strength - k_col0)
}

fn percentile(sorted: &[f64], pct: f64) -> f64 {
    let i = (pct / 100.0 * (sorted.len() - 1) as f64).round() as usize;
    sorted[i.min(sorted.len() - 1)]
}

#[cfg(test)]
mod tests {
    use crate::params::RuntimeParams;
    use crate::pipeline::Pipeline;
    use spektrafilm_gpu::cpu_backend::CpuBackend;
    use spektrafilm_math::image::ImageBuf;
    use spektrafilm_math::precision::from_f64;

    /// Gold 200, frontier scan of the negative; `None` if the web data is absent.
    fn pipeline() -> Option<Pipeline> {
        let dir = crate::test_data_dir();
        let film = crate::profile::load_profile_by_name(&dir, "kodak_gold_200").ok()?;
        let print = crate::profile::load_profile_by_name(&dir, "kodak_portra_endura").ok()?;
        let mut p = RuntimeParams::default();
        p.io.scan_film = true;
        p.io.input_color_space = "sRGB".into();
        p.io.input_cctf_decoding = false;
        p.scanner.model = Some("frontier".into());
        p.scanner.unsharp_mask = [0.0, 0.0];
        p.camera.auto_exposure = false;
        p.film_render.grain.active = false;
        p.film_render.halation.active = false;
        // Neutral-stock structural tests: the calibrated Gold 200 balance / density offset are not under test.
        let m = &mut p.scanner.frontier.model;
        m.balance_cmy = [0.0; 3];
        m.auto.target_offset = 0.0;
        m.sensor_peak_nm = [650.0, 545.0, 445.0];
        m.sensor_fwhm_nm = [45.0, 50.0, 50.0];
        (m.setup_lut, m.setup_fit_ev, m.setup_fit_steps) = (false, 2.0, 9);
        (m.range_density, m.gradation_a, m.mid_grey_out) = (2.0, 4.2, 0.46);
        (m.shoulder_start, m.shoulder_sharpness, m.black_point, m.white_point) = (0.82, 1.6, 0.02, 0.98);
        (m.auto.k_den, m.auto.k_col, m.auto.strength) = (0.8, 0.6, 0.7);
        Pipeline::new_with_spectral(film, print, p, &dir).ok()
    }

    /// `auto.ref_d_per_ev`: the same scene on a stock with a 1.4x steeper grey ramp gets the same density key in EV (the
    /// constants read at the reference slope); unset, the steeper stock is keyed darker. Set to the stock's own slope, the
    /// key is the unset one.
    #[test]
    fn auto_key_in_ev_is_slope_invariant_with_a_reference() {
        let dir = crate::test_data_dir();
        let Ok(film) = crate::profile::load_profile_by_name(&dir, "kodak_gold_200") else { return };
        let mut m = crate::params::FrontierModelParams::default();
        (m.auto.highlight_weight, m.auto.strength, m.auto.k_den) = (0.6, 1.0, 1.0);
        let evs = super::ramp_evs(&m);
        // dye densities linear in EV (a stock), `k` times steeper; the frame: the ramp's -2..+2.5 EV points, 12 x 12 px
        let ramp = |k: f64| -> Vec<[f64; 3]> { evs.iter().map(|ev| [0.9 + 0.20 * k * ev, 0.8 + 0.16 * k * ev, 0.7 + 0.13 * k * ev]).collect() };
        let frame = |r: &[[f64; 3]]| -> Vec<f32> {
            let pts: Vec<&[f64; 3]> = evs.iter().zip(r).filter(|(e, _)| (-2.0..=2.5).contains(*e)).map(|(_, d)| d).collect();
            (0..144).flat_map(|i| pts[i % pts.len()].map(|v| v as f32)).collect()
        };
        let key = |m: &crate::params::FrontierModelParams, k: f64| {
            let r = ramp(k);
            let b = super::FrontierBase::new(&film, m, &Default::default(), &r);
            (super::auto_setup(&b, &frame(&r), 12, 12)[0] as f64, b.d_per_ev)
        };
        let (gold, slope) = key(&m, 1.0);
        let (steep_own, _) = key(&m, 1.4);
        m.auto.ref_d_per_ev = slope;
        let (gold_ref, _) = key(&m, 1.0);
        let (steep_ref, _) = key(&m, 1.4);
        assert!((gold_ref - gold).abs() < 1e-6, "reference = own slope must not move the key: {gold_ref} vs {gold}");
        assert!(steep_own < gold - 0.2, "without a reference the steeper stock should be keyed darker: {steep_own} vs {gold}");
        assert!((steep_ref - gold).abs() < 0.1, "with the reference the keys should agree in EV: {steep_ref} vs {gold}");
    }

    /// A black-and-white film prints neutral at every density, whatever the machine's colour balance and AutoSetup's colour; the
    /// operator's CMY still tones it.
    #[test]
    fn a_black_and_white_film_prints_neutral() {
        let dir = crate::test_data_dir();
        let Ok(film) = crate::profile::load_profile_by_name(&dir, "ilford_hp5") else { return };
        let film = crate::profile::resolve_for_render(film, None);
        let mut m = crate::params::FrontierModelParams::default();
        m.balance_cmy = [0.03, 0.0, -0.05];
        let ramp: Vec<[f64; 3]> = super::ramp_evs(&m).iter().map(|ev| [0.7 + 0.2 * ev, 0.0, 0.0]).collect();
        let b = super::FrontierBase::new(&film, &m, &Default::default(), &ramp);
        let mut keys = crate::params::FrontierParams { auto: [0.0, 0.04, 0.0, -0.06], ..Default::default() };
        let spread = |v: [f64; 3]| v.iter().cloned().fold(f64::MIN, f64::max) - v.iter().cloned().fold(f64::MAX, f64::min);
        for i in 0..20 {
            let v = b.encode([0.1 * i as f64, 0.0, 0.0], &b.stage(&keys));
            assert!(spread(v) < 1e-6, "density {i}: {v:?}");
        }
        keys.cmy = [0.0, 0.0, 0.1];
        assert!(spread(b.encode([0.7, 0.0, 0.0], &b.stage(&keys))) > 0.01, "the operator's Y key should tone it");
    }

    /// `FilmCharacter`: the interimage matrix leaves a grey alone (zero deviations), the tint moves R / B only and by its level,
    /// contrast pivots on mid grey; the identity character is the bare setup.
    #[test]
    fn character_matrix_spares_greys_tint_follows_level() {
        let dir = crate::test_data_dir();
        let Ok(film) = crate::profile::load_profile_by_name(&dir, "kodak_gold_200") else { return };
        let m = crate::params::FrontierModelParams::default();
        let mk = |ch: &crate::params::FilmCharacter| super::FrontierBase::new(&film, &m, ch, &[]);
        let bare = mk(&Default::default());
        let grey = |b: &super::FrontierBase, ev: f64| [b.d_ref + ev * b.d_per_ev; 3];
        let mut ch = crate::params::FilmCharacter::default();
        ch.matrix = [[0.2, -0.1, -0.1], [-0.1, 0.2, -0.1], [-0.1, -0.1, 0.2]];
        let b = mk(&ch);
        let g = grey(&b, 1.0);
        assert_eq!(b.apply_character(g), g, "the matrix must not move a grey");
        let c = b.apply_character([g[0] + 0.1, g[1], g[2] - 0.1]);
        assert!(c[0] > g[0] + 0.1 && c[2] < g[2] - 0.1, "the matrix should push a colour's deviation: {c:?}");
        ch = Default::default();
        ch.tint_r = [0.0, 0.0, 0.0, 0.0, 0.1];
        let b = mk(&ch);
        let (lo, hi) = (b.apply_character(grey(&b, -1.0)), b.apply_character(grey(&b, 3.0)));
        assert_eq!(lo, grey(&b, -1.0), "no tint below the knot that carries it");
        assert!((hi[0] - grey(&b, 3.0)[0] - 0.1).abs() < 1e-12 && hi[1] == grey(&b, 3.0)[1] && hi[2] == grey(&b, 3.0)[2]);
        ch = Default::default();
        ch.contrast = 0.2;
        let b = mk(&ch);
        assert!((b.d_per_ev - 1.2 * bare.d_per_ev).abs() < 1e-12, "the level is read on the stock's steeper ramp");
        let mid = [b.d_ref; 3];
        assert_eq!(b.apply_character(mid), mid, "contrast pivots on mid grey");
        let up = b.apply_character([b.d_ref + 0.5; 3]);
        assert!((up[1] - b.d_ref - 0.6).abs() < 1e-12, "contrast 0.2 scales a density step by 1.2: {up:?}");
    }

    #[test]
    fn character_toe_bends_only_its_own_thin_layer() {
        let dir = crate::test_data_dir();
        let Ok(film) = crate::profile::load_profile_by_name(&dir, "kodak_gold_200") else { return };
        let mut ch = crate::params::FilmCharacter::default();
        ch.toe = [0.5, -0.2];
        let b = super::FrontierBase::new(&film, &crate::params::FrontierModelParams::default(), &ch, &[]);
        let at = |ev: f64| b.d_ref + ev * b.d_per_ev;
        assert_eq!(b.apply_character([at(-1.4); 3]), [at(-1.4); 3], "nothing above the toe");
        let (g, e) = (b.apply_character([at(-2.5); 3]), b.d_per_ev); // 1 EV into the toe
        assert!((g[0] - at(-2.5) + 0.5 * e).abs() < 1e-12 && (g[2] - at(-2.5) - 0.2 * e).abs() < 1e-12, "slopes 1.5 / 0.8: {g:?}");
        assert!((g[1] - at(-2.5)).abs() < 1e-12, "G has none");
        let red = b.apply_character([at(0.5), at(-2.5), at(-2.5)]);
        assert!((red[0] - at(0.5)).abs() < 1e-12, "a layer the colour exposes keeps its density, whatever G's level: {red:?}");
    }

    fn grey_row(evs: &[f64]) -> ImageBuf {
        let data = evs
            .iter()
            .flat_map(|ev| [from_f64(0.18 * 2f64.powf(*ev)); 3])
            .collect();
        ImageBuf::from_data(evs.len() as u32, 1, data)
    }

    #[test]
    fn highlight_key_is_monotone_directional_and_identity_at_zero() {
        let p = crate::params::FrontierModelParams::default();
        let mk = |h: f64| {
            super::Gradation::solve(p.gradation_a, p.shoulder_sharpness, &p).with_highlight(h)
        };
        let base = mk(0.0);
        for i in 0..=100 {
            let x = i as f64 / 100.0;
            assert_eq!(base.curve(x).to_bits(), super::Gradation::solve(p.gradation_a, p.shoulder_sharpness, &p).curve(x).to_bits());
        }
        for h in [0.5f64, 1.0] {
            let g = mk(h);
            let mut prev = -1.0;
            for i in 0..=2000 {
                let y = g.curve(i as f64 / 2000.0);
                assert!(y >= prev - 1e-12, "not monotone at h={h} i={i}");
                prev = y;
            }
            assert!((g.curve(0.5) - base.curve(0.5)).abs() < 1e-9, "mid grey moved at h={h}");
            assert!((g.curve(0.2) - base.curve(0.2)).abs() < 1e-9, "shadow moved at h={h}");
            for x in [0.75, 0.85, 0.95] {
                let d = g.curve(x) - base.curve(x);
                assert!(d * h > 0.0, "wrong direction at h={h} x={x} d={d}");
            }
            if h == 1.0 {
                // strong key: the biggest highlight move is >= 0.10 in encoded level
                let big = (0..=100).map(|i| g.curve(i as f64 / 100.0) - base.curve(i as f64 / 100.0)).fold(0.0f64, f64::max);
                assert!(big >= 0.10, "highlight key too weak at h={h}: {big}");
            }
        }
    }

    /// Highlights key down (a softer sigmoid above mid grey): identity at 0, mid grey and shadows kept, C1 at mid grey, the same
    /// white at x = 1, increasing, the lights lower and the top of the range steeper than the standard curve.
    #[test]
    fn soft_highlights_soften_the_upper_half_and_keep_the_rest() {
        let mut p = crate::params::FrontierModelParams::default();
        (p.gradation_a, p.shoulder_start, p.shoulder_sharpness, p.white_point) = (11.15, 0.95, 0.0, 0.97);   // the v4 Frontier's shape
        (p.white_top, p.white_top_from) = (1.0, 0.92);
        for model in [crate::params::FrontierModelParams::default(), p] {
            let base = super::Gradation::solve(model.gradation_a, model.shoulder_sharpness, &model);
            assert_eq!(base.with_soft(0.0).curve(0.8).to_bits(), base.curve(0.8).to_bits());
            for s in [0.25f64, 0.5, 1.0] {
                let g = base.with_soft(s);
                let mut prev = -1.0;
                for i in 0..=2000 {
                    let y = g.curve(i as f64 / 2000.0);
                    assert!(y >= prev - 1e-12, "not monotone at s={s} i={i}");
                    prev = y;
                }
                for x in [0.1, 0.3, 0.5] {
                    assert!((g.curve(x) - base.curve(x)).abs() < 1e-12, "mids / shadows moved at s={s} x={x}");
                }
                assert!((g.curve(1.0) - base.curve(1.0)).abs() < 1e-9, "white moved at s={s}");
                let h = 1e-4;
                let (left, right) = ((g.curve(0.5) - g.curve(0.5 - h)) / h, (g.curve(0.5 + h) - g.curve(0.5)) / h);
                assert!((right / left - 1.0).abs() < 2e-3, "not C1 at mid grey at s={s}: {left} {right}");
                assert!(g.curve(0.7) < base.curve(0.7), "lights not lower at s={s}");
                let top = |c: &super::Gradation| c.curve(0.95) - c.curve(0.85);
                assert!(top(&g) > top(&base), "top of the range not steeper at s={s}");
            }
        }
    }

    /// White top: nothing below `white_top_from`, the end of the range on `white_top`, increasing, steeper in between.
    #[test]
    fn white_top_raises_only_the_top() {
        let mut p = crate::params::FrontierModelParams::default();
        (p.gradation_a, p.shoulder_start, p.shoulder_sharpness, p.white_point) = (11.15, 0.95, 0.0, 0.97);
        let base = super::Gradation::solve(p.gradation_a, p.shoulder_sharpness, &p);
        (p.white_top, p.white_top_from) = (1.0, 0.92);
        let g = super::Gradation::solve(p.gradation_a, p.shoulder_sharpness, &p);
        let mut prev = -1.0;
        for i in 0..=2000 {
            let x = i as f64 / 2000.0;
            let (y, y0) = (g.curve(x), base.curve(x));
            assert!(y >= prev - 1e-12, "not monotone at {x}");
            prev = y;
            if y0 <= 0.92 {
                assert_eq!(y.to_bits(), y0.to_bits(), "moved below white_top_from at {x}");
            }
        }
        assert!((g.curve(1.0) - 1.0).abs() < 1e-12 && (base.curve(1.0) - 0.97).abs() < 1e-12);
        let top = |c: &super::Gradation| c.curve(0.95) - c.curve(0.85);
        assert!(top(&g) > top(&base));
    }

    /// Densità and Gradazione, on every step of the app's sliders (web/lib/look.js) and past them: nothing at 0, the end each pushes against where it was, the
    /// levels in order and each one moving, no jump of slope at the pivot, and texture left everywhere.
    #[test]
    fn density_and_contrast_keys_are_smooth_increasing_and_keep_the_ends() {
        let m = crate::params::FrontierModelParams::default();
        assert!(super::Tone::new(0.0).is_none() && super::Exposure::new(0.0, &m).is_none());
        let check = |f: &dyn Fn(f64) -> f64, pivot: f64, least: f64, what: &str| {
            let h = 1e-4;
            for i in 0..10000 {
                let (a, b) = (i as f64 * h, (i + 1) as f64 * h);
                assert!((f(b) - f(a)) / h >= least, "{what}: slope {} at {a}", (f(b) - f(a)) / h);
            }
            let slope = |x: f64| (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
            assert!((slope(pivot + 1e-4) - slope(pivot - 1e-4)).abs() < 1e-2, "{what}: a corner at the pivot");
        };
        let mut last = f64::NEG_INFINITY;
        for n in -3..=5 {
            let c = 0.13 * n as f64;
            let at = |y: f64| super::Tone::new(c).map_or(y, |t| t.at(y));
            check(&at, super::PIVOT, 0.35, &format!("contrast {c}"));
            assert!(at(0.0).abs() < 1e-12 && (at(1.0) - 1.0).abs() < 1e-12, "contrast {c}: an end moved");
            assert_eq!(at(super::PIVOT), super::PIVOT);
            let spread = at(0.7) - at(0.37);
            assert!(spread > last + 0.01, "contrast {c} does not show");
            last = spread;
        }
        for c in [super::GRAD_LIMITS.0, super::GRAD_LIMITS.1] {
            let t = super::Tone::new(c).unwrap();
            check(&|y| t.at(y), super::PIVOT, -1e-9, &format!("contrast {c}"));
        }
        for n in -9..=9 {
            // 1/4 EV a step, 0.088 of the range per EV (the v4 Frontier on Gold 200)
            let e = super::Exposure::new(0.25 * 0.088 * n as f64, &m);
            let pivot = e.map_or(0.5, |e| e.pivot);
            check(&|x| e.map_or(x, |e| e.at(x)), pivot, 0.25, &format!("density {n}"));
            let end = if n > 0 { 1.0 } else { 0.0 };
            assert!((e.map_or(end, |e| e.at(end)) - end).abs() < 1e-12, "density {n}: the end it goes to moved");
        }
    }

    #[test]
    fn density_and_contrast_keys_keep_greys_hues_and_each_channel_in_order() {
        let m = crate::params::FrontierModelParams::default();
        for c in [-0.5, 0.33, 0.65, 1.2] {
            let (t, e) = (super::Tone::new(c).unwrap(), super::Exposure::new(0.2 * f64::signum(c), &m).unwrap());
            let s = super::Shadow::new(c, m.black_point).unwrap();
            for (what, map) in [("contrast", &(|v| t.apply(v)) as &dyn Fn([f64; 3]) -> [f64; 3]), ("density", &|v| e.apply(v)), ("shadow", &|v| s.apply(v))] {
                let g = map([0.6; 3]);
                assert!(g[0] == g[1] && g[1] == g[2], "{what} {c}: grey tinted");
                let v = map([0.45, 0.55, 0.6]);
                assert!(((v[1] - v[0]) / (v[2] - v[1]) - 2.0).abs() < 1e-9, "{what} {c}: hue turned");
                for i in 0..=20 {
                    for j in 0..=20 {
                        let mut prev = f64::NEG_INFINITY;
                        for n in 0..=400 {
                            let v = map([n as f64 / 400.0, i as f64 / 20.0, j as f64 / 20.0])[0];
                            assert!(v >= prev - 1e-12, "{what} {c}: channel fell at {n} {i} {j}");
                            prev = v;
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn whites_key_moves_only_the_top_and_keeps_channels_monotone() {
        let p = crate::params::FrontierModelParams::default();
        let x0 = super::Gradation::solve(p.gradation_a, p.shoulder_sharpness, &p).knee_x() - super::WHITES_REACH;
        assert!(x0 > 0.55 && x0 < 0.9, "knee x0={x0}");
        for w in [-1.0f64, -0.5, 0.5, 1.0] {
            assert_eq!(super::whites_shift(w, x0, 0.5), 0.0, "mid grey moved");
            assert_eq!(super::whites_shift(w, x0, x0), 0.0);
            let top = super::whites_shift(w, x0, 1.0);
            if w > 0.0 { assert!(top.abs() < 1e-12, "white moved at w={w}") } else { assert!(top < 0.0) }
            assert!(super::whites_shift(w, x0, 0.5 * (x0 + 1.0)) * w > 0.0, "wrong direction at w={w}");
            // channel c: x_c + shift(mean); the mean moves by 1/3 of x_c
            let mut prev = f64::NEG_INFINITY;
            for n in 0..=1000 {
                let xc = n as f64 / 1000.0;
                let v = xc + super::whites_shift(w, x0, (xc + 2.0 * 0.9) / 3.0);
                assert!(v >= prev, "channel fell at w={w} xc={xc}");
                prev = v;
            }
        }
    }

    #[test]
    fn saturated_warm_highlight_keeps_hue_and_chroma() {
        let Some(p) = pipeline() else { return };
        let fr = p.frontier().unwrap();
        let stage = |on: bool| {
            let mut st = fr.base.stage(&p.params.scanner.frontier);
            if !on {
                st.mid_slope = 0.0;
            }
            st
        };
        // warm highlight: R at the top of the range, G and B progressively lower in density
        let d = |st: &super::Stage| st.encode([fr.base.knee_density() + 0.25, fr.base.knee_density() - 0.05, fr.base.knee_density() - 0.3]);
        let (on, off) = (d(&stage(true)), d(&stage(false)));
        let chroma = |v: [f64; 3]| v[0] - v[2];
        assert!(on[0] >= on[1] && on[1] >= on[2], "hue order kept: {on:?}");
        assert!(chroma(on) >= chroma(off) - 1e-9, "chroma kept: {on:?} vs {off:?}");
        assert!(on.iter().all(|v| (0.0..=1.0).contains(v)));
        // greys untouched
        let g = stage(true).encode([fr.base.knee_density(); 3]);
        assert!((g[0] - g[1]).abs() < 1e-9 && (g[1] - g[2]).abs() < 1e-9);
    }

    #[test]
    fn grey_ramp_is_neutral_at_mid_scale_after_setup() {
        let Some(p) = pipeline() else { return };
        let fr = p.frontier().expect("frontier active");
        assert!(fr.base.d_ref > 0.3 && fr.base.d_per_ev > 0.05);
        let out = p.process(grey_row(&[0.0]), &CpuBackend);
        let (r, g, b) = (out.data[0] as f64, out.data[1] as f64, out.data[2] as f64);
        assert!((r - g).abs() < 2e-3 && (b - g).abs() < 2e-3, "mid grey not neutral: {r} {g} {b}");
        assert!((g - 0.46).abs() < 0.01, "mid grey should land on mid_grey_out: {g}");
        // The setup slope is only anchored: the ramp ends are near, not exactly, neutral.
        let ends = p.process(grey_row(&[-2.0, 2.0]), &CpuBackend);
        for px in ends.data.chunks(3) {
            assert!((px[0] - px[2]).abs() < 0.08, "ramp ends far from neutral: {px:?}");
        }
    }

    #[test]
    fn vivid_turn_turns_only_its_band_and_never_folds_the_hues() {
        let at = |h: f64| super::rotate_hue(&[0.5, 0.2, 0.2], 0.0, h - 30.0).map(|v| v + 0.35);   // relative chroma ~0.7, opponent hue h
        // the app's two (look.js): the Noritsu's yellows, the Frontier's green-cyans
        for (hue, width, shift) in [(87.4, 30.0, 16.0), (177.5, 34.0, 13.0)] {
            let t = super::VividTurn { hue, width, shift };
            let turn = |h: f64| super::opp_hue(&super::vivid_turn(at(h), &t)).unwrap() - super::opp_hue(&at(h)).unwrap();
            assert!(turn(hue) > 0.6 * shift && turn(hue - width).abs() < 1e-9 && turn(hue + width).abs() < 1e-9, "{}", turn(hue));
            let hues: Vec<f64> = (0..90).map(|i| hue - 45.0 + i as f64).map(|h| h + turn(h)).collect();
            assert!(hues.windows(2).all(|w| w[1] > w[0]), "hue order kept: no reversed gradient");
            assert_eq!(super::vivid_turn([0.3, 0.29, 0.26], &t), [0.3, 0.29, 0.26], "a warm grey stays");
        }
    }

    #[test]
    fn knots_hit_the_knots_and_greys_have_no_hue() {
        let g = [0.8, 1.1, 0.9, 1.0, 0.7, 0.6];
        assert_eq!(super::opp_hue(&[0.2, 0.2, 0.2]), None);
        let h = |lin: [f64; 3]| super::opp_hue(&lin).unwrap();
        // red (opponent hue ~30), pure blue (270), between two knots: the mean
        assert!((super::knots(h([0.5, 0.05, 0.03]), &g) - 0.8).abs() < 0.05);
        assert!((super::knots(h([0.06, 0.06, 0.4]), &g) - 0.7).abs() < 1e-9);
        assert!((super::knots(60.0, &g) - 0.95).abs() < 1e-9);
    }

    #[test]
    fn lut_is_monotonic_per_channel_on_neutral_input() {
        let Some(p) = pipeline() else { return };
        let evs: Vec<f64> = (0..97).map(|i| -6.0 + 12.0 * i as f64 / 96.0).collect();
        let out = p.process(grey_row(&evs), &CpuBackend);
        for c in 0..3 {
            for i in 1..evs.len() {
                let (a, b) = (out.data[(i - 1) * 3 + c], out.data[i * 3 + c]);
                assert!(b >= a - 1e-6, "channel {c} not monotonic at ev {}: {a} -> {b}", evs[i]);
            }
        }
    }

    #[test]
    fn auto_setup_is_identity_on_neutral_mid_dense_frame() {
        let Some(p) = pipeline() else { return };
        let n = 32usize;
        let grey = ImageBuf::from_data(n as u32, n as u32, vec![from_f64(0.18); n * n * 3]);
        let a = p.frontier_auto_setup(grey).expect("negative film");
        assert!(a.iter().all(|v| v.abs() < 1e-3), "not identity: {a:?}");
        // A frame two stops too bright is pulled down, neutrally.
        let bright = ImageBuf::from_data(n as u32, n as u32, vec![from_f64(0.72); n * n * 3]);
        let a = p.frontier_auto_setup(bright).unwrap();
        assert!(a[0] < -0.3, "bright frame should darken: {a:?}");
        assert!(a[1].abs() < 0.02 && a[2].abs() < 1e-3 && a[3].abs() < 0.02, "cast on neutral frame: {a:?}");
    }

    /// AutoSetup takes out the light's cast, not the stock's own grey tint (`FilmCharacter`): the colour keys of a grey frame and
    /// of the same frame in a warm light are the ones of the stock without its tint, at every level.
    #[test]
    fn auto_setup_reads_no_cast_on_greys_at_any_level() {
        let Some(p) = pipeline() else { return };
        let mut q = p.params.clone();
        q.scanner.frontier.model.setup_toe_slope = [1.0, 1.0];
        q.scanner.frontier.model.auto.neutral_sigma = 0.06;
        let p = p.with_params(q);
        // backlit: 70 % of the frame 3.5 EV under mid grey, the rest 2 over, both beyond the setup's neutralised range
        let px: Vec<_> = (0..32 * 32).flat_map(|i| [from_f64(if i % 32 < 22 { 0.18 * 2f64.powf(-3.5) } else { 0.72 }); 3]).collect();
        let a = p.frontier_auto_setup(ImageBuf::from_data(32, 32, px)).unwrap();
        assert!(a[1..].iter().all(|v| v.abs() < 5e-3), "a cast read on greys: {a:?}");
    }

    #[test]
    fn auto_setup_leaves_the_stock_tint() {
        let Some(p) = pipeline() else { return };
        let (mut bare, mut tinted) = (p.params.clone(), p.params.clone());
        tinted.film_render.character.tint_r = [-0.16, -0.16, -0.1, -0.08, -0.08];
        tinted.film_render.character.tint_b = [0.08, 0.08, 0.05, 0.01, 0.01];
        for m in [&mut bare, &mut tinted] {
            m.scanner.frontier.model.auto.neutral_sigma = 0.06;
        }
        let keys = |params: &RuntimeParams, rgb: [f64; 3]| {
            let q = p.clone().with_params(params.clone());
            let px: Vec<_> = (0..32 * 32).flat_map(|_| rgb.map(from_f64)).collect();
            q.frontier_auto_setup(ImageBuf::from_data(32, 32, px)).unwrap()
        };
        for v in [0.04, 0.18, 0.7] {
            for light in [[1.0, 1.0, 1.0], [1.15, 1.0, 0.85]] {
                let rgb = light.map(|l| v * l);
                let (a, b) = (keys(&bare, rgb), keys(&tinted, rgb));
                assert!((1..4).all(|c| (a[c] - b[c]).abs() < 1e-3), "the tint moved the colour keys at {v} {light:?}: {a:?} -> {b:?}");
            }
        }
    }

    #[test]
    fn gpu_trilinear_matches_direct_evaluation() {
        let Some(p) = pipeline() else { return };
        let fr = p.frontier().unwrap();
        let lut = fr.lut();
        let (_, steps, dmin, inv) = lut.gpu_table();
        let stage = fr.base.stage(&p.params.scanner.frontier);
        let (mut seed, mut max_err, mut n_over) = (12345u64, 0f64, 0u32);
        let mut rnd = || {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (seed >> 11) as f64 / (1u64 << 53) as f64
        };
        for _ in 0..20000 {
            let cmy = [0, 1, 2].map(|c| (dmin[c] + (steps - 1) as f32 / inv[c] * rnd() as f32) as f64);
            let (got, want) = (lut.apply(cmy), fr.base.encode(cmy, &stage));
            let err = (0..3).map(|c| (got[c] - want[c]).abs()).fold(0.0, f64::max);
            max_err = max_err.max(err);
            n_over += (err > 1.0 / 255.0) as u32;
        }
        eprintln!("gpu trilinear vs direct: max err {max_err:.5} ({:.2}/255)", max_err * 255.0);
        // Linear-light saturation clips a channel to 0 at the gamut edge, and the sRGB toe is steep
        // there: trilinear error > 1/255 stays confined to those few LUT cells (random cube points,
        // most of them outside any real film's densities).
        assert!(n_over < 20000 / 40 && max_err < 0.04, "max err {max_err}, {n_over} over 1/255");
    }

    #[test]
    fn keys_move_the_image_the_documented_way() {
        let Some(p) = pipeline() else { return };
        let mut params = p.params.clone();
        let base = p.process(grey_row(&[0.0]), &CpuBackend).data;
        params.scanner.frontier.density = 1.0;
        let brighter = p.clone().with_params(params.clone()).process(grey_row(&[0.0]), &CpuBackend).data;
        assert!(brighter[1] > base[1] + 0.05);
        params.scanner.frontier.density = 0.0;
        params.scanner.frontier.cmy = [0.05, 0.0, 0.0];
        let cyan = p.clone().with_params(params).process(grey_row(&[0.0]), &CpuBackend).data;
        assert!(cyan[0] < base[0] - 0.02 && (cyan[1] - base[1]).abs() < 1e-3);
    }

    #[test]
    fn frontier_update_rebuilds_only_the_lut() {
        let Some(p) = pipeline() else { return };
        let base = p.frontier().unwrap().base.clone();
        let mut params = p.params.clone();
        params.scanner.frontier.contrast = 0.2;
        params.scanner.frontier.cmy = [0.01, -0.02, 0.0];
        // the LUT is baked on first use (FrontierRuntime::lut), not by with_params: time that
        let q = p.clone().with_params(params.clone());
        let t = std::time::Instant::now();
        std::hint::black_box(q.frontier().unwrap().lut());
        eprintln!("frontier LUT bake after a key step (first): {:?}", t.elapsed());
        let t = std::time::Instant::now();
        for i in 0..10 {
            let mut pp = params.clone();
            pp.scanner.frontier.contrast = 0.1 + 0.01 * i as f32;
            std::hint::black_box(q.clone().with_params(pp).frontier().unwrap().lut());
        }
        eprintln!("frontier LUT bake after a key step (mean of 10): {:?}", t.elapsed() / 10);
        assert!(std::sync::Arc::ptr_eq(&base, &q.frontier().unwrap().base), "grey-ramp fit must be reused");
        // film-side change refits
        params.film_render.dir_couplers.amount = 0.5;
        let r = q.with_params(params);
        assert!(!std::sync::Arc::ptr_eq(&base, &r.frontier().unwrap().base));
    }

    /// The node table as it was baked before the sensor densities were cached (4.82): the spectral sum factored per axis, inline.
    fn node_table_uncached(b: &super::FrontierBase, stage: &super::Stage, data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> Vec<f64> {
        let lam: Vec<usize> = (0..b.cd.len()).filter(|&i| b.weights[i].iter().sum::<f64>() > 0.0).collect();
        let nl = lam.len();
        let mut axis = vec![vec![0.0f64; steps * nl]; 3];
        for a in 0..3 {
            for n in 0..steps {
                let v = data_min[a] + (data_max[a] - data_min[a]) * n as f64 / (steps - 1) as f64;
                for (l, &i) in lam.iter().enumerate() {
                    let base = if a == 0 { 10f64.powf(-b.base[i]) } else { 1.0 };
                    axis[a][n * nl + l] = 10f64.powf(-v * b.cd[i][a]) * base;
                }
            }
        }
        let mut out = vec![0.0f64; steps * steps * steps * 3];
        for (idx, dst) in out.chunks_exact_mut(3).enumerate() {
            let (i, j, k) = (idx / (steps * steps), (idx / steps) % steps, idx % steps);
            let (e0, e1, e2) = (&axis[0][i * nl..], &axis[1][j * nl..], &axis[2][k * nl..]);
            let mut t = [0.0f64; 3];
            for (l, &wl) in lam.iter().enumerate() {
                let tr = e0[l] * e1[l] * e2[l];
                let w = &b.weights[wl];
                t[0] += tr * w[0];
                t[1] += tr * w[1];
                t[2] += tr * w[2];
            }
            let mut dn = [0.0f64; 3];
            for c in 0..3 {
                dn[c] = -t[c].max(b.model.tmin_floor).log10() - b.dmin[c];
            }
            dst.copy_from_slice(&stage.encode(b.map_setup(dn)));
        }
        out
    }

    #[test]
    fn cached_bake_is_bit_identical_to_the_uncached_one() {
        let Some(p) = pipeline() else { return };
        let (dmin, dmax) = crate::stages::scanning::scanner_lut_bounds(&p.film, &p.params);
        let steps = p.params.settings.lut_resolution as usize;
        // the calibrated model (film-type LUT) and the structural one (linear setup), zero keys and every key moved
        for model in [crate::params::FrontierModelParams::default(), p.params.scanner.frontier.model.clone()] {
            for moved in [false, true] {
                let mut params = p.params.clone();
                params.scanner.frontier.model = model.clone();
                if moved {
                    let k = &mut params.scanner.frontier;
                    (k.density, k.cmy, k.contrast, k.saturation) = (0.4, [0.02, -0.01, 0.03], 0.3, 1.2);
                    (k.highlight, k.whites, k.shadow, k.auto) = (-0.5, 0.4, 0.2, [0.1, 0.01, 0.0, -0.01]);
                }
                let q = p.clone().with_params(params.clone());
                let fr = q.frontier().unwrap();
                let lut = fr.lut();
                let stage = fr.base.stage(&params.scanner.frontier);
                let gs = 3 * (steps - 1) + 1;
                let want: Vec<f32> = node_table_uncached(&fr.base, &stage, dmin, dmax, gs).iter().map(|&v| v as f32).collect();
                assert!(lut.gpu_table().0.iter().zip(&want).all(|(a, b)| a.to_bits() == b.to_bits()), "GPU table differs");
            }
        }
        // the narrowband setup scan reads the same cached densities: `raw_density` (a powf per wavelength) to rounding, with its
        // bands and with the Frontier's
        let nb = super::FrontierBase::new(&p.film, &crate::narrowband::setup_model(&Default::default()), &Default::default(), &[]);
        for b in [&nb, &*p.frontier().unwrap().base] {
            let raw = b.raw_density_nodes(dmin, dmax, steps);
            let err = raw.iter().enumerate().fold(0f64, |m, (idx, r)| {
                let d = b.raw_density(super::lut_node(dmin, dmax, steps, idx));
                (0..3).fold(m, |m, c| m.max((r[c] - d[c]).abs()))
            });
            eprintln!("factored vs powf sensor densities: max diff {err:e}");
            assert!(err < 1e-12, "factored sensor densities off by {err}");
        }
    }

    /// The bake reads the gradation and the sRGB curves from tables: at any key it must give the bits the formulas give, with every hue
    /// correction of the app's scanners on.
    #[test]
    fn bake_is_bit_identical_to_the_formulas_at_any_key() {
        let Some(p) = pipeline() else { return };
        let mut params = p.params.clone();
        let m = &mut params.scanner.frontier.model;
        // the app's Frontier, rounded (web/lib/look.js V4_FRONTIER): what matters here is that every branch of the encode runs
        (m.gradation_a, m.black_point, m.white_point, m.white_top, m.white_top_from) = (11.15, 0.023, 0.97, 1.0, 0.92);
        (m.shoulder_start, m.saturation, m.saturation_blue, m.blue_hue_shift, m.warm_hue_shift) = (0.95, 0.92, 0.05, 18.0, 6.0);
        (m.saturation_warm, m.green_hue_shift, m.highlight_neutral) = (0.1, 5.0, 0.6);
        m.hue_shift = [2.4, 1.3, 3.5, 4.1, -2.9, 15.3];
        m.hue_lightness = [0.91, 0.93, 0.57, 0.8, 0.95, 0.93];
        m.hue_saturation = [0.86, 1.08, 0.94, 1.07, 0.77, 0.76];
        m.vivid_turn = crate::params::VividTurn { hue: 177.5, width: 34.0, shift: 13.0 };
        m.deep_colour = crate::params::DeepColour { luma: [0.03, 0.085], saturation: 0.68, lightness: 0.7, blue_shift: 12.0 };
        let q = p.clone().with_params(params.clone());
        let (dmin, dmax) = crate::stages::scanning::scanner_lut_bounds(&q.film, &q.params);
        let base = &q.frontier().unwrap().base;
        const N: usize = 25;   // nodes a side: 40 keys in about a second
        let raw = base.raw_density_nodes(dmin, dmax, N);
        for i in 0..40 {
            // keys spread over their whole ranges (golden-ratio steps), 0 itself first
            let at = |n: usize, r: f32| if i == 0 { 0.0 } else { r * (2.0 * ((i * n) as f32 * 0.618_034).fract() - 1.0) };
            let mut k = params.scanner.frontier.clone();
            (k.density, k.contrast, k.highlight, k.shadow, k.whites) = (at(1, 2.0), at(2, 1.0), at(3, 1.0), at(5, 1.0), at(7, 1.0));
            (k.saturation, k.cmy) = (1.0 + at(11, 0.6), [at(13, 0.1), at(17, 0.1), at(19, 0.1)]);
            let stage = base.stage(&k);
            let got = base.node_table(&stage, dmin, dmax, N);
            for (node, r) in got.chunks_exact(3).zip(raw.iter()) {
                let want = stage.encode(base.setup_density_of_raw(*r)).map(|v| v as f32);
                assert!((0..3).all(|c| node[c].to_bits() == want[c].to_bits()), "keys {i}: {node:?}, the formulas {want:?}");
            }
        }
    }

    #[test]
    fn frontier_update_matches_fresh_engine_with_halation() {
        let Some(p) = pipeline() else { return };
        let dir = crate::test_data_dir();
        let mut params = p.params.clone();
        params.film_render.halation.active = true;
        params.film_render.halation.boost_ev = 1.0;
        let updated = p.clone().with_params(params.clone());
        let fresh = Pipeline::new_with_spectral(p.film.clone(), p.print.clone(), params, &dir).unwrap();
        let evs: Vec<f64> = (-8..=8).map(|i| i as f64 / 2.0).collect();
        let a = updated.process(grey_row(&evs), &CpuBackend).data;
        let b = fresh.process(grey_row(&evs), &CpuBackend).data;
        assert!(a.iter().zip(&b).all(|(x, y)| (x - y).abs() < 1e-6), "update() != fresh Engine");
    }

    #[test]
    fn legacy_negative_scan_without_a_model() {
        let Some(mut p) = pipeline() else { return };
        let mut params = p.params.clone();
        params.scanner.model = None;
        p = p.with_params(params);
        assert!(p.frontier().is_none());
        let out = p.process(grey_row(&[0.0]), &CpuBackend);
        assert!(out.data.iter().all(|v| v.is_finite() && *v >= 0.0 && *v <= 1.0));
    }

    #[test]
    fn saturation_keeps_luminance_and_balance_survives_autosetup() {
        let Some(p) = pipeline() else { return };
        let lum = |c: [f64; 3]| {
            let d = |v: f64| if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) };
            0.2126 * d(c[0]) + 0.7152 * d(c[1]) + 0.0722 * d(c[2])
        };
        // A coloured (not clipped) density: luminance independent of saturation.
        let fr = p.frontier().unwrap();
        let cmy = [0.9, 0.6, 0.5];
        let encode = |sat: f32| {
            let k = crate::params::FrontierParams { saturation: sat, ..p.params.scanner.frontier.clone() };
            fr.base.encode(cmy, &fr.base.stage(&k))
        };
        let (a, b) = (encode(1.0), encode(1.2));
        assert!((lum(a) - lum(b)).abs() < 2e-3, "luminance moved: {a:?} {b:?}");
        assert!((b[0] - b[2]).abs() > (a[0] - a[2]).abs(), "not more saturated: {a:?} {b:?}");

        // Film-type balance: warms the grey, and AutoSetup neither erases nor doubles it.
        let n = 32usize;
        let grey = ImageBuf::from_data(n as u32, n as u32, vec![from_f64(0.18); n * n * 3]);
        let mut params = p.params.clone();
        params.scanner.frontier.model.balance_cmy = [0.0, 0.0, 0.03];
        let q = p.clone().with_params(params);
        let (a0, a1) = (p.frontier_auto_setup(grey.clone()).unwrap(), q.frontier_auto_setup(grey.clone()).unwrap());
        assert!(a0.iter().zip(&a1).all(|(x, y)| (x - y).abs() < 1e-6), "auto depends on balance: {a0:?} {a1:?}");
        let px = q.process(grey_row(&[0.0]), &CpuBackend).data;
        assert!(px[0] > px[2] + 0.01, "balance did not warm the grey: {px:?}");
    }

    #[test]
    fn film_type_lut_keeps_the_whole_ramp_neutral() {
        let Some(p) = pipeline() else { return };
        let mut params = p.params.clone();
        params.scanner.frontier.model.setup_lut = true;
        params.scanner.frontier.model.setup_fit_ev = 4.5;
        params.scanner.frontier.model.setup_fit_steps = 19;
        let params_neutral_ev = params.scanner.frontier.model.setup_neutral_ev;
        let q = p.clone().with_params(params);
        let evs: Vec<f64> = (-8..=8).map(|i| i as f64 / 2.0).collect();
        let out = q.process(grey_row(&evs), &CpuBackend);
        for (px, ev) in out.data.chunks(3).zip(&evs) {
            if ev.abs() <= params_neutral_ev {
                assert!((px[0] - px[1]).abs() < 0.012 && (px[2] - px[1]).abs() < 0.012, "ev {ev} not neutral: {px:?}");
            }
        }
        // beyond the neutralised range the toe keeps its native imbalance: cyan, not neutral
        let toe = out.data[0..3].to_vec();
        assert!(toe[0] < toe[1] - 0.005, "expected a cyan (red-poor) toe at -4 EV: {toe:?}");
        // the linear fit leaves the toe crossover (R and B above G at -4 EV)
        let lin = p.process(grey_row(&[-4.0]), &CpuBackend).data;
        assert!(lin[0] - lin[1] > 0.005, "expected the linear fit to leave a red/magenta toe: {lin:?}");
    }

    fn de2000(l1: [f64; 3], l2: [f64; 3]) -> f64 {
        let rad = std::f64::consts::PI / 180.0;
        let c = |l: [f64; 3]| (l[1] * l[1] + l[2] * l[2]).sqrt();
        let cb = (c(l1) + c(l2)) / 2.0;
        let g = 0.5 * (1.0 - (cb.powi(7) / (cb.powi(7) + 25f64.powi(7))).sqrt());
        let ap = |l: [f64; 3]| (1.0 + g) * l[1];
        let (a1, a2) = (ap(l1), ap(l2));
        let (c1, c2) = ((a1 * a1 + l1[2] * l1[2]).sqrt(), (a2 * a2 + l2[2] * l2[2]).sqrt());
        let hp = |b: f64, a: f64| if a == 0.0 && b == 0.0 { 0.0 } else { b.atan2(a).to_degrees().rem_euclid(360.0) };
        let (h1, h2) = (hp(l1[2], a1), hp(l2[2], a2));
        let dl = l2[0] - l1[0];
        let dc = c2 - c1;
        let mut dh = h2 - h1;
        if dh > 180.0 { dh -= 360.0 } else if dh < -180.0 { dh += 360.0 }
        if c1 * c2 == 0.0 { dh = 0.0 }
        let dhh = 2.0 * (c1 * c2).sqrt() * (dh * rad / 2.0).sin();
        let lb = (l1[0] + l2[0]) / 2.0;
        let cbp = (c1 + c2) / 2.0;
        let hb = if c1 * c2 == 0.0 { h1 + h2 } else if (h1 - h2).abs() <= 180.0 { (h1 + h2) / 2.0 }
            else if h1 + h2 < 360.0 { (h1 + h2 + 360.0) / 2.0 } else { (h1 + h2 - 360.0) / 2.0 };
        let t = 1.0 - 0.17 * ((hb - 30.0) * rad).cos() + 0.24 * (2.0 * hb * rad).cos()
            + 0.32 * ((3.0 * hb + 6.0) * rad).cos() - 0.20 * ((4.0 * hb - 63.0) * rad).cos();
        let sl = 1.0 + 0.015 * (lb - 50.0).powi(2) / (20.0 + (lb - 50.0).powi(2)).sqrt();
        let sc = 1.0 + 0.045 * cbp;
        let sh = 1.0 + 0.015 * cbp * t;
        let dth = 30.0 * (-((hb - 275.0) / 25.0).powi(2)).exp();
        let rc = 2.0 * (cbp.powi(7) / (cbp.powi(7) + 25f64.powi(7))).sqrt();
        let rt = -(2.0 * dth * rad).sin() * rc;
        ((dl / sl).powi(2) + (dc / sc).powi(2) + (dhh / sh).powi(2) + rt * (dc / sc) * (dhh / sh)).sqrt()
    }

    /// Encoded RGB in `space` -> CIELAB D50.
    fn lab_d50(space: &str, rgb: [f64; 3]) -> [f64; 3] {
        use spektrafilm_math::colorspace as cs;
        let lin = rgb.map(super::srgb_decode);
        let to_xyz = if space == "sRGB" { cs::SRGB_TO_XYZ_F64 } else { cs::REC2020_TO_XYZ_F64 };
        let d50 = [0.96422, 1.0, 0.82521];
        let adapt = cs::chromatic_adaptation_matrix_f64(spektrafilm_math::spectral::colorspace_white_xyz_f64(space), d50);
        let mv = |m: &[[f64; 3]; 3], v: [f64; 3]| [0, 1, 2].map(|i| m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]);
        let xyz = mv(&adapt, mv(&to_xyz, lin));
        let f = |t: f64| if t > 216.0 / 24389.0 { t.cbrt() } else { (24389.0 / 27.0 * t + 16.0) / 116.0 };
        let (fx, fy, fz) = (f(xyz[0] / d50[0]), f(xyz[1] / d50[1]), f(xyz[2] / d50[2]));
        [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
    }

    #[test]
    fn rendering_is_independent_of_the_output_space() {
        let Some(p) = pipeline() else { return };
        let mut params = p.params.clone();
        params.io.output_color_space = "ITU-R BT.2020".into();
        let q = p.clone().with_params(params);
        let patches: [(&str, [f64; 3]); 4] = [
            ("grey", [0.18, 0.18, 0.18]),
            ("skin", [0.40, 0.25, 0.18]),
            ("red", [0.35, 0.04, 0.03]),
            ("sky", [0.15, 0.28, 0.5]),
        ];
        let img = ImageBuf::from_data(
            4,
            1,
            patches.iter().flat_map(|(_, c)| c.map(from_f64)).collect(),
        );
        let a = p.process(img.clone(), &CpuBackend);
        let b = q.process(img, &CpuBackend);
        for (i, (name, _)) in patches.iter().enumerate() {
            let px = |o: &ImageBuf| [0, 1, 2].map(|c| o.data[i * 3 + c] as f64);
            let (la, lb) = (lab_d50("sRGB", px(&a)), lab_d50("Rec2020", px(&b)));
            let de = de2000(la, lb);
            eprintln!("{name}: sRGB Lab {la:.1?} BT2020 Lab {lb:.1?} dE00 {de:.2}");
            assert!(de < 1.0, "{name}: output space leaks into the rendering, dE00 {de:.2}");
        }
    }

    #[test]
    fn thin_colour_strength_is_exact_for_normal_frames() {
        let p = crate::params::FrontierAutoParams::default();
        let k0 = p.k_col * p.strength;
        for ev in [-1.0, 0.0, 0.3, p.thin_ev_lo] {
            assert_eq!(super::thin_k_col(&p, ev, k0), k0, "ev {ev}");
        }
        let k = |ev| super::thin_k_col(&p, ev, k0);
        assert!(k(1.2) < k0 && k(1.2) > k(p.thin_ev_hi));
        assert!((k(2.5) - p.thin_k_col * p.strength).abs() < 1e-12);
    }

    /// highlight_weight: the same chart (greys and whites, right third) on black and on a mid-grey wall. The mean alone
    /// lifts the frame on black far more; with the highlights read in, the gap shrinks (both frames share them). Exposure
    /// moves the key as much as without it (both terms shift alike).
    #[test]
    fn highlight_weight_lifts_a_frame_on_black_less_and_keeps_the_exposure_response() {
        let Some(p) = pipeline() else { return };
        let n = 40usize;
        let frame = |surround: f64, gain: f64| {
            let data = (0..n * n)
                .flat_map(|i| {
                    let (x, y) = (i % n, i / n);
                    let v = if x < 26 { surround } else if y % 2 == 0 { 0.18 } else { 0.72 };
                    [from_f64(v * gain); 3]
                })
                .collect();
            ImageBuf::from_data(n as u32, n as u32, data)
        };
        let with_w = |w: f64| {
            let mut params = p.params.clone();
            params.scanner.frontier.model.auto.highlight_weight = w;
            p.clone().with_params(params)
        };
        let (p0, p6) = (with_w(0.0), with_w(0.6));
        let key = |q: &Pipeline, surround: f64, gain: f64| q.frontier_auto_setup(frame(surround, gain)).unwrap()[0] as f64;
        let gap = |q: &Pipeline| key(q, 0.18 * 2f64.powf(-2.5), 1.0) - key(q, 0.18, 1.0);
        assert!(gap(&p0) > 0.5, "the mean alone should lift the frame on black: {}", gap(&p0));
        assert!(gap(&p6) < 0.7 * gap(&p0), "w 0.6 gap {} vs mean alone {}", gap(&p6), gap(&p0));
        let step = |q: &Pipeline| key(q, 0.18, 2.0) - key(q, 0.18, 1.0);
        assert!((step(&p6) - step(&p0)).abs() < 0.1, "exposure response {} vs {}", step(&p6), step(&p0));
        assert!(step(&p0) < -0.3, "a stop brighter should darken the key: {}", step(&p0));
    }

    /// lowkey_lift: a thin frame with its highlights far over its mean (a lit subject on black) is lifted by that share; a
    /// flat frame (no spread) is keyed as before.
    #[test]
    fn lowkey_lift_lifts_only_low_key_frames_less() {
        let Some(p) = pipeline() else { return };
        let n = 40usize;
        let frame = |lowkey: bool| {
            let data = (0..n * n)
                .flat_map(|i| {
                    let v = if lowkey && i % n < 28 { 0.18 * 2f64.powf(-5.0) } else { 0.72 };
                    [from_f64(v * 0.5); 3]   // one stop thin
                })
                .collect();
            ImageBuf::from_data(n as u32, n as u32, data)
        };
        let with = |share: f64| {
            let mut params = p.params.clone();
            let a = &mut params.scanner.frontier.model.auto;
            (a.highlight_weight, a.lowkey_lift, a.lowkey_spread_lo, a.lowkey_spread_hi) = (0.6, share, 2.6, 3.6);
            p.clone().with_params(params)
        };
        let key = |q: &Pipeline, lowkey: bool| q.frontier_auto_setup(frame(lowkey)).unwrap()[0] as f64;
        let (full, half) = (with(1.0), with(0.5));
        assert!(key(&full, true) > 0.2, "the low-key frame should be lifted: {}", key(&full, true));
        assert!((key(&half, true) - 0.5 * key(&full, true)).abs() < 0.02, "{} vs {}", key(&half, true), key(&full, true));
        assert!((key(&half, false) - key(&full, false)).abs() < 1e-6, "flat frame moved: {} vs {}", key(&half, false), key(&full, false));
    }

    /// A 2.5 EV thin, warm-lit grey frame: the density key reaches past the old 0.30 logD clamp and the
    /// colour key corrects less of the cast than on a normally exposed frame with the same cast (thin_k_col 0).
    #[test]
    fn thin_warm_frame_gets_full_lift_and_stronger_colour() {
        let Some(p) = pipeline() else { return };
        let n = 16usize;
        let warm = |v: f64| {
            let px = [v * 1.26, v * 0.94, v * 0.54];
            ImageBuf::from_data(n as u32, n as u32, (0..n * n).flat_map(|_| px.map(from_f64)).collect())
        };
        let thin = p.frontier_auto_setup(warm(0.18 * 2f64.powf(-2.5))).unwrap();
        let normal = p.frontier_auto_setup(warm(0.18)).unwrap();
        assert!(thin[0] > 1.3, "2.5 EV thin frame should lift > 1.3 EV (k_den 0.8, strength 0.7 here): {thin:?}");
        assert!(normal[0].abs() < 0.3, "{normal:?}");
        assert!(thin[3].abs() < normal[3].abs(), "thin frame colour key {thin:?} vs normal {normal:?}");
    }
}

