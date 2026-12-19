// Numerical checks use neutral ramps, primary patches and actual native rasters.
const {createCanvas,Canvas,ImageData,loadImage}=require('@napi-rs/canvas');
const fs=require('node:fs'),assert=require('node:assert/strict');
const code=n=>fs.readFileSync('dist/'+n+'.js','utf8');
const app=code('app');
const {createEngine,defaults}=new Function('OffscreenCanvas','ImageData',code('engine')+'\n'+app.slice(app.indexOf('const defaults='),app.indexOf('const neutral='))+'; return {createEngine,defaults}')(Canvas,ImageData);
let checks=0,failures=[];
function check(name,pass,data=''){checks++;if(!pass)failures.push(name+' '+JSON.stringify(data))}
function canvas(w,h,fn){
 const img=createCanvas(w,h),ctx=img.getContext('2d'),data=ctx.createImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.data.set([...fn(x,y),255],4*(x+w*y));
 ctx.putImageData(data,0,0);return img
}
function render(img,edits={},opt={}){
 const e=createEngine();e.load(img);const s={...defaults(),...edits};
 const {out}=e.render({s,W:img.width,H:img.height,c:s.crop,...opt});return out.data
}
const ramp=canvas(256,4,x=>[x,x,x]);
const pix=(data,x=0)=>Array.from(data.slice(4*x,4*x+3));
const span=a=>Math.max(...a)-Math.min(...a);
function tone(edits){
 const data=render(ramp,edits);
 return Array.from({length:256},(_,i)=>data[i*4])
}
const linear=c=>c<=10?c/3294.6:((c/255+.055)/1.055)**2.4;
const plus=tone({exposure:1}),minus=tone({exposure:-1});
for(const x of [12,48,98,150]){
 check('EV +1 doubles linear light at '+x,Math.abs(linear(plus[x])/linear(x)-2)<.09,plus[x]);
 check('EV -1 halves linear light at '+x,Math.abs(linear(minus[x])/linear(x)-.5)<.05,minus[x])
}
for(const k of ['contrast','highlights','shadows','whites','blacks','dehaze'])for(const v of [-100,100]){
 const a=tone({[k]:v});check('No tonal reversals '+k+' '+v,a.every((x,i)=>!i||x>=a[i-1]),a.filter((x,i)=>i&&x<a[i-1]).length);
}
const patch=canvas(100,80,()=>[132,108,92]);
for(const vib of [-100,0,100]){
 const a=pix(render(patch,{saturation:-100,vibrance:vib,dehaze:-30}));
 check('Full desaturation with vibrance '+vib,span(a)===0,a)
}
const m={...defaults(),type:'sample',amount:100,visible:true,range:1,exposure:-1,sample:[132,108,92]};
const v=pix(render(patch,{temp:70,masks:[m]})),w=pix(render(patch,{temp:70}));
check('Color mask still matches its source after warming',v[0]<w[0]-10,[v,w]);
const img=canvas(200,100,(x,y)=>[x,y*2,100]);
const full=render(img,{distortion:60,vertical:25});
const cut=render(img,{distortion:60,vertical:25,crop:{x:.125,y:.1,w:.5,h:.6}},{W:100,H:60});
const diff=Math.abs(pix(full,50*200+75)[0]-pix(cut,30*100+50)[0]);
check('Perspective uses same center after cropping',diff<=1,diff);
for(const k of ['highlights','shadows','whites','blacks']){
 const a=tone({[k]:100});const hi=k==='highlights'||k==='whites',l=hi?190:45,other=hi?45:190;
 check('Tonal range '+k,Math.abs(a[l]-l)>3*Math.abs(a[other]-other))
}
const dull=pix(render(patch,{vibrance:-100}));check('Vibrance does not invert muted colors',dull[0]>=dull[2],dull);
const line=canvas(100,40,x=>[x%7?115:80,105,105]);
const big=render(line,{sharpen:70,radius:3});
check('Sharpen radius responds at preview size',render(line,{sharpen:70,radius:.5}).some((v,i)=>v!==big[i]));
const {makePoint,newMask,findTranslation,composeMerge}=new Function('ImageData',code('studio')+'\n'+code('merge')+';return {makePoint,newMask,findTranslation,composeMerge}')(ImageData);
const varied=canvas(193,124,(x,y)=>[(x*3+y*5)%255,(x*9+y*3)%255,(x*11+y*17)%255]);
const different=(a,b)=>a.some((x,i)=>x!==b[i]);
const changed=(key,setting,extra={},img=varied)=>{
 const a=render(img,extra),b=render(img,{...extra,[key]:setting});check(key+' affects relevant pixels',different(a,b))
};
const plain=render(varied);
for(const k of ['temp','tint','contrast','saturation','vibrance','highlights','shadows','whites','blacks','grain','texture','clarity','dehaze','glow','sharpen','noise','colorNoise','vignette','shadowTint','lensShade','purple','green','angle','vertical','horizontal','aspect','shiftX','shiftY','distortion','redFringe','blueFringe']){
 changed(k,k==='angle'?8:41)
}
for(const [k,k0,value] of [['grainSize','grain',78],['roughness','grain',85],['glowThreshold','glow',12],['glowSize','glow',97],['roundness','vignette',68],['midpoint','vignette',24],['feather','vignette',26],['protect','vignette',90],['style','vignette','Color priority'],['lensCenter','lensShade',0],['purpleHue','purple',330],['greenHue','green',70],['fineDetail','sharpen',95],['masking','sharpen',88],['noiseDetail','noise',95],['noiseContrast','noise',90],['colorDetail','colorNoise',95],['smoothness','colorNoise',98],['constrain','vertical',true]]){
 const src=['smoothness','glowSize'].includes(k)?canvas(850,102,(x,y)=>[(x*5+y*8)%255,x<415?100:230,200]):varied;
 changed(k,value,{[k0]:k0==='vignette'?-75:70},src)
}
const warm=pix(render(patch,{temp:35})),cool=pix(render(patch,{temp:-35}));
check('Temperature warms red and cools blue',warm[0]>cool[0]&&warm[2]<cool[2]);
const magenta=pix(render(patch,{tint:35}));check('Positive tint offsets green',magenta[0]>132&&magenta[1]<108&&magenta[2]>92);
const light=pix(render(patch,{exposure:1})),dark=pix(render(patch,{exposure:-1}));
check('EV direction',light.every((x,i)=>x>dark[i]));
const black=render(canvas(16,16,()=>[0,0,0]),{temp:100,tint:100});
check('Black remains black under white balance',pix(black).every(x=>x===0));
const satImage=render(patch,{saturation:50}),desatImage=render(patch,{saturation:-50});
check('Saturation channel spread',span(pix(satImage))>span(pix(desatImage)));
const colors=[[220,35,35],[220,128,35],[220,220,35],[35,220,35],[35,220,220],[35,65,220],[142,35,220],[220,35,158]];
const block=canvas(160,32,x=>colors[x/20|0]);
for(let i=0;i<8;i++){
 for(let j=0;j<3;j++){
  const mix=defaults().mix;mix[i][j]=j===1?-80:80;
  const x=i*20+5,src=colors[i],p=pix(render(block,{mix}),x);
  check(['Hue','Sat','Lum'][j]+' band '+i,j===0?different(p,src):j===1?span(p)<span(src):Math.min(...p)>Math.min(...src))
 }
 const mix=defaults().monoMix;mix[i]=70;
 const g=pix(render(block,{bw:true,monoMix:mix}),i*20+5);
 check('B&W channel '+i,span(g)===0&&g[0]>pix(render(block,{bw:true}),i*20+5)[0]);
 const q={...makePoint(colors[i]),hue:30,hr:24},b=render(block,{points:[q]});
 check('Point Color target and isolation '+i,different(pix(b,i*20+5),colors[i])&&!different(pix(b,((i+4)%8)*20+5),colors[(i+4)%8]));
}
for(let i=0;i<4;i++){
 const zone=[0,0,0,0],n=32+64*i;zone[i]=80;const a=tone({zone});
 check('Parametric curve zone '+i,a[n]>n+18&&a[(n+128)%256]===(n+128)%256);
 const curves=defaults().curves;curves[i].splice(1,0,[128,181]);
 const c=pix(render(ramp,{curves}),128);check('Curve channel '+i,c.every((x,k)=>x===(!i||i===k+1?181:128)));
 const grades=defaults().grades;grades[i]=[0,65,0];const t=pix(render(ramp,{grades}),[52,130,195,128][i]);
 check('Grading region '+i,t[0]>t[1]+15);
}
for(let i=0;i<6;i++){const c=defaults().calibration;c[i]=42;changed('calibration',c)}
const g=defaults().grades;g[0]=[30,35,22];changed('balance',75,{grades:g});changed('blending',85,{grades:g});
for(const profile of ['Portrait','Landscape','Flat','Vivid','Warm','Cool','Matte','Monochrome']){
 changed('profile',profile);check(profile+' at zero strength',!different(plain,render(varied,{profile,profileAmount:0})))
}
const brush={...newMask('brush'),exposure:1,strokes:[{points:[[.5,.5]],r:.2,f:0,flow:100}]};
const brushed=render(patch,{masks:[brush]});
check('Hard brush covers center and preserves corners',pix(brushed,4050)[0]>160&&pix(brushed)[0]===132,pix(brushed,4050));
const erase=structuredClone(brush);erase.strokes.push({...erase.strokes[0],erase:true});
check('Brush erases',pix(render(patch,{masks:[erase]}),4050)[0]===132);
const grad={...newMask('linear'),line:[.1,.5,.9,.5],exposure:1};
const circle={...newMask('radial'),line:[.5,.5,.72,.8],feather:20};
for(const op of ['Add','Subtract','Intersect']){
 const u=render(patch,{masks:[{...grad,parts:[{...circle,op}]}]});
 const front=pix(u,4004)[0],mid=pix(u,4050)[0];
 check(op+' mask',op==='Add'?front>170&&mid>170:op==='Subtract'?front>170&&mid===132:front===132&&mid>140,[front,mid])
}
const inversed=render(patch,{masks:[{...grad,invert:true}]});check('Invert',pix(inversed,4099)[0]>160&&pix(inversed,4001)[0]===132);
const lum={...newMask('luminance'),range:100,center:50};
for(const k of ['exposure','contrast','highlights','shadows','whites','blacks','vibrance','saturation','hue','temp','tint','colorize','sharpen','dehaze','soften','noise','moire','defringe','glow','grain','texture','clarity']){
 check('Local '+k,different(plain,render(varied,{masks:[{...lum,[k]:k==='exposure'?1:55}]})))
}
const low=canvas(64,64,(x,y)=>x===32&&y===32?[235,39,44]:[80,73,67]);
const eye={x:.5,y:.5,sx:.1,sy:.1,opacity:100,r:.15,feather:20};
for(const type of ['Red eye','Pet eye'])check(type,pix(render(low,{heals:[{...eye,eye:type}]}),32*65)[0]<60);
const cloned=render(low,{heals:[eye]});check('Clone copies exact source',pix(cloned,32*65)[0]===80);
const plane=canvas(301,100,(x,y)=>[(x+y*8)%255,(x*x/53+y*4)%255,(x*7+y*2)%255]).getContext('2d');
const a1=plane.getImageData(0,0,180,100),a2=plane.getImageData(101,0,180,100);
const match=findTranslation(a1,a2,true);
check('Panorama finds true overlap',match.x===101&&match.y===0,match);
const panorama=composeMerge([a1,a2],[{x:0,y:0},match],true);
check('Stitched output matches synthetic original',panorama.width===281&&!different(panorama.data,plane.getImageData(0,0,281,100).data));
const pair=[60,195].map(v=>canvas(20,20,()=>[v,v,v]).getContext('2d').getImageData(0,0,20,20));
const mixImg=composeMerge(pair,[{x:0,y:0},{x:0,y:0}],false);
check('Exposure fusion',mixImg.data[0]>90&&mixImg.data[0]<164);

const dimIMG=canvas(130,48,(x,y)=>[10+x%50,60+y%20,30]);
check('Glow ignores all pixels below threshold',!different(render(dimIMG),render(dimIMG,{glow:100,glowThreshold:85})));
const redPatch=canvas(60,30,x=>x<30?[255,49,24]:[242,202,58]);
const pt=makePoint([255,49,24]);
for(const [key,val] of [['hue',100],['sat',-70],['lum',-55]]){
 const src=render(redPatch),out=render(redPatch,{points:[{...pt,[key]:val}]});
 check('Sampled adjustment '+key,different(pix(src),pix(out))&&!different(pix(src,48),pix(out,48)));
}
const fixed={distortion:65,vertical:25,scale:110,shiftX:9};
const fullGeo=render(img,fixed),croppedGeo=render(img,{...fixed,crop:{x:.15,y:.1,w:.5,h:.6}},{W:100,H:60});
let max=0;
for(let y=0;y<60;y++)for(let x=0;x<100;x++)for(let k=0;k<3;k++)max=Math.max(max,Math.abs(fullGeo[((y+10)*200+x+30)*4+k]-croppedGeo[(y*100+x)*4+k]));
check('Whole off-center crop follows geometry',max<=1,max);
const satG=defaults().grades;satG[0]=[215,35,5];
for(const d of [0,25,100]){
 const neutral=render(patch,{bw:true});check('B&W removes all hue',span(pix(neutral))===0);
 check('Grade tints monochrome',span(pix(render(patch,{bw:true,grades:satG,blending:d})))>1)
}
const maskA={...grad,amount:0},maskB={...grad,visible:false};
for(const m of [maskA,maskB])check('Amount zero or hidden masks are neutral',!different(render(patch),render(patch,{masks:[m]})));
const greenPlane=canvas(40,40,(x,y)=>x<20?[85,143,127]:[220,220,180]);
const inactive={...lum,amount:0};
check('Full inverse mask complement on local masks',!different(render(greenPlane),render(greenPlane,{masks:[{...lum,invert:true,temp:80}]})));
const cloneFrame=canvas(200,100,(x,y)=>x<65?[42,87,185]:[182,112,55]);
const cropClone=render(cloneFrame,{crop:{x:.5,y:0,w:.5,h:1},heals:[{...eye,x:.75,y:.5,sx:.2,sy:.5}]},{W:100,H:100});
check('Clone source outside crop survives',pix(cropClone,5050)[0]===42);
const mixMono=defaults().monoMix;mixMono[0]=80;
check('Monochrome profile responds to B&W mixer',different(render(block,{profile:'Monochrome'}),render(block,{profile:'Monochrome',monoMix:mixMono})));
// EXTRA
console.log(checks+' directional or numerical checks, '+failures.length+' failed');if(failures.length){console.log(failures.join('\n'));process.exitCode=1}
