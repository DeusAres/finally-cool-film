import numpy as np
# ISO 5-3 Status M spectral products, log10 (peak 5.000), 10 nm
SM={'B':(410,[2.103,4.111,4.632,4.871,5.000,4.955,4.743,4.343,3.743,2.990,1.852]),
'G':(470,[1.152,2.207,3.156,3.804,4.272,4.626,4.872,5.000,4.995,4.818,4.458,3.915,3.172,2.239,1.070]),
'R':(620,[2.109,4.479,5.000,4.899,4.578,4.252,3.875,3.491,3.099,2.687,2.269,1.859,1.449])}
def resp(w):
  o=[]
  for c in 'RGB':
    a,v=SM[c]; x=a+10*np.arange(len(v)); o.append(np.where((w>=a)&(w<=x[-1]),10**np.interp(w,x,v),0))
  o=np.array(o); return o/o.sum(1,keepdims=True)
def dens(D,w): return -np.log10((10**-D)@resp(w).T)
