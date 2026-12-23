"""real.json as tables: L* std per tone and band (all exposures together, patches of low chroma)."""
import json, sys, numpy as np; from spectrum import *
O = json.load(open(sys.argv[1])); M = sys.argv[2:] or ['Frontier', 'Noritsu']
stocks = sorted({k.split('-minus1')[0].split('-plus')[0].split('-0EV')[0] for k in O})
def table(s, m):
    v = [O[k] for k in O if k.startswith(s + '-') and k.endswith(m) and k.split(s + '-')[1][0] in 'mp0']; L = np.concatenate([x['L'] for x in v]); C = np.concatenate([x['C'] for x in v])
    return by_zone(L, np.concatenate([x['P'] for x in v]), C < 30)
if __name__ == '__main__':
    print('zones L*', ZONES, 'bands c/mm', BANDS)
    for m in M:
        for s in stocks:
            t = table(s, m); T = np.sqrt((t ** 2).sum(1))   # total std per zone
            mid = np.nanmean(t[1:5] / T[1:5, None], 0)
            print(f'{m[0]} {s:12s} L', *['%4.1f' % x for x in T[:, 0]], '| shape L', *['%.2f' % x for x in mid[:, 0]], '| fine/coarse %.2f' % np.nanmean(t[1:5, 2, 0] / t[1:5, 0, 0]), '| a/L b/L', *['%.2f' % np.nanmean(T[1:5, c] / T[1:5, 0]) for c in(1, 2)])
