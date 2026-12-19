const fs=require('node:fs'),path=require('node:path');
const read=k=>fs.readFileSync('dist/'+k,'utf8');
const vendor={js:fs.readFileSync('vendor/libraw.mjs','utf8'),bin:fs.readFileSync('vendor/libraw.wasm').toString('base64'),notice:fs.readFileSync('vendor/NOTICE.txt','utf8')};
fs.writeFileSync('dist/decoder.js','const rawDecoder='+JSON.stringify(vendor).replaceAll('<','\\u003c')+';\n'+require('./diagnostic.cjs').toString());
let html=read('index.html').replace('<link rel="stylesheet" href="luma.css">',()=>'<style>'+read('luma.css')+'</style>');
html=html.replace('<link rel="stylesheet" href="workflow.css">',()=>'<style>'+read('workflow.css')+'</style>');
for(const file of ['icons','engine','decoder','raw','batch','studio','library','merge','app']){
 let code=read(file+'.js');
 if(file==='app'){
  const images=Array.from({length:10},(_,i)=>fs.readFileSync('dist/images/'+i+'.jpg').toString('base64'));
  code=code.replace("const sampleURL=i=>'images/'+i+'.jpg';",()=> 'const assets='+JSON.stringify(images)+';\nconst sampleURL=i=>URL.createObjectURL(new Blob([Uint8Array.from(atob(assets[i]),c=>c.charCodeAt(0))],{type:"image/jpeg"}));');
 }
 html=html.replace('<script src="'+file+'.js"></script>',()=>'<script>'+code+'</script>')
}
if(html.includes('<script src=')||html.includes('href="luma.css"'))throw Error('Unbundled assets');
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
new Function(scripts.join('\n'));
fs.writeFileSync('Luma.html',html);
console.log('Bundled',scripts.length,'scripts and embedded JPEG samples in',html.length,'characters');
