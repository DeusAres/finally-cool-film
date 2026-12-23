"""Grain of the real CP charts, stock / Gold: L* std of the high-pass at 23.4 um, against the patch's own L* (Gold's at the same L*)."""
import json,numpy as np,sys; sys.path.insert(0,'/home/user/finally-cool-film/eval/frontier_cp'); from bwreal import N; from sgref import REF
B=json.load(open('bwreal.json'));G=json.load(open('goldreal.json')); R=np.array([REF[n] for n in N]); ok=np.array([n not in('I4','M3') for n in N])
Z=[(28,42),(42,55),(55,68),(68,80),(80,90)]
def curve(vs):
  L=np.concatenate([np.array(v['L'])[ok] for v in vs]);g=np.concatenate([np.array(v['grain'])[ok] for v in vs]); return np.array([np.median(g[(L>=a)&(L<b)]) if ((L>=a)&(L<b)).sum()>2 else np.nan for a,b in Z])
T={}
for m in('Frontier','Noritsu'):
  g=curve([G[f'Gold-{e}EV-{m}'] for e in('minus1','0','plus1')]); print('Gold',m,g.round(2))
  for f in('Tri-X','HP5plus','FP4plus','Delta-3200','Ektapan-100','Ektapan-400'):
    c=curve([B[f'{f}-{e}EV-{m}'] for e in('minus1','plus0','plus1')])/g; T.setdefault(f,[]).append(np.nanmean(c)); print(f'{f:12s}{m}',c.round(2))
T={k:float(np.sqrt(v[0]*v[1])) for k,v in T.items()}; print({k:round(v,2) for k,v in T.items()}); json.dump(T,open('graintgt.json','w'))
