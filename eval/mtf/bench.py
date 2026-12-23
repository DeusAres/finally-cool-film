"""The film's MTF as our engine makes it (scatter, then the DIR couplers' adjacency), read as a data sheet's is: small sine gratings on the
film, the modulation of each layer's density against the grating's exposure, relative to a very coarse one.
    python3 bench.py [film] ['{"film_render overrides"}']     needs sf-eval (scripts/eval/build-sf-eval.sh)"""
import sys, os, glob, json, subprocess, tempfile, numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); sys.path.insert(0, os.path.join(ROOT, 'eval', 'gold200', 'cpu'))
from mkparams import params
os.environ['LD_LIBRARY_PATH'] = os.path.dirname(next(iter(glob.glob(ROOT + '/engine/target/release/build/openblas-src*/**/libopenblas.so.0', recursive=True)), ''))
UM = 2.; W = 4096; ROWS = 8                       # 2 um per pixel, an 8 mm strip per grating
FREQ = (10, 20, 30, 50, 80, 100); COARSE = 0.25   # c/mm; the coarse one is under the DIR tail's reach (200 um)
def bench(film='kodak_gold_200', halation=None, dir_couplers=None):
    x = np.arange(W) * UM / 1000; out = []
    p = params(); p['film'] = film; p['camera']['film_format_mm'] = W * UM / 1000
    if film != 'kodak_gold_200': p['film_render'].pop('layer_speed_ev', None)
    p['film_render']['halation'].update(halation or {}); p['film_render']['halation']['halation_amount'] = 0   # the reflections off the base: not in a sheet's small-signal MTF
    p['film_render']['dir_couplers'].update(dir_couplers or {})
    with tempfile.TemporaryDirectory() as d:
        json.dump(p, open(d + '/p.json', 'w'))
        for f in (COARSE,) + FREQ:
            im = np.repeat((.18 * 2 ** (.35 * np.sin(2 * np.pi * f * x)))[None, :, None], ROWS, 0).repeat(3, 2).astype(np.float32)
            np.save(d + '/i.npy', im); subprocess.run([os.path.join(ROOT, 'engine/target/release/sf-eval'), 'image', '--params', d + '/p.json', '--in', d + '/i.npy', '--out', d + '/o.npy', '--output-space', 'bt2020'], check=True, capture_output=True)
            o = np.load(d + '/o.npy').reshape(ROWS, W, 3)[ROWS // 2]; k = slice(W // 8, -W // 8); o = np.where(o <= .04045, o / 12.92, ((np.maximum(o, 0) + .055) / 1.055) ** 2.4); D = -np.log10(np.maximum(o[k], 1e-6)); w = np.hanning(D.shape[0])[:, None]
            out.append(np.abs((w * (D - (w * D).sum(0) / w.sum()) * np.exp(-2j * np.pi * f * x[k])[:, None]).sum(0) / w.sum()) * 2)
    return np.array(out[1:]) / out[0]
if __name__ == '__main__':
    a = sys.argv[1:]; m = bench(a[0] if a else 'kodak_gold_200', **(json.loads(a[1]) if len(a) > 1 else {}))
    print('c/mm', *['%5d' % f for f in FREQ]); [print('RGB'[c], ' ', *['%5.2f' % v for v in m[:, c]]) for c in range(3)]
