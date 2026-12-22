import rawpy,numpy as np,cv2
r=rawpy.imread('xt/user2/7C_DSC09874.arw'); a=r.postprocess(gamma=(1,1),no_auto_bright=True,output_bps=16,use_camera_wb=False,user_wb=[1,1,1,1],output_color=rawpy.ColorSpace.raw,half_size=True).astype(float)/65535
h,w=a.shape[:2]; b=cv2.resize(a,(w//4,h//4),interpolation=cv2.INTER_AREA); D=-np.log10(np.maximum(b,1e-5)); H,W=D.shape[:2]; print(H,W)
# image frame in the 760x505 view: x 78..652, y 66..445; clear rebate just outside it
sx,sy=W/760,H/505; box=lambda x0,x1,y0,y1:D[int(y0*sy):int(y1*sy),int(x0*sx):int(x1*sx)].reshape(-1,3)
for n,q in(('left',(66,73,120,400)),('right',(658,680,120,400)),('top',(150,560,58,63)),('bottom',(150,560,448,454))): v=box(*q); print(n,np.median(v,0).round(3),v.std(0).round(3))
base=np.median(box(658,680,120,400),0); I=D[int(70*sy):int(440*sy),int(82*sx):int(648*sx)]-base; v=I.reshape(-1,3)
for p in(.1,.5,2,10,25,50,75,90,98,99.8): print(p,np.percentile(v,p,0).round(3))
np.save('xt/real_I.npy',I.astype(np.float32))
# linearity check of illumination: base left vs right above
g=np.abs(v-v.mean(1,keepdims=True)).max(1)
for lo,hi in((0,.05),(.05,.1),(.1,.2),(.2,.35),(.35,.5),(.5,.7),(.7,1),(1,1.5)):
  m=(v[:,1]>=lo)&(v[:,1]<hi); 
  if m.sum()>200: q=v[m]; print('G',lo,hi,m.sum(),'median R-G %.3f B-G %.3f'%(np.median(q[:,0]-q[:,1]),np.median(q[:,2]-q[:,1])))
