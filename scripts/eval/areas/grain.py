#!/usr/bin/env python3
"""Area check: the grain and the sharpness. The grey wedge with two slanted edges of eval/grain/ours.py (the measure the stocks are fitted
with) at 12 um per pixel through the app: Gold (Frontier, Noritsu, Nessuno) and Tri-X (Frontier). Per render: L* std of the grain by tone,
a* and b* over L*, fine / coarse (clump size), the hard edge's MTF. Compared with eval/check/grain_baseline.json: a change shows here in
~30 s, without the photo set.
    python3 scripts/eval/areas/grain.py [--update]"""
import json, os, sys, threading
import numpy as np
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'eval', 'grain'))
from ours import render, measure, at_zones
BASE, OUT = os.path.join(ROOT, 'eval', 'check', 'grain_baseline.json'), os.path.join(ROOT, 'eval', 'out', 'areas', 'grain')
RENDERS = [('kodak_gold_200', ['frontier', 'noritsu', 'none']), ('kodak_trix_400', ['frontier'])]
# a value moves when it differs from the baseline by more than this: the renders are deterministic, 2 % (and 0.01 on small values)
# keeps the float noise of another Chromium build out (a choice)
REL, ABS = 0.02, 0.01

def values(png):
    L, P, E = measure(png); t = at_zones(L[:, 0], P); T = np.sqrt((t ** 2).sum(1)); m = t[1:5]
    r = {'strength': T[1:, 0], 'a/L': [np.nanmean(T[1:5, 1] / T[1:5, 0])], 'b/L': [np.nanmean(T[1:5, 2] / T[1:5, 0])],
         'fine/coarse': [np.nanmean(m[:, 2, 0] / m[:, 0, 0])], 'edge': E[0]}
    return {k: [round(float(v), 4) for v in x] for k, x in r.items()}

def main():
    ts = [threading.Thread(target=render, args=(os.path.join(OUT, f), [f], sc, None, 1)) for f, sc in RENDERS]
    for t in ts: t.start()
    for t in ts: t.join()
    got = {f'{f} {s}': values(os.path.join(OUT, f, f'{s}_{f}.png')) for f, sc in RENDERS for s in sc}
    if '--update' in sys.argv or not os.path.exists(BASE):
        json.dump(got, open(BASE, 'w'), indent=1); print(f'grain: baseline written ({BASE})'); return 0
    base, bad = json.load(open(BASE)), 0
    for name, g in got.items():
        for k, v in g.items():
            b = base[name][k]
            if any(not abs(x - y) <= max(REL * abs(y), ABS) for x, y in zip(v, b)):
                bad += 1; print(f'  {name} {k}: {b} -> {v}')
    print(f'grain: {"OK" if not bad else f"{bad} metric(s) moved"} ({len(got)} renders)')
    return 1 if bad else 0

sys.exit(main())
