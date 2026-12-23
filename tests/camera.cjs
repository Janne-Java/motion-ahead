'use strict';
// A synthetic video device exercises getUserMedia without accessing a physical webcam.
const {chromium}=require('playwright'),path=require('node:path'),url=require('node:url'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 const p=await b.newPage({offline:true,viewport:{width:1366,height:840},permissions:['camera']});p.setDefaultTimeout(40000);
 let count=0;const ok=(...args)=>console.log('OK '+(++count),...args);
 const errors=[],network=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',req=>{if(!/^(blob|file|data):/.test(req.url()))network.push(req.url());});
 const $=s=>p.locator(s),go=f=>p.goto(url.pathToFileURL(path.resolve(f)).href);const check=async fn=>p.waitForFunction(fn);
 try{
 await go(process.env.MOTION_APP||path.join(__dirname,'../docs/app.html'));
 await $('#camera').click();
 await check(()=>document.querySelector('#camera').textContent.includes('Stop camera')&&document.querySelector('#statusText').textContent.includes('Looking'));
 const m=await p.evaluate(()=>{window.stream=document.querySelector('#video').srcObject;return [stream.getAudioTracks().length,stream.getVideoTracks().length,stream.active];});assert.deepEqual(m,[0,1,true]);
 ok('Live test stream, video only',await $('#detector').inputValue(),await $('#statusText').innerText());
 await $('#pause').click();await check(()=>document.querySelector('#statusText').textContent==='Paused');assert.equal(await p.evaluate(()=>stream.active),true);
 await $('#pause').click();ok('Pause keeps stream open');
 for(const d of ['hand','pose','mix']){
  await $('#detector').selectOption(d);
  await check(()=>document.querySelector('#statusText').textContent.includes('Looking')&&!document.querySelector('#detector').disabled);
  assert.equal(await $('#detector').inputValue(),d);ok(d,'loaded and processing');
 }
 await $('#eyes').click();await check(()=>document.querySelector('#statusText').textContent.startsWith('Gaze'));ok('Gaze model ran');await p.keyboard.press('Escape');
 await check(()=>document.querySelector('#statusText').textContent.includes('Looking'));
 await p.evaluate(()=>document.querySelector('#health').open=true);
 await $('#lite').click();await check(()=>document.querySelector('#detector').value==='hand'&&document.querySelector('#alert').textContent.includes('Light mode is on'));ok('Light mode drops body worker');
 await $('#camera').click();await check(()=>!window.stream.active);assert.equal(await p.evaluate(()=>stream.getVideoTracks()[0].readyState),'ended');
 assert.ok(await p.evaluate(()=>!document.querySelector('#video').srcObject));ok('Stop camera ends track');
 await $('#camera').click();await check(()=>document.querySelector('#camera').textContent.includes('Stop camera'));await p.evaluate(()=>window.second=document.querySelector('#video').srcObject);
 await $('#mouse').click();await check(()=>!window.second.active);assert.equal(await $('#statusText').innerText(),'Pointer');ok('Pointer releases recaptured device');
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);ok('No external requests or page errors');
 console.log("DONE",count,"checks using a synthetic camera");
 }catch(e){console.error((await p.locator('body').innerText()).slice(0,420),errors);throw e;}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
