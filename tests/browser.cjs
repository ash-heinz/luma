'use strict';
// Exercise the product as shipped with a new temporary browser profile.
const {chromium}=require('playwright');
const {once}=require('node:events');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {createServer}=require('../server.cjs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const output='qa-output/browser';
const viewport={width:1440,height:940};

async function run(){
 fs.mkdirSync(output,{recursive:true});
 const server=createServer().listen(0,'127.0.0.1');
 await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/';
 let browser,page;
 const errors=[];
 try{
  browser=await chromium.launch({headless:true,channel:process.env.LUMA_BROWSER||undefined});
  const context=await browser.newContext({viewport,acceptDownloads:true});
  page=await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  page.on('console',m=>{if(['warning','error'].includes(m.type()))console.error(m.text())});
  page.on('request',request=>{
   const target=request.url();
   if(/^https?:/.test(target)&&!target.startsWith(url))errors.push('Off-origin request '+target);
  });
  const screen=name=>page.screenshot({path:output+'/'+name+'.png',animations:'disabled'});
  const act=id=>page.locator('[data-act="'+id+'"]:visible').first().click();
  const visible=async()=>{
   await page.locator('#frame').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('#photo').width>300);
  };
  await page.goto(url);await visible();
  console.log('Editor initialized');
  for(const [width,height] of [[1440,940],[1024,768],[768,1024],[390,844],[320,650],[667,375]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   const layout=await page.evaluate(()=>{
    const rect=k=>document.querySelector(k).getBoundingClientRect();
    return {overflow:document.documentElement.scrollWidth>innerWidth,photo:[rect('#frame').width,rect('#frame').height],rail:rect('#rail').height,
     exportRight:rect('header [data-act=export]').right,overlap:rect('main').bottom>rect('aside').top+1&&rect('main').right>rect('aside').left+1};
   });
   console.log(width,height,layout);
   await screen('develop-'+width);
   if(process.env.LUMA_REVIEW && (width===1440||width===390)){
    // Only the bundled sample is displayed here, before any file import.
    const bytes=await page.screenshot({type:'jpeg',quality:55});
    for(const part of bytes.toString('base64').match(/.{1,3000}/g))console.log('SAMPLE-'+width+' '+part);
   }
   assert.ok(!layout.overflow&&!layout.overlap&&layout.photo.every(n=>n>50)&&layout.rail>40&&layout.exportRight<=width+1);
  }
  await page.setViewportSize(viewport);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('body.focus').count(),0);
  const input=page.locator('[data-key="exposure"] .number');
  await input.fill('1.25');await input.press('Enter');
  await act('undo');assert.equal(Number(await input.inputValue()),0);
  await act('redo');assert.equal(Number(await input.inputValue()),1.25);
  await act('mono');
  await page.waitForFunction(()=>{
   const c=document.querySelector('#photo'),data=c.getContext('2d').getImageData(0,0,c.width,1).data;
   return data[3]===255&&data[0]===data[1]&&data[1]===data[2];
  });
  await act('compare');await screen('compare');await act('compare');
  await act('export');await screen('export');await page.locator('#format').selectOption({label:'PNG'});
  await page.locator('#resize').selectOption({label:'Long edge'});await page.locator('#edge').fill('480');
  const downloaded=page.waitForEvent('download');
  await act('download');
  const result=await downloaded;
  assert.match(result.suggestedFilename(),/\.png$/);
  const bytes=fs.readFileSync(await result.path());
  assert.equal(bytes.readUInt32BE(16),480);assert.equal(bytes.readUInt32BE(20),320);
  await page.locator('#files').setInputFiles({name:'roundtrip.png',mimeType:'image/png',buffer:bytes});
  await page.locator('#name',{hasText:'roundtrip.png'}).waitFor();
  await visible();
  await act('more');await act('checkBrowser');
  await page.getByRole('heading',{name:'Browser checks'}).waitFor({timeout:90000});
  await screen('device-tests');
  const report=await page.locator('dialog').innerText();
  console.log(report);assert.equal((report.match(/Passed/g)||[]).length,3);assert.match(report,/Available/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload();await visible();
  assert.equal(await page.locator('#name').textContent(),'roundtrip.png');
  await page.locator('#strip [data-photo="1"]').click();await visible();
  assert.equal(Number(await input.inputValue()),1.25);
  await act('batch');await page.locator('#batchBoard').waitFor();await screen('batch');
  await page.keyboard.press('Escape');
  await page.goto(pathToFileURL(path.resolve('Luma.html')).href);await visible();
  await screen('standalone');
  await act('more');await act('checkBrowser');
  await page.getByRole('heading',{name:'Browser checks'}).waitFor({timeout:90000});
  const offlineReport=await page.locator('dialog').innerText();
  console.log('Standalone',offlineReport);assert.equal((offlineReport.match(/Passed/g)||[]).length,3);
  assert.deepEqual(errors,[]);
  console.log('Chromium responsive, keyboard, monochrome, download, import, storage, offline and standalone checks passed.');
 }catch(error){
  if(page)await page.screenshot({path:output+'/failure.png'}).catch(()=>{});
  throw error;
 }finally{
  if(browser)await browser.close();
  server.close();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
