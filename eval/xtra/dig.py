import re,json,sys,numpy as np
def paths(f):
  out=[]
  for m in re.finditer(r'<path[^>]*>',open(f).read()):
    t=m.group()
    if 'stroke-width="1"' not in t: continue
    tr=[float(x) for x in re.search(r'matrix\(([^)]*)\)',t).group(1).split(',')]
    sub=[];cur=None
    for c,a in re.findall(r'([MLCZ])([^MLCZ]*)',re.search(r' d="([^"]*)"',t).group(1)):
      n=np.array([float(x) for x in re.findall(r'-?\d+\.?\d*',a)]).reshape(-1,2)
      if c=='M': cur=[n[0]]; sub.append(cur)
      elif c=='L': cur.append(n[0])
      elif c=='C':
        p=cur[-1]
        for u in np.linspace(0,1,40)[1:]: cur.append((1-u)**3*p+3*u*(1-u)**2*n[0]+3*u*u*(1-u)*n[1]+u**3*n[2])
    out+= [(re.search(r'stroke="([^"]*)"',t).group(1),np.array(s)) for s in sub if len(s)>5]
  return out
if __name__=='__main__':
  for f in('ds/new.svg','ds/old.svg'):
    print(f)
    for c,s in paths(f): print(c,len(s),s[0].round(1),s[-1].round(1),'x',s[:,0].min().round(1),s[:,0].max().round(1))
    # grid lines (thin)
    t=open(f).read(); g=[]
    for m in re.finditer(r'<path[^>]*stroke-width="(0\.\d+)"[^>]*>',t):
      n=[float(x) for x in re.findall(r'-?\d+\.?\d*',re.search(r' d="([^"]*)"',m.group()).group(1))]
      if len(n)>=4: g.append([round(v,1) for v in n[:8]])
    print(g[:70])
