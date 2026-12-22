import numpy as np
from PIL import Image
k=600/110
def c200():
  a=np.asarray(Image.open('ds/c2h-6.pgm')).astype(float)<128
  x0,x1,y0,y1=[int(v*k) for v in(120,432,174,450)]; s=a[y0:y1,x0:x1]
  cols=np.where(s.mean(0)>.75)[0]; rows=np.where(s.mean(1)>.75)[0]
  g=lambda v:[int(np.mean(q)) for q in np.split(v,np.where(np.diff(v)>3)[0]+1)]
  C,R=g(cols),g(rows); L,Rr,T,B=C[0],C[-1],R[0],R[-1]
  fx=lambda x:-4+(x-L)/(Rr-L)*4.5; fy=lambda y:(B-y)/(B-T)*4
  s=s.copy(); clean=[]
  out=[]
  for d0 in(.137,.42,.73):     # red, green, blue: start on the flat toe, follow the stroke
    x=int(L+(.55)/4.5*(Rr-L)); y=B-d0/4*(B-T); v=0; P=[]
    while x<Rr-3:
      yy=max(0,int(y+v)-14); w=np.where(s[yy:yy+29,x])[0]; r=[q for q in np.split(w,np.where(np.diff(w)>1)[0]+1) if len(q)]
      on=any(abs(x-c)<5 for c in C)
      if r and not on:
        c=[(abs(np.mean(q)-14),np.mean(q)-14,len(q)) for q in r if 4<=len(q)<=16]
        if c:
          m=min(c); ny=int(y+v)+m[1]
          near=any(abs(ny-q)<9 for q in R)
          if m[0]<8 and not(near and abs(v)<.02 and m[2]<6): 
            v=.97*v+.03*(ny-y); y=ny; P.append((fx(x),fy(ny)))
          else: y+=v
        else: y+=v
      else: y+=v
      x+=1
    P=np.array(P); X=np.arange(P[0,0],P[-1,0],.05); Y=np.array([np.median(P[abs(P[:,0]-q)<.04,1]) if (abs(P[:,0]-q)<.04).any() else np.nan for q in X]); ok=~np.isnan(Y)
    out.append((X[ok],np.maximum.accumulate(Y[ok])))
  return out
if __name__=='__main__':
  for x,y in c200(): print(round(x[0],2),round(x[-1],2),np.interp([-3.4,-3,-2.6,-2.2,-1.8,-1.4,-1,-.6,-.2,.2],x,y).round(2))
