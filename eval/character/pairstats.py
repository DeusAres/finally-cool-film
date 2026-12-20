"""Same-scene pairs (stock S vs reference stock): register S onto Ref (ECC affine), blur, Lab, and the stats:
grey tint by Ref L* band (near-neutral pixels) and chroma ratio / hue shift by Ref hue family (chromatic pixels).
python3 -I pairstats.py OUT.json REF1.jpg:S1.jpg [REF2:S2 ...]"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../frontier_cp'))
from labd50 import enc2lab
BANDS = [(5, 20), (20, 35), (35, 50), (50, 65), (65, 80), (80, 95)]
def load(p, w=900):
    im = cv2.imread(p)[:, :, ::-1]; s = w / im.shape[1]
    return cv2.resize(im, (w, int(im.shape[0] * s)), interpolation=cv2.INTER_AREA).astype(np.float32)
def register(a, b):
    ga = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY); gb = cv2.cvtColor(b.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    orb = cv2.ORB_create(5000)
    ka, da = orb.detectAndCompute(ga, None); kb, db = orb.detectAndCompute(gb, None)
    mt = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(da, db), key=lambda m: m.distance)[:800]
    pa = np.float32([ka[m.queryIdx].pt for m in mt]); pb = np.float32([kb[m.trainIdx].pt for m in mt])
    H, inl = cv2.findHomography(pb, pa, cv2.RANSAC, 3.0)
    bw = cv2.warpPerspective(b, H, (a.shape[1], a.shape[0]), flags=cv2.INTER_LINEAR, borderValue=(-1, -1, -1))
    gw = cv2.cvtColor(np.clip(bw, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    bl = lambda x: cv2.GaussianBlur(x, (0, 0), 3)
    x, y = bl(ga.astype(np.float32)), bl(gw); v = bw.min(2) >= 0
    cc = np.corrcoef(cv2.Laplacian(x, cv2.CV_32F)[v], cv2.Laplacian(y, cv2.CV_32F)[v])[0, 1]
    return cc, bw
def stats(pairs):
    acc = {'grey': [[] for _ in BANDS], 'fam': [[] for _ in range(6)]}
    info = []
    for pa, pb in pairs:
        a = load(pa); b = load(pb)
        cc, bw = register(a, b)
        valid = (bw.min(2) >= 0)
        valid = cv2.erode(valid.astype(np.uint8), np.ones((25, 25), np.uint8)) > 0
        ab = cv2.GaussianBlur(a, (0, 0), 6); bb = cv2.GaussianBlur(np.clip(bw, 0, 255), (0, 0), 6)
        clip = (a.max(2) > 250) | (a.min(2) < 3) | (bw.max(2) > 250)
        m = valid & ~cv2.dilate(clip.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        La = enc2lab(ab[m]); Lb = enc2lab(bb[m]); d = Lb - La
        info.append((pb.split('/')[-1], round(float(cc), 3), int(m.sum())))
        if cc < 0.3: continue
        Ca = np.hypot(La[:, 1], La[:, 2]); Cb = np.hypot(Lb[:, 1], Lb[:, 2])
        for i, (lo, hi) in enumerate(BANDS):
            s = (Ca < 12) & (La[:, 0] >= lo) & (La[:, 0] < hi)
            if s.sum() > 200: acc['grey'][i].append(d[s].mean(0))
        ha = np.degrees(np.arctan2(La[:, 2], La[:, 1])) % 360; hb = np.degrees(np.arctan2(Lb[:, 2], Lb[:, 1])) % 360
        fam = (((ha + 30) % 360) // 60).astype(int)
        for k in range(6):
            s = (Ca > 15) & (fam == k)
            if s.sum() > 300: acc['fam'][k].append([np.median(Cb[s] / Ca[s]), np.median((hb[s] - ha[s] + 180) % 360 - 180), np.median(d[s, 0]), s.sum()])
    out = {'pairs': info, 'grey': [np.mean(g, 0).tolist() if g else None for g in acc['grey']],
           'grey_n': [len(g) for g in acc['grey']],
           'fam': [(np.average(np.array(f)[:, :3], axis=0, weights=np.array(f)[:, 3]).tolist() if f else None) for f in acc['fam']],
           'fam_n': [len(f) for f in acc['fam']]}
    return out
if __name__ == '__main__':
    pairs = [a.split(':') for a in sys.argv[2:]]
    o = stats(pairs); json.dump(o, open(sys.argv[1], 'w'), indent=1)
    for p in o['pairs']: print('pair', p)
    print('grey dL/da/db by L band', [(b, None if g is None else [round(v, 1) for v in g], n) for b, g, n in zip(BANDS, o['grey'], o['grey_n'])])
    print('fam R Y G C B M  [C ratio, dhue, dL]', [None if f is None else [round(v, 2) for v in f] for f in o['fam']], o['fam_n'])
