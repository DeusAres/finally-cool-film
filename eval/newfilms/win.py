from spec import *
V={'none':None,'gold':[413.7,25.8,602.2,59.1],'uv413':[413.7,25.8,900.,60.],'uv430':[430.,26.,900.,60.]}
print()
for v,w in V.items():
  t=[]
  for st,f in FI.items():
    d=F.data_dir(st); p=f'{d}/profiles/kodak_gold_200.json'; J=json.load(open(F.ROOT+f'/web/data/profiles/{st}.json')); J['data']['hanatos2025_adaptation_window_params']=w; os.path.lexists(p) and os.remove(p); json.dump(J,open(p,'w'))
    q=F.render(st,'Frontier',0,{},'w'+v+st)[:n,0]; a=dev(q); r=np.mean([dev(np.array(RB[f'{f}-{e}EV-{s}']['L'])[idx]) for e in('minus1','plus0') for s in E],0); t.append((np.sqrt(np.mean((a-r)[c]**2)),np.corrcoef(a[c],r[c])[0,1],np.polyfit(a[c],r[c],1)[0],q[ne&(R[:,0]>45)&(R[:,0]<55)].mean()))
    if f in('HP5plus','Tri-X'): print(v,f,' '.join(f'{k} {a[c&(h>=p)&(h<q)].mean():+.0f}/{r[c&(h>=p)&(h<q)].mean():+.0f}' for k,p,q in H))
  t=np.array(t); print(v,'rms',t[:,0].round(1),'corr',t[:,1].round(2),'slope',t[:,2].round(2),'mid',t[:,3].round(0))
