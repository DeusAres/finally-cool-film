import tintfit as t,json,sys,numpy as np; from tintfit import *
c,x=start(); f=json.load(open(S+'all/fit1.json')); V={}
for s in CP:
  k=f[s+'--n']; n=np.array([*k['tint_r'][1:4],*k['tint_b'][1:4]])
  l=np.array([*(np.add(k['tint_r'],k['lab']['tint_r'])[1:4]),*(np.add(k['tint_b'],k['lab']['tint_b'])[1:4])]) if s.startswith('fuji') else pk(c[s])   # Kodak: the chart's fit kept on the labs
  V[s+'--v']=full(c[s],np.round(n,3),np.round(l,3))
json.dump(V,open(S+'all/final.json','w'),indent=1)
site(S+'all/wv',V); shoot(S+'all/wv',S+'all/ver',list(V),FIT+HELD,9130,3)
