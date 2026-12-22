"""Scanner tint of X-Tra on photos: one tint for Frontier and Noritsu (as tune.py for Nessuno)."""
import sys; sys.path.insert(0,'/tmp/claude-0/s/761081755404/scratchpad/xt')
import tune as t; from tune import *
SC=['frontier','noritsu']; base=json.load(open(S+'xt/char_scan.json')); src=open(W+'/lib/films.js').read()
FIT=[('rock','samples/indigo/IDG_20261011_134131_210'),('sea','samples/indigo/IDG_20261011_135459_749'),('o2720','samples/olympus/P5282720.dng'),('o2761','samples/olympus/P5282761.dng')]
HELD=[('user',S+'xt/user/IDG_20261129_131659_247.DNG'),('oct8','samples/indigo/IDG_20261008_160856_907'),('g1016','samples/indigo/IDG_20261016_100312_440')]
def variant(tag,x):
  ch=dict(base,tint_r=[*x[:4],x[3]],tint_b=[*x[4:],x[7]]); d=S+'xt/t'+tag; shutil.rmtree(d,ignore_errors=True); os.makedirs(d+'/lib')
  for f in os.listdir(W):
    if f!='lib': os.symlink(W+'/'+f,d+'/'+f)
  for f in os.listdir(W+'/lib'):
    if f!='films.js': os.symlink(W+'/lib/'+f,d+'/lib/'+f)
  a=src.index('  fujifilm_xtra_400: {',src.index('FILM_CHARACTER')); b=src.index('  fujifilm_pro_400h: {',a)
  open(d+'/lib/films.js','w').write(src[:a]+'  fujifilm_xtra_400: '+json.dumps(ch)+',\n'+src[b:]); return ch
def shoot(tag,port,photos,film='fujifilm_xtra_400'):
  import time
  p=subprocess.Popen([sys.executable,'-m','http.server','-d',S+'xt/t'+tag,'--bind','127.0.0.1',str(port)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(.7)
  try:
    for n,f in photos:
      o=f'{S}xt/s{tag}/{n}'; os.makedirs(o,exist_ok=True); subprocess.run(['node',S+'multi.cjs',f'http://127.0.0.1:{port}/index.html?preview=600',f,o,film,'frontier,noritsu'],cwd='/home/user/finally-cool-film',capture_output=True,check=True)
  finally: p.terminate()
T={'frontier':[[-3.6,6.6],[-5.2,4.1],[-3.6,1.8],[-.6,1.5],[1.2,1.9]],'noritsu':[[-3.,9.9],[-3.,2.9],[-1.4,-.9],[1.5,-2.7],[3.1,-2.4]]}
def diff(tag,photos):
  R=[]
  for sc in SC:
    acc=[[] for _ in B]
    for n,_ in photos:
      g,x=lab(f'{S}xt/sq0/{n}/{sc}_kodak_gold_200.png'),lab(f'{S}xt/s{tag}/{n}/{sc}_fujifilm_xtra_400.png'); m=np.hypot(g[:,1],g[:,2])<8
      for i,(a,b) in enumerate(B):
        q=m&(g[:,0]>=a)&(g[:,0]<b)
        if q.sum()>300: acc[i].append((x-g)[q,1:].mean(0))
    R.append([np.mean(v,0) if v else [np.nan]*2 for v in acc])
  return np.array(R)
def rep(n,d):
  for sc,v in zip(SC,d): print(n,sc,fmt(v),flush=True)
x=.6*np.array([*base['tint_r'][:4],*base['tint_b'][:4]]); h=.02
J=[('q0',x)]+[(f'q{i+1}',x+h*np.eye(8)[i]) for i in range(8)]
for a,b in J: variant(a,b)
with ThreadPoolExecutor(2) as p: list(p.map(lambda q:shoot(q[1][0],9010+q[0],FIT+(HELD if q[0]==0 else []),'fujifilm_xtra_400'+(',kodak_gold_200' if q[0]==0 else '')),enumerate(J)))
t_=np.array([T[s] for s in SC]).ravel(); d0=diff('q0',FIT); M=np.array([(diff(f'q{i+1}',FIT)-d0).ravel()/h for i in range(8)]).T
r=t_-d0.ravel(); ok=~np.isnan(r); D=np.zeros((6,8))
for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
x1=x+np.linalg.lstsq(np.vstack([M[ok],40*D]),np.r_[r[ok],-40*D@x],rcond=None)[0]
ch=variant('qz',x1); json.dump(ch,open(S+'xt/char_scan2.json','w'),indent=1); shoot('qz',9030,FIT+HELD)
rep('real ',np.array([T[s] for s in SC])); rep('fit  ',diff('qz',FIT)); rep('held ',diff('qz',HELD)); print(np.round(x1,3).tolist())
