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
g=run(G,{},'g'); c2=run(C,cc,'c'); xs={n:run(X,v,n) for n,v in ch.items()}; xs['zero']=run(X,{},'z')
N=F.NEUT; B=[(5,20),(20,35),(35,50),(50,65),(65,80)]
REAL=np.array([[-3.4,7.6],[-3.2,1.7],[-1.7,1.1],[.4,.1],[1.8,1.5]])
def bands(d,L): return '  '.join('%+.1f/%+.1f'%tuple(d[m,1:].mean(0)) if (m:=N&(L>=a)&(L<b)).any() else '--' for a,b in B)
print('REAL X-Gold chained      ','  '.join('%+.1f/%+.1f'%tuple(v) for v in REAL))
for n,x in xs.items():
  for sc in F.SCANS:
    ks=[k for k in K if k[0]==sc]; gg=np.mean([g[k] for k in ks],0); print(f'{n:6s}{sc:9s} X-Gold    ',bands(np.mean([x[k] for k in ks],0)-gg,gg[:,0]))
rd=np.mean([F.real_lab('Superia400',*k)-F.real_lab('C200',*k) for k in K],0)
for sc in F.SCANS:
  ks=[k for k in K if k[0]==sc]; r=np.mean([F.real_lab('C200',*k) for k in ks],0); print('REAL   ',sc,'X-C200    ',bands(np.mean([F.real_lab('Superia400',*k) for k in ks],0)-r,r[:,0]))
for n,x in xs.items():
  d=np.mean([x[k]-c2[k] for k in K],0)-rd; d[:,0]-=d[N,0].mean(); print(n,'err vs C200 grey %.2f col %.2f'%(np.linalg.norm(d[N],axis=1).mean(),np.linalg.norm(d[~N],axis=1).mean()))
