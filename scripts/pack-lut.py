"""Pack the spectral upsampling LUT (spektrafilm's irradiance_xy_tc.npy, float16 (N, N, 81)) into what the app downloads.

    python3 scripts/pack-lut.py irradiance_xy_tc.npy web/data/luts/spectral_upsampling/irradiance_xy_tc.f16p

Lossless: each value's 16 bits minus their prediction from the neighbours on the two chromaticity axes (up + left - up-left,
mod 2^16), then all the low bytes, then all the high ones. Same size, but GitHub Pages' gzip takes it to 1.8 MB, not 4.8.
Read back by spectral_service.rs load_spectra_lut. No header: N follows from the length.
"""
import sys

import numpy as np

src, dst = sys.argv[1:]
a = np.load(src)
assert a.dtype == np.float16 and a.ndim == 3 and a.shape[0] == a.shape[1] and a.shape[2] == 81, (a.dtype, a.shape)
d = np.ascontiguousarray(a).view(np.uint16).copy()
d[:, 1:] -= d[:, :-1].copy()
d[1:] -= d[:-1].copy()
d.astype('<u2').view(np.uint8).reshape(-1, 2).T.tofile(dst)
