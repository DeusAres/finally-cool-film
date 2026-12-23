"""How each lab scanner prints the chart's colours on the six Kodaks, the operator's four keys (density, C M Y) fitted on the greys of every frame:
the dark patches one by one and the mean dE00 (README.md, "Dark colours").
  CP_REAL=real_kodak.json SG_REF=ColorCheckerSG_After_Nov2014.txt CHAR_WORK=scratch python3 -I dark.py Noritsu [0EV,plus1EV] ['{model overrides}']
CP_REAL: measure_real.py over the CP Charts frames of the six stocks, named NAME-EV-SCANNER. ~40 s per exposure; needs sf-eval and node."""
import sys, os, json, subprocess, numpy as np
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
sys.path[:0] = [ROOT + '/eval/character', ROOT + '/eval/frontier_cp']
import fit_cp as F
from de00 import de00
STOCKS = {'kodak_gold_200': 'Gold', 'kodak_ultramax_400': 'Ultramax', 'kodak_portra_160': 'Portra160', 'kodak_portra_400': 'Portra400',
          'kodak_portra_800': 'Portra800', 'kodak_ektar_100': 'Ektar'}
FUJIS = {'fujifilm_c200': 'C200', 'fujifilm_xtra_400': 'Superia400', 'fujifilm_pro_400h': 'Pro400H'}   # the other session (its own light)
CHARTS = {**STOCKS, **FUJIS}
STEP = 0.06   # finite-difference step of the keys
def character(stock, scan):
    js = f"import('{ROOT}/web/lib/films.js').then((m) => console.log(JSON.stringify(m.filmCharacter('{stock}', '{scan.lower()}'))))"
    return json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout)
def keyed(stock, scan, ev, ch, tag, over={}):
    """render(k): the frame's Lab with character `ch` and the operator's keys k (density, C, M, Y); over: scanner model overrides."""
    base = F.params
    def render(k, ch=ch, sub=''):
        def params(*a):
            p = base(*a); fr = p['scanner']['frontier']; fr['density'] = float(k[0]); fr['cmy'] = [float(v) for v in k[1:]]; fr['model'].update(over)
            return p
        return F.render(stock, scan, F.EVS[ev], ch, f'{tag}_{stock}_{scan}_{ev}{sub}', params)
    return render
def frame(stock, scan, ev, over, ch=None):
    """(ours, real) Lab of the patches, ours with the keys that match the real greys (L* 15-92: neither end clips); ch: films.js's."""
    real = F.real_lab(CHARTS[stock], scan, ev); render = keyed(stock, scan, ev, ch or character(stock, scan), 'dark', over)
    grey = F.NEUT & (real[:, 0] > 15) & (real[:, 0] < 92)
    k = np.zeros(4); lab = render(k); off = lambda lab: np.abs((lab - real)[grey]).mean()
    for _ in range(8):   # a dense frame (Portra 160 on the Noritsu: density 2.7) takes 5 of the 0.6 steps; three left it 14 L* dark
        J = np.stack([(render(k + h) - lab)[grey].ravel() / STEP for h in np.eye(4) * STEP], 1)
        d = np.clip(np.linalg.lstsq(J, (real - lab)[grey].ravel(), rcond=None)[0], -0.6, 0.6); k = k + d; was, lab = lab, render(k)
        if np.abs(d).max() < 0.01 or (np.abs(d).max() < 0.5 and off(lab) > 0.99 * off(was)): break   # the four keys can trade among themselves for nothing
    return lab, real
if __name__ == '__main__':
    scan = sys.argv[1]; evs = (sys.argv[2] if len(sys.argv) > 2 else '0EV').split(','); over = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
    for s in STOCKS: F.data_dir(s)
    with ThreadPoolExecutor(4) as ex: res = list(ex.map(lambda a: frame(a[0], scan, a[1], over), [(s, e) for s in STOCKS for e in evs]))
    n = len(F._ref); names = [F.NAMES[i] for i in F.keep]; o, r = (np.array(v)[:, :n] for v in zip(*res))
    E = np.array([de00(a, b) for a, b in zip(r, o)]); c = np.hypot(F._ref[:, 1], F._ref[:, 2]); rm, om = r.mean(0), o.mean(0)
    dark = (c > 8) & (rm[:, 0] < 42)
    for i in np.where(dark)[0]: print(f'{names[i]:3s} real {rm[i].round()} ours {om[i].round()} dE00 {E[:, i].mean():.1f}')
    print(f'{scan} dE00: dark patches {E[:, dark].mean():.2f}, all colours {E[:, c > 15].mean():.2f}')
