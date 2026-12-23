import cv2,numpy as np,json,sys; sys.path.insert(0,'/home/user/finally-cool-film/eval/frontier_cp'); from bwreal import *; from sgref import REF
D2='/tmp/claude-0/s/761081755404/scratchpad/cp/charts/'
A=[np.array(p,float) for p in([323,622],[1308,610],[325,1297],[1313,1290])]
def q(c,r): u,v=c/13,r/9; return (1-u)*(1-v)*A[0]+u*(1-v)*A[1]+(1-u)*v*A[2]+u*v*A[3]
P2=[q(c,r) for c in range(14) for r in range(10)]; R=np.array([REF[n] for n in N]); ne=np.hypot(R[:,1],R[:,2])<4; l=R[ne,0]; bins=[(5,12),(15,28),(28,36),(36,45),(45,55),(55,65),(65,75),(75,85),(85,92),(92,99)]
ref=None;O={}
for m in('Frontier','Noritsu'):
  for e in('minus1','0','plus1'):
    im=cv2.imread(D2+f'Gold-{e}EV-{m}.png')[:,:,::-1].astype(np.float32)/255; y=im@np.array([.2126,.7152,.0722],np.float32); lin=dec(im.astype(float))@[.2126,.7152,.0722]
    if ref is None and m=='Frontier': ref=g(sm(cv2.imread(D2+'Gold-0EV-Frontier.png',0).astype(np.float32)/255))
    t=g(sm(y)); h,w=[max(a,b) for a,b in zip(t.shape,ref.shape)]; pad=lambda x:np.pad(x,((0,h-x.shape[0]),(0,w-x.shape[1])))
    W=np.eye(2,3,dtype=np.float32); cc,W=cv2.findTransformECC(pad(ref),pad(t),W,cv2.MOTION_AFFINE,(3,200,1e-6),None,5); W[:,2]*=4; L=[];G=[]
    k=36000/max(im.shape)   # um per px
    for p in P2:
      X,Y=(W@np.r_[p,1]).round().astype(int); s=np.s_[Y-22:Y+22,X-22:X+22]; z=Ls(lin[s]); L.append(float(Ls(lin[s].mean()))); n=int(round(44*k/23.4)); z=cv2.resize(z,(n,n),interpolation=cv2.INTER_AREA); G.append(float((z-cv2.GaussianBlur(z,(0,0),6)).std()))
    O[f'Gold-{e}EV-{m}']=dict(L=L,grain=G); L=np.array(L)[ne];G=np.array(G)[ne]; print(f'Gold {e:6s} {m} cc {cc:.2f} um/px {k:.1f}',*[f'{L[(l>=a)&(l<b)].mean():4.0f}' for a,b in bins],'| grain',*[f'{G[(l>=a)&(l<b)].mean():4.1f}' for a,b in bins])
json.dump(O,open('goldreal.json','w'))
