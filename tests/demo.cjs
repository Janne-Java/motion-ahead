'use strict';
// Run on the files in the repository with Playwright, Chromium and Node.js.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const p=await b.newPage({offline:true,viewport:{width:1366,height:768},acceptDownloads:true,locale:"en-US",hasTouch:true});
 const errors=[],network=[],root=path.resolve(__dirname,'../docs');
 const clip=path.join(root,"samples","ColorBlock.webm");
 p.setDefaultTimeout(20000);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',req=>{if(!/^(blob|file|data):/.test(req.url()))network.push(req.url())});
 const at=id=>p.locator('#'+id),click=id=>at(id).click(),txt=id=>at(id).innerText();
 let n=0;const ok=s=>console.log('OK '+(++n)+'  '+s);
 const includes=(id,m)=>p.waitForFunction(([id,m])=>document.getElementById(id).innerText.includes(m),[id,m]);
 const empty=()=>p.waitForFunction(()=>!document.querySelector('#targets button'));
 const narrow=async w=>{
   await p.setViewportSize({width:w,height:w<620?660:840});
   await p.waitForTimeout(70);
   const widths=await p.evaluate(()=>[...document.querySelectorAll('dialog[open],button,#manualPage,#manualText,#guide,body')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.id||el.tagName));
   assert.deepEqual(widths,[],"Overflow "+w+' px '+widths.join(','));
 };
 const frame=async t=>{
   await p.waitForFunction(t=>{const v=document.querySelector('video');return Math.abs(v.currentTime-t)<.1&&!v.seeking&&v.paused&&!document.querySelector('#scan').disabled},t);
 };
 const seek=async t=>{
   await at('videoTime').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));},t);
   await frame(t);
 };
 try{
   await p.goto(pathToFileURL((process.env.MOTION_APP||path.join(root,"app.html"))).href);
   await click('help');await click('openGuide');
   assert.equal(await p.locator('#chapter option').count(),18);assert.ok(await at('bookBack').isDisabled());
   await narrow(320);
   for(let i=0;i<18;i++){
     if(i)await click('bookNext');
     assert.equal(+await at('chapter').inputValue(),i);
     assert.equal(await p.locator('#manualText li').count(),6);
     assert.equal(await p.locator('#manualText .answer').count(),2);
     assert.ok(await at('manualText').evaluate(e=>e.scrollWidth<=e.clientWidth));
   }
   assert.ok(await at('bookNext').isDisabled());ok("All 18 topics fit at 320 pixels");
   await click('bookBack');assert.equal(await at('chapter').inputValue(),'16');
   await p.selectOption('#chapter','6');await includes('manualText',"Color block");await click('backHelp');
   await click('openGuide');assert.equal(await at('chapter').inputValue(),'6');
   await p.keyboard.press('Escape');assert.ok(await at('dialog').isHidden());ok("Guide navigation, recent topic and Escape");
   await p.evaluate(()=>AssetStore.ensure('exercise'));assert.equal(await at('exercise-data').textContent(),fs.readFileSync(clip).toString('base64'));ok("Bundled WebM matches embedded video");
   await at('quick').tap();await at('tryClip').tap();await p.waitForSelector('#clipStep:enabled');await frame(1);await empty();
   assert.equal(await txt('clipStep'),"Show the block");
   assert.ok(await at('capture').isHidden());assert.ok(await at('sessionTools').isHidden());
   await click('clipBook');assert.equal(await at('chapter').inputValue(),'6');await click('close');await frame(1);
   ok("Touch start without a camera");
   await at('clipStep').tap();await frame(6);await includes('targets',"New object");
   assert.equal(await txt('clipStep'),"Play motion");ok("Capture background and find an object in one tap");
   for(const w of [320,375,720,1024,1366,1920,1366])await narrow(w);ok("Sample controls at 320–1920 pixels");
   await click('learnObject');await click('cancelCrop');await frame(6);
   await click('learnObject');await at('ownName').fill("Color block");await click('confirmCrop');await includes('targets',"Color block");
   assert.equal(await p.locator('#targets button').count(),1);ok("Cancel and reuse the suggested crop");
   await click('clipStep');await includes('targets',"Moving");assert.ok((await txt('targets')).includes("Color block"));ok("Learned name follows motion");
   await p.waitForFunction(()=>document.querySelector('video').currentTime>15.5);await empty();
   assert.ok(await p.evaluate(()=>document.querySelector('video').currentTime<17.5));ok("The label disappears when the block leaves");
   await p.waitForFunction(()=>document.querySelector('video').currentTime>=19.3);await includes('targets',"Color block");await includes('objEvent',"recognized again");
   assert.equal(await p.locator('#targets button').count(),1);ok("Larger returning block retains its name");
   await click('clipStep');await frame(1);await empty();await click('clipStep');await frame(6);await includes('targets',"Color block");
   await click('openVideo');await p.waitForSelector('#sampleClip:visible');
   assert.ok(await at('sessionTools').isVisible());assert.ok(await at('capture').isVisible());assert.equal(await txt('thingTitle'),"Which object will you reach for?");
   ok("Restart keeps the name and Close restores the demo");
   await p.reload();await p.click('[data-tab=objects]');await click('sampleClip');await frame(1);
   await click('clipStep');await frame(6);await includes('targets',"New object");await click('openVideo');
   ok("Second sample route and clean reload");
   await p.setInputFiles('#videoFile',clip);await p.waitForSelector('#reference:enabled');await click('pause');await seek(1);
   await click('reference');await includes('reference',"Clear background");await seek(6);await includes('targets',"New object");
   await click('scan');await frame(6);await includes('targets',"New object");ok("Open the standalone WebM and scan after seeking");
   await seek(15);await empty();await seek(19.5);await includes('targets',"New object");await includes('reference',"Clear background");
   await at('videoTime').press('Home');await frame(0);await empty();
   await click('reference');await includes('reference',"Capture background");await click('openVideo');
   ok("Seek to empty frame, return and clear background");
   assert.deepEqual(network,[]);assert.deepEqual(errors,[]);ok("No external requests or unhandled errors in the tour");
   console.log("DONE",n,"tests, Chromium",b.version());
 }catch(e){console.error((await p.locator('body').innerText()).slice(-750));console.error('time',await p.evaluate(()=>document.querySelector('video')?.currentTime));throw e;}
 finally{await b.close()}
})().catch(err=>{console.error(err.stack?.slice(-650));process.exitCode=1;});
