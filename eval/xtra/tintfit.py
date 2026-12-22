"""Tints of the seven stocks on photos (app renders): the negative's (Nessuno) and the labs' (Frontier + Noritsu), stock - Gold on near-neutral
pixels against real lab scans (meas.py). Variants are extra stocks in a copy of web/. tintfit.py jac | solve | check"""
import sys,os,json,shutil,subprocess,re,time,numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'/tmp/claude-0/s/761081755404/scratchpad/all'); import meas as M; from meas import S,ROOT,CP,FIT,HELD,SC
W=ROOT+'web'; PH={'sea':'samples/indigo/IDG_20261011_135459_749','rock':'samples/indigo/IDG_20261011_134131_210','o2720':'samples/olympus/P5282720.dng','o2761':'samples/olympus/P5282761.dng','dusk':'samples/indigo/IDG_20261022_182651_466','oct8':'samples/indigo/IDG_20261008_160856_907','g1016':'samples/indigo/IDG_20261016_100312_440','user':S+'xt/user/IDG_20261129_131659_247.DNG'}
H=.02
def current():
  js="import {filmCharacter as f} from '%s/lib/films.js'; console.log(JSON.stringify(Object.fromEntries(%s.map(i=>[i,f(i)]))))"%(W,json.dumps(list(CP)))
  c=json.loads(subprocess.run(['node','--input-type=module','-e',js],capture_output=True,text=True,check=True).stdout)
  c['fujifilm_c200']=json.load(open(S+'fit/n_c2/char_fujifilm_c200.json')); c['fujifilm_pro_400h']=json.load(open(S+'all/f4/char_fujifilm_pro_400h.json')); return c   # on the new curves
ends=lambda t:[float(t[0]),*map(float,t),float(t[2])]
pk=lambda c:np.array([*c['tint_r'][1:4],*c['tint_b'][1:4]])
def full(c,n,l):
  n,l=np.asarray(n),np.asarray(l); return dict(contrast=c['contrast'],shadow_contrast=c['shadow_contrast'],matrix=c['matrix'],tint_r=ends(n[:3]),tint_b=ends(n[3:]),lab=dict(tint_r=ends((l-n)[:3]),tint_b=ends((l-n)[3:])))
def site(d,V):   # V: {variant id: character}
  shutil.rmtree(d,ignore_errors=True); os.makedirs(d+'/lib'); os.makedirs(d+'/data/profiles')
  for a,b in((W,d),(W+'/lib',d+'/lib'),(W+'/data',d+'/data')):
    for f in os.listdir(a):
      if not os.path.lexists(b+'/'+f) and f!='films.js': os.symlink(a+'/'+f,b+'/'+f)
  for f in os.listdir(W+'/data/profiles'): os.symlink(f'{W}/data/profiles/{f}',f'{d}/data/profiles/{f}')
  s=open(W+'/lib/films.js').read(); L=re.findall(r"\n  \{ id: '([^']+)'[^\n]*",s); row={m.group(1):m.group(0) for m in re.finditer(r"\n  \{ id: '([^']+)'[^\n]*",s)}
  add=''.join(row[v.split('--')[0]].replace("id: '"+v.split('--')[0],"id: '"+v) for v in V); i=s.index('\n];',s.index('export const FILMS')); s=s[:i]+add+s[i:]
  k='const FILM_CHARACTER = {'; s=s.replace(k,k+''.join('\n  %s: %s,'%(json.dumps(v),json.dumps(c)) for v,c in V.items())); open(d+'/lib/films.js','w').write(s)
  for v in V: os.symlink(f'{W}/data/profiles/{v.split("--")[0]}.json',f'{d}/data/profiles/{v}.json')
def shoot(d,out,films,photos,port,workers=2):
  p=subprocess.Popen([sys.executable,'-m','http.server','-d',d,'--bind','127.0.0.1',str(port)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
  def one(n):
    o=f'{out}/{n}'; os.makedirs(o,exist_ok=True); t=time.time(); r=subprocess.run(['node',S+'multi.cjs',f'http://127.0.0.1:{port}/index.html?preview=600',PH[n],o,','.join(films),','.join(SC)],cwd=ROOT,capture_output=True,text=True)
    print(n,r.stdout.strip()[:3],r.stderr[:200],round(time.time()-t),'s',flush=True)
  try:
    with ThreadPoolExecutor(workers) as q: list(q.map(one,photos))
  finally: p.terminate()
def start():
  c=current(); return c,{s:(.35*pk(c[s]),pk(c[s])) for s in CP}
def variants():
  c,x=start(); V={}
  for s in CP:
    n,l=x[s]
    for i in range(7): e=H*np.eye(7)[i][:6]; V[f'{s}--{i}']=full(c[s],n+e,l+e)     # --6: the start itself
  return V
def meas(out,v,photos,sc): return M.measure(out,v,photos,[sc])[sc]
if __name__=='__main__':
  a=sys.argv[1]
  if a=='jac': V=variants(); site(S+'all/wj',V); shoot(S+'all/wj',S+'all/jac',list(V),sys.argv[2].split(','),9110+int(sys.argv[3]),int(sys.argv[4]))
  if a in('solve','check'):
    c,x=start(); D=np.array([[-1,1,0,0,0,0],[0,-1,1,0,0,0],[0,0,0,-1,1,0],[0,0,0,0,-1,1]],float); new={}
    if a=='solve':
      for s in CP:
        T=M.target(s); o=[]
        for scs,x0,lam in((['none'],x[s][0],60.),(['frontier','noritsu'],x[s][1],40.)):
          f=lambda i:np.concatenate([meas(S+'all/jac',f'{s}--{i}',FIT,q).ravel() for q in scs]); b=f(6); J=np.array([(f(i)-b)/H for i in range(6)]).T
          r=np.concatenate([T[q].ravel() for q in scs])-b; ok=~np.isnan(r); y=x0+np.linalg.lstsq(np.vstack([J[ok],lam*D]),np.r_[r[ok],-lam*D@x0],rcond=None)[0]
          print(s,scs[0],'start rms %.1f'%np.sqrt(np.mean(r[ok]**2)),'predicted %.1f'%np.sqrt(np.mean((r-J@(y-x0))[ok]**2)),np.round(x0,3),'->',np.round(y,3)); o.append(y)
        new[s+'--n']=full(c[s],*o)
      json.dump(new,open(S+'all/fit1.json','w'),indent=1)
