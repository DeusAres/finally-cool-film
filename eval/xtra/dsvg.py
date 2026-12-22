import re,numpy as np
def paths(f):
  out=[]
  for m in re.finditer(r'<path[^>]*>',open(f).read()):
    t=m.group(); d=re.search(r' d="([^"]*)"',t)
    if not d or 'stroke="' not in t and 'stroke:' not in t: 
      if 'stroke' not in t: continue
    q=re.search(r'matrix\(([^)]*)\)',t); tr=[float(x) for x in q.group(1).split(',')] if q else [1,0,0,1,0,0]
    A=np.array([[tr[0],tr[1]],[tr[2],tr[3]]]); o=np.array(tr[4:]); cur=None
    for c,a in re.findall(r'([MLCZHV])([^MLCZHV]*)',d.group(1)):
      n=np.array([float(x) for x in re.findall(r'-?\d+\.?\d*',a)]); 
      if c=='M': cur=[n[:2]]; out.append(cur)
      elif c=='L': cur.append(n[:2])
      elif c=='H': cur.append(np.array([n[0],cur[-1][1]]))
      elif c=='V': cur.append(np.array([cur[-1][0],n[0]]))
      elif c=='C':
        n=n.reshape(-1,2); p=cur[-1]
        for u in np.linspace(0,1,20)[1:]: cur.append((1-u)**3*p+3*u*(1-u)**2*n[0]+3*u*u*(1-u)*n[1]+u**3*n[2])
    if out and cur is not None:
      k=[i for i,s in enumerate(out) if isinstance(s,list)]
      for i in k: out[i]=np.array(out[i])@A+o
  return out
if __name__=='__main__':
  for f,box in(('p160-4',(35,75,290,300)),('p400-4',(35,75,290,300)),('p800-4',(20,55,290,300)),('ektar-4',(35,75,290,330)),('umax-4',(35,75,290,330)),('gold-4',(20,40,290,310)),('h400-8',(20,60,290,290))):
    P=[p for p in paths(f+'.svg') if len(p)>1 and p[:,0].min()>box[0] and p[:,0].max()<box[2] and p[:,1].min()>box[1] and p[:,1].max()<box[3]]
    print(f,len(P))
    for p in P:
      w,h=np.ptp(p,0)
      if w>60 or h>60: print('  n%d x %.1f-%.1f y %.1f-%.1f  start %s end %s'%(len(p),p[:,0].min(),p[:,0].max(),p[:,1].min(),p[:,1].max(),p[0].round(1),p[-1].round(1)))
