"""Each lab scanner's own tint per stock: stock - Gold on near-neutral pixels of photos, L* 5-99, against the same machine's real scans.
Knots -1.5 / 0 / +1.5 / +3 EV free (-3 keeps its distance from -1.5). perlab.py jac | solve | check"""
import tintfit as t,sys; from tintfit import *; fmt=M.fmt
CP['fujifilm_xtra_400']='Superia400'
M.B[:]=[(5,20),(20,35),(35,50),(50,65),(65,80),(80,90),(90,99)]
P=np.array(M.P['grey'])[:,1:]; M.PAIR=np.vstack([P[:6],P[5:]])
L2=['frontier','noritsu']; t.SC[:]=L2; O=S+'all/pl/'
src=S+'all/cur63.json'
if not os.path.exists(src):
  js="import {filmCharacter as f} from '%s/lib/films.js'; console.log(JSON.stringify(Object.fromEntries(%s.map(i=>[i,[f(i,false),f(i)]]))))"%(W,json.dumps(list(CP)))
  open(src,'w').write(subprocess.run(['node','--input-type=module','-e',js],capture_output=True,text=True,check=True).stdout)
C=json.load(open(src)); H=.02
pack=lambda c:np.array([*c['tint_r'][1:],*c['tint_b'][1:]])
def mk(s,x):
  c=C[s][1]; r0,b0=c['tint_r'][0]-c['tint_r'][1],c['tint_b'][0]-c['tint_b'][1]
  k=dict(contrast=c['contrast'],shadow_contrast=c['shadow_contrast'],matrix=c['matrix'],tint_r=[float(x[0]+r0),*map(float,x[:4])],tint_b=[float(x[4]+b0),*map(float,x[4:])]); return k
def vec(d,v,s,ph,sc): return M.measure(d,v,ph,[sc])[sc]
D=np.zeros((6,8))
for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
lam=np.array([40,40,15]*2)[:,None]
if __name__=='__main__':
  a=sys.argv[1]
  if a=='jac':
    V={f'{s}--{i}':mk(s,pack(C[s][1])+(H*np.eye(9)[i][:8])) for s in CP for i in range(9)}
    site(O+'wj',V); shoot(O+'wj',O+'jac',list(V),FIT,9160,3)
  if a=='solve':
    N={}
    for s in CP:
      for sc in L2:
        x=pack(C[s][1]); f=lambda i:vec(O+'jac',f'{s}--{i}',s,FIT,sc).ravel(); b=f(8); J=np.array([(f(i)-b)/H for i in range(8)]).T
        r=M.target(s)[sc].ravel()-b; ok=~np.isnan(r)&~np.isnan(J).any(1); y=np.round(x+np.linalg.lstsq(np.vstack([J[ok],lam*D]),np.r_[r[ok],-(lam*D)@x],rcond=None)[0],3)
        print(s,sc,'rms %.1f -> predicted %.1f'%(np.sqrt(np.mean(r[ok]**2)),np.sqrt(np.mean((r-J@(y-x))[ok]**2))),y); N[f'{s}--{sc[0]}']=mk(s,y)
    json.dump(N,open(O+'new.json','w'),indent=1); site(O+'wv',N)
    for i,sc in enumerate(L2):
      t.SC[:]=[sc]; shoot(O+'wv',O+'ver',[v for v in N if v.endswith('--'+sc[0])],FIT+HELD,9170+i,3)
  if a in('solve','check'):
    if a=='check': N=json.load(open(O+'new.json'))
    t.SC[:]=L2
    for s in CP:
      for sc in L2:
        T=M.target(s)[sc]; o=[]
        for n,ph in(('fit',FIT),('held',HELD)):
          old='jac' if n=='fit' else 'cur'; v=vec(O+'ver',f'{s}--{sc[0]}',s,ph,sc)
          u=vec(O+'jac',s+'--8',s,ph,sc) if n=='fit' else vec(O+'cur',s,s,ph,sc); o.append((M.rms(u,T),M.rms(v,T))); last=v
        print(f'{s[:18]:18s} {sc:8s} fit %.1f->%.1f held %.1f->%.1f'%(*o[0],*o[1]),'\n   real',fmt(T),'\n   held',fmt(last))
  if a=='jac': shoot(W,O+'cur',list(CP),HELD,9161,3)
