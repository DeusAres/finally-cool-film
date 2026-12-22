import sys,os; S='/tmp/claude-0/s/761081755404/scratchpad/'; os.chdir(S+'xt'); sys.path[:0]=[S+'all',S+'xt']
import build,json,numpy as np
from sheets import sheet
build.build('fujifilm_pro_400h',sheet('fujifilm_pro_400h'),S+'all/h400_new.json')
for a in('all/h400_new','xt/c200_new','xt/xtra_new'):
  J=json.load(open(S+a+'.json')); print(a,[k for k in J],os.path.getsize(S+a+'.json'),list(J['metadata'])[-4:])
