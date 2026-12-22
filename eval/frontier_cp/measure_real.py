"""Sample the ColorChecker SG (140) and the Kodak grey scale (20) on the Color Precision chart scans.
Grid corners read off Gold-0EV-Frontier.png (sg_check.jpg shows the boxes); other frames ECC-registered to it."""
import sys, json, os, numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from labd50 import enc2lab
CORNERS = {'Charts': ([323, 622], [1308, 610], [325, 1297], [1313, 1290]),   # A1, N1, A10, N10 on each set's Gold-0EV-Frontier
           'Studio': ([112, 1096], [812, 1034], [140, 1590], [826, 1505]),
           'Fuji': ([286, 644], [1201, 643], [288, 1265], [1201, 1265])}   # the tool's Fujifilm chart session (2841 px JPEGs), on C200-0EV-Frontier
KODAK_ROW = {'Charts': (425, 43, 1597), 'Fuji': (427, 39.75, 1535)}   # the grey scale's first step, pitch, y (none on the Studio set)
SET = os.environ.get('SET', 'Charts')
A1, N1, A10, N10 = (np.array(c) for c in CORNERS[SET])
def sg_xy(col, row):   # col 0..13 (A..N), row 0..9
    u, v = col / 13, row / 9
    return (1 - u) * (1 - v) * A1 + u * (1 - v) * N1 + (1 - u) * v * A10 + u * v * N10
NAMES = [f"{'ABCDEFGHIJKLMN'[c]}{r + 1}" for c in range(14) for r in range(10)]
SG = [sg_xy(c, r) for c in range(14) for r in range(10)]
KODAK = [np.array([KODAK_ROW[SET][0] + KODAK_ROW[SET][1] * i, KODAK_ROW[SET][2]]) for i in range(20)] if SET in KODAK_ROW else []
def grad(x):
    gx = cv2.Sobel(x, cv2.CV_32F, 1, 0); gy = cv2.Sobel(x, cv2.CV_32F, 0, 1); return np.sqrt(gx * gx + gy * gy)
def small(im, s=0.25):
    return grad(cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255, None, fx=s, fy=s, interpolation=cv2.INTER_AREA))
ref = cv2.imread(sys.argv[1]); gref = small(ref)
if '--check' in sys.argv:
    v = ref.copy()
    for p in SG + KODAK: x, y = map(int, p); cv2.rectangle(v, (x - 14, y - 14), (x + 14, y + 14), (0, 255, 0), 2)
    cv2.imwrite(f'sg_check_{SET}.jpg', v[400:1700, 0:1500]); sys.exit()
out = {}
for f in sys.argv[2:]:
    im = cv2.imread(f); g = small(im)
    h, w = max(g.shape[0], gref.shape[0]), max(g.shape[1], gref.shape[1])
    Aa = np.zeros((h, w), np.float32); Aa[:gref.shape[0], :gref.shape[1]] = gref
    Bb = np.zeros((h, w), np.float32); Bb[:g.shape[0], :g.shape[1]] = g
    warp = np.eye(2, 3, dtype=np.float32)
    cc, warp = cv2.findTransformECC(Aa, Bb, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), None, 5)
    warp[:, 2] *= 4
    def samp(p, r):
        X, Y = (warp @ np.array([p[0], p[1], 1.0])).round().astype(int)
        return im[Y - r:Y + r, X - r:X + r, ::-1].reshape(-1, 3).astype(float).mean(0)
    sg = np.array([samp(p, 11 if SET == 'Studio' else 14) for p in SG]); kd = np.array([samp(p, 12) for p in KODAK]).reshape(-1, 3)
    out[os.path.basename(f)[:-4]] = {'ecc': float(cc), 'sg_rgb': sg.tolist(), 'sg_lab': enc2lab(sg).tolist(), 'kodak_rgb': kd.tolist(), 'kodak_lab': enc2lab(kd).tolist() if len(kd) else []}
json.dump({'names': NAMES, 'frames': out}, sys.stdout)
