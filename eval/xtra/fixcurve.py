import numpy as np, sys; sys.path[:0]=['.']
from cmp import curves,prof; from sm import dens
def solve(name,svg,h=None):
  w,cd,b,le,dc,mid=prof(name); c,_=curves(svg); base=dens(b[None],w)[0]; M=dens(dc@cd.T+b,w)
  if h is None:   # mid exposure: green's match only (the speed point the profile already had)
    g=np.arange(-2.4,.1,.1); t=np.interp(g,*c[1])-c[1][1][0]
    h=min(np.arange(-2.5,0,.01),key=lambda q:np.mean((np.interp(g-q,le,M[:,1])-base[1]-t)**2))
  T=np.array([np.interp(le+h,x,y-y[0]) for x,y in c]).T+base     # above D-min
  X=np.zeros_like(dc); x=np.zeros(3)
  for k in range(len(le)):
    for _ in range(12):
      f=lambda q:dens((cd@q+b)[None],w)[0]; r=f(x)-T[k]
      J=np.array([(f(x+1e-4*np.eye(3)[i])-f(x))/1e-4 for i in range(3)]).T; x=x-np.linalg.solve(J,r)
    X[k]=x
  top=min(x[-1] for x,_ in c)-h; i=np.searchsorted(le,top)-1
  X[i:]=X[i]+dc[i:]-dc[i]                                         # beyond the chart: the profile's own shoulder
  return le,np.maximum(np.maximum.accumulate(X,0),0),dc,h,top
if __name__=='__main__':
  le,X,dc,h,top=solve('fujifilm_xtra_400','ds/new.svg'); print('h',h,'top',top,'range',le[0],le[-1])
  for e in(-2,-1.5,-1,-.5,-.25,0,.5,1,1.5,2,3):
    i=np.argmin(abs(le-e)); print(e,'new',X[i].round(2),'old',dc[i].round(2))
  g=lambda A,a,b:(A[np.argmin(abs(le-b))]-A[np.argmin(abs(le-a))])/(b-a); print('gamma -1..1 new',g(X,-1,1).round(3),'old',g(dc,-1,1).round(3))
