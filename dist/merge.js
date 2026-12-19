// Image translation from normalized correlation. All merge inputs are local raster copies.
function findTranslation(a,b,panorama=false){
 const w=a.width,h=a.height;
 const plane=im=>{
  const p=new Float32Array(w*h);
  for(let i=0;i<p.length;i++)p[i]=(im.data[4*i]+2*im.data[4*i+1]+im.data[4*i+2])*.25;
  return p
 };
 const left=plane(a),right=plane(b);
 function correlation(dx,dy,step){
  const x0=Math.max(0,dx),x1=Math.min(w,w+dx),y0=Math.max(0,dy),y1=Math.min(h,h+dy);
  let xsum=0,ysum=0,xx=0,xy=0,yy=0,n=0;
  for(let y=y0;y<y1;y+=step)for(let x=x0;x<x1;x+=step){
   const l=left[x+y*w],r=right[x-dx+(y-dy)*w];
   xsum+=l;ysum+=r;xx+=l*l;yy+=r*r;xy+=l*r;n++
  }
  const cov=n*xy-xsum*ysum,den=Math.sqrt(Math.max(0,(n*xx-xsum*xsum)*(n*yy-ysum*ysum)));
  return den>1?cov/den:0
 }
 let best={x:0,y:0,score:-2};
 const minX=panorama?Math.round(w*.12):-Math.round(w*.11),maxX=Math.round(w*(panorama?.88:.11)),maxY=Math.round(h*.12);
 function scan(startX,endX,startY,endY,step,stride){
  for(let y=Math.max(-maxY,startY);y<=Math.min(maxY,endY);y+=step)for(let x=Math.max(minX,startX);x<=Math.min(maxX,endX);x+=step){
   const score=correlation(x,y,stride)-Math.hypot(x/w,y/h)*.002;
   if(score>best.score)best={x,y,score}
  }
 }
 const step=Math.max(1,Math.round(Math.min(w,h)/120));
 scan(minX,maxX,-maxY,maxY,step,Math.max(1,Math.round(Math.max(w,h)/44)));
 const initial=best;best={x:0,y:0,score:-2};
 scan(initial.x-step*2,initial.x+step*2,initial.y-step*2,initial.y+step*2,1,Math.max(1,Math.round(Math.max(w,h)/135)));
 if(!panorama&&correlation(0,0,2)>=best.score)best={x:0,y:0,score:correlation(0,0,2)};
 return best
}
function composeMerge(inputs,offsets,panorama,trim=true,deghost=0){
 const w=inputs[0].width,h=inputs[0].height,xs=offsets.map(p=>p.x),ys=offsets.map(p=>p.y);
 const lowX=panorama||!trim?Math.min(...xs):Math.max(...xs),lowY=trim?Math.max(...ys):Math.min(...ys);
 const W=(panorama||!trim?Math.max(...xs):Math.min(...xs))+w-lowX,H=(trim?Math.min(...ys):Math.max(...ys))+h-lowY;
 if(W>16384||H>16384||W*H>28000000||W<=0||H<=0)throw Error('Choose a shorter input size or fewer frames.');
 const dst=new Uint8ClampedArray(W*H*4),center=Math.floor(inputs.length/2),luma=(a,i)=>(a[i]+2*a[i+1]+a[i+2])*.25;
 const averages=inputs.map(({data})=>{let m=0,n=0;for(let i=0;i<data.length;i+=116){m+=luma(data,i);n++}return m/Math.max(1,n)});
 const weights=Float32Array.from({length:256},(_,i)=>.018+Math.exp(-(((i-126)/73)**2)));
 for(let y=0,l=0;y<H;y++)for(let x=0;x<W;x++,l+=4){
  const tx=x+lowX,ty=y+lowY;
  let R=0,G=0,B=0,A=0;
  const ref=inputs[center].data,j=((ty-ys[center])*w+tx-xs[center])*4;
  const refY=!panorama&&deghost?luma(ref,j):0;
  for(let k=0;k<inputs.length;k++){
   const cx=tx-xs[k],cy=ty-ys[k];if(cx<0||cy<0||cx>=w||cy>=h)continue;
   const a=inputs[k].data,i=(cy*w+cx)*4;if(!a[i+3])continue;
   const Y=luma(a,i);
   let t;
   if(panorama){
    t=1;
    if(k)t*=Math.min(1,(cx+1)/Math.max(1,xs[k-1]+w-xs[k]));
    if(k<inputs.length-1)t*=Math.min(1,(w-cx)/Math.max(1,xs[k]+w-xs[k+1]));
    t=t*t*(3-2*t)
   }else{
    t=weights[Y|0];
    if(deghost&&k!==center&&refY>15&&refY<240){
     const delta=Math.abs(Y*averages[center]/Math.max(1,averages[k])-refY);
     t/=1+(delta/deghost)**4
    }
   }
   t*=a[i+3]/255;R+=a[i]*t;G+=a[i+1]*t;B+=a[i+2]*t;A+=t
  }
  if(A>0){dst[l]=R/A;dst[l+1]=G/A;dst[l+2]=B/A;dst[l+3]=255}
 }
 return new ImageData(dst,W,H)
}
function mergePanel(){
 const choices=selectedPhotos(),picked=choices.length>1&&choices.length<=9&&choices.every(a=>a.file)?choices.slice():[p];
 modal('Photo merge','<div class="mergeTypes">'+field('mergeMode','Method',['Exposure fusion','Panorama'],'Exposure fusion')+field('mergeEdge','Input long edge',['1600','2400','3200','4096'],'2400')+'</div><p id="mergeHint" class="help"></p><div id="mergeItems"></div>'+
 '<div class="between">'+check('mergeAlign','Auto align',true)+check('mergeCrop','Trim edges',true)+'</div>'+
 '<div id="manualOverlap" hidden><label for="overlap">Overlap</label><input id="overlap" type="range" min="12" max="85" value="35"><span id="overlapVal">35%</span></div>'+
 '<div id="deghostBox">'+field('deghost','Reduce ghosting',['Off','Low','Medium','High'],'Off')+'</div>'+
 '<p class="help" id="mergeNotice" role="status"></p><canvas id="mergePreview" hidden></canvas><div class="row smallButtons"><button class="secondary" id="tryMerge">Preview</button><button class="primary" id="makeMerge" disabled>Merge to new photo</button></div>','mergeDialog');
 const pane=$('#mergeItems'),preview=$('#mergePreview'),notice=$('#mergeNotice'),make=$('#makeMerge'),attempt=$('#tryMerge');
 let pano=false,placement=[],revision=0;
 function reset(){
  revision++;pano=$('#mergeMode').value==='Panorama';
  $('#deghostBox').hidden=pano;$('#manualOverlap').hidden=!pano||$('#mergeAlign').checked;
  $('#overlapVal').textContent=$('#overlap').value+'%';
  $('#mergeHint').textContent=pano?'Click overlapping frames from left to right. Use the same focal length and keep the horizon level.':'Click 2–9 exposures of a single scene in order. The middle image is the reference for moving subjects.';
  pane.innerHTML=photos.map((a,i)=>'<button class="tile" data-image="'+i+'" aria-pressed="'+picked.includes(a)+'"><img alt="" src="'+a.thumb+'"><span>'+esc(a.name)+'</span>'+(picked.includes(a)?'<b>'+(picked.indexOf(a)+1)+'</b>':'')+'</button>').join('');
  attempt.disabled=picked.length<2;make.disabled=true;preview.hidden=true;
  notice.textContent=picked.length+' selected · Uses individual edits and creates an sRGB PNG.'
 }
 pane.onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=photos[+b.dataset.image],j=picked.indexOf(a);
  if(j!==-1)picked.splice(j,1);else if(picked.length<9)picked.push(a);else{notice.textContent='Choose up to nine frames.';return}reset()};
 for(const el of $$('.mergeDialog select,.mergeDialog input'))el.oninput=reset;
 async function run(final){
  const seq=++revision,items=picked.slice(),align=$('#mergeAlign').checked,trim=$('#mergeCrop').checked,overlap=+$('#overlap').value/100,deghost=({Off:0,Low:75,Medium:45,High:24})[$('#deghost').value];
  notice.textContent=final?'Merging…':'Checking alignment…';attempt.disabled=true;make.disabled=true;
  function active(){return seq===revision&&dialog.open&&$('#mergeItems')===pane}
  try{
   const dim=final?+$('#mergeEdge').value:640,frames=[];
   let width=0,height=0;
   for(const item of items){
    if(!active())return;
    const source=await loadImage(item.url);if(!active())return;
    const frame=processedThumb(source,item.state,dim);
    if(!width){width=frame.width;height=frame.height}
    if(Math.abs((frame.width/frame.height)/(width/height)-1)>.025)throw Error('Crop each input to the same aspect ratio first.');
    if(width*height*items.length>52000000)throw Error('Choose a shorter input edge for this set.');
    const target=document.createElement('canvas');target.width=width;target.height=height;
    const ctx=target.getContext('2d');ctx.drawImage(frame,0,0,width,height);frames.push(ctx.getImageData(0,0,width,height))
   }
   if(!final){
    placement=[{x:0,y:0}];
    for(let i=1;i<frames.length;i++){
     const ref=pano?i-1:0,d=align?findTranslation(frames[ref],frames[i],pano):{x:pano?Math.round(width*(1-overlap)):0,y:0,score:1};
     if(align&&d.score<.48)throw Error('Could not align these frames. Check their order or disable Auto align and review the preview.');
     placement.push({x:placement[ref].x+d.x/width,y:placement[ref].y+d.y/height})
    }
   }
   const off=placement.map(v=>({x:Math.round(v.x*width),y:Math.round(v.y*height)}));
   const result=composeMerge(frames,off,pano,trim,deghost);
   if(!active())return;
   if(!final){
    preview.width=result.width;preview.height=result.height;preview.getContext('2d').putImageData(result,0,0);preview.hidden=false;
    notice.textContent='Check alignment before merging. The source photos stay unchanged.';make.disabled=false;return
   }
   const blob=await encodePixels(result,{type:'image/png'});if(!active())return;
   dialog.close();
   await importPhotos([new File([blob],(pano?'Panorama':'Exposure fusion')+' '+Date.now()+'.png',{type:'image/png'})])
  }catch(e){if(active()){notice.textContent=e.message||'Unable to merge these files.';make.disabled=false;preview.hidden=true;make.disabled=true}}
  finally{if(active())attempt.disabled=false}
 }
 attempt.onclick=()=>run(false);make.onclick=()=>run(true);reset()
}
function mergeAction(id){if(id!=='merge')return false;mergePanel();return true}
