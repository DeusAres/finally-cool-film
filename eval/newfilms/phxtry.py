import sys; sys.path[:0]=['/home/user/finally-cool-film/eval/character','.']
import fit_cp as F,numpy as np
for s in('kodak_gold_200','harman_phoenix_200'): F.data_dir(s)
P0=F.params; R=np.array([F.REF[F.NAMES[i]] for i in F.keep]); n=len(R); C=np.hypot(R[:,1],R[:,2])
def go(st,sc,ch,dir=None):
  def p(a,b,c):
    q=P0(a,b,c)
    if dir is not None: q['film_render']['dir_couplers']=dict(q['film_render']['dir_couplers'],**dir)
    return q
  F.params=p; o=F.render(st,sc,0,ch,'x'); F.params=P0; return o[:n],o[n:]
def show(t,o):
  a,k=o; c=np.hypot(a[:,1],a[:,2]); print(f'{t:34s} grey steps L',k[::3,0].round(0),'chroma ratio to scene %.2f'%np.median(c[C>25]/C[C>25]),'p95 %.0f'%np.percentile(c,95))
if __name__=='__main__':
  for sc in('Frontier','Noritsu'):
    show('gold '+sc,go('kodak_gold_200',sc,{}))
    for t,ch,d in(('as is',{},None),('no DIR',{},dict(amount=0.)),('no DIR c-.25',dict(contrast=-.25),dict(amount=0.)),('c -.25',dict(contrast=-.25),None),('c -.4',dict(contrast=-.4),None)): show(f'phx {sc} {t}',go('harman_phoenix_200',sc,ch,d))
