"""Fit a stock's FilmCharacter on its own chart frames, ours against the real scan (no reference stock), greys and colours at once:
the Fujis (eval/frontier_cp/README.md "The Fujis' own fit"). Against a reference (fit_cp.py) a stock inherits what is wrong in the
reference's own character: X-Tra and Pro 400H carried C200's interimage, which came from 16 photo pairs.
  CP_REAL=real_fuji.json SG_REF=ColorCheckerSG_After_Nov2014.txt python3 -I fit_abs.py STOCK_ID START.json [EV,..]
START: {"Frontier": character, "Noritsu": character} (films.js filmCharacter; `toe` may miss). EV: the frames to fit (0EV: the
others stay for the test). The step is one for the film, the same for both machines; the 0 EV tint knot stays (the operator's keys, free in
every frame, take what every level shares: a chart cannot see it). Env: CHAR_WORK, ITERS (5), TOE_R (hold the toe's R slope there).
Writes fit_STOCK_ID.json as START; the mean of the tints at -1.5 / 0 / +1.5 EV is START's, for the same reason."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # python3 -I leaves the script's folder out
import fit_cp as F
sys.path.insert(0, F.ROOT + '/eval/frontier_cp')
from dark import CHARTS, frame, keyed
from de00 import de00
# x: contrast, shadow contrast | tints R, B at -3, -1.5, 1.5, 3 EV | interimage, 2 free per row (fit_cp.unpack) | toe R, B
WIDTH = np.r_[np.full(2, .1), np.full(8, .05), np.full(6, .1), np.full(2, .3)]     # each change's expected size (density units; a choice)
LAM = np.r_[np.full(2, 8.), np.full(8, 4.), np.full(6, 3.), np.full(2, 1.)]        # what one WIDTH costs, in Lab units over all patches (a
# choice: the tints' and the toe's halved or doubled moved the held-out means by 0.1 dE00 at most)
STEP = np.r_[np.full(2, .02), np.full(8, .02), np.full(6, .03), np.full(2, .08)]   # finite differences: above the render's 8-bit rounding
KEY_STEP = 0.04
FAR = 6.0      # Lab residual from which a patch counts less (robust: a printed colour out of the scanner's gamut must not drive the fit)
KNOTS = [0, 1, 3, 4]
C = np.r_[np.hypot(F._ref[:, 1], F._ref[:, 2]), np.zeros(len(F.kd))]
def pack(c):
    m = np.array(c['matrix']); return np.r_[c['contrast'], c['shadow_contrast'], np.array(c['tint_r'])[KNOTS], np.array(c['tint_b'])[KNOTS], m[:, :2].ravel(), c.get('toe', [0, 0])]
def unpack(x, tints0):
    """tints0: the 0 EV knots of R and B, which the fit leaves alone."""
    x = [float(v) for v in x]; tint = lambda i, t: [x[i], x[i + 1], t, x[i + 2], x[i + 3]]
    return {'contrast': x[0], 'shadow_contrast': x[1], 'matrix': [[a, b, -a - b] for a, b in zip(x[10:16:2], x[11:16:2])],
            'tint_r': tint(2, tints0[0]), 'tint_b': tint(6, tints0[1]), 'toe': x[16:18]}
def resid(ours, real):
    """Lab differences, a / b over CIEDE2000's chroma weight (1 + 0.045 C*); the patches at either clip left out."""
    w = 1 / (1 + 0.045 * np.hypot(real[:, 1], real[:, 2])); r = (ours - real) * np.c_[np.full(len(w), 0.8), w, w]
    r[(real[:, 0] > 97.5) | (real[:, 0] < 1.5)] = 0; return r.ravel()
def score(stock, chars, evs):
    for sc, ch in chars.items():
        for e in evs:
            o, r = frame(stock, sc, e, {}, ch); E = de00(r, o)
            print(f'  {sc:9s}{e:9s} dE00 colours {E[C > 8].mean():.2f}, dark {E[(C > 15) & (r[:, 0] < 42)].mean():.2f}, greys {E[C < 5].mean():.2f}', flush=True)
if __name__ == '__main__':
    stock, start = sys.argv[1], json.load(open(sys.argv[2])); evs = (sys.argv[3] if len(sys.argv) > 3 else '0EV').split(',')
    F.data_dir(stock); fr = [(sc, e) for sc in start for e in evs]; n = len(WIDTH); N = n + 4 * len(fr)
    mid = {sc: (c['tint_r'][2], c['tint_b'][2]) for sc, c in start.items()}; x0 = {sc: pack(c) for sc, c in start.items()}
    free = np.ones(n, bool)
    if 'TOE_R' in os.environ:
        free[16] = False
        for v in x0.values(): v[16] = float(os.environ['TOE_R'])
    x, keys = np.zeros(n), np.zeros((len(fr), 4))
    for it in range(int(os.environ.get('ITERS', 5))):
        jobs = [(j, None) for j in range(len(fr))] + [(j, i) for j in range(len(fr)) for i in range(n + 4) if i >= n or free[i]]
        def job(a):
            (sc, e), i = fr[a[0]], a[1]; d, k = x.copy(), keys[a[0]].copy()
            if i is not None and i < n: d[i] += STEP[i]
            elif i is not None: k[i - n] += KEY_STEP
            return resid(keyed(stock, sc, e, None, 'abs')(k, unpack(x0[sc] + d, mid[sc]), f'_{i}'), F.real_lab(CHARTS[stock], sc, e))
        out = dict(zip(jobs, F.pool.map(job, jobs))); A, b = [], []
        for j in range(len(fr)):
            r = out[j, None]; w = 1 / np.sqrt(1 + (r / FAR) ** 2); J = np.zeros((len(r), N))
            for (jj, i), v in out.items():
                if jj == j and i is not None: J[:, i if i < n else n + 4 * j + i - n] = (v - r) / (STEP[i] if i < n else KEY_STEP)
            A.append(J * w[:, None]); b.append(-r * w)
        P = np.zeros((n, N)); P[:, :n] = np.diag(LAM / WIDTH * np.sqrt(len(fr))); A.append(P); b.append(-P[:, :n] @ x)
        d = np.linalg.lstsq(np.vstack(A), np.concatenate(b), rcond=None)[0]; dx = np.clip(d[:n], -0.15, 0.15) * free
        x += dx; keys += np.clip(d[n:].reshape(-1, 4), -0.5, 0.5); print(f'iter {it}: largest step {np.abs(dx).max():.3f}', flush=True)
        if np.abs(dx).max() < 0.004: break
    fit = {sc: unpack(x0[sc] + x, mid[sc]) for sc in start}
    for sc, c in fit.items():
        for t in ('tint_r', 'tint_b'): c[t] = (np.array(c[t]) - (np.array(c[t]) - start[sc][t])[1:4].mean()).tolist()
    json.dump(fit, open(f'fit_{stock}.json', 'w'), indent=1)
    print('change', np.round(x, 3).tolist())
    for name, c in (('start', start), ('fit', fit)): print(name); score(stock, c, [e for e in F.EVS if f'{CHARTS[stock]}-{e}-Frontier' in F.REAL])
