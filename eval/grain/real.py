"""Grain spectra of the 15 stocks on the Color Precision charts (ColorChecker SG, Frontier and Noritsu, -1 / 0 / +1 EV).
    SG_REF=... python3 real.py CP_DIR OUT.json     CP_DIR: charts/ (Kodaks, Fujis) and bw/, see ../frontier_cp/README.md"""
import sys, os, json, glob, numpy as np, cv2
from concurrent.futures import ProcessPoolExecutor
from spectrum import *
cv2.setNumThreads(1)
NAMES = [f"{'ABCDEFGHIJKLMN'[c]}{r + 1}" for c in range(14) for r in range(10)]
# per session: A1, N1, A10, N10 on the reference frame, the reference; half patch px
S = {'kodak': (([323, 622], [1308, 610], [325, 1297], [1313, 1290]), 'charts/Gold-0EV-Frontier.png'),
     'fuji': (([286, 644], [1201, 643], [288, 1265], [1201, 1265]), 'charts/C200-0EV-Frontier.jpg'),
     'bw': (([433, 412], [2309, 406], [422, 1710], [2320, 1720]), 'bw/HP5plus-plus0EV-Frontier.jpg')}
def grad(im):
    g = cv2.GaussianBlur(cv2.resize(im.astype(np.float32) / 255, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA), (0, 0), 1.2)
    return np.hypot(cv2.Sobel(g, 5, 1, 0), cv2.Sobel(g, 5, 0, 1))
D = sys.argv[1] if len(sys.argv) > 1 else "."
def one(a):
    f, ses = a; C, ref = S[ses]; C = np.array(C, float); im = cv2.imread(f); q, r = grad(cv2.cvtColor(im, 6)), grad(cv2.imread(os.path.join(D, ref), 0))
    h, w = np.maximum(q.shape, r.shape); pad = lambda x: np.pad(x, ((0, h - x.shape[0]), (0, w - x.shape[1])))
    W = np.eye(2, 3, dtype=np.float32)
    try: cc, W = cv2.findTransformECC(pad(r), pad(q), W, cv2.MOTION_AFFINE, (3, 200, 1e-6), None, 5)
    except cv2.error: return f, None
    W[:, 2] *= 4; um = 36000 / max(im.shape); n = int(round(506 / um)); L, P, A = [], [], []
    for c in range(14):
        for k in range(10):
            u, v = c / 13, k / 9; p = (1 - u) * (1 - v) * C[0] + u * (1 - v) * C[1] + (1 - u) * v * C[2] + u * v * C[3]
            x, y = W @ np.r_[p, 1]; o = [(0, 0)] if ses != 'bw' else [(-21, -21), (21, -21), (-21, 21), (21, 21)]
            z = [power(im[int(y + b) - n // 2:int(y + b) - n // 2 + n, int(x + a) - n // 2:int(x + a) - n // 2 + n, ::-1], um) for a, b in o]
            L.append(float(np.mean([m[0] for m, _ in z]))); A.append(float(np.hypot(*np.mean([m[1:] for m, _ in z], 0)))); P.append(np.median([p for _, p in z], 0).tolist())
    return f, dict(cc=float(cc), L=L, C=A, P=P)
if __name__ == '__main__':
    J = []
    for f in sorted(glob.glob(D + '/charts/*')) + sorted(glob.glob(D + '/bw/*EV-*.jpg')):
        if 'tungsten' in f or 'plus2' in f: continue
        J.append((f, 'bw' if '/bw/' in f else 'kodak' if f.endswith('.png') and cv2.imread(f).shape[1] == 3128 else 'fuji'))
    with ProcessPoolExecutor(4) as ex: O = {os.path.basename(f)[:-4]: r for f, r in ex.map(one, J)}
    json.dump(O, open(sys.argv[2], 'w'))
    print('failed or poorly registered:', [k for k, v in O.items() if v is None or v['cc'] < .6])
