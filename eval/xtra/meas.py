"""Stock - Gold on near-neutral pixels of photos (app renders) against the same on real lab scans. measure(dir, photos)."""
import json,sys,os,numpy as np
from PIL import Image
S='/tmp/claude-0/s/761081755404/scratchpad/'; ROOT='/home/user/finally-cool-film/'
sys.path[:0]=[ROOT+'eval/frontier_cp',ROOT+'eval']
from labd50 import enc2lab
G='kodak_gold_200'; CP={'kodak_ultramax_400':'Ultramax','kodak_portra_160':'Portra160','kodak_portra_400':'Portra400','kodak_portra_800':'Portra800','kodak_ektar_100':'Ektar','fujifilm_c200':None,'fujifilm_pro_400h':'Pro400H'}
B=[(5,20),(20,35),(35,50),(50,65),(65,80)]; SC=['none','frontier','noritsu']; EV=['minus1EV','0EV','plus1EV']
FIT=['sea','rock','o2720','o2761','dusk']; HELD=['oct8','g1016','user']
R=json.load(open(S+'cp/real_all.json')); FR=R['frames']; NAMES=R['names']
def rl(n,e,s):
  f=FR[f'{n}-{e}-{s}']; return np.vstack([enc2lab(np.array(f['sg_rgb'])),enc2lab(np.array(f['kodak_rgb']))])
from sgref import REF
r=np.array([REF[n] for n in NAMES]); NE=np.r_[np.hypot(r[:,1],r[:,2])<5,np.ones(len(FR[next(iter(FR))]['kodak_rgb']),bool)]
def bands(d,L):
  return np.array([d[m,1:].mean(0) if (m:=NE&(L>=a)&(L<b)).any() else [np.nan]*2 for a,b in B])
P=json.load(open(ROOT+'eval/character/c200_vs_gold.json')); PAIR=np.array(P['grey'])[:5,1:]
def target(st):
  o={}
  for sc in('Frontier','Noritsu'):
    if st=='fujifilm_c200': o[sc]=PAIR; continue
    ref='C200' if st.startswith('fuji') else [k.split('-')[0] for k in FR if k.startswith('Gold')][0]
    g=np.mean([rl(ref,e,sc) for e in EV],0); x=np.mean([rl(CP[st],e,sc) for e in EV],0); o[sc]=bands(x-g,g[:,0])+(PAIR if ref=='C200' else 0)
  return {'none':(o['Frontier']+o['Noritsu'])/2,'frontier':o['Frontier'],'noritsu':o['Noritsu']}
def lab(f):
  v=np.asarray(Image.open(f).convert('RGB')).astype(float).reshape(-1,3)/255; v=np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)
  t=v@np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.0721750],[.0193339,.1191920,.9503041]]).T/[.95047,1,1.08883]
  t=np.where(t>.008856,np.cbrt(t),7.787*t+16/116); return np.c_[116*t[:,1]-16,500*(t[:,0]-t[:,1]),200*(t[:,1]-t[:,2])]
_c={}
def gold(n,sc):
  if (n,sc) not in _c: _c[n,sc]=lab(f'{S}all/base/{n}/{sc}_{G}.png')
  return _c[n,sc]
def measure(d,st,photos,scs=SC):
  o={}
  for sc in scs:
    acc=[[] for _ in B]
    for n in photos:
      g,x=gold(n,sc),lab(f'{d}/{n}/{sc}_{st}.png'); m=np.hypot(g[:,1],g[:,2])<8
      for i,(a,b) in enumerate(B):
        q=m&(g[:,0]>=a)&(g[:,0]<b)
        if q.sum()>300: acc[i].append((x-g)[q,1:].mean(0))
    o[sc]=np.array([np.mean(v,0) if v else [np.nan]*2 for v in acc])
  return o
fmt=lambda d:'  '.join('%+5.1f/%+5.1f'%tuple(v) for v in d)
rms=lambda a,b:np.sqrt(np.nanmean((a-b)**2))
if __name__=='__main__':
  D=sys.argv[1] if len(sys.argv)>1 else S+'all/base'
  for st in CP:
    T=target(st); f=measure(D,st,FIT); h=measure(D,st,HELD); print('==',st)
    for sc in SC: print(f'{sc:9s} real {fmt(T[sc])}\n          ours {fmt(f[sc])}  rms {rms(f[sc],T[sc]):.1f} held {rms(h[sc],T[sc]):.1f}')
