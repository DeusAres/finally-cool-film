"""Fit a stock's FilmCharacter on same-scene pair statistics (real S vs real Ref): grey tint by Ref L* band, chroma ratio and
hue shift by Ref hue family, reproduced as ours(S) - ours(Ref) on the simulated chart (Ref with its own character).
  python3 -I fit_pairs.py STOCK REF_STOCK REF_CHAR.json|- TARGET.json SCAN   (TARGET: pairstats.py's output, or by hand)
Runs on fit_cp.py's chart and engine chain (same env). Writes char_STOCK.json."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # python3 -I leaves the script's folder out
import fit_cp as F
from sgref import REF
BANDS = [(5, 20), (20, 35), (35, 50), (50, 65), (65, 80), (80, 95)]
EVL = {'0EV': 0.0, 'plus1EV': 1.0}
nk = len(F.keep)
refLab = np.array([REF[F.NAMES[i]] for i in F.keep]); neutral_sg = np.hypot(refLab[:, 1], refLab[:, 2]) < 5
NEUT = np.r_[neutral_sg, np.ones(20, bool)]
def stats(ref, s):
    """ref, s: Lab per point (SG kept + 20 Kodak). Returns grey [6 x (dL, da, db)] and fam [6 x (C ratio, dhue)] (NaN: none)."""
    d = s - ref; d[:, 0] -= d[NEUT, 0].mean()
    g = np.full((6, 3), np.nan)
    for i, (lo, hi) in enumerate(BANDS):
        m = NEUT & (ref[:, 0] >= lo) & (ref[:, 0] < hi)
        if m.any(): g[i] = d[m].mean(0)
    Cr = np.hypot(ref[:, 1], ref[:, 2]); Cs = np.hypot(s[:, 1], s[:, 2])
    hr = np.degrees(np.arctan2(ref[:, 2], ref[:, 1])) % 360; hs = np.degrees(np.arctan2(s[:, 2], s[:, 1])) % 360
    fam = (((hr + 30) % 360) // 60).astype(int)
    f = np.full((6, 2), np.nan)
    for k in range(6):
        m = ~NEUT & (Cr > 15) & (fam == k)
        if m.sum() >= 3: f[k] = [np.mean(Cs[m] / Cr[m]), np.mean((hs[m] - hr[m] + 180) % 360 - 180)]
    per = (fam, ~NEUT & (Cr > 15), np.c_[Cs / Cr, (hs - hr + 180) % 360 - 180])   # per patch: family, chromatic, (C ratio, dhue)
    return g, f, per
if __name__ == '__main__':
    stock, refst, refchar, tgtf, scan = sys.argv[1:6]
    rch = {} if refchar == '-' else json.load(open(refchar))
    T = json.load(open(tgtf))
    tg = np.array([[np.nan] * 3 if v is None else v for v in T['grey']], float)
    tf = np.array([[np.nan] * 2 if v is None else v[:2] for v in T['fam']], float)
    tg[:, 0] -= np.nanmean(tg[:, 0])
    F.data_dir(stock); F.data_dir(refst)
    refs = {e: F.render(refst, scan, ev, rch, f'sref_{refst}_{scan}_{e}') for e, ev in EVL.items()}
    NO_DATA_W = 1.0
    LAM = float(os.environ.get('LAM', 1.0))   # stronger than fit_cp's: ~24 statistics against 18 parameters (a choice)
    stage = ['grey']
    def res(x, report=False):
        ch = F.unpack(x)
        outs = list(F.pool.map(lambda e: F.render(stock, scan, EVL[e], ch, f's_{stock}_{scan}_{e}_{os.getpid()}'), EVL))
        r = []
        for o, e in zip(outs, EVL):
            g, f, (pf, pm, pv) = stats(refs[e], o)
            dg = g - tg; df = (f - tf) * np.array([30.0, 0.3])   # C ratio x 30 (a chroma of 30), hue deg x 0.3 (~ dE at C 17)
            # a hue family the pairs do not measure: each of its patches held at the reference stock's (ratio 1, no rotation), as
            # firmly as a measured family (NO_DATA_W 1.0, 1 / sqrt(n) per patch). Held by the family's mean at 0.3, X-Tra's matrix
            # turned skies violet (a test photo's sky hue 256 -> 275 deg against Ultramax): the family's cyans and blues rotated
            # opposite ways and the mean did not see it.
            nd = np.isnan(tf[:, 0]); df[nd] = 0
            m = pm & nd[pf]; n = np.bincount(pf[m], minlength=6)[pf[m]]
            hold = ((pv[m] - [1.0, 0.0]) * np.array([30.0, 0.3]) * NO_DATA_W / np.sqrt(n)[:, None]).ravel()
            if report: print(e, 'grey ours', np.round(g, 1).tolist(), '\n   target', np.round(tg, 1).tolist(), '\n  fam ours', np.round(f, 2).tolist(), '\n   target', np.round(tf, 2).tolist(), flush=True)
            r += [np.nan_to_num(dg.ravel())] if stage[0] == 'grey' else [np.nan_to_num(df.ravel()), hold]   # fit_cp.two_stage
        reg = LAM * 20 * F.regv(x)
        return np.concatenate(r + [reg])
    x = F.start()
    res(x, True)
    x = F.two_stage(res, x, stage)
    res(x, True)
    json.dump(F.unpack(x), open(f'char_{stock}.json', 'w'), indent=1)
    print(json.dumps(F.unpack(x)))
