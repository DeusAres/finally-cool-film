"""Makers' characteristic curves (vector plots) against the profiles: Status M density over D-min."""
import sys,json,numpy as np
S='/tmp/claude-0/s/761081755404/scratchpad/'; ROOT='/home/user/finally-cool-film/'; sys.path[:0]=[S+'all',ROOT+'eval/xtra']
from dsvg import paths; from sm import dens
#      svg      x0    x1    lx0 lx1  y(D=0) y(Dmax) Dmax  curve box
SH={'kodak_portra_160':('p160-4',81.4,266.,-4,1,286.6,102.1,4),'kodak_portra_400':('p400-4',81.2,265.6,-4,1,287.4,102.9,4),'kodak_portra_800':('p800-4',81.6,266.2,-4,1,258.9,74.5,4),
'kodak_ektar_100':('ektar-4',81.2,265.7,-3,2,292.4,107.9,4),'kodak_ultramax_400':('umax-4',81.1,265.9,-4,1,297.4,112.7,4),'kodak_gold_200':('gold-4',81.7,266.2,-3,1,256.4,71.9,4),'fujifilm_pro_400h':('h400-8',78.6,285.5,-4,1,249.6,105.,3.5)}
def sheet(st):
  f,x0,x1,a,b,y0,y1,D=SH[st]
  P=[p for p in paths(f'{S}all/ds/{f}.svg') if len(p)>25 and p[:,0].min()>=x0-1 and p[:,0].max()<=x1+1 and p[:,1].min()>y1 and p[:,1].max()<y0 and np.ptp(p[:,0])>100]
  assert len(P)==3,(st,len(P)); P.sort(key=lambda p:-p[0,1]); o=[]
  for p in P:
    p=p[np.argsort(p[:,0],kind='stable')]; x=a+(p[:,0]-x0)/(x1-x0)*(b-a); o.append((x,np.maximum.accumulate((y0-p[:,1])/(y0-y1)*D)))
  return o   # R G B
def prof(st):
  D=json.load(open(ROOT+f'web/data/profiles/{st}.json'))['data']; g=lambda v:np.array([[0 if q is None else q for q in np.atleast_1d(r)] for r in v],float)
  return np.array(D['wavelengths'],float),g(D['channel_density']),g(D['base_density'])[:,0],np.array(D['log_exposure']),g(D['density_curves'])
def shift(c,M,le,base):
  lo,hi=c[1][0][0],c[1][0][-1]; g=np.arange(lo,hi,.05); t=np.interp(g,*c[1])-c[1][1][0]
  return min(np.arange(-3,1.5,.01),key=lambda q:np.mean((np.interp(g-q,le,M[:,1])-base[1]-t)**2))
if __name__=='__main__':
  for st in SH:
    c=sheet(st); w,cd,b,le,dc=prof(st); M=dens(dc@cd.T+b,w); base=dens(b[None],w)[0]; h=shift(c,M,le,base)
    lo,hi=c[1][0][0],c[1][0][-1]; g=np.arange(lo+.1,hi,.4)
    T=np.array([np.interp(g,x,y)-y[0] for x,y in c]).T; U=np.array([np.interp(g-h,le,M[:,i])-base[i] for i in range(3)]).T
    print('==',st,'speed shift %.2f'%h,'Dmin sheet',[round(y[0],2) for _,y in c],'ours',base.round(2),'rms RGB',np.sqrt(((U-T)**2).mean(0)).round(3))
    print('  logH',g.round(1)); 
    for i,n in enumerate('RGB'): print('  ',n,'sheet',T[:,i].round(2),'\n     diff ',(U-T)[:,i].round(2))
