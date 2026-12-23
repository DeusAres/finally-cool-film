"""LomoChrome Color '92 Sun-kissed's character on Gold's profile: Sun-kissed - Kodacolor 100 on Adam Insights' chart (a screen with the
primaries), Kodacolor 100 standing for Gold 200 (assumed). fits contrast + matrix."""
import os,sys,json,subprocess,numpy as np; sys.path[:0]=['/home/user/finally-cool-film/eval/character','.']
import fit_cp as F; from labd50 import dec,lin2lab,SRGB,BT2020
T=json.load(open('lomo_patches.json')); K='R G B C M Y W sky skin orange leaf'.split(); NAT=4; RGB=dict(R=(255,0,0),G=(0,255,0),B=(0,0,255),C=(0,160,228),M=(230,0,126),Y=(255,236,0),W=(255,255,255),K=(0,0,0),sky=(150,185,225),skin=(225,175,145),orange=(200,110,50),leaf=(95,120,60))
im=np.zeros((400,600,3)); im[:]=.002; M=np.linalg.inv(BT2020)@SRGB; cen={}
ly=[('R',60,60,200,140),('G',200,60,340,140),('B',340,60,480,140),('C',60,140,170,220),('M',170,140,280,220),('Y',280,140,390,220),('K',390,140,440,220),('W',440,140,480,220),('W',60,220,480,250),('sky',60,270,160,350),('skin',160,270,260,350),('orange',260,270,360,350),('leaf',360,270,460,350)]
for n,x0,y0,x1,y1 in ly: im[y0:y1,x0:x1]=np.maximum(M@dec(np.array(RGB[n])/255.),0)*.55+.002; cen[n]=((x0+x1)//2,(y0+y1)//2)
np.save(F.WORK+'/lomo.npy',im.astype(np.float32))
def ren(ch,sc,ev=0.):
  t=f'l{sc}{abs(hash(json.dumps(ch)+str(ev)))}'; pj=f'{F.WORK}/p_{t}.json'; o=f'{F.WORK}/r_{t}.png'; json.dump(F.params('kodak_gold_200',sc,ch),open(pj,'w'))
  r=subprocess.run([F.ROOT+'/engine/target/release/sf-eval','image','--params',pj,'--in',F.WORK+'/lomo.npy','--out',o,'--output-space','bt2020','--data',F.data_dir('kodak_gold_200'),'--under','0','--gains',','.join([str(2**ev)]*3)],env=dict(os.environ,LD_LIBRARY_PATH=F.sim.openblas()),capture_output=True,text=True)
  if r.returncode: sys.exit(r.stderr)
  l=F.sim.png_lin(o); return lin2lab(np.array([l[y-4:y+5,x-4:x+5].reshape(-1,3).mean(0) for x,y in (cen[k] for k in K)]))
SC=('Frontier','Noritsu'); F.data_dir('kodak_gold_200')
def ch(x): return dict(contrast=float(x[0]),shadow_contrast=0.,matrix=[[float(x[1+2*c]),float(x[2+2*c]),float(-x[1+2*c]-x[2+2*c])] for c in range(3)])
def f(x): return np.mean(list(F.pool.map(lambda s:ren(ch(x),s),SC)),0)
if __name__=='__main__':
  # NAT, colours of real scenes: Gold's hue with the chart's mean chroma ratio (Sun-kissed / Kodacolor 0.71), as ~20 real photos show it (muted, blue
  # skies, warm browns); the screen's primaries alone turned skies teal and orange hair crimson
  g=f(np.zeros(7)); m=len(K)-NAT; ko=np.array([T['koda'][k] for k in K[:m]]); lo=np.array([T['lomo'][k] for k in K[:m]]); q=[i for i in range(6)]
  cr=float(np.mean(np.hypot(*lo[q,1:].T)/np.hypot(*ko[q,1:].T))); print('chroma ratio',round(cr,2)); D=np.zeros_like(g); D[:m]=lo-ko; D[m:,1:]=(cr-1)*g[m:,1:]; x=np.zeros(7)
  w=np.array([.5]*6+[2.]+[3.]*NAT)[:,None]; lam=12.
  def res(x): d=(f(x)-g-D)*w; d[:,0]*=.3; return np.r_[d.ravel(),lam*x[1:]*1.]
  for it in range(5):
    r=res(x); J=np.array([(res(x+.03*e)-r)/.03 for e in np.eye(7)[1:]]).T; s=np.linalg.solve(J.T@J+1.*np.eye(6),-J.T@r); s*=min(1,.35/np.abs(s).max()); x[1:]+=s; print(it,round(float(np.sqrt(np.mean(r[:3*len(K)]**2))),1),x.round(2),flush=True)
  o=f(x); print('want / ours (a* b*)\n',np.c_[(g+D),o].round(0)); json.dump(ch(np.round(x,3)),open(F.WORK+'/lomo_char.json','w')); print(ch(np.round(x,3)))
