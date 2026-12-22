import sys,json,numpy as np; sys.path[:0]=['.']
from dig import paths; from sm import dens
R='/home/user/finally-cool-film/web/data/profiles/'
def curves(f):
  P=paths(f); new='new' in f
  gx=(85.1,280.8,-4,.5) ; y0,y1=(516.2,689.2) if new else (502.7,675.7)
  C=P[:3]; C=sorted(C,key=lambda c:c[1][0,1])
  o=[]
  for _,s in C:
    x=-4+(s[:,0]-85.1)/(280.8-85.1)*4.5; y=(s[:,1]-y0)/(y1-y0)*4; i=np.argsort(x); o.append((x[i],y[i]))
  b=(333.5,344.9,405.3,256.9,405.3) if new else (334.6,346.1,406.5,249.3,397.7)
  sp=[]
  for s in (P[7][1],P[8][1]):
    w=400+(s[:,0]-b[1])/(b[2]-b[1])*100; y=(s[:,1]-b[3])/(b[4]-b[3])*2.5; i=np.argsort(w); sp.append((w[i],y[i]))
  return o,sp
def prof(n):
  D=json.load(open(R+n+'.json'))['data']; f=lambda v:np.array([[0 if q is None else q for q in np.atleast_1d(r)] for r in v],float)
  return np.array(D['wavelengths'],float),f(D['channel_density']),f(D['base_density'])[:,0],np.array(D['log_exposure']),f(D['density_curves']),f(D['midscale_neutral_density'])[:,0]
if __name__=='__main__':
  w,cd,b,le,dc,mid=prof('fujifilm_xtra_400'); M=dens(dc@cd.T+b,w)
  for f in('ds/new.svg','ds/old.svg'):
    c,sp=curves(f); print(f,'Dmin RGB',[round(y[0],3) for _,y in c])
    print(' spectra midscale/dmin @450,550,700 ds',[[round(float(np.interp(q,*s)),2) for q in(450,500,550,600,650,700)] for s in sp],'\n   ours',[np.round(np.interp([450,500,550,600,650,700],w,v),2).tolist() for v in(mid,b)])
    G=np.arange(-3.4,.21,.4); T=np.array([np.interp(G,*q) for q in c]).T
    # best exposure shift
    best=min(((np.sqrt(np.mean((np.array([np.interp(G-h,le,M[:,i]) for i in range(3)]).T-T)**2)),h) for h in np.arange(-3,1,.01))); h=best[1]
    U=np.array([np.interp(G-h,le,M[:,i]) for i in range(3)]).T
    print(' shift',round(h,2),'rms',best[0].round(3)); 
    for g,t,u in zip(G,T,U): print('  %.1f'%g,'ds',t.round(2),'ours',u.round(2),'diff',(u-t).round(2))
    print(' gamma -2..0 ds',((T[8]-T[3])/2.0).round(3) if 0 else [(round(float((np.interp(0,*q)-np.interp(-2,*q))/2),3)) for q in c],'ours',[round(float((np.interp(0-h,le,M[:,i])-np.interp(-2-h,le,M[:,i]))/2),3) for i in range(3)])
