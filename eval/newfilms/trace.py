import numpy as np, cv2
D='/tmp/claude-0/s/761081755404/scratchpad/newfilms/ds/im/'
def load(f): return cv2.imread(D+f+'.png',0)
def lines(b,ax,fr=.6):
  v=np.where(b.mean(ax)>fr)[0]; return [q.mean() for q in np.split(v,np.where(np.diff(v)>2)[0]+1)] if len(v) else []
def grid(f,th=150):
  b=load(f)<th; h,w=b.shape
  # frame: longest runs
  rows=[y for y in lines(b,1,.45)]; y0,y1=int(rows[0]),int(rows[-1]); cols=[x for x in lines(b[y0:y1],0,.7)]
  return b,rows,cols
if __name__=='__main__':
  for f in('hp5n-002','hp5n-006','fp4-002','fp4-006','d3200-001','d3200-005','phx1-000','phx1-002'):
    b,r,c=grid(f,200 if 'phx' in f else 150); print(f,b.shape,'rows',np.round(r,1),'cols',np.round(c,1))
