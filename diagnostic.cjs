// A deterministic Bayer mosaic for exercising the decoder without a camera.
// These uncompressed DNG pixels are generated test data.
function testDng(){
 const w=480,h=288,colors=[[1,.08,.04],[.06,.95,.07],[.06,.08,1],[.03,.85,.9],[.9,.08,.85],[.95,.92,.04],[1,1,1],[.4,.4,.4]];
 const values=new Uint8Array(w*h*2+1024),v=new DataView(values.buffer);
 const u16=(o,n)=>v.setUint16(o,n,true),u32=(o,n)=>v.setUint32(o,n,true);
 u16(0,0x4949);u16(2,42);u32(4,8);
 let fields=0,tail=512;
 function tag(id,type,data){
  if(!Array.isArray(data))data=[data];
  const start=10+12*fields++,len=data.length*([0,1,1,2,4,4,1,1,2,4,4][type]);
  u16(start,id);u16(start+2,type);u32(start+4,type===5||type===10?data.length/2:data.length);
  let o=start+8;
  if(len>4){u32(o,tail);o=tail;tail+=(len+3)&~3}
  for(const x of data)if(type<=2)values[o++]=x;else if(type===3){u16(o,x);o+=2}else{u32(o,x);o+=4}
 }
 const ascii=s=>Array.from(s+'\0',c=>c.charCodeAt(0));
 tag(254,4,0);tag(256,4,w);tag(257,4,h);tag(258,3,16);tag(259,3,1);tag(262,3,32803);
 tag(271,2,ascii('Luma'));tag(272,2,ascii('Test sensor'));tag(273,4,1024);tag(274,3,1);
 tag(277,3,1);tag(278,4,h);tag(279,4,w*h*2);tag(284,3,1);
 tag(33421,3,[2,2]);tag(33422,1,[0,1,1,2]);tag(50706,1,[1,4,0,0]);tag(50707,1,[1,1,0,0]);
 tag(50708,2,ascii('Luma Test sensor'));tag(50710,1,[0,1,2]);tag(50711,3,1);tag(50714,3,64);tag(50717,4,4095);
 tag(50721,10,[32405,-15371,-4985,-9693,18760,415,556,-2040,10572].flatMap(n=>[n,10000]));
 tag(50728,5,[1,1,1,1,1,1]);tag(50778,3,21);
 u16(8,fields);
 for(let y=0,j=1024;y<h;y++)for(let x=0;x<w;x++,j+=2){
  const channel=(x&1)+(y&1),pixel=y<h*.75?colors[x/60|0][channel]*(.12+.87*y/(h*.75)):(x/(w-1))**2.2;
  u16(j,64+Math.round(4000*pixel))
 }
 return values
}
module.exports=testDng;
if(require.main===module)require('node:fs').writeFileSync(process.argv[2]||'test.dng',testDng());
