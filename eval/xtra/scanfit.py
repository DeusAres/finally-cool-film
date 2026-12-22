import sys,os,json
sys.argv=['x']; sys.path.insert(0,'/home/user/finally-cool-film/eval/character')
import fit_cp as F,numpy as np
E='/home/user/finally-cool-film/eval/xtra/char_none.json'; S='/tmp/claude-0/s/761081755404/scratchpad/'
G,X,C='kodak_gold_200','fujifilm_xtra_400','fujifilm_c200'
ch={'none2':json.load(open(E)),'refit':json.load(open(S+'fit/n_xt/char_fujifilm_xtra_400.json'))}
cc=json.load(open(S+'fit/n_c2/char_fujifilm_c200.json'))
for s in(G,X,C): F.data_dir(s)
K=[(sc,e) for sc in F.SCANS for e in F.EVS if (sc,e)!=('Noritsu','minus1EV')]
def run(s,c,t): return {k:v for k,v in zip(K,F.pool.map(lambda k:F.render(s,k[0],F.EVS[k[1]],c,f's_{t}_{k[0]}_{k[1]}'),K))}
g=run(G,{},'g'); N=F.NEUT; B=[(5,20),(20,35),(35,50),(50,65),(65,80)]
PAIR=np.array([[-.9,4.3],[-2.3,1.9],[-2.,1.3],[-.2,.4],[1.3,.2]])   # C200 - Gold, 16 pairs (c200_vs_gold.json)
def bands(d,L): return np.array([d[m,1:].mean(0) if (m:=N&(L>=a)&(L<b)).any() else [np.nan]*2 for a,b in B])
f=lambda d:'  '.join('%+.1f/%+.1f'%tuple(v) for v in d)
KS={sc:[k for k in K if k[0]==sc] for sc in F.SCANS}
T={}
for sc,ks in KS.items():
  r=np.mean([F.real_lab('C200',*k) for k in ks],0); T[sc]=bands(np.mean([F.real_lab('Superia400',*k) for k in ks],0)-r,r[:,0])+PAIR; print('target',sc,f(T[sc]))
base=ch['refit']
def mk(x): return dict(base,tint_r=[*x[:4],x[3]],tint_b=[*x[4:],x[7]])
def ev(x,t):
  o=run(X,mk(x),t); return {sc:bands(np.mean([o[k]-g[k] for k in ks],0),np.mean([g[k] for k in ks],0)[:,0]) for sc,ks in KS.items()},o
vec=lambda o:np.concatenate([o[sc].ravel() for sc in F.SCANS]); t=vec(T)
x=.5*np.array([*base['tint_r'][:4],*base['tint_b'][:4]]); h=.02
D=np.zeros((6,8))
for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
o,_=ev(x,'t'); J=np.array([(vec(ev(x+h*np.eye(8)[i],'t')[0])-vec(o))/h for i in range(8)]).T
for it in range(3):
  r=t-vec(o); dx=np.linalg.lstsq(np.vstack([J,40*D]),np.r_[r,-40*D@x],rcond=None)[0]; x=x+dx; o,full=ev(x,'t')
  print('it',it,'rms %.2f'%np.sqrt(np.mean((t-vec(o))**2)))
for sc in F.SCANS: print('ours  ',sc,f(o[sc]))
print(np.round(x,4).tolist()); json.dump(mk(x),open(S+'xt/char_scan.json','w'),indent=1)
