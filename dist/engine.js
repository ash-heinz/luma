// All coordinates are normalized to the uncropped, oriented source.
function spline(points,graph=false) {
 const out=graph?new Float32Array(256):new Uint8ClampedArray(256),p=points, slopes=p.slice(1).map(([x,y],i)=>(y-p[i][1])/(x-p[i][0]));
 const t=p.map((_,i)=>!i?slopes[0]:i===p.length-1?slopes[i-1]:slopes[i-1]*slopes[i]<=0?0:2/(1/slopes[i-1]+1/slopes[i]));
 for(let i=0;i<p.length-1;i++){
  const [x,y]=p[i],[X,Y]=p[i+1],w=X-x;
  for(let j=x;j<=X;j++){const a=(j-x)/w,b=1-a;out[j]=b*b*((1+2*a)*y+a*w*t[i])+a*a*((1+2*b)*Y-b*w*t[i+1])}
 }
 return out;
}
function createEngine(){
 const clamp=(x,m=1)=>x<0?0:x>m?m:x;
 const canvas=(w,h)=>{if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;return c};
 let original,cache,cacheKey;
 function load(bitmap){original?.close?.();original=bitmap;cache=null}
 function base(s,W,H,c,geometry){
  const key=JSON.stringify([W,H,c,s.angle,s.turn,s.flipX,s.flipY,s.vertical,s.horizontal,s.distortion,s.aspect,s.scale,s.redFringe,s.blueFringe,s.shiftX,s.shiftY,s.constrain,s.guideX,s.guideY]);
  if(cache&&key===cacheKey)return cache;
  const warp=s.guideX||s.guideY||s.vertical||s.horizontal||s.distortion||s.aspect||s.scale!==100||s.redFringe||s.blueFringe||s.shiftX||s.shiftY;
  // Transform around the optical center of the full frame, even if the output is cropped.
  const fullW=W/c.w,fullH=H/c.h;
  const limit=Math.min(1,16384/fullW,16384/fullH,Math.sqrt(64000000/(fullW*fullH)));
  const U=warp?Math.max(1,Math.round(fullW*limit)):W,V=warp?Math.max(1,Math.round(fullH*limit)):H;
  const can=canvas(U,V),ctx=can.getContext('2d',{willReadFrequently:true});
  const w=warp?U:fullW,h=warp?V:fullH,ang=s.angle*Math.PI/180,fit=Math.cos(ang)+Math.abs(Math.sin(ang))*Math.max(w/h,h/w);
  ctx.imageSmoothingQuality='high';
  ctx.translate(w*(.5-(warp?0:c.x)),h*(.5-(warp?0:c.y)));ctx.scale(s.flipX?-1:1,s.flipY?-1:1);ctx.rotate(ang);ctx.scale(fit,fit);ctx.rotate(s.turn*Math.PI/2);
  const u=s.turn%2?h:w,v=s.turn%2?w:h;
  ctx.drawImage(original,-u/2,-v/2,u,v);
  let data=ctx.getImageData(0,0,U,V);
  if(warp){
    const src=data.data,dst=new Uint8ClampedArray(W*H*4);
    const sample=(x,y,k)=>{
     const xx=clamp((x+1)*U*.5-.5,U-1),yy=clamp((y+1)*V*.5-.5,V-1);
     const i=xx|0,j=yy|0,a=xx-i,b=yy-j,idx=4*(j*U+i)+k,r=i<U-1?4:0,d=j<V-1?4*U:0;
     return (src[idx]*(1-a)+src[idx+r]*a)*(1-b)+(src[idx+d]*(1-a)+src[idx+r+d]*a)*b
    };
    const bound=k=>{
     for(let j=0;j<=32;j++)for(let e=0;e<4;e++){
      const x=((e<2?e*2-1:j/16-1)-s.shiftX/100)*k,y=((e>1?e*2-5:j/16-1)-s.shiftY/100)*k;
      const z=(1+s.distortion*(x*x+y*y)*.0016)*100/(s.scale*Math.max(.25,1+s.vertical*y*.0035+s.horizontal*x*.0035));
      if(Math.max(Math.abs((x+y*(s.guideX||0))*z*(1-s.aspect*.004)),Math.abs((y+x*(s.guideY||0))*z*(1+s.aspect*.004)))>1)return false
     }return true
    };
    let fitScale=1;
    if(s.constrain&&!bound(1)){
     let lo=0,hi=1;for(let i=0;i<15;i++){const m=(lo+hi)*.5;if(bound(m))lo=m;else hi=m}fitScale=lo
    }
    for(let j=0,l=0;j<H;j++)for(let i=0;i<W;i++,l+=4){
      const x=((2*i+1)/fullW+2*c.x-1-s.shiftX/100)*fitScale,y=((2*j+1)/fullH+2*c.y-1-s.shiftY/100)*fitScale;
      const den=Math.max(.25,1+s.vertical*y*.0035+s.horizontal*x*.0035);
      const z=(1+s.distortion*(x*x+y*y)*.0016)*100/(s.scale*den),xx=(x+y*(s.guideX||0))*z*(1-s.aspect*.004),yy=(y+x*(s.guideY||0))*z*(1+s.aspect*.004);
      const r=1+s.redFringe*.00012,b=1+s.blueFringe*.00012;
      if(Math.abs(xx)>1||Math.abs(yy)>1){dst[l+3]=255;continue}
      dst[l]=sample(xx*r,yy*r,0);dst[l+1]=sample(xx,yy,1);dst[l+2]=sample(xx*b,yy*b,2);dst[l+3]=sample(xx,yy,3)
    }
    data=new ImageData(dst,W,H)
  }
  cacheKey=key;cache=data;return data
 }
 function blur(a,W,H,r,channels=1){
  const b=new Float32Array(W*H*channels),d=new Float32Array(b.length),n=2*r+1;
  for(let k=0;k<channels;k++){
   for(let j=0;j<H;j++){
    const start=j*W*channels+k;
    let sum=0;
    for(let i=-r;i<=r;i++)sum+=a[start+clamp(i,W-1)*channels];
    for(let i=0;i<W;i++){b[start+i*channels]=sum/n;sum+=a[start+Math.min(i+r+1,W-1)*channels]-a[start+Math.max(i-r,0)*channels]}
   }
   for(let i=0;i<W;i++){
    const start=i*channels+k,step=W*channels;
    let sum=0;
    for(let j=-r;j<=r;j++)sum+=b[start+clamp(j,H-1)*step];
    for(let j=0;j<H;j++){d[start+j*step]=sum/n;sum+=b[start+Math.min(j+r+1,H-1)*step]-b[start+Math.max(j-r,0)*step]}
   }
  }
  return d
 }
 function detail(a,w,h,s){
  if(!s.texture&&!s.clarity&&!s.sharpen&&!s.noise&&!s.colorNoise&&!s.glow&&!s.soften&&!s.moire)return;
  const lum=new Float32Array(w*h),dim=Math.max(w,h)/1500,rad=x=>Math.max(1,Math.round(dim*x));
  for(let i=0,l=0;i<lum.length;i++,l+=4)lum[i]=.2126*a[l]+.7152*a[l+1]+.0722*a[l+2];
  // Separate brightness from color noise. Apply one plane at a time to bound memory.
  if(s.noise||s.colorNoise||s.moire||s.soften){
   const mean=blur(lum,w,h,rad(2)),preserve=45+(100-(s.noiseDetail??50))**2*.28;
   const color=Math.max(s.colorNoise||0,s.moire||0),soft=(s.soften||0)/100;
   const scale=rad(1+(s.smoothness??50)*.052+(s.moire||0)*.04);
   for(let k=0;k<3;k++){
    let plane,smoothed;
    if(color||soft){
     plane=new Float32Array(lum.length);
     for(let i=0;i<lum.length;i++)plane[i]=a[4*i+k]-lum[i];
     smoothed=blur(plane,w,h,scale)
    }
    for(let i=0;i<lum.length;i++){
     const delta=mean[i]-lum[i],edge=1/(1+delta*delta/preserve);
     const strength=edge*(s.noise||0)*.01*(1-(s.noiseContrast||0)*.01*(1-edge));
     const shift=smoothed?smoothed[i]-plane[i]:0;
     const d=shift*shift*(s.colorDetail??50)/140000;
     a[4*i+k]+=delta*strength+shift*color*.01/(1+d);
    }
    if(soft){
     const p=new Float32Array(lum.length);for(let i=0;i<p.length;i++)p[i]=a[4*i+k];
     const f=blur(blur(p,w,h,rad(1+soft*14)),w,h,rad(1+soft*9));
     for(let i=0;i<p.length;i++)a[4*i+k]+=(f[i]-p[i])*Math.sqrt(soft)
    }
   }
   for(let i=0,l=0;i<lum.length;i++,l+=4)lum[i]=.2126*a[l]+.7152*a[l+1]+.0722*a[l+2]
  }
  if(s.sharpen){
   const r=(s.radius||1)*Math.max(.65,dim),i0=Math.floor(r),part=r-i0;
   const lo=i0?blur(lum,w,h,i0):lum,hi=part?blur(lum,w,h,i0+1):lo;
   const fine=i0===1?lo:blur(lum,w,h,1);
   for(let i=0,l=0;i<lum.length;i++,l+=4){
    const v=lum[i]-lo[i]+(lo[i]-hi[i])*part;
    const amount=(v*.8+(lum[i]-fine[i])*(s.fineDetail??25)*.008)*s.sharpen*.016*clamp((Math.abs(v)-(s.masking||0)*.32+2)/3);
    for(let k=0;k<3;k++)a[l+k]+=amount
   }
  }
  for(const [value,r,gain] of [[s.texture,3,.94],[s.clarity,16,.77]]){
   if(!value)continue;
   const avg=blur(lum,w,h,rad(r));
   for(let i=0,l=0;i<lum.length;i++,l+=4){
    const delta=(lum[i]-avg[i])*value*gain/100;
    for(let k=0;k<3;k++)a[l+k]+=delta
   }
  }
  if(s.glow){
   const bright=new Float32Array(lum.length),t=(s.glowThreshold??65)*2.5,r=rad(3+(s.glowSize??50)*.6);
   for(let i=0;i<lum.length;i++)bright[i]=clamp((lum[i]-t)/(255-t));
   const glow=blur(blur(bright,w,h,r),w,h,r);
   for(let i=0,l=0;i<lum.length;i++,l+=4)for(let k=0;k<3;k++)a[l+k]+=(255-a[l+k])*glow[i]*s.glow*.009
  }
 }
 function patches(a,w,h,c,list){
  for(const p of list){
   const cx=(p.x-c.x)*w/c.w,cy=(p.y-c.y)*h/c.h,r=p.r*w/c.w,dx=Math.round((p.sx-p.x)*w/c.w),dy=Math.round((p.sy-p.y)*h/c.h);
   const ax=Math.max(0,Math.floor(cx-r)),ay=Math.max(0,Math.floor(cy-r)),bx=Math.min(w,Math.ceil(cx+r)),by=Math.min(h,Math.ceil(cy+r));
   if(p.eye){
    for(let y=ay;y<by;y++)for(let x=ax;x<bx;x++){
     const t=clamp((1-Math.hypot(x-cx,y-cy)/r)/(.03+p.feather*.01))*p.opacity/100;
     const l=(y*w+x)*4,R=a[l],G=a[l+1],B=a[l+2],gray=(G+B)*.5;
     if(p.eye==='Red eye'){
      const strength=clamp((R-Math.max(B,G)-6)/45)*t;
      a[l]+=(gray*.82-R)*strength;a[l+1]*=1-.18*strength;a[l+2]*=1-.18*strength
     }else{
      const strength=t*clamp((Math.max(R,G,B)-25)/55)*clamp((255-Math.min(R,G,B))/30);
      for(let k=0;k<3;k++)a[l+k]+=(gray*.2-a[l+k])*strength
     }
    }continue
   }
   let diff=[0,0,0],count=0;
   if(p.heal)for(let j=0;j<36;j++){
    const x=Math.round(cx+Math.cos(j*Math.PI/18)*r),y=Math.round(cy+Math.sin(j*Math.PI/18)*r);
    if(x<0||y<0||x>=w||y>=h||x+dx<0||y+dy<0||x+dx>=w||y+dy>=h)continue;
    const l=4*(y*w+x),m=l+4*(dy*w+dx);count++;
    for(let k=0;k<3;k++)diff[k]+=a[l+k]-a[m+k]
   }
   const data=new Uint8ClampedArray(Math.max(0,bx-ax)*Math.max(0,by-ay)*3);
   for(let y=ay,n=0;y<by;y++)for(let x=ax;x<bx;x++){
    const m=4*(clamp(y+dy,h-1)*w+clamp(x+dx,w-1));
    for(let k=0;k<3;k++)data[n++]=a[m+k]
   }
   for(let y=ay,n=0;y<by;y++)for(let x=ax;x<bx;x++,n+=3){
    const t=clamp((1-Math.hypot(x-cx,y-cy)/r)/(p.feather/100+.001))*p.opacity/100;
    if(!t)continue;
    const l=4*(y*w+x);
    for(let k=0;k<3;k++)a[l+k]+=t*(data[n+k]+diff[k]/Math.max(count,1)-a[l+k])
   }
  }
 }
 function toneMap(s){
  // Exposure is in linear-light stops. Convert back to sRGB before applying tonal controls.
  const ev=2**(s.exposure||0),wb=[2**((s.temp||0)*.008+(s.tint||0)*.00375),2**(-(s.tint||0)*.00625),2**(-(s.temp||0)*.008+(s.tint||0)*.00375)];
  const base=wb.map(g=>Float32Array.from({length:256},(_,i)=>{
   const x=i*g/255,light=(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)*ev;
   return 255*(light<=.0031308?12.92*light:1.055*light**(1/2.4)-.055)
  }));
  const table=new Float32Array(256),con=(1+(s.contrast||0)*.006)*(1+(s.dehaze||0)*.004);
  let prev=-Infinity;
  for(let i=0;i<256;i++){
   const y=i/255,q=1-y;
   let v=(y-.46)*con+.46-(s.dehaze||0)*.0006;
   v+=(s.highlights||0)*.0035*(y*y*(3-2*y))*(1-.8*y**4)+(s.shadows||0)*.0035*(q*q*(3-2*q))*(1-.8*q**4)+(s.whites||0)*.0028*y**3+(s.blacks||0)*.0028*q**3;
   prev=Math.max(prev,255*v);table[i]=prev-i*con
  }
  return {base,con,table}
 }
 function coverage(src,W,H,c,m){
  const brush=m.type==='brush',wx=W/c.w,hy=H/c.h,weight=new Uint8ClampedArray(W*H);
  let mask;
  if(brush){
   const ctx=canvas(W,H).getContext('2d',{willReadFrequently:true});
   for(const b of m.strokes){
    const radius=Math.max(.01,b.r*wx);ctx.globalCompositeOperation=b.erase?'destination-out':'source-over';
    const stamp=(x,y)=>{
     const g=ctx.createRadialGradient(x,y,radius*(1-Math.max(.01,b.f)/101),x,y,radius);
     g.addColorStop(0,'rgba(255,255,255,'+b.flow/100+')');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,2*radius,2*radius)
    };
    let last;
    for(const [u,v] of b.points){
     const x=(u-c.x)*wx,y=(v-c.y)*hy;
     if(!last)stamp(x,y);else{
      const n=Math.ceil(Math.hypot(x-last[0],y-last[1])/Math.max(1,radius*.16));
      for(let i=1;i<=n;i++)stamp(last[0]+(x-last[0])*i/n,last[1]+(y-last[1])*i/n)
     }
     last=[x,y]
    }
   }
   mask=ctx.getImageData(0,0,W,H).data
  }
  const [x0,y0,x1,y1]=m.line||[0,0,0,0],dx=(x1-x0)*wx,dy=(y1-y0)*hy;
  if(!brush&&!m.line&&!m.sample&&m.type!=='luminance')return weight;
  const ca=Math.cos((m.rotation||0)*Math.PI/180),sa=Math.sin((m.rotation||0)*Math.PI/180);
  for(let j=0,l=0;j<H;j++)for(let i=0;i<W;i++,l+=4){
   let t=0;
   const xp=i+.5-(x0-c.x)*wx,yp=j+.5-(y0-c.y)*hy;
   if(brush)t=mask[l+3]/255*(m.density??100)/100;
   else if(m.type==='linear')t=clamp(1-(xp*dx+yp*dy)/Math.max(dx*dx+dy*dy,1));
   else if(m.type==='radial')t=clamp((1-Math.hypot((xp*ca+yp*sa)/Math.max(Math.abs(dx),1),(yp*ca-xp*sa)/Math.max(Math.abs(dy),1)))/Math.max(.01,m.feather/100));
   else if(m.type==='luminance'){
    const y=.2126*src[l]+.7152*src[l+1]+.0722*src[l+2];
    t=clamp(1-Math.max(0,Math.abs(y/2.55-m.center)-m.range)/Math.max(.01,m.feather*.3))
   }else if(m.sample){
    const d=Math.hypot(src[l]-m.sample[0],src[l+1]-m.sample[1],src[l+2]-m.sample[2]);
    t=clamp(1-d/(m.range*3+1))
   }
   weight[l/4]=255*(m.invert?1-t:t)
  }
  return weight
 }
 function local(a,W,H,c,m,overlay,src){
  const weights=coverage(src,W,H,c,{...m,invert:m.baseInvert});
  for(const part of m.parts||[]){
   const q=coverage(src,W,H,c,part);
   for(let i=0;i<q.length;i++)weights[i]=part.op==='Add'?Math.max(weights[i],q[i]):part.op==='Subtract'?weights[i]*(1-q[i]/255):weights[i]*q[i]/255
  }
  const dest=new Uint8ClampedArray(a);
  detail(dest,W,H,m);transform(dest,W,H,m,src,c);
  for(let i=0,l=0;i<weights.length;i++,l+=4){
   const t=(m.invert?1-weights[i]/255:weights[i]/255)*(m.amount??100)*.01;if(!t)continue;
   for(let k=0;k<3;k++){a[l+k]+=t*(dest[l+k]-a[l+k]);if(overlay)a[l+k]+=.44*t*((k===0?255:50)-a[l+k])}
  }
 }
 function mixer(s){
  const centers=[0,30,60,120,180,230,275,320,360],lut=[];
  for(let i=0,j=0;i<360;i++){
   if(i>=centers[j+1])j++;
   const t=(i-centers[j])/(centers[j+1]-centers[j]),m=s.mix[j],n=s.mix[(j+1)%8];
   lut.push(m.map((v,k)=>(v*(1-t)+n[k]*t)*.01))
  }
  return lut
 }
 function gradeMap(s){
  const arr=new Float32Array(768);
  s.grades.forEach(([h,sat,lum],j)=>{
   const rgb=[0,240,120].map(a=>clamp(Math.abs(((h+a)%360)/60-3)-1));
   const y=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
   for(let i=0;i<256;i++){
    const x=clamp(i/255+s.balance*.003),power=1+(100-s.blending)*.024;
    const wt=j===0?(1-x)**power:j===1?(4*x*(1-x))**power:j===2?x**power:1;
    for(let k=0;k<3;k++)arr[i*3+k]+=wt*((rgb[k]-y)*sat*1.4+lum*.85)
   }
  });
  return arr
 }
 function hueOf(r,g,b){
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
  if(d<.0001)return 0;
  const h=60*(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d);
  return h<0?h+360:h
 }
 function hueDistance(a,b){return Math.abs((a-b+540)%360-180)}
 function pointWeight(q,r,g,b){
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
  const sat=d/Math.max(1,255-Math.abs(hi+lo-255))*100,lum=(hi+lo)/5.1;
  const dist=Math.max(hueDistance(hueOf(r,g,b),q.h)*Math.min(1,q.s/15)/Math.max(1,q.hr),Math.abs(sat-q.s)/Math.max(1,q.sr),Math.abs(lum-q.l)/Math.max(1,q.lr));
  const t=clamp((1-dist)/Math.max(.02,q.soft*.01));
  return t*t*(3-2*t)
 }
 function zoneMap(s){
  if(!s.zone?.some(Boolean))return null;
  const a=new Float32Array(256);
  for(let i=0;i<256;i++){
   const x=i/255;
   for(let j=0;j<4;j++){
    const t=clamp(1-Math.abs(x-(j+.5)*.25)/.25);
    a[i]+=s.zone[j]*.35*t*t*(3-2*t)*clamp(Math.min(x,1-x)*12)
   }
  }return a
 }
 function noise(x,y){
  let m=Math.imul(x,1597334677)^Math.imul(y,3812015801);m=Math.imul(m^(m>>>16),2246822507);m=Math.imul(m^(m>>>13),3266489909);
  return (m^(m>>>16))/2147483648
 }
 function filmNoise(x,y,size,rough){
  const X=x/size,Y=y/size,u=X|0,v=Y|0,f=X-u,g=Y-v;
  return ((noise(u,v)*(1-f)+noise(u+1,v)*f)*(1-g)+(noise(u,v+1)*(1-f)+noise(u+1,v+1)*f)*g)*(1-rough*.6)+noise(x+75,y+29)*rough*.7
 }
 function transform(a,W,H,s,src,c,visual=-1){
  const {table,base,con}=toneMap(s),sat=Math.max(0,1+(s.saturation||0)*.01)*(1+(s.dehaze||0)*.002),vib=(s.vibrance||0)*.01;
  const curves=s.curves?.some(p=>p.length!==2||p[0][1]||p[1][1]!==255)?s.curves.map(pts=>spline(pts)):null;
  const zone=zoneMap(s);
  const bw=s.bw||s.profile==='Monochrome'&&s.profileAmount>0;
  const mono=bw&&s.monoMix?.some(Boolean)?mixer({mix:s.monoMix.map(x=>[0,0,x])}):null;
  const mix=s.mix?.some(p=>p.some(Boolean))?mixer(s):null;
  const grades=s.grades?.some(p=>p[1]||p[2])?gradeMap(s):null;
  const ca=s.calibration,cal=ca?.some(Boolean),points=s.points?.length?s.points:null;
  const profile=({Portrait:[-.06,-.05,.022],Landscape:[.14,.22,-.015],Vivid:[.08,.35,0],Flat:[-.18,-.1,0],Warm:[.05,.025,.075],Cool:[.04,.02,-.065],Matte:[-.16,-.16,.04],Monochrome:[.1,-1,0]})[s.profile];
  const t=(s.profileAmount??100)/100,grainScale=Math.max(1,(.8+(s.grainSize??25)*.055)*Math.max(.65,Math.max(W,H)/1800));
  const tintH=(s.colorizeHue||0)%360,ink=s.colorize?[0,240,120].map(o=>clamp(Math.abs(((tintH+o)%360)/60-3)-1)):null;
  const fringe=!!(s.purple||s.green||s.defringe);
  for(let i=0,l=0;l<a.length;i++,l+=4){
   let r=base[0][a[l]],g=base[1][a[l+1]],b=base[2][a[l+2]];
   if(cal){
    let R=r,G=g,B=b;
    r+=((R-G)*ca[1]+(B-G)*ca[2]+(G-B)*ca[4])*.003;
    g+=((G-B)*ca[3]+(R-B)*ca[0]+(B-R)*ca[4])*.003;
    b+=((B-R)*ca[5]+(G-R)*ca[2]+(R-G)*ca[0])*.003
   }
   let y=.2126*r+.7152*g+.0722*b,offset=table[clamp(Math.round(y),255)];
   if(s.shadowTint){const v=(1-clamp(y/190))**2*s.shadowTint*.58;r+=v*.6;b+=v*.6;g-=v}
   if(profile){
    const lift=s.profile==='Matte'?12:0;
    const v=((y-118)*profile[0]+lift)*t;
    r+=v+(r-y)*profile[1]*(s.profile==='Monochrome'?Math.min(1,t):t)+profile[2]*y*t;g+=v+(g-y)*profile[1]*(s.profile==='Monochrome'?Math.min(1,t):t);b+=v+(b-y)*profile[1]*(s.profile==='Monochrome'?Math.min(1,t):t)-profile[2]*y*t
   }
   r=r*con+offset;g=g*con+offset;b=b*con+offset;
   if(zone){const z=zone[clamp(Math.round(.2126*r+.7152*g+.0722*b),255)];r+=z;g+=z;b+=z}
   if(curves){
    const rr=r,gg=g,bb=b,old=.2126*r+.7152*g+.0722*b;
    r=curves[1][curves[0][clamp(Math.round(r),255)]];g=curves[2][curves[0][clamp(Math.round(g),255)]];b=curves[3][curves[0][clamp(Math.round(b),255)]];
    if(s.curveSat<100){
     const v=.2126*r+.7152*g+.0722*b-old,k=1-s.curveSat/100;
     r+=k*(rr+v-r);g+=k*(gg+v-g);b+=k*(bb+v-b)
    }
   }
   let showWeight=1,monoShift=0;
   if(mix||mono||points||s.hue||fringe){
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
    let h=hueOf(r,g,b),shift=s.hue||0,satShift=0,lumShift=0;
    if(mix&&d>.1){
     const m=mix[(h|0)%360];shift+=m[0]*35;satShift+=m[1];lumShift+=m[2]*Math.min(70,d*1.6)
    }
    if(mono){
     const R=src[l],G=src[l+1],B=src[l+2],chroma=Math.max(R,G,B)-Math.min(R,G,B);
     monoShift=mono[Math.floor(hueOf(R,G,B))%360][2]*Math.min(95,chroma*1.55)
    }
    if(points)for(let j=0;j<points.length;j++){
     const q=points[j],v=pointWeight(q,src[l],src[l+1],src[l+2]);
     if(j===visual)showWeight=v;
     shift+=q.hue*v;satShift+=q.sat*v*.01;lumShift+=q.lum*v*.95
    }
    if(fringe&&d>6){
     const right=l+4<src.length?l+4:l,left=l>=4?l-4:l,up=l>=4*W?l-4*W:l,down=l+4*W<src.length?l+4*W:l;
     const edge=clamp((Math.abs(src[right+1]-src[left+1])+Math.abs(src[down+1]-src[up+1])+Math.abs(src[right]-src[left])+Math.abs(src[up+2]-src[down+2]))/60);
     const amt=(s.purple||0)*clamp(1-hueDistance(h,s.purpleHue??285)/60)+(s.green||0)*clamp(1-hueDistance(h,s.greenHue??120)/60)+(s.defringe||0);
     satShift-=edge*amt*.01
    }
    if(shift||satShift||lumShift){
     h=((h+shift)%360+360)%360/60;
     const luminance=(hi+lo)*.5+lumShift,diff=d*Math.max(0,1+satShift),floor=luminance-.5*diff;
     r=floor+diff*clamp(Math.abs(h-3)-1);g=floor+diff*clamp(2-Math.abs(h-2));b=floor+diff*clamp(2-Math.abs(h-4))
    }
   }
   y=.2126*r+.7152*g+.0722*b;
   const saturation=s.bw?0:sat*(1+vib*(1-clamp((Math.max(r,g,b)-Math.min(r,g,b))/255)));
   r=y+(r-y)*saturation+monoShift;g=y+(g-y)*saturation+monoShift;b=y+(b-y)*saturation+monoShift;
   if(grades){const k=3*clamp(Math.round(y),255);r+=grades[k];g+=grades[k+1];b+=grades[k+2]}
   if(ink){
    const v=(1-Math.abs(clamp(y/255)*2-1))*s.colorize*1.8,avg=.2126*ink[0]+.7152*ink[1]+.0722*ink[2];
    r+=v*(ink[0]-avg);g+=v*(ink[1]-avg);b+=v*(ink[2]-avg)
   }
   if(s.vignette||s.lensShade){
    const x=2*((i%W)+.5)/W-1,z=2*((i/W|0)+.5)/H-1;
    if(s.lensShade){
     const X=x*c.w+2*c.x+c.w-1,Y=z*c.h+2*c.y+c.h-1;
     const k=1+s.lensShade*.009*Math.pow(clamp((X*X+Y*Y)*.5),.55+s.lensCenter*.012);
     r*=k;g*=k;b*=k
    }
    if(s.vignette){
     const shape=(s.roundness||0)/100,sum=x*x+z*z;
     let rad=shape<0?sum*(1+shape)-shape*Math.max(x*x,z*z):sum*(1+shape*.48);
     let v=clamp((rad-s.midpoint*.009)/(s.feather*.015+.05));
     v=v*v*(3-2*v)*s.vignette*.009;
     if(v<0&&s.style!=='Paint overlay')v*=1-(s.protect||0)*.01*clamp((y-100)/145);
     if(s.style==='Color priority'){const a=v<0?y*v:(255-y)*v;r+=a;g+=a;b+=a}
     else if(v<0){r*=1+v;g*=1+v;b*=1+v}else{r+=v*(255-r);g+=v*(255-g);b+=v*(255-b)}
    }
   }
   if(s.grain){
    const n=filmNoise(i%W,i/W|0,grainScale,(s.roughness??50)/100)*.57*s.grain;r+=n;g+=n;b+=n
   }
   if(showWeight<1){
    const gray=(.2126*r+.7152*g+.0722*b)*.35;
    r=gray+(r-gray)*showWeight;g=gray+(g-gray)*showWeight;b=gray+(b-gray)*showWeight
   }
   a[l]=r;a[l+1]=g;a[l+2]=b
  }
 }
 function render(job){
  const {s,W,H,c}=job;
  const src=base(s,W,H,c),out=new ImageData(new Uint8ClampedArray(src.data),W,H),a=out.data;
  // Repairs may sample outside the crop. Keep a full-frame source in that case.
  if(s.heals.length&&(c.w<1||c.h<1)&&W*H/(c.w*c.h)<=64000000&&W/c.w<=16384&&H/c.h<=16384){
   const w=Math.round(W/c.w),h=Math.round(H/c.h),whole={x:0,y:0,w:1,h:1};
   const repaired=new Uint8ClampedArray(base(s,w,h,whole).data);
   patches(repaired,w,h,whole,s.heals);
   for(let i=0;i<H;i++){
    const start=4*((Math.round(c.y*h)+i)*w+Math.round(c.x*w));
    a.set(repaired.subarray(start,start+4*W),4*i*W)
   }
  }else patches(a,W,H,c,s.heals);
  detail(a,W,H,s);transform(a,W,H,s,src.data,c,job.visual);
  for(const m of s.masks)if(m.visible)local(a,W,H,c,m,job.overlay!=null&&m.id===job.overlay,src.data);
  if(job.spots){
   const lum=new Float32Array(W*H);
   for(let i=0;i<lum.length;i++)lum[i]=a[4*i]*.2126+a[4*i+1]*.7152+a[4*i+2]*.0722;
   const ref=blur(lum,W,H,Math.max(2,Math.round(W/380)));
   for(let i=0;i<lum.length;i++)a[4*i]=a[4*i+1]=a[4*i+2]=Math.abs(ref[i]-lum[i])*job.spots*1.2
  }
  const hist=new Uint32Array(768);
  for(let l=0;l<a.length;l+=4){
   const r=a[l],g=a[l+1],b=a[l+2];
   if(!a[l+3])continue;
   hist[r]++;hist[g+256]++;hist[b+512]++;
   if(job.dark&&Math.max(r,g,b)===0){a[l]=25;a[l+1]=55;a[l+2]=255}
   else if(job.bright&&Math.max(r,g,b)===255){a[l]=255;a[l+1]=30;a[l+2]=35}
  }
  return {out,hist,src:job.preview?src:undefined}
 }
 return {load,render};
}
function workerMain(){
 const engine=createEngine();
 onmessage=({data:d})=>{
  if(d.bitmap){engine.load(d.bitmap);return}
  try{
   const {out,hist,src}=engine.render(d);
   postMessage({out,hist,src,id:d.id},[out.data.buffer])
  }catch(e){postMessage({error:e.message,id:d.id})}
 }
}
