'use strict';
// CHROMIUM_PATH may point to a local Chromium binary. Optional first argument = a 2:1 JPEG with two cats and two dogs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const p=await b.newPage({offline:true,viewport:{width:1366,height:768},acceptDownloads:true});
 const errors=[],network=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 p.on('request',req=>{if(!/^(blob|file|data):/.test(req.url()))network.push(req.url())});
 const click=id=>p.click('#'+id),txt=id=>p.innerText('#'+id),wait=n=>p.waitForTimeout(n);
 let n=0;const ok=s=>console.log('OK '+(++n)+'  '+s);
 const includes=(id,m)=>p.waitForFunction(([id,m])=>document.getElementById(id).innerText.includes(m),[id,m]);
 const fixture=s=>p.evaluate(s=>window.fixture(s),s);
 const empty=()=>p.waitForFunction(()=>!document.querySelector('#targets button'));
 const checkView=async()=>{
  for(const w of [320,375,720,930,1024,1366]){
   await p.setViewportSize({width:w,height:768});await wait(60);
   const widths=await p.evaluate(()=>[...document.querySelectorAll('dialog[open],button,#lookout,#cropView,body')].filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.id||el.tagName));
   assert.deepEqual(widths,[],"Overflow "+w+' px '+widths.join(','));
  }
 };
 p.setDefaultTimeout(20000);
 try{
  await p.goto(pathToFileURL((process.env.MOTION_APP||path.resolve(__dirname,"../docs/app.html"))).href);
  await p.evaluate(async url=>{
   const lab=document.createElement('canvas');lab.width=1000;lab.height=600;
   const g=lab.getContext('2d',{alpha:false}),photo=new Image();
   if(url){photo.src=url;await photo.decode();}
   window.fixture=(state,dx=0)=>{
    g.fillStyle=state==='light'?'#ededed':'#192837';g.fillRect(0,0,1000,600);
    if(state==='photo')g.drawImage(photo,0,50,1000,500);
    if(['tile','moved'].includes(state)){
     g.save();if(state==='moved'){g.translate(630,253);g.scale(1.16,1.16);}else g.translate(300+dx,200);
     g.fillStyle='#ffcb34';g.fillRect(0,0,200,180);
     g.fillStyle='#2973db';g.fillRect(0,0,80,180);
     g.fillStyle='#d75441';g.fillRect(80,0,120,72);
     g.fillStyle='white';g.fillRect(20,36,40,90);g.restore();
    }
   };
   fixture('empty');let blink=false;
   setInterval(()=>{g.fillStyle=(blink=!blink)?'#111':'#222';g.fillRect(0,0,1,1)},42);
   navigator.mediaDevices.getUserMedia=async()=>{window.stream=lab.captureStream(24);return window.stream;};
  },process.argv[2]?'data:image/jpeg;base64,'+fs.readFileSync(process.argv[2]).toString('base64'):'');
  await click('configure');await p.locator('label:has(#mirror)').click();await click('saveSettings');
  await p.click('[data-tab=objects]');await click('camera');
  await includes('lookState',"Looking for objects");await empty();
  ok("Empty scene starts detection");
  if(process.argv[2]){
   await fixture('photo');await includes('targets',"Cat");await includes('targets',"Cat 2");await includes('targets',"Dog");ok("Automatic animal recognition");
   await p.click('[data-tab=motion]');await includes('liveGo',"Cat");await click('liveGo');await includes('targets',"Cat");ok("Motion links back to targets");
   await fixture('empty');await includes('targets',"Hidden");await empty();ok("Occluded targets expire");
  }
  await click('reference');await fixture('tile');await includes('targets',"New object");ok("Detect an unknown object against a background");
  await p.locator('#targets button').first().click();await p.fill('#name',"Pattern");await click('saveTarget');
  await wait(800);await includes('targets',"Pattern");await click('undoItem');await includes('targets',"New object");ok("Corrected name persists and undo works");
  await click('learnObject');await checkView();
  await click('confirmCrop');await includes('cropError',"Name the object.");
  const box=await p.locator('#cropView').boundingBox();
  const move=(x,y)=>p.mouse.move(box.x+x*box.width/1000,box.y+y*box.height/600);
  await move(300,200);await p.mouse.down();await move(500,380);await p.mouse.up();
  await p.fill('#ownName',"Color block");await click('confirmCrop');await includes('targets',"Color block");
  ok("Training, name validation and mouse selection");
  await fixture('empty');await empty();await fixture('moved');await includes('targets',"Color block");await wait(650);
  assert.equal(await p.locator('#targets button').count(),1);ok("Block returns 16% larger without duplication");
  await click('openShelf');await checkView();
  const down=p.waitForEvent('download');await click('saveShelf');const file=await (await down).path();
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(data.list[0].a.length,300);assert.equal(data.list.length,1);
  await p.setInputFiles('#shelfFile',{name:"bad.json",mimeType:'application/json',buffer:Buffer.from('{}')});
  await includes('shelfNote',"Invalid");await includes('shelfList',"Color block");ok("Export collection and reject bad files");
  await p.click('#shelfList button:last-child');await includes('shelfList',"Confirm");await p.click('#shelfList button:last-child');
  await includes('shelfList',"No learned");await p.setInputFiles('#shelfFile',file);await includes('shelfNote',"Added 1");
  await p.setInputFiles('#shelfFile',file);await includes('shelfNote',"Added 0");await click('close');
  await includes('targets',"Color block");ok("Confirm removal, import and prevent duplicates");
  await click('clearItems');await empty();assert.equal(await p.isChecked('#autoDetect'),false);
  await click('undoItem');await includes('targets',"Color block");assert.equal(await p.isChecked('#autoDetect'),true);ok("Clear stops detection, undo restores it");
  await click('pause');await fixture('empty');await wait(950);await includes('targets',"Color block");
  await click('pause');await empty();ok("Pause holds the frame and resume updates detections");
  await fixture('light');await includes('lookState',"The background changed");await empty();ok("Global lighting changes are not objects");
  await fixture('empty');await click('reference');await fixture('tile');await includes('targets',"Color block");
  await wait(480);
  await p.evaluate(()=>{const t=performance.now();window.slide=setInterval(()=>{
    const z=(performance.now()-t)%5200;
    fixture('tile',Math.min(z,5200-z)*.128);
  },48);});
  await includes('targets',"Moving");await p.evaluate(()=>clearInterval(window.slide));
  await p.locator('label:has(#objectPath)').click();
  assert.equal(await p.isChecked('#objectPath'),false);
  await p.waitForFunction(()=>!document.getElementById('targets').innerText.includes("Moving"));
  await fixture('tile');await wait(850);await includes('targets',"Color block");ok("Toggle moving object forecast");
  await p.locator('label:has(#autoDetect)').click();await fixture('empty');await wait(1800);await includes('targets',"Color block");
  await p.locator('label:has(#autoDetect)').click();await empty();ok("Switch detection, use own objects without a background");
  await checkView();ok("Objects and collections at six widths");
  await click('camera');assert.ok(await p.evaluate(()=>stream.getVideoTracks().every(t=>t.readyState==='ended')));
  assert.equal(await p.isVisible('#lookout'),false);ok("Closing the camera stops the stream");
  await click('manageShelf');await includes('shelfList',"Color block");assert.ok(await p.isDisabled('#teachMore'));assert.ok(await p.isEnabled('#saveShelf'));await click('close');
  ok("Manage objects without a camera");
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);ok("No browser errors or network requests");
  console.log("DONE "+n+" tests, Chromium "+b.version());
 }catch(e){console.error((await p.innerText('body')).slice(-970));throw e;}
 finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
