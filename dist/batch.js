// Batch workflow. A preview and a ZIP export never mutate the library.
// Only an explicit Apply records a group of non-destructive history steps.
let batchIds=new Set(),lastImport=[],lastBatch=null,batchSession=null;
const pageSize=12;
function outputDimensions(w,h,state,longEdge=0){
 if(state.turn%2)[w,h]=[h,w];
 w=Math.max(1,Math.round(w*state.crop.w));h=Math.max(1,Math.round(h*state.crop.h));
 const k=longEdge>0?Math.min(1,longEdge/Math.max(w,h)):1;
 return {W:Math.max(1,Math.round(w*k)),H:Math.max(1,Math.round(h*k))}
}
function batchState(a,template,groups){
 if(!template)return a.state;
 const out={...a.state};
 for(const name of groups)for(const key of sections[name].slice(1))out[key]=template[key];
 return out
}
function originalForBatch(a){
 const {turn,angle,flipX,flipY,crop}=a.state;
 return {...defaults(),turn,angle,flipX,flipY,crop}
}
function batchApply(targets,template,groups,thumbs){
 if(!template||!groups.length)return 0;
 const transaction=[];
 let persisted=true;
 for(const a of targets){
  const state=batchState(a,template,groups);
  if(JSON.stringify(state)===JSON.stringify(a.state))continue;
  const prev={a,steps:a.steps.slice(),index:a.index,state:copy(a.state),thumb:a.thumb};
  a.state=copy(state);
  a.steps.length=a.index+1;
  const step={name:'Batch edit',state:copy(state),settings:a.settings&&copy(a.settings)};
  a.steps.push(step);if(a.steps.length>65)a.steps.splice(1,1);
  a.index=a.steps.length-1;
  transaction.push({...prev,step});
  if(thumbs?.has(a.id))a.thumb=thumbs.get(a.id);else a.refreshThumb=true;
  if(a===p)s=a.state;
  if(!persist(a))persisted=false
 }
 if(transaction.length){
  lastBatch=transaction;
  film();historyButtons();build();requestRender();
  refreshFilmEdits(transaction.filter(t=>t.a!==p&&t.a.refreshThumb));
 }
 if(!persisted)toast('Browser storage is full. Export your photos before closing.',5000);
 return transaction.length
}
async function refreshFilmEdits(steps){
 for(const {a,step} of steps){
  try{
   const im=await loadImage(a.preview||a.url);
   if(a.steps[a.index]!==step||!photos.includes(a))continue;
   const pic=processedThumb(im,a.state,190);
   a.thumb=pic.toDataURL('image/jpeg',.85);a.refreshThumb=false;persist(a);
   const target=$('#strip [data-photo="'+photos.indexOf(a)+'"] img');if(target)target.src=a.thumb
  }catch{}
 }
}
function undoBatch(){
 if(!lastBatch){toast('No batch edit to undo.');return 0}
 let restored=0,skipped=0;
 for(const t of lastBatch){
  const {a}=t;
  if(!photos.includes(a)||a.steps[a.index]!==t.step){skipped++;continue}
  a.index=t.index;a.steps=t.steps;a.state=t.state;a.thumb=t.thumb;a.refreshThumb=false;
  if(a===p)s=a.state;
  persist(a);restored++
 }
 lastBatch=null;film();historyButtons();build();requestRender();
 const result='Restored '+restored+' photo'+(restored===1?'':'s')+(skipped?' · '+skipped+' changed since, left alone':'');
 if($('#batchFeedback'))$('#batchFeedback').textContent=result;else toast(result,3600);
 return restored
}
function processedThumb(im,state,edge=370){
 const engine=createEngine();engine.load(im);
 const {W,H}=outputDimensions(im.naturalWidth||im.width,im.naturalHeight||im.height,state,edge);
 const {out}=engine.render({W,H,s:state,c:state.crop});
 const pic=document.createElement('canvas');pic.width=W;pic.height=H;pic.getContext('2d').putImageData(out,0,0);
 return pic
}
function sheetGeometry(width,count){
 const pad=6,gap=width<450?9:13,cols=width<300?1:Math.max(2,Math.min(4,Math.floor((width-2*pad+gap)/177)));
 const tile=Math.floor((width-2*pad-gap*(cols-1))/cols),photoH=Math.round(tile*.66),height=photoH+35;
 const rows=Math.ceil(count/cols),left=(width-cols*tile-(cols-1)*gap)/2;
 const boxes=Array.from({length:count},(_,i)=>({x:left+(i%cols)*(tile+gap),y:pad+Math.floor(i/cols)*(height+gap),w:tile,h:height,photoH}));
 return {boxes,height:Math.max(1,pad*2+rows*(height+gap)-gap)}
}
// Rasterize the actual interactive thumbnail board. Transparent native buttons
// sit over its cells for keyboard focus, screen readers and pointer events.
function drawSheet(canvas,width,tiles,scale=1){
 const geo=sheetGeometry(width,tiles.length);
 canvas.width=Math.round(width*scale);canvas.height=Math.round(geo.height*scale);
 const c=canvas.getContext('2d');c.scale(scale,scale);c.imageSmoothingQuality='high';
 const rounded=(x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r)};
 const fitText=(name,w)=>{
  if(c.measureText(name).width<=w)return name;
  const tail=name.includes('.')?name.slice(name.lastIndexOf('.')).slice(0,7):'';
  let n=name.length-tail.length;
  while(n>1&&c.measureText(name.slice(0,n)+'…'+tail).width>w)n--;
  return name.slice(0,n)+'…'+tail
 };
 c.fillStyle='#191a1f';c.fillRect(0,0,width,geo.height);
 for(let i=0;i<tiles.length;i++){
  const {x,y,w,h,photoH}=geo.boxes[i],{name,pic,selected,raw,failed,flag,rating}=tiles[i];
  c.save();rounded(x,y,w,h,8);c.clip();
  c.fillStyle=selected?'#343146':'#27282f';c.fillRect(x,y,w,h);
  c.fillStyle='#101116';c.fillRect(x,y,w,photoH);
  if(pic){
   const k=Math.min(w/pic.width,photoH/pic.height),dw=pic.width*k,dh=pic.height*k;
   c.drawImage(pic,x+(w-dw)/2,y+(photoH-dh)/2,dw,dh)
  }else{
   c.fillStyle='#b5b6c0';c.font='13px "Segoe UI", Arial';c.textAlign='center';
   c.fillText(failed?'Preview unavailable':'Rendering…',x+w/2,y+photoH/2+4)
  }
  c.textAlign='left';c.font='500 13px "Segoe UI", Arial';c.fillStyle=selected?'#f8f7ff':'#d1d1db';
  c.fillText(fitText(name,w-20-(rating?31:0)),x+10,y+h-13);
  if(rating){
   c.fillStyle='#f6c476';c.textAlign='right';c.fillText(String(rating),x+w-26,y+h-13);
   c.beginPath();
   for(let k=0;k<10;k++){
    const angle=k*Math.PI/5-Math.PI/2,r=k%2?3.1:6.7;
    c.lineTo(x+w-16+r*Math.cos(angle),y+h-18+r*Math.sin(angle))
   }
   c.closePath();c.fill()
  }
  if(raw){
   const tag=raw.preview?'PREVIEW':'RAW';c.font='600 11px "Segoe UI", Arial';c.textAlign='left';
   const tw=c.measureText(tag).width+14;
   c.fillStyle='#0e0e13e0';rounded(x+9,y+9,tw,20,4);c.fill();c.fillStyle='#fafaff';c.fillText(tag,x+16,y+23)
  }
  if(flag){
   c.fillStyle='#15151dd9';rounded(x+9,y+photoH-29,21,21,4);c.fill();
   c.fillStyle='white';c.fillRect(x+14,y+photoH-24,1.5,12);
   c.beginPath();c.moveTo(x+15,y+photoH-24);c.lineTo(x+25,y+photoH-23);
   c.lineTo(x+25,y+photoH-16);c.lineTo(x+15,y+photoH-17);c.closePath();c.fill()
  }
  const px=x+w-30,py=y+9;
  c.fillStyle=selected?'#aa9bff':'#0e0e1477';rounded(px,py,21,21,6);c.fill();
  c.lineWidth=1.5;c.strokeStyle=selected?'#dacfff':'#f9f9ffcf';c.stroke();
  if(selected){
   c.beginPath();c.moveTo(px+5,py+10.5);c.lineTo(px+9,py+14.5);c.lineTo(px+16,py+6.5);
   c.lineWidth=2.2;c.lineJoin=c.lineCap='round';c.strokeStyle='#1d1734';c.stroke()
  }
  c.restore();rounded(x-1,y-1,w+2,h+2,9);c.strokeStyle=selected?'#a798ff':'#3a3b43';c.lineWidth=selected?2:1;c.stroke();
 }
 return geo
}
function batchPanel(){
 if(!batchIds.size)batchIds=new Set((p.file?photos.filter(a=>a.file):photos.filter(a=>!a.file)).map(a=>a.id));
 const looks=[...presets,...custom],hasLook=JSON.stringify(look(s))!==JSON.stringify(look(neutral));
 const selected=hasLook?'source':'keep';
 const b=batchSession={page:0,anchor:-1,render:0,mode:selected,thumbs:new Map(),looks,grouped:Object.keys(sections),before:false};
 const control=(id,t)=>'<button id="'+id+'" type="button">'+t+'</button>';
 const prefs=Object.keys(sections).map((k,i)=>'<label><input type="checkbox" data-pref="'+i+'" '+(!['Optics','Geometry','Calibration'].includes(k)?'checked':'')+'>'+k+'</label>').join('');
 modal('Batch edit','<div class="batchBody">'+
 '<div class="batchPhotos"><div class="picker">'+control('batchAll','All')+control('batchImports','Imports')+control('batchFlags','Flagged')+control('batchClear','Clear')+'<span id="batchCount" aria-live="polite"></span></div>'+
 '<div class="proofScroll"><div id="batchBoard"><canvas aria-hidden="true" id="sheet"></canvas><div id="selectionTargets"></div></div></div>'+
 '<div class="pager">'+control('batchBack','Previous')+'<span id="pageTitle"></span>'+control('batchForward','Next')+control('batchView','Before edits')+'</div></div>'+
 '<div class="batchSide"><label class="cap" for="batchPreset">Edit source</label><select id="batchPreset"><option value="keep">Keep individual edits</option><option value="source">Match '+esc(p.name)+'</option><optgroup label="Presets">'+looks.map(([n],i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('')+'</optgroup></select>'+
 '<div id="batchSync"><details open><summary>Sync adjustments</summary><div class="prefs">'+prefs+'</div></details>'+
 '<p class="help">Crops, masks, repairs and RAW development stay with each photo.</p>'+control('applyBatch','Apply edits')+'</div>'+
 '<div id="batchUndo">'+control('undoBatch','Undo last batch')+'</div><div id="batchFeedback" role="status"></div>'+
 '<div class="batchSettings"><h3>Export selected</h3><div class="field"><label for="zipType">Format</label>'+select('zipType',['JPEG','PNG','WebP','TIFF'],'JPEG')+'</div>'+
 '<div id="zipQualityLine"><div class="between"><label for="zipQuality">Quality</label><span id="zipQVal">95%</span></div><input id="zipQuality" type="range" min="1" max="100" value="95"></div>'+
 '<div class="field"><label for="zipSize">Size</label>'+select('zipSize',['Full size','Long edge'],'Full size')+'</div>'+
 '<div class="field" id="zipEdgeLine" hidden><label for="zipEdge">Long edge (px)</label><input class="text" id="zipEdge" type="number" min="1" max="16384" value="2048"></div>'+
 '<label class="check"><input type="checkbox" id="zipWatermark">Text watermark</label><input class="text" id="zipText" placeholder="Your name" maxlength="64" hidden>'+
 sub('Output options',exportExtras('zip'))+'<p class="help" id="zipHint">Export uses the preview. Choose Apply edits to save changes in Luma.</p></div>'+
 '<button class="primary btn" id="zipDownload">'+icon('download',18)+'<span>Export ZIP</span></button></div></div>','batchDialog');
 $('#batchPreset').value=b.mode;
 $('#batchPreset').onchange=e=>{b.mode=e.target.value;$('#batchFeedback').textContent='';b.before=false;updateBatch()};
 $('#batchBack').onclick=()=>{b.page--;updateBatch(true)};
 $('#batchForward').onclick=()=>{b.page++;updateBatch(true)};
 $('#batchView').onclick=()=>{b.before=!b.before;updateBatch()};
 $('#zipType').onchange=e=>$('#zipQualityLine').hidden=['TIFF','PNG'].includes(e.target.value);
 $('#zipQuality').oninput=e=>$('#zipQVal').textContent=e.target.value+'%';
 $('#zipSize').onchange=e=>$('#zipEdgeLine').hidden=e.target.value!=='Long edge';
 $('#zipWatermark').onchange=e=>$('#zipText').hidden=!e.target.checked;
 for(const el of $$('[data-pref]'))el.onchange=()=>{b.before=false;updateBatch()};
 const pick=arr=>{batchIds=new Set(arr.map(a=>a.id));b.anchor=-1;b.before=false;updateBatch()};
 $('#batchAll').onclick=()=>pick(photos);
 $('#batchClear').onclick=()=>pick([]);
 $('#batchImports').onclick=()=>pick(photos.filter(a=>a.file));
 $('#batchFlags').onclick=()=>pick(photos.filter(a=>a.flag));
 $('#batchFlags').disabled=!photos.some(a=>a.flag);$('#batchImports').disabled=!photos.some(a=>a.file);
 $('#applyBatch').onclick=()=>{
  const n=batchApply(selectedPhotos(),b.template,b.groups,b.thumbs);
  $('#batchFeedback').textContent=n?'Applied edits to '+n+' photo'+(n===1?'':'s')+'.':'These settings already match.';
  b.before=false;b.mode='keep';$('#batchPreset').value='keep';updateBatch()
 };
 $('#undoBatch').onclick=()=>{undoBatch();b.before=false;b.mode='keep';$('#batchPreset').value='keep';updateBatch()};
 $('#zipDownload').onclick=startZip;
 b.obs=new ResizeObserver(()=>{if(b===batchSession&&$('#batchBoard'))repaintBoard(b)});b.obs.observe($('.proofScroll'));
 dialog.addEventListener('close',()=>{b.obs.disconnect();b.render++;if(b===batchSession)batchSession=null},{once:true});
 updateBatch(true)
}
function selectedPhotos(){return photos.filter(a=>batchIds.has(a.id))}
function repaintBoard(b){
 const board=$('#batchBoard');if(!board||!b.tiles||b!==batchSession)return;
 const width=Math.max(160,Math.floor(board.clientWidth));
 const geo=drawSheet($('#sheet'),width,b.tiles,Math.min(devicePixelRatio||1,2));
 const targets=$('#selectionTargets');
 if(targets.children.length!==b.tiles.length||targets.dataset.page!==String(b.page)){
  targets.dataset.page=b.page;
  targets.innerHTML=b.tiles.map((t,i)=>'<button aria-label="'+esc(t.name)+'" title="'+esc(t.name)+'" data-cell="'+i+'"></button>').join('');
  targets.onclick=e=>{
   const el=e.target.closest('button');if(!el)return;
   const i=b.page*pageSize+Number(el.dataset.cell),id=photos[i].id,choose=!batchIds.has(id);
   const from=e.shiftKey&&b.anchor>=0?b.anchor:i;
   for(let j=Math.min(from,i);j<=Math.max(from,i);j++){if(choose)batchIds.add(photos[j].id);else batchIds.delete(photos[j].id)}
   b.anchor=i;updateBatch()
  }
 }
 geo.boxes.forEach(({x,y,w,h},i)=>{
  const button=targets.children[i];button.setAttribute('aria-pressed',String(b.tiles[i].selected));
  Object.assign(button.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
 })
}
async function updateBatch(resetScroll=false){
 const b=batchSession;if(!b||!$('#batchBoard'))return;
 const version=++b.render,count=selectedPhotos().length;
 b.groups=$$('[data-pref]:checked').map(el=>b.grouped[el.dataset.pref]);
 b.template=b.mode==='keep'?null:b.mode==='source'?look(s):{...look(neutral),...copy(b.looks[Number(b.mode)][1])};
 const pages=Math.ceil(photos.length/pageSize);
 b.page=clamp(b.page,0,pages-1);
 $('#batchSync').hidden=!b.template;$('#batchUndo').hidden=!lastBatch;
 $('#applyBatch').disabled=b.before||!count||!b.groups.length;
 $('#zipDownload').disabled=b.before||!count;$('#zipDownload span').textContent='Export ZIP'+(count?' ('+count+')':'');
 $('#zipHint').textContent=b.before?'You are viewing originals with their crops. Choose Show preview to apply or export edits.':b.template?'Export uses the preview. Choose Apply edits to save changes in Luma.':'Export keeps each photo’s individual edits.';
 $('#batchCount').textContent=count+' / '+photos.length+' selected';
 $('#batchView').textContent=b.before?'Show preview':'Before edits';$('#batchView').classList.toggle('on',b.before);
 $('#pageTitle').textContent=pages>1?(b.page+1)+' / '+pages:'';
 $('#batchBack').hidden=$('#batchForward').hidden=pages<2;
 $('#batchBack').disabled=!b.page;$('#batchForward').disabled=b.page+1>=pages;
 $('#pageTitle').hidden=pages<2;
 if(resetScroll)$('.proofScroll').scrollTop=0;
 const page=photos.slice(b.page*pageSize,(b.page+1)*pageSize);
 const prev=b.tiles||[];
 b.thumbs.clear();
 b.tiles=page.map((a,i)=>{
  const selected=batchIds.has(a.id),state=b.before?originalForBatch(a):batchState(a,selected?b.template:null,b.groups),key=a.id+JSON.stringify(state);
  const tile={name:a.name,raw:a.raw,selected,state,key,flag:a.flag,rating:a.rating};
  if(prev[i]?.key===key&&prev[i].pic){tile.pic=prev[i].pic;tile.thumb=prev[i].thumb}
  if(!b.before&&selected&&tile.thumb)b.thumbs.set(a.id,tile.thumb);
  return tile
 });
 repaintBoard(b);
 for(let i=0;i<page.length;i++){
  const a=page[i],tile=b.tiles[i];if(tile.pic)continue;
  try{
   const im=await loadImage(a.preview||a.url);
   if(version!==b.render||b!==batchSession||!$('#sheet'))return;
   tile.pic=processedThumb(im,tile.state);
   tile.thumb=tile.pic.toDataURL('image/jpeg',.85);
   if(!b.before&&tile.selected)b.thumbs.set(a.id,tile.thumb);
  }catch{tile.failed=true}
  if(version!==b.render||b!==batchSession)return;
  repaintBoard(b)
 }
}
// Use the same final encoding path for individual and batch exports.
async function encodePixels(out,{type,quality,credit,alpha=.85,pos='Bottom right',sharpenOut=0}){
 if(sharpenOut){
  const d=out.data,w=out.width,h=out.height,prev=new Uint8ClampedArray(w*4);
  for(let y=1;y<h-1;y++){
   const left=[d[y*w*4],d[y*w*4+1],d[y*w*4+2]];
   for(let x=1;x<w-1;x++)for(let k=0;k<3;k++){
    const i=(y*w+x)*4+k,j=x*4+k,v=d[i],up=y===1?d[i-w*4]:prev[j];
    d[i]=v+sharpenOut*(v-(up+left[k]+d[i+4]+d[i+w*4])*.25);
    left[k]=prev[j]=v
   }
  }
 }
 const useOffscreen=typeof document==='undefined';
 const c=useOffscreen?new OffscreenCanvas(out.width,out.height):document.createElement('canvas');
 c.width=out.width;c.height=out.height;
 const ctx=c.getContext('2d');ctx.putImageData(out,0,0);
 if(type==='image/jpeg'){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.globalCompositeOperation='source-over'}
 if(credit){
  const size=Math.min(Math.max(10,Math.round(c.width*.023)),Math.max(1,c.height*.25));
  ctx.font=size+'px Arial';ctx.fillStyle='#fff';ctx.globalAlpha=alpha;ctx.textAlign=pos.includes('left')?'left':pos==='Center'?'center':'right';ctx.shadowColor='#000';ctx.shadowBlur=size*.15;
  ctx.fillText(credit,pos==='Center'?c.width/2:pos.includes('left')?size:c.width-size,pos==='Center'?c.height/2+size*.35:pos.includes('Top')?size*2:c.height-size,c.width*.9)
 }
 if(type==='image/tiff')return tiffPixels(credit?ctx.getImageData(0,0,c.width,c.height).data:out.data,c.width,c.height);
 const blob=useOffscreen?await c.convertToBlob({type,quality}):await new Promise(resolve=>c.toBlob(resolve,type,quality));
 c.width=c.height=1;
 if(!blob)throw Error('Cannot encode the output');
 return blob
}
async function processFrame(bitmap,state,opt){
 try{
  const {W,H}=outputDimensions(bitmap.width,bitmap.height,state,opt.edge);
  if(W*H>64000000||Math.max(W,H)>16384)throw Error('Resolution above export limit');
  const engine=createEngine();engine.load(bitmap);
  const {out}=engine.render({W,H,c:state.crop,s:state});
  return await encodePixels(out,opt)
 }finally{bitmap.close?.()}
}
function installBatchWorker(){
 self.onmessage=async({data})=>{
  try{self.postMessage({blob:await processFrame(data.bitmap,data.state,data.opt)})}
  catch(e){self.postMessage({error:e.message})}
 }
}
function batchWorkerCode(){
 return [spline,createEngine,tiffPixels,encodePixels,outputDimensions,processFrame,installBatchWorker].map(f=>f.toString()).join('\n')+'\ninstallBatchWorker()'
}
async function outputBlob(a,state,opt){
 const im=await loadImage(a.url);if(processing.stop)throw Error('Cancelled');
 if(typeof OffscreenCanvas==='undefined'||!OffscreenCanvas.prototype.convertToBlob||typeof Worker==='undefined')return processFrame(im,state,opt);
 const src=URL.createObjectURL(new Blob([batchWorkerCode()],{type:'text/javascript'}));
 let w,timeout;
 try{
  w=new Worker(src);
  const bitmap=await createImageBitmap(im);
  if(processing.stop){bitmap.close?.();throw Error('Cancelled')}
  return await new Promise((resolve,reject)=>{
   timeout=setTimeout(()=>reject(Error('Render timed out')),180000);
   decodeJob=()=>reject(Error('Cancelled'));
   w.onmessage=({data})=>data.blob?resolve(data.blob):reject(Error(data.error));
   w.onerror=e=>{e.preventDefault();reject(Error('Worker failed'))};
   w.postMessage({bitmap,state,opt},[bitmap])
  })
 }catch(e){
  if(processing.stop)throw e;
  w?.terminate();return processFrame(im,state,opt)
 }finally{w?.terminate();clearTimeout(timeout);URL.revokeObjectURL(src);decodeJob=null}
}
// ZIP store mode avoids recompressing JPEG, PNG and WebP. File names use UTF-8.
function zipWriter(){
 const encoder=new TextEncoder(),parts=[],directory=[],used=new Set(),lut=new Uint32Array(256);
 let offset=0;
 for(let n=0;n<256;n++){
  let v=n;for(let i=0;i<8;i++)v=v&1?(v>>>1)^0xedb88320:v>>>1;lut[n]=v
 }
 function filename(name,ext){
  let base=name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim().replace(/^\.+/,'').slice(0,70)||'photo';
  base+='-edited';let x=base+'.'+ext,n=1;
  while(used.has(x.toLowerCase()))x=base+'-'+(++n)+'.'+ext;
  used.add(x.toLowerCase());return x
 }
 const now=new Date(),time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1,day=(now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate();
 function header(size){
  const arr=new Uint8Array(size),v=new DataView(arr.buffer);
  return {arr,u:(o,n)=>v.setUint16(o,n,true),l:(o,n)=>v.setUint32(o,n,true)}
 }
 async function add(name,blob){
  if(offset+blob.size>1900000000||directory.length>=65000)throw RangeError('Archive size limit');
  const file=filename(name,blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':blob.type==='image/tiff'?'tif':'png');
  const rawName=encoder.encode(file),bytes=new Uint8Array(await blob.arrayBuffer());
  let crc=0xffffffff;
  for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^lut[(crc^bytes[i])&255];
  crc^=0xffffffff;
  const h=header(30+rawName.length);
  h.l(0,0x04034b50);h.u(4,20);h.u(6,0x800);h.u(10,time);h.u(12,day);h.l(14,crc);h.l(18,blob.size);h.l(22,blob.size);h.u(26,rawName.length);h.arr.set(rawName,30);
  const d=header(46+rawName.length);d.l(0,0x02014b50);d.u(4,20);d.arr.set(h.arr.subarray(4,30),6);d.l(42,offset);d.arr.set(rawName,46);
  parts.push(h.arr,blob);directory.push(d.arr);offset+=h.arr.length+blob.size;
  return file
 }
 function finish(){
  const end=header(22);end.l(0,0x06054b50);end.u(8,directory.length);end.u(10,directory.length);
  end.l(12,directory.reduce((n,a)=>n+a.length,0));end.l(16,offset);
  return new Blob([...parts,...directory,end.arr],{type:'application/zip'})
 }
 return {add,finish}
}
async function startZip(){
 const b=batchSession,targets=selectedPhotos();if(!targets.length||processing||exporting)return;
 if($('#zipSize').value==='Long edge'&&(!$('#zipEdge').value||!$('#zipEdge').reportValidity()))return;
 const opt={...exportPrefs('zip'),type:'image/'+$('#zipType').value.toLowerCase(),edge:$('#zipSize').value==='Long edge'?Number($('#zipEdge').value):0,quality:Number($('#zipQuality').value)/100,credit:$('#zipWatermark').checked?$('#zipText').value.trim():''};
 const skipped=[],files=[];let zip=zipWriter(),parts=0,volume=0;
 b.render++;b.obs.disconnect();batchSession=null;processing={stop:false};
 workingModal('Exporting selected photos','Preparing images…');
 const progress=$('#progressBar');progress.max=targets.length;progress.value=0;
 function finishPart(){
  if(!volume)return;
  const data=zip.finish();
  const name=parts?'Luma-photos-'+(parts+1)+'.zip':'Luma-photos.zip';
  files.push({data,name});parts++;zip=zipWriter();volume=0
 }
 try{
  for(let i=0;i<targets.length;i++){
   if(processing.stop)break;
   const a=targets[i];
   $('#progressText').textContent=(i+1)+' of '+targets.length+' · '+a.name;
   try{
    const state=batchState(a,b.template,b.groups);
    const blob=await outputBlob(a,state,opt);
    if(processing.stop)break;
    if(volume+blob.size>480000000)finishPart();
    await zip.add(a.name,blob);volume+=blob.size
   }catch(e){if(processing.stop)break;skipped.push(a.name)}
   progress.value=i+1
  }
  if(processing.stop){dialog.close();toast('Batch export cancelled');return}
  finishPart();
  const count=targets.length-skipped.length;
  if(files.length===1&&!skipped.length){
   saveBlob(files[0].data,files[0].name);dialog.close();toast('Exported '+count+' photos · '+bytes(files[0].data.size),3500)
  }else{
   modal('Batch export', '<p>'+count+' of '+targets.length+' images ready.</p>'+
    files.map(({data,name},i)=>'<button class="wide secondary" data-savezip="'+i+'">'+icon('download',16)+name+' · '+bytes(data.size)+'</button>').join('')+
    (skipped.length?'<h3>Skipped files</h3><p class="help filelist">'+skipped.map(esc).join('<br>')+'</p><p class="help">Try a smaller long edge for these photos.</p>':'')+act('close','Done','','primary btn wide'));
   for(const el of $$('[data-savezip]'))el.onclick=()=>{const {data,name}=files[Number(el.dataset.savezip)];saveBlob(data,name)}
  }
 }catch{dialog.close();toast('Unable to finish the ZIP. Try a smaller batch.',4500)}
 finally{processing=false}
}
