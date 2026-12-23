"""The light on the real chart (sim.py LIGHTS; README.md, "The chart's light", "The Fujis' light"): an EV field over the SG, a veil of glare and the
grey card's own exposure, fitted by Gauss-Newton on the greys of one frame per stock, the operator's keys free. The colours are only reported: they are the test.
  CP_REAL=real_kodak.json SG_REF=ColorCheckerSG_After_Nov2014.txt CHAR_WORK=scratch EV=0EV python3 -I light.py Noritsu Gold fit
  ... light.py Noritsu Portra160,Ektar '[-0.09,0.056,0.058,0,-0.67,-0.21,0]'      a given light (zeros: the even one); ~50 s for one stock's fit (ITERS, 2: Gauss-Newton steps)
The light: v, u, v^2 (EV), veil at the middle and per v (% scene linear), the card's EV, its veil."""
import sys, os, json, subprocess, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.environ['SIM_LIGHT'] = '0'   # the field is put on here
import dark as D
from concurrent.futures import ThreadPoolExecutor
from de00 import de00
F=D.F; sc=sys.argv[1]; EV=os.environ.get('EV','0EV'); inv={v:k for k,v in D.CHARTS.items()}; ids=[inv[s] for s in sys.argv[2].split(',')]
sm=F.small.astype(np.float32); H,Wd=sm.shape[:2]; P=np.array(F.PTS[:len(F._ref)])/F.DS; K=np.array(F.PTS[len(F._ref):])/F.DS; n=len(P)
x0,y0=P.min(0); x1,y1=P.max(0); yy,xx=np.mgrid[:H,:Wd]; u=np.clip((xx-x0)/(x1-x0)*2-1,-1.3,1.3); v=np.clip((yy-y0)/(y1-y0)*2-1,-1.3,1.3)
km=np.zeros((H,Wd),bool); a=K.min(0)-12; b=K.max(0)+12; km[int(a[1]):int(b[1]),int(a[0]):int(b[0])]=True
def scene(x,t):
    ev=x[0]*v+x[1]*u+x[2]*v*v; fl=.01*np.maximum(x[3]+x[4]*v,0); s=sm*(2**np.where(km,x[5],ev))[...,None]+np.where(km,.01*max(x[6],0),fl)[...,None]; f=f'{F.WORK}/s_{t}.npy'; np.save(f,s.astype(np.float32)); return f
ch={s:D.character(s,sc) for s in ids}; real={s:F.real_lab(D.CHARTS[s],sc,EV) for s in ids}
for s in ids: F.data_dir(s)
LIB=F.sim.openblas()
def ren(s,k,sf,t):
    q=F.params(s,sc,ch[s]); fr=q['scanner']['frontier']; fr['density']=float(k[0]); fr['cmy']=[float(c) for c in k[1:]]; pj=f'{F.WORK}/lp_{s}_{t}.json'; o=f'{F.WORK}/lr_{s}_{t}.png'; json.dump(q,open(pj,'w'))
    r=subprocess.run([f'{F.ROOT}/engine/target/release/sf-eval','image','--params',pj,'--in',sf,'--out',o,'--output-space','bt2020','--data',F.data_dir(s),'--under','0','--gains',','.join([str(2**F.EVS[EV])]*3)],env=dict(os.environ,LD_LIBRARY_PATH=LIB),capture_output=True,text=True)
    if r.returncode: raise SystemExit(r.stderr)
    l=F.sim.png_lin(o); m=lambda p:l[p[1]//2-3:p[1]//2+4,p[0]//2-3:p[0]//2+4].reshape(-1,3).mean(0); return F.lin2lab(np.array([m(p) for p in F.PTS]))
R=F._ref; C=np.hypot(R[:,1],R[:,2])
def rep(L,t):
    E=np.array([de00(real[s][:n],L[s][:n]) for s in ids]); rl=np.array([real[s][:n] for s in ids]).mean(0)
    print(t,'per stock col',[round(E[i,C>8].mean(),2) for i in range(len(ids))],'| col %.2f grey %.2f dark %.2f'%(E[:,C>8].mean(),E[:,C<5].mean(),E[:,(C>8)&(rl[:,0]<42)].mean()),flush=True); return E
def solve(x,fit,iters,k=None):
    k=k or {s:np.zeros(4) for s in ids}
    with ThreadPoolExecutor(4) as ex:
        for it in range(iters+1):
            f0=scene(x,'b'); L=dict(zip(ids,ex.map(lambda s:ren(s,k[s],f0,'b'),ids)))
            if it==iters: return x,k,L
            jobs=[(s,j) for s in ids for j in range(4)]; G=dict(zip(jobs,ex.map(lambda a:(ren(a[0],k[a[0]]+np.eye(4)[a[1]]*.06,f0,f'k{a[1]}')-L[a[0]])/.06,jobs)))
            m=F.NEUT; w=np.array([1,.7,.7]); ns=len(ids); nx=7 if fit else 0; A=[];r=[]
            if fit:
                h=np.array([.1,.1,.1,.3,.3,.1,.3]); fs=[scene(x+np.eye(7)[j]*h,f'x{j}') for j in range(7)]; jb=[(s,j) for s in ids for j in range(7)]; X=dict(zip(jb,ex.map(lambda a:(ren(a[0],k[a[0]],fs[a[1]],f'x{a[1]}')-L[a[0]])/h[a[1]],jb)))
            for i,s in enumerate(ids):
                kd=m.copy(); B=np.zeros((m.sum()*3,4*ns+nx)); g=(real[s]-L[s])[m]*w
                for j in range(4): B[:,4*i+j]=(G[s,j][m]*w).ravel()
                for j in range(nx): B[:,4*ns+j]=(X[s,j][m]*w).ravel()
                A.append(B); r.append(g.ravel())
            A=np.vstack(A); r=np.concatenate(r); W=np.concatenate([np.repeat(np.where((real[s][m][:,0]>92)|(real[s][m][:,0]<9),.3,1.),3) for s in ids])/np.sqrt(1+(r/4)**2); d=np.linalg.lstsq(A*W[:,None],r*W,rcond=None)[0]
            for i,s in enumerate(ids): k[s]=k[s]+np.clip(d[4*i:4*i+4],-.6,.6)
            if fit: x=x+np.clip(d[4*ns:],-1,1); print(it,x.round(3).tolist(),flush=True)
if __name__=='__main__':
    z=np.zeros(7)
    if sys.argv[3]=='fit': _,k,L=solve(z,False,3); rep(L,'flat'); x,k,L=solve(z,True,int(os.environ.get('ITERS',2)),k); rep(L,'fit')
    else: _,_,L=solve(np.array(json.loads(sys.argv[3])),False,3); E=rep(L,'given'); 
    np.save(f'{F.WORK}/L_{sc}.npy',np.array([[L[s],real[s]] for s in ids]))
