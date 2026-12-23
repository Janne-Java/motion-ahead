'use strict';
// Run on a local build. No live camera or published site is used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const p=await b.newPage({offline:true,viewport:{width:360,height:780},hasTouch:true,locale:'en-GB',reducedMotion:'reduce'});
  const file=pathToFileURL(process.env.MOTION_APP||path.join(__dirname,'../docs/app.html')).href;
  const $=s=>p.locator(s),errors=[],requests=[];let n=0;
  const ok=note=>console.log('OK '+(++n),note);
  p.on('pageerror',e=>errors.push(e.message));p.on('request',req=>{if(!/^(blob|file|data):/.test(req.url()))requests.push(req.url());});
  p.setDefaultTimeout(16000);
  await p.goto(file+'#five');
  assert.equal(await $('#statusText').textContent(),'Paused');assert.equal(await $('#timeUnit').textContent(),'s');ok('Reduced motion pauses the linked example');
  const units=await p.locator('[data-ms]').allTextContents();
  assert.deepEqual(units.map(t=>t.replace(/\s/g,'')),['100ms','200ms','300ms','500ms','750ms','1s','3s','5s']);ok('Time units on every button');
  await $('#filmBtn').tap();assert.ok((await $('#alert').innerText()).includes('Press Play'));
  assert.ok(await $('#dialog').isHidden());ok('Early replay gives a recovery step');
  await $('#quick').tap();await $('#startFive').tap();assert.equal(await $('#statusText').innerText(),'Example motion');
  await $('#quickReplay').waitFor();assert.equal(await $('#quickReplay').textContent(),'Replay 5 s');ok('Guided example offers replay after a verified forecast');
  await $('#quickReplay').tap();assert.equal(await $('#filmH').inputValue(),'5000');await $('#filmWorst').tap();assert.ok((await $('#filmStamp').innerText()).includes('+5 s'));ok('First replay keeps the selected time');
  await p.keyboard.press('Escape');
  for(const ms of [1000,3000,5000]){
   await $('[data-ms="'+ms+'"]').tap();
   await $('#quickReplay').tap();assert.equal(await $('#filmH').inputValue(),String(ms));await p.keyboard.press('Escape');
  }
  ok('Replay mirrors all three long settings');
  for(const width of [320,360,400,768,930,1024,1130,1366,1920]){
   await p.setViewportSize({width,height:800});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('[data-ms],#quickReplay,.doc')].every(e=>e.scrollWidth<=e.clientWidth+1)),'time labels at '+width);
  }
  ok('No clipped forecast controls at nine widths');
  await $('#help').click();
  assert.equal(await $('#helpPage a[href="Project.html"]').count(),1);
  assert.equal(await $('#helpPage a[href="Demo-Guide.pdf"]').count(),1);ok('Component, license and guide links from Help');
  await p.keyboard.press('Escape');
  await p.evaluate(()=>{
   const original=AssetStore.ensure;
   AssetStore.ensure=key=>key==='exercise'?new Promise((resolve,reject)=>{window.rejectSample=()=>reject(new Error('Interrupted'));}):original(key);
   document.getElementById('exercise-data').textContent='';
  });
  await $('[data-tab="objects"]').click();await $('#sampleClip').click();await $('#mouse').click();
  await p.evaluate(()=>window.rejectSample());await p.waitForTimeout(100);
  assert.equal(await $('#statusText').innerText(),'Pointer');assert.ok(await $('#alert').isHidden());
  ok('Late sample failure does not interrupt the new activity');
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);ok('No network requests or uncaught errors');
  console.log('DONE',n,'release checks');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1);});
