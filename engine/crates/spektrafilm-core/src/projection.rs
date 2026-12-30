//! Projection print (`scanner.model = "projection"`, with `io.scan_film` on a negative): how a movie negative is seen. No scanner:
//! the negative is contact printed onto a print film (`Pipeline::print`, Kodak 2383) and that print is projected.
//!
//!   negative density -> printer light through it -> the print's three layers (their sensitivity, then their curves) -> the
//!   print's dyes in front of the projector's lamp -> what the eye, adapted to the clear print, sees.
//!
//! Every step is a function of the negative's density alone, so the whole print is one scan LUT, read by the GPU and the CPU as
//! the scanners' are: a video frame costs what it costs on any scanner. Data: the stocks' spektrafilm profiles (Kodak's sheets);
//! the lamp is D50, not the Kinoton 75P the profile names (its spectrum is not in the engine): the eye's adaptation and the
//! grader's balance take out most of the difference between two white lamps, not verified.
//!
//! The grader (a lab's timer) sets the three printer lights shot by shot: `solve_lights` finds the ones that print a grey of the
//! scene at `aim_ev` as a neutral grey of light `aim_y`; `lights` are the points added on top.
//!
//! A slide (`slide_lut`, a reversal stock) is a positive already: its own dyes in front of the lamp, nothing timed. Its exposure and the light's cast stay as
//! the film took them. The same keys then move its middle tones as a copy of it could, and at their defaults leave it as it is.

use rayon::prelude::*;
use spektrafilm_math::colorspace;
use spektrafilm_math::precision::{from_f64, srgb_encode};
use spektrafilm_math::spectral;

use crate::frontier::{FrontierLut, film_spectra};
use crate::params::ProjectionParams;
use crate::profile::Profile;
use crate::stages::scanning::{output_colorspace_from_xyz_f64, select_illuminant_f64};

/// Steps of the print's dye tables, per layer over its density range (linear between; 256: under 1e-3 in the light, a choice).
const DYE_STEPS: usize = 256;
/// The middle grey of the screen (ProjectionParams::aim_y's default): what a slide's keys are read at.
const SCREEN_GREY: f64 = 0.18;
/// Newton steps of `solve_lights`: the error is under 1e-6 after 6 on the first two movie stocks.
const SOLVE_STEPS: usize = 12;

/// A film in front of the projector's lamp, seen by an eye adapted to its clear base.
struct Screen {
    /// Density of each layer's dye, per wavelength.
    dyes: Vec<[f64; 3]>,
    /// Lamp x observer x base, normalised to the clear film, per wavelength.
    light: Vec<[f64; 3]>,
    /// XYZ under the clear film's white -> linear output RGB.
    to_rgb: [[f64; 3]; 3],
}

impl Screen {
    fn new(film: &Profile, output_color_space: &str) -> Self {
        let lamp = select_illuminant_f64(&film.info.viewing_illuminant);
        let cmf = [&spectral::CMF_X_F64, &spectral::CMF_Y_F64, &spectral::CMF_Z_F64];
        let (dyes, mut light) = lit(film, |w| [0, 1, 2].map(|k| lamp[w] * cmf[k][w]));
        // the eye adapts to the clear film, not to the bare lamp: its base is the white
        let white = [0, 1, 2].map(|k| light.iter().map(|v| v[k]).sum::<f64>());
        light.iter_mut().for_each(|v| *v = v.map(|x| x / white[1]));
        let adapt = colorspace::chromatic_adaptation_matrix_f64(white.map(|x| x / white[1]), spectral::colorspace_white_xyz_f64(output_color_space));
        let xyz_to_rgb = output_colorspace_from_xyz_f64(output_color_space);
        let to_rgb = [0, 1, 2].map(|i| [0, 1, 2].map(|j| (0..3).map(|k| xyz_to_rgb[i][k] * adapt[k][j]).sum()));
        Self { dyes, light, to_rgb }
    }

    fn rgb(&self, xyz: [f64; 3]) -> [f64; 3] {
        self.to_rgb.map(|m| m[0] * xyz[0] + m[1] * xyz[1] + m[2] * xyz[2])
    }
}

/// `film`'s dyes and the light `of(wavelength index)` (three sums) through its base, per wavelength; no light where the profile has no dye data
/// (the ends of the spectrum: a dye taken as clear there would let light through a black, a slide's above all).
fn lit(film: &Profile, of: impl Fn(usize) -> [f64; 3]) -> (Vec<[f64; 3]>, Vec<[f64; 3]>) {
    let (mut dyes, base) = film_spectra(film);
    let light = dyes.iter_mut().zip(&base).enumerate().map(|(w, (d, b))| {
        if !b.is_finite() || d.iter().any(|v| !v.is_finite()) {
            *d = [0.0; 3];
            return [0.0; 3];
        }
        of(w).map(|l| l * 10f64.powf(-b))
    }).collect();
    (dyes, light)
}

/// `light` through a film's `dyes` at each node of a scan LUT's `n`^3 grid: along each axis a dye's transmittance is a table, a node is their product.
fn through_nodes(dyes: &[[f64; 3]], light: &[[f64; 3]], data_min: [f64; 3], data_max: [f64; 3], n: usize) -> Vec<[f64; 3]> {
    let used: Vec<usize> = (0..dyes.len()).filter(|&w| light[w].iter().any(|&x| x > 0.0)).collect();
    let axis = |a: usize| -> Vec<Vec<f64>> {
        (0..n).map(|i| {
            let d = data_min[a] + (data_max[a] - data_min[a]) * i as f64 / (n - 1) as f64;
            used.iter().map(|&w| 10f64.powf(-d * dyes[w][a])).collect()
        }).collect()
    };
    let (r, g, b) = (axis(0), axis(1), axis(2));
    let mut out = vec![[0.0; 3]; n * n * n];
    out.par_chunks_exact_mut(n).enumerate().for_each(|(row, dst)| {
        let part: Vec<[f64; 3]> = used.iter().enumerate().map(|(k, &w)| light[w].map(|x| x * r[row / n][k] * g[row % n][k])).collect();
        for (t, o) in b.iter().zip(dst) {
            for (l, t) in part.iter().zip(t) {
                (0..3).for_each(|c| o[c] += l[c] * t);
            }
        }
    });
    out
}

/// A stock on a print film: all of the chain that no key moves.
pub struct Printer {
    /// The negative's dyes; printer lamp x the print's sensitivity x the negative's base, per wavelength and layer.
    film: Vec<[f64; 3]>,
    exposing: Vec<[f64; 3]>,
    /// The print's curves on their uniform log exposure axis.
    log_exposure: (f64, f64),
    curves: Vec<[f64; 3]>,
    /// Transmittance of each layer's dye, `DYE_STEPS` densities up to `dye_max` x the wavelengths.
    dyes: [Vec<f64>; 3],
    dye_max: [f64; 3],
    screen: Screen,
}

impl Printer {
    /// None: the print stock's data is not one of a print film's (no uniform log exposure axis).
    pub fn new(film: &Profile, print: &Profile, output_color_space: &str) -> Option<Self> {
        let finite = |v: f64| if v.is_finite() { v } else { 0.0 };
        let (lamp, sensitivity) = (&crate::enlarger::ILLUMINANT_TH_KG3_DEFAULT_FILTERS_F64, print.log_sensitivity_f64());
        let (film, exposing) = lit(film, |w| sensitivity[w].map(|s| finite(10f64.powf(s)) * lamp[w]));
        let le = print.log_exposure_f64();
        let curves: Vec<[f64; 3]> = print.density_curves_f64().iter().map(|r| r.map(|d| finite(d).max(0.0))).collect();
        if le.len() < 2 || curves.len() != le.len() {
            return None;
        }
        let dye_max = [0, 1, 2].map(|c| curves.iter().map(|r| r[c]).fold(1e-3, f64::max));
        let screen = Screen::new(print, output_color_space);
        let dyes = [0, 1, 2].map(|c| {
            (0..DYE_STEPS)
                .flat_map(|i| screen.dyes.iter().map(move |w| (i, w[c])))
                .map(|(i, d)| 10f64.powf(-d * dye_max[c] * i as f64 / (DYE_STEPS - 1) as f64))
                .collect()
        });
        Some(Self { film, exposing, log_exposure: (le[0], (le.len() - 1) as f64 / (le[le.len() - 1] - le[0])), curves, dyes, dye_max, screen })
    }

    /// Printer light through the negative's density `cmy` on each layer of the print, log10.
    fn exposure(&self, cmy: [f64; 3]) -> [f64; 3] {
        let mut e = [0.0; 3];
        for (c, x) in self.film.iter().zip(&self.exposing) {
            let t = 10f64.powf(-(cmy[0] * c[0] + cmy[1] * c[1] + cmy[2] * c[2]));
            (0..3).for_each(|k| e[k] += t * x[k]);
        }
        log_exposure(e)
    }

    /// What the eye sees of the print exposed by `log_e`: XYZ relative to the clear print.
    fn seen(&self, log_e: [f64; 3]) -> [f64; 3] {
        let (first, per) = self.log_exposure;
        let n = self.screen.light.len();
        let layer: [(usize, f64); 3] = [0, 1, 2].map(|c| {
            let x = ((log_e[c] - first) * per).clamp(0.0, (self.curves.len() - 1) as f64);
            let i = (x as usize).min(self.curves.len() - 2);
            let d = self.curves[i][c] + (x - i as f64) * (self.curves[i + 1][c] - self.curves[i][c]);
            let at = (d / self.dye_max[c]).clamp(0.0, 1.0) * (DYE_STEPS - 1) as f64;
            let j = (at as usize).min(DYE_STEPS - 2);
            (j * n, at - j as f64)
        });
        let table = |c: usize| -> (&[f64], &[f64], f64) {
            let (at, f) = layer[c];
            (&self.dyes[c][at..at + n], &self.dyes[c][at + n..at + 2 * n], f)
        };
        let (r, g, b) = (table(0), table(1), table(2));
        let mut xyz = [0.0; 3];
        for w in 0..n {
            let t = |l: &(&[f64], &[f64], f64)| l.0[w] + l.2 * (l.1[w] - l.0[w]);
            let light = t(&r) * t(&g) * t(&b);
            (0..3).for_each(|k| xyz[k] += light * self.screen.light[w][k]);
        }
        xyz
    }

    fn rgb(&self, log_e: [f64; 3]) -> [f64; 3] {
        self.screen.rgb(self.seen(log_e))
    }

    /// The printer lights (log10, per layer) that print the negative's density `grey` as a neutral of light `aim`.
    fn solve_lights(&self, grey: [f64; 3], aim: f64) -> [f64; 3] {
        let e = self.exposure(grey);
        // start: each layer at the middle of its curve
        let mut k = [0, 1, 2].map(|c| {
            let i = self.curves.iter().position(|r| r[c] > 0.3 * self.dye_max[c]).unwrap_or(0);
            self.log_exposure.0 + i as f64 / self.log_exposure.1 - e[c]
        });
        let at = |k: [f64; 3]| self.rgb([0, 1, 2].map(|c| e[c] + k[c])).map(|v| v.max(1e-9).ln() - aim.ln());
        const H: f64 = 1e-3;
        for _ in 0..SOLVE_STEPS {
            let f = at(k);
            let cols = [0, 1, 2].map(|c| {
                let mut p = k;
                p[c] += H;
                let g = at(p);
                [0, 1, 2].map(|i| (g[i] - f[i]) / H)
            });
            let j = [0, 1, 2].map(|i| [cols[0][i], cols[1][i], cols[2][i]]);
            let Some(inv) = invert(j) else { break };
            for c in 0..3 {
                // at most half a decade a step: the curve's ends are flat
                k[c] -= (inv[c][0] * f[0] + inv[c][1] * f[1] + inv[c][2] * f[2]).clamp(-0.5, 0.5);
            }
        }
        k
    }
}

fn log_exposure(e: [f64; 3]) -> [f64; 3] {
    e.map(|e| e.max(1e-12).log10())
}

fn invert(m: [[f64; 3]; 3]) -> Option<[[f64; 3]; 3]> {
    let co = |i: usize, j: usize| {
        let (a, b, c, d) = ((i + 1) % 3, (i + 2) % 3, (j + 1) % 3, (j + 2) % 3);
        m[a][c] * m[b][d] - m[a][d] * m[b][c]
    };
    let det: f64 = (0..3).map(|j| m[0][j] * co(0, j)).sum();
    (det.abs() > 1e-12).then(|| [0, 1, 2].map(|i| [0, 1, 2].map(|j| co(j, i) / det)))
}

/// Light `rgb` (linear, the clear film = 1) on the screen with the stray light `flare`, encoded: a scan LUT's node.
fn node(rgb: [f64; 3], flare: f64) -> [f32; 3] {
    rgb.map(|v| srgb_encode(from_f64((v + (1.0 - v) * flare).max(0.0))) as f32)
}

/// The projected print as a scan LUT over the film density domain; `grey`: the negative's density of the scene's grey at `keys.aim_ev`.
pub fn scan_lut(p: &Printer, keys: &ProjectionParams, grey: [f64; 3], data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> FrontierLut {
    let lights = p.solve_lights(grey, keys.aim_y);
    let key = [0, 1, 2].map(|c| lights[c] + keys.lights[c]);
    let nodes = |n: usize| through_nodes(&p.film, &p.exposing, data_min, data_max, n).par_iter()
        .flat_map_iter(|e| { let e = log_exposure(*e); node(p.rgb([0, 1, 2].map(|c| e[c] + key[c])).map(|v| v.min(1.0)), keys.flare) }).collect();
    FrontierLut::from_grid(nodes, data_min, data_max, steps)
}

/// The projected slide as a scan LUT over the film density domain. `keys` bend its tones about the middle grey (`SCREEN_GREY`), each channel by a power, so
/// that black, clear white and the order of the tones stay: to light `aim_y`, and by `lights`, here the density a layer's colour gains there.
/// Not cut at 1: the table starts under the clear film (the grain's room), and cut there the clear film itself came out 0.965.
pub fn slide_lut(film: &Profile, keys: &ProjectionParams, output_color_space: &str, data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> FrontierLut {
    let screen = Screen::new(film, output_color_space);
    let bend = keys.lights.map(|d| (keys.aim_y.log10() - d) / SCREEN_GREY.log10());
    let nodes = |n: usize| through_nodes(&screen.dyes, &screen.light, data_min, data_max, n).par_iter()
        .flat_map_iter(|xyz| { let v = screen.rgb(*xyz); node([0, 1, 2].map(|c| v[c].max(0.0).powf(bend[c])), keys.flare) }).collect();
    FrontierLut::from_grid(nodes, data_min, data_max, steps)
}

#[cfg(test)]
mod tests {
    use spektrafilm_gpu::cpu_backend::CpuBackend;
    use spektrafilm_math::image::ImageBuf;
    use spektrafilm_math::precision::{from_f64, srgb_decode};

    use crate::params::{ProjectionParams, RuntimeParams};
    use crate::pipeline::Pipeline;

    /// A grey ramp through the print (a slide alone), linear output RGB at each EV.
    fn ramp(film: &str, keys: ProjectionParams, evs: &[f64]) -> Option<Vec<[f64; 3]>> {
        let dir = crate::test_data_dir();
        let film = crate::profile::load_profile_by_name(&dir, film).ok()?;
        let print = crate::profile::load_profile_by_name(&dir, "kodak_2383").ok()?;
        let mut p = RuntimeParams::default();
        p.io.scan_film = true;
        p.io.input_color_space = "sRGB".into();
        p.io.input_cctf_decoding = false;
        p.io.output_gamut_compress.algorithm = "off".into();
        p.scanner.model = Some("projection".into());
        p.scanner.projection = keys;
        p.scanner.unsharp_mask = [0.0, 0.0];
        p.camera.auto_exposure = false;
        p.film_render.grain.active = false;
        p.film_render.halation.active = false;
        let pipeline = Pipeline::new_with_spectral(film, print, p, &dir).ok()?;
        let data = evs.iter().flat_map(|ev| [from_f64(0.18 * 2f64.powf(*ev)); 3]).collect();
        let out = pipeline.process(ImageBuf::from_data(evs.len() as u32, 1, data), &CpuBackend);
        Some(out.data.chunks(3).map(|px| [0, 1, 2].map(|c| srgb_decode(px[c]) as f64)).collect())
    }

    /// The timed grey lands where asked, neutral, on every movie negative, the tungsten ones under their own light; the print rises from its black to a clear white.
    #[test]
    fn the_timed_grey_is_neutral() {
        for film in ["kodak_vision3_50d", "kodak_vision3_250d", "kodak_vision3_200t", "kodak_vision3_500t", "kodak_verita_200d"] {
            for (aim_ev, aim_y) in [(0.0, 0.18), (-1.0, 0.18), (-1.0, 0.36), (1.5, 0.1)] {
                let evs = [aim_ev, -7.0, -2.0, 0.0, 2.0, 8.0];
                let Some(r) = ramp(film, ProjectionParams { aim_ev, aim_y, ..Default::default() }, &evs) else { return };
                assert!(r[0].iter().all(|v| (v / aim_y - 1.0).abs() < 0.03), "{film} {aim_ev} {aim_y}: {:?}", r[0]);
                assert!(r[1..].windows(2).all(|w| (0..3).all(|c| w[0][c] < w[1][c])), "not rising: {r:?}");
                // timed lighter the black opens, darker the white closes, as on a real print: the ends are the normal print's
                if (aim_ev, aim_y) == (0.0, 0.18) {
                    assert!(r[1].iter().all(|v| *v < 0.002) && r[5].iter().all(|v| *v > 0.96), "black or white: {r:?}");
                }
            }
        }
    }

    /// More of the printer's light on a layer: more of its dye, less of that colour's light.
    #[test]
    fn a_light_darkens_its_layer() {
        let grey = |lights| ramp("kodak_vision3_250d", ProjectionParams { lights, ..Default::default() }, &[0.0]).map(|r| r[0]);
        let Some(base) = grey([0.0; 3]) else { return };
        for c in 0..3 {
            let mut lights = [0.0; 3];
            lights[c] = 0.05;
            let g = grey(lights).unwrap();
            assert!((0..3).all(|k| k == c || g[c] / base[c] < g[k] / base[k]) && g[c] < base[c], "layer {c}: {g:?} from {base:?}");
        }
    }

    const SLIDES: [&str; 2] = ["kodak_ektachrome_100", "kodak_kodachrome_64"];

    /// Light of a linear Rec.709 colour.
    fn luma(v: &[f64; 3]) -> f64 {
        0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
    }

    /// A grey ramp on a slide: rising, near neutral (the stock's own cast stays: each channel within 8 % of the light from -1 EV up: E100's blue -7, Kodachrome's +6), the clear film
    /// white, the full density black, and a scene's 18 % grey among the mid tones without anyone timing it.
    #[test]
    fn a_slide_is_a_grey_positive() {
        for film in SLIDES {
            let evs: Vec<f64> = (-7..=6).map(f64::from).collect();
            let r = ramp(film, ProjectionParams::default(), &evs).expect("the slides' profiles are in web/data");
            let y: Vec<f64> = r.iter().map(luma).collect();
            assert!(y[..12].windows(2).all(|w| w[0] < w[1] + 1e-6) && y[2..11].windows(2).all(|w| w[1] > 1.02 * w[0]), "{film} not rising: {y:?}");
            for (v, y) in r.iter().zip(&y).skip(6) {
                assert!(v.iter().all(|c| (c / y - 1.0).abs() < 0.08), "{film} cast: {v:?}");
            }
            assert!(y[0] < 0.002 && (y[13] - 1.0).abs() < 0.01, "{film} black {} white {}", y[0], y[13]);
            assert!((0.18..0.32).contains(&y[7]), "{film} grey {}", y[7]);
        }
    }

    /// The keys bend the middle: a grey of 0.18 goes where they say, black and white stay.
    #[test]
    fn a_slide_s_keys_keep_its_ends() {
        let evs = [-7.0, -0.4, 6.0];
        for film in SLIDES {
            let (as_is, bent) = (ramp(film, ProjectionParams::default(), &evs).unwrap(), ramp(film, ProjectionParams { aim_y: 0.36, lights: [0.0, 0.1, 0.0], ..Default::default() }, &evs).unwrap());
            for c in 0..3 {
                let aim = if c == 1 { 0.36 * 10f64.powf(-0.1) } else { 0.36 };
                let want = as_is[1][c].powf(aim.ln() / 0.18f64.ln());
                assert!((bent[1][c] / want - 1.0).abs() < 0.01, "{film} {c}: {} for {want}", bent[1][c]);
                assert!(bent[0][c] < 0.04 && (bent[2][c] - as_is[2][c]).abs() < 0.01, "{film} ends: {bent:?}");
            }
        }
    }
}
