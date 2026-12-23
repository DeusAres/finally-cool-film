"""Two characters of the Fujis judged on scenes no fit used (eval/frontier_cp/README.md "The Fujis' own fit"): Color Precision's
Exterior-Film-Scans-Tool photos (Exterior, Landscape, Studio, Night at 0 EV) of the same view on two films, both machines.
  CP_REAL=real_fuji.json CP_SCENES=dir SG_REF=ColorCheckerSG_After_Nov2014.txt CHAR_WORK=scratch python3 -I scenes.py pairs fujifilm_pro_400h OLD.json NEW.json [KEY]
  ... scenes.py studio fujifilm_pro_400h OLD.json NEW.json
OLD / NEW: {stock id: {"Frontier": character, "Noritsu": character}} (C200's too). CP_SCENES: the site's files, SCENE__FILM-plus0EV-SCANNER.*.
pairs: one film's scan is turned back into a scene through our own model of that film, the other film is rendered on it and compared with its real scan, both
ways round; medians of ours - real a* b* by grey band and by hue family. An error common to the two films cancels: it judges their difference.
studio: Studio's ColorChecker SG, whose patches are known: colours and greys against the reference. Another light and set than the fitted charts."""
import sys, os, json, glob, subprocess, string, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # python3 -I leaves the script's folder out
import fit_cp as F, pairstats as P
from dark import CHARTS
from de00 import de00
from labd50 import enc2lab, lin2lab, lab2lin
from sgref import REF
from scipy.spatial import cKDTree
SCENES, REFST = ['Exterior', 'Landscape', 'Studio', 'Night'], 'fujifilm_c200'
FILE = {'fujifilm_c200': 'C200', 'fujifilm_xtra_400': 'Superia-400', 'fujifilm_pro_400h': 'Pro-400H'}
BLOCK = 4                       # px a colour: with halation and the couplers' diffusion off nothing spreads across blocks
N_SAMPLES, MIN_BIN = 3000, 60   # samples a pair; a band or family with fewer is left out (choices)
MOVED = 6.0                     # L* off the pair's common tone curve: something moved between the two frames (a choice)
GREYS = [(5, 20), (20, 35), (35, 50), (50, 65), (65, 80)]
def read(scene, stock, scan): return glob.glob(f"{os.environ['CP_SCENES']}/*{scene}__{FILE[stock]}-plus0EV-{scan}.*")[0]
def prints(stock, scan, keys, char, ev):
    """Our print (Lab) of scene colours ev (stops over 0.18, linear BT.2020), one flat block each."""
    n = len(ev); w = int(np.ceil(n ** .5)); h = -(-n // w); img = np.full((h * w, 3), 0.18, np.float32); img[:n] = 0.18 * 2 ** ev
    tag = f'{F.WORK}/sc_{os.getpid()}'; np.save(tag + '_in.npy', img.reshape(h, w, 3).repeat(BLOCK, 0).repeat(BLOCK, 1))
    p = F.params(stock, scan, char); p['scanner']['frontier']['cmy'] = [float(v) for v in keys]
    p['film_render']['halation'] = {'active': False}; p['film_render']['dir_couplers']['diffusion_size_um'] = 0
    json.dump(p, open(tag + '.json', 'w'))
    r = subprocess.run([f'{F.ROOT}/engine/target/release/sf-eval', 'image', '--params', tag + '.json', '--in', tag + '_in.npy', '--out', tag + '_out.npy',
                        '--output-space', 'bt2020', '--data', F.data_dir(stock)], env=dict(os.environ, LD_LIBRARY_PATH=F.sim.openblas()), capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)
    return lin2lab(F.sim.enc_lin(np.load(tag + '_out.npy')[BLOCK // 2::BLOCK, BLOCK // 2::BLOCK].reshape(-1, 3)[:n]))
def solve(f, x, step, real, robust=True):
    """Gauss-Newton of f(x) (Lab) on real, all renders of a round apart; robust: a colour far off counts less."""
    for _ in range(6):
        l = f(x); J = np.stack([(f(x + h) - l).ravel() / s for h, s in zip(np.diag(step), step)], 1); r = (real - l).ravel()
        w = 1 / np.sqrt(1 + (r / 6) ** 2) if robust else np.ones(len(r)); d = np.clip(np.linalg.lstsq(J * w[:, None], r * w, rcond=None)[0], -0.4, 0.4); x = x + d
        if np.abs(d).max() < 0.003: break
    return x
stops = lambda lin: np.log2(np.maximum(lin, 1e-4) / 0.18)
def chart_keys(stock, scan, char):
    """The operator's C M Y of the film's own 0 EV chart: where the source film's scan is read from."""
    real = F.real_lab(CHARTS[stock], scan, '0EV'); g = F.NEUT & (real[:, 0] > 15) & (real[:, 0] < 92)
    base = F.params
    def f(k):
        def params(*a): p = base(*a); p['scanner']['frontier']['cmy'] = [float(v) for v in k]; return p
        return F.render(stock, scan, 0.0, char, f'sck_{os.getpid()}', params)[g]
    return solve(f, np.zeros(3), np.full(3, .03), real[g])
def invert(stock, scan, keys, char, lab):
    """The scene colours our model of the film prints as lab: nearest node of a grid, then Newton; (stops, what is left in Lab)."""
    g = np.arange(-7, 4.51, 0.4); N = np.stack(np.meshgrid(g, g, g, indexing='ij'), -1).reshape(-1, 3); N = N[np.ptp(N, axis=1) < 6]
    x = N[cKDTree(prints(stock, scan, keys, char, N)).query(lab)[1]]; best, E, h = x.copy(), np.full(len(x), 1e9), 0.05
    for _ in range(7):
        o = prints(stock, scan, keys, char, np.r_[x, x + [h, 0, 0], x + [0, h, 0], x + [0, 0, h]]).reshape(4, -1, 3)
        r = lab - o[0]; e = np.linalg.norm(r, axis=1); best[e < E] = x[e < E]; E = np.minimum(E, e)
        J = np.stack([(o[i + 1] - o[0]) / h for i in range(3)], -1); T = J.transpose(0, 2, 1)
        x = np.clip(x + np.clip(np.linalg.solve(T @ J + 0.05 * np.eye(3), T @ r[..., None])[..., 0], -0.5, 0.5), -7.4, 5.4)
    return best, E
def samples(fa, fb, n=N_SAMPLES):
    """Lab of the same points on two scans of a view (their files): clipped, near the border or moved ones out."""
    a, b = P.load(fa), P.load(fb); cc, bw = P.register(a, b)
    v = cv2.erode((bw.min(2) >= 0).astype(np.uint8), np.ones((25, 25), np.uint8)) > 0
    clip = (a.max(2) > 250) | (a.min(2) < 3) | (bw.max(2) > 250) | (bw.min(2) < 3); v &= ~cv2.dilate(clip.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    A, B = (enc2lab(cv2.GaussianBlur(np.clip(i, 0, 255), (0, 0), 4)[::5, ::5][v[::5, ::5]]) for i in (a, bw))
    o = np.array_split(np.argsort(A[:, 0]), 30); ok = np.abs(B[:, 0] - np.interp(A[:, 0], [np.median(A[i, 0]) for i in o], [np.median(B[i, 0]) for i in o])) < MOVED
    i = np.random.default_rng(0).permutation(np.where(ok)[0])[:n]; return A[i], B[i]
def bins(S):
    """The points of each grey band (GREYS) and of each hue family (red, yellow, green, green-cyan, blue, magenta: 60 deg of Lab hue each)."""
    C = np.hypot(S[:, 1], S[:, 2]); fam = ((np.degrees(np.arctan2(S[:, 2], S[:, 1])) + 30) % 360 // 60).astype(int)
    return [(C < 12) & (S[:, 0] >= a) & (S[:, 0] < b) for a, b in GREYS] + [(C > 15) & (fam == k) for k in range(6)]
def predict(src, dst, chars, S, T, key=0.0):
    """Per band / family: |median (ours - real) a* b*| of dst rendered on the scene read from src's scan S; T the real dst. src, dst: (film, scanner)."""
    cs, ch = (chars[s][m] for s, m in (src, dst)); x, E = invert(*src, chart_keys(*src, cs) + key, cs, S); ok = E < 1.5; S, T, x = S[ok], T[ok], x[ok]
    C = np.hypot(S[:, 1], S[:, 2]); g = np.where((C < 12) & (T[:, 0] > 10) & (T[:, 0] < 92))[0]
    d = prints(*dst, solve(lambda k: prints(*dst, k, ch, x[g]), np.full(3, -0.1), np.full(3, .02), T[g]), ch, x) - T
    return np.array([np.hypot(*np.median(d[i, 1:], 0)) if i.sum() >= MIN_BIN else np.nan for i in bins(S)])
def pairs(film, chars, key):
    D = np.full((2, 4, 2, 2, 2), np.nan)   # greys / hues, scene, scanner, way round, old / new
    for i, scene in enumerate(SCENES):
        for j, scan in enumerate(F.SCANS):
            A, B = samples(read(scene, REFST, scan), read(scene, film, scan))
            for d, (s, t, S, T) in enumerate(((REFST, film, A, B), (film, REFST, B, A))):
                v = np.array([predict((s, scan), (t, scan), c, S, T, key) for c in chars]); v[:, np.isnan(v).any(0)] = np.nan   # the bins both have
                for q, k in enumerate((slice(0, 5), slice(5, 11))):
                    if (~np.isnan(v[0, k])).any(): D[q, i, j, d] = np.nanmean(v[:, k], 1)
    for q, name in enumerate(('greys', 'hues')):
        e = np.nanmean((D[q, ..., 1] - D[q, ..., 0]).reshape(4, -1), 1)
        print(f'{film} - C200, {name}: old {np.nanmean(D[q, ..., 0]):.2f} new {np.nanmean(D[q, ..., 1]):.2f}, change {e.mean():+.2f} +- {e.std(ddof=1) / 2:.2f} by scene {e.round(2)}', flush=True)
# The SG in Studio's scans: centres of A1, N1, A10, N10 (px of the full scan; read by eye, one px of the 17 px patch mean's margin matters little)
CORNERS = {('fujifilm_c200', 'Frontier'): ((111, 660), (711, 674), (104, 1066), (702, 1082)), ('fujifilm_xtra_400', 'Frontier'): ((135, 664), (728, 676), (128, 1068), (722, 1080)),
           ('fujifilm_pro_400h', 'Frontier'): ((118, 654), (718, 668), (112, 1060), (708, 1077)), ('fujifilm_c200', 'Noritsu'): ((124, 662), (723, 675), (117, 1066), (714, 1080)),
           ('fujifilm_xtra_400', 'Noritsu'): ((126, 664), (726, 678), (118, 1066), (720, 1080)), ('fujifilm_pro_400h', 'Noritsu'): ((124, 664), (726, 676), (118, 1066), (718, 1080))}
SG_UV = np.array([(c / 13, r / 9) for c in range(14) for r in range(10)]).T   # the patches' place on it, 0..1
SKY = ['B5', 'B6', 'C5', 'C7', 'G2', 'J4']   # the SG's sky-like blues: hue 215-275, L* 40-80, C* over 10
def studio_patches(film, scan):
    """The SG in a Fuji's Studio scan, encoded RGB (0-255), A1 A2 ... N10."""
    im = cv2.imread(read('Studio', film, scan))[:, :, ::-1].astype(float); q = np.array(CORNERS[film, scan], float); u, v = SG_UV
    p = (((1 - u) * (1 - v))[:, None] * q[0] + (u * (1 - v))[:, None] * q[1] + ((1 - u) * v)[:, None] * q[2] + (u * v)[:, None] * q[3]).round().astype(int)
    return np.array([im[y - 8:y + 9, x - 8:x + 9].reshape(-1, 3).mean(0) for x, y in p])
def studio(film, chars):
    names = [f'{c}{r}' for c in string.ascii_uppercase[:14] for r in range(1, 11)]; ref = np.array([REF[n] for n in names]); C = np.hypot(ref[:, 1], ref[:, 2])
    u, v = SG_UV; ev = stops(np.array([lab2lin(np.array(l, float)) for l in ref]).reshape(-1, 3))
    U, V = 2 * u - 1, 2 * v - 1; sky = [names.index(n) for n in SKY]; hue = lambda l: np.degrees(np.arctan2(l[:, 2], l[:, 1])); D = []
    for scan in F.SCANS:
        rgb = studio_patches(film, scan); real = enc2lab(rgb); ok = (rgb.max(1) < 250) & (rgb.min(1) > 1.5)
        g = (C < 5) & (real[:, 0] > 15) & (real[:, 0] < 92) & ok; E = []
        for name, c in zip(('old', 'new'), chars):   # the keys and the lamp's field (as light.py's) on the greys, for each character
            f = lambda x, m=slice(None): prints(film, scan, x[:3], c[film][scan], (ev + (x[3] * V + x[4] * U + x[5] * V * V)[:, None])[m])
            l = f(solve(lambda x: f(x, g), np.r_[np.full(3, -0.1), 0, 0, 0], np.r_[np.full(3, .02), np.full(3, .05)], real[g], False)); e = np.where(ok, de00(real, l), np.nan); E.append(e)
            print(f'{film} {scan} {name}: dE00 colours {np.nanmean(e[C > 8]):.2f}, greys {np.nanmean(e[C < 5]):.2f}; sky blues hue {((hue(l) - hue(real) + 180) % 360 - 180)[sky].mean():+.0f} deg, dE00 {np.nanmean(e[sky]):.1f}', flush=True)
        D.append(E[1] - E[0])
    for name, m in (('colours', C > 8), ('greys', C < 5)):
        e = np.array(D)[:, m]; e = e[:, ~np.isnan(e).any(0)].mean(0); print(f'{film} {name}: change {e.mean():+.2f} +- {e.std(ddof=1) / len(e) ** .5:.2f}')
if __name__ == '__main__':
    what, film = sys.argv[1:3]; chars = [json.load(open(f)) for f in sys.argv[3:5]]
    if what == 'studio': studio(film, chars)
    else: pairs(film, chars, float(sys.argv[5]) if len(sys.argv) > 5 else 0.0)
