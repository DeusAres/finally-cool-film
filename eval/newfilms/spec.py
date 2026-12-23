import os
from bwfit import *
def dev(L):   # patch -> the scene lightness its grey stands for, minus its own L*
  o=np.argsort(R[ne,0]); x=R[ne,0][o]; y=np.maximum.accumulate(L[ne][o]+np.arange(ne.sum())*1e-6); return np.interp(L,y,x)-R[:,0]
c=~ne&(R[:,0]>25)&(R[:,0]<85)&(np.hypot(R[:,1],R[:,2])>20); h=np.degrees(np.arctan2(R[:,2],R[:,1]))%360
H=[('red',0,45),('orange-yel',45,100),('green',100,190),('cyan-blue',190,270),('blue-mag',270,360)]
for st,f in FI.items():
  a=dev(F.render(st,'Frontier',0,{},'sp'+st)[:n,0]); r=np.mean([dev(np.array(RB[f'{f}-{e}EV-{s}']['L'])[idx]) for e in('minus1','plus0') for s in E],0)
  print(f'{f:11s} rms no film spectrum {np.sqrt(np.mean(r[c]**2)):4.1f} -> ours {np.sqrt(np.mean((a-r)[c]**2)):4.1f} corr {np.corrcoef(a[c],r[c])[0,1]:.2f} |',' '.join(f'{k} {a[c&(h>=p)&(h<q)].mean():+.0f}/{r[c&(h>=p)&(h<q)].mean():+.0f}' for k,p,q in H))
