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

use rayon::prelude::*;
use spektrafilm_math::colorspace;
use spektrafilm_math::precision::{from_f64, srgb_encode};
use spektrafilm_math::spectral::{self, N_WAVELENGTHS};

use crate::frontier::{FrontierLut, film_spectra};
use crate::params::ProjectionParams;
use crate::profile::Profile;
use crate::stages::scanning::{output_colorspace_from_xyz_f64, select_illuminant_f64};

/// Steps of the print's dye tables, per layer over its density range (linear between; 256: under 1e-3 in the light, a choice).
const DYE_STEPS: usize = 256;
/// Newton steps of `solve_lights`: the error is under 1e-6 after 6 on the first two movie stocks.
const SOLVE_STEPS: usize = 12;

/// A stock on a print film: all of the chain that no key moves.
pub struct Printer {
    film: (Vec<[f64; 3]>, Vec<f64>),
    /// Printer lamp x the print's sensitivity, per wavelength and layer.
    exposing: Vec<[f64; 3]>,
    /// The print's curves on their uniform log exposure axis.
    log_exposure: (f64, f64),
    curves: Vec<[f64; 3]>,
    /// Transmittance of each layer's dye, `DYE_STEPS` densities up to `dye_max` x the wavelengths.
    dyes: [Vec<f64>; 3],
    dye_max: [f64; 3],
    /// Lamp x observer x the print's base, normalised to the clear print, per wavelength.
    viewing: Vec<[f64; 3]>,
    /// XYZ under the clear print's white -> linear output RGB.
    to_rgb: [[f64; 3]; 3],
}

impl Printer {
    /// None: the print stock's data is not one of a print film's (no uniform log exposure axis).
    pub fn new(film: &Profile, print: &Profile, output_color_space: &str) -> Option<Self> {
        let n = N_WAVELENGTHS;
        let finite = |v: f64| if v.is_finite() { v } else { 0.0 };
        let lamp = &crate::enlarger::ILLUMINANT_TH_KG3_DEFAULT_FILTERS_F64;
        let exposing = print.log_sensitivity_f64().iter().take(n).zip(lamp).map(|(s, l)| s.map(|s| finite(10f64.powf(s)) * l)).collect();
        let le = print.log_exposure_f64();
        let curves: Vec<[f64; 3]> = print.density_curves_f64().iter().map(|r| r.map(|d| finite(d).max(0.0))).collect();
        if le.len() < 2 || curves.len() != le.len() {
            return None;
        }
        let dye_max = [0, 1, 2].map(|c| curves.iter().map(|r| r[c]).fold(1e-3, f64::max));
        let (cd, base) = film_spectra(print);
        let dyes = [0, 1, 2].map(|c| {
            (0..DYE_STEPS)
                .flat_map(|i| cd.iter().map(move |w| (i, w[c])))
                .map(|(i, d)| 10f64.powf(-finite(d) * dye_max[c] * i as f64 / (DYE_STEPS - 1) as f64))
                .collect()
        });
        let view = select_illuminant_f64(&print.info.viewing_illuminant);
        let cmf = [&spectral::CMF_X_F64, &spectral::CMF_Y_F64, &spectral::CMF_Z_F64];
        let mut viewing: Vec<[f64; 3]> = (0..cd.len()).map(|w| [0, 1, 2].map(|k| view[w] * cmf[k][w] * 10f64.powf(-finite(base[w])))).collect();
        // the eye adapts to the clear print, not to the bare lamp: its base is the white
        let white = [0, 1, 2].map(|k| viewing.iter().map(|v| v[k]).sum::<f64>());
        viewing.iter_mut().for_each(|v| *v = v.map(|x| x / white[1]));
        let adapt = colorspace::chromatic_adaptation_matrix_f64(white.map(|x| x / white[1]), spectral::colorspace_white_xyz_f64(output_color_space));
        let xyz_to_rgb = output_colorspace_from_xyz_f64(output_color_space);
        let to_rgb = [0, 1, 2].map(|i| [0, 1, 2].map(|j| (0..3).map(|k| xyz_to_rgb[i][k] * adapt[k][j]).sum()));
        Some(Self { film: film_spectra(film), exposing, log_exposure: (le[0], (le.len() - 1) as f64 / (le[le.len() - 1] - le[0])), curves, dyes, dye_max, viewing, to_rgb })
    }

    /// Printer light through the negative's density `cmy` on each layer of the print, log10.
    fn exposure(&self, cmy: [f64; 3]) -> [f64; 3] {
        let (cd, base) = &self.film;
        let mut e = [0.0; 3];
        for ((c, b), x) in cd.iter().zip(base).zip(&self.exposing) {
            let t = 10f64.powf(-(cmy[0] * c[0] + cmy[1] * c[1] + cmy[2] * c[2] + b));
            if t.is_finite() {
                (0..3).for_each(|k| e[k] += t * x[k]);
            }
        }
        e.map(|e| e.max(1e-12).log10())
    }

    /// `exposure` on the `n`^3 grid of a scan LUT: along each axis a dye's transmittance is a table, a node is their product.
    fn exposure_nodes(&self, data_min: [f64; 3], data_max: [f64; 3], n: usize) -> Vec<[f64; 3]> {
        let (cd, base) = &self.film;
        let used: Vec<usize> = (0..cd.len()).filter(|&w| base[w].is_finite() && cd[w].iter().all(|v| v.is_finite()) && self.exposing[w].iter().any(|&x| x > 0.0)).collect();
        let axis = |a: usize| -> Vec<Vec<f64>> {
            (0..n).map(|i| {
                let d = data_min[a] + (data_max[a] - data_min[a]) * i as f64 / (n - 1) as f64;
                used.iter().map(|&w| 10f64.powf(-d * cd[w][a] - if a == 0 { base[w] } else { 0.0 })).collect()
            }).collect()
        };
        let (r, g, b) = (axis(0), axis(1), axis(2));
        let mut out = vec![[0.0; 3]; n * n * n];
        out.par_chunks_exact_mut(n).enumerate().for_each(|(row, dst)| {
            let light: Vec<[f64; 3]> = used.iter().enumerate().map(|(k, &w)| self.exposing[w].map(|x| x * r[row / n][k] * g[row % n][k])).collect();
            for (t, o) in b.iter().zip(dst) {
                let mut e = [0.0; 3];
                for (l, t) in light.iter().zip(t) {
                    (0..3).for_each(|c| e[c] += l[c] * t);
                }
                *o = e.map(|e| e.max(1e-12).log10());
            }
        });
        out
    }

    /// What the eye sees of the print exposed by `log_e`: XYZ relative to the clear print.
    fn seen(&self, log_e: [f64; 3]) -> [f64; 3] {
        let (first, per) = self.log_exposure;
        let n = self.viewing.len();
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
            (0..3).for_each(|k| xyz[k] += light * self.viewing[w][k]);
        }
        xyz
    }

    fn rgb(&self, log_e: [f64; 3]) -> [f64; 3] {
        let x = self.seen(log_e);
        self.to_rgb.map(|m| m[0] * x[0] + m[1] * x[1] + m[2] * x[2])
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

fn invert(m: [[f64; 3]; 3]) -> Option<[[f64; 3]; 3]> {
    let co = |i: usize, j: usize| {
        let (a, b, c, d) = ((i + 1) % 3, (i + 2) % 3, (j + 1) % 3, (j + 2) % 3);
        m[a][c] * m[b][d] - m[a][d] * m[b][c]
    };
    let det: f64 = (0..3).map(|j| m[0][j] * co(0, j)).sum();
    (det.abs() > 1e-12).then(|| [0, 1, 2].map(|i| [0, 1, 2].map(|j| co(j, i) / det)))
}

/// The projected print as a scan LUT over the film density domain; `grey`: the negative's density of the scene's grey at `keys.aim_ev`.
pub fn scan_lut(p: &Printer, keys: &ProjectionParams, grey: [f64; 3], data_min: [f64; 3], data_max: [f64; 3], steps: usize) -> FrontierLut {
    let lights = p.solve_lights(grey, keys.aim_y);
    let key = [0, 1, 2].map(|c| lights[c] + keys.lights[c]);
    let nodes = |n: usize| -> Vec<f32> {
        let mut out = vec![0.0f32; n * n * n * 3];
        out.par_chunks_exact_mut(3).zip(p.exposure_nodes(data_min, data_max, n).par_iter()).for_each(|(dst, e)| {
            let rgb = p.rgb([0, 1, 2].map(|c| e[c] + key[c]));
            dst.copy_from_slice(&rgb.map(|v| srgb_encode(from_f64((v + (1.0 - v) * keys.flare).clamp(0.0, 1.0))) as f32));
        });
        out
    };
    FrontierLut::from_grid(nodes, data_min, data_max, steps)
}

#[cfg(test)]
mod tests {
    use spektrafilm_gpu::cpu_backend::CpuBackend;
    use spektrafilm_math::image::ImageBuf;
    use spektrafilm_math::precision::{from_f64, srgb_decode};

    use crate::params::{ProjectionParams, RuntimeParams};
    use crate::pipeline::Pipeline;

    /// A grey ramp through the print, linear output RGB at each EV.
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
}
