/// Spectral upsampling service: loads the Hanatos2025 spectra LUT and computes
/// the TC LUT for a given film stock's sensitivity.
///
/// Port of Python `compute_hanatos2025_tc_lut` and `_load_hanatos2025_spectra_lut`.
use std::path::Path;

use spektrafilm_math::npy;
use spektrafilm_math::spectral::{self, N_WAVELENGTHS, TcLut};

// Pull in BLAS for the spectra→tc_lut contraction (matches Python's
// opt_einsum + numpy summation pattern bit-for-bit on macOS Accelerate).
#[cfg(not(any(target_os = "windows", target_arch = "wasm32")))]
#[allow(unused_imports)]
use blas_src as _;

fn dgemm_no_transpose(a: &[f64], b: &[f64], c: &mut [f64], m: usize, n: usize, k: usize) {
    assert_eq!(a.len(), m * k, "dgemm_no_transpose: a.len() != m*k");
    assert_eq!(b.len(), k * n, "dgemm_no_transpose: b.len() != k*n");
    assert_eq!(c.len(), m * n, "dgemm_no_transpose: c.len() != m*n");

    #[cfg(not(any(target_os = "windows", target_arch = "wasm32")))]
    unsafe {
        cblas::dgemm(
            cblas::Layout::RowMajor,
            cblas::Transpose::None,
            cblas::Transpose::None,
            m as i32,
            n as i32,
            k as i32,
            1.0,
            a,
            k as i32,
            b,
            n as i32,
            0.0,
            c,
            n as i32,
        );
    }

    #[cfg(any(target_os = "windows", target_arch = "wasm32"))]
    {
        for row in 0..m {
            for col in 0..n {
                let mut sum = 0.0f64;
                for kk in 0..k {
                    sum += a[row * k + kk] * b[kk * n + col];
                }
                c[row * n + col] = sum;
            }
        }
    }
}

/// Load the spectra LUT, packed by scripts/pack-lut.py.
/// Shape: (size, size, 81) — maps tc coordinates → 81-wavelength spectra.
pub fn load_spectra_lut(data_dir: &Path) -> Result<SpectraLut, String> {
    let path = data_dir
        .join("luts")
        .join("spectral_upsampling")
        .join("irradiance_xy_tc.f16p");

    let file = crate::vfs::read(&path)
        .map_err(|e| format!("opening spectra LUT {}: {e}", path.display()))?;
    unpack_spectra_lut(&file).ok_or_else(|| format!("spectra LUT {}: bad length {}", path.display(), file.len()))
}

/// Undo scripts/pack-lut.py: the low bytes then the high ones of float16 bits, each minus its prediction from the neighbours
/// (up + left - up-left, mod 2^16). `None`: not the length of an (N, N, 81) table.
fn unpack_spectra_lut(bytes: &[u8]) -> Option<SpectraLut> {
    let n = bytes.len() / 2;
    let size = ((n / N_WAVELENGTHS) as f64).sqrt().round() as usize;
    if size == 0 || size * size * N_WAVELENGTHS * 2 != bytes.len() {
        return None;
    }
    let row = size * N_WAVELENGTHS;
    // A row at a time (`up`: the sums down the columns so far, `cur`: this row's values), so that only the f32 table is ever whole:
    // on wasm the heap keeps its peak for good.
    let (mut up, mut cur) = (vec![0u16; row], vec![0u16; row]);
    let mut data = Vec::with_capacity(n);
    let (lo, hi) = bytes.split_at(n);
    for (lo, hi) in lo.chunks_exact(row).zip(hi.chunks_exact(row)) {
        for ((u, &l), &h) in up.iter_mut().zip(lo).zip(hi) {
            *u = u.wrapping_add(u16::from_le_bytes([l, h]));
        }
        cur.copy_from_slice(&up);
        for k in N_WAVELENGTHS..row {
            cur[k] = cur[k].wrapping_add(cur[k - N_WAVELENGTHS]);
        }
        data.extend(cur.iter().map(|&b| half::f16::from_bits(b).to_f32()));
    }
    Some(SpectraLut { size, n_wavelengths: N_WAVELENGTHS, data })
}

/// Load the arctic2026alpha02 effective-reflectance LUT.
///
/// Shape: (size, size, 81). The table is a D65-recovered unit-bright
/// reflectance surface in triangular coordinates. At render time we relight it
/// by the film reference illuminant before integrating against film
/// sensitivity.
pub fn load_arctic2026alpha02_lut(data_dir: &Path) -> Result<SpectraLut, String> {
    let path = data_dir
        .join("luts")
        .join("spectral_upsampling")
        .join("arctic2026alpha02")
        .join("reflectance_xy_tc.npy");

    let file = crate::vfs::read(&path)
        .map_err(|e| format!("opening arctic2026alpha02 LUT {}: {e}", path.display()))?;
    let reader = std::io::Cursor::new(&file[..]);

    let (shape, data) =
        npy::load_npy_f32(reader).map_err(|e| format!("loading arctic2026alpha02 LUT: {e}"))?;

    if shape.len() != 3 || shape[2] != N_WAVELENGTHS {
        return Err(format!(
            "arctic2026alpha02 LUT shape mismatch: expected (N, N, {N_WAVELENGTHS}), got {shape:?}"
        ));
    }
    if shape[0] != shape[1] {
        return Err(format!(
            "arctic2026alpha02 LUT must be square, got {}x{}",
            shape[0], shape[1]
        ));
    }

    Ok(SpectraLut {
        size: shape[0],
        n_wavelengths: shape[2],
        data,
    })
}

pub struct SpectraLut {
    pub size: usize,
    pub n_wavelengths: usize,
    /// Flat: [size * size * n_wavelengths]
    pub data: Vec<f32>,
}

impl SpectraLut {
    /// Get spectrum at grid position (i, j). Returns slice of n_wavelengths.
    pub fn spectrum(&self, i: usize, j: usize) -> &[f32] {
        let start = (i * self.size + j) * self.n_wavelengths;
        &self.data[start..start + self.n_wavelengths]
    }
}

/// Compute the TC LUT for a given film stock.
///
/// Port of Python `compute_hanatos2025_tc_lut`:
///   tc_lut[i][j][c] = sum_wl( spectra_lut[i][j][wl] * sensitivity[wl][c] )
///
/// The result maps tc coordinates → per-channel film raw exposure,
/// normalized so that the reference illuminant midgray produces balanced
/// exposure on the green channel (matching Python's `raw / raw_midgray[1]`).
pub fn compute_tc_lut(spectra_lut: &SpectraLut, sensitivity: &[[f64; 3]]) -> TcLut {
    let size = spectra_lut.size;
    let n_wl = spectra_lut.n_wavelengths.min(sensitivity.len());
    let channels = 3;

    let mut data = vec![0.0f64; size * size * channels];

    for i in 0..size {
        for j in 0..size {
            let spectrum = spectra_lut.spectrum(i, j);
            let mut raw = [0.0f64; 3];
            for wl in 0..n_wl {
                for c in 0..3 {
                    raw[c] += spectrum[wl] as f64 * sensitivity[wl][c];
                }
            }
            let base = (i * size + j) * channels;
            data[base] = raw[0];
            data[base + 1] = raw[1];
            data[base + 2] = raw[2];
        }
    }

    TcLut {
        size,
        channels,
        data,
    }
}

/// Build a TC→film-raw LUT from an effective-reflectance surface by relighting
/// each reflectance with the film/reference illuminant first:
///
/// `raw[i,j,c] = sum_wl reflectance[i,j,wl] * illuminant[wl] * sensitivity[wl,c]`
pub fn compute_reflectance_tc_lut(
    reflectance_lut: &SpectraLut,
    sensitivity: &[[f64; 3]],
    illuminant: &[f64],
) -> TcLut {
    let size = reflectance_lut.size;
    let n_wl = reflectance_lut
        .n_wavelengths
        .min(sensitivity.len())
        .min(illuminant.len());
    let channels = 3;
    let mut data = vec![0.0f64; size * size * channels];

    for i in 0..size {
        for j in 0..size {
            let spectrum = reflectance_lut.spectrum(i, j);
            let mut raw = [0.0f64; 3];
            for wl in 0..n_wl {
                let lit = spectrum[wl] as f64 * illuminant[wl];
                for c in 0..3 {
                    raw[c] += lit * sensitivity[wl][c];
                }
            }
            let base = (i * size + j) * channels;
            data[base] = raw[0];
            data[base + 1] = raw[1];
            data[base + 2] = raw[2];
        }
    }

    TcLut {
        size,
        channels,
        data,
    }
}

/// Compute the TC LUT with spectral bandpass window (erf4 model).
///
/// The window models the camera's UV/IR sensitivity cutoff. It's applied
/// to the sensitivity before integration, with normalization to preserve
/// white balance.
///
/// `window_params`: (c_uv, sigma_uv, c_ir, sigma_ir) — erf4 bandpass parameters.
/// `illuminant`: reference illuminant SPD for normalization (f64 to
/// match Python parity — f32 illuminants drop ~7 decimal places per
/// sample, accumulating ~1e-9 error per LUT cell).
pub fn compute_tc_lut_with_window(
    spectra_lut: &SpectraLut,
    sensitivity: &[[f64; 3]],
    window_params: &[f64],
    illuminant: &[f64],
) -> TcLut {
    let n_wl = spectra_lut
        .n_wavelengths
        .min(sensitivity.len())
        .min(N_WAVELENGTHS);

    // Compute erf4 bandpass window in f64
    let window = if window_params.len() >= 4 {
        eval_erf4_bandpass(window_params)
    } else {
        vec![[1.0f64; 3]; N_WAVELENGTHS]
    };

    // Window normalization — Python:
    //   norm_num = np.sum(sens * illuminant[:, None] * window, axis=0)
    //   norm_den = np.sum(sens * illuminant[:, None], axis=0)
    //   normalization = norm_num / norm_den
    //   window /= normalization
    // Multiplication order per cell: `(sens * illuminant) * window`
    // — left-to-right. The 81-wavelength reduction in numpy uses
    // pairwise summation; for 81 elements that's recursive halving.
    // We replicate it via `pairwise_sum_f64`.
    let mut num_per_wl = [
        Vec::<f64>::with_capacity(n_wl),
        Vec::with_capacity(n_wl),
        Vec::with_capacity(n_wl),
    ];
    let mut den_per_wl = [
        Vec::<f64>::with_capacity(n_wl),
        Vec::with_capacity(n_wl),
        Vec::with_capacity(n_wl),
    ];
    for wl in 0..n_wl {
        for c in 0..3 {
            let si = sensitivity[wl][c] * illuminant[wl];
            num_per_wl[c].push(si * window[wl][c]);
            den_per_wl[c].push(si);
        }
    }
    let mut window_normalized = window.clone();
    for c in 0..3 {
        let num_c = pairwise_sum_f64(&num_per_wl[c]);
        let den_c = pairwise_sum_f64(&den_per_wl[c]);
        if num_c > 1e-10 && den_c > 1e-10 {
            let normalization_c = num_c / den_c;
            for wl in 0..n_wl {
                window_normalized[wl][c] = window[wl][c] / normalization_c;
            }
        }
    }

    // Compute raw LUT via BLAS dgemm to match Python's
    // `opt_einsum.contract('ijl,lm->ijm', spectra, sens*window)`.
    // numpy/opt_einsum routes this through GEMM with pairwise
    // accumulation, so a hand-rolled left-to-right loop is off by
    // 1-2 ULP per cell. Going through dgemm matches bit-for-bit.
    let size = spectra_lut.size;
    let channels = 3;
    let n_pix = size * size;
    // Build sens*window as (n_wl × 3) row-major.
    let mut sw_flat = vec![0.0f64; n_wl * 3];
    for wl in 0..n_wl {
        for c in 0..3 {
            sw_flat[wl * 3 + c] = sensitivity[wl][c] * window_normalized[wl][c];
        }
    }
    // A row of the table at a time: its spectra as f64 whole were 24 MB, the wasm heap's peak (which it keeps for good). The same
    // sums bit for bit (each cell's is its own).
    let mut data = vec![0.0f64; n_pix * channels];
    let mut spec_f64 = vec![0.0f64; size * n_wl];
    for (spectra, out) in spectra_lut.data.chunks_exact(size * spectra_lut.n_wavelengths).zip(data.chunks_exact_mut(size * channels)) {
        for (dst, src) in spec_f64.chunks_exact_mut(n_wl).zip(spectra.chunks_exact(spectra_lut.n_wavelengths)) {
            for (d, s) in dst.iter_mut().zip(src) {
                *d = *s as f64;
            }
        }
        dgemm_no_transpose(&spec_f64, &sw_flat, out, size, channels, n_wl);
    }

    TcLut {
        size,
        channels,
        data,
    }
}

/// Compute the midgray normalization factor for Hanatos2025.
///
/// Port of Python: `raw_midgray = einsum('k,km->m', illuminant * 0.184, sensitivity)`
/// then normalize by `raw_midgray[1]` (green channel).
pub fn compute_midgray_normalization(sensitivity: &[[f64; 3]], illuminant: &[f32]) -> f64 {
    let n_wl = sensitivity.len().min(illuminant.len());
    let mut raw_midgray = [0.0f64; 3];
    for wl in 0..n_wl {
        for c in 0..3 {
            raw_midgray[c] += illuminant[wl] as f64 * 0.184 * sensitivity[wl][c];
        }
    }
    if raw_midgray[1] > 1e-10 {
        1.0 / raw_midgray[1]
    } else {
        1.0
    }
}

/// Public re-export: pairwise sum for f64 spectra/wavelength reductions.
/// See `pairwise_sum_f64` doc below.
pub fn pairwise_sum_f64_pub(xs: &[f64]) -> f64 {
    pairwise_sum_f64(xs)
}

/// Pairwise (recursive-halving) f64 summation. Matches numpy's
/// `np.add.reduce` reduction pattern, which is what `np.sum` uses for
/// 1-D arrays. For 81 elements this is recursive halving; the result
/// differs from a naive left-to-right sum by 1-2 ULPs but matches numpy
/// bit-for-bit.
fn pairwise_sum_f64(xs: &[f64]) -> f64 {
    match xs.len() {
        0 => 0.0,
        1 => xs[0],
        2 => xs[0] + xs[1],
        n => {
            let mid = n / 2;
            pairwise_sum_f64(&xs[..mid]) + pairwise_sum_f64(&xs[mid..])
        }
    }
}

/// Evaluate the erf4 spectral bandpass window.
/// params: (c_uv, sigma_uv, c_ir, sigma_ir)
/// Returns [81][3] window values (same for all 3 channels in erf4 model).
fn eval_erf4_bandpass(params: &[f64]) -> Vec<[f64; 3]> {
    let sqrt2 = std::f64::consts::SQRT_2;
    let c_uv = params[0];
    let sigma_uv = params[1];
    let c_ir = params[2];
    let sigma_ir = params[3];

    let mut window = vec![[0.0f64; 3]; N_WAVELENGTHS];
    for i in 0..N_WAVELENGTHS {
        let wl = spectral::WAVELENGTH_MIN as f64 + (i as f64) * spectral::WAVELENGTH_STEP as f64;
        let edge_uv = 0.5 * (1.0 + erf((wl - c_uv) / (sigma_uv * sqrt2)));
        let edge_ir = 0.5 * (1.0 - erf((wl - c_ir) / (sigma_ir * sqrt2)));
        let w = edge_uv * edge_ir;
        window[i] = [w, w, w];
    }
    window
}

/// f64 erf via libm — matches scipy.special.erf at full f64 precision.
#[inline]
fn erf(x: f64) -> f64 {
    libm::erf(x)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A table packed as scripts/pack-lut.py does comes back bit for bit; a wrong length is refused.
    #[test]
    fn spectra_lut_unpacks() {
        let (n, w) = (3usize, N_WAVELENGTHS);
        let v: Vec<u16> = (0..n * n * w).map(|k| half::f16::from_f32((k * 7919 % 1000) as f32 * 0.016).to_bits()).collect();
        let at = |i: isize, j: isize, l: usize| if i < 0 || j < 0 { 0 } else { v[(i as usize * n + j as usize) * w + l] };
        let mut d = Vec::new();
        for i in 0..n as isize {
            for j in 0..n as isize {
                for l in 0..w {
                    d.push(at(i, j, l).wrapping_sub(at(i - 1, j, l)).wrapping_sub(at(i, j - 1, l)).wrapping_add(at(i - 1, j - 1, l)));
                }
            }
        }
        let bytes: Vec<u8> = d.iter().map(|x| x.to_le_bytes()[0]).chain(d.iter().map(|x| x.to_le_bytes()[1])).collect();
        let lut = unpack_spectra_lut(&bytes).unwrap();
        assert_eq!(lut.size, n);
        assert!(lut.data.iter().zip(&v).all(|(a, &b)| *a == half::f16::from_bits(b).to_f32()));
        assert!(unpack_spectra_lut(&bytes[2..]).is_none());
    }
}
