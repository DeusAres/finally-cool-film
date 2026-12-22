import sys; sys.path.insert(0,'/tmp/claude-0/s/761081755404/scratchpad/xt')
from tune import *
P2=[('dusk','samples/indigo/IDG_20261022_182651_466'),('o2720','samples/olympus/P5282720.dng'),('o2761','samples/olympus/P5282761.dng')]; ALL=PH+P2
x=.25*np.array([*c['tint_r'][:4],*c['tint_b'][:4]]); h=.012; T=['x0']+[f'j{i}' for i in range(8)]
with ThreadPoolExecutor(2) as p: list(p.map(lambda q:shoot(q[1],8950+q[0],P2),enumerate(T)))
d0=diff('x0',ALL); J=np.array([(diff(f'j{i}',ALL)-d0).ravel()/h for i in range(8)]).T; r=(REAL-d0).ravel()
D=np.zeros((6,8))
for k in range(3): D[k,[k,k+1]]=[-1,1]; D[3+k,[4+k,5+k]]=[-1,1]
for lam in(60.,30.):
  print(lam,np.round(x+np.linalg.lstsq(np.vstack([J,lam*D]),np.r_[r,-lam*D@x],rcond=None)[0],4))
x2=x+np.linalg.lstsq(np.vstack([J,60*D]),np.r_[r,-60*D@x],rcond=None)[0]
ch=variant('x2',x2); json.dump(ch,open(S+'xt/char_none2.json','w'),indent=1)
U=[('user',S+'xt/user/IDG_20261129_131659_247.DNG')]; OR=[('orf2','samples/olympus/P6090399.ORF'),('oct8','samples/indigo/IDG_20261008_160856_907')]
with ThreadPoolExecutor(2) as p: list(p.map(lambda a:shoot(*a),[('x2',8981,ALL+U+OR),('A',8982,U,'fujifilm_xtra_400,kodak_gold_200')]))
print('fit  ',fmt(diff('x2',ALL))); print('x1   ',fmt(diff('x1',ALL)) ); print('held ',fmt(diff('x2',U+OR))); print('user ',fmt(diff('x2',U)),'| online',fmt(diff('A',U))); print('REAL ',fmt(REAL))
