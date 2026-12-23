import json,re,numpy as np
s=open('/home/user/finally-cool-film/engine/crates/spektrafilm-math/src/spectral.rs').read()
W=np.arange(380,781,5.)
def d55():
  for m in re.finditer(r'D55[A-Z0-9_]*\s*:\s*[^=]*=\s*&?\[([^\]]*)\]',s):
    v=[float(x) for x in re.findall(r'[-+]?\d+\.\d+(?:e[-+]?\d+)?',m[1])]
    if len(v)==81: return np.array(v)
  raise SystemExit('no D55')
def level(S): return np.log10(np.nansum(10**np.nan_to_num(np.array(S,float),nan=-99)*d55()[:,None],0))
if __name__=='__main__':
  for i in('kodak_gold_200','kodak_ultramax_400','kodak_portra_400','fujifilm_c200','kodak_ektar_100','ilford_hp5','ilford_fp4','kodak_trix_400','kodak_tmax_100'):
    print(i,level(json.load(open(f'web/data/profiles/{i}.json'))['data']['log_sensitivity']).round(3))
