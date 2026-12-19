'use strict';
// The web tier is read-only. Only paths from the built release are routable.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {brotliCompressSync, constants} = require('node:zlib');
const {createHash} = require('node:crypto');
const mime = {
 '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8', '.jpg':'image/jpeg', '.png':'image/png',
 '.webmanifest':'application/manifest+json'
};
const policy = [
 "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:",
 "connect-src 'self' blob:", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'",
 "manifest-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'none'", "frame-ancestors 'none'"
].join('; ');
function createServer() {
 const read = name=>fs.readFileSync(path.join(__dirname,'build',name));
 const worker = read('sw.js').toString();
 const {assets,id} = JSON.parse(worker.match(/^const release = (.+);$/m)[1]);
 const files = new Map();
 for (const name of ['sw.js',...assets]) {
  const bytes = read(name);
  const type = mime[path.extname(name)];
  if (!type) throw Error('Unknown release asset '+name);
  const br = type.startsWith('image/') ? null : brotliCompressSync(bytes, {
   params:{[constants.BROTLI_PARAM_QUALITY]:5}
  });
  const tag = 'W/"'+createHash('sha256').update(bytes).digest('hex').slice(0,24)+'"';
  files.set('/'+name,{bytes,br,type,tag});
 }
 files.set('/',files.get('/index.html'));
 return http.createServer({requestTimeout:15000, headersTimeout:10000}, (req,res)=>{
  const cameraWorker = req.url.split('?')[0]==='/camera-worker.js';
  res.setHeader('Content-Security-Policy', cameraWorker ?
   "default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'" : policy);
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control','no-cache');
  if (!['GET','HEAD'].includes(req.method)) {
   res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;
  }
  const url = req.url.split('?')[0];
  if (url==='/healthz') {
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(JSON.stringify({status:'ok',release:id}));return;
  }
  const file = files.get(url);
  if (!file) { res.writeHead(404);res.end();return; }
  res.setHeader('Content-Type',file.type);
  res.setHeader('ETag',file.tag);
  res.setHeader('Vary','Accept-Encoding');
  if ((req.headers['if-none-match']||'').split(/,\s*/).includes(file.tag)) {
   res.writeHead(304);res.end();return;
  }
  const useBr = file.br && (req.headers['accept-encoding']||'').split(',').some(part=>{
   const [name,quality] = part.trim().split(/\s*;\s*q=/);
   return name==='br' && (quality===undefined || Number(quality)>0);
  });
  const payload = useBr?file.br:file.bytes;
  if (useBr) res.setHeader('Content-Encoding','br');
  res.setHeader('Content-Length',payload.length);
  res.end(req.method==='HEAD'?undefined:payload);
 });
}
module.exports={createServer};
if (require.main===module) {
 const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT||4173);
 const server=createServer();
 server.listen(port,host,()=>console.log('Luma running at http://'+host+':'+server.address().port));
 for(const name of ['SIGINT','SIGTERM']) process.once(name,()=>server.close());
}
