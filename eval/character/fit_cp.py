"""Fit a stock's FilmCharacter (engine params.rs) on the Color Precision chart frames: the mean over the frames (Frontier and
Noritsu, -1 / 0 / +1 EV) of render(S) - render(Ref) against the same for the real scans. See eval/V4.md "Stock character".
Ref: Gold 200, or another stock with its own character (REF_ID REF_NAME REF_CHAR.json): the Fuji charts were shot in another
session (its wall; its light: sim.py LIGHTS), so X-Tra is fitted against C200 of the same session (Pro 400H was, until fit_abs.py).
  CP_REAL=real_all.json SG_REF=ColorCheckerSG_After_Nov2014.txt python3 -I fit_cp.py STOCK_ID CP_NAME [REF_ID REF_NAME REF_CHAR.json]
CP_REAL: eval/frontier_cp/measure_real.py over the CP Charts frames of Ref and the stock (both scanners, -1 / 0 / +1 EV; the Fuji
ones with SET=Fuji), frames named NAME-EV-SCANNER.
Env: CHAR_WORK (scratch dir, default ./work), ITERS (Gauss-Newton iterations per stage, 5), MU (initial damping, 0.01), INIT (a start
FilmCharacter json), SKIP (frames left out, EV-SCANNER,...; X-Tra: minus1EV-Noritsu, see BLACK_MAX). Writes char_STOCK_ID.json."""
import sys, os, json, numpy as np, subprocess, cv2
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
sys.path.insert(0, ROOT + '/eval/frontier_cp'); sys.path.insert(0, ROOT + '/eval')
import sim, mkfrontier
from labd50 import lin2lab, enc2lab
from appconst import app_const
WORK = os.path.abspath(os.environ.get('CHAR_WORK', 'work')); os.makedirs(WORK, exist_ok=True)
EVS = {'minus1EV': -1.0, '0EV': 0.0, 'plus1EV': 1.0}
SCANS = ['Frontier', 'Noritsu']
DS = 2   # the chart rendered at half size (same 36 mm frame: the film's spatial effects keep their size in um)
def chart(session):
    """The chart under a session's light (sim.py LIGHTS), at half size: saved for sf-eval; (image, SG centres, card centres)."""
    img, cen, kd, _ = sim.scene(session)
    small = cv2.resize(img, (img.shape[1] // DS, img.shape[0] // DS), interpolation=cv2.INTER_AREA).astype(np.float32)
    np.save(f'{WORK}/scene_{session}.npy', small); return small, cen, kd
small, cen, kd = [chart(s) for s in sim.LIGHTS][0]   # the centres are the same in every session
session = lambda stock: 'Fuji' if stock.startswith('fujifilm') else 'Charts'   # the Fujis' charts were shot in another one
NAMES = sim.NAMES
REAL = json.load(open(os.environ.get('CP_REAL', 'real_all.json')))['frames']
from sgref import REF
keep = [i for i, n in enumerate(NAMES) if n not in ('I4', 'M3')]
PTS = [cen[NAMES[i]] for i in keep] + list(kd)
R = 3
_ref = np.array([REF[NAMES[i]] for i in keep])
NEUT = np.r_[np.hypot(_ref[:, 1], _ref[:, 2]) < 5, np.ones(len(kd), bool)]   # the SG's neutral patches and the Kodak steps
def data_dir(stock):
    d = f'{WORK}/data_{stock}'
    if not os.path.exists(d):
        os.makedirs(d + '/profiles')
        for f in os.listdir(ROOT + '/web/data'):
            if f != 'profiles': os.symlink(f'{ROOT}/web/data/{f}', f'{d}/{f}')
        for f in os.listdir(ROOT + '/web/data/profiles'):
            if f != 'kodak_gold_200.json': os.symlink(f'{ROOT}/web/data/profiles/{f}', f'{d}/profiles/{f}')
        os.symlink(f'{ROOT}/web/data/profiles/{stock}.json', f'{d}/profiles/kodak_gold_200.json')
    return d
def params(stock, scan, char):
    if scan == 'Frontier':
        m = dict(app_const('V4_FRONTIER')); m['auto'] = dict(app_const('V4_AUTO'), neutral_sigma=app_const('V4_NEUTRAL_SIGMA'))
    else:
        m = dict(app_const('V4_NORITSU')); m['auto'] = dict(app_const('V4_NORITSU_AUTO'), neutral_sigma=app_const('V4_NEUTRAL_SIGMA'))
    ov = {'scanner': {'frontier': {'model': m}}, 'film_render': {'character': char}}
    if stock != 'kodak_gold_200': ov['film_render'].update({'layer_speed_ev': [0, 0, 0], 'shoulder_log_e': 0, 'shoulder_tau': 0})
    return mkfrontier.params(ov)
def render(stock, scan, ev, char, tag, params=params):
    pj = f'{WORK}/p_{tag}.json'; out = f'{WORK}/r_{tag}.npy'   # floats: 8 bits hide the steps of a fit in the deep shadows
    json.dump(params(stock, scan, char), open(pj, 'w'))
    cmd = [f'{ROOT}/engine/target/release/sf-eval', 'image', '--params', pj, '--in', f'{WORK}/scene_{session(stock)}.npy', '--out', out,
           '--output-space', 'bt2020', '--data', data_dir(stock), '--under', '0', '--gains', ','.join([str(2 ** ev)] * 3)]
    r = subprocess.run(cmd, env=dict(os.environ, LD_LIBRARY_PATH=sim.openblas()), capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)
    lin = sim.enc_lin(np.load(out))
    m = lambda p: lin[p[1] // DS - R:p[1] // DS + R + 1, p[0] // DS - R:p[0] // DS + R + 1].reshape(-1, 3).mean(0)
    return lin2lab(np.array([m(p) for p in PTS]))
def real_lab(name, scan, evn):
    f = REAL[f'{name}-{evn}-{scan}']
    sg = enc2lab(np.array(f['sg_rgb']))[keep]; k = enc2lab(np.array(f['kodak_rgb']))
    return np.vstack([sg, k])
# A frame whose darkest patch prints above this L* is a failed negative (veiled shadows: their tint is the scan's noise and
# lift, not the stock's): Superia 400 at -1 EV on the Noritsu reads 21, the other 53 chart frames 1-9. Left in, it alone made
# X-Tra's shadows green-yellow (tint B -0.118: rocks in shade green on a photo), which the site's photo scenes do not show.
BLACK_MAX = 12.0
NP = 14   # contrast, shadow contrast, interimage matrix rows with zero sum (2 free per row: a row constant does nothing on
# zero-sum deviations), tints R / B at the 3 inner levels (-1.5 / 0 / +1.5 EV): the chart's neutrals do not reach +-3 EV, so
# the end knots take their neighbour's value (flat beyond the data). Free there, they extrapolated: X-Tra's -3 EV tint B +0.12
# made a photo's deep shadows b* -14 against Gold where the pairs say ~-3.
def unpack(x):
    m = [[float(x[2 + 2 * c]), float(x[3 + 2 * c]), float(-x[2 + 2 * c] - x[3 + 2 * c])] for c in range(3)]
    return {'contrast': float(x[0]), 'shadow_contrast': float(x[1]), 'matrix': m, 'tint_r': ends(x[8:11]), 'tint_b': ends(x[11:14])}
def ends(t):
    return [float(t[0]), *map(float, t), float(t[2])]
def pack(c):
    m = np.array(c.get('matrix', np.zeros((3, 3)))); m = m - m.mean(1, keepdims=True)
    return np.r_[c.get('contrast', 0), c.get('shadow_contrast', 0), m[:, :2].ravel(), c.get('tint_r', [0] * 5)[1:4], c.get('tint_b', [0] * 5)[1:4]]
def regv(x):   # small interimage, smooth tints (first and second differences: no zig-zag between knots), contrast free-ish
    return np.concatenate([x[2:8], np.diff(x[8:11]), np.diff(x[11:14]), 30 * np.diff(x[8:11], 2), 30 * np.diff(x[11:14], 2), 0.2 * x[:2]])
LAM = 0.3   # regularisation weight (density units): keeps the matrix / tints small where the data do not pin them (a choice)
GREY_P = [0, 1] + list(range(8, 14))   # contrast, shadow contrast, the tints: the grey axis
COLOUR_P = list(range(2, 8))            # the interimage matrix: colour only (a grey has no deviation for it to act on)
H = 0.01    # finite-difference step (density); chosen when the render was read at 8 bits
pool = ThreadPoolExecutor(4)
def gauss_newton(res, x, iters, mu, idx):
    """Levenberg-Marquardt on the parameters idx of res(x) (finite-difference Jacobian, step H): near linear in the character."""
    idx = list(idx); f0 = res(x); cost = 0.5 * f0 @ f0
    for it in range(iters):
        J = np.stack([(res(x + H * np.eye(NP)[i]) - f0) / H for i in idx], axis=1)
        for _ in range(5):
            step = np.zeros(NP); step[idx] = np.linalg.solve(J.T @ J + mu * np.diag(np.diag(J.T @ J) + 1e-6), -J.T @ f0)
            f1 = res(x + step); c1 = 0.5 * f1 @ f1
            print(f'iter {it} mu {mu:.2g} cost {cost:.1f} -> {c1:.1f}', flush=True)
            if c1 < cost:
                x, f0, cost, mu = x + step, f1, c1, mu / 3
                break
            mu *= 4
    return x
def two_stage(res, x, stage):
    """The grey axis (contrast, tints) on the greys alone, then the colour (interimage) on the colours alone; stage: a one-item
    list res reads. One joint fit let the tints buy colour patches with the greys (Portra 400's mid greys came out a* -9 /
    b* -12 against a real -2 / -4)."""
    it, mu = int(os.environ.get('ITERS', 5)), float(os.environ.get('MU', 0.01))
    stage[0] = 'grey'; x = gauss_newton(res, x, it, mu, GREY_P)
    stage[0] = 'colour'; return gauss_newton(res, x, it, mu, COLOUR_P)
def start():
    return pack(json.load(open(os.environ['INIT']))) if os.environ.get('INIT') else np.zeros(NP)
if __name__ == '__main__':
    stock, name = sys.argv[1], sys.argv[2]
    refst, refname, refchar = sys.argv[3:6] if len(sys.argv) > 3 else ('kodak_gold_200', 'Gold', None)
    rch = json.load(open(refchar)) if refchar else {}
    data_dir(stock); data_dir(refst)
    skip = set(filter(None, os.environ.get('SKIP', '').split(',')))
    frames = [(sc, e) for sc in SCANS for e in EVS if f'{e}-{sc}' not in skip]
    for sc, e in frames:
        if (b := real_lab(name, sc, e)[:, 0].min()) > BLACK_MAX: sys.exit(f'{name} {e} {sc}: darkest patch L* {b:.0f}, a failed negative: SKIP it')
    ref = {(sc, e): render(refst, sc, EVS[e], rch, f'{refst}_{sc}_{e}_{os.getpid()}') for sc, e in frames}
    tgt = {k: ref[k] + real_lab(name, *k) - real_lab(refname, *k) for k in ref}
    stage = ['grey']
    def res(x, final=False):
        ch = unpack(x); keys = list(ref)
        outs = list(pool.map(lambda k: render(stock, k[0], EVS[k[1]], ch, f'{stock}_{k[0]}_{k[1]}_{os.getpid()}_{abs(hash(k))}'), keys))
        # the stock's common character: the mean over the frames (2 scanners x 3 EV) of S - Ref, ours against the real; the
        # frame-to-frame part of the real difference is the lab's (exposure, AutoSetup on each frame), not the stock's
        od = np.mean([o - ref[k] for o, k in zip(outs, keys)], 0); rd = np.mean([tgt[k] - ref[k] for k in keys], 0)
        d = od - rd; d[:, 0] -= d[NEUT, 0].mean()   # the operator's exposure: a mean L* offset (on the greys) is a nuisance
        r = d[NEUT if stage[0] == 'grey' else ~NEUT].ravel() * np.sqrt(len(keys))
        reg = LAM * 20 * regv(x)
        return np.concatenate([r, reg]) if not final else (outs, keys)
    def report(x, label):
        outs, keys = res(x, True)
        od = np.mean([o - ref[k] for o, k in zip(outs, keys)], 0); rd = np.mean([tgt[k] - ref[k] for k in keys], 0)
        gL = np.mean([ref[k] for k in keys], 0)[:, 0]; rows = []
        for lo, hi in [(5, 25), (25, 45), (45, 65), (65, 85), (85, 100)]:
            m = NEUT & (gL >= lo) & (gL < hi)
            if m.any(): rows.append(f'L{lo}-{hi} ours {od[m, 1].mean():+.1f}/{od[m, 2].mean():+.1f} real {rd[m, 1].mean():+.1f}/{rd[m, 2].mean():+.1f}')
        print(label, 'greys a*/b* (S-Ref):', ' | '.join(rows))
        e = od - rd; e[:, 0] -= e[NEUT, 0].mean()
        print(label, f'common error: greys {np.linalg.norm(e[NEUT], axis=1).mean():.2f} colours {np.linalg.norm(e[~NEUT], axis=1).mean():.2f} | '
              f'real magnitude {np.linalg.norm(rd, axis=1).mean():.2f}', flush=True)
        for o, k in zip(outs, keys):
            d = o - tgt[k]; d[:, 0] -= d[:, 0].mean(); g = o - ref[k]; t = tgt[k] - ref[k]
            print(f'{label} {k[0][:4]} {k[1]:8s} dE76 to target {np.linalg.norm(d, axis=1).mean():5.2f} | '
                  f'(S-Ref) ours {np.linalg.norm(g, axis=1).mean():5.2f} real {np.linalg.norm(t, axis=1).mean():5.2f}', flush=True)
    x = start()
    report(x, 'before')
    x = two_stage(res, x, stage)
    report(x, 'after ')
    json.dump(unpack(x), open(f'char_{stock}.json', 'w'), indent=1)
    print(json.dumps(unpack(x)))
