"""SG patches on the CP black-and-white chart frames: linear mean, L*, and the grain's L* std (high-pass) at ~13 um and at 36 mm / 1564 px."""
import cv2,numpy as np,json,glob,os,sys
D='/tmp/claude-0/s/761081755404/scratchpad/cp/bw/'
A1,N1,A10,N10=map(np.array,([433.,412.],[2309.,406.],[422.,1710.],[2320.,1720.]))
N=[f"{'ABCDEFGHIJKLMN'[c]}{r+1}" for c in range(14) for r in range(10)]
def xy(c,r): u,v=c/13,r/9; return (1-u)*(1-v)*A1+u*(1-v)*N1+(1-u)*v*A10+u*v*N10
Pt=[xy(c,r) for c in range(14) for r in range(10)]
dec=lambda e:np.where(e<=.04045,e/12.92,((e+.055)/1.055)**2.4)
Ls=lambda y:np.where(y>216/24389,116*np.cbrt(y)-16,y*24389/27)
sm=lambda i:cv2.GaussianBlur(cv2.resize(i,None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA),(0,0),1.5)
def g(i): x=cv2.Sobel(i,5,1,0);y=cv2.Sobel(i,5,0,1); return np.sqrt(x*x+y*y)
if __name__=='__main__':
  ref=g(sm(cv2.imread(D+'HP5plus-plus0EV-Frontier.jpg',0).astype(np.float32)/255)); O={}
  for f in sorted(glob.glob(D+'*EV-*.jpg')):
    im=cv2.imread(f)[:,:,::-1].astype(np.float32)/255; y=im@np.array([.2126,.7152,.0722],np.float32); lin=dec(im.astype(float))@[.2126,.7152,.0722]
    q=g(sm(y)); W=np.eye(2,3,dtype=np.float32); cc,W=cv2.findTransformECC(ref/ref.max(),q/q.max(),W,cv2.MOTION_AFFINE,(3,200,1e-6),None,5); W[:,2]*=4
    L=[];S1=[];C=[]
    for p in Pt:
      X,Y=(W@np.r_[p,1]).round().astype(int); s=np.s_[Y-36:Y+36,X-36:X+36]; L.append(float(Ls(lin[s].mean()))); C.append(im[s].reshape(-1,3).mean(0).tolist())
      z=Ls(lin[s]); z=cv2.resize(z,(40,40),interpolation=cv2.INTER_AREA); S1.append(float((z-cv2.GaussianBlur(z,(0,0),6)).std()))   # 1.8 px -> 23.4 um at 36 mm / 2777 px = 13 um
    O[os.path.basename(f)[:-4]]=dict(cc=float(cc),L=L,grain=S1,rgb=C)
  json.dump(O,open('bwreal.json','w'))
