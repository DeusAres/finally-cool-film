"""harman_phoenix_200.json: curves and sensitivities of the Harman sheet; the dyes are not published (assumed, see DYES)."""
import json,numpy as np,norm; from phx import *
G0=json.load(open(ROOT+'web/data/profiles/kodak_gold_200.json')); cd=np.array(G0['data']['channel_density'],float)
# DYES (assumed): the C-41 dyes of Gold's profile, whose mask hides the dyes' side absorptions, plus those absorptions as Phoenix has no
# mask: Gaussians (peak nm, sigma nm, share of the main peak): cyan 0.12 green / 0.10 blue, magenta 0.20 blue / 0.04 red.
g=lambda m,s:np.exp(-.5*((W-m)/s)**2)
cd[:,0]=np.where(np.isnan(cd[:,0]),np.nan,np.maximum(cd[:,0],0)+.12*1.37*g(545,45)+.10*1.37*g(430,45)); cd[:,1]=np.where(np.isnan(cd[:,1]),np.nan,np.maximum(cd[:,1],0)+.20*1.33*g(440,40)+.04*1.33*g(650,40)); cd[:,2]=np.maximum(cd[:,2],0)
# base (assumed shape through the sheet's three D-min: R .50 G .91 B .51): a broad green-absorbing (purple) dye on a grey .48
base=np.where(np.isnan(cd[:,0]),np.nan,.49+.43*g(545,32))
MP,MF=[655,545,450],[35,30,30]   # Status M bands, Gaussian approximations
w=np.array([np.nan_to_num(np.exp(-.5*((W-p)/(f/2.3548))**2)*~np.isnan(cd[:,0])) for p,f in zip(MP,MF)]); w/=w.sum(1,keepdims=True)
def integral(c): return -np.log10(w@np.nan_to_num(10**-(np.nan_to_num(cd)@c)))
X,Y=curves('phx1-002'); R,G,B=split(X,Y); C=np.array([R,G,B]).T
sm=lambda v:np.maximum.accumulate(np.convolve(np.pad(v,12,'edge'),np.ones(25)/25,'valid'))
C=np.array([sm(c) for c in C.T]).T; C-=C[0]
# integral (Status M) -> dye amounts, by Newton steps
A=C.copy()
J=np.array([integral(np.eye(3)[k]*.5)/.5 for k in range(3)]).T
for _ in range(8): A=np.maximum(A+(C-np.array([integral(a) for a in A]))@np.linalg.inv(J).T,0)
A=np.maximum.accumulate(A,0)
# speed: ISO 5800's mean of G and the slower of R / B at 0.15 over D-min: Hm = sqrt(2)/S; the metered grey is 8/S (as bw.py): +0.753
sp=[np.interp(.15,C[:,k]+np.arange(len(X))*1e-9,X) for k in range(3)]; hm=(sp[1]+max(sp[0],sp[2]))/2; x=X-(hm+np.log10(8/2**.5))
LEc=np.stack([np.interp(LE,x,A[:,k],left=0) for k in range(3)],1)
far=LE>x[-1]
for k in range(3):
  s=(A[-1,k]-np.interp(x[-1]-.3,x,A[:,k]))/.3; LEc[far,k]=A[-1,k]+max(s,0)*.5*(1-np.exp(-(LE[far]-x[-1])/.5))
S3=[]
for n,(a,b) in zip('BGR',spect('phx1-000')):
  if n=='G': k=a<533; a=np.r_[a[k],540,548,552,560,572,580,590]; b=np.r_[b[k],3.3,4.0,3.7,1.65,1.05,.55,.08]
  s=b-np.log10(planck(a,2856)/planck(560.,2856)); q=np.interp(W,a,s); q[W>a[-1]]=s[-1]-(W[W>a[-1]]-a[-1])*.06; q[W<a[0]]=s[0]-(a[0]-W[W<a[0]])*.06; S3.insert(0,q)
S3=np.array(S3).T; lv=norm.level(S3); print('layer levels in daylight R G B',lv.round(2)); S3=S3-lv+np.array([.795]*3)
J1=json.loads(json.dumps(G0)); J1['metadata']={'version':'finally-cool-film','license':'CC BY-SA 4.0','datasource':"Curves and spectral sensitivity from HARMAN Phoenix 200 Technical Information (Sep 2024); dyes assumed from spektrafilm's C-41 profile (eval/newfilms/README.md); original data are property of the respective holders."}
J1['info'].update(stock='harman_phoenix_200',name='Harman Phoenix 200',antihalation='none')
t=lambda a:[[None if np.isnan(v) else float(round(v,5)) for v in r] for r in a]
D1=J1['data']; D1.update(log_sensitivity=t(S3),channel_density=t(cd),base_density=[None if np.isnan(v) else float(round(v,5)) for v in base],density_curves=t(LEc),midscale_neutral_density=None,hanatos2025_adaptation_surface_params=None,hanatos2025_adaptation_window_params=[416.,26.,606.,58.])   # window: the mean of spektrafilm's colour stocks
for k in('density_curves_layers','density_curves_model'): D1.pop(k,None)
json.dump(J1,open(S+'harman_phoenix_200.json','w'),indent=1)
i=lambda v:np.array([np.interp(v,LE,LEc[:,k]) for k in range(3)]).round(2)
print('grey at',round(hm+.753,2),'on the chart; dyes at -1.5,-.75,0,.75,1.5:',*[i(v) for v in(-1.5,-.75,0,.75,1.5)])
