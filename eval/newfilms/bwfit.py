"""Contrast of the black-and-white stocks on the CP charts: render - Gold's render against real - Gold's real, L* of the SG patches."""
import sys,json,numpy as np; sys.path.insert(0,'/home/user/finally-cool-film/eval/character'); sys.path.append('.')
import fit_cp as F; from bwreal import N
FI={'kodak_trix_400':'Tri-X','ilford_hp5':'HP5plus','ilford_fp4':'FP4plus','ilford_delta_3200':'Delta-3200','kodak_tmax_100':'Ektapan-100','kodak_tmax_400':'Ektapan-400'}
RB=json.load(open('bwreal.json')); GR=F.REAL; idx=[N.index(F.NAMES[i]) for i in F.keep]; n=len(idx); ne=F.NEUT[:n]
R=np.array([F.REF[F.NAMES[i]] for i in F.keep]); E={'Frontier':0,'Noritsu':0}
from labd50 import enc2lab
for q in ["kodak_gold_200",*FI]: F.data_dir(q)
gsim={s:F.render('kodak_gold_200',s,0,{},f'g{s}')[:n] for s in E}
greal={s:np.mean([enc2lab(np.array(GR[f'Gold-{e}-{s}']['sg_rgb']))[F.keep] for e in('minus1EV','0EV','plus1EV')],0) for s in E}
Bn=[(5,12),(15,28),(28,45),(45,55),(55,70),(70,85),(85,99)]
def rows(a): return ' '.join(f'{a[ne&(R[:,0]>=p)&(R[:,0]<q)].mean():5.0f}' for p,q in Bn)
for s in E: print('Gold',s,'sim',rows(gsim[s][:,0]),'| real',rows(greal[s][:,0]))
def real(f,s): return np.mean([np.array(RB[f'{f}-{e}EV-{s}']['L'])[idx] for e in('minus1','plus0','plus1')],0)
def ev(st,c,sc):
  return list(F.pool.map(lambda s:F.render(st,s,0,{'contrast':c,'shadow_contrast':sc},f'{st}{s}{abs(hash((c,sc)))}')[:n],E))
if __name__=='__main__':
  for st,f in FI.items():
    if f'{f}-plus0EV-Frontier' not in RB: print('no',f); continue
    o=ev(st,0,0)
    for s,a in zip(E,o): print(f'{f:11s}{s:9s} sim',rows(a[:,0]),'| real',rows(real(f,s)),'| spread a*b* %.2f'%np.abs(a[:,1:]).max())
