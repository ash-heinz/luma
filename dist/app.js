'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], copy=o=>JSON.parse(JSON.stringify(o));
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x)), esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const stage=$('#stage'),frame=$('#frame'),panel=$('#panels'),aside=$('aside'),dialog=$('#dialog'),strip=$('#strip'),menu=$('#menu');
const photo=$('#photo'),guide=$('#guides'),before=$('#original'),getCtx=can=>can.getContext('2d',{willReadFrequently:true});
const colors=['#f45d5c','#ff9e48','#e9d557','#62cb73','#52cdd3','#548cfa','#a281ec','#df66b3'];
const labels={edit:'Edit',crop:'Crop',heal:'Heal',masks:'Masks',presets:'Presets',history:'History'},tools=Object.keys(labels);
const defaults=()=>({
 profile:'Standard',profileAmount:100,zone:[0,0,0,0],curveSat:100,monoMix:[0,0,0,0,0,0,0,0],points:[],shadowTint:0,
 grainSize:25,roughness:50,roundness:0,protect:0,style:'Highlight priority',glow:0,glowSize:50,glowThreshold:65,
 fineDetail:25,noiseDetail:50,noiseContrast:0,colorDetail:50,smoothness:50,green:0,purple:0,greenHue:120,purpleHue:285,lensShade:0,lensCenter:50,constrain:false,
 exposure:0,contrast:0,highlights:0,shadows:0,whites:0,blacks:0,temp:0,tint:0,vibrance:0,saturation:0,bw:false,wb:'As Shot',
 curves:Array.from({length:4},()=>[[0,0],[255,255]]),mix:Array.from({length:8},()=>[0,0,0]),grades:Array.from({length:4},()=>[0,0,0]),blending:50,balance:0,calibration:[0,0,0,0,0,0],
 texture:0,clarity:0,dehaze:0,vignette:0,midpoint:50,feather:70,grain:0,sharpen:0,radius:1,masking:0,noise:0,colorNoise:0,
 distortion:0,redFringe:0,blueFringe:0,guideX:0,guideY:0,vertical:0,horizontal:0,aspect:0,scale:100,shiftX:0,shiftY:0,
 angle:0,flipX:false,flipY:false,turn:0,crop:{x:0,y:0,w:1,h:1},heals:[],masks:[]
});
const neutral=defaults(),full=neutral.crop;
const getStore=(k,f)=>{try{return JSON.parse(localStorage.getItem('luma.'+k))??f}catch{return f}};
function saveStore(k,v){try{localStorage.setItem('luma.'+k,JSON.stringify(v));return true}catch{return false}}
function database(){return new Promise((resolve,reject)=>{
 const open=indexedDB.open('LumaLibrary',1);
 open.onupgradeneeded=()=>open.result.createObjectStore('photos',{keyPath:'id'});
 let finished=false;
 const timer=setTimeout(()=>{finished=true;resolve(null)},5000);
 open.onsuccess=()=>{
  clearTimeout(timer);if(finished){open.result.close();return}
  open.result.onversionchange=()=>open.result.close();resolve(open.result)
 };
 open.onerror=()=>{clearTimeout(timer);reject(open.error)};
 open.onblocked=()=>{finished=true;clearTimeout(timer);resolve(null)}
})}
const db=database().catch(()=>null);
async function dbRun(method,arg){
 const con=await db;if(!con)return;
 return new Promise((resolve,reject)=>{const tx=con.transaction('photos',method==='getAll'?'readonly':'readwrite'),os=tx.objectStore('photos'),r=method==='getAll'?os.getAll():os[method](arg);tx.oncomplete=()=>resolve(r.result??true);tx.onabort=()=>reject(tx.error)}).catch(()=>null)
}
let notice;
function toast(s,delay=2300){clearTimeout(notice);$('#toast').textContent=s;$('#toast').classList.add('visible');notice=setTimeout(()=>$('#toast').classList.remove('visible'),delay)}
function entry(id,name,url,file){
 const data=getStore(id,{})||{};
 const thumbnail=typeof data.thumb==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.thumb)?data.thumb:url;
 const state=restoreState(data.state);
 return {id,name,url,file,thumb:thumbnail,meta:data.meta&&typeof data.meta==='object'?data.meta:{},versions:Array.isArray(data.versions)?data.versions.filter(v=>v&&typeof v.name==='string'&&v.state):[],reject:!!data.reject,flag:!!data.flag,rating:Number.isInteger(data.rating)?clamp(data.rating,0,5):0,state,steps:[{name:data.state?'Saved edits':'Original',state:copy(state)}],index:0}
}
const samples=['Alpine Dawn','Evergreen','Sahara','Big Sur','Golden Hour','Summit','North Coast','Tokyo Rain','Last Light','Cascade'];
const sampleURL=i=>'images/'+i+'.jpg';
let photos=samples.map((n,i)=>entry('demo'+i,n+'.jpg',sampleURL(i))),p=photos[0],s=p.state;
let tool='edit',ready=false,loading=0,zoom=0,fit=1,pan=[0,0],split=false,cut=.5,show=false,clip=[false,false],histogram,drag,space=false,brushPos;
let maskId=null,overlay=false,pick='',healSource=null,healIndex=-1,ratio='Free',channel=0,hue=0,grade=1,custom=[getStore('presets',[])].flat().filter(v=>Array.isArray(v)&&typeof v[0]==='string'&&v[1]&&typeof v[1]==='object'),clipboard=null;
const opts={size:7,softness:65,flow:100,opacity:100,mode:'Heal',eraser:false};
let expanded=new Set(['Light','Color']),requested=false,busy=false,jobId=0,activeJob=0,refineTimer,worker,fallback,renderSeq=0,exporting=false;
let srcBitmap,source;
function startWorker(){
 try{
  const url=URL.createObjectURL(new Blob([spline.toString(),';',createEngine.toString(),';(',workerMain.toString(),')()'],{type:'text/javascript'}));
  try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}worker.onmessage=e=>receive(e.data);
  worker.onerror=e=>{e.preventDefault();worker.terminate();worker=null;fallback=createEngine();if(source)fallback.load(source);busy=false;if(exporting)failExport();else if(ready)requestRender()}
 }catch{fallback=createEngine()}
}
function send(d){
 if(worker){worker.postMessage(d,d.bitmap?[d.bitmap]:[]);return}
 if(d.bitmap){fallback.load(source);d.bitmap.close?.();return}
 setTimeout(()=>{try{receive({...fallback.render(d),id:d.id})}catch(e){receive({error:e.message,id:d.id})}},1)
}
function dimensions(c=tool==='crop'?full:s.crop){
 const swap=s.turn%2;
 return [Math.max(1,Math.round((swap?p.h:p.w)*c.w)),Math.max(1,Math.round((swap?p.w:p.h)*c.h))]
}
function requestRender(fast=false){
 if(!ready||exporting)return;
 clearTimeout(refineTimer);
 requested=fast?'fast':'fine';
 if(fast)refineTimer=setTimeout(()=>requestRender(),165);
 if(!busy)requestAnimationFrame(dispatch)
}
function dispatch(){
 if(busy||!requested||!ready||exporting)return;
 const fast=requested==='fast';requested=false;
 const c=tool==='crop'?full:s.crop,[w,h]=dimensions(c);
 const max=fast?820:Math.min(4096,Math.max(1700,Math.max(w,h)*(zoom||fit)*Math.min(devicePixelRatio,2)));
 const scale=Math.min(1,max/Math.max(w,h));
 busy=true;activeJob=++jobId;renderSeq=loading;
 send({id:activeJob,s:previewSettings(),visual:tool==='edit'&&visualPoint&&!bypass&&expanded.has('Point Color')?pointIndex:-1,spots:tool==='heal'&&showSpots?spotThreshold:0,c,W:Math.max(1,Math.round(w*scale)),H:Math.max(1,Math.round(h*scale)),preview:true,dark:clip[0],bright:clip[1],overlay:tool==='masks'&&overlay?maskId:null})
}
function receive(result){
 if(result.id===exporting?.id){finishExport(result);return}
 if(result.id!==activeJob)return;
 busy=false;
 if(result.error)toast('Preview failed. Try a smaller image.');
 else if(ready&&loading===renderSeq){
  for(const [can,img] of [[photo,result.out],[before,result.src]]){
   can.width=img.width;can.height=img.height;getCtx(can).putImageData(img,0,0)
  }
  histogram=result.hist;paintHistogram();layout();
  frame.style.visibility='visible';
  if(tool==='presets')presetImages();
  if(!requested&&!bypass&&!visualPoint&&!showSpots&&p.index>=0&&!clip[0]&&!clip[1]&&tool!=='crop'&&!overlay&&p.refreshThumb){
   const thumb=document.createElement('canvas'),t=Math.min(190/photo.width,150/photo.height);
   thumb.width=Math.max(1,photo.width*t);thumb.height=Math.max(1,photo.height*t);thumb.getContext('2d').drawImage(photo,0,0,thumb.width,thumb.height);
   p.thumb=thumb.toDataURL('image/jpeg',.84);p.refreshThumb=false;
   const img=$('#strip .selected img');if(img)img.src=p.thumb;persist()
  }
 }
 if(requested)requestAnimationFrame(dispatch)
}
function layout(){
 if(!ready)return;
 const [w,h]=dimensions(),sw=stage.clientWidth,sh=stage.clientHeight,gap=sw<640?12:sw<1000?24:30;
 fit=Math.max(.01,Math.min((sw-2*gap)/w,(sh-gap-6)/h));
 const z=zoom||fit,W=w*z,H=h*z;
 const x=Math.max(0,(W-sw)/2+6),y=Math.max(0,(H-sh)/2+6);
 pan=[clamp(pan[0],-x,x),clamp(pan[1],-y,y)];
 Object.assign(frame.style,{width:W+'px',height:H+'px',transform:'translate('+pan[0]+'px,'+(pan[1]+(zoom?0:Math.round((gap-8)/3)))+'px)'});
 $('#level').textContent=zoom?Math.round(zoom*100)+'%':sw>=640?'Fit  ·  '+Math.round(fit*100)+'%':'Fit';
 frame.style.setProperty('--cut',cut*100+'%');
 frame.classList.toggle('split',split&&!show);frame.classList.toggle('show',show);
 frame.style.cursor=pick?'crosshair':space?'grab':tool==='crop'?'move':['masks','heal'].includes(tool)?'crosshair':zoom?'grab':'zoom-in';
 drawGuides()
}
function setZoom(z,anchor){
 const original=zoom||fit;
 zoom=z?clamp(z,.03,8):0;
 if(!zoom)pan=[0,0];
 else if(anchor)pan=pan.map((v,i)=>v+(anchor[i]-.5)*dimensions()[i]*(original-zoom));
 else pan=pan.map(v=>v*zoom/original);
 layout();requestRender()
}
function paintHistogram(){
 if(!histogram)return;
 const canvas=$('#hist'),ctx=getCtx(canvas),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);ctx.strokeStyle='#ffffff15';ctx.lineWidth=1.5;
 for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(i*w/4,0);ctx.lineTo(i*w/4,h);ctx.stroke()}
 let max=0;
 for(let i=0;i<768;i++)if(i%256>1&&i%256<254)max=Math.max(max,histogram[i]);
 ctx.globalCompositeOperation='screen';
 ['#fa485b','#36ce88','#4b76ff'].forEach((col,k)=>{
  ctx.beginPath();ctx.moveTo(0,h);
  for(let x=0;x<256;x++){
   let v=0;for(let j=-1;j<=1;j++)v+=(j?1:3)*histogram[256*k+clamp(x+j,0,255)]/5;
   ctx.lineTo(w*x/255,h*(1-.95*Math.pow(v/(max||1),.63)))
  }
  ctx.lineTo(w,h);ctx.closePath();ctx.fillStyle=col+'95';ctx.fill();ctx.lineWidth=1.6;ctx.strokeStyle=col;ctx.stroke()
 });ctx.globalCompositeOperation='source-over'
}
function bytes(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'}
function dimensionsLabel(){const [w,h]=dimensions(s.crop);return w+' × '+h}
function meta(){
 $('#name').textContent=p.name;
 photo.setAttribute?.('aria-label','Edited photo · '+p.name);
 $('#meta').innerHTML='<span>'+dimensionsLabel()+'</span><span>'+esc(photoKind(p))+'</span><span>'+bytes(p.file?.size||[606642,43623,63438,106558,68871,40876,76606,114440,40799,88906][Number(p.id.slice(4))])+'</span>'
}
function storageStatus(){
 const warning=photos.some(a=>a.unsaved||a.temporary);
 const message=warning?'Session only':p.file||p.index||p.steps[0].name==='Saved edits'?'Saved locally':'Local editor';
 const button=$('#saveStatus');
 $('#saveStatus span').textContent=message;
 button.classList.toggle('warning',warning);
 button.title=warning?'Some photos or changes are temporary. Export before closing.':'Storage details · Photos stay in this browser';
}
function persist(a=p){
 const data={state:a.state,rating:a.rating,flag:a.flag,meta:a.meta,versions:a.versions,reject:a.reject};
 const thumb=a.thumb.startsWith('data:')&&a.thumb!==a.preview?a.thumb:null;
 a.unsaved=a.temporary||!(thumb&&saveStore(a.id,{...data,thumb})||saveStore(a.id,data));
 storageStatus();
 if(a.unsaved)toast('These edits are temporary. Export before closing.',5000);
 return !a.unsaved;
}
function historyButtons(){
 $('[data-act=undo]').disabled=p.index===0;$('[data-act=redo]').disabled=p.index===p.steps.length-1
}
function commit(name,redraw=false){
 if(!ready)return;
 if(JSON.stringify(p.steps[p.index].state)!==JSON.stringify(s)){
  p.steps.length=p.index+1;p.steps.push({name,state:copy(s),settings:p.settings&&copy(p.settings)});if(p.steps.length>65)p.steps.splice(1,1);
  p.index=p.steps.length-1;p.refreshThumb=true;persist()
 }
 historyButtons();meta();if(redraw)build();requestRender();drawGuides()
}
function go(index){
 if(!p.steps[index])return;
 if(canDevelop(p)&&JSON.stringify(p.settings)!==JSON.stringify(p.steps[index].settings))return redevelop(p.steps[index].settings||initialRaw(),index);
 resetStudio();p.index=index;s=p.state=copy(p.steps[index].state);maskId=s.masks.at(-1)?.id;healIndex=-1;pick='';ratio='Free';
 if(!index){p.thumb=p.preview||p.url;film()}p.refreshThumb=true;persist();historyButtons();meta();build();layout();requestRender()
}
function film(){
 $('#position').textContent=(photos.indexOf(p)+1)+' / '+photos.length;
 storageStatus();
 strip.innerHTML=photos.map((a,i)=>'<button aria-label="'+esc(a.name)+'" title="'+esc(a.name)+'" aria-current="'+(a===p)+'" class="'+(a===p?'selected':'')+'" data-photo="'+i+'"><img draggable="false" alt="" src="'+a.thumb+'">' + (a.raw? '<span class="rawTag">'+(a.raw.preview?'PREVIEW':'RAW')+'</span>':'')+''+(a.reject||a.flag||a.rating?'<span class="badge">'+(a.reject?'Rejected ':a.flag?'⚑ ':'')+(a.rating?'★ '+a.rating:'')+'</span>':'')+'</button>').join('')+'<button class="add" data-act="import" title="Import photos">'+icon('plus')+'</button>';
 $('#stars').innerHTML=Array.from({length:5},(_,i)=>'<button data-rating="'+(i+1)+'" class="'+(p.rating>i?'marked':'')+'" title="Rate '+(i+1)+'">'+icon('star')+'</button>').join('');
 $('[data-act=flag]').classList.toggle('on',p.flag);
}
function loadImage(url){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url})}
async function choose(a){
 if(!a||exporting)return;
 resetStudio();const seq=++loading;ready=false;requested=false;frame.style.visibility='hidden';pick='';split=false;show=false;healSource=null;healIndex=-1;overlay=false;drag=null;
 p=a;s=p.state;ratio='Free';maskId=s.masks.at(-1)?.id;
 zoom=0;pan=[0,0];film();historyButtons();$('#name').textContent=p.name;
 $('#strip .selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
 try{
  const im=await loadImage(a.url);
  if(seq!==loading)return;
  const bitmap=await createImageBitmap(im);
  if(seq!==loading){bitmap.close();return}
  source=im;p.w=im.naturalWidth;p.h=im.naturalHeight;send({bitmap});ready=true;
  saveStore('selection',p.id);if(['crop','heal','masks','history'].includes(tool))tool='edit';
  build();meta();layout();requestRender()
 }catch(e){if(seq!==loading)return;toast('Unable to open this file. Try a JPEG, PNG or WebP photo.',5000);if(a.id!=='demo0')choose(photos.find(v=>v.id==='demo0'))}
}
const importFiles=importPhotos;

const sections={
 Light:['light','exposure','contrast','highlights','shadows','whites','blacks'],
 Color:['color','temp','tint','vibrance','saturation','bw','wb'],
 'Tone Curve':['curve','curves','zone','curveSat'],'Color Mixer':['edit','mix','monoMix'],'Point Color':['drop','points'],'Color Grading':['presets','grades','blending','balance'],
 Effects:['effects','texture','clarity','dehaze','vignette','midpoint','feather','grain','grainSize','roughness','glow','glowSize','glowThreshold','roundness','protect','style'],
 Detail:['detail','sharpen','radius','masking','noise','colorNoise','fineDetail','noiseDetail','noiseContrast','colorDetail','smoothness'],
 Optics:['optics','distortion','redFringe','blueFringe','purple','purpleHue','green','greenHue','lensShade','lensCenter'],
 Geometry:['geometry','vertical','horizontal','aspect','scale','shiftX','shiftY','constrain','guideX','guideY'],
 Calibration:['edit','calibration','shadowTint'],Profile:['camera','profile','profileAmount']
};
const display={grainSize:'Size',fineDetail:'Sharpening detail',noiseDetail:'Luminance detail',noiseContrast:'Luminance contrast',colorDetail:'Color detail',smoothness:'Smoothness',glowSize:'Radius',glowThreshold:'Threshold',glow:'Glow',green:'Green amount',purple:'Purple amount',lensShade:'Lens vignetting',lensCenter:'Midpoint',purpleHue:'Purple hue',greenHue:'Green hue',protect:'Highlights',shadowTint:'Shadows tint',curveSat:'Refine saturation',profileAmount:'Profile amount',colorizeHue:'Tint hue',colorize:'Tint amount',moire:'Moiré reduction',soften:'Blur',temp:'Temperature',sharpen:'Sharpening',noise:'Noise reduction',colorNoise:'Color noise reduction',redFringe:'Red / cyan fringe',blueFringe:'Blue / yellow fringe',shiftX:'X offset',shiftY:'Y offset',angle:'Straighten',softness:'Feather',size:'Brush size',center:'Brightness',range:'Range',wb:'White balance'};
function label(k){return display[k]||k.charAt(0).toUpperCase()+k.slice(1)}
const boundaries={rotation:[-180,180],hue:[-180,180],colorizeHue:[0,359],profileAmount:[0,200],purpleHue:[200,359],greenHue:[40,200],exposure:[-5,5,.01],angle:[-45,45,.1],scale:[50,160],radius:[.5,3,.1],sharpen:[0,150],size:[.5,40,.5],...Object.fromEntries(['grainSize','roughness','protect','glow','glowThreshold','glowSize','lensCenter','fineDetail','noiseDetail','noiseContrast','colorDetail','smoothness','purple','green','density','curveSat','colorize','soften','moire','defringe','masking','noise','colorNoise','flow','softness','opacity','blending','grain','midpoint','feather','amount','center','range'].map(n=>[n,[0,100]]))};
const gradients={temp:'#548cff,#929297,#f7bd40',tint:'#44cb82,#929297,#dc61e3',vibrance:'#777883,#aa8d95,#ef8584',saturation:'#fa7777,#eec664,#89d574,#56c3cd,#706ffe,#dc5bdf',rainbow:'#ff4848,#eef348,#48ff48,#42fffc,#4d50ff,#ff48ff,#ff4848'};
const mask=()=>s.masks.find(m=>m.id===maskId);
function binding(key){
 const keys=key.split('.');let obj=keys[0]==='local'?mask():keys[0]==='part'?activePart():keys[0]==='option'?opts:s;
 if(obj!==s)keys.shift();
 while(keys.length>1)obj=obj[keys.shift()];
 return [obj,keys[0]]
}
function formatted(x,step,signed){return (x>0&&signed?'+':'')+(+x).toFixed(step==.01?2:step==.1||step==.5?1:0)}
function slide(key,name,bounds,gradient){
 const [obj,k]=binding(key),[min,max,step=1]=bounds||boundaries[k]||[-100,100],v=obj[k],title=name||label(k),pct=x=>100*(x-min)/(max-min),start=pct(clamp(0,min,max));
 const grad=gradient||gradients[k],custom=grad?';--gradient:linear-gradient(90deg,'+grad+')':'';
 const val=formatted(v,step,min<0);
 const common='aria-label="'+title+'" min="'+min+'" max="'+max+'" step="'+step+'"';
 return '<div class="slider" data-key="'+key+'" data-title="'+title+'"><div class="between"><span title="Double-click to reset">'+title+'</span><input class="number" type="number" '+common+' value="'+val.replace('+','')+'"></div><input type="range" '+common+' value="'+v+'" style="--lo:'+Math.min(pct(v),start)+'%;--hi:'+Math.max(pct(v),start)+'%'+custom+'"></div>'
}
const sliders=(keys,prefix='')=>keys.map(k=>slide(prefix+k)).join('');
function act(id,text,ic='',cls='',tip=''){return '<button data-act="'+id+'" class="'+cls+'" title="'+esc(tip||text)+'">'+(ic?icon(ic):'')+text+'</button>'}
const select=(id,arr,val)=>'<select aria-label="'+id+'" id="'+id+'">'+arr.map(v=>'<option '+(v===val?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
function check(id,text,val){return '<label class="check"><input type="checkbox" id="'+id+'" '+(val?'checked':'')+'>'+text+'</label>'}
function group(id,arr,at){return '<div class="group">'+arr.map((n,i)=>'<button data-'+id+'="'+i+'" class="'+(i===at?'on':'')+'">'+n+'</button>').join('')+'</div>'}
function swatches(id,cols,at,titles){return '<div class="swatches">'+cols.map((c,i)=>'<button data-'+id+'="'+i+'" title="'+titles[i]+'" aria-label="'+titles[i]+'" style="--swatch:'+c+'" class="'+(at===i?'on':'')+'"></button>').join('')+'</div>'}
function sectionContent(title,keys){
 const special=studioSection(title);if(special!=null)return special;
 if(title==='Color')return '<div class="field wb"><label for="white">White balance</label>'+select('white',['As Shot','Auto','Daylight','Cloudy','Shade','Tungsten','Fluorescent','Flash','Custom'],s.wb)+act('pick','','drop',pick==='wb'?'on':'','Sample white balance')+'</div>'+sliders(keys.slice(0,4));
 if(title==='Tone Curve')return curveOptions()+group('channel',['RGB','Red','Green','Blue'],channel)+'<canvas id="curve" width="560" height="420"></canvas><div class="between"><span class="help">Click to add · Double-click to remove</span>'+act('clearChannel','','reset','mini','Reset channel')+'</div>'+slide('curveSat')+zoneControls();
 if(title==='Color Mixer')return mixTools()+swatches('hue',colors,hue,['Red','Orange','Yellow','Green','Aqua','Blue','Purple','Magenta'])+['Hue','Saturation','Luminance'].map((n,i)=>slide('mix.'+hue+'.'+i,n,null,i===0?colors[(hue+7)%8]+','+colors[hue]+','+colors[(hue+1)%8]:i===1?'#727272,'+colors[hue]:'#232323,'+colors[hue]+',#eeeeee')).join('');
 if(title==='Color Grading')return group('grade',['Shadows','Mids','Highlights','Global'],grade)+'<canvas id="wheel" width="380" height="380"></canvas>'+slide('grades.'+grade+'.0','Hue',[0,359],gradients.rainbow)+slide('grades.'+grade+'.1','Saturation',[0,100])+slide('grades.'+grade+'.2','Luminance')+sliders(['blending','balance']);
 if(title==='Calibration')return slide('shadowTint')+['Red primary','Green primary','Blue primary'].map((n,i)=>'<h3>'+n+'</h3>'+slide('calibration.'+i*2,'Hue')+slide('calibration.'+(i*2+1),'Saturation')).join('');
 return sliders(keys)
}
function editPanel(){
 const profile='<section class="profileRow"><div class="profileQuick"><label for="profile">Profile</label>'+select('profile',profiles,s.profile)+'<button type="button" data-act="mono" aria-pressed="'+s.bw+'" title="Black & white (V)">B&amp;W</button></div>'+
 (s.profile==='Standard'?'':'<div class="content">'+slide('profileAmount')+'<div class="row">'+act('standard','Reset profile','reset','mini')+'<button class="bypass" data-bypass="Profile" title="Hold to preview without profile">'+icon('eye',15)+'</button></div></div>')+'</section>';
 return profile+Object.entries(sections).filter(([title])=>title!=='Profile').map(([title,[ic,...keys]])=>{
  const changed=keys.some(k=>JSON.stringify(s[k])!==JSON.stringify(neutral[k]));
  return '<section class="'+(expanded.has(title)?'':'closed')+'"><div class="sectionTop"><button class="toggle" data-section="'+title+'" aria-expanded="'+expanded.has(title)+'">'+icon(ic)+title+icon('up',16)+'</button>'+'<button class="bypass" data-bypass="'+title+'" title="Hold to preview without '+title+'" aria-label="Preview without '+title+'" '+(!changed?'hidden':'')+'>'+icon('eye',15)+'</button>'+(title==='Light'?act('auto','Auto','','auto','Auto light'):'')+'<button class="mini" data-reset="'+title+'" title="Reset '+title+'" '+(!changed?'hidden':'')+'>'+icon('reset')+'</button></div><div class="content">'+(expanded.has(title)?sectionContent(title,keys):'')+'</div></section>'
 }).join('')
}
function resetButtons(){
 for(const b of $$('[data-reset],[data-bypass]'))b.hidden=!sections[b.dataset.reset||b.dataset.bypass].slice(1).some(k=>JSON.stringify(s[k])!==JSON.stringify(neutral[k]))
}
const presets=[
 ['Clean Light',{exposure:.25,contrast:10,shadows:28,highlights:-25,vibrance:12}],
 ['Golden Hour',{temp:27,tint:8,contrast:12,shadows:8,highlights:-18,blacks:-10,vignette:-18}],
 ['Nordic',{temp:-23,contrast:20,saturation:-28,shadows:18,blacks:-17,dehaze:12}],
 ['Soft Film',{contrast:-12,temp:13,blacks:31,highlights:-24,saturation:-22,grain:28}],
 ['Deep Teal',{temp:-16,contrast:18,blacks:-15,grades:[[190,35,0],[180,9,0],[34,38,5],[0,0,0]]}],
 ['Silver Gelatin',{bw:true,contrast:28,highlights:-12,shadows:10,grain:17}],
 ['Vivid',{vibrance:44,contrast:15,dehaze:14,whites:7}],
 ['Matte Rose',{tint:25,highlights:-20,blacks:22,vignette:-20,saturation:-19}]
];
function look(state){return Object.fromEntries(Object.values(sections).flatMap(a=>a.slice(1)).map(k=>[k,copy(state[k])]))}
function presetPanel(){
 return '<div class="between"><h2>Presets</h2>'+act('savePreset','Save preset','plus','secondary')+'</div>'+presetTools()+'<div class="tiles">'+[...presets,...custom].map(([n],i)=>'<button class="tile" data-preset="'+i+'"><img alt="" src="'+p.url+'"><span>'+esc(n)+'</span></button>').join('')+'</div>'+(custom.length?act('managePresets','Manage presets','','secondary wide'):'')
}
function presetImages(){
 if(!ready||!before.width)return;
 const thumb=document.createElement('canvas');thumb.width=160;thumb.height=105;const k=Math.max(160/before.width,105/before.height);
 thumb.getContext('2d').drawImage(before,(160-before.width*k)/2,(105-before.height*k)/2,before.width*k,before.height*k);
 const engine=createEngine();engine.load(thumb);const dst=document.createElement('canvas');dst.width=160;dst.height=105;
 $$('[data-preset] img').forEach((im,i)=>{
  const out=engine.render({s:{...defaults(),...[...presets,...custom][i][1]},W:160,H:105,c:full});
  getCtx(dst).putImageData(out.out,0,0);im.src=dst.toDataURL('image/jpeg',.87)
 })
}
function cropPanel(){return '<div class="between"><h2>Crop & rotate</h2>'+act('resetCrop','Reset','','auto')+'</div><div class="field"><label for="ratio">Aspect ratio</label>'+select('ratio',['Free','Original','1:1','4:5','5:4','3:2','2:3','16:9','9:16','4:3','3:4',...[ratio].filter(v=>!['Free','Original','1:1','4:5','5:4','3:2','2:3','16:9','9:16','4:3','3:4'].includes(v))],ratio)+'</div><div class="group">'+act('ccw','','undo','','Rotate left')+act('cw','','redo','','Rotate right')+act('flipX','','flip',s.flipX?'on':'','Flip horizontally')+act('flipY','','flip',s.flipY?'on':'','Flip vertically').replace('<svg ','<svg style="transform:rotate(90deg)" ')+'</div>'+slide('angle')+sliderExtras()+'<p class="help">Drag a corner to resize, or drag inside the grid to move your crop.</p>'+act('done','Done','check','btn primary wide')}
const maskTypes={brush:'Brush',linear:'Linear gradient',radial:'Radial gradient',luminance:'Luminance range',sample:'Color range'};
function masksPanel(){return maskPanel()}
function healPanel(){return repairPanel()}
function build(){
 const active=document.activeElement;
 const focusKey=active?.dataset&&(panel.contains(active)||$('#rail').contains(active))?
  ['section','act','hue','grade','channel','reset','paint','heal'].find(k=>active.hasAttribute('data-'+k)):null;
 const focusId=active?.id&&panel.contains(active)?active.id:null;
 $('#rail').innerHTML=tools.map(k=>(k==='history'?'<i class="sep"></i>':'')+act(k,labels[k],k,tool===k?'on':'' )).join('')+act('help','','help','','Help & shortcuts (?)');
 $('[data-act=compare]').classList.toggle('on',split);
 $('#histogram').hidden=tool!=='edit';
 if(tool==='edit')panel.innerHTML=rawPanel()+editPanel();
 else panel.innerHTML='<div class="tool">'+(tool==='crop'?cropPanel():tool==='presets'?presetPanel():tool==='masks'?masksPanel():tool==='heal'?healPanel():versionButtons()+p.steps.map((item,i)=>act('step-'+i,esc(item.name),i===p.index?'check':'','menuItem '+(i===p.index?'on':''))).reverse().join(''))+'</div>';
 $('#rail button.on')?.setAttribute?.('aria-current','true');
 $('[data-act=compare]').setAttribute?.('aria-pressed',String(split));
 if(focusId)document.getElementById(focusId)?.focus({preventScroll:true});
 else if(focusKey)$$('#panels button,#rail button').find(b=>b.dataset[focusKey]===active.dataset[focusKey])?.focus({preventScroll:true});
 drawCurve();drawWheel();if(tool==='presets')presetImages()
}
function switchTool(k){
 if(!ready)return;
 if(tool==='crop'||k==='crop'){zoom=0;pan=[0,0]}
 if(k!==tool){visualPoint=false;showSpots=false;bypass='';presetBlend=null}tool=k;overlay=false;pick='';split=false;show=false;brushPos=null;healSource=null;
 if(tool==='masks'&&!mask())maskId=s.masks.at(-1)?.id;
 build();aside.scrollTop=0;layout();requestRender()
}

const curvePad=12;
function drawCurve(){
 const c=$('#curve');if(!c)return;
 const ctx=getCtx(c),W=c.width-2*curvePad,H=c.height-2*curvePad,pts=s.curves[channel],lut=spline(pts,true);
 ctx.save();ctx.fillStyle='#141519';ctx.fillRect(0,0,c.width,c.height);ctx.translate(curvePad,curvePad);
 ctx.strokeStyle='#2b2c34';ctx.lineWidth=2;ctx.strokeRect(0,0,W,H);
 ctx.strokeStyle='#393a41';ctx.lineWidth=2;ctx.beginPath();
 for(let i=1;i<=3;i++){ctx.moveTo(i*W/4,0);ctx.lineTo(i*W/4,H);ctx.moveTo(0,i*H/4);ctx.lineTo(W,i*H/4)}
 ctx.moveTo(0,H);ctx.lineTo(W,0);ctx.stroke();
 ctx.beginPath();ctx.strokeStyle=['white',colors[0],colors[3],colors[5]][channel];ctx.lineWidth=4;
 lut.forEach((y,x)=>{let n=x;for(let j=0;j<4;j++){const f=clamp(1-Math.abs(x/255-(j+.5)*.25)/.25);n+=s.zone[j]*.35*f*f*(3-2*f)*clamp(Math.min(x,255-x)*12/255)}ctx.lineTo(x*W/255,H-lut[clamp(Math.round(n),0,255)]*H/255)});ctx.stroke();
 for(const [x,y] of pts){ctx.beginPath();ctx.arc(x*W/255,H-y*H/255,8,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.restore()
}
let wheelPixels;
function drawWheel(){
 const c=$('#wheel');if(!c)return;
 const ctx=getCtx(c),r=c.width/2;
 if(!wheelPixels||wheelPixels.width!==c.width){
  const pixels=ctx.createImageData(c.width,c.height),d=pixels.data;
  for(let y=0,i=0;y<c.height;y++)for(let x=0;x<c.width;x++,i+=4){
   const dx=x+.5-r,dy=y+.5-r,dist=Math.hypot(dx,dy);
   if(dist>r+.5)continue;
   const hue=(Math.atan2(dy,dx)*180/Math.PI+360)%360,t=clamp(dist/(r-14));
   for(let k=0;k<3;k++){
    const v=clamp(Math.abs((hue+(3-k)*120)%360/60-3)-1);
    d[i+k]=138+t*(v*190-91)
   }
   d[i+3]=255*clamp(r+.5-dist)
  }
  wheelPixels=pixels
 }
 ctx.putImageData(wheelPixels,0,0);
 const [h,t]=s.grades[grade];const a=h*Math.PI/180;
 const dist=t*(r-14)/100;
 ctx.beginPath();ctx.arc(r+Math.cos(a)*dist,r+Math.sin(a)*dist,10,0,2*Math.PI);ctx.strokeStyle='#161616';ctx.lineWidth=8;ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=4;ctx.stroke()
}
function norm(e,el){
 const r=el.getBoundingClientRect(),pad=el.id==='curve'?curvePad:0;
 const u=pad?pad/el.width:0,v=pad?pad/el.height:0;
 return [clamp(((e.clientX-r.left)/r.width-u)/(1-2*u)),clamp(((e.clientY-r.top)/r.height-v)/(1-2*v))]
}
function moveGraph(e){
 const [x,y]=norm(e,drag.el);
 if(drag.kind==='wheel'){
  const g=s.grades[grade];g[0]=Math.round(Math.atan2(y-.5,x-.5)*180/Math.PI+360)%360;g[1]=Math.round(clamp(Math.hypot(x-.5,y-.5)*2/(1-28/drag.el.width))*100);
  for(let i=0;i<2;i++)updateSlider($('[data-key="grades.'+grade+'.'+i+'"]'),g[i]);drawWheel()
 }else{
  const pts=s.curves[channel],i=drag.i;
  pts[i]=[!i?0:i===pts.length-1?255:clamp(Math.round(x*255),pts[i-1][0]+1,pts[i+1][0]-1),Math.round((1-y)*255)];drawCurve()
 }
 requestRender(true)
}
panel.addEventListener('pointerdown',e=>{
 if(e.target.closest('[data-bypass]')){const el=e.target.closest('[data-bypass]');e.preventDefault();el.setPointerCapture(e.pointerId);bypass=el.dataset.bypass;requestRender();return}
 if(e.target.id==='wheel')drag={kind:'wheel',el:e.target};
 else if(e.target.id==='curve'){
  const [u,v]=norm(e,e.target),x=Math.round(u*255),y=Math.round((1-v)*255),pts=s.curves[channel];
  let i=pts.findIndex(p=>Math.abs(p[0]-x)<8);
  if(i===-1){i=pts.findIndex(p=>p[0]>x);pts.splice(i,0,[x,y])}
  drag={kind:'curve',i,el:e.target}
 }else return;
 e.preventDefault();e.target.setPointerCapture(e.pointerId);moveGraph(e)
});
panel.addEventListener('dblclick',e=>{
 if(e.target.id==='curve'){
  const [x]=norm(e,e.target);s.curves[channel]=s.curves[channel].filter(([a])=>a===0||a===255||Math.abs(a-255*x)>=8);
  drawCurve();commit('Remove curve point');resetButtons();return
 }
 const row=e.target.closest('.slider');if(!row)return;
 const key=row.dataset.key,[obj,k]=binding(key);
 const v=sliderDefault(key,obj,k);
 updateSlider(row,v);changeSlider(row,true)
});
function updateSlider(row,v){
 const el=row.querySelector('[type=range]'),n=row.querySelector('.number');el.value=v;
 const pct=x=>100*(x-el.min)/(el.max-el.min),a=pct(clamp(0,+el.min,+el.max)),b=pct(+el.value);
 el.style.setProperty('--lo',Math.min(a,b)+'%');el.style.setProperty('--hi',Math.max(a,b)+'%');
 if(document.activeElement!==n)n.value=formatted(el.value,el.step,false)
}
function changeSlider(row,done=false){
 const key=row.dataset.key,[obj,k]=binding(key),v=+row.querySelector('[type=range]').value;
 obj[k]=v;
 if(obj===s&&['temp','tint'].includes(k)){s.wb='Custom';if($('#white'))$('#white').value='Custom'}
 if(obj===opts){drawGuides();return}
 if(key.startsWith('zone.'))drawCurve();
 if(key.startsWith('grades'))drawWheel();resetButtons();
 if(done)commit(row.dataset.title+'  '+v);else requestRender(true)
}
for(const type of ['input','change'])panel.addEventListener(type,e=>{
 const row=e.target.closest('.slider');if(!row)return;
 if(e.target.classList.contains('number')&&type==='input'&&(e.target.value===''||e.target.validity.rangeOverflow||e.target.validity.rangeUnderflow))return;
 updateSlider(row,e.target.value||0);changeSlider(row,type==='change');
 if(type==='change'&&e.target.classList.contains('number'))e.target.value=row.querySelector('[type=range]').value
});
function statistics(){
 const a=getCtx(before).getImageData(0,0,before.width,before.height).data;
 const bins=new Uint32Array(256),rgb=[0,0,0];let count=0;
 for(let i=0;i<a.length;i+=16){
  if(!a[i+3])continue;
  count++;bins[Math.round(.2126*a[i]+.7152*a[i+1]+.0722*a[i+2])]++;
  for(let k=0;k<3;k++)rgb[k]+=a[i+k]
 }
 const q=x=>{let t=0;for(let j=0;j<256;j++)if((t+=bins[j])>=x*count)return j;return 255};
 return [q(.01),q(.5),q(.99),rgb.map(v=>v/(count||1))]
}
function whitePoint([r,g,b]){

 r=Math.max(1,r);g=Math.max(1,g);b=Math.max(1,b);
 s.temp=clamp(Math.round(Math.log2(b/r)/.016),-100,100);s.tint=clamp(Math.round(Math.log2(g/Math.sqrt(r*b))/.01),-100,100)
}
function autoLight(){
 const [l,m,h]=statistics();
 Object.assign(s,{exposure:Math.round(clamp(Math.log2(113/Math.max(18,m))*.66,-1.5,1.5)*100)/100,contrast:Math.round(clamp((229-h+l)*.22,2,28)),highlights:Math.round(clamp((214-h)*.8,-45,0)),shadows:Math.round(clamp((96-m)*.28+17,6,46)),whites:Math.round(clamp((243-h)*.7,-14,25)),blacks:Math.round(clamp((6-l)*1.4,-22,8))});
 commit('Auto light',true)
}
function addMask(type){
 const a=newMask(type),id=a.id;s.masks.push(a);partIndex=-1;
 maskId=id;overlay=true;opts.eraser=false;commit('Add '+maskTypes[type],true);layout()
}
function imagePoint(e){
 const [x,y]=norm(e,frame),c=tool==='crop'?full:s.crop;
 return [x*c.w+c.x,y*c.h+c.y]
}
function sample(e,can){
 const [x,y]=norm(e,frame),w=Math.min(5,can.width),h=Math.min(5,can.height);
 const a=getCtx(can).getImageData(clamp(Math.floor(x*can.width)-2,0,can.width-w),clamp(Math.floor(y*can.height)-2,0,can.height-h),w,h).data;
 return [0,1,2].map(k=>{let n=0;for(let i=k;i<a.length;i+=4)n+=a[i];return Math.round(n/(w*h))})
}
function drawGuides(){
 if(!ready)return;
 const w=frame.clientWidth,h=frame.clientHeight;if(!w||!h)return;
 const ratioScale=Math.min(2,4000/Math.max(w,h));
 guide.width=Math.ceil(w*ratioScale);guide.height=Math.ceil(h*ratioScale);
 const ctx=getCtx(guide);ctx.scale(ratioScale,ratioScale);
 if(show||split)return;
 ctx.strokeStyle='white';ctx.lineWidth=1.25;ctx.shadowColor='#0009';ctx.shadowBlur=2;
 const circle=(x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,Math.max(.1,r),0,2*Math.PI);if(color){ctx.fillStyle=color;ctx.fill()}ctx.stroke()};
 const line=(x,y,a,b)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()};
 const c=s.crop,wx=w/c.w,hy=h/c.h,xy=(x,y)=>[(x-c.x)*wx,(y-c.y)*hy];
 if(tool==='crop'){
  const x=c.x*w,y=c.y*h,W=c.w*w,H=c.h*h;ctx.fillStyle='#08090cb5';ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(x,y,W,H);ctx.fill('evenodd');ctx.strokeRect(x,y,W,H);
  gridLines(line,x,y,W,H)
  ctx.lineWidth=5;for(let a of [0,1])for(let b of [0,1]){const i=x+a*W,j=y+b*H;line(i,j,i+16*(1-2*a),j);line(i,j,i,j+16*(1-2*b))}
 }else if(tool==='heal'){
  s.heals.forEach((p,i)=>{
   const [x,y]=xy(p.x,p.y),[a,b]=xy(p.sx,p.sy);
   if(i===healIndex){circle(x,y,p.r*wx);if(p.eye)return;line(x,y,a,b);circle(a,b,p.r*wx);circle(a,b,4,'#9989ff')}else circle(x,y,4,'#2229')
  });
  if(healSource)circle(...xy(...healSource),5,'#a492ff')
 }else if(tool==='masks'&&mask()){
  const m=activePart();
  if(m.line){const [a,b,c,d]=m.line,[x,y]=xy(a,b),[u,v]=xy(c,d);
   if(m.type==='radial'){ctx.beginPath();ctx.ellipse(x,y,Math.abs(u-x),Math.abs(v-y),(m.rotation||0)*Math.PI/180,0,Math.PI*2);ctx.stroke()}
   else{
    const dx=v-y,dy=x-u,den=Math.hypot(dx,dy)||1;
    for(const f of [0,.5,1]){const i=x+(u-x)*f,j=y+(v-y)*f;ctx.setLineDash(f===.5?[5,5]:[]);line(i-2000*dx/den,j-2000*dy/den,i+2000*dx/den,j+2000*dy/den)}
   }
   ctx.setLineDash([]);line(x,y,u,v);circle(x,y,6,'#9280ff');circle(u,v,5,'#333')
  }
  if(drag?.kind==='brush'){
   const b=drag.stroke;
   ctx.shadowBlur=0;ctx.lineWidth=b.r*wx*2;ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle=b.erase?'#2228':'#ff435671';ctx.beginPath();
   b.points.forEach(([x,y])=>ctx.lineTo(...xy(x,y)));ctx.stroke();ctx.lineWidth=1.25;ctx.strokeStyle='white'
  }
 }
 drawRulers(line,circle,xy,w,h);
 if(brushPos&&!pick&&(tool==='heal'||(tool==='masks'&&activePart()?.type==='brush')))circle(...xy(...brushPos),opts.size*wx/200)
}
function cropRatio(){
 if(ratio==='Free')return 0;
 if(ratio==='Original')return 1;
 const [a,b]=ratio.split(':').map(Number),[w,h]=dimensions(full);return a*h/(b*w)
}
function changeRatio(){
 ratio=$('#ratio').value;const r=cropRatio();if(r){const w=Math.min(1,r),h=w/r;s.crop={x:(1-w)/2,y:(1-h)/2,w,h}}
 commit('Crop '+ratio)
}
function moveCrop(e){
 const [x,y]=imagePoint(e),{start,initial:c,corner}=drag;
 if(!corner){s.crop.x=clamp(c.x+x-start[0],0,1-c.w);s.crop.y=clamp(c.y+y-start[1],0,1-c.h)}
 else{
  const [i,j]=corner,ax=c.x+(1-i)*c.w,ay=c.y+(1-j)*c.h,r=cropRatio();
  let w=clamp((x-ax)*(i?1:-1),.025,i?1-ax:ax),h=clamp((y-ay)*(j?1:-1),.025,j?1-ay:ay);
  if(r){w=Math.min(Math.max(w,h*r),i?1-ax:ax,(j?1-ay:ay)*r);h=w/r}
  s.crop={x:i?ax:ax-w,y:j?ay:ay-h,w,h}
 }
 drawGuides();meta()
}
function rotate(q){
 // Preserve the source locations of repairs and masks through rotations.
 const map=(x,y)=>q==='flipX'?[1-x,y]:q==='flipY'?[x,1-y]:q===1?[1-y,x]:[y,1-x];
 const f=typeof q==='number'?dimensions(full)[0]/dimensions(full)[1]:1;
 for(const m of s.masks.flatMap(v=>[v,...(v.parts||[])])){
  if(m.rotation&&typeof q!=='number')m.rotation=-m.rotation;
  if(m.line)m.line=[...map(...m.line),...map(m.line[2],m.line[3])];
  m.strokes.forEach(b=>{b.points=b.points.map(([x,y])=>map(x,y));b.r*=f})
 }
 for(const p of s.heals){[p.x,p.y]=map(p.x,p.y);[p.sx,p.sy]=map(p.sx,p.sy);p.r*=f}
 const c=s.crop,[x,y]=map(c.x,c.y),[u,v]=map(c.x+c.w,c.y+c.h);s.crop={x:Math.min(x,u),y:Math.min(y,v),w:Math.abs(x-u),h:Math.abs(y-v)};
 if(typeof q==='number'){s.turn=(s.turn+q+4)%4;[s.flipX,s.flipY]=[s.flipY,s.flipX];ratio='Free'}else s[q]=!s[q];
 layout();commit('Rotate or flip',true)
}

frame.addEventListener('pointerdown',e=>{
 if(!ready||exporting||e.button===2)return;
 e.preventDefault();frame.setPointerCapture(e.pointerId);
 const start=imagePoint(e),[x,y]=start,wx=frame.clientWidth/s.crop.w,hy=frame.clientHeight/s.crop.h;
 const near=(a,b,r=15)=>Math.hypot((a-x)*wx,(b-y)*hy)<r;
 if(e.target.closest('#divide'))drag={kind:'divide'};
 else if(!space&&e.button!==1&&studioPick(e,start))return;
 else if(pick==='wb'){
  whitePoint(sample(e,before));s.wb='Custom';pick='';commit('White balance sample',true);layout()
 }else if(space||e.button===1||split||!['crop','masks','heal'].includes(tool)){
  drag={kind:'pan',x:e.clientX,y:e.clientY,pan,start:norm(e,frame)}
 }else if(tool==='crop'){
  const c=s.crop;let corner;
  for(const i of [0,1])for(const j of [0,1])if(Math.hypot((x-c.x-i*c.w)*frame.clientWidth,(y-c.y-j*c.h)*frame.clientHeight)<28)corner=[i,j];
  drag={kind:'crop',corner,initial:copy(c),start}
 }else if(tool==='heal'){
  if(pick==='source'||e.altKey){healSource=start;pick='';build();layout();toast('Source selected. Click a spot to repair.');return}
  const a=s.heals[healIndex];if(a&&!a.eye&&near(a.sx,a.sy,Math.max(12,a.r*wx))){drag={kind:'healSource',a};return}
  const i=s.heals.findIndex(b=>near(b.x,b.y));if(i>=0){healIndex=i;drawGuides();return}
  const r=opts.size/200,[sx,sy]=healSource||[clamp(x+(x>.5?-1:1)*r*2.5),y];
  s.heals.push({x,y,sx,sy,r,feather:opts.softness,opacity:opts.opacity,heal:opts.mode==='Heal',eye:opts.mode.endsWith('eye')?opts.mode:''});
  healSource=null;healIndex=s.heals.length-1;commit(opts.mode+' spot',true)
 }else if(tool==='masks'){
  const m=activePart();if(!m){toast('Choose a mask tool first.');return}
  if(m.type==='brush'){
   const b={r:opts.size/200,f:opts.softness,flow:opts.flow,erase:opts.eraser||e.altKey,points:[start]};m.strokes.push(b);drag={kind:'brush',stroke:b}
  }else if(m.type==='sample'){m.sample=sample(e,before);commit('Sample color',true)}
  else if(m.type!=='luminance'){
   if(m.line&&near(...m.line.slice(0,2)))drag={kind:'moveMask',start,line:copy(m.line)};
   else{if(!m.line||!near(m.line[2],m.line[3]))m.line=[x,y,x,y];drag={kind:'gradient'}}
  }
 }
});
frame.addEventListener('pointerleave',()=>{brushPos=null;drawGuides()});
window.addEventListener('pointermove',e=>{
 if(!ready)return;
 const [x,y]=imagePoint(e);
 if(!drag){
  if(e.target===guide&&(tool==='masks'||tool==='heal')){brushPos=[x,y];drawGuides()}
  if(tool==='crop'&&e.target===guide){
   const c=s.crop,i=x>c.x+c.w/2?1:0,j=y>c.y+c.h/2?1:0;
   frame.style.cursor=Math.hypot((x-c.x-i*c.w)*frame.clientWidth,(y-c.y-j*c.h)*frame.clientHeight)<28?(i===j?'nwse-resize':'nesw-resize'):'move'
  }
  return
 }
 const d=drag;
 if(studioMove(d,e,x,y))return;
 if(d.kind==='curve'||d.kind==='wheel'){moveGraph(e);return}
 if(d.kind==='pan'){pan=[d.pan[0]+e.clientX-d.x,d.pan[1]+e.clientY-d.y];layout();return}
 if(d.kind==='divide'){cut=clamp(norm(e,frame)[0],.02,.98);layout();return}
 if(d.kind==='crop'){moveCrop(e);return}
 if(d.kind==='brush'){
  brushPos=[x,y];const last=d.stroke.points.at(-1);
  if(Math.hypot(last[0]-x,last[1]-y)>.001)d.stroke.points.push([x,y])
 }
 if(d.kind==='gradient'){activePart().line[2]=x;activePart().line[3]=y}
 if(d.kind==='moveMask')activePart().line=d.line.map((v,i)=>v+(i%2?y-d.start[1]:x-d.start[0]));
 if(d.kind==='healSource'){d.a.sx=x;d.a.sy=y}
 if(['gradient','moveMask','healSource'].includes(d.kind))requestRender(true);
 drawGuides()
});
function endDrag(e){
 if(bypass){bypass='';requestRender()}
 if(!drag)return;
 const d=drag;drag=null;
 if(studioEnd(d,e))return;
 if(d.kind==='pan'){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<4&&!space&&!split)setZoom(zoom?0:(fit>.8?fit*2:1),d.start);return}
 if(d.kind==='divide')return;
 if(d.kind==='gradient'){
  const t=activePart().line;if(t[0]===t[2]&&t[1]===t[3]){t[2]+= .18;t[3]+=.18}
 }
 commit(({crop:'Crop',curve:'Tone curve',wheel:'Color grading',gradient:'Gradient',brush:'Brush stroke',moveMask:'Move mask',healSource:'Move source'})[d.kind]);resetButtons()
}
window.addEventListener('pointerup',endDrag);window.addEventListener('pointercancel',endDrag);
stage.addEventListener('wheel',e=>{if(!ready)return;e.preventDefault();setZoom((zoom||fit)*(e.deltaY<0?1.15:1/1.15),norm(e,frame))},{passive:false});
strip.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();strip.scrollLeft+=e.deltaY}},{passive:false});
let opener;
function dismissMenu(restore=false){
 if(menu.hidden)return;
 menu.hidden=true;opener?.setAttribute('aria-expanded','false');
 if(restore)opener?.focus({preventScroll:true});
 opener=null;
}
function popup(el,rows){
 opener=el;opener.setAttribute('aria-expanded','true');
 menu.innerHTML=rows.map(row=>row==='-'?'<hr>':act(row[0],row[1]+(row[3]?'<small>'+row[3]+'</small>':''),row[2],'menuItem')).join('');
 menu.hidden=false;const r=el.getBoundingClientRect(),W=menu.offsetWidth,H=menu.offsetHeight;
 menu.style.left=clamp(r.left,6,innerWidth-W-6)+'px';menu.style.top=(r.bottom+H+6>innerHeight?Math.max(6,r.top-H-6):r.bottom+6)+'px';
 menu.querySelector('button')?.focus({preventScroll:true})
}
function modal(title,html,cls=''){
 dismissMenu();dialog.className=cls;dialog.innerHTML='<div class="between"><h2 id="dialogTitle">'+esc(title)+'</h2>'+act('close','','x','','Close')+'</div>'+html;
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0
}
function keylines(rows,keys=false){return rows.map(([left,right])=>'<div class="keyline"><span>'+esc(left)+'</span><span>'+(keys?'<kbd>'+right+'</kbd>':esc(right))+'</span></div>').join('')}
function infoPanel(){
 modal('Photo information','<img alt="" src="'+p.thumb+'">'+keylines([['Filename',p.name],['Original',p.w+' × '+p.h],['Edited',dimensionsLabel()],['Size',$('#meta').lastChild.textContent],['Source',p.file?'Local import':'Sample image'],...rawInfo(p)])+act('organize','Organize photo','edit','secondary wide')+act('duplicate','Duplicate as copy','copy','secondary wide')+(p.file?act('remove','Remove from library','trash','wide'):''))
}
function exportPanel(){
 const [w,h]=dimensions(s.crop);
 modal('Export photo','<div class="field"><label for="outName">File name</label><input id="outName" class="text" value="'+esc(p.name.replace(/\.[^.]+$/,'')+'-edited')+'"></div><div class="field"><label for="format">Format</label>'+select('format',['JPEG','PNG','WebP','TIFF'],'JPEG')+'</div><div id="qualityBox"><div class="between"><label for="quality">Quality</label><span id="qualityVal">95%</span></div><input type="range" id="quality" min="1" max="100" value="95"></div><br><div class="field"><label for="resize">Dimensions</label>'+select('resize',['Full size','Long edge'],'Full size')+'</div><div class="field" id="edgeField" hidden><label for="edge">Long edge (px)</label><input type="number" class="text" id="edge" min="1" max="'+Math.max(w,h)+'" value="'+Math.min(2048,Math.max(w,h))+'"></div>'+check('watermark','Add text watermark',false)+'<input type="text" id="credit" class="text" placeholder="Your name" maxlength="64" hidden>'+sub('Sharpening and watermark',exportExtras('out'))+'<div id="outDim" class="help"></div>'+act('download','Export photo','download','btn primary wide')+act('originalFile','Save untouched original','','wide')+(canDevelop(p)?act('rawNegative','Developed 16-bit TIFF','camera','secondary wide')+'<p class="help">16-bit TIFF uses RAW development only, before cropping and editor adjustments.</p>':''));
 $('#quality').oninput=e=>$('#qualityVal').textContent=e.target.value+'%';
 $('#format').onchange=()=>$('#qualityBox').hidden=['PNG','TIFF'].includes($('#format').value);
 $('#watermark').onchange=()=>$('#credit').hidden=!$('#watermark').checked;
 $('#resize').onchange=()=>{$('#edgeField').hidden=$('#resize').value==='Full size';exportSize()};
 $('#edge').oninput=exportSize;exportSize()
}
function exportSize(){
 const [w,h]=dimensions(s.crop),scale=$('#resize').value==='Full size'?1:clamp(+$('#edge').value,1,Math.max(w,h))/Math.max(w,h);
 const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));
 $('#outDim').textContent=W+' × '+H+' px · sRGB · Metadata removed';
 return {W,H}
}
function saveBlob(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function startExport(){
 const {W,H}=exportSize();if(W*H>64000000||Math.max(W,H)>16384){$('#outDim').textContent='Choose a smaller size, up to 64 MP and 16,384 px per edge.';return}
 const type=$('#format').value.toLowerCase();
 exporting={...exportPrefs('out'),id:++jobId,type:'image/'+type,quality:$('#quality').value/100,name:($('#outName').value.trim().replace(/[\\/:*?"<>|]/g,'_')||'photo')+'.'+(type==='jpeg'?'jpg':type==='tiff'?'tif':type),credit:$('#watermark').checked?$('#credit').value.trim():''};
 requested=false;modal('Exporting photo','<p>Rendering '+W+' × '+H+' pixels…</p><progress style="width:100%"></progress>');dialog.querySelector('button').hidden=true;
 send({id:exporting.id,s:copy(s),W,H,c:s.crop})
}
function failExport(){exporting=false;dialog.close();toast('Could not export this size. Try a shorter long edge.',5000);requestRender()}
async function finishExport({out,error}){
 try{
  if(error)throw Error();
  const {name,type}=exporting;
  const blob=await encodePixels(out,exporting);
  if(!blob)throw Error();
  saveBlob(blob,blob.type===type?name:name.replace(/\.[^.]+$/,'.png'));dialog.close();exporting=false;toast('Export ready · '+bytes(blob.size));requestRender()
 }catch{failExport()}
}

async function action(id,el){
 if(exporting)return;
 if(id==='stopWork'&&processing){processing.stop=true;decodeJob?.();if(el){el.disabled=true;el.textContent='Cancelling…'}return}
 if(processing)return;
 if(id==='import'){dialog.close();$('#files').click();return}
 if(id==='close'){dialog.close();return}
 if(!ready)return;
 if(tools.includes(id))return switchTool(id);
 if(studioAction(id,el)||libraryAction(id,el)||mergeAction(id,el))return;
 if(id.startsWith('add-'))return addMask(id.slice(4));
 if(id.startsWith('step-'))return go(+id.slice(5));
 if(id.startsWith('z-'))return setZoom(+id.slice(2));
 if(id.startsWith('mask-')){pick='';partIndex=-1;maskId=+id.slice(5);build();layout();requestRender();return}
 if(id.startsWith('visible-')){const a=s.masks.find(m=>m.id===+id.slice(8));a.visible=!a.visible;commit('Toggle mask',true);return}
 if(id.startsWith('delete-')){pick='';partIndex=-1;s.masks=s.masks.filter(a=>a.id!==+id.slice(7));maskId=s.masks.at(-1)?.id;commit('Delete mask',true);return}
 if(id.startsWith('delPreset-')){custom.splice(+id.slice(10),1);saveStore('presets',custom);build();return action('managePresets')}
 switch(id){
  case 'more':popup(el,[['storage','Local storage','info'],['reference','Reference view','compare'],['merge','Photo merge','copy'],['organize','Organize photo','edit'],['batch','Batch edit and export','batch','B'],['batchUndo','Undo last batch','undo'],'-',['copy','Copy settings','copy','Ctrl+C'],['paste','Paste settings','paste','Ctrl+V'],['reset','Reset edits','reset'], '-', ['grid','All photos','grid','G'],['info','Photo info','info','I'],['help','Help & shortcuts','help','?'],['checkBrowser','Check this browser','check'],['credits','Decoder notices','info']]);break;
  case 'checkBrowser':return checkBrowser();
  case 'info':infoPanel();break;
  case 'credits':modal('RAW decoder','<pre class="notices">'+esc(rawDecoder.notice)+'</pre>');break;
  case 'develop':rawDialog();break;
  case 'applyRaw':return redevelop({balance:$('#rawWB').value,highlight:$('#rawHi').value,light:$('#rawLight').value,ev:+$('#rawEV').value,quality:$('#rawQuality').value});
  case 'batch':batchPanel();break;
  case 'batchUndo':undoBatch();break;
  case 'help':modal('Help & shortcuts','<p class="help">Drop JPEG, PNG, WebP or camera RAW files onto the editor. Choose Develop RAW to change processing. Press B to apply settings and export a ZIP. Changes are saved in this browser. Double-click a slider to reset it. Scroll over a photo to zoom and drag to pan.</p>'+keylines([['Import','Ctrl + O'],['Batch edit & export','B'],['Export','Ctrl + Shift + E'],['Undo / redo','Ctrl + Z / Ctrl + Y'],['Copy / paste settings','Ctrl + C / V'],['Previous / next','← / →'],['Show original','Hold \\'],['Compare','Y'],['Crop / edit','R / E'],['Mask overlay','O'],['Clipping warnings','J'],['Rate / pick / reject / unflag','0–5 / P / X / U'],['Black & white','V'],['Filmstrip / grid','F / G'],['Focus view','T'],['Fit / actual pixels','0 (Ctrl) / Z']],true));break;
  case 'undo':go(p.index-1);break;
  case 'redo':go(p.index+1);break;
  case 'reset':resetStudio();s=p.state=defaults();maskId=null;healIndex=-1;ratio='Free';switchTool('edit');commit('Reset edits',true);toast('Edits reset · Ctrl+Z to undo');break;
  case 'copy':clipboard=look(s);toast('Copied edit settings');break;
  case 'paste':if(!clipboard){toast('Copy settings from a photo first.');break}Object.assign(s,copy(clipboard));commit('Paste settings',true);toast('Settings applied');break;
  case 'export':exportPanel();break;
  case 'download':startExport();break;
  case 'flag':p.flag=!p.flag;if(p.flag)p.reject=false;film();persist();break;
  case 'strip':$('[data-act=strip]').setAttribute('aria-pressed',!document.body.classList.toggle('hideStrip'));break;
  case 'full':document.body.classList.toggle('focus');break;
  case 'compare':if(['crop','heal','masks'].includes(tool))switchTool('edit');split=!split;cut=.5;build();layout();break;
  case 'zoom':popup(el,[0,.25,.5,.75,1,1.5,2,3,4].map(v=>['z-'+v,v?v*100+'%':'Fit to view',v===zoom?'check':'']));break;
  case 'in':case 'out':setZoom((zoom||fit)*(id==='in'?1.25:.8));break;
  case 'hist':el.setAttribute('aria-expanded',!$('#histogram').classList.toggle('closed'));break;
  case 'dark':case 'bright':{const i=+(id==='bright');clip[i]=!clip[i];el.classList.toggle('on',clip[i]);requestRender();break}
  case 'auto':autoLight();break;
  case 'standard':s.profile='Standard';s.profileAmount=100;commit('Reset profile',true);break;
  case 'mono':s.bw=!s.bw;commit('Black & white',true);break;
  case 'storage':{
   const missing=photos.filter(a=>a.temporary||a.unsaved);
   modal('Local storage','<p>Photos and adjustments stay in this browser on this device. Clearing site data or using a private window can remove your library. Keep your original files and export finished edits.</p>'+
    (missing.length?'<h3>Export before closing</h3><p>Browser storage could not save these photos or edits.</p><div class="filelist">'+missing.map(a=>esc(a.name)).join('<br>')+'</div>'+act('retryStorage','Retry saving','reset','secondary wide'):'')+act('close','Done','','primary btn wide'));break
  }
  case 'retryStorage':{
   const pending=photos.filter(a=>a.temporary||a.unsaved);el.disabled=true;
   for(const a of pending){if(a.temporary)await savePhoto(a);persist(a)}
   dialog.close();storageStatus();toast(pending.some(a=>a.temporary||a.unsaved)?'Some edits are still temporary. Export before closing.':'Saved locally');break
  }
  case 'pick':pick=pick?'':'wb';build();layout();if(pick)toast('Click a neutral gray or white area.');break;
  case 'clearChannel':s.curves[channel]=[[0,0],[255,255]];commit('Reset curve',true);break;
  case 'ccw':case 'cw':case 'flipX':case 'flipY':rotate(id==='cw'?1:id==='ccw'?-1:id);break;
  case 'resetCrop':if(s.flipX)rotate('flipX');if(s.flipY)rotate('flipY');while(s.turn)rotate(-1);s.angle=0;s.crop=copy(full);ratio='Free';commit('Reset crop',true);layout();break;
  case 'done':switchTool('edit');break;
  case 'source':pick=pick?'':'source';build();layout();break;
  case 'clearHeal':s.heals=[];healIndex=-1;commit('Clear repairs',true);break;
  case 'removeHeal':s.heals.splice(healIndex,1);healIndex=s.heals.length-1;commit('Remove repair',true);break;
  case 'newMask':popup(el,Object.entries(maskTypes).map(([k,n])=>['add-'+k,n,paths[k]?k:k==='sample'?'drop':'light']));break;
  case 'savePreset':modal('Save preset','<input id="presetName" maxlength="48" class="text wide" placeholder="Preset name"><p class="help">Includes global edits. Crops, spots and masks stay with the photo.</p>'+act('saveLook','Save preset','','btn primary wide'));$('#presetName').focus();break;
  case 'saveLook':{const name=$('#presetName').value.trim();if(!name){$('#presetName').focus();return}custom.push([name,look(s)]);const ok=saveStore('presets',custom);dialog.close();build();toast(ok?'Preset saved':'Preset available for this session only');break}
  case 'managePresets':modal('Manage presets',custom.map(([n],i)=>act('delPreset-'+i,'Delete '+esc(n),'trash','menuItem')).join('')||'No saved presets.');break;
  case 'duplicate':{
   const old=p;dialog.close();
   const file=new File([p.file||await (await fetch(p.url)).blob()],old.name.replace(/(\.[^.]+)$/,' copy$1'),{type:old.file?.type||'image/jpeg'});
   const added=await importFiles([file]);if(added?.length){if(canDevelop(p)&&canDevelop(old)&&JSON.stringify(old.settings)!==JSON.stringify(p.settings))await redevelop(old.settings);s=p.state=copy(old.state);commit('Copy edits',true)}break}
  case 'remove':modal('Remove photo?','<p>This removes the local copy and its edits from Luma. Your original file stays on your device.</p>'+act('confirmRemove','Remove photo','trash','btn secondary wide'));break;
  case 'confirmRemove':{
   const old=p;
   if(!old.file)return;
   el.disabled=true;
   const removed=await dbRun('delete',old.id);
   if(!removed&&!old.temporary){el.disabled=false;dialog.close();toast('Storage is unavailable. Photo kept in the library.',4500);break}
   dialog.close();photos=photos.filter(a=>a!==old);batchIds.delete(old.id);
   try{localStorage.removeItem('luma.'+old.id)}catch{}
   URL.revokeObjectURL(old.url);await choose(photos[0]);break
  }
 }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button');
 if(!menu.hidden)dismissMenu(menu.contains(el));
 if(!el||exporting)return;const d=el.dataset;
 if(d.act)return action(d.act,el);
 if(processing)return;
 if(!ready)return;
 if(studioClick(d,el))return;
 if(d.photo!==undefined){dialog.close();choose(photos[+d.photo]);return}
 if(d.rating){p.rating=p.rating===+d.rating?0:+d.rating;film();persist();return}
 if(d.section){if(d.section==='Point Color'){visualPoint=false;requestRender()}pick='';if(expanded.has(d.section))expanded.delete(d.section);else expanded.add(d.section);build();return}
 if(d.reset){if(d.reset==='Point Color'){pointIndex=0;visualPoint=false}for(const k of sections[d.reset].slice(1))s[k]=copy(neutral[k]);commit('Reset '+d.reset,true);return}
 if(d.preset!==undefined){
  return setPreset(+d.preset)
 }
 if(d.channel!==undefined)channel=+d.channel;
 else if(d.hue!==undefined)hue=+d.hue;
 else if(d.grade!==undefined)grade=+d.grade;
 else if(d.paint!==undefined)opts.eraser=!!+d.paint;
 else if(d.heal!==undefined){opts.mode=healModes[+d.heal];pick='';healSource=null}
 else return;
 build()
});
panel.addEventListener('change',e=>{
 const el=e.target;
 switch(el.id){
 case 'profile':if(el.value==='Standard')s.profileAmount=100;s.profile=el.value;commit(el.value,true);break;
 case 'style':s[el.id]=el.value;commit(el.value,true);break;
 case 'constrain':s.constrain=el.checked;commit('Constrain crop');resetButtons();break;
 case 'pointView':visualPoint=el.checked;requestRender();break;
 case 'shapeInvert':if(activePart()===mask())mask().baseInvert=el.checked;else activePart().invert=el.checked;commit('Invert component');break;
 case 'spots':showSpots=el.checked;build();requestRender();break;
 case 'gridStyle':gridStyle=el.value;drawGuides();break;
 case 'ratio':changeRatio();break;
 case 'white':{
  s.wb=el.value;
  const pairs={'As Shot':[0,0],Daylight:[6,1],Cloudy:[15,3],Shade:[24,6],Tungsten:[-33,-2],Fluorescent:[-14,17],Flash:[8,4]};
  if(el.value==='Auto')whitePoint(statistics()[3]);else if(pairs[el.value])[s.temp,s.tint]=pairs[el.value];
  commit('White balance · '+el.value,true);break
 }
 case 'overlay':overlay=el.checked;requestRender();break;
 case 'invert':mask().invert=el.checked;commit('Invert mask');break
 }
});
dialog.addEventListener('cancel',e=>{if(exporting||processing)e.preventDefault()});
dialog.addEventListener('click',e=>{
 if(e.target!==dialog||exporting||processing)return;
 const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
});
document.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
 if(dialog.open){if($('#batchBoard')&&ctrl&&k==='a'&&!e.target.matches('input,select')){e.preventDefault();$('#batchAll').click();return}if(k==='enter'&&$('#presetName'))action('saveLook');return}
 if(!menu.hidden){
  if(k==='escape'){e.preventDefault();dismissMenu(true);return}
  if(['arrowdown','arrowup','home','end'].includes(k)){
   e.preventDefault();const items=$$('#menu button'),j=items.indexOf(document.activeElement);
   items[k==='home'?0:k==='end'?items.length-1:(j+(k==='arrowup'?-1:1)+items.length)%items.length]?.focus();return
  }
  if(k==='tab')dismissMenu(true);
  return
 }
 if(k==='tab'||(k===' '&&e.target.closest('button')))return;
 if(e.target.matches('input:not([type=range]),select,textarea')){if(k==='enter')e.target.blur();return}
 if(k==='escape'){visualPoint=false;showSpots=false;menu.hidden=true;pick='';split=false;document.body.classList.remove('focus');switchTool('edit');return}
 if(drag||!ready)return;
 if(e.target.matches('input[type=range]')&&k.startsWith('arrow'))return;
 if(ctrl){
  const id=({o:'import',c:'copy',v:'paste',z:e.shiftKey?'redo':'undo',y:'redo',e:'export','0':'z-0'})[k];
  if(id){e.preventDefault();action(id)}return
 }
 if(e.altKey)return;
 if(k===' '){space=true;layout();e.preventDefault();return}
 if(k==='\\'){show=true;layout();return}
 if(k==='j'){clip[0]=clip[1]=!(clip[0]&&clip[1]);['dark','bright'].forEach((n,i)=>$('[data-act='+n+']').classList.toggle('on',clip[i]));requestRender();return}
 if(k==='o'&&$('#overlay')){$('#overlay').click();return}
 if(k==='z'){setZoom(zoom?0:1);return}
 if(k==='arrowright'||k==='arrowleft'){e.preventDefault();choose(photos[(photos.indexOf(p)+(k==='arrowright'?1:-1)+photos.length)%photos.length]);return}
 if(/^[0-5]$/.test(k)){p.rating=+k;film();persist();return}
 const id=({e:'edit',r:'crop',p:'flag',i:'info',y:'compare',f:'strip',g:'grid',b:'batch',t:'full','?':'help','+':'in','=':'in','-':'out'})[k];
 if(id){e.preventDefault();action(id)}
});
window.addEventListener('keyup',e=>{if(e.key==='\\'){show=false;layout()}if(e.key===' '){space=false;layout()}});
window.addEventListener('blur',()=>{space=show=false;bypass='';layout();requestRender()});
$('#files').onchange=e=>{importFiles(e.target.files);e.target.value=''};
window.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))document.body.classList.add('drag')});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
window.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');if(!exporting&&!processing){dialog.close();importFiles(e.dataTransfer.files)}});
window.addEventListener('paste',e=>{if(!dialog.open&&e.clipboardData.files.length)importFiles(e.clipboardData.files)});
new ResizeObserver(()=>{layout();if(!menu.hidden)dismissMenu()}).observe(stage);
$$('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);if(el.title)el.setAttribute('aria-label',el.title)});
async function init(){
 setupStudio();setupLibrary();startWorker();build();film();
 const files=await dbRun('getAll')||[];for(const item of files){
  if(!item||typeof item.id!=='string'||!item.id.startsWith('file')||!(item.file instanceof Blob)||typeof item.file.name!=='string'||item.renderFile&&!(item.renderFile instanceof Blob))continue;
  const a=entry(item.id,item.file.name,URL.createObjectURL(item.renderFile||item.file),item.file);
  Object.assign(a,{raw:item.raw,settings:item.settings,renderFile:item.renderFile,preview:item.thumb});
  if(canDevelop(a))a.steps[0].settings=copy(a.settings||initialRaw());
  if(a.thumb===a.url&&typeof item.thumb==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.thumb))a.thumb=item.thumb;photos.unshift(a)}
 const selected=getStore('selection','demo0');
 await choose(photos.find(a=>a.id===selected)||photos[0])
}
init();
