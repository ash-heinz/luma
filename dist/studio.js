// Manual controls. Helpers here only run after the editor state has been created.
let pointIndex=0,visualPoint=false,partIndex=-1,bypass='',showSpots=false,spotThreshold=35,gridStyle='Thirds',presetBlend=null;
const profiles=['Standard','Portrait','Landscape','Vivid','Flat','Warm','Cool','Matte','Monochrome'];
const healModes=['Heal','Clone','Red eye','Pet eye'];
const bands=['Red','Orange','Yellow','Green','Aqua','Blue','Purple','Magenta'];
const bandHue=[0,30,60,120,180,230,275,320];
const curvePresets=[[[0,0],[255,255]],[[0,0],[64,53],[128,128],[192,203],[255,255]],[[0,0],[64,40],[128,128],[192,216],[255,255]]];
function resetStudio(){
 pointIndex=0;partIndex=-1;bypass='';visualPoint=false;showSpots=false;presetBlend=null
}
function newShape(type){
 return {type,strokes:[],feather:55,range:30,center:50,density:100,rotation:0,invert:false}
}
function newMask(type){
 return {...newShape(type),id:Date.now()+Math.random(),visible:true,amount:100,parts:[],exposure:0,contrast:0,highlights:0,shadows:0,whites:0,blacks:0,temp:0,tint:0,saturation:0,vibrance:0,dehaze:0,hue:0,colorizeHue:0,colorize:0,texture:0,clarity:0,grain:0,glow:0,sharpen:0,noise:0,moire:0,defringe:0,soften:0,zone:[0,0,0,0],grades:[[0,0,0],[0,0,0],[0,0,0],[0,0,0]],blending:50,balance:0,points:[]}
}
// Repair bad sections individually so an interrupted write cannot lock the library.
function restoreState(data){
 const list=v=>Array.isArray(v)?v:[];
 const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
 const matches=(value,sample)=>Array.isArray(sample)?
  Array.isArray(value)&&value.length===sample.length&&sample.every((v,i)=>matches(value[i],v)):
  typeof value===typeof sample&&(typeof sample!=='number'||Number.isFinite(value));
 const overlay=(base,item)=>{
  for(const [k,def] of Object.entries(base)){
   const val=item?.[k];
   if(matches(val,def)&&typeof def!=='object')base[k]=val;
   else if(Array.isArray(def)&&def.length&&matches(val,def))base[k]=val;
  }
  base.points=list(item?.points).filter(q=>vec(q?.rgb,3)).map(q=>{
   const clean=makePoint(q.rgb);
   for(const k in clean)if(Number.isFinite(q[k]))clean[k]=q[k];
   return clean
  });
  return base
 };
 const result=overlay(defaults(),data);
 if(!profiles.includes(result.profile))result.profile='Standard';
 if(![0,1,2,3].includes(result.turn))result.turn=0;
 const r=data?.crop;
 if(r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=1.000001&&r.y+r.h<=1.000001)result.crop={x:r.x,y:r.y,w:r.w,h:r.h};
 for(let i=0;i<4;i++){
  const a=data?.curves?.[i];
  if(Array.isArray(a)&&a.length>=2&&a.length<=256&&a[0]?.[0]===0&&a.at(-1)?.[0]===255&&a.every((v,j)=>vec(v,2)&&v.every(x=>x>=0&&x<=255)&&(!j||a[j-1][0]<v[0])))result.curves[i]=a
 }
 const validShape=m=>['brush','linear','radial','sample','luminance'].includes(m?.type);
 const shape=(base,m)=>{
  const part=overlay(base,m);
  if(vec(m.line,4))part.line=m.line;
  if(vec(m.sample,3))part.sample=m.sample;
  if(['Add','Subtract','Intersect'].includes(m.op))part.op=m.op;
  part.strokes=list(m.strokes).filter(b=>b&&[b.r,b.f,b.flow].every(Number.isFinite)&&b.r>0&&Array.isArray(b.points)&&b.points.length&&b.points.every(p=>vec(p,2)));
  return part
 };
 result.masks=list(data?.masks).filter(validShape).map(m=>{
  const layer=shape(newMask(m.type),m);
  layer.parts=list(m.parts).filter(validShape).map(p=>shape(newShape(p.type),p));
  if(typeof m.name==='string')layer.name=m.name;
  if(typeof m.baseInvert==='boolean')layer.baseInvert=m.baseInvert;
  return layer
 });
 result.heals=list(data?.heals).filter(h=>h&&[h.x,h.y,h.sx,h.sy,h.r,h.feather,h.opacity].every(Number.isFinite)&&h.r>0);
 return result
}
function activePart(){return mask()?.parts?.[partIndex]||mask()}
function previewSettings(){
 const state=copy(s);
 if(pick==='upright')for(const k of sections.Geometry.slice(1))state[k]=copy(neutral[k]);
 if(bypass&&sections[bypass])for(const k of sections[bypass].slice(1))state[k]=copy(neutral[k]);
 return state
}
function sliderDefault(key,obj,k){
 if(key.startsWith('option.'))return {flow:100,opacity:100,size:7,softness:65}[k]??0;
 if(key.startsWith('local.points.'))return {hr:35,sr:55,lr:50,soft:65}[k]??0;
 if(key.startsWith('local.'))return newMask('brush')[k]??0;
 if(key.startsWith('part.'))return newShape('brush')[k]??0;
 if(key.startsWith('points.'))return {hr:35,sr:55,lr:50,soft:65}[k]??0;
 return obj===s?neutral[k]:0
}
function field(id,title,values,value){return '<div class="field"><label for="'+id+'">'+title+'</label>'+select(id,values,value)+'</div>'}
function h3(t){return '<h3>'+t+'</h3>'}
function sub(name,body){return '<details class="sub"><summary>'+name+'</summary>'+body+'</details>'}
function curveOptions(){
 return '<div class="row smallButtons">'+['Linear','Medium','Strong'].map((v,i)=>act('curveSet'+i,v,'','secondary')).join('')+'</div>'
}
function zoneControls(prefix=''){
 return sub('Parametric curve',['Shadows','Darks','Lights','Highlights'].map((v,i)=>slide(prefix+'zone.'+i,v)).join(''))
}
function mixTools(){
 return '<div class="row smallButtons">'+['Hue','Sat','Luma'].map((v,i)=>act('target'+i,v,'drop',pick==='target'+i?'on':'secondary','Drag on a color to adjust '+v)).join('')+'</div>'
}
function colorStats(rgb){
 const [r,g,b]=rgb,hi=Math.max(...rgb),lo=Math.min(...rgb),d=hi-lo;
 const h=d?((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0;
 return {h,s:d/Math.max(1,255-Math.abs(hi+lo-255))*100,l:(hi+lo)/5.1}
}
function makePoint(rgb){
 return {rgb,...colorStats(rgb),hue:0,sat:0,lum:0,hr:35,sr:55,lr:50,soft:65}
}
function pointUI(local=false){
 const list=local?mask().points:s.points;
 const i=local?list.length-1:Math.min(pointIndex,list.length-1),key=(local?'local.':'')+'points.'+i+'.';
 if(!local)pointIndex=Math.max(0,i);
 const name=local?'localPoint':'samplePoint';
 let body=act(name,pick===name?'Click on the photo…':'Sample a color','drop',pick===name?'on wide':'secondary wide');
 if(i<0)return body+'<p class="help">Sample a color on the photo to adjust nearby hues, saturation and brightness.</p>';
 body+='<div class="swatches sampled">'+list.map((q,j)=>'<button title="Sample '+(j+1)+'" aria-label="Sample '+(j+1)+'" '+(local?'disabled':'data-point="'+j+'"')+' class="'+(i===j?'on':'')+'" style="--swatch:rgb('+q.rgb.join(',')+')"></button>').join('')+'</div>';
 if(!local)body+=check('pointView','Visualize range',visualPoint);
 return body+slide(key+'hue','Hue shift',[-180,180],gradients.rainbow)+slide(key+'sat','Saturation')+slide(key+'lum','Luminance')+
  sub('Refine range',slide(key+'hr','Hue range',[1,180])+slide(key+'sr','Saturation range',[1,100])+slide(key+'lr','Luminance range',[1,100])+slide(key+'soft','Smoothness',[1,100]))+
  act(local?'dropLocalPoint':'dropPoint','Remove sample','trash','wide')
}
function studioSection(title){
 switch(title){
  case 'Profile':return slide('profileAmount');
  case 'Point Color':return pointUI();
  case 'Color Mixer':if(s.bw||s.profile==='Monochrome'&&s.profileAmount>0)return h3('Black & white mix')+act('target3','Target on photo','drop',pick==='target3'?'on wide':'secondary wide')+bands.map((name,i)=>slide('monoMix.'+i,name,[-100,100],'#25262a,'+colors[i]+',#ececec')).join('');break;
  case 'Effects':return sliders(['texture','clarity','dehaze'])+h3('Glow')+slide('glow')+sub('Glow settings',sliders(['glowSize','glowThreshold']))+h3('Post-crop vignette')+slide('vignette')+sub('Vignette settings',field('style','Style',['Highlight priority','Color priority','Paint overlay'],s.style)+sliders(['midpoint','roundness','feather'])+(s.style==='Paint overlay'?'':slide('protect')))+h3('Film grain')+sliders(['grain','grainSize','roughness']);
  case 'Detail':return h3('Sharpening')+sliders(['sharpen','radius','fineDetail','masking'])+h3('Luminance noise')+sliders(['noise','noiseDetail','noiseContrast'])+h3('Color noise')+sliders(['colorNoise','colorDetail','smoothness']);
  case 'Optics':return sliders(['distortion','lensShade','lensCenter'])+h3('Chromatic aberration')+sliders(['redFringe','blueFringe'])+h3('Defringe')+act('fringePick','Sample a fringe','drop',pick==='fringePick'?'on wide':'secondary wide')+slide('purple')+slide('purpleHue',null,null,gradients.rainbow)+slide('green')+slide('greenHue',null,null,gradients.rainbow);
  case 'Geometry':return act('upright','Guided perspective','geometry',pick==='upright'?'on wide':'secondary wide')+sliders(['vertical','horizontal','aspect','scale','shiftX','shiftY'])+check('constrain','Constrain crop',s.constrain)
 }
}
function maskPanel(){
 const m=mask(),a=activePart();
 let text='<div class="between"><h2>Masks</h2>'+act('newMask','New mask','plus','secondary')+'</div>';
 if(!s.masks.length)return text+'<p class="help">Choose an area to adjust</p>'+Object.entries(maskTypes).map(([k,n])=>act('add-'+k,n,paths[k]?k:k==='sample'?'drop':'light','menuItem')).join('');
 text+=s.masks.map((v,i)=>'<div class="row maskRow">'+act('mask-'+v.id,esc(v.name||maskTypes[v.type]+' '+(i+1)),'','menuItem '+(v===m?'on':''))+act('visible-'+v.id,'','eye',v.visible?'on':'','Toggle visibility')+act('delete-'+v.id,'','trash','','Delete mask')+'</div>').join('')+'<hr>';
 if(!m)return text;
 text+='<div class="row smallButtons">'+act('renameMask','Rename')+act('duplicateMask','Duplicate','copy')+'</div>';
 text+='<div class="row smallButtons">'+['Add','Subtract','Intersect'].map(n=>act('shape'+n,n,'','secondary')).join('')+'</div>';
 if(m.parts.length)text+=[m,...m.parts].map((v,i)=>'<div class="row maskRow">'+act('part'+i,(i?v.op+' · ':'Base · ')+maskTypes[v.type],'','menuItem '+(v===a?'on':''))+(i?act('cutPart'+i,'','trash','','Delete component'):'')+'</div>').join('');
 text+='<p class="help">'+({brush:'Paint on the photo. Hold Alt to erase.',linear:'Drag from full strength to zero strength.',radial:'Drag from the center to size an ellipse.',sample:'Click to sample a color.',luminance:'Choose the brightness range.'})[a.type]+'</p>';
 if(a.type==='brush')text+=group('paint',['Paint','Erase'],Number(opts.eraser))+sliders(['size','softness','flow'],'option.')+slide('part.density');
 if(a.type==='radial')text+=sliders(['feather','rotation'],'part.');
 if(a.type==='luminance')text+=sliders(['center','range','feather'],'part.');
 if(a.type==='sample')text+=(a.sample?'<div class="sampleDot" style="background:rgb('+a.sample.join(',')+')"></div>':'')+slide('part.range');
 if(m.parts.length)text+=check('shapeInvert','Invert component',a===m?m.baseInvert:a.invert);
 const hues=['Shadows','Midtones','Highlights','Global'].map((v,i)=>h3(v)+slide('local.grades.'+i+'.0','Hue',[0,359],gradients.rainbow)+slide('local.grades.'+i+'.1','Saturation',[0,100])+slide('local.grades.'+i+'.2','Luminance')).join('');
 return text+'<div class="between">'+check('overlay','Show overlay',overlay)+check('invert','Invert mask',m.invert)+'</div>'+slide('local.amount')+
  h3('Light')+sliders(['exposure','contrast','highlights','shadows','whites','blacks'],'local.')+zoneControls('local.')+
  h3('Color')+sliders(['temp','tint','vibrance','saturation'],'local.')+slide('local.hue','Hue',[-180,180],gradients.rainbow)+
  sub('Colorize',slide('local.colorizeHue',null,null,gradients.rainbow)+slide('local.colorize'))+sub('Point Color',pointUI(true))+sub('Color grading',hues+sliders(['blending','balance'],'local.'))+
  sub('Effects',sliders(['texture','clarity','dehaze','grain','glow','soften'],'local.'))+sub('Detail',slide('local.sharpen','Sharpness',[-100,150])+sliders(['noise','moire','defringe'],'local.'))+
  act('done','Done','check','primary wide')
}
function repairPanel(){
 const eye=opts.mode.endsWith('eye');
 return '<div class="between"><h2>Spot repair</h2>'+act('clearHeal','Clear all','','auto')+'</div>'+group('heal',healModes,healModes.indexOf(opts.mode))+sliders(['size','softness','opacity'],'option.')+
 '<p class="help">'+(eye?'Set the brush to the pupil size, then click its center.':'Click a spot. Drag its source circle to a clean area or Alt-click a source first.')+'</p>'+
 (eye?'':act('source',pick==='source'?'Click a source…':'Set source','drop','secondary wide'))+
 (s.heals.length?act('removeHeal','Remove selected spot','trash','secondary wide'):'')+check('spots','Visualize spots',showSpots)+
 (showSpots?'<input class="wide" aria-label="Spot threshold" type="range" min="1" max="100" value="'+spotThreshold+'" id="spotLevel">':'')+act('done','Done','check','primary wide')
}
function sliderExtras(){
 return '<div class="row smallButtons">'+act('ratioCustom','Custom ratio','','secondary')+act('straight','Level','linear',pick==='straight'?'on':'secondary')+'</div>'+field('gridStyle','Overlay',['Thirds','Grid','Golden ratio','Diagonals','None'],gridStyle)
}
function gridLines(line,x,y,w,h){
 const count=gridStyle==='Grid'?8:gridStyle==='Thirds'?3:1;
 for(let i=1;i<count;i++){line(x+w*i/count,y,x+w*i/count,y+h);line(x,y+h*i/count,x+w,y+h*i/count)}
 if(gridStyle==='Golden ratio')for(const f of [.381966,.618034]){line(x+w*f,y,x+w*f,y+h);line(x,y+h*f,x+w,y+h*f)}
 if(gridStyle==='Diagonals'){line(x,y,x+w,y+h);line(x+w,y,x,y+h)}
}
let firstGuide=null;
function setPicker(id,tip){
 pick=pick===id?'':id;firstGuide=null;split=false;build();layout();requestRender();
 if(pick)toast(tip,4000)
}
function applyGuides(a,b){
 const [x,y,x1,y1]=a.map(t=>2*t-1),[u,v,u1,v1]=b.map(t=>2*t-1);
 const dx=x1-x,dy=y1-y,du=u1-u,dv=v1-v;
 if(Math.min(Math.hypot(dx,dy),Math.hypot(du,dv))<.04)return false;
 const det=dx*dv-dy*du;
 const vertical=Math.abs(dy)>Math.abs(dx);
 if(vertical!==(Math.abs(dv)>Math.abs(du)))return false;
 const q=Math.abs(det)<1e-7?1e7:((u-x)*dv-(v-y)*du)/det;
 const X=x+q*dx,Y=y+q*dy,den=vertical?Y:X;
 if(Math.abs(den)<1.2)return false;
 s.guideX=vertical?clamp(X/den,-.7,.7):0;s.guideY=vertical?0:clamp(Y/den,-.7,.7);
 s.vertical=vertical?clamp(Math.round(1/(den*.0035)),-100,100):0;
 s.horizontal=vertical?0:clamp(Math.round(1/(den*.0035)),-100,100);
 Object.assign(s,{constrain:true,shiftX:0,shiftY:0,aspect:0,scale:100});
 return true
}
function studioPick(e,start){
 if(!pick||pick==='source'||pick==='wb')return false;
 if(['straight','upright'].includes(pick)){drag={kind:pick,start,end:start};return true}
 const rgb=sample(e,before),{h}=colorStats(rgb);
 if(pick.startsWith('target')){
  const k=Number(pick.slice(-1)),distance=bandHue.map(v=>Math.abs((h-v+540)%360-180));
  hue=distance.indexOf(Math.min(...distance));const key=k===3?'monoMix.'+hue:'mix.'+hue+'.'+k;
  const [obj,n]=binding(key);drag={kind:'target',obj,n,key,x:e.clientX,v:obj[n]};build();return true
 }
 if(pick==='samplePoint'||pick==='localPoint'){
  const local=pick==='localPoint',points=local?mask().points:s.points;
  if(local)points.length=0;
  if(points.length>=8){toast('Remove a swatch before adding another.');return true}
  points.push(makePoint(rgb));if(!local)pointIndex=points.length-1;
  pick='';commit('Sample point color',true);layout();return true
 }
 if(pick==='fringePick'){
  if(h>200){s.purpleHue=Math.round(h)%360;s.purple=Math.max(55,s.purple)}
  else{s.greenHue=clamp(Math.round(h),40,200);s.green=Math.max(55,s.green)}
  pick='';commit('Sample fringe',true);layout();return true
 }
 return false
}
function drawRulers(line,circle,xy,w,h){
 if(pick!=='straight'&&pick!=='upright')return;
 const map=pick==='straight'?(x,y)=>[x*w,y*h]:xy;
 const guide=(a,b)=>{const [x,y]=map(...a),[u,v]=map(...b);line(x,y,u,v);circle(x,y,4,'#a99af9');circle(u,v,4,'#a99af9')};
 if(firstGuide)guide(firstGuide.slice(0,2),firstGuide.slice(2));
 if(drag?.kind===pick)guide(drag.start,drag.end)
}
function studioMove(d,e,x,y){
 if(d.kind==='straight'||d.kind==='upright'){d.end=[x,y];drawGuides();return true}
 if(d.kind==='target'||d.kind==='hist'){
  d.obj[d.n]=d.kind==='hist'&&d.n==='exposure'?Math.round(clamp(d.v+(e.clientX-d.x)*.018,-5,5)*100)/100:clamp(d.v+Math.round((e.clientX-d.x)*.62),-100,100);
  const row=$('[data-key="'+d.key+'"]');if(row)updateSlider(row,d.obj[d.n]);
  requestRender(true);return true
 }return false
}
function studioEnd(d,e){
 if(d.kind==='target'||d.kind==='hist'){commit(d.kind==='hist'?'Histogram · '+label(d.key):'Targeted color',true);return true}
 if(d.kind==='straight'){
  const [w,h]=dimensions(full),dx=(d.end[0]-d.start[0])*w,dy=(d.end[1]-d.start[1])*h;
  const deg=Math.atan2(dy,dx)*180/Math.PI;
  if(Math.hypot(dx,dy)>3)s.angle=clamp(Math.round((s.angle-(deg-90*Math.round(deg/90))*(s.flipX===s.flipY?1:-1))*10)/10,-45,45);
  pick='';commit('Level horizon',true);layout();return true
 }
 if(d.kind==='upright'){
  if(!firstGuide){firstGuide=[...d.start,...d.end];toast('Draw a second line along a parallel edge.');drawGuides();return true}
  const ok=applyGuides(firstGuide,[...d.start,...d.end]);firstGuide=null;pick='';
  if(!ok)toast('Use two longer, nearly parallel edges.');commit('Guided perspective',true);layout();requestRender();return true
 }
 return false
}
function studioClick(d,el){
 if(d.point!==undefined){pointIndex=+d.point;build();requestRender();return true}
 return false
}
function studioAction(id,el){
 if(/^target[0-3]$/.test(id)){setPicker(id,'Drag left or right over the color you want to adjust.');return true}
 if(/^curveSet[012]$/.test(id)){s.curves[channel]=copy(curvePresets[+id.at(-1)]);commit('Curve preset',true);return true}
 if(id.startsWith('shape')){
  const op=id.slice(5);popup(el,Object.entries(maskTypes).map(([k,v])=>['combine'+op+'-'+k,v,paths[k]?k:k==='sample'?'drop':'light']));return true
 }
 if(id.startsWith('combine')){
  const [op,type]=id.slice(7).split('-');mask().parts.push({...newShape(type),op});partIndex=mask().parts.length-1;
  overlay=true;pick='';opts.eraser=false;commit(op+' '+maskTypes[type],true);layout();return true
 }
 if(id.startsWith('part')){partIndex=+id.slice(4)-1;pick='';build();drawGuides();return true}
 if(id.startsWith('cutPart')){mask().parts.splice(+id.slice(7)-1,1);partIndex=-1;commit('Remove component',true);return true}
 switch(id){
  case 'straight':setPicker(id,'Draw along a horizon or vertical edge.');break;
  case 'upright':setPicker(id,'Trace two edges that should be parallel. Existing perspective settings are replaced.');break;
  case 'fringePick':case 'samplePoint':case 'localPoint':setPicker(id,'Click a color on the photo.');break;
  case 'dropPoint':pick='';s.points.splice(pointIndex,1);pointIndex=Math.max(0,pointIndex-1);visualPoint=false;commit('Remove point color',true);break;
  case 'dropLocalPoint':pick='';mask().points=[];commit('Remove point color',true);break;
  case 'renameMask':modal('Name mask','<input class="text wide" id="maskName" maxlength="40" value="'+esc(mask().name||maskTypes[mask().type])+'">'+act('saveMaskName','Save','','primary wide'));break;
  case 'saveMaskName':mask().name=$('#maskName').value.trim();dialog.close();commit('Rename mask',true);break;
  case 'duplicateMask':{
   const next=copy(mask());next.id=Date.now()+Math.random();next.name=(next.name||maskTypes[next.type])+' copy';s.masks.push(next);
   partIndex=-1;maskId=next.id;commit('Duplicate mask',true);break
  }
  case 'ratioCustom':modal('Custom crop ratio','<div class="field"><label>Width</label><input class="text" type="number" min="1" max="10000" id="ratioX" value="3"></div><div class="field"><label>Height</label><input class="text" type="number" min="1" max="10000" id="ratioY" value="2"></div>'+act('saveRatio','Use ratio','','primary wide'));break;
  case 'saveRatio':{
   const w=+$('#ratioX').value,h=+$('#ratioY').value;
   if(!w||!h||!$('#ratioX').reportValidity()||!$('#ratioY').reportValidity())break;
   ratio=w+':'+h;dialog.close();build();changeRatio();break
  }
  default:return false
 }
 return true
}
function setupStudio(){
 const hist=$('#hist'),controls=['blacks','shadows','exposure','highlights','whites'];
 const key=e=>controls[Math.min(4,Math.floor(norm(e,hist)[0]*5))];
 hist.style.cursor='ew-resize';hist.style.touchAction='none';
 hist.addEventListener('pointerdown',e=>{
  if(!ready||drag||exporting)return;
  const n=key(e);hist.setPointerCapture(e.pointerId);drag={kind:'hist',obj:s,n,key:n,x:e.clientX,v:s[n]}
 });
 hist.addEventListener('pointermove',e=>{if(!drag)hist.title='Drag to adjust '+label(key(e)).toLowerCase()});
 hist.addEventListener('dblclick',e=>{s[key(e)]=0;commit('Reset '+label(key(e)),true)});
 frame.addEventListener('pointermove',e=>{
  if(tool!=='edit'||!ready||drag||!photo.width)return;
  const [x,y]=norm(e,frame),rgb=getCtx(show||split&&x<cut?before:photo).getImageData(Math.floor(x*(photo.width-1)),Math.floor(y*(photo.height-1)),1,1).data;
  $('#meta').innerHTML=['R','G','B'].map((v,i)=>'<span style="color:'+['#ff9291','#85dfad','#8daeff'][i]+'">'+v+' '+(rgb[i]/2.55).toFixed(1)+'%</span>').join('')
 });
 frame.addEventListener('pointerleave',()=>{if(ready)meta()});
 panel.addEventListener('input',e=>{
  if(e.target.id==='spotLevel'){spotThreshold=+e.target.value;requestRender()}
  if(e.target.id==='presetAmount')adjustPreset(+e.target.value,false)
 });
 panel.addEventListener('change',e=>{if(e.target.id==='presetAmount')adjustPreset(+e.target.value,true)});
 panel.addEventListener('contextmenu',e=>{
  if(e.target.id!=='curve')return;
  e.preventDefault();const [x]=norm(e,e.target);s.curves[channel]=s.curves[channel].filter(([a])=>a===0||a===255||Math.abs(a-255*x)>=8);commit('Remove curve point',true)
 })
}
