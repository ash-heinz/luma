'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {once} = require('node:events');
const {createServer} = require('../server.cjs');
const read = file=>fs.readFileSync('build/'+file);
const worker = read('sw.js').toString();
const release = JSON.parse(worker.match(/^const release = (.+);$/m)[1]);

test('production server serves the complete app and nothing outside the release', async t=>{
 const server=createServer().listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port+'/';
 const request=(file,init)=>fetch(origin+file,init);
 const health=await (await request('healthz')).json();
 assert.equal(health.release,release.id);
 const index=await request('');
 assert.equal(index.status,200);
 assert.equal(await index.text(),read('index.html').toString());
 assert.match(index.headers.get('content-security-policy'),/worker-src 'self' blob:/);
 assert.equal(index.headers.get('x-content-type-options'),'nosniff');
 assert.equal(index.headers.get('cross-origin-embedder-policy'),'require-corp');
 assert.equal(index.headers.get('cross-origin-opener-policy'),'same-origin');
 assert.ok(!index.headers.get('content-security-policy').includes("'unsafe-eval'"));
 const decoder=await request('camera-worker.js');
 assert.match(decoder.headers.get('content-security-policy'),/'unsafe-eval'/);
 assert.ok(release.assets.includes('camera-worker.js'));
 const tag=index.headers.get('etag');
 assert.equal((await request('?launch=app',{headers:{'If-None-Match':tag}})).status,304);
 const compressed=await request('decoder.js',{headers:{'Accept-Encoding':'br'}});
 assert.equal(compressed.headers.get('content-encoding'),'br');
 assert.deepEqual(Buffer.from(await compressed.arrayBuffer()),read('decoder.js'));
 for(const file of ['sw.js',...release.assets]){
  const result=await request(file,{method:'HEAD'});
  assert.equal(result.status,200,file);
  assert.equal(Number(result.headers.get('content-length')),read(file).length);
  assert.equal(await result.text(),'');
 }
 for(const name of ['README.md','.git/config','package.json','server.cjs','vendor/libraw.wasm','%2e%2e%2f.env','photo.png','qa-output/batch.zip'])
  assert.equal((await request(name)).status,404,name);
 assert.equal((await request('',{method:'POST',body:'x'})).status,405);
});
test('standalone and web builds are complete and self-contained',()=>{
 const html=read('index.html').toString();
 const one=fs.readFileSync('Luma.html','utf8');
 assert.ok(!/<script src=|rel="stylesheet"|rel="manifest"/.test(one));
 assert.ok(!/https?:\/\//.test(html.replaceAll('http://www.w3.org/2000/svg','')));
 for(const [,file] of html.matchAll(/(?:href|src)="([a-z0-9.-]+)"/g))assert.ok(release.assets.includes(file),file);
 const manifest=JSON.parse(read('app.webmanifest'));
 assert.equal(manifest.start_url,'./');
 for(const icon of manifest.icons){
  const data=read(icon.src);
  assert.equal(icon.sizes,data.readUInt32BE(16)+'x'+data.readUInt32BE(20));
  assert.ok(release.assets.includes(icon.src));
 }
 assert.ok(release.assets.every(name=>!name.includes('..')));
 assert.equal(release.assets.filter(x=>x.endsWith('.jpg')).length,10);
});
test('offline cache belongs to this scope, keeps only release assets, and handles nested installs',async ()=>{
 const listeners={},scope='https://example.test/edit/',root=new URL(scope);
 const old='luma-shell:'+scope+':previous';
 const stores=new Map([[old,{}],['unrelated',{}],['luma-shell:https://example.test/other/:previous',{}]]);
 let claimed=false,down=false,fail=false;
 const self={registration:{scope},location:root,addEventListener:(key,fn)=>listeners[key]=fn,clients:{claim:()=>{claimed=true}}};
 const caches={
  keys:()=>[...stores.keys()],delete:name=>stores.delete(name),
  open:name=>{
   if(!stores.has(name)){
    const files=new Map();
    stores.set(name,{
     addAll:requests=>{if(fail)throw Error('broken release');for(const r of requests)files.set(r.url,read(r.url.slice(scope.length)))},
     match:key=>files.get(key)
    });
   }
   return stores.get(name)
  }
 };
 vm.runInNewContext(worker,{self,caches,URL,Request,fetch:()=>{if(down)throw Error('offline')}});
 const lifecycle=name=>{let result;listeners[name]({waitUntil:p=>result=p});return result};
 const get=(path,extra={})=>{
  let result;listeners.fetch({request:{method:'GET',headers:new Headers(),url:new URL(path,scope).href,...extra},respondWith:p=>result=p});
  return result
 };
 fail=true;await assert.rejects(lifecycle('install'),/broken release/);assert.ok(stores.has(old));assert.equal(stores.size,3);
 fail=false;await lifecycle('install');assert.ok(stores.has(old));
 await lifecycle('activate');assert.ok(claimed);assert.ok(!stores.has(old));assert.equal(stores.size,3);
 down=true;
 assert.deepEqual(await get('./?from=icon',{mode:'navigate'}),read('index.html'));
 for(const file of release.assets)assert.deepEqual(await get(file),read(file));
 for(const file of ['other.jpg','https://elsewhere.test/','blob:https://example.test/photo','/edit/healthz'])assert.equal(get(file),undefined);
 assert.equal(get('index.html',{method:'PUT'}),undefined);
 assert.equal(get('app.js',{headers:new Headers({Range:'bytes=0-10'})}),undefined);
});
