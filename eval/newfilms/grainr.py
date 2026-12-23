import cv2,numpy as np,json,os
G='/tmp/claude-0/s/761081755404/scratchpad/nf/gr/'; import sys; sys.path.insert(0,'/home/user/finally-cool-film/eval/frontier_cp'); from labd50 import enc2lab
F='kodak_gold_200 harman_phoenix_200 lomochrome_92_sunkissed kodak_trix_400 kodak_tmax_100 kodak_tmax_400 ilford_hp5 ilford_fp4 ilford_delta_3200'.split(); Z=[(18,28),(28,42),(42,55),(55,68),(68,80),(80,90)]
T=json.load(open('/tmp/claude-0/s/761081755404/scratchpad/newfilms/graintgt.json')); M=dict(kodak_trix_400='Tri-X',ilford_hp5='HP5plus',ilford_fp4='FP4plus',ilford_delta_3200='Delta-3200',kodak_tmax_100='Ektapan-100',kodak_tmax_400='Ektapan-400')
def pts(p):
  i=cv2.imread(p)[:,:,::-1]; h,w=i.shape[:2]; o=[]
  for k in range(8):
    b=enc2lab(i[40:h//2-40,k*w//8+25:(k+1)*w//8-25].reshape(-1,3).astype(float))[:,0].reshape(h//2-80,-1); n=(36000/max(h,w))/23.4; b=cv2.resize(b,None,fx=n,fy=n,interpolation=cv2.INTER_AREA); o.append((b.mean(),(b-cv2.GaussianBlur(b,(0,0),6)).std()))
  return np.array(o)
R={}
for s in('none','frontier'):
  g=pts(f'{G}{s}_{F[0]}.png'); g=g[np.argsort(g[:,0])]
  for f in F:
    p=f'{G}{s}_{f}.png'
    if not os.path.exists(p): continue
    q=pts(p); k=(q[:,0]>15)&(q[:,0]<88); r=q[k,1]/np.interp(q[k,0],g[:,0],g[:,1]); R.setdefault(f,[]).append(r.mean()); print(f'{s:9s}{f:26s} L',q[:,0].round(0),'std',q[:,1].round(2),'ratio %.2f'%r.mean())
for f,v in R.items(): v=float(np.mean(v)); print(f,'measured %.2f'%v,'grain ->',round(T.get(M.get(f),1.)/v,2))
