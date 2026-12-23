"""Black-and-white profiles (engine channel_model "bw") from the makers' data sheets.
log_exposure 0 = the metered grey, 1.0 (log H) above the ISO speed point (0.10 over base + fog): ISO 6 puts Hm at 0.8 / S, a meter's
grey at ~8 / S lux-seconds."""
import sys,json,numpy as np,cv2; sys.path[:0]=['/tmp/claude-0/s/761081755404/scratchpad/all','.']
import dsvg,trace,norm
S='/tmp/claude-0/s/761081755404/scratchpad/newfilms/'; ROOT='/home/user/finally-cool-film/'
W=np.arange(380,781,5.); LE=np.array(json.load(open(ROOT+'web/data/profiles/kodak_gold_200.json'))['data']['log_exposure'])
def vec(f,k,box,lx,ly):   # svg curve by its start point -> data units
  P=[p for p in dsvg.paths(f'{S}ds/{f}.svg') if len(p)>20 and (np.hypot(*(p[0]-k))<.6 or np.hypot(*(p[-1]-k))<.6)]; assert len(P)==1,(f,k,len(P)); p=P[0]; p=p[np.argsort(p[:,0],kind='stable')]
  x0,x1,y0,y1=box; return lx[0]+(p[:,0]-x0)/(x1-x0)*(lx[1]-lx[0]),ly[0]+(p[:,1]-y0)/(y1-y0)*(ly[1]-ly[0])
def ras_char(f,pick=0,nth=1):   # Ilford plots: 0.5 log per cell both ways, thick stroke; pick = density rank from below at the right end
  b,r,c=trace.grid(f); y1,y0,x0,x1=r[0],r[-1],c[0],c[-1]; px,py=(c[-1]-c[0])/(len(c)-1),(y0-y1)/(len(r)-1); m=cv2.morphologyEx(b.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
  X,Y=[],[]; prev=None
  for x in range(int(x0)+3,int(x1)-2):
    if min(abs(x-q) for q in c)<3: continue
    v=np.where(m[int(y1):int(y0)-1,x])[0]
    if not len(v): continue
    g=[q.mean()+y1 for q in np.split(v,np.where(np.diff(v)>1)[0]+1)]; g=[q for q in g]
    if prev is None: q=g[-1] if pick==0 else g[len(g)-1-min(pick,len(g)-1)]
    else: q=min(g,key=lambda z:abs(z-prev))
    if prev is not None and abs(q-prev)>6: continue
    X.append(x);Y.append(q);prev=q
  X=np.array(X);Y=np.array(Y); return (X-x0)/px*.5,(y0-Y)/py*.5
def ras_sens(f,wl,ty):     # wl: two (pixel,nm) ticks; ty: pixel row of sensitivity 1.0 and 0.5
  b,r,c=trace.grid(f); y1,y0,x0,x1=map(int,(r[0],r[-1],c[0],c[-1])); X,Y=[],[]
  for x in range(x0+4,x1-3):
    v=np.where(b[y1+4:y0-2,x])[0]
    if len(v): X.append(x); g=np.split(v,np.where(np.diff(v)>1)[0]+1)[0]; Y.append(g.mean()+y1+4)
  X=np.array(X,float);Y=np.array(Y); (a,la),(d,ld)=wl; l=la+(X-a)/(d-a)*(ld-la); return l,.5+(ty[1]-Y)/(ty[1]-ty[0])*.5
def planck(l,T): l=l*1e-9; return l**-5/(np.exp(.0143878/(l*T))-1)
def spectrogram(l,h,T): s=h-np.log10(planck(l,T)/planck(np.array([560.]),T)); return l,s
def build(id,name,char,sens,push=0.,ah='strong'):
  x,y=char; i=np.argsort(x); x,y=x[i],np.maximum.accumulate(y[i]); fog=y[:max(3,len(y)//40)].min(); d=y-fog
  sp=np.interp(.1,d+np.arange(len(d))*1e-9,x); g=x-(sp+1.0-push); c=np.interp(LE,g,d,left=0)
  k=(d[-1]-np.interp(g[-1]-.3,g,d))/.3; far=LE>g[-1]; c[far]=d[-1]+k*.8*(1-np.exp(-(LE[far]-g[-1])/.8))   # beyond the chart: its end slope, easing off (not data)
  n=np.maximum(np.gradient(c,LE),0)
  l,s=sens; i=np.argsort(l); l,s=l[i],s[i]; q=np.interp(W,l,s); q[W>l[-1]]=s[-1]-(W[W>l[-1]]-l[-1])*.06; q[W<l[0]]=s[0]-(l[0]-W[W<l[0]])*.06
  q=q-norm.level(q[:,None])[0]+.795   # the engine's grey (reflectance x D55) lands on log_exposure 0: the level of spektrafilm's colour profiles
  t=lambda a:[[float(round(v,5))] for v in a]
  J={'metadata':{'version':'finally-cool-film','license':'CC BY-SA 4.0','datasource':"Built from the maker's published data sheet (eval/bw/README.md); original data are property of the respective holders."},
   'info':{'stock':id,'name':name,'type':'negative','support':'film','stage':'filming','use':'still','antihalation':ah,'target_print':'kodak_portra_endura','channel_model':'bw','densitometer':'diffuse_visual','log_sensitivity_density_over_min':.1,'reference_illuminant':'D55','viewing_illuminant':'D50'},
   'data':{'wavelengths':W.tolist(),'log_sensitivity':t(q),'hanatos2025_adaptation_window_params':[430.,26.,900.,60.],'hanatos2025_adaptation_surface_params':None,'channel_density':t(np.ones(81)),'base_density':t(np.full(81,fog)),'midscale_neutral_density':None,'log_exposure':LE.tolist(),'density_curves':t(c),'development_time':[]}}
  json.dump(J,open(f'{S}{id}.json','w'),indent=1)
  gm=lambda a,b:(np.interp(b,LE,c)-np.interp(a,LE,c))/(b-a)
  print(f'{id:22s} fog {fog:.2f} D at 0 {np.interp(0,LE,c):.2f} gamma -.5..+.5 {gm(-.5,.5):.2f} CI-ish {gm(-1,.5):.2f} chart range {g[0]:.1f}..{g[-1]:.1f} max {d[-1]:.2f} | S 400,450,500,550,600,650,700:',np.round(np.interp([400,450,500,550,600,650,700],W,q)-q.max(),2)); return g,d,W,q
if __name__=='__main__':
  R={}
  tx=vec('trix-9',np.array([113.7,237.7]),(93.4,277.8,251,66.5),(-4,1),(0,4)); ts=vec('trix-8',np.array([95.,348.9]),(74.9,275.4,443.0,291.7),(250,750),(0,4))
  R['kodak_trix_400']=build('kodak_trix_400','Kodak Tri-X 400',tx,ts)
  R['kodak_tmax_100']=build('kodak_tmax_100','Kodak T-Max 100',vec('tmx-8',np.array([527.1,141.5]),(355.6,540.,241.5,57.),(-4,1),(0,4)),vec('tmx-8',np.array([134.9,517.4]),(74.6,275.1,650.,498.5),(250,750),(-1,2)))
  R['kodak_tmax_400']=build('kodak_tmax_400','Kodak T-Max 400',vec('tmy-8',np.array([243.7,141.0]),(83.9,268.3,241.,56.4),(-4,1),(0,4)),vec('tmy-7',np.array([405.7,515.]),(361.6,562.1,621.7,469.9),(250,750),(0,4)))
  T=2850
  R['ilford_hp5']=build('ilford_hp5','Ilford HP5 Plus',ras_char('hp5n-006'),spectrogram(*ras_sens('hp5n-002',((70,400),(358,650)),(72,129)),T))
  R['ilford_fp4']=build('ilford_fp4','Ilford FP4 Plus',ras_char('fp4-006'),spectrogram(*ras_sens('fp4-002',((66,400),(338,650)),(55,111)),T))
  R['ilford_delta_3200']=build('ilford_delta_3200','Ilford Delta 3200',ras_char('d3200-005',1),spectrogram(*ras_sens('d3200-001',((77,400),(382,650)),(65,128)),2856),push=float(np.log10(3.2)))
