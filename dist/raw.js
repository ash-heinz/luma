// Camera files stay local. Each decoding job gets a fresh worker and releases
// the WASM heap after producing its lossless display copy.
const rawPattern=/\.(3fr|arw|bay|cap|cr2|cr3|crw|dcr|dng|erf|fff|iiq|kdc|mef|mos|mrw|nef|nrw|orf|ori|pef|ptx|raf|raw|rw2|rwl|sr2|srf|srw|x3f)$/i;
const initialRaw=()=>({balance:'Camera',highlight:'Clip',light:'Auto',ev:0,quality:'High'});
const canDevelop=a=>!!a.raw&&!a.raw.preview;
let processing=false,decodeJob=null;
function rawOptions(settings) {
 return {
  useCameraWb:+(settings.balance==='Camera'),useAutoWb:+(settings.balance==='Auto'),
  useCameraMatrix:1,outputColor:1,outputBps:settings.sixteen?16:8,
  noAutoBright:+(settings.light==='Manual'),bright:2**settings.ev,
  highlight:({Clip:0,Blend:2,Recover:5})[settings.highlight],
  userQual:settings.quality==='Fast'?0:3,gamm:[1/2.4,12.92]
 }
}
function decodeCamera(lib,bytes,settings,allowPreview){
 const decoder=new lib.LibRaw();
 try{
  decoder.open(bytes,rawOptions(settings));
  const info=decoder.metadata(false);
  const raw={make:info.camera_make||'',model:info.camera_model||'',width:info.width,height:info.height,iso:info.iso_speed,aperture:info.aperture,shutter:info.shutter,focal:info.focal_len};
  try{
   if(info.width*info.height>64000000||Math.max(info.width,info.height)>16384)throw Error('Above the full-resolution limit');
   const frame=decoder.imageData();
   if(!frame?.width||!frame.height||frame.bits!==(settings.sixteen?16:8)||![1,3,4].includes(frame.colors)||frame.data.length!==frame.width*frame.height*frame.colors)throw Error('Incomplete camera frame');
   if(settings.sixteen){
    const n=frame.width*frame.height,rgb=new Uint16Array(n*3);
    if(frame.colors===3)rgb.set(frame.data);
    else for(let i=0;i<n;i++)for(let k=0;k<3;k++)rgb[3*i+k]=frame.data[i*frame.colors+(frame.colors===1?0:k)];
    return {raw,renderFile:tiffPixels(rgb,frame.width,frame.height,16,3)}
   }
   const rgba=new Uint8ClampedArray(frame.width*frame.height*4),d=frame.data,n=frame.colors;
   for(let j=0,i=0;i<rgba.length;i+=4,j+=n){
    rgba[i]=d[j];rgba[i+1]=n===1?d[j]:d[j+1];rgba[i+2]=n===1?d[j]:d[j+2];rgba[i+3]=255
   }
   return {raw,width:frame.width,height:frame.height,rgba}
  }catch(err){
   if(allowPreview){
    const thumb=decoder.thumbnailData();
    if(thumb?.format==='jpeg'&&thumb.data?.length)return {raw:{...raw,preview:true},jpg:thumb.data}
   }
   throw err
  }
 }finally{decoder.delete()}
}
async function decodeWorker(){
 self.onmessage=async ({data:{file,settings,wasm,allowPreview}})=>{
  try{
   const lib=await Module({wasmBinary:wasm,locateFile:()=>'libraw.wasm',printErr:()=>{}});
   const result=decodeCamera(lib,new Uint8Array(await file.arrayBuffer()),settings,allowPreview);
   if(result.renderFile)self.postMessage(result);
   else if(result.jpg)self.postMessage({raw:result.raw,renderFile:new Blob([result.jpg],{type:'image/jpeg'})});
   else if(typeof OffscreenCanvas!=='undefined'&&OffscreenCanvas.prototype.convertToBlob){
    const c=new OffscreenCanvas(result.width,result.height);
    c.getContext('2d').putImageData(new ImageData(result.rgba,result.width,result.height),0,0);
    self.postMessage({raw:result.raw,renderFile:await c.convertToBlob({type:'image/png'})})
   }else self.postMessage(result,[result.rgba.buffer])
  }catch(e){self.postMessage({error:e?.message||'Camera format not supported'})}
 };
}
function cameraWorkerCode(classic=false){
 // A local file cannot reliably load a module worker from an opaque origin.
 // Keep the vendor file intact and adapt just its module wrapper for Blob URLs.
 const decoder=classic?rawDecoder.js.replaceAll('import.meta.url','self.location.href').replace('export default Module;',''):rawDecoder.js;
 return decoder+'\n'+tiffPixels.toString()+'\n'+rawOptions.toString()+'\n'+decodeCamera.toString()+'\n('+decodeWorker.toString()+')();'
}
async function developFile(file,settings,allowPreview=true){
 if(file.size>320*1024*1024)throw Error('Camera file exceeds 320 MB');
 const src=rawDecoder.worker||URL.createObjectURL(new Blob([cameraWorkerCode(true)],{type:'text/javascript'}));
 let timer,w;
 try{
  const result=await new Promise((resolve,reject)=>{
   w=new Worker(src,{type:rawDecoder.worker?'module':'classic',name:'luma-raw'});
   decodeJob=()=>reject(Error('Cancelled'));
   timer=setTimeout(()=>reject(Error('RAW processing timed out')),180000);
   w.onerror=e=>{e.preventDefault();reject(Error(e.message||'RAW worker unavailable'))};
   w.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
   const wasm=Uint8Array.from(atob(rawDecoder.bin),c=>c.charCodeAt(0));
   w.postMessage({file,settings,allowPreview,wasm},[wasm.buffer])
  });
  if(!result.renderFile){
   const c=document.createElement('canvas');c.width=result.width;c.height=result.height;
   c.getContext('2d').putImageData(new ImageData(result.rgba,c.width,c.height),0,0);
   result.renderFile=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
   if(!result.renderFile)throw Error('Could not create the display copy')
  }
  return {raw:result.raw,renderFile:result.renderFile}
 }finally{decodeJob=null;clearTimeout(timer);w?.terminate();if(!rawDecoder.worker)URL.revokeObjectURL(src)}
}
function cameraLabel(a){
 const r=a.raw;if(!r)return '';
 return ((r.model||'').toLowerCase().startsWith((r.make||'').toLowerCase())?r.model:[r.make,r.model].filter(Boolean).join(' '))||a.name.split('.').pop().toUpperCase()
}
function photoKind(a){
 return a.raw?(a.raw.preview?'JPEG preview':a.name.split('.').pop().toUpperCase()+' · RAW'):(a.file?.type.split('/')[1]||'JPEG').toUpperCase()
}
function rawInfo(a){
 if(!a.raw)return [];
 const r=a.raw;
 return [['Camera',cameraLabel(a)],['Source pixels',r.preview?'Embedded preview':'Developed RAW'],['Sensor file',r.width+' × '+r.height],['ISO',r.iso],['Aperture',r.aperture?'f/'+Number(r.aperture.toFixed(1)):null],['Shutter',r.shutter>0?(r.shutter<1?'1/'+Math.round(1/r.shutter):r.shutter.toFixed(1))+' s':null],['Focal length',r.focal?Math.round(r.focal)+' mm':null]].filter(row=>row[1])
}
function rawPanel(){
 if(!p.raw)return '';
 if(p.raw.preview)return '<div class="rawHeading previewLabel">Embedded JPEG preview · Full RAW unavailable</div>';
 return '<button class="rawHeading" data-act="develop" title="Reprocess the original sensor file">'+icon('camera',17)+'<span>'+esc(cameraLabel(p))+'</span><strong>Develop RAW</strong></button>'
}
function rawDialog(){
 const r=p.settings||initialRaw();
 const field=(id,n,opts,val)=>'<div class="field"><label for="'+id+'">'+n+'</label>'+select(id,opts,val)+'</div>';
 modal('Develop RAW','<p class="help">'+esc(cameraLabel(p))+' · '+p.w+' × '+p.h+'</p>'+
  field('rawWB','White balance',['Camera','Auto','Daylight'],r.balance)+field('rawHi','Highlights',['Clip','Blend','Recover'],r.highlight)+
  field('rawQuality','Demosaic',['High','Fast'],r.quality)+field('rawLight','Brightness',['Auto','Manual'],r.light)+
  '<div class="between"><label for="rawEV">Exposure compensation</label><span id="evText">'+r.ev.toFixed(2)+' EV</span></div><input id="rawEV" type="range" min="-3" max="3" step=".25" value="'+r.ev+'">'+
  '<p class="help">Process the original sensor data again. Your edits, masks and crop will stay in place. You can undo this step in History.</p>'+act('applyRaw','Develop photo','camera','primary btn wide'));
 $('#rawEV').oninput=e=>$('#evText').textContent=Number(e.target.value).toFixed(2)+' EV'
}
function workingModal(title,caption){
 modal(title,'<p id="progressText" class="help">'+esc(caption)+'</p><progress id="progressBar"></progress>'+act('stopWork','Cancel','','secondary wide'));
 dialog.querySelector('[data-act=close]').hidden=true
}
async function redevelop(settings,historyIndex=null){
 if(!canDevelop(p)||processing)return;
 const a=p;processing={stop:false};workingModal('Developing RAW',a.name);
 let newUrl,old=a.url;
 try{
  const {raw,renderFile}=await developFile(a.file,settings,false);
  if(processing.stop)throw Error('Cancelled');
  newUrl=URL.createObjectURL(renderFile);
  const im=await loadImage(newUrl);
  if(processing.stop)throw Error('Cancelled');
  const thumb=miniature(im);
  Object.assign(a,{raw,renderFile,url:newUrl,settings:copy(settings),preview:thumb,thumb});
  if(historyIndex!==null){
   a.index=historyIndex;s=a.state=copy(a.steps[historyIndex].state);maskId=s.masks.at(-1)?.id;healIndex=-1;ratio='Free'
  }else{
   a.steps.length=a.index+1;a.steps.push({name:'Develop RAW',state:copy(s),settings:copy(settings)});
   if(a.steps.length>65)a.steps.splice(1,1);
   a.index=a.steps.length-1;
  }
  const saved=await savePhoto(a);
  persist();a.refreshThumb=true;await choose(a);URL.revokeObjectURL(old);
  toast(saved?'RAW developed':'Developed for this session. Browser storage unavailable.',3500)
 }catch(e){
  if(newUrl&&a.url!==newUrl)URL.revokeObjectURL(newUrl);
  toast(processing.stop?'Development cancelled':'Could not develop this file with those settings.',3800)
 }finally{dialog.close();processing=false}
}
function miniature(im){
 const t=document.createElement('canvas'),w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;
 const z=Math.min(1,420/Math.max(w,h));
 t.width=Math.max(1,Math.round(w*z));t.height=Math.max(1,Math.round(h*z));
 t.getContext('2d').drawImage(im,0,0,t.width,t.height);return t.toDataURL('image/jpeg',.9)
}
async function savePhoto(a){
 const ok=await dbRun('put',{id:a.id,file:a.file,renderFile:a.renderFile,thumb:a.preview,raw:a.raw,settings:a.settings});
 a.temporary=!ok;return !!ok
}
// Optional local smoke test. No user image is read, written or downloaded.
async function checkBrowser(){
 if(processing||exporting)return;
 const rows=[],images=[];
 processing={stop:false};
 workingModal('Checking this browser','Developing a test DNG and rendering a sample photo.');
 const progress=$('#progressBar');progress.max=3;progress.value=0;
 const add=(name,ok)=>rows.push([name,ok?'Passed':'Unavailable']);
 let url;
 try{
  try{
   const result=await developFile(new Blob([testDng()]),initialRaw(),false);
   url=URL.createObjectURL(result.renderFile);
   const im=await loadImage(url),pic=processedThumb(im,defaults(),480),ctx=pic.getContext('2d');
   const ok=pic.width===480&&pic.height===288&&[0,1,2].every(i=>{
    const sample=ctx.getImageData(30+60*i,200,1,1).data;
    return sample[i]>sample[(i+1)%3]+75&&sample[i]>sample[(i+2)%3]+75
   });
   add('DNG color and size',ok);images.push({name:'DNG test',pic,raw:result.raw})
  }catch(err){console.warn('DNG diagnostic',err.message);add('DNG decoding',false)}
  if(processing.stop)return;
  progress.value=1;
  const sample=photos.find(a=>a.id==='demo0');
  try{
   const im=await loadImage(sample.url);
   images.push({name:'Original',pic:processedThumb(im,defaults(),480)});
   const opt={edge:480,quality:.95,type:'image/png',credit:''};
   const out=await outputBlob(sample,{...defaults(),bw:true},opt);
   const bitmap=await createImageBitmap(out);
   const pic=processedThumb(bitmap,defaults(),480);bitmap.close?.();
   const data=pic.getContext('2d').getImageData(0,0,pic.width,pic.height).data;
   let min=255,max=0,delta=0;
   for(let i=0;i<data.length;i+=4){
    min=Math.min(min,data[i]);max=Math.max(max,data[i]);
    delta=Math.max(delta,Math.abs(data[i]-data[i+1]),Math.abs(data[i]-data[i+2]))
   }
   add('Monochrome export',pic.width===480&&pic.height===320&&max-min>60&&delta<=2);
   images.push({name:'Edited PNG',pic,selected:true});progress.value=2;
   const z=zipWriter();await z.add('Test',out);await z.add('Test',out);
   const blob=z.finish(),end=new DataView(await blob.slice(-22).arrayBuffer());
   add('Batch ZIP',end.getUint32(0,true)===0x06054b50&&end.getUint16(10,true)===2)
  }catch{add('Export test',false)}
  if(processing.stop)return;
  progress.value=3;
  const storage=await db;rows.push(['Local photo storage',storage?'Available':'Session only']);
  modal('Browser checks',keylines(rows)+'<p class="help">These checks use only test images. Your photos and settings stay unchanged.</p><canvas id="checkSheet" style="width:100%;display:block;border-radius:7px"></canvas>'+act('close','Done','','primary btn wide'));
  if(images.length)drawSheet($('#checkSheet'),images.length===3?550:344,images,2)
 }finally{
  if(url)URL.revokeObjectURL(url);
  if(processing.stop)dialog.close();
  processing=false
 }
}
async function importPhotos(files){
 const batch=[...files];if(!batch.length||processing||exporting)return;
 const added=[],failed=[],previews=[];
 let saved=true;
 processing={stop:false};
 workingModal('Import photos',batch[0].name);
 try{
  for(const file of batch){
   if(processing.stop)break;
   const i=added.length+failed.length;
   $('#progressText').textContent=(i+1)+' of '+batch.length+' · '+file.name;
   $('#progressBar').max=batch.length;$('#progressBar').value=i;
   let url;
   try{
    if(file.type==='image/svg+xml'||/\.svgz?$/i.test(file.name))throw Error('Unsupported format');
    const isRaw=rawPattern.test(file.name);
    const settings=isRaw?initialRaw():undefined;
    const {raw,renderFile}=isRaw?await developFile(file,settings):/\.tiff?$/i.test(file.name)?{renderFile:await importTiff(file)}:{};
    if(processing.stop)break;
    url=URL.createObjectURL(renderFile||file);
    const im=await loadImage(url);
    if(processing.stop){URL.revokeObjectURL(url);break}
    const id='file'+Date.now()+'-'+Math.random().toString(36).slice(2);
    const a=entry(id,file.name,url,file);
    a.w=im.naturalWidth;a.h=im.naturalHeight;
    a.thumb=a.preview=miniature(im);a.raw=raw;a.settings=settings;a.renderFile=renderFile;
    if(canDevelop(a))a.steps[0].settings=copy(settings);
    if(raw?.preview)previews.push(a.name);
    added.push(a);if(!await savePhoto(a))saved=false
   }catch(e){if(url)URL.revokeObjectURL(url);if(!processing.stop)failed.push(file.name)}
  }
  if(added.length){
   photos.unshift(...added);lastImport=added.map(a=>a.id);batchIds=new Set(lastImport);await choose(added[0])
  }
  dialog.close();
  const message=(processing.stop?'Stopped · ':'')+added.length+' of '+batch.length+' imported';
  if(failed.length||previews.length||!saved){
   const list=(title,items)=>items.length?'<h3>'+title+'</h3><div class="help filelist">'+items.map(esc).join('<br>')+'</div>':'';
   modal(message,list('Embedded JPEG only',previews)+list('Unsupported or unreadable',failed)+
    (failed.length?'<p class="help">Try a camera-supported DNG or a JPEG copy. Your other imports are available in the filmstrip.</p>':'')+
    (!saved?'<p class="help">Some photos are temporary. Local storage is unavailable or full.</p>':'')+act('close','Done','','secondary wide'))
  }else toast(message+(added.length>1?' · Press B to edit together':''),3200)
 }finally{processing=false}
 return added
}
