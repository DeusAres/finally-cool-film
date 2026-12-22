import fs from 'node:fs';
const R='/home/user/finally-cool-film/web/lib/'; const { invertAnchors, invertUniform, invertCPU }=await import(R+'invert.js'); const { toSpaceCPU }=await import(R+'output.js'); const { linearToSrgb }=await import(R+'color.js');
const [src,dst,h,w,mode]=process.argv.slice(2); const b=fs.readFileSync(src); const D=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+h*w*12)); const enc=D.map(d=>linearToSrgb(Math.min(1,10**-(d+.05))));
const g=linearToSrgb(10**-(.05+.30)); let a=invertAnchors(enc,{shared:true,grey:[g,g,g]});   // .30 over base: a scene mid grey exposed ~1 EV under, as the app's MEDIAN_EV
if(mode==='base'){ const x=(0.35-0.05)/(a.hi[1]-0.05); a={lo:[.05,.05,.05],hi:[a.hi[1],a.hi[1],a.hi[1]],xm:Math.max(.1,x)}; }
console.log(mode,JSON.stringify(a)); const u=invertUniform(a),o=Buffer.alloc(w*h*3),p=new Float32Array(3);
for(let i=0;i<w*h;i++){ for(let c=0;c<3;c++)p[c]=enc[3*i+c]; invertCPU(p,u); toSpaceCPU(p,'srgb'); for(let c=0;c<3;c++)o[3*i+c]=Math.round(255*Math.min(1,Math.max(0,p[c]))); } fs.writeFileSync(dst,o);
