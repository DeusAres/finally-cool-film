"""What each lab scanner prints wrong on every stock (the machine's, not the film's), and corrections of one narrow band of colours fitted and judged on it
(README.md, "The machines' own errors").
  export CP_REAL=real_both.json SG_REF=ColorCheckerSG_After_Nov2014.txt CHAR_WORK=scratch     (CP_REAL: measure_real.py's Kodak and Fuji sets in one file)
  python3 -I machines.py render Frontier [OUT.npz '{model overrides}']   every stock at -1 / 0 / +1 EV, the operator's keys on the greys (~4 min; default frames_SCAN.npz)
  python3 -I machines.py map Frontier [N]                        the N patches furthest off alike on the six Kodaks
  python3 -I machines.py fit Frontier 172 shift 0.3,0.7          one local op near opponent hue 172 (shift: deg; light, sat: gains) over a relative chroma ramp (4 numbers: it
                                                                 fades out again), on Gold / Portra 400 / Ultramax, on the other three, on the six, 0 EV; each tested on the rest
  python3 -I machines.py compare OLD.npz NEW.npz                 two renders against the real frames, the groups the rule reads
  CP_STUDIO=studio.json python3 -I machines.py studio Frontier '{model overrides}'     the SG in the six Kodaks' and three Fujis' Studio photos
  CP_SCENES=dir python3 -I machines.py pairs '{Frontier model overrides}'              photos of one negative on both machines
fit works on the saved renders (after the machine's last op, their keys kept); render, studio and pairs go through the engine. studio.json: SET=Studio measure_real.py. CP_SCENES: the site's photos, SCENE__FILM-0EV-SCANNER.*"""
import sys, os, json, glob, itertools, numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dark as D
from de00 import de00
from labd50 import enc2lab, lab2lin, lin2lab, SRGB
F = D.F; REF = F._ref; N = len(REF); NM = [F.NAMES[i] for i in F.keep]; C = np.hypot(REF[:, 1], REF[:, 2]); COL, GREY = C > 8, C < 5
STOCKS = list(D.CHARTS); EVS = list(F.EVS); KODAK, FUJI = range(6), range(6, 9)
HALVES = [[STOCKS.index('kodak_' + s) for s in h.split()] for h in ('gold_200 portra_400 ultramax_400', 'portra_160 portra_800 ektar_100')]
SKIN = [NM.index(n) for n in 'D7 D8 E7 E8 F7 F8 G8 H7 H8 I8 J7 J8 F2 I7 G7'.split()]
FAILED = {('Noritsu', 'fujifilm_xtra_400', 'minus1EV')}   # fit_cp.py BLACK_MAX
err = lambda a, b: de00(a.reshape(-1, 3), b.reshape(-1, 3)).reshape(a.shape[:-1])
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def render(scan, out, over):
    for s in STOCKS: F.data_dir(s)
    with ThreadPoolExecutor(2) as ex: r = list(ex.map(lambda a: D.frame(a[0], scan, a[1], over), itertools.product(STOCKS, EVS)))
    ours, real = (np.array(v)[:, :N].reshape(len(STOCKS), len(EVS), N, 3) for v in zip(*r)); np.savez(out, ours=ours, real=real, scan=scan)
def load(f):
    d = np.load(f); scan = str(d['scan']); return d['ours'], d['real'], scan, np.array([[(scan, s, e) not in FAILED for e in EVS] for s in STOCKS])
def show_map(scan, n):
    o, r, _, ok = load(f'frames_{scan}.npz'); lch = lambda x: (x[..., 0], np.hypot(x[..., 1], x[..., 2]), np.degrees(np.arctan2(x[..., 2], x[..., 1])))
    (lo, co, ho), (lr, cr, hr) = lch(o), lch(r); dh = (ho - hr + 180) % 360 - 180; d = lo - lr, co - cr, dh
    z = np.stack([d[0] / (1 + .015 * (lr - 50) ** 2 / np.sqrt(20 + (lr - 50) ** 2)), d[1] / (1 + .045 * cr), 2 * np.sqrt(co * cr) * np.sin(np.radians(dh) / 2) / (1 + .015 * cr)], -1)   # about dE00
    k = z[KODAK]; m = k.mean((0, 1)); rms = lambda v: np.sqrt((v[..., COL, :] ** 2).sum(-1).mean())
    print(f'{scan}, the six Kodaks: rms {rms(k):.2f}, of which alike on all 18 frames {rms(m):.2f}, the stock (mean of its frames, less that) {rms(k.mean(1) - m):.2f}, the frame {rms(k - k.mean(1, keepdims=True)):.2f}')
    print('patch  ref L C h | ours - real dL dC dh: Kodaks (sd between stocks) | dL at -1 / 0 / +1 EV | Fujis')
    for i in [i for i in np.argsort(-np.linalg.norm(m, axis=1)) if COL[i]][:n]:
        print(f'{NM[i]:3s} {REF[i, 0]:3.0f} {C[i]:3.0f} {np.degrees(np.arctan2(REF[i, 2], REF[i, 1])) % 360:3.0f} |', ' '.join(f'{v[KODAK, :, i].mean():+5.1f} ({v[KODAK, :, i].mean(1).std():.1f})' for v in d), '|',
              ' '.join(f'{d[0][KODAK, e, i].mean():+.0f}' for e in range(3)), '|', ' '.join(f'{v[FUJI][ok[FUJI]][:, i].mean():+5.1f}' for v in d))
def banded(x, hue, width, chroma, shift=0.0, light=1.0, sat=1.0):
    """One local op on linear sRGB (frontier.rs vivid_yellow, with a light and a saturation gain): full at opponent hue `hue`, none `width` deg off."""
    luma = np.array([.2126, .7152, .0722]); o1, o2 = (x[..., 0] - x[..., 1]) / 2 ** .5, (x[..., 0] + x[..., 1] - 2 * x[..., 2]) / 6 ** .5; l = x @ luma; rc = np.hypot(o1, o2) / np.maximum(l, 1e-6)
    w = smooth(0, 1, 1 - np.abs((np.degrees(np.arctan2(o2, o1)) - hue + 180) % 360 - 180) / width) * smooth(*chroma[:2], rc) * (1 - smooth(*chroma[2:], rc) if len(chroma) > 2 else 1)
    t = np.radians(shift * w); a, b = (np.cos(t) * o1 - np.sin(t) * o2) / 2 ** .5, (np.sin(t) * o1 + np.cos(t) * o2) / 6 ** .5; y = np.stack([a + b, b - a, -2 * b], -1); y -= (y @ luma)[..., None]
    return np.clip((l[..., None] + (1 + (sat - 1) * w)[..., None] * y) * (1 + (light - 1) * w)[..., None], 0, 1)
STEPS = {'shift': (0, 10), 'light': (1, -.1), 'sat': (1, -.1)}   # each op's nothing, and the size of its first guess
def fit(scan, hue, kind, chroma):
    from scipy.optimize import minimize
    o, r, _, ok = load(f'frames_{scan}.npz'); x = np.clip(lab2lin(o, SRGB), 0, 1); zero, step = STEPS[kind]
    for name, s in (*zip(('Gold, Portra 400, Ultramax', 'Portra 160, Portra 800, Ektar'), HALVES), ('the six', list(KODAK))):
        a, b = x[s, 1][:, COL], r[s, 1][:, COL]; op = lambda q, v: banded(v, hue + 10 * q[1], 35 + 10 * q[2], chroma, **{kind: zero + step * q[0]})
        f = lambda q: err(b, lin2lab(op(q, a))).mean() + .002 * (q[1:] ** 2).sum() if abs(q[2]) < 2.3 else 1e3   # a weak pull to the start: the band's edges are loosely held
        q = minimize(f, [1, 0, 0], method='Nelder-Mead', options=dict(maxiter=200, initial_simplex=[[1, 0, 0], [2, 0, 0], [1, 1, 0], [1, 0, 1]])).x
        print(f'== on {name}: hue {hue + 10 * q[1]:.1f} width {35 + 10 * q[2]:.1f} {kind} {zero + step * q[0]:.2f}'); report(o, lin2lab(op(q, x)), r, scan, ok)
        if s != list(KODAK): print('-- half of it'); q[0] /= 2; report(o, lin2lab(op(q, x)), r, scan, ok)
def report(a, b, r, scan, ok):
    """Old and new Lab against the real one: the groups the rule reads."""
    ea, eb = err(r, a), err(r, b); moved = [i for i in np.where(COL)[0] if err(a, b)[:, :, i].mean() > .5]; print(scan, 'colours that move:', *[NM[i] for i in moved])
    for name, s, e in (*((f'{n} 0 EV', h, 1) for n, h in zip(('Gold P400 Umax', 'P160 P800 Ektar'), HALVES)), ('six Kodaks -1 EV', KODAK, 0), ('six Kodaks +1 EV', KODAK, 2), *((f'Fujis {v} EV', FUJI, j) for j, v in enumerate(('-1', '0', '+1')))):
        s = [i for i in s if ok[i, e]]; m = lambda v, k: v[s, e][:, k].mean()
        apart = lambda v: np.mean([err(v[i, e][COL], v[j, e][COL]).mean() for i, j in itertools.combinations(s, 2)])
        print(f'{name:16s}', ' '.join(f'{n} {m(ea, k):.2f}>{m(eb, k):.2f}' for n, k in (('colours', COL), ('moved', moved), ('skin', SKIN), ('greys', GREY))), f'| film to film: real {apart(r):.2f} ours {apart(a):.2f}>{apart(b):.2f}')
    d = (eb - ea)[KODAK].mean((0, 1)); print('Kodaks, worst change:', *[f'{NM[i]} {d[i]:+.2f}' for i in np.argsort(-d)[:4]], '| best:', *[f'{NM[i]} {d[i]:+.2f}' for i in np.argsort(d)[:6]], f'| greys move at most {err(a, b)[..., GREY].max():.2f}')
PHOTO = {'kodak_gold_200': 'Gold', 'kodak_ultramax_400': 'Ultramax', 'kodak_portra_160': 'Portra-160', 'kodak_portra_400': 'Portra-400', 'kodak_portra_800': 'Portra-800',
         'kodak_ektar_100': 'Ektar', 'fujifilm_c200': 'C200', 'fujifilm_xtra_400': 'Superia-400', 'fujifilm_pro_400h': 'Pro-400H'}   # as the site names the photos
def models(scan, over):
    """fit_cp.params as it is and with that machine's model overrides: scenes.py prints through F.params."""
    base = F.params
    def params(stock, sc, char): p = base(stock, sc, char); p['scanner']['frontier']['model'].update(over if sc == scan else {}); return p
    return base, params
def studio(scan, over):
    """Studio's SG against the reference patches, each film in its own character: keys and the lamp's field on the greys (scenes.py studio's way)."""
    import scenes as S
    kodak = json.load(open(os.environ['CP_STUDIO']))['frames']; u, v = 2 * S.SG_UV[:, F.keep] - 1; ev = S.stops(np.array([lab2lin(l) for l in REF])); row = []
    for s in STOCKS:
        ch = D.character(s, scan); F.data_dir(s); rgb = next((np.array(f['sg_rgb']) for k, f in kodak.items() if k.endswith(f'__{PHOTO[s]}-0EV-{scan}')), None)
        rgb = (S.studio_patches(s, scan) if rgb is None else rgb)[F.keep]; real = enc2lab(rgb); ok = (rgb.max(1) < 250) & (rgb.min(1) > 1.5); g = GREY & ok & (real[:, 0] > 15) & (real[:, 0] < 92); out = []
        for F.params in models(scan, over):
            f = lambda x, m=slice(None): S.prints(s, scan, x[:3], ch, (ev + (x[3] * v + x[4] * u + x[5] * v * v)[:, None])[m])
            out.append(f(S.solve(lambda x: f(x, g), np.r_[np.full(3, -.1), 0, 0, 0], np.r_[np.full(3, .02), np.full(3, .05)], real[g], False)))
        F.params = F_PARAMS; a, b = out; ea, eb = err(real, a), err(real, b); mv = COL & ok & (err(a, b) > .5); col = COL & ok; row.append([(eb - ea)[mv].mean(), (eb - ea)[col].mean()])
        print(f'{s:18s} colours {ea[col].mean():.2f}>{eb[col].mean():.2f} greys {ea[g].mean():.2f}>{eb[g].mean():.2f} moved:', *[f'{NM[i]} {ea[i]:.1f}>{eb[i]:.1f}' for i in np.where(mv)[0]], flush=True)
    row = np.array(row); print('change +- its error over the films: moved %+.2f +- %.2f, colours %+.2f +- %.2f' % tuple(np.stack([row.mean(0), row.std(0, ddof=1) / len(row) ** .5], 1).ravel()), f'; better on {(row[:, 0] < 0).sum()} of {len(row)}')
PER_BIN = 250   # points a band or hue family, so that a rare colour has its share (samples() gives them shuffled; a choice)
def pairs(over):
    """One negative on both machines: one's scan read back into a scene through our model of it, printed on the other, against its real scan, both ways round."""
    import scenes as S
    memo, fresh = {}, S.chart_keys
    def chart_keys(stock, scan, ch):   # once a film, machine and model
        k = stock, scan, scan == 'Frontier' and F.params is not F_PARAMS
        if k not in memo: memo[k] = fresh(stock, scan, ch)
        return memo[k]
    S.chart_keys = chart_keys
    H = ['greys'] + ['red', 'yellow', 'green', 'green-cyan', 'blue', 'magenta']; rows = []
    for s in STOCKS:
        F.data_dir(s); chars = {s: {m: D.character(s, m) for m in F.SCANS}}
        for scene in ('Daylight', 'Exterior', 'Landscape', 'Night'):
            fs = [glob.glob(f"{os.environ['CP_SCENES']}/*__{scene}__{PHOTO[s]}-*0EV-{m}.*") for m in F.SCANS]
            if not all(fs): continue
            A, B = S.samples(fs[0][0], fs[1][0], None); i = np.unique(np.concatenate([np.where(m)[0][:PER_BIN] for t in (A, B) for m in S.bins(t)])); A, B = A[i], B[i]; F_, N_ = ((s, m) for m in F.SCANS)
            for way, src, dst, a, b in (('N>F', N_, F_, B, A), ('F>N', F_, N_, A, B)):
                e = []
                for F.params in models('Frontier', over): e.append(S.predict(src, dst, chars, a, b))
                F.params = F_PARAMS; e = np.array(e); e = np.c_[np.nanmean(e[:, :5], 1) if (~np.isnan(e[:, :5])).any() else [np.nan] * 2, e[:, 5:]]
                rows.append((scene, *(e[1] - e[0]))); print(f'{PHOTO[s]:12s}{scene:10s}{way}', *[f'{h} {x:.1f}>{y:.1f}' for h, x, y in zip(H, *e) if x == x], flush=True)
    d = np.array([r[1:] for r in rows]); sc = np.array([r[0] for r in rows])
    for i, h in enumerate(H):
        m = [np.nanmean(d[sc == c, i]) for c in np.unique(sc) if (~np.isnan(d[sc == c, i])).any()]; n = (~np.isnan(d[:, i])).sum()
        print(f'{h:10s} change {np.nanmean(d[:, i]):+.2f} over {n} pairs; by scene {np.round(m, 2)}' + (f', mean {np.mean(m):+.2f} +- {np.std(m, ddof=1) / len(m) ** .5:.2f}' if len(m) > 1 else ''))
F_PARAMS = F.params
if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]; sys.path.insert(0, F.ROOT + '/eval/character')
    if what == 'render': render(a[0], a[1] if len(a) > 1 else f'frames_{a[0]}.npz', json.loads(a[2]) if len(a) > 2 else {})
    elif what == 'map': show_map(a[0], int(a[1]) if len(a) > 1 else 40)
    elif what == 'fit': fit(a[0], float(a[1]), a[2], [float(v) for v in a[3].split(',')])
    elif what == 'compare': (o, r, scan, ok), (n, *_) = (load(f) for f in a); report(o, n, r, scan, ok)
    elif what == 'studio': studio(a[0], json.loads(a[1]))
    else: pairs(json.loads(a[0]))
