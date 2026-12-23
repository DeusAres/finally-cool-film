"""Sharpness of the stocks on the same charts: the edge between a light patch and the black grid of the SG, averaged over its height,
as an MTF at a few frequencies (film x lens x scanner: a floor for the film's own).   python3 edges.py CP_DIR"""
import sys, os, glob, numpy as np, cv2
from concurrent.futures import ProcessPoolExecutor
from real import S as SES, grad
cv2.setNumThreads(1); D = sys.argv[1]; FR = (10, 20, 30, 40)
def mtf(im, um, X, Y, half, pitch, xs):
    """edge spread of the patch side at x = X + xs, rows Y +- half, slant resolved by a per-row fit; -> MTF at FR"""
    r = int(pitch * .28); g = im[Y - half:Y + half, X + xs - r:X + xs + r]
    d = np.abs(np.diff(g, axis=1)); d = d * (d > .15 * d.max()); x = np.arange(d.shape[1]) + .5; c = (d * x).sum(1) / (d.sum(1) + 1e-9); y = np.arange(len(c)); p = np.polyfit(y, c, 1)
    if np.abs(c - np.polyval(p, y)).std() > 1.2: return None
    u = (np.arange(g.shape[1])[None] - np.polyval(p, y)[:, None]).ravel(); k = np.round(u * 4).astype(int); lo, hi = -4 * r + 16, 4 * r - 16
    e = np.array([g.ravel()[k == j].mean() if (k == j).any() else np.nan for j in range(lo, hi)]); e = np.interp(np.arange(len(e)), np.flatnonzero(~np.isnan(e)), e[~np.isnan(e)])
    l = np.diff(e); l *= np.hanning(len(l)); s = l.sum()
    if abs(s) < .08: return None
    t = (np.arange(len(l)) - len(l) / 2) * um / 4000; return [abs((l * np.exp(-2j * np.pi * f * t)).sum() / s) for f in FR]
def one(a):
    f, ses = a; C, ref = SES[ses]; C = np.array(C, float); im = cv2.imread(f); y8 = cv2.cvtColor(im, 6); q, r = grad(y8), grad(cv2.imread(os.path.join(D, ref), 0))
    h, w = np.maximum(q.shape, r.shape); pad = lambda x: np.pad(x, ((0, h - x.shape[0]), (0, w - x.shape[1]))); W = np.eye(2, 3, dtype=np.float32)
    _, W = cv2.findTransformECC(pad(r), pad(q), W, cv2.MOTION_AFFINE, (3, 200, 1e-6), None, 5); W[:, 2] *= 4; um = 36000 / max(im.shape); pitch = np.linalg.norm(C[1] - C[0]) / 13
    e = y8 / 255.; lin = np.where(e <= .04045, e / 12.92, ((e + .055) / 1.055) ** 2.4); o = []
    for c in range(14):
        for k in range(10):
            u, v = c / 13, k / 9; p = (1 - u) * (1 - v) * C[0] + u * (1 - v) * C[1] + (1 - u) * v * C[2] + u * v * C[3]; X, Y = (W @ np.r_[p, 1]).round().astype(int)
            if lin[Y - 8:Y + 8, X - 8:X + 8].mean() < .25: continue
            for sg in (-1, 1):
                # the patch's side: the steepest column within the half pitch
                z = lin[Y - 12:Y + 12, X - int(pitch * .75):X + int(pitch * .75)].mean(0); dz = np.abs(np.diff(z)); m = len(dz) // 2; j = np.argmax(dz[m:]) if sg > 0 else np.argmax(dz[:m]) - m
                q_ = mtf(e, um, X, Y, int(pitch * .25), pitch, int(j))
                if q_: o.append(q_)
    return os.path.basename(f)[:-4], np.median(o, 0) if len(o) > 5 else None, len(o)
if __name__ == '__main__':
    J = [(f, 'kodak' if f.endswith('.png') else 'fuji') for f in sorted(glob.glob(D + '/charts/*')) if 'tungsten' not in f] + [(f, 'bw') for f in sorted(glob.glob(D + '/bw/*EV-*.jpg')) if 'plus2' not in f]
    A = {}
    with ProcessPoolExecutor(4) as ex:
        for n, m, k in ex.map(one, J):
            if m is not None: A.setdefault((n[-8:], n.split('-minus1')[0].split('-plus')[0].split('-0EV')[0]), []).append(m)
    print('MTF at', FR, 'c/mm')
    for k in sorted(A): print(k[0], f'{k[1]:12s}', np.mean(A[k], 0).round(2), len(A[k]))
