import json,sys,numpy as np; sys.path[:0]=[sys.path[0] or '.']
import cmp,fixcurve; from trace import c200
R=cmp.R
def build(name,cv,out):
  orig=cmp.curves; fixcurve.curves=lambda f:(cv,None)
  le,X,dc,h,top=fixcurve.solve(name,None); fixcurve.curves=orig
  J=json.load(open(R+name+'.json')); D=J['data']; L=np.array([[[0 if q is None else q for q in r] for r in m] for m in D['density_curves_layers']],float)
  ax=1 if L.shape[1]==3 else 2
  N=np.zeros_like(L); print(name,'h %.2f'%h,'layers sum err',np.abs(L.sum(1)-dc).max().round(3),np.abs(L.sum(2)-dc).max().round(3))
  sumax=1 if np.abs(L.sum(1)-dc).max()<np.abs(L.sum(2)-dc).max() else 2
  for c in range(3):
    m=np.maximum.accumulate(dc[:,c])+np.arange(len(le))*1e-9
    for l in range(3):
      idx=(slice(None),l,c) if sumax==1 else (slice(None),c,l)
      N[idx]=np.interp(X[:,c],m,L[idx])
    idx=(slice(None),slice(None),c) if sumax==1 else (slice(None),c,slice(None))
    t=N[idx].sum(1); N[idx]*=(X[:,c]/np.maximum(t,1e-9))[:,None]
  D['density_curves']=X.tolist(); D['density_curves_layers']=N.tolist(); json.dump(J,open(out,'w'))
  for e in(-1.5,-1,-.5,0,.5,1,1.5): i=np.argmin(abs(le-e)); print('  ',e,X[i].round(2),dc[i].round(2))
if __name__=='__main__':
  build('fujifilm_xtra_400',cmp.curves('ds/new.svg')[0],'xtra_new.json'); build('fujifilm_c200',c200(),'c200_new.json')
