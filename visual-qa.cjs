// Offline pixel and workflow tests for the single-file build.
// Run node visual-qa.cjs [path/to/camera/file ...] with @napi-rs/canvas installed.
const {createCanvas,Canvas,ImageData,loadImage:readImage}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=process.env.LUMA_TEST_DIR||'qa-output';fs.mkdirSync(output,{recursive:true});
const save=(name,data)=>fs.writeFileSync(path.join(output,name),data);
const noop=()=>{},memory=new Map(),elements=new Map();
function element(k){
 if(!elements.has(k)){
  const isCan=['#photo','#original','#guides','#hist','#wheel','#curve','#sheet','#checkSheet'].includes(k);
  const el=isCan?createCanvas(640,164):{};
  Object.assign(el,{style:{setProperty:noop},addEventListener:noop,scrollIntoView:noop,classList:{add:noop,remove:noop,toggle:noop},querySelector:()=>element('child'),setAttribute:noop,dataset:{},showModal(){this.open=true},close(){this.open=false}});
  elements.set(k,el)
 }
 return elements.get(k)
}
function documentForTest(){
 return {createElement(k){if(k==='canvas')return createCanvas(1,1);return element('new'+k)},querySelector:element,querySelectorAll:k=>k==='[data-pref]:checked'?[{dataset:{pref:'0'}},{dataset:{pref:'1'}}]:[],addEventListener:noop}
}
function loadBundle(){
 const html=fs.readFileSync('Luma.html','utf8');
 assert.ok(!html.includes('<script src=')&&!html.includes('<link rel="stylesheet"'));
 const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
 assert.equal(scripts.length,9);
 const body=scripts.join('\n').replace(/init\(\);\s*$/,'');
 const stub={document:documentForTest(),ImageData,OffscreenCanvas:Canvas,window:{addEventListener:noop},devicePixelRatio:1,ResizeObserver:class{observe(){}},requestAnimationFrame:noop,localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)}};
 const fn=new Function(...Object.keys(stub),body+'\nreturn ('+test.toString()+')');
 return fn(...Object.values(stub))
}
async function test({assert,readImage,createCanvas,save,fs,files,dng,blobAt}){
 const mini=async a=>readImage(Buffer.from(assets[a],'base64'));
 const bytes64=Buffer.from(rawDecoder.bin,'base64');assert.ok(bytes64.equals(fs.readFileSync('vendor/libraw.wasm')));
 assert.ok(WebAssembly.validate(bytes64));
 // Exercise the exact worker programs against a known Bayer pattern in
 // addition to direct calls on any optional real camera input files.
 const worker={postMessage:msg=>{worker.last=msg}};
 let rawHandler;
 // Native Canvas returns a different concrete class from its constructor.
 const shim={self:worker,ImageData,OffscreenCanvas:createCanvas(1,1).constructor};
 const localWorker=cameraWorkerCode(true);
 assert.ok(!localWorker.includes('import.meta.url')&&!localWorker.includes('export default Module'));
 new Function(localWorker);
 const cameraSource='const {self,ImageData,OffscreenCanvas}=globalThis.__testShim;\n'+cameraWorkerCode();
 globalThis.__testShim=shim;
 try{
  await import('data:text/javascript;base64,'+Buffer.from(cameraSource).toString('base64'));
  rawHandler=worker.onmessage;
  await worker.onmessage({data:{file:new Blob([dng()]),settings:initialRaw(),wasm:bytes64,allowPreview:false}});
  const {renderFile,raw,error}=worker.last;
  assert.ok(renderFile,error||'Worker produced no PNG');assert.equal(renderFile.type,'image/png');
  assert.ok(!raw.preview);assert.equal(raw.width,480);assert.equal(raw.height,288);
  await rawHandler({data:{file:new Blob([dng()]),settings:{...initialRaw(),sixteen:true},wasm:bytes64,allowPreview:false}});
  const tiff=worker.last.renderFile;assert.equal(tiff?.type,'image/tiff');
  const tiffBytes=Buffer.from(await tiff.arrayBuffer());
  assert.equal(tiffBytes.readUInt16LE(196),16);assert.equal(tiffBytes.length,224+480*288*6);
  save('sensor.tif',tiffBytes);
  const imported=await readTiff(tiff);
  assert.equal(imported.frame.width,480);assert.equal(imported.frame.height,288);
  assert.ok(imported.frame.data[(200*480+30)*4]>215);
  assert.ok(imported.frame.data[(200*480+90)*4+1]>215);
  assert.ok(imported.frame.data[(200*480+150)*4+2]>215);
  await assert.rejects(readTiff(new Blob([tiffBytes.slice(0,100)])));
  const png=Buffer.from(await renderFile.arrayBuffer());
  const chart=await readImage(png);save('test-dng.png',png);
  const pixels=createCanvas(480,288).getContext('2d');pixels.drawImage(chart,0,0);
  for(let i=0;i<3;i++){
   const color=pixels.getImageData(i*60+30,200,1,1).data;
   assert.ok(color[i]>color[(i+1)%3]+80&&color[i]>color[(i+2)%3]+80)
  }
  new Function(...Object.keys(shim),batchWorkerCode())(...Object.values(shim));
  await worker.onmessage({data:{bitmap:chart,state:{...defaults(),saturation:-100},opt:{type:'image/png',edge:240}}});
  assert.ok(worker.last.blob,worker.last.error);
  const proof=await readImage(Buffer.from(await worker.last.blob.arrayBuffer()));
  assert.equal(proof.width,240);assert.equal(proof.height,144);
  pixels.drawImage(proof,0,0);
  const [r,g,b]=pixels.getImageData(15,100,1,1).data;
  assert.ok(Math.abs(r-g)<2&&Math.abs(b-g)<2);
  console.log('RAW and export worker programs passed Bayer DNG, RGB order, monochrome and size checks')
 }finally{delete globalThis.__testShim}
 const libFactory=(await import('data:text/javascript;base64,'+Buffer.from(rawDecoder.js).toString('base64'))).default;
 const lib=await libFactory({wasmBinary:bytes64,locateFile:()=>''});
 const renderRaw=(file,settings)=>{
  const {raw,rgba,width,height}=decodeCamera(lib,new Uint8Array(fs.readFileSync(file)),settings,false);
  assert.ok(!raw.preview&&rgba.length===width*height*4);
  const c=createCanvas(width,height);c.getContext('2d').putImageData(new ImageData(rgba,width,height),0,0);
  return {pic:c,raw}
 };
 let rejected=false;
 try{decodeCamera(lib,new Uint8Array([1,2,3,4]),initialRaw(),true)}catch{rejected=true}
 assert.ok(rejected);
 const testing=[],clock=Date.now();
 const zip=zipWriter();
 const zipEntry=async(im,state,name,opt={})=>{
  const blob=await processFrame(im,state,{type:'image/jpeg',edge:840,quality:.93,credit:'',...opt});
  const data=Buffer.from(await blob.arrayBuffer());const decoded=await readImage(data);
  const filename=await zip.add(name,blob);
  assert.ok(decoded.width&&decoded.height);
  return {name:filename,pic:decoded}
 };
 for(const file of files){
  const {raw,pic}=renderRaw(file,initialRaw());
  const frame=processedThumb(pic,defaults(),500);
  if(testing.length===0){
   const negative=decodeCamera(lib,new Uint8Array(fs.readFileSync(file)),{...initialRaw(),sixteen:true},false);
   const b=await readTiff(negative.renderFile);assert.equal(b.frame.width,pic.width);assert.equal(b.frame.height,pic.height);
   save('real-raw.tif',Buffer.from(await negative.renderFile.arrayBuffer()))
  }
  const a={name:file.split(/[\\/]/).pop(),raw,pic:frame,selected:true};
  testing.push(a);
  console.log(cameraLabel(a),pic.width,pic.height,photoKind(a));
  const edits={...defaults(),...presets[2][1]};
  const out=await zipEntry(pic,edits,a.name);
  assert.equal(Math.max(out.pic.width,out.pic.height),Math.min(840,Math.max(pic.width,pic.height)));
  if(testing.length===1){
   const second=renderRaw(file,{...initialRaw(),balance:'Auto',ev:-1,highlight:'Blend',quality:'Fast'});
   assert.notDeepEqual(frame.toBuffer('image/png'),processedThumb(second.pic,defaults(),500).toBuffer('image/png'))
  }
  pic.width=pic.height=1
 }
 const tiles=[];
 const variants=[0,1,3,2,5,4];
 for(let i=0;i<variants.length;i++){
  const im=await mini(variants[i]);
  const state=i>2?{...defaults(),...presets[5][1]}:defaults();
  const pic=processedThumb(im,state,520);
  tiles.push({name:photos[variants[i]].name,selected:i>=3,flag:i===3,rating:i===3?4:0,pic});
 }
 const canvas=createCanvas(1,1);
 const board=(width,images,file,scale=1)=>{
  const geo=drawSheet(canvas,width,images,scale);
  assert.ok(geo.boxes.every(c=>c.x>=0&&c.y>=0&&c.x+c.w<=width&&c.y+c.h<=geo.height));
  save(file,canvas.toBuffer('image/png'));
 };
 board(752,testing.concat(tiles),'desktop.png',1.5);
 board(336,testing.concat(tiles).slice(0,6),'mobile.png',2);
 board(308,[{...tiles[3],name:'My very long camera filename arctic sunset.CR3',raw:{preview:true}},tiles[4],tiles[1],tiles[0]],'narrow.png',2);
 const compare=[];
 const styles=[['Original',null],['Golden Hour',1],['Silver Gelatin',5]];
 for(const [name,n] of styles){
  for(const i of [0,4,3]){
   const im=await mini(i);const state={...defaults(),...(n===null?{}:presets[n][1])};
   const pic=processedThumb(im,state,600);
   compare.push({name:(i===4?'Portrait':photos[i].name.replace('.jpg',''))+' · '+name,selected:n!==null,pic})
  }
 }
 board(698,compare,'comparison.png',2);
 const hero=await mini(0);const original=defaults();
 const sixteen=await processFrame(hero,defaults(),{type:'image/tiff',edge:600,credit:'Luma',sharpenOut:.55,pos:'Top left',alpha:.7});
 save('edited.tif',Buffer.from(await sixteen.arrayBuffer()));
 const reimported=await importTiff(sixteen);const test8=await readImage(Buffer.from(await reimported.arrayBuffer()));assert.equal(test8.width,600);assert.equal(test8.height,400);
 const lake=makePoint([18,96,111]);Object.assign(lake,{hue:-31,sat:22,hr:22,sr:42,lr:32});
 const sky={...newMask('linear'),line:[.5,.13,.5,.65],exposure:-1.25,tint:23,parts:[{...newShape('radial'),op:'Subtract',line:[.53,.29,.25,.48]}]};
 const inputs=[
 ['Original',0,{}],['Point Color · water',0,{points:[lake]}],['Sky · combined mask',0,{masks:[sky]}],
 ['Original',4,{}],['Portrait · glow',4,{profile:'Portrait',glow:65,glowSize:60,glowThreshold:50}],['B&W · eight channels',4,{bw:true,monoMix:[28,39,18,-20,-20,-25,-25,0],contrast:14}],
 ['Original',3,{}],['Landscape · curves',3,{profile:'Landscape',zone:[-32,10,14,18]}],['Warm · film grain',3,{profile:'Warm',profileAmount:150,vignette:-47,roundness:25,grain:28}]
 ];
 const sheet=[];
 for(const [name,id,edits] of inputs){const pic=processedThumb(await mini(id),{...defaults(),...edits},500);sheet.push({name,selected:name!=='Original',pic})}
 board(696,sheet,'new-tools.png',2);
 const originPic=processedThumb(hero,defaults(),800),cx=originPic.getContext('2d');
 const one=cx.getImageData(0,0,510,460),two=cx.getImageData(290,0,510,460),off=findTranslation(one,two,true);
 assert.ok(Math.abs(off.x-290)<=1&&Math.abs(off.y)<=1,JSON.stringify(off));
 const combined=composeMerge([one,two],[{x:0,y:0},off],true);
 const outPan=createCanvas(combined.width,combined.height);outPan.getContext('2d').putImageData(combined,0,0);
 save('panorama.png',outPan.toBuffer('image/png'));
 const stack=[-.95,0,.95].map(exposure=>{const img=processedThumb(hero,{...defaults(),exposure},600);return img.getContext('2d').getImageData(0,0,img.width,img.height)});
 const fused=composeMerge(stack,[{x:0,y:0},{x:0,y:0},{x:0,y:0}],false);
 const outFusion=createCanvas(fused.width,fused.height);outFusion.getContext('2d').putImageData(fused,0,0);
 save('fusion.png',outFusion.toBuffer('image/png'));
 console.log('Sensor TIFF, rendered TIFF, alignment, panorama and fusion checks passed')
 const clamped={...defaults(),turn:1,crop:{x:.125,y:0,w:.75,h:1},masks:[{...defaults(),id:1,visible:true,amount:100,type:'radial',line:[.55,.38,.92,.75],exposure:1.1,feather:70}]};
 const item1=await zipEntry(hero,original,'सूरज.jpg');
 const item2=await zipEntry(hero,clamped,'सूरज.jpg',{credit:'Luma',edge:600});
 assert.equal(item1.name,'सूरज-edited.jpg');assert.equal(item2.name,'सूरज-edited-2.jpg');
 assert.equal(item2.pic.width,300);assert.equal(item2.pic.height,600);
 const img2=await zipEntry(hero,{...defaults(),turn:1,flipX:true},'a.png',{type:'image/png'});
 const img3=await zipEntry(hero,{...defaults(),saturation:-100},'b.webp',{type:'image/webp'});
 assert.ok(img2.name.endsWith('.png')&&img3.name.endsWith('.webp'));
 save('batch.zip',Buffer.from(await zip.finish().arrayBuffer()));
 const engine=createEngine();engine.load(hero);
 let j={s:{...defaults(),exposure:.3,shadows:22},W:840,H:560,c:full,preview:true};
 const base=engine.render(j);histogram=base.hist;paintHistogram();save('histogram.png',$('#hist').toBuffer('image/png'));
 const curve=$('#curve');curve.width=560;curve.height=420;s.curves[0]=[[0,12],[55,30],[185,210],[255,252]];drawCurve();save('curve.png',curve.toBuffer('image/png'));
 $('#wheel').width=$('#wheel').height=380;s.grades[1]=[193,43,2];drawWheel();save('wheel.png',$('#wheel').toBuffer('image/png'));
 const wheel=$('#wheel').getContext('2d');
 for(const [k,x,y] of [[0,362,190],[1,104,339],[2,104,41]]){
  const px=wheel.getImageData(x,y,1,1).data;assert.ok(px[k]>210&&px[(k+1)%3]<65)
 }
 p.w=1536;p.h=1024;ready=true;frame.clientWidth=840;frame.clientHeight=560;
 s.crop={x:.125,y:.125,w:.75,h:.75};tool='crop';drawGuides();
 const crop=createCanvas(840,560),ctx=crop.getContext('2d');
 ctx.putImageData(base.out,0,0);ctx.drawImage(guide,0,0,840,560);save('crop.png',crop.toBuffer('image/png'));
 tool='edit';const a=photos[1],b=photos[2];
 a.state.crop.x=.1;a.state.crop.w=.9;a.state.masks=[{type:'linear'}];a.state.heals=[{x:.8,y:.3}];a.state.tint=-12;b.state.angle=4;
 for(const item of [a,b])item.steps[0].state=copy(item.state);
 const old=copy(a.state),prior=copy(b.state);
 assert.deepEqual(originalForBatch(a).crop,a.state.crop);assert.equal(originalForBatch(a).tint,0);
 assert.equal(originalForBatch(a).masks.length,0);
 assert.equal(batchApply([a,b],{...look(defaults()),exposure:.75,tint:36},['Light'],new Map([[a.id,'image'],[b.id,'image']])),2);
 assert.equal(a.state.exposure,.75);assert.equal(a.state.tint,-12);
 assert.deepEqual(a.state.crop,old.crop);assert.deepEqual(a.state.masks,old.masks);assert.deepEqual(a.state.heals,old.heals);
 assert.equal(b.state.angle,4);assert.equal(getStore(a.id).state.exposure,.75);
 assert.equal(undoBatch(),2);assert.deepEqual(a.state,old);assert.deepEqual(b.state,prior);
 assert.equal(batchApply([a,b],{...look(defaults()),contrast:26},['Light'],new Map([[a.id,'image'],[b.id,'image']])),2);
 a.steps.push({name:'Manual change'});a.index++;
 assert.equal(undoBatch(),1);assert.equal(a.state.contrast,26);assert.deepEqual(b.state,prior);
 let messages=[];
 const install=new Function('OffscreenCanvas','ImageData','postMessage','let onmessage;'+spline.toString()+';'+createEngine.toString()+';('+workerMain.toString()+')();return onmessage;');
 const message=install(OffscreenCanvas,ImageData,data=>messages.push(data));
 const complex={...defaults(),profile:'Landscape',points:[lake],masks:[sky],zone:[10,-20,20,-10],sharpen:20,grain:23};
 message({data:{bitmap:hero}});message({data:{s:complex,W:540,H:360,c:full,preview:true,id:1}});
 const exact=createEngine();exact.load(hero);
 const exportData=exact.render({s:complex,W:540,H:360,c:full,preview:false}).out.data;
 assert.deepEqual(messages[0].out.data,exportData);
 const controls=new Set();
 function validateInputs(){
  const html=panel.innerHTML;
  assert.ok(!/NaN|undefined|\[object Object\]/.test(html),html.match(/.{0,100}(?:NaN|undefined|\[object Object\]).{0,100}/)?.[0]);
  for(const m of html.matchAll(/data-key="([^"]+)"[^>]*>.*?type="range"[^>]*min="([^"]+)" max="([^"]+)" step="([^"]+)" value="([^"]+)"/g)){
   const [,key,min,max,step,val]=m;
   const [obj,k]=binding(key);assert.equal(obj[k],+val,key);assert.ok(+val>=+min&&+val<=+max,key);
   const initial=obj[k],test=initial===+max?+min:+max,restore=sliderDefault(key,obj,k);
   assert.ok(Number.isFinite(restore)&&restore>=+min&&restore<=+max,'reset '+key+' '+restore);
   const row={dataset:{key,title:key},querySelector:()=>({value:String(test)})};
   changeSlider(row);assert.equal(obj[k],test,key);
   obj[k]=initial;controls.add(key);
  }
 }
 const initState=copy(p.state);
 s=p.state=defaults();s.points=[copy(lake)];s.profile='Warm';
 tool='edit';expanded=new Set(Object.keys(sections));
 for(let j=0;j<8;j++){hue=j;grade=j%4;build();validateInputs()}
 s.bw=true;build();validateInputs();tool='crop';build();validateInputs();tool='heal';build();validateInputs();
 tool='masks';for(const kind of Object.keys(maskTypes)){
  const sample=newMask(kind);sample.points=[copy(lake)];maskId=sample.id;s.masks=[sample];partIndex=-1;build();validateInputs()
 }
 assert.ok(controls.size>130,String(controls.size));console.log(controls.size+' distinct slider bindings passed value, range, change and reset checks. Main worker matches export pixels.');
 grade=1;hue=0;s=p.state=copy(initState);
 tool='edit';expanded=new Set(Object.keys(sections));build();
 assert.ok(!/NaN|undefined/.test(panel.innerHTML));assert.match(panel.innerHTML,/Parametric curve/);assert.match(panel.innerHTML,/Point Color/);
 const oldVersion=copy(s);
 saveVersion('First version');s.exposure=1;commit('Changed');await useVersion(0);assert.deepEqual(s,oldVersion);
 assert.ok(entry('demo0','test','').versions.length);
 const settings=look({...defaults(),points:[lake],profile:'Portrait',grain:32});
 const recipe=savedLook(JSON.stringify({format:'Luma-1',adjustments:settings}),'Saved');
 assert.deepEqual(recipe[1],settings);
 assert.throws(()=>savedLook('{"format":"Luma-1","adjustments":{"curves":[1,2]}}','bad'));
 assert.equal(readXMP('<a crs:Exposure2012="+0.65" crs:Texture="12" />','XMP')[1].exposure,.65);
 const from=look(s);setPreset(1);adjustPreset(0,true);assert.deepEqual(look(s),from);adjustPreset(100,true);assert.equal(s.temp,presets[1][1].temp);
 p.meta={album:'Colors',tags:'mountain, reflection'};persist();assert.ok(filterPhotos('reflection','All photos',0,'Colors').includes(p));
 catalog();assert.match(dialog.innerHTML,/Batch edit results/);dialog.close();
 exportPanel();assert.match(dialog.innerHTML,/TIFF/);dialog.close();
 mergePanel();assert.match(dialog.innerHTML,/Exposure fusion/);dialog.close();
 assert.ok(applyGuides([.15,.1,.1,.9],[.8,.1,.88,.9]));assert.ok(s.constrain);
 assert.ok(!applyGuides([0,0,0,0],[.1,.2,.2,.3]));
 const snap=copy(s);s=p.state=copy(initState);
 tool='masks';for(const type of Object.keys(maskTypes)){
  addMask(type);studioAction('combineSubtract-radial');studioAction('combineIntersect-luminance');build();
  assert.ok(!/NaN|undefined/.test(panel.innerHTML),type);assert.equal(activePart().type,'luminance');
 }
 s=p.state=copy(initState);tool='edit';resetStudio();
 console.log('Named versions, state migration, Luma JSON, XMP, preset amount, filters, guided perspective and compound masks passed');
 let cancelled=false;
 processing={stop:false};decodeJob=()=>{cancelled=true};
 await action('stopWork');assert.ok(cancelled&&processing.stop);processing=false;decodeJob=null;
 // Bind the file and transport adapters only. Drive the actual dialog logic,
 // state changes and canvas paths without a browser or any network access.
 loadImage=async url=>readImage(Buffer.from(await blobAt(url).arrayBuffer()));
 globalThis.createImageBitmap=async input=>readImage(Buffer.from(await input.arrayBuffer()));
 globalThis.Worker=class{
  async postMessage(data){await rawHandler({data});this.onmessage({data:worker.last})}
  terminate(){}
 };
 try{
  await checkBrowser();
  assert.equal((dialog.innerHTML.match(/Passed/g)||[]).length,3,dialog.innerHTML.slice(0,700));
  save('diagnostic.png',$('#checkSheet').toBuffer('image/png'));
  dialog.close();
 }finally{delete globalThis.Worker;delete globalThis.createImageBitmap}
 $('#batchBoard').clientWidth=752;
 $('#selectionTargets').children=photos.map((a,i)=>$('#testCell'+i));
 for(const a of photos){a.state=defaults();a.steps=[{state:copy(a.state)}];a.index=0}
 batchPanel();await updateBatch();
 assert.equal(selectedPhotos().length,10);
 assert.ok(batchSession.tiles.every(t=>t.pic));
 $('#batchClear').onclick();assert.equal(selectedPhotos().length,0);
 const toggle=(cell,shiftKey)=>$('#selectionTargets').onclick({target:{closest:()=>({dataset:{cell}})},shiftKey});
 toggle(2,false);toggle(4,true);assert.equal(selectedPhotos().length,3);
 $('#batchPreset').onchange({target:{value:'1'}});await updateBatch();
 assert.equal(batchSession.tiles[2].state.temp,presets[1][1].temp);
 assert.equal(batchSession.tiles[0].state.temp,0);
 $('#batchView').onclick();assert.ok($('#zipDownload').disabled&&$('#applyBatch').disabled);
 assert.equal(batchSession.tiles[2].state.temp,0);
 $('#batchView').onclick();await updateBatch();
 assert.equal($('#zipDownload').disabled,false);
 save('selection.png',$('#sheet').toBuffer('image/png'));
 $('#applyBatch').onclick();assert.equal(photos[4].state.temp,presets[1][1].temp);
 $('#undoBatch').onclick();assert.equal(photos[4].state.temp,0);
 await updateBatch();
 console.log('In-app checks, modal content, range selection, preset, preview, Apply and undo passed');
 console.log('Bundle, RAW reprocessing, export formats, names, selective sync, undo, and canvas checks passed in '+(Date.now()-clock)+' ms')
}
loadBundle()({assert,readImage,createCanvas,save,fs,files:process.argv.slice(2),dng:require('./diagnostic.cjs'),blobAt:require('node:buffer').resolveObjectURL}).catch(e=>{console.error(e.stack.slice(0,900));process.exitCode=1})
