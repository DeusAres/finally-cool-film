//! Counter-based ("hash") per-pixel grain: the film's image as developed crystals.
//!
//! Each dye layer holds two populations of silver-halide crystals, a few big FAST ones and many small SLOW ones. In a pixel the
//! number that develops is random, with the mean that gives the layer's density: a Poisson count (a Poisson number of crystals,
//! each developed with probability p, is itself Poisson: no second draw needed). Bigger crystals = fewer per pixel = more grain
//! (Selwyn: RMS density ~ sqrt(crystal area / pixel area)), so a stock's crystal area is all that sets its strength.
//!
//! ONE formula, mirrored by `spektrafilm-shaders/wgsl/grain_hash.wgsl`. Every pixel draws from its own stream keyed by
//! (seed, layer, population, global pixel): independent of tiling (`origin` + local = global px), and it runs on the GPU. All
//! arithmetic is f32 and the integer part wrapping u32, so CPU and GPU agree to ulps.
//!
//! The result is a density DEVIATION (zero mean): the dye clouds' blur (core filming.rs) shapes it before it is added.

use rayon::prelude::*;
use spektrafilm_math::image::ImageBuf;
use spektrafilm_math::precision::{from_f32, to_f64};

/// Above this mean a Poisson count is drawn from its normal approximation, below by exact inversion.
pub const EXACT_MAX_MEAN: f32 = 30.0;
/// Hard cap on inversion steps (a mean < 30 is exhausted well before this).
pub const MAX_INVERSION_STEPS: u32 = 120;

pub use spektrafilm_gpu::HashGrain;

#[inline]
pub fn pcg(x: u32) -> u32 {
    let s = x.wrapping_mul(747796405).wrapping_add(2891336453);
    let w = ((s >> ((s >> 28) + 4)) ^ s).wrapping_mul(277803737);
    (w >> 22) ^ w
}

/// Uniform in the open interval (0, 1), 24 bits.
#[inline]
pub fn unit_open(x: u32) -> f32 {
    ((x >> 8) as f32 + 0.5) * (1.0 / 16777216.0)
}

#[inline]
pub fn stream_key(seed: u64, stream: u32) -> u32 {
    let lo = seed as u32;
    let hi = (seed >> 32) as u32;
    pcg(lo ^ pcg(hi ^ 0x68e3_1da4) ^ pcg(stream.wrapping_mul(0x9e37_79b9).wrapping_add(0x7f4a_7c15)))
}

#[inline]
pub fn pixel_state(key: u32, gx: u32, gy: u32) -> u32 {
    let mut h = pcg(key ^ gx.wrapping_mul(0x9e37_79b1));
    h = pcg(h ^ gy.wrapping_mul(0x85eb_ca6b) ^ 0x27d4_eb2f);
    pcg(h.wrapping_add(key))
}

#[inline]
fn draw(st: &mut u32) -> f32 {
    *st = pcg(*st);
    unit_open(*st)
}

pub fn poisson(lambda: f32, st: &mut u32) -> f32 {
    if lambda < EXACT_MAX_MEAN {
        let u = draw(st);
        let mut f = (-lambda).exp();
        let mut c = f;
        let mut k = 0.0f32;
        for _ in 0..MAX_INVERSION_STEPS {
            if u <= c {
                break;
            }
            k += 1.0;
            f *= lambda / k;
            let c2 = c + f;
            if c2 == c {
                break; // cumulative sum stalled below u (u ~ 1): stop
            }
            c = c2;
        }
        k
    } else {
        let u1 = draw(st);
        let u2 = draw(st);
        let z = (-2.0 * u1.ln()).sqrt() * (6.283_185_5 * u2).cos();
        (lambda + lambda.sqrt() * z + 0.5).floor().max(0.0)
    }
}

/// The grain's density deviation at global pixel `(gx, gy)` for the clean density `d` (CMY), `amount` and coupling applied.
/// The reference formula: `grain_dev` in grain_hash.wgsl mirrors it.
pub fn grain_dev(g: &HashGrain, d: [f32; 3], gx: u32, gy: u32) -> [f32; 3] {
    let mut devs = [0.0f32; 3];
    for ch in 0..3usize {
        let layer = if g.monochrome { 0 } else { ch as u32 };
        let dmax = g.density_max[ch];
        let p = ((d[ch] + g.density_min[ch]) / dmax).clamp(1e-6, 1.0 - 1e-6);
        let p_fast = 1.0 - (1.0 - p).powf(g.fast_k);
        let w_slow = 1.0 - g.fast_od_share;
        let p_slow = ((p - g.fast_od_share * p_fast) / w_slow).clamp(0.0, 1.0);
        for (pop, ps, w, share) in [(0u32, p_fast, g.fast_od_share, g.fast_count_frac), (10, p_slow, w_slow, 1.0 - g.fast_count_frac)] {
            let n = g.n_particles[ch] * share;
            let sat = 1.0 - ps * g.uniformity[ch];
            let mut st = pixel_state(stream_key(g.seed, layer + pop), gx, gy);
            devs[ch] += (poisson(n * ps / sat, &mut st) * sat / n - ps) * dmax * w;
        }
    }
    let mean = (devs[0] + devs[1] + devs[2]) * (1.0 / 3.0);
    devs.map(|v| g.amount * (v + g.layer_coupling * (mean - v)))
}

/// CPU: `grain_dev` over a CMY density region (no dye-cloud blur; the caller blurs and adds it).
pub fn grain_dev_image(density_cmy: &ImageBuf, g: &HashGrain) -> ImageBuf {
    let w = density_cmy.width as usize;
    let mut out = density_cmy.clone();
    out.par_pixels_mut().enumerate().for_each(|(i, px)| {
        let (gx, gy) = (g.origin[0].wrapping_add((i % w) as u32), g.origin[1].wrapping_add((i / w) as u32));
        let o = grain_dev(g, [to_f64(px[0]) as f32, to_f64(px[1]) as f32, to_f64(px[2]) as f32], gx, gy);
        for c in 0..3 {
            px[c] = from_f32(o[c]);
        }
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lcg(s: &mut u64) -> f32 {
        *s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        ((*s >> 40) as f32) / 16777216.0
    }

    fn setup(npp: f32) -> HashGrain {
        HashGrain {
            seed: 0xdead_beef_1234_5678,
            origin: [0, 0],
            monochrome: false,
            density_min: [0.03; 3],
            density_max: [2.9, 3.1, 3.3],
            n_particles: [npp; 3],
            uniformity: [0.97, 0.99, 0.97],
            fast_count_frac: 0.0068,
            fast_od_share: 0.3,
            fast_k: 3.3,
            layer_coupling: 0.0,
            amount: 1.0,
        }
    }

    fn moments(g: &HashGrain, d: [f32; 3]) -> ([f64; 3], [f64; 3]) {
        let n = 60000u32;
        let (mut m, mut v) = ([0.0f64; 3], [0.0f64; 3]);
        for i in 0..n {
            let o = grain_dev(g, d, i % 251, i / 251);
            for c in 0..3 {
                m[c] += o[c] as f64 / n as f64;
                v[c] += (o[c] as f64).powi(2) / n as f64;
            }
        }
        (m, std::array::from_fn(|c| (v[c] - m[c] * m[c]).sqrt()))
    }

    /// The parity with the GPU is tested on the whole chain (core filming.rs); this pins the shader's constants.
    #[test]
    fn wgsl_source_carries_the_same_constants() {
        let src = include_str!("../../spektrafilm-shaders/wgsl/grain_hash.wgsl");
        for k in [
            "747796405u", "2891336453u", "277803737u", "0x68e31da4u", "0x9e3779b9u", "0x7f4a7c15u", "0x9e3779b1u", "0x85ebca6bu",
            "0x27d4eb2fu", "6.2831855", "EXACT_MAX_MEAN: f32 = 30.0", "MAX_STEPS: u32 = 120u", "layer + pop * 10u",
        ] {
            assert!(src.contains(k), "WGSL missing {k}");
        }
    }

    /// The grain never moves the tone (zero mean, sparse crystals included), and its strength follows Selwyn's law: crystals of
    /// 4x the area (a quarter of them per pixel) give twice the deviation.
    #[test]
    fn zero_mean_and_selwyn() {
        for d in [[0.15f32, 0.2, 0.25], [1.0, 1.2, 1.4], [2.2, 2.3, 2.4]] {
            let ((m1, s1), (m4, s4)) = (moments(&setup(800.0), d), moments(&setup(200.0), d));
            for c in 0..3 {
                assert!(m1[c].abs() < 4.0 * s1[c] / 60000f64.sqrt() + 1e-4 && m4[c].abs() < 4.0 * s4[c] / 60000f64.sqrt() + 1e-4, "mean {m1:?} {m4:?}");
                assert!((s4[c] / s1[c] - 2.0).abs() < 0.06, "std ratio {} at {d:?}", s4[c] / s1[c]);
            }
        }
    }

    #[test]
    fn same_film_position_is_identical_across_regions() {
        let (w, h, x0, y0, cw, ch) = (64u32, 48u32, 21u32, 9u32, 30u32, 25u32);
        let mut s = 3u64;
        let mut img = ImageBuf::new(w, h);
        img.data.iter_mut().for_each(|v| *v = from_f32(lcg(&mut s) * 2.5));
        let mut crop = ImageBuf::new(cw, ch);
        for y in 0..ch {
            for x in 0..cw {
                crop.set(x, y, img.get(x0 + x, y0 + y));
            }
        }
        let g = setup(150.0);
        let (whole, tile) = (grain_dev_image(&img, &g), grain_dev_image(&crop, &HashGrain { origin: [x0, y0], ..g }));
        for y in 0..ch {
            for x in 0..cw {
                assert_eq!(whole.get(x0 + x, y0 + y), tile.get(x, y));
            }
        }
    }

    #[test]
    fn coupling_and_monochrome_make_it_grey() {
        for g in [HashGrain { layer_coupling: 1.0, ..setup(300.0) }, HashGrain { monochrome: true, density_max: [3.0; 3], uniformity: [0.97; 3], ..setup(300.0) }] {
            let o = grain_dev(&g, [1.0; 3], 5, 7);
            assert!((o[0] - o[1]).abs() < 1e-6 && (o[0] - o[2]).abs() < 1e-6, "{o:?}");
        }
    }
}
