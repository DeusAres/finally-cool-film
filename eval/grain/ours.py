"""Our grain and sharpness, measured as the real charts (spectrum.py, edges.py): a wedge of 16 greys and two slanted edges through the
app at 12 um per pixel.   python3 ours.py OUT_DIR [--films a,b] [--scanners frontier,noritsu,none] [--over overrides.json] [--jobs 3]"""
import sys, os, subprocess, argparse, json, threading, functools, http.server, numpy as np, cv2
from spectrum import *
HERE = os.path.dirname(os.path.abspath(__file__)); WEB = os.path.join(HERE, '..', '..', 'web')
W, H, UM = 960, 720, 12.; GREYS = [12, 22, 32, 44, 56, 70, 84, 98, 112, 128, 146, 164, 184, 204, 224, 240]; FR = (10, 20, 30, 40)
EDGES = [(40, 215), (90, 140)]   # sRGB of the two sides: about the SG's black grid / light patch, and a mild one
def wedge(path):
    a = np.zeros((H, W, 3), np.uint8)
    for i, g in enumerate(GREYS): a[:480, i * 60:(i + 1) * 60] = g
    y, x = np.mgrid[480:H, :W]
    for k, (d, l) in enumerate(EDGES):
        n = 8; e = np.zeros((240, 480))
        for s in range(n): e += ((x[:, :480] + (s + .5) / n - 240 - (y[:, :480] - 600) * .07) > 0) / n   # a perfect edge, area sampled
        lin = lambda v: ((v / 255 + .055) / 1.055) ** 2.4
        q = lin(d) + (lin(l) - lin(d)) * e; a[480:, k * 480:(k + 1) * 480] = np.round(255 * (1.055 * q ** (1 / 2.4) - .055))[..., None]
    cv2.imwrite(path, a, [cv2.IMWRITE_JPEG_QUALITY, 100, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]); os.utime(path, (1_700_000_000,) * 2)
def edge(im, k):
    g = im[480 + 30:H - 30, k * 480 + 130:k * 480 + 350].astype(float) / 255 @ [.0722, .7152, .2126]; x, y = np.arange(g.shape[1]), np.arange(g.shape[0])
    u = (x[None] + 130 - 240 - (y[:, None] + 30 + 480 - 600) * .07).ravel(); j = np.round(u * 4).astype(int); n = 4 * 40; e = np.array([g.ravel()[j == i].mean() for i in range(-n, n)])
    l = np.diff(e); l *= np.hanning(len(l)); t = (np.arange(len(l)) - len(l) / 2) * UM / 4000; return [abs((l * np.exp(-2j * np.pi * f * t)).sum() / l.sum()) for f in FR]
def measure(png):
    im = cv2.imread(png); assert im.shape == (H, W, 3), im.shape; L, P = [], []; n = 42
    for i in range(16):
        q = [power(im[y:y + n, i * 60 + 9:i * 60 + 9 + n, ::-1], UM) for y in range(12, 480 - n - 12, 37)]; L.append(np.mean([m for m, _ in q], 0)); P.append(np.median([p for _, p in q], 0))
    return np.array(L), np.array(P), [edge(im, 0), edge(im, 1)]
def at_zones(L, P):
    """std per zone (centre L*, linear between the patches) and band; nan outside the wedge's range"""
    o = np.argsort(L); c = [(a + b) / 2 for a, b in ZONES]; s = np.sqrt(P); return np.array([[np.interp(c, L[o], s[o, b, k], np.nan, np.nan) for k in range(3)] for b in range(3)]).transpose(2, 0, 1)
def render(out, films, scanners, over=None, jobs=3):
    os.makedirs(out, exist_ok=True); w = os.path.join(out, 'wedge.jpg'); wedge(w)
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=WEB)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    parts = [films[i::jobs] for i in range(jobs) if films[i::jobs]]
    ps = [subprocess.Popen(['node', os.path.join(HERE, 'ours.cjs'), f'http://127.0.0.1:{srv.server_port}/index.html', w, out, ','.join(p), ','.join(scanners), str(UM)] + ([over] if over else [])) for p in parts]
    bad = [p.wait() for p in ps]; srv.shutdown(); assert not any(bad), 'render failed'
if __name__ == '__main__':
    A = argparse.ArgumentParser(); A.add_argument('out'); A.add_argument('--films', default='kodak_gold_200'); A.add_argument('--scanners', default='frontier,noritsu,none'); A.add_argument('--over'); A.add_argument('--jobs', type=int, default=3); a = A.parse_args()
    F, C = a.films.split(','), a.scanners.split(','); render(a.out, F, C, a.over, a.jobs)
    for s in C:
        for f in F:
            L, P, E = measure(f'{a.out}/{s}_{f}.png'); t = at_zones(L[:, 0], P); T = np.sqrt((t ** 2).sum(1)); m = np.nanmean(t[1:5] / T[1:5, None], 0)
            print(f'{s[0]} {f[-16:]:16s} L', *['%4.1f' % x for x in T[:, 0]], '| shape L', *['%.2f' % x for x in m[:, 0]], '| fine/coarse %.2f' % np.nanmean(t[1:5, 2, 0] / t[1:5, 0, 0]), '| a/L b/L', *['%.2f' % np.nanmean(T[1:5, c] / T[1:5, 0]) for c in (1, 2)], '| edge', *['%.2f' % x for x in E[0]], '| mild', *['%.2f' % x for x in E[1]])
