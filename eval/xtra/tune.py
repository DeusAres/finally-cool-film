import json,os,shutil,subprocess,sys,numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
S='/tmp/claude-0/s/761081755404/scratchpad/'; W='/home/user/finally-cool-film/web'
c=json.load(open(S+'fit/n_xt/char_fujifilm_xtra_400.json')); PH=[('sea','samples/indigo/IDG_20261011_135459_749'),('rock','samples/indigo/IDG_20261011_134131_210'),('g1016','samples/indigo/IDG_20261016_100312_440')]
src=open(W+'/lib/films.js').read()
def variant(tag,x):   # x: tint R, B at -3, -1.5, 0, +1.5 EV (+3 = +1.5)
  ch=dict(c,tint_r=[*x[:4],x[3]],tint_b=[*x[4:],x[7]]); d=S+'xt/t'+tag; shutil.rmtree(d,ignore_errors=True); os.makedirs(d+'/lib')
  for f in os.listdir(W):
    if f!='lib': os.symlink(W+'/'+f,d+'/'+f)
  for f in os.listdir(W+'/lib'):
    if f!='films.js': os.symlink(W+'/lib/'+f,d+'/lib/'+f)
  a=src.index('  fujifilm_xtra_400: {',src.index('FILM_CHARACTER')); b=src.index('] },',src.index('tint_b',a))+4
  open(d+'/lib/films.js','w').write(src[:a]+'  fujifilm_xtra_400: '+json.dumps(ch)+','+src[b:]); return ch
def shoot(tag,port,photos=PH,film='fujifilm_xtra_400'):
  p=subprocess.Popen([sys.executable,'-m','http.server','-d',S+'xt/t'+tag,'--bind','127.0.0.1',str(port)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  import time; time.sleep(.7)
  try:
    for n,f in photos:
      o=f'{S}xt/r{tag}/{n}'; os.makedirs(o,exist_ok=True); subprocess.run(['node',S+'multi.cjs',f'http://127.0.0.1:{port}/index.html?preview=600',f,o,film,'none'],cwd='/home/user/finally-cool-film',capture_output=True,check=True)
  finally: p.terminate()
def lab(f):
  v=np.asarray(Image.open(f).convert('RGB')).astype(float).reshape(-1,3)/255; v=np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)
  t=v@np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.0721750],[.0193339,.1191920,.9503041]]).T/[.95047,1,1.08883]
  t=np.where(t>.008856,np.cbrt(t),7.787*t+16/116); return np.c_[116*t[:,1]-16,500*(t[:,0]-t[:,1]),200*(t[:,1]-t[:,2])]
B=[(5,20),(20,35),(35,50),(50,65),(65,80)]
REAL=np.array([[-3.4,7.6],[-3.2,1.7],[-1.7,1.1],[.4,.1],[1.8,1.5]])   # (X-Tra - C200, CP Fuji charts) + (C200 - Gold, 16 pairs)
def diff(tag,photos=PH,gold='A'):
  acc=[[] for _ in B]
  for n,_ in photos:
    g,x=lab(f'{S}xt/r{gold}/{n}/none_kodak_gold_200.png'),lab(f'{S}xt/r{tag}/{n}/none_fujifilm_xtra_400.png'); m=np.hypot(g[:,1],g[:,2])<8
    for i,(a,b) in enumerate(B):
      q=m&(g[:,0]>=a)&(g[:,0]<b)
      if q.sum()>300: acc[i].append((x-g)[q,1:].mean(0))
  return np.array([np.mean(v,0) if v else [np.nan]*2 for v in acc])
fmt=lambda d:'  '.join('%+.1f/%+.1f'%tuple(v) for v in d)
def batch(items):   # two browsers at a time
  for t,x in items: variant(t,x)
  with ThreadPoolExecutor(2) as p: list(p.map(lambda q:shoot(q[1][0],8950+q[0]),enumerate(items)))
if __name__=='__main__':
  x=.25*np.array([*c['tint_r'][:4],*c['tint_b'][:4]]); h=.012
  batch([('x0',x)]+[(f'j{i}',x+h*np.eye(8)[i]) for i in range(8)])
  d0=diff('x0'); print('start',fmt(d0)); J=np.array([(diff(f'j{i}')-d0).ravel()/h for i in range(8)]).T
  r=(REAL-d0).ravel(); ok=~np.isnan(r); J,r=J[ok],r[ok]; lam=60.   # damping: keeps the knots smooth where the photos have few pixels
  D=np.zeros((6,8)); 
  for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
  A=np.vstack([J,lam*D]); x1=x+np.linalg.lstsq(A,np.r_[r,-lam*D@x],rcond=None)[0]
  ch=variant('x1',x1); shoot('x1',8970); print('fit  ',fmt(diff('x1'))); print('REAL ',fmt(REAL)); print(np.round(x1,4).tolist())
  json.dump(ch,open(S+'xt/char_none.json','w'),indent=1)
