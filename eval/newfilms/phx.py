"""Harman Phoenix 200 from its data sheet (Sep 2024): curves p. 3, wedge spectrogram to 2856 K p. 2 (its axis read as log10)."""
import sys,json,numpy as np,cv2; sys.path.insert(0,'.'); from bw import W,LE,planck,ROOT,S
D=S+'ds/im/'
def curves(f):
  b=cv2.imread(D+f+'.png',0); x0,x1,y0,y1=33.5,702.5,451.5,35.5   # x 0..3 log E, y 0..4
  m=(b<60).astype(np.uint8); X=[];Y=[]
  for x in range(37,700):
    if min(abs(x-c) for c in(33.5,144.5,256.5,367.5,479.5,590.5,702.5))<3: continue
    v=np.where(m[30:455,x])[0]+30
    if not len(v): continue
    g=[q.mean() for q in np.split(v,np.where(np.diff(v)>1)[0]+1) if len(q)>=2 and len(q)<14]; X.append((x-x0)/(x1-x0)*3); Y.append([(y0-q)/(y0-y1)*4 for q in g])
  return np.array(X),Y
def split(X,Y):   # top = green, middle = blue, bottom = red (labels at the right end); they touch at the toe
  G,B,R=[],[],[]
  for x,y in zip(X,Y):
    y=sorted(y,reverse=True); G.append(y[0]); 
    r=y[1:] or [np.nan]; B.append(r[0]); R.append(r[-1])
  return np.array(R),np.array(G),np.array(B)
def spect(f):   # three curves by colour of the label: traced from their feet, slope-following
  b=cv2.imread(D+f+'.png',0); m=(b<70).astype(np.uint8); nm=lambda x:300+(x-33.5)/669*500; h=lambda y:(451.5-y)/416*5
  out=[]
  for a,z in((362,518),(452,598),(552,758)):
    xs=np.arange(int(33.5+(a-300)/500*669)+1,int(33.5+(z-300)/500*669)); y=451.; X=[];Y=[]; sl=-2.
    for x in xs:
      v=np.where(m[30:458,x])[0]+30
      if min(abs(x-(33.5+66.9*k)) for k in range(11))<2.5: y+=sl; continue
      g=[q for q in np.split(v,np.where(np.diff(v)>1)[0]+1) if len(q)]
      if not g: y+=sl; continue
      c=[(max(q[0]-(y+sl),(y+sl)-q[-1],0),q) for q in g if q[-1]-q[0]>=1] or [(0,g[0])]
      e,q=min(c,key=lambda t:t[0])
      p=q.mean() if len(q)<9 else np.clip(y+sl,q[0]+1.5,q[-1]-1.5)
      if e>25: y+=sl; continue
      sl=.6*sl+.4*np.clip(p-y,-25,25); y=p; X.append(nm(x)); Y.append(h(p))
    out.append((np.array(X),np.array(Y)))
  return out
if __name__=='__main__':
  for n,(x,y) in zip('BGR',spect('phx1-000')): print(n,[(int(k),round(float(np.interp(k,x,y)),2)) for k in range(int(x[0])+5,int(x[-1]),15)])
