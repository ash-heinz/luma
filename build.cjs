'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
process.chdir(__dirname);
require('./bundle.cjs');

const destination = path.join(__dirname, 'build');
const hash = createHash('sha256');
const files = [];
function write(file, data) {
 const target = path.join(destination, file);
 fs.mkdirSync(path.dirname(target), {recursive:true});
 fs.writeFileSync(target, data);
 hash.update(file).update('\0').update(data).update('\0');
 files.push(file);
}
const html = fs.readFileSync('dist/index.html','utf8')
 .replace('</head>','<link rel="manifest" href="app.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"></head>')
 .replace('</body>','<script src="boot.js"></script></body>');
write('index.html', html);
// Emscripten generates bindings dynamically. The hosted camera worker has
// its own policy so the main page never needs permission to evaluate strings.
const vm = require('node:vm');
const decoder = vm.runInNewContext(
 ['decoder','library','raw'].map(k=>fs.readFileSync('dist/'+k+'.js','utf8')).join('\n')+
 '\n;({worker:cameraWorkerCode(),payload:{bin:rawDecoder.bin,notice:rawDecoder.notice,worker:"camera-worker.js"}})'
);
write('camera-worker.js',decoder.worker);
write('decoder.js','const rawDecoder='+JSON.stringify(decoder.payload)+';\n'+require('./diagnostic.cjs').toString());
const resources = [...html.matchAll(/(?:href|src)="([a-z0-9.-]+)"/g)].map(m=>m[1]);
for (const asset of new Set([...resources, 'icon-192.png','icon-512.png','maskable-512.png',
 ...Array.from({length:10},(_,i)=>'images/'+i+'.jpg')])) {
 if(asset!=='decoder.js')write(asset, fs.readFileSync('dist/'+asset));
}
const template = fs.readFileSync('worker.template.js','utf8');
const release = {id:hash.update(template).digest('hex').slice(0,20), assets:files};
const worker = template.replace('__BUILD__',JSON.stringify(release));
new Function(worker);
fs.writeFileSync(path.join(destination,'sw.js'),worker);
console.log('Web build', release.id, '·', files.length, 'offline assets');
