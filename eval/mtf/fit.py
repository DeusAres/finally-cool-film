"""Each stock's emulsion spread (films.js `scatter`: [narrow um, wide um], the wide one's share per layer R G B) from its data sheet's MTF.
The sheet's curve is the whole film's, so our DIR couplers' adjacency (bench.py without scatter) is divided out first.
    python3 fit.py [films]    needs what bench.py needs; prints the values and what the engine then gives against the sheet"""
import sys, numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy.optimize import least_squares
from bench import bench, FREQ
# Response (1 = the coarse limit) at FREQ, R G B; read by eye off the published plots (+-5 %); nan: past the plot's end.
N = np.nan
SHEET = {
    'kodak_ektar_100':  [[1.08, .95, .60, .29, .147, N], [1.13, 1.08, .81, .54, .26, N], [1.10, .96, .73, .53, .385, N]],    # E-4046
    'kodak_portra_160': [[1.00, .86, .58, .31, .16, N], [1.16, 1.11, .84, .67, .40, N], [1.05, .94, .74, .55, .36, N]],      # E-4051
    'kodak_portra_400': [[1.06, .89, .65, .40, .21, N], [1.16, 1.11, .86, .61, .38, N], [1.10, 1.05, .88, .65, .46, N]],     # E-4050
    'kodak_portra_800': [[1.00, .77, .55, .31, .145, N], [1.20, 1.11, .84, .58, .34, N], [1.08, 1.00, .91, .69, .47, N]],    # E-4040
    'kodak_trix_400':   [[1.11, 1.04, .95, .56, N, N]] * 3,        # F-4017
    'kodak_tmax_100':   [[1.12, 1.15, 1.14, 1.00, .78, .64]] * 3,  # F-4016
    'kodak_tmax_400':   [[1.20, 1.22, 1.04, .73, .51, N]] * 3,     # F-4043
    # the slides (bench.py reads them as they are, no scanner: a positive)
    'kodak_ektachrome_100': [[.83, .69, .47, .235, .08, N], [.92, .81, .64, .36, .18, N], [.95, .86, .71, .46, .28, N]],    # E-4000
    'kodak_kodachrome_64': [1.21, .92, .69, .30, .105, N],         # E-88 (06/2009): one curve (visual), as Fuji's below
    # Fuji prints one curve: taken as the green layer's, red and blue at the Portras' mean ratio to green (an assumption)
    'fujifilm_c200':     [1.11, 1.00, .82, .58, .35, .24],         # AF3-0249E
    'fujifilm_xtra_400': [1.11, .98, .81, .57, .34, .225],         # AF3-0217E
    'fujifilm_pro_400h': [1.05, .89, .72, .51, .31, .22],          # AF3-176E
}
P = np.array([SHEET[f'kodak_portra_{k}'] for k in (160, 400, 800)]); R = (P / P[:, 1:2]).mean(0); R[:, 5] = R[:, 4]
SHEET = {k: np.array(v) * (R if np.ndim(v) == 1 else 1) for k, v in SHEET.items()}
f = np.array(FREQ) / 1000
def model(p): return np.array([(1 - w) * np.exp(-2 * (np.pi * p[0] * f) ** 2) + w * np.exp(-2 * (np.pi * p[1] * f) ** 2) for w in p[2:]])
def fit(film):
    A = bench(film, halation={'scatter_um': [0, 0]}).T; T = SHEET[film]; ok = ~np.isnan(T)
    r = lambda p: ((np.log(model(p)) - np.log(np.minimum(T / A, 1)))[ok])
    s = least_squares(r, [2, 6, .8, .5, .5], bounds=([.2, 3, 0, 0, 0], [5, 14, 1, 1, 1])).x.round(2)
    g = bench(film, halation={'scatter_um': list(s[:2]), 'scatter_wide': list(s[2:])}).T
    return film, s, T, g
if __name__ == '__main__':
    with ThreadPoolExecutor(4) as ex:
        for film, s, T, g in ex.map(fit, sys.argv[1:] or SHEET):
            print(f'{film:18s} um {list(map(float, s[:2]))} wide {list(map(float, s[2:]))}')
            for c in range(3 if np.ptp(np.nan_to_num(T), 0).max() > 0 else 1): print('   ', 'RGB'[c], *['%4.2f/%4.2f' % (a, b) for a, b in zip(g[c], T[c])])
