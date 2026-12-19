// Headless unit checks for the image pipeline. A small RGBA bitmap stands in for the Canvas decoder.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
class ImageData{constructor(data,width,height){this.data=data;this.width=width;this.height=height;assert.equal(data.length,width*height*4)}}
const noop=()=>{};
class OffscreenCanvas{
 constructor(w,h){this.w=w;this.h=h}
 getContext(){return {translate:noop,scale:noop,rotate:noop,drawImage:noop,getImageData:()=>{const {w,h}=this,a=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){a[i*4]=i%240+3;a[i*4+1]=i%111+22;a[i*4+2]=i%187+51;a[i*4+3]=255}return new ImageData(a,w,h)}}}
}
const elements=new Map();
function dom(k){
 if(['#wheel','#curve'].includes(k))return null;
 if(!elements.has(k))elements.set(k,{style:{setProperty:noop},addEventListener:noop,setAttribute:noop,classList:{toggle:noop,add:noop,remove:noop},getContext:()=>({}),scrollIntoView:noop});
 return elements.get(k)
}
const memory=new Map();
const sandbox={console,assert,ImageData,OffscreenCanvas,Uint8ClampedArray,window:{addEventListener:noop},document:{addEventListener:noop,querySelector:dom,querySelectorAll:()=>[]},localStorage:{setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)},ResizeObserver:class{observe(){}},requestAnimationFrame:noop,clearTimeout:noop,setTimeout:noop,devicePixelRatio:1};
const read=k=>fs.readFileSync('dist/'+k,'utf8');
vm.createContext(sandbox);
for(const n of ['icons','engine','raw','batch','studio','library','merge','app'])vm.runInContext(read(n+'.js').replace(/init\(\);\s*$/,''),sandbox,{filename:n+'.js'});
vm.runInContext(`{
 const W=192,H=128,engine=createEngine();
 engine.load({});
 function run(edits={},extra={}){return engine.render({s:{...defaults(),...edits},W,H,c:full,preview:true,...extra})}
 const baseTest=run();assert.deepEqual(baseTest.out.data,baseTest.src.data,'neutral render must preserve all pixel values');
 for(let k=0;k<3;k++)assert.equal(baseTest.hist.slice(k*256,k*256+256).reduce((n,x)=>n+x),W*H);
 let count=0;
 function changed(edits){const result=run(edits);assert.ok(result.out.data.some((v,i)=>v!==baseTest.out.data[i]),JSON.stringify(edits));count++}
 for(const k of ['exposure','contrast','highlights','shadows','whites','blacks','temp','tint','vibrance','saturation','clarity','texture','dehaze','sharpen','noise','colorNoise','grain','vignette','distortion','redFringe','blueFringe','horizontal','vertical','scale','shiftX','shiftY','aspect'])changed({[k]:k==='exposure'?.8:32});
 changed({bw:true});changed({calibration:[10,20,30,40,50,60]});
 const mix=defaults().mix;mix[5][1]=-99;changed({mix});
 const curves=defaults().curves;curves[1].splice(1,0,[122,206]);changed({curves});
 const grades=defaults().grades;grades[0]=[18,35,0];changed({grades});
 const m={...defaults(),amount:100,visible:true,exposure:.7,line:[.3,.3,.7,.7],center:50,range:60};
 for(const type of ['linear','radial','sample','luminance'])changed({masks:[{...m,type,sample:[130,80,150]}]});
 changed({heals:[{x:.4,y:.3,sx:.45,sy:.45,r:.05,feather:40,opacity:100,heal:true}]});
 for(const [n,edits] of presets)changed(edits);
 const job={exposure:.8,grades,mix,clarity:22,curves,grain:40};
 assert.deepEqual(run(job).out.data,run(job,{preview:false}).out.data);
 console.log('Neutral RGBA, histogram counts, '+count+' adjustments & presets, preview/export parity passed');
 p.w=1536;p.h=1024;ready=true;
 build();film();assert.match(panel.innerHTML,/Exposure/);assert.match(panel.innerHTML,/Temperature/);assert.match(strip.innerHTML,/Alpine Dawn/);
 expanded=new Set(Object.keys(sections));build();assert.ok(!panel.innerHTML.includes('undefined'));assert.match(panel.innerHTML,/Color Grading/);
 s.exposure=1;commit('Exposure');assert.equal(p.index,1);assert.equal(getStore('demo0').state.exposure,1);
 go(0);assert.equal(s.exposure,0);go(1);assert.equal(s.exposure,1);
 assert.equal(entry('demo0','test','').state.exposure,1);
 s.crop={x:.25,y:0,w:.5,h:1};assert.equal(dimensionsLabel(),'768 × 1024');
 rotate(1);assert.equal(dimensionsLabel(),'1024 × 768');rotate(-1);assert.equal(dimensionsLabel(),'768 × 1024');
 for(const type of Object.keys(maskTypes)){tool='masks';addMask(type);assert.ok(!panel.innerHTML.includes('undefined'))}
 const damaged=restoreState({exposure:1.25,turn:-9,curves:[null],mix:[[8]],masks:[null,{type:'brush',parts:[null],strokes:[{}]}],crop:{x:0},points:['bad']});
 assert.equal(damaged.exposure,1.25);assert.equal(damaged.turn,0);assert.equal(damaged.crop.w,1);
 assert.equal(damaged.curves[0][1][0],255);assert.equal(damaged.mix.length,8);assert.equal(damaged.masks[0].strokes.length,0);
 const layer={...newMask('radial'),line:[.5,.5,.7,.6],parts:[{...newShape('linear'),op:'Subtract',line:[0,0,1,1]}],baseInvert:true};
 const restored=restoreState({masks:[layer],crop:{x:.2,y:.1,w:.75,h:.8},curves});
 assert.equal(restored.masks[0].parts[0].op,'Subtract');assert.equal(restored.masks[0].baseInvert,true);
 assert.equal(restored.crop.w,.75);assert.deepEqual(restored.curves,curves);
 const save=localStorage.setItem;localStorage.setItem=()=>{throw Error('quota')};
 assert.equal(persist(),false);assert.ok(p.unsaved);
 localStorage.setItem=save;assert.ok(persist());assert.ok(!p.unsaved);
 console.log('Damaged state recovery, mask migration and quota recovery passed');
 console.log('Panel generation, state save/restore, undo/redo, crop, rotation and mask controls passed');
}`,sandbox)
