"""Fits every stock's grain (films.js `grain`: crystal area = strength, dye cloud = size) to the real charts, on both lab scanners at once: the strength on the
two, the size on the Noritsu, which resolves it (the Frontier's own softness is one number for all, look.js SCANNER_OPTICS_UM).
  python3 fit.py REAL.json OUT_DIR [--write]     one Newton step: renders the stocks as films.js has them (~2.5 min), prints ours against the
real and the next values; --write puts them into films.js. Two or three steps settle. REAL.json: real.py."""
import sys, os, re, json, argparse, numpy as np
sys.argv, A = sys.argv[:1], sys.argv[1:]
from ours import *
P = argparse.ArgumentParser(); P.add_argument('real'); P.add_argument('out'); P.add_argument('--write', action='store_true'); P.add_argument('--films'); P.add_argument('--keep', action='store_true', help='measure the renders already in OUT_DIR'); A = P.parse_args(A)
sys.argv = [sys.argv[0], A.real]; from table import table
FILMS_JS = os.path.join(WEB, 'lib', 'films.js')
# our stock -> (its chart, strength against it). T-Max is sold as Ektapan there. No chart: Phoenix 1.7x Gold (the smoothest areas of 14 real
# scans, a rough measure), Sun-kissed 1.25x Kodacolor 100 on its one chart, ~1.0x Gold (eval/newfilms): both take Gold's size.
REF = dict(kodak_gold_200=('Gold', 1), kodak_ultramax_400=('Ultramax', 1), kodak_portra_160=('Portra160', 1), kodak_portra_400=('Portra400', 1), kodak_portra_800=('Portra800', 1),
           kodak_ektar_100=('Ektar', 1), fujifilm_c200=('C200', 1), fujifilm_xtra_400=('Superia400', 1), fujifilm_pro_400h=('Pro400H', 1), harman_phoenix_200=('Gold', 1.7), lomochrome_92_sunkissed=('Gold', 1.25),
           kodak_trix_400=('Tri-X', 1), kodak_tmax_100=('Ektapan-100', 1), kodak_tmax_400=('Ektapan-400', 1), ilford_hp5=('HP5plus', 1), ilford_fp4=('FP4plus', 1), ilford_delta_3200=('Delta-3200', 1))
ZW = np.array([0, 1, 1, 1, 1, .5]); SC = (('frontier', 'Frontier'), ('noritsu', 'Noritsu'))   # zones: the mids; L* 8-20 is the toe's (few patches), over 80 the shoulder's
BW = lambda f: f.startswith(('ilford', 'kodak_t'))
K = .012   # d ln(fine / coarse) / d sigma^2 (um^-2), measured on our own renders at 12 um
def stat(t):
    T = np.sqrt((t[..., 0] ** 2).sum(1)); return T, np.log(t[1:5, 2, 0] / t[1:5, 0, 0])
def wmean(d): k = np.isfinite(d); return (d[k] * ZW[k]).sum() / ZW[k].sum()
if __name__ == '__main__':
    src = open(FILMS_JS).read(); F = A.films.split(',') if A.films else list(REF)
    FC, Z = {}, {}   # ln(ours / real): fine / coarse; ln(ours / real) per zone, the stock's strength apart
    if not A.keep: render(A.out, F, [s for s, _ in SC])
    for f in F:
        row = re.search(rf"id: '{f}'.*?grain: \{{ area: ([\d.]+), cloud: ([\d.]+)", src); area, cloud = map(float, row.groups()); ref, k = REF[f]; ds, dr, txt = [], [], []
        for s, m in SC:
            L, Q, _ = measure(f'{A.out}/{s}_{f}.png'); (T, r), (Tr, rr) = stat(at_zones(L[:, 0], Q)), stat(table(ref, m))
            d = np.log(T / (k * Tr)); ds.append(wmean(d)); Z[f, s] = d - ds[-1]; dr.append(np.nanmean(r) - np.nanmean(rr)); FC[f, s] = dr[-1]; txt.append(f"{s[0]} {' '.join('%4.1f' % v for v in T)} ({' '.join('%4.1f' % (k * v) for v in Tr)}) fine/coarse {np.exp(np.nanmean(r)):.2f} ({np.exp(np.nanmean(rr)):.2f})")
        c2 = np.clip(cloud ** 2 + dr[-1] / K, .25, 64); a2 = area * np.exp(-2 * np.mean(ds))
        print(f"{f[-18:]:18s} strength {' '.join('%+3.0f%%' % (100 * (np.exp(v) - 1)) for v in ds)} | {' | '.join(txt)} | area {area:.3g} -> {a2:.3g}, cloud {cloud:.1f} -> {np.sqrt(c2):.1f}")
        src = src.replace(row[0], re.sub(r'area: [\d.]+, cloud: [\d.]+', f'area: {a2:.3g}, cloud: {np.sqrt(c2):.1f}', row[0]))
    for g, bw in (('colour', False), ('black and white', True)):   # what GRAIN / GRAIN_BW (look.js) are tuned on
        v = [Z[f, s] for f, s in Z if BW(f) == bw]
        if v: print(f'{g}: ours / real by zone', *['%.2f' % np.exp(np.nanmean(c)) for c in np.array(v).T])
    print('fine / coarse, ours / real:', *[f'{s} {np.exp(np.mean([v for (f, t), v in FC.items() if t == s])):.2f}' for s, _ in SC])
    if A.write: open(FILMS_JS, 'w').write(src)
