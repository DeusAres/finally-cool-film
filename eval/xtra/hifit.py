"""Kodaks on Nessuno: the +3 EV knot of the negative's tint freed, whites (L* 80-90, 90-99) added to the bands: real whites are neutral."""
import tintfit as t,sys; from tintfit import *
B0=[(5,20),(20,35),(35,50),(50,65),(65,80)]; M.B[:]=B0+[(80,90),(90,99)]
P=np.array(M.P['grey'])[:,1:]; M.PAIR=np.vstack([P[:6],P[5:]])
t.SC[:]=['none']; K=[s for s in CP if s.startswith('kodak')]; F=json.load(open(S+'all/final.json')); D3=.03; stage=sys.argv[1]
def put(c,r,b):
  k=json.loads(json.dumps(c)); L=[np.add(c[q],c['lab'][q]) for q in('tint_r','tint_b')]
  k['tint_r'],k['tint_b']=list(map(float,r)),list(map(float,b)); k['lab']={q:list(map(float,l-np.array(k[q]))) for q,l in zip(('tint_r','tint_b'),L)}; return k
if stage=='a':
  V={}
  for s in K:
    c=F[s+'--v']; r,b=np.array(c['tint_r']),np.array(c['tint_b']); e=D3*np.eye(5)[4]
    V[s+'--r']=put(c,r-np.sign(r[4])*e,b); V[s+'--b']=put(c,r,b-np.sign(b[4])*e)
  site(S+'all/wh',V); shoot(S+'all/wh',S+'all/hi',list(V),FIT,9150,3)
if stage=='b':
  V={}
  for s in K:
    c=F[s+'--v']; r,b=np.array(c['tint_r']),np.array(c['tint_b']); x=np.array([*r[1:],*b[1:]]); m=lambda o,v:M.measure(o,v,FIT,['none'])['none'].ravel()
    b0=m(S+'all/ver',s+'--v'); j0=m(S+'all/jac',s+'--6'); J=np.zeros((len(b0),8)); old=[(m(S+'all/jac',f'{s}--{i}')-j0)/H for i in range(6)]
    J[:,3]=(m(S+'all/hi',s+'--r')-b0)/(-np.sign(r[4])*D3); J[:,7]=(m(S+'all/hi',s+'--b')-b0)/(-np.sign(b[4])*D3)
    J[:,0],J[:,1],J[:,2]=old[0],old[1],old[2]-J[:,3]; J[:,4],J[:,5],J[:,6]=old[3],old[4],old[5]-J[:,7]
    D=np.zeros((6,8)); 
    for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
    lam=np.array([60,60,15]*2)[:,None]                       # the last step is free-er: the whites do lose the tint
    T=M.target(s)['none'].ravel(); rr=T-b0; ok=~np.isnan(rr); y=x+np.linalg.lstsq(np.vstack([J[ok],lam*D]),np.r_[rr[ok],-(lam*D)@x],rcond=None)[0]; y=np.round(y,3)
    print(s,x,'->',y); V[s+'--v']=put(c,[y[0],*y[:4]],[y[4],*y[4:]])
  F.update(V); json.dump(F,open(S+'all/final2.json','w'),indent=1); site(S+'all/wh',V); shoot(S+'all/wh',S+'all/ver2',list(V),FIT+HELD,9151,3)
  for s in K:
    T=M.target(s)['none']; print('==',s,'\n real',M.fmt(T))
    for n,ph in(('fit ',FIT),('held',HELD)):
      q=[M.measure(d,v,ph,['none'])['none'] for d,v in((S+'all/base',s),(S+'all/ver',s+'--v'),(S+'all/ver2',s+'--v'))]; print(' '+n,M.fmt(q[2]),' rms online %.1f, before whites %.1f, now %.1f'%tuple(M.rms(z,T) for z in q))
