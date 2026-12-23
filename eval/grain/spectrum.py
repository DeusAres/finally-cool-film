"""The grain of a flat patch as a spectrum: Lab power by band of spatial frequency on the film (cycles / mm). The strength is the
bands' sum, the size how it falls from one band to the next: one measure for the real scans (real.py) and for ours (ours.py)."""
import os, sys, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontier_cp'))
from labd50 import enc2lab
# octaves; under 4 c/mm a 0.5 mm patch only holds shading, over 32 the scans' own pixels (11.5-13 um: Nyquist 38-43) and JPEG
BANDS = [(4, 8), (8, 16), (16, 32)]
ZONES = [(8, 20), (20, 35), (35, 50), (50, 65), (65, 80), (80, 92)]   # L* of the patch
def power(rgb8, um):
    """rgb8: square n x n x 3 patch (0-255), um: its pixel. -> mean L*, power [bands][L a b] (L*^2)."""
    lab = enc2lab(rgb8.reshape(-1, 3).astype(float)).reshape(rgb8.shape); n = lab.shape[0]; m = lab.mean((0, 1))
    y, x = np.mgrid[:n, :n] / n - .5; A = np.c_[np.ones(n * n), x.ravel(), y.ravel(), (x * x).ravel(), (y * y).ravel(), (x * y).ravel()]
    z = lab.reshape(-1, 3); z = (z - A @ np.linalg.lstsq(A, z, rcond=None)[0]).reshape(lab.shape)   # shading out
    w = np.hanning(n + 2)[1:-1]; w = np.outer(w, w); w /= np.sqrt((w * w).mean())
    P = np.abs(np.fft.fft2(z * w[..., None], axes=(0, 1))) ** 2 / n ** 4
    f = np.fft.fftfreq(n, um / 1000); r = np.hypot(*np.meshgrid(f, f))
    return m, np.array([P[(r >= a) & (r < b)].sum(0) for a, b in BANDS])
def by_zone(L, P, ok=None):
    """std (L* a* b*) per zone and band: root of the median power over the zone's patches. nan: under 4 patches."""
    L, P = np.asarray(L), np.asarray(P); ok = np.ones(len(L), bool) if ok is None else ok
    return np.array([np.sqrt(np.median(P[k], 0)) if (k := ok & (L >= a) & (L < b)).sum() > 3 else np.full(P.shape[1:], np.nan) for a, b in ZONES])
