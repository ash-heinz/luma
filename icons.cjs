// Run with the development dependencies to regenerate the checked-in app icons.
const fs=require('node:fs');
const {loadImage,createCanvas}=require('@napi-rs/canvas');
const mark=fs.readFileSync('dist/index.html','utf8').match(/<div class="brand">(<svg.*?<\/svg>)/)[1];
async function build(){
 const svg=mark.replace('currentColor','#af9eff').replace('width="34" height="32"','width="576" height="512"');
 const logo=await loadImage(Buffer.from(svg));
 for(const size of [192,512,180,0]){
  const n=size||512,c=createCanvas(n,n),ctx=c.getContext('2d');
  ctx.fillStyle='#191a1e';ctx.fillRect(0,0,n,n);
  const w=n*(size ? .72 : .62),h=w*32/36;
  ctx.drawImage(logo,(n-w)/2,(n-h)/2,w,h);
  fs.writeFileSync('dist/'+(size?'icon-'+size:'maskable-512')+'.png',c.toBuffer('image/png'))
 }
}
build().catch(err=>{console.error(err);process.exitCode=1});
