// Portable, uncompressed little-endian interleaved RGB or RGBA TIFF.
function tiffPixels(data,w,h,bits=8,channels=4){
 const alpha=channels===4,bytes=bits/8,n=alpha?15:14,head=new Uint8Array(224),v=new DataView(head.buffer);
 const u16=(o,k)=>v.setUint16(o,k,true),u32=(o,k)=>v.setUint32(o,k,true);
 u16(0,0x4949);u16(2,42);u32(4,8);u16(8,n);
 let i=10;
 function tag(id,type,k,count=1){u16(i,id);u16(i+2,type);u32(i+4,count);u32(i+8,k);i+=12}
 tag(256,4,w);tag(257,4,h);tag(258,3,196,channels);tag(259,3,1);tag(262,3,2);
 tag(273,4,224);tag(274,3,1);tag(277,3,channels);tag(278,4,h);tag(279,4,w*h*channels*bytes);
 tag(282,5,204);tag(283,5,212);tag(284,3,1);tag(296,3,2);if(alpha)tag(338,3,2);
 for(let k=0;k<channels;k++)u16(196+2*k,bits);
 u32(204,300);u32(208,1);u32(212,300);u32(216,1);
 if(data.byteLength!==w*h*bytes*channels)throw Error('Invalid TIFF frame');
 return new Blob([head,data],{type:'image/tiff'})
}
async function rawNegative(){
 if(!canDevelop(p)||processing)return;
 processing={stop:false};workingModal('Developing 16-bit TIFF','Using camera settings at the original dimensions…');
 try{
  const result=await developFile(p.file,{...p.settings,sixteen:true},false);
  if(!processing.stop)saveBlob(result.renderFile,p.name.replace(/\.[^.]+$/,'')+'-developed-16.tif')
 }catch{if(!processing.stop)toast('Cannot process this camera file at 16 bits.',4000)}
 finally{processing=false;dialog.close()}
}
function exportExtras(prefix){
 return field(prefix+'Sharp','Output sharpening',['None','Low','Standard','High'],'None')+
  field(prefix+'Position','Watermark position',['Bottom right','Bottom left','Center','Top left','Top right'],'Bottom right')+
  '<div class="field"><label for="'+prefix+'Alpha">Opacity (%)</label><input id="'+prefix+'Alpha" class="text" type="number" min="1" max="100" value="85"></div>'
}
function exportPrefs(prefix){
 return {sharpenOut:({None:0,Low:.28,Standard:.55,High:.9})[$('#'+prefix+'Sharp').value],pos:$('#'+prefix+'Position').value,alpha:clamp(+$('#'+prefix+'Alpha').value,1,100)/100}
}
function versionButtons(){
 return '<div class="between"><h2>Versions</h2>'+act('saveVersion','Save version','plus','secondary')+'</div>'+
  (p.versions.length?p.versions.map((v,i)=>'<div class="row maskRow">'+act('useVersion'+i,esc(v.name),'copy','menuItem','Restore '+v.name)+act('eraseVersion'+i,'','trash','','Remove version')+'</div>').join(''):'<p class="help">Save a named edit to revisit after closing Luma.</p>')+
  act('reference','Compare versions','compare','wide secondary')+'<hr><h2>History</h2>'
}
function saveVersion(name){
 if(!name.trim())return;
 p.versions.push({name:name.trim().slice(0,60),state:copy(s),settings:p.settings&&copy(p.settings)});
 const ok=persist();dialog.close();build();toast(ok?'Version saved':'Version kept for this session only')
}
async function useVersion(i){
 const v=p.versions[i];if(!v)return;
 const a=p;
 if(canDevelop(a)&&v.settings&&JSON.stringify(v.settings)!==JSON.stringify(a.settings)){
  await redevelop(v.settings);
  if(p!==a||JSON.stringify(v.settings)!==JSON.stringify(a.settings))return
 }
 resetStudio();s=p.state=restoreState(copy(v.state));maskId=s.masks.at(-1)?.id;healIndex=-1;ratio='Free';
 commit('Restore '+v.name,true);layout();toast('Restored '+v.name)
}
function presetTools(){
 return '<div class="row smallButtons">'+act('importPreset','Import','plus','secondary')+act('exportPreset','Save to file','download','secondary')+'</div>'+
 '<input hidden id="presetFile" type="file" accept=".json,.xmp" multiple>'+
 (presetBlend?'<div class="between"><span class="help">'+esc(presetBlend.name)+'</span><span id="amountLabel">'+presetBlend.amount+'%</span></div><input type="range" id="presetAmount" aria-label="Preset amount" min="0" max="200" value="'+presetBlend.amount+'">':'')
}
function blendLook(from,to,t){
 if(t===0)return copy(from);if(t===1)return copy(to);
 const out=copy(from);
 for(const k of Object.keys(to)){
  const a=from[k],b=to[k];
  if(typeof b==='number'){
   const [lo,hi]=boundaries[k]||[-100,100];out[k]=clamp(Math.round((a+(b-a)*t)*100)/100,lo,hi)
  }else if(k==='curves'){
   out[k]=b.map((pts,i)=>{
    const x=spline(a[i]),y=spline(pts);
    return [...new Set([...a[i],...pts].map(p=>p[0]))].sort((a,b)=>a-b).map(u=>[u,clamp(Math.round(x[u]+(y[u]-x[u])*t),0,255)])
   })
  }else if(k==='points'){
   out[k]=b.map(p=>({...p,hue:clamp(p.hue*t,-180,180),sat:clamp(p.sat*t,-100,100),lum:clamp(p.lum*t,-100,100)}))
  }else if(Array.isArray(b)){
   const blend=(x,y,j)=>Array.isArray(y)?y.map((v,i)=>blend(x[i],v,i)):k==='grades'&&j===0?y:clamp(Math.round(x+(y-x)*t),k==='grades'&&j===1?0:-100,100);
   out[k]=blend(a,b)
  }else out[k]=b
 }
 return out
}
function setPreset(i){
 const [name,edits]=[...presets,...custom][i];
 presetBlend={name,from:look(s),to:{...look(neutral),...copy(edits)},amount:100};
 adjustPreset(100,true);build();toast(name+' applied')
}
function adjustPreset(amount,done){
 if(!presetBlend)return;
 presetBlend.amount=amount;Object.assign(s,blendLook(presetBlend.from,presetBlend.to,amount/100));
 const label=$('#amountLabel');if(label)label.textContent=amount+'%';
 if(done)commit(presetBlend.name+' · '+amount+'%');else requestRender(true)
}
function savedLook(text,name){
 const input=JSON.parse(text);
 if(input.format!=='Luma-1'||!input.adjustments)throw Error('Not a Luma preset');
 const t=look(neutral),clampNum=(v,a,b)=>{if(!Number.isFinite(v))throw Error('Invalid value');return clamp(v,a,b)};
 for(const k of Object.keys(t)){
  const v=input.adjustments[k];if(v===undefined)continue;
  if(typeof t[k]==='number'){
   const [a,b]=boundaries[k]||[-100,100];t[k]=clampNum(v,a,b)
  }else if(typeof t[k]==='string'){if(typeof v==='string'&&/^[a-zA-Z ]{1,32}$/.test(v))t[k]=v}
  else if(typeof t[k]==='boolean'){if(typeof v==='boolean')t[k]=v}
  else if(k==='points'){
   t.points=v.slice(0,8).map(q=>{
    if(!Array.isArray(q.rgb)||q.rgb.length!==3)throw Error();
    const p=makePoint(q.rgb.map(i=>Math.round(clampNum(i,0,255))));
    for(const n of ['hue','sat','lum','hr','sr','lr','soft'])p[n]=clampNum(q[n],['hr','sr','lr','soft'].includes(n)?1:n==='hue'?-180:-100,n==='hue'||n==='hr'?180:100);
    return p
   })
  }else if(k==='curves'){
   if(!Array.isArray(v)||v.length!==4)throw Error('Malformed curve');
   t.curves=v.map(points=>{
    if(!Array.isArray(points)||points.length>256||points[0][0]!==0||points.at(-1)[0]!==255)throw Error();
    return points.map(([x,y],i)=>{
     if(!Number.isInteger(x)||(i&&x<=points[i-1][0]))throw Error();
     return [clampNum(x,0,255),Math.round(clampNum(y,0,255))]
    })
   })
  }else{
   const arr=(a,b,j)=>Array.isArray(a)?a.map((x,i)=>arr(x,b[i],i)):clampNum(b,k==='grades'&&j!==2?0:-100,k==='grades'&&j===0?359:100);
   t[k]=arr(t[k],v)
  }
 }
 return [String(input.name||name).slice(0,48),t]
}
// Read a conservative subset of Camera Raw's text settings. No XML is executed.
function readXMP(text,name){
 const map={Exposure2012:'exposure',Contrast2012:'contrast',Highlights2012:'highlights',Shadows2012:'shadows',Whites2012:'whites',Blacks2012:'blacks',Texture:'texture',Clarity2012:'clarity',Dehaze:'dehaze',Vibrance:'vibrance',Saturation:'saturation',Tint:'tint',Sharpness:'sharpen',SharpenRadius:'radius',SharpenDetail:'fineDetail',SharpenEdgeMasking:'masking',LuminanceSmoothing:'noise',ColorNoiseReduction:'colorNoise',GrainAmount:'grain',GrainSize:'grainSize',GrainFrequency:'roughness',PostCropVignetteAmount:'vignette',PostCropVignetteMidpoint:'midpoint',PostCropVignetteRoundness:'roundness',PostCropVignetteFeather:'feather',PostCropVignetteHighlightContrast:'protect',ShadowTint:'shadowTint'};
 const out=look(neutral);let n=0;
 for(const [,key,val] of text.matchAll(/crs:([A-Za-z0-9]+)\s*=\s*["']([+\-\d.]+|True|False)["']/gi)){
  const k=map[key],v=Number(val);if(key==='ConvertToGrayscale'){out.bw=val.toLowerCase()==='true';n++;continue}
  if(!Number.isFinite(v))continue;
  if(k){const [lo,hi]=boundaries[k]||[-100,100];out[k]=clamp(v,lo,hi);n++;continue}
  const m=key.match(/^(Hue|Saturation|Luminance)Adjustment(.+)$/);
  if(m&&bands.includes(m[2])){out.mix[bands.indexOf(m[2])][['Hue','Saturation','Luminance'].indexOf(m[1])]=clamp(v,-100,100);n++}
 }
 if(!n)throw Error('No supported settings');
 return [name.slice(0,48),out]
}
async function importPresets(files){
 let accepted=0;
 for(const file of files){
  if(file.size>1000000)continue;
  try{const data=await file.text();custom.push((/\.xmp$/i.test(file.name)?readXMP:savedLook)(data,file.name.replace(/\.[^.]+$/,'')));accepted++}catch{}
 }
 const saved=saveStore('presets',custom);build();
 toast('Imported '+accepted+' of '+files.length+' presets. '+(!saved?'Session only.':'XMP support covers selected global settings.'),4800)
}
function photoDetails(){
 const input=(id,label,value)=>'<div class="field"><label for="'+id+'">'+label+'</label><input class="text" id="'+id+'" maxlength="160" value="'+esc(value||'')+'"></div>';
 modal('Organize photo','<p class="help filelist">'+esc(p.name)+'</p>'+input('album','Album',p.meta.album)+input('tags','Keywords',p.meta.tags)+input('caption','Caption',p.meta.caption)+input('author','Copyright',p.meta.author)+field('label','Color label',['None','Red','Yellow','Green','Blue','Purple'],p.meta.label||'None')+field('status','Flag',['Unflagged','Pick','Reject'],p.flag?'Pick':p.reject?'Reject':'Unflagged')+act('saveMeta','Save details','','primary wide'))
}
function filterPhotos(query='',where='All photos',rating=0,album='',sort='Library order',label=''){
 const q=query.trim().toLowerCase();
 const items=photos.filter(a=>([a.name,a.meta.album,a.meta.tags,a.meta.caption,a.meta.author,cameraLabel(a)].join(' ').toLowerCase().includes(q))&&a.rating>=rating&&(!album||a.meta.album===album)&&(!label||a.meta.label===label)&&
 (where==='Flagged'?a.flag:where==='Rejected'?a.reject:where==='Imports'?a.file:where==='RAW'?canDevelop(a):where==='Edited'?JSON.stringify(a.state)!==JSON.stringify(neutral):where==='Unflagged'?!a.reject&&!a.flag:true));
 if(sort==='Filename')items.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
 if(sort==='Rating')items.sort((a,b)=>b.rating-a.rating);
 if(sort==='File date')items.sort((a,b)=>(b.file?.lastModified||0)-(a.file?.lastModified||0));
 return items
}
function catalog(){
 const albums=[...new Set(photos.map(a=>a.meta.album).filter(Boolean))].sort();
 const options=(id,values)=>'<select aria-label="'+id+'" id="'+id+'">'+values.map((n,i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('')+'</select>';
 modal('All photos','<div class="catalogBar"><input type="search" class="text" id="findPhoto" placeholder="Search filename, camera or keyword">'+select('showPhotos',['All photos','Imports','RAW','Edited','Flagged','Rejected','Unflagged'],'All photos')+options('minStars',['Any rating','1+ stars','2+ stars','3+ stars','4+ stars','5 stars'])+options('albumFilter',['All albums',...albums])+options('labelFilter',['All labels','Red','Yellow','Green','Blue','Purple'])+select('photoOrder',['Library order','Filename','Rating','File date'],'Library order')+'</div><div class="between catalogActions"><span id="hits"></span>'+act('import','Import','plus','secondary')+'<button id="editHits" class="primary btn">Batch edit results</button></div><div id="found" class="tiles"></div>','grid');
 function refresh(){
  const list=filterPhotos($('#findPhoto').value,$('#showPhotos').value,+$('#minStars').value,albums[+$('#albumFilter').value-1],$('#photoOrder').value,['','Red','Yellow','Green','Blue','Purple'][+$('#labelFilter').value]);
  $('#hits').textContent=list.length+' photos';
  $('#editHits').disabled=!list.length;
  $('#editHits').onclick=()=>{batchIds=new Set(list.map(a=>a.id));batchPanel()};
  $('#found').innerHTML=list.map(a=>'<button title="'+esc(a.name)+'" class="tile '+(p===a?'selected':'')+'" data-photo="'+photos.indexOf(a)+'"><img alt="" src="'+a.thumb+'"><span>'+esc(a.name)+'</span><small>'+[a.reject?'Rejected':a.flag?'Pick':'','★'.repeat(a.rating),a.meta.album,a.meta.label==='None'?'':a.meta.label].filter(Boolean).map(esc).join(' · ')+'</small></button>').join('')||'<p class="help">No photos match these filters.</p>'
 }
 for(const el of $$('.catalogBar select,.catalogBar input'))el.oninput=refresh;
 refresh()
}
function setupLibrary(){
 window.addEventListener('keydown',e=>{
  if(!ready||dialog.open||!menu.hidden||processing||exporting||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,textarea,select'))return;
  const k=e.key.toLowerCase();
  if(k==='x'||k==='u'){p.reject=k==='x';p.flag=false;film();persist();toast(p.reject?'Marked as rejected':'Flag removed')}
  if(k==='v'){s.bw=!s.bw;commit('Black & white',true)}
 })
}
function libraryAction(id,el){
 if(id.startsWith('useVersion')){useVersion(+id.slice(10));return true}
 if(id.startsWith('eraseVersion')){
  modal('Remove this version?','<p class="help">The current edits stay in place.</p>'+act('removeVersion'+id.slice(12),'Remove version','trash','secondary wide'));return true
 }
 if(id.startsWith('removeVersion')){p.versions.splice(+id.slice(13),1);persist();dialog.close();build();return true}
 switch(id){
  case 'grid':catalog();break;
  case 'reference':referencePanel();break;
  case 'saveVersion':modal('Save a version','<input class="text wide" id="versionName" maxlength="60" placeholder="Version name" value="Version '+(p.versions.length+1)+'">'+act('nameVersion','Save','','primary wide'));$('#versionName').select();break;
  case 'nameVersion':saveVersion($('#versionName').value);break;
  case 'organize':photoDetails();break;
  case 'saveMeta':p.meta=Object.fromEntries(['album','tags','caption','author','label'].map(k=>[k,$('#'+k).value.trim()]));p.flag=$('#status').value==='Pick';p.reject=$('#status').value==='Reject';film();persist();dialog.close();break;
  case 'importPreset':{const el=$('#presetFile');el.onchange=()=>importPresets([...el.files]);el.click();break}
  case 'exportPreset':{
   const name=p.name.replace(/\.[^.]+$/,'');
   saveBlob(new Blob([JSON.stringify({format:'Luma-1',name,adjustments:look(s)},null,2)],{type:'application/json'}),name+'-preset.json');break
  }
  case 'rawNegative':rawNegative();break;
  case 'originalFile':if(p.file)saveBlob(p.file,p.name);else fetch(p.url).then(r=>r.blob()).then(b=>saveBlob(b,p.name));dialog.close();break;
  default:return false
 }
 return true
}

// Baseline interleaved TIFF import. Read the first image directory only.
async function readTiff(file){
 if(file.size>384*1024*1024)throw Error('TIFF exceeds 384 MiB');
 const buf=await file.arrayBuffer(),v=new DataView(buf),le=v.getUint16(0)===0x4949;
 const u16=i=>v.getUint16(i,le),u32=i=>v.getUint32(i,le);
 if((!le&&u16(0)!==0x4d4d)||u16(2)!==42)throw Error('Expected a classic TIFF file');
 const off=u32(4),fields=new Map(),count=u16(off);if(count>2048)throw Error('Too many fields');
 for(let i=0;i<count;i++){
  const p=off+2+12*i,tag=u16(p),type=u16(p+2),n=u32(p+4),bytes=type===3?2:type===4?4:0;
  if(!bytes||!n||n>65536||![256,257,258,259,262,273,274,277,278,279,284,317,338,339].includes(tag))continue;
  const start=n*bytes>4?u32(p+8):p+8;
  fields.set(tag,Array.from({length:n},(_,j)=>bytes===2?u16(start+2*j):u32(start+4*j)))
 }
 const read=(tag,fallback=0)=>fields.get(tag)?.[0]??fallback;
 const w=read(256),h=read(257),bps=read(258),ch=read(277,1),rows=read(278,h),comp=read(259,1),orientation=read(274,1),photo=read(262),predictor=read(317,1);
 if(!w||!h||!rows||w*h>64000000||Math.max(w,h)>16384||![8,16].includes(bps)||!fields.get(258).every(i=>i===bps)||read(284,1)!==1||read(339,1)!==1||
  ![1,8,32946].includes(comp)||![1,2].includes(predictor)||!(photo===2&&[3,4].includes(ch)||[0,1].includes(photo)&&[1,2].includes(ch)))throw Error('Unsupported TIFF layout');
 const offsets=fields.get(273),lengths=fields.get(279);
 if(!offsets||!lengths||offsets.length!==Math.ceil(h/rows)||offsets.length!==lengths.length)throw Error('Missing TIFF strip');
 const out=new Uint8ClampedArray(w*h*4),scale=bps===16?257:1;
 for(let i=0,k=0;i<offsets.length;i++){
  const size=Math.min(rows,h-i*rows)*w*ch*bps/8;
  let input=new Uint8Array(buf,offsets[i],lengths[i]);
  if(comp!==1){
   const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
   const dest=new Uint8Array(size);let o=0;
   while(true){const {done,value}=await reader.read();if(done)break;if(o+value.length>size){await reader.cancel();throw Error('TIFF overflow')}dest.set(value,o);o+=value.length}
   input=dest.subarray(0,o)
  }
  if(input.length!==size)throw Error('Bad strip length');
  const raw=new DataView(input.buffer,input.byteOffset,input.length),rgb=new Uint16Array(4),max=bps===16?65535:255;
  for(let j=0;j<size;){
   const x=k/4%w;
   for(let c=0;c<ch;c++){
    const val=bps===16?raw.getUint16(j,le):input[j];j+=bps/8;
    rgb[c]=(val+(predictor===2&&x?rgb[c]:0))&max
   }
   const alpha=ch===4||ch===2?rgb[ch-1]:max;
   const gain=read(338)===1&&alpha?max/alpha:1;
   for(let c=0;c<3;c++)out[k+c]=(photo===2?rgb[c]:photo===0?max-rgb[0]:rgb[0])*gain/scale;
   out[k+3]=alpha/scale;k+=4
  }
 }
 return {frame:new ImageData(out,w,h),orientation}
}
async function importTiff(file){
 const {frame,orientation}=await readTiff(file),{width:w,height:h}=frame;
 const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').putImageData(frame,0,0);
 const matrix=[null,null,[-1,0,0,1,w,0],[-1,0,0,-1,w,h],[1,0,0,-1,0,h],[0,1,1,0,0,0],[0,1,-1,0,h,0],[0,-1,-1,0,h,w],[0,-1,1,0,0,w]][orientation];
 let out=c;
 if(matrix){
  out=document.createElement('canvas');out.width=orientation>4?h:w;out.height=orientation>4?w:h;
  const ctx=out.getContext('2d');ctx.setTransform(...matrix);ctx.drawImage(c,0,0)
 }
 const result=await new Promise(resolve=>out.toBlob(resolve,'image/png'));if(!result)throw Error('Cannot import TIFF');
 return result
}

function referencePanel(){
 const current=p,entries=[{name:'Original tones',a:p,state:originalForBatch(p)},...p.versions.map(v=>({name:'Version · '+v.name,a:p,state:v.state,settings:v.settings})),...photos.filter(a=>a!==p).map(a=>({name:a.name,a,state:a.state}))];
 modal('Reference view','<div class="referenceTools"><select aria-label="Reference photo" id="refChoose">'+entries.map((v,i)=>'<option value="'+i+'">'+esc(v.name)+'</option>').join('')+'</select>'+act('close','Back to editing','','secondary')+'</div>'+
  '<div class="referencePair"><div><canvas id="refLeft"></canvas><span id="refLabel">Reference</span></div><div><canvas id="refRight"></canvas><span>Current edit</span></div></div>'+
  '<p class="help" id="refStatus" role="status">Select an original, saved version or another photo. Click a preview for synchronized zoom.</p>','referenceDialog');
 const left=$('#refLeft'),right=$('#refRight'),status=$('#refStatus'),control=$('#refChoose');
 let version=0,anchor=null;
 const active=()=>dialog.open&&$('#refLeft')===left;
 const paint=(canvas,pic)=>{canvas.width=pic.width;canvas.height=pic.height;canvas.getContext('2d').drawImage(pic,0,0)};
 const updateZoom=()=>{
  for(const c of [left,right]){
   c.style.transformOrigin=anchor?(anchor[0]*100)+'% '+(anchor[1]*100)+'%':'center';
   c.style.transform=anchor?'scale(2.5)':'none'
  }
 };
 for(const c of [left,right])c.onclick=e=>{anchor=anchor?null:norm(e,c);updateZoom()};
 const load=async()=>{
  const i=+control.value,entry=entries[i],ticket=++version;
  anchor=null;updateZoom();$('#refLabel').textContent=entry.name;
  left.width=1;status.textContent='Rendering reference…';
  let url;
  try{
   if(entry.settings&&canDevelop(entry.a)&&JSON.stringify(entry.settings)!==JSON.stringify(entry.a.settings)){
    const copy=await developFile(entry.a.file,entry.settings,false);url=URL.createObjectURL(copy.renderFile)
   }
   const im=await loadImage(url||entry.a.url);
   if(ticket!==version||!active())return;
   paint(left,processedThumb(im,restoreState(entry.state),1800));
   status.textContent='Click a preview to zoom both photos. Click again to fit.'
  }catch{if(active()&&version===ticket)status.textContent='Could not render this reference.'}
  finally{if(url)URL.revokeObjectURL(url)}
 };
 paint(right,processedThumb(source,current.state,1800));control.onchange=load;load()
}
