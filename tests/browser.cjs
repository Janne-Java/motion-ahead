'use strict';
// Run with Node and Playwright installed. Uses a new, offline browser context.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const ctx=await b.newContext({viewport:{width:1366,height:768},acceptDownloads:true,offline:true,hasTouch:true,locale:"en-US"});
 const p=await ctx.newPage();p.setDefaultTimeout(13000);
 const file=pathToFileURL((process.env.MOTION_APP||path.resolve(__dirname,"../docs/app.html"))).href;
 const ext=[],errors=[],ok=name=>{console.log('OK '+(++tests)+'  '+name);};
 let tests=0;
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,200));});
 p.on('request',req=>{if(!/^(blob|file|data):/.test(req.url()))ext.push(req.url());});
 const at=id=>p.locator('#'+id),txt=id=>at(id).innerText(),click=id=>at(id).click(),visible=id=>at(id).isVisible(),wait=n=>p.waitForTimeout(n);
 const tab=name=>p.locator('[data-tab='+name+']').click();
 const expect=async(id,s)=>p.waitForFunction(([id,s])=>document.getElementById(id).textContent.includes(s),[id,s]);
 const download=async(loc)=>{
  const [f]=await Promise.all([p.waitForEvent('download'),loc.click()]);
  const rows=fs.readFileSync(await f.path(),'utf8').trim().split(/\r?\n/);assert.ok(rows.length>1);
  return rows;
 };
 const pos=async(x,y)=>{const a=await at('scene').boundingBox();return {x:a.x+x*a.width/1000,y:a.y+y*a.height/600};};
 const move=async(x,y,n=1)=>{const pt=await pos(x,y);await p.mouse.move(pt.x,pt.y,{steps:n});};
 const tap=async(x,y)=>{const pt=await pos(x,y);await p.touchscreen.tap(pt.x,pt.y);};
 const close=async()=>{await p.keyboard.press('Escape');await at('dialog').waitFor({state:'hidden'});await wait(80);};
 const stats=async()=>{await p.waitForFunction(()=>parseInt(document.getElementById('sample').textContent)>56);};
 const useTime=h=>p.locator('[data-ms="'+h+'"]').click();
 const press=k=>p.keyboard.press(k);
 try{
 await p.goto(file);await stats();
 assert.equal(await txt('statusText'),"Example motion");assert.ok(await p.evaluate(()=>document.querySelector('#video').srcObject===null));ok("Starts without a camera");
 await wait(6400);await click('pause');let samples=await txt('sample');await wait(400);assert.equal(await txt('sample'),samples);ok("Pause stops measurements");
 for(const h of [100,300,500,750,1000,3000,5000,200]){await useTime(h);assert.equal(await txt('horizon'),String(h>=1000?h/1000:h));assert.equal(await txt('timeUnit'),h>=1000?'s':'ms');assert.equal(await txt('statusText'),"Paused");}
 assert.equal(await txt('sample'),samples);ok("Switch times without losing results");
 await click('compare');await expect('basis',"Using the same");
 const rows=await download(at('allCSV'));assert.equal((rows.length-1)%8,0);
 for(let i=1;i<rows.length;i+=8){
   const five=rows.slice(i,i+8).map(s=>s.split(','));
   assert.deepEqual(five.map(q=>+q[5]).sort((a,b)=>a-b),[100,200,300,500,750,1000,3000,5000]);
   assert.equal(new Set(five.map(q=>q[2]+'_'+q[3]+'_'+q[17])).size,1);
 }
 ok("Comparison CSV uses matching starts");
 await at('moment').focus();await press('Home');assert.match(await txt('evLabel'),/^1 \/ /);await close();ok("Slider and Escape");
 await click('filmBtn');await click('filmWorst');const hit=+(await at('filmTime').inputValue());
 const actual=Number((await txt('filmError')).match(/[0-9.]+/)[0].replace(',','.'));
 const id=await at('filmHand').inputValue();assert.ok(hit>=0);assert.ok(Number.isFinite(actual));
 await at('filmH').selectOption('100');await at('filmHand').selectOption(id==='1'?'0':'1');
 await expect('filmStamp','+100 ms');assert.ok(await visible('film'));ok("Replay, worst error, hand and time selection");
 await at('filmTime').focus();await press('Home');await click('filmNext');assert.equal(await at('filmTime').inputValue(),'1');
 await click('filmPrev');assert.equal(await at('filmTime').inputValue(),'0');
 await at('filmSpeed').selectOption('.25');await click('filmRun');await wait(360);
 assert.ok(+await at('filmTime').inputValue()>0);await close();ok("Single steps and quarter speed");
 await tab('objects');await click('add');await tap(355,415);
 await at('name').fill('   ');await click('saveTarget');assert.ok(await visible('targetError'));
 await at('name').fill("Cup");await click('saveTarget');assert.ok(await visible('targetError'));ok("Clear feedback on blank and duplicate names");
 await at('name').fill("Pen");await press('Enter');await expect('targets',"Pen");
 await tab('motion');assert.equal(await txt('sample'),samples);await tab('objects');await expect('targets',"Pen");ok("Mode change retains run and manual target");
 const last=at('targets').locator('button').last();await last.click();await at('name').fill("Key");await click('saveTarget');await expect('targets',"Key");
 await last.click();await click('moveTarget');await wait(100);await tap(205,220);await expect('alert',"Too close");await tap(500,390);await expect('targets',"Key");ok("Name, proximity warning and move");
 await last.click();await click('deleteTarget');assert.doesNotMatch(await txt('targets'),/Avain/);
 await click('undoItem');await expect('targets',"Key");await click('clearItems');assert.equal(await txt('targets'),'');await click('undoItem');await expect('targets',"Key");ok("Undo target and list removal");
 await click('add');await press('Escape');assert.equal(await txt('add'),"Add");await click('add');await tap(420,298);await close();assert.equal(await at('targets').locator('button').count(),4);ok("Cancel adding a target at both stages");
 await tab('motion');await click('quick');await click('tryPointer');await wait(120);assert.ok(await visible('tour'));assert.equal(await txt('statusText'),"Pointer");ok("Guided tour without camera access");
 await move(120,310);await wait(170);await move(850,320,45);await wait(500);await move(260,240,40);await wait(260);
 await at('tourReview').waitFor();await click('tourReview');await at('filmPage').waitFor();assert.equal(await at('filmHand').locator('option').count(),1);await close();
 assert.ok(!await visible('tour'));ok("Tour detects motion and opens replay");
 const measured=await download(at('export'));
 for(const row of measured.slice(1)){
   const col=row.split(',').map(s=>Number(s.replace(',','.')));
   assert.ok(Math.abs((col[4]-col[3])-col[5])<.003);
   assert.ok(Math.abs(Math.hypot(col[8]-col[10],col[9]-col[11])/10-col[12])<.003);
 }
 ok("CSV matches coordinates and actual times");
 await click('reset');assert.equal(await txt('sample'),"0 forecasts");await click('journal');
 assert.match(await txt('results'),/Motion · Pointer/);
 const saved=await download(at('results').locator('article').filter({hasText:"Motion · Pointer"}).first().locator('button'));
 assert.ok(saved.length>=measured.length);ok("Download past run after reset");
 await click('clearJournal');assert.match(await txt('results'),/Pointer/);await click('clearJournal');assert.doesNotMatch(await txt('results'),/Motion · Pointer/);await close();ok("Clearing history requires confirmation");
 await tab('game');await press('Enter');await expect('hint',"Go!");await press('ArrowRight');await expect('hint',"locked");await press('ArrowLeft');await expect('gameCount',"Your score 1 / 5");ok("Keyboard round and turn after lock");
 await tab('motion');await tab('game');await expect('gameCount',"Your score 1 / 5");
 await press('Enter');await expect('hint',"Go!");await press('ArrowUp');await expect('rounds',"Model won");await expect('timeGain','1.1');ok("Return to an unfinished game");
 await p.setViewportSize({width:390,height:844});await wait(160);await at('scene').scrollIntoViewIfNeeded();
 const client=await ctx.newCDPSession(p);
 const touch=async(type,x,y)=>{const point=await pos(x,y);await client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{...point,id:0}]});};
 await touch('touchStart',500,374);await expect('hint',"Go!");
 for(let i=1;i<=16;i++){await touch('touchMove',500+18*i,374-i);await wait(25);}
 await touch('touchEnd',788,358);await wait(200);
 assert.equal(await at('rounds').locator('.correct,.fooled').count(),3);ok("Touch drag scores a hit");
 await tab('motion');await click('example');await at('scene').scrollIntoViewIfNeeded();
 for(const w of [320,360,390,430,600,700,768,820,910,960,1024,1280,1366,1440,1920]){
   await p.setViewportSize({width:w,height:820});
   const issues=await p.evaluate(()=>({w:document.body.scrollWidth,off:[...document.querySelectorAll('button')].filter(el=>el.offsetWidth&&el.getBoundingClientRect().right>innerWidth+1).map(el=>el.id)}));
   assert.ok(issues.w<=w+1,w+' px, overflow '+issues.w);assert.equal(issues.off.length,0);
 }
 ok("No overflow across 15 widths from 320 to 1920");
 await p.setViewportSize({width:1366,height:768});await click('expand');await wait(250);assert.equal(await at('expand').getAttribute('title'),"Exit full screen");await click('expand');await wait(250);assert.equal(await at('expand').getAttribute('title'),"Full screen");ok("Full screen and back");
 await click('profile');await p.setInputFiles('#profileFile',{name:'test.json',mimeType:'application/json',buffer:Buffer.from('{}')});await expect('profileMsg',"Unknown");assert.equal(await txt('learnCount'),'0');await close();ok("Invalid profile does not overwrite existing data");
 await p.setInputFiles('#videoFile',{name:"bad.webm",mimeType:'video/webm',buffer:Buffer.from('x')});
 await expect('alert',"Unsupported video");await click('mouse');assert.equal(await txt('statusText'),"Pointer");ok("Video error and recovery");
 for(const name of ['NotAllowedError','NotReadableError','NotFoundError','OverconstrainedError']){
   await p.evaluate(name=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('test',name);};},name);
   await click('camera');await at('alert').waitFor();assert.ok((await txt('alert')).length>15);
   await click('mouse');assert.equal(await txt('statusText'),"Pointer");
 }
 ok("Four camera errors and pointer fallback");
 await p.evaluate(()=>{window.cleaned=0;navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{window.allow=()=>resolve({getTracks:()=>[{stop(){window.cleaned++}}]});});});
 await click('camera');await expect('camera',"Cancel");await click('camera');await p.evaluate(()=>window.allow());await wait(160);
 assert.equal(await p.evaluate(()=>window.cleaned),1);assert.ok(await p.evaluate(()=>!document.getElementById('video').srcObject));ok("Late permission cannot reopen a canceled camera");
 await p.emulateMedia({reducedMotion:'reduce'});await p.reload();assert.equal(await txt('statusText'),"Paused");await click('pause');await stats();ok("Reduced motion pauses the example");
 // Start with a clean copy. Tests above may have a paused tab and fake camera errors.
 await p.emulateMedia({reducedMotion:'no-preference'});await p.reload();
 await click('cycle');await expect('hint',"Rhythm found");await click('autoTime');
 await p.waitForFunction(()=>document.getElementById('horizon').textContent==='5'&&document.getElementById('timeUnit').textContent==='s',null,{timeout:28000});
 assert.equal(await at('autoTime').getAttribute('aria-pressed'),'true');
 await useTime(200);assert.equal(await at('autoTime').getAttribute('aria-pressed'),'false');ok("Auto extends time and manual selection overrides it");
 await useTime(5000);await click('pause');
 const distant=(await download(at('export'))).slice(1).map(l=>l.split(',').map(v=>Number(v.replace(',','.'))));
 assert.ok(distant.length>10&&distant.every(q=>+q[5]===5000&&Math.abs(q[4]-q[3]-5000)<.003));
 await click('filmBtn');await at('filmH').selectOption('5000');await click('filmWorst');await expect('filmStamp','+5 s');await close();
 ok("Five-second outcomes and replay timestamps");
 await click('pause');await useTime(750);
 await wait(970);await click('pause');await expect('legendText','750');
 await at('route').uncheck();assert.equal(await at('route').isChecked(),false);await at('route').check();
 const loop=await download(at('export'));
 assert.ok(loop.some(s=>s.includes("\"rhythm\"")&&s.includes(',2300,')));ok("Rhythm demo and 750 ms CSV");
 await click('cycle');await expect('cycle',"Try a rhythm");await click('pause');
 const baseCount=await txt('sample');
 await tab('game');await click('reaction');await press('Enter');await expect('hint',"Wait for the green target. Keep");
 await press('ArrowRight');await expect('gameCount',"False starts 1");assert.equal(await at('rounds').locator('.correct,.fooled').count(),0);
 ok("Reaction false start does not cost a round");
 for(let i=0;i<5;i++){
   await press('Enter');await expect('hint',"Go!");
   const cue=await txt('hint');
   await press(cue.includes("Right")?'ArrowRight':cue.includes("Left")?'ArrowLeft':'ArrowUp');
   await expect('gameCount',"Hits "+(i+1)+' / 5');
   if(i===1){
     await click('feint');await expect('gameCount',"Your score 0 / 5");
     await click('gestureMode');await tab('game');await click('reaction');await expect('gameCount',"Hits 2 / 5");
     ok("Switching games and gestures preserves scores");
   }
 }
 await expect('score',"Median");const rx=await download(at('export'));assert.equal(rx.length,6);
 for(const row of rx.slice(1)){const a=row.split(',');assert.equal(a[2],a[3]);assert.equal(a[4],'1');assert.ok(+a[5].replace(',','.')>0&&+a[6].replace(',','.')>+a[5].replace(',','.'));}
 ok("Five reaction targets, median and timing");
 await click('again');await expect('gameCount',"Hits 0 / 5");await click('gestureMode');
 await click('teach');await expect('gNotice',"Name the gesture");await at('gestureName').fill(" right ");await click('teach');await expect('gNotice',"name is taken");
 await at('gestureName').fill("Bend");await press('Enter');await expect('progress',"Bend");await click('cancelLesson');assert.ok(await visible('newGesture'));
 ok("Blank or duplicate gesture name and cancel");
 await at('gestureName').fill("Lift");await click('teach');
 for(let i=1;i<=3;i++){
    await press('Enter');await expect('hint',"Go!");await press('ArrowUp');
    if(i<3)await expect('progress',i+' / 3');else await expect('gestures',"Lift");
 }
 assert.equal(await at('gestures').locator('svg').count(),3);ok("Learn a gesture in three tries");
 await press('Enter');await expect('hint',"Go!");await press('ArrowUp');await expect('guess',"Lift");await expect('outcome',"Lift");
 const gest=await download(at('export'));assert.equal(gest.length,2);assert.ok(+gest[1].split(',')[4].replace(',','.')>0);
 ok("Early guess precedes the end. Lead excludes dwell");
 await click('reset');await expect('gestures',"Lift");await click('journal');await expect('results',"Gestures");
 await expect('results',"Reaction");await close();await tab('motion');assert.equal(await txt('sample'),baseCount);await click('gestureMode');await expect('gestures',"Lift");
 await click('gestureHelp');assert.ok(await p.locator('#gestureGuide').evaluate(q=>q.open));await close();
 ok("Reset preserves learned gestures and past results");
 await move(500,374);await expect('hint',"Go!");await move(510,162,20);await expect('outcome',"Lift");ok("Recognize a keyboard gesture with a mouse at another speed");
 const del=at('gestures').locator('button').first();await del.click();await expect('gestures',"Confirm");await del.click();assert.doesNotMatch(await txt('gestures'),/Nosto/);ok("Removing a custom gesture requires confirmation");
 await p.setViewportSize({width:390,height:850});await at('scene').scrollIntoViewIfNeeded();
 await touch('touchStart',500,374);await expect('hint',"Go!");
 for(let i=1;i<=17;i++){await touch('touchMove',500-15*i,374);await wait(22);}
 await touch('touchEnd',245,374);await expect('outcome',"Left");ok("Lifting a finger ends the gesture");
 for(const name of ["gestures","reaction","motion"]){
   if(name==="reaction")await tab('game');
   if(name==="motion")await tab('motion');
   for(const width of [320,360,400,480,660,700,780,900,930,1024,1130,1366,1920]){
     await p.setViewportSize({width,height:820});
     const bad=await p.evaluate(()=>[...document.querySelectorAll('button, input, .trailTools, .legend label, #reading, #scene')].filter(el=>el.offsetWidth&&(el.getBoundingClientRect().right>innerWidth+1||el.getBoundingClientRect().left< -1)).map(el=>el.id||el.className));
     assert.deepEqual(bad,[],name+' '+width+' '+bad.join());
   }
 }
 ok("New views fit at 13 widths");
 assert.deepEqual(ext,[]);assert.deepEqual(errors,[]);ok("No external requests or unhandled exceptions");
 console.log("DONE",tests,"tests, Chromium",b.version());
 }catch(e){console.error((await p.locator('body').innerText()).slice(0,990));throw e;}
 finally{await ctx.close();await b.close()}
})().catch(err=>{console.error(err.message);console.error(err.stack?.slice(-650));process.exitCode=1;});
