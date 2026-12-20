"""Same-scene series that cannot be registered (the subject moves): per frame, grey tint by L* band and chroma (75th pct) / hue by
family, S - Ref averaged over the frames.  python3 -I unreg.py REF_%d.png S_%d.png 0,1,2,..."""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../frontier_cp'))
from labd50 import enc2lab
BANDS = [(5, 20), (20, 35), (35, 50), (50, 65), (65, 80), (80, 95)]
def st(p):
    im = cv2.GaussianBlur(cv2.imread(p)[:, :, ::-1].astype(np.float32), (0, 0), 2)
    L = enc2lab(im.reshape(-1, 3)); C = np.hypot(L[:, 1], L[:, 2]); h = np.degrees(np.arctan2(L[:, 2], L[:, 1])) % 360
    g = [L[(C < 12) & (L[:, 0] >= lo) & (L[:, 0] < hi)].mean(0) if ((C < 12) & (L[:, 0] >= lo) & (L[:, 0] < hi)).sum() > 300 else None for lo, hi in BANDS]
    fam = (((h + 30) % 360) // 60).astype(int)
    f = [[np.percentile(C[(C > 15) & (fam == k)], 75), np.median(h[(C > 15) & (fam == k)]), ((C > 15) & (fam == k)).sum()] if ((C > 15) & (fam == k)).sum() > 500 else None for k in range(6)]
    return g, f
ref, s = sys.argv[1], sys.argv[2]; idx = [int(i) for i in sys.argv[3].split(',')]
G = [[] for _ in BANDS]; F = [[] for _ in range(6)]
for i in idx:
    gr, fr = st(ref % i); gs, fs = st(s % i)
    for b in range(6):
        if gr[b] is not None and gs[b] is not None: G[b].append(gs[b] - gr[b])
    for k in range(6):
        if fr[k] and fs[k]: F[k].append([fs[k][0] / fr[k][0], (fs[k][1] - fr[k][1] + 180) % 360 - 180])
print('grey dL/da/db', [(b, np.round(np.mean(g, 0), 1).tolist() if g else None, len(g)) for b, g in zip(BANDS, G)])
print('fam C75 ratio, dhue', [np.round(np.mean(f, 0), 2).tolist() if f else None for f in F])
