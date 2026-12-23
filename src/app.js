'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const text=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s;};
 const show=(id,yes)=>$(id).hidden=!yes;
 const toggle=(e,v)=>e.setAttribute('aria-pressed',String(!!v));
 const ico=(id,v)=>$(id).querySelector('use').setAttribute('href','#ic-'+v);
 const label=(id,v)=>$(id).querySelector('span').textContent=v;
 const fix=n=>n.toFixed(1);
 const pct=n=>n==null?'–':fix(n/10)+'%';
 const inputType={pose:"Wrists",mix:"Body & hands",hand:"Palms"};
 const time=v=>Math.floor((v||0)/60)+':'+String(Math.floor((v||0)%60)).padStart(2,'0');
 const {clip,mix,dist}=Motion;
 const $all=s=>[...document.querySelectorAll(s)];
 const dialog=$('dialog'),canvas=$('scene'),panel=$('view'),video=$('video');
 let tab='motion',mode='example',h=200,detector='pose',choice='auto',keepVideo=true,mirror=true;
 let profile=new Engine.Profile(),session,frame=null,recordDetector='pose';
 const wideGames=matchMedia('(min-width:921px)');
 function placeGameChoice(){
   if(wideGames.matches)$('play').prepend($('gameKinds'));else panel.prepend($('gameKinds'));
 }
 placeGameChoice();wideGames.addEventListener('change',placeGameChoice);
 const book=new Activities.GestureBook();
 let kind='feint',lastGame='feint',cycle=false,normalDetector='pose',shownBook=-1;
 let game,players=1,player=1,first=[],blockTurn=false,activeHand=null;
 let items=[],reach=new Engine.Reach(),place=null,edit=null,scanning=false;
 let stillPending=false,scrubbing=false,paused=false,loading=false,stopped=false,token=0,scanID=0,alertTime,simT=0,simStamp=0;
 let pointer=null,lastUI=-Infinity,lastObjectSize=-1,lastHitCount=-1,lastSim=-Infinity;
 let gaze=null,fit=null,cal=null,eyeAge=0,slow=false;
 let lastHealth=-Infinity;
 function health(){
   const snap=feed.last;
   if(!snap||mode!=='camera'||stopped||loading||cal)return;
   lastHealth=snap.t;
   const {image,fps}=snap;
   const sample=document.createElement('canvas');
   sample.width=32;sample.height=18;
   let brightness=null;
   try{
     const g=sample.getContext('2d',{willReadFrequently:true});
     g.drawImage(image,0,0,32,18);
     const data=g.getImageData(0,0,32,18).data;
     let light=0;
     for(let i=0;i<data.length;i+=4)light+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
     brightness=light/(32*18);
   }catch{}finally{sample.width=1;sample.height=1;}
   const dim=brightness!==null&&brightness<40,bright=brightness!==null&&brightness>226;
   const n=frame?.tracks.length||0;
   text('light',brightness===null?'–':dim?"Very dark":bright?"Very bright":"Balanced");
   text('seen',n?n+' / 2':"No data");
   text('rateLabel',fps?Math.round(fps)+" fps":"Measuring…");
   text('pixels',image.width+' × '+image.height);
   text('cameraAdvice',paused?"Paused at the last observation. The camera is still on.":
     dim&&!n?"It’s very dark. Check the lens cover and add light.":
     dim?"Hand detected in low light. Better lighting may improve tracking.":
     bright?"Very bright image. Avoid strong backlighting.":
     !n?(detector==='hand'?"Show an open palm and wrist in the center of the frame.":"Step back or switch to Both hands."):
     fps&&fps<10?"Low frame rate. Try light mode or close other apps.":
     "Hand detected. Draw a smooth curve, then stop.");
 }
 $('health').ontoggle=()=>{if($('health').open)health();};
 $('lite').onclick=async()=>{
   if(mode!=='camera'||stopped||loading||cal||!feed.settings)return;
   clearEyes();if(automatic()){$('autoDetect').checked=false;invalidate();for(const q of items)q.drift=null;}feed.settings.size='640';$('size').dataset.saved='640';
   if(detector==='mix')await tracking('hand');
   else{cut();sync();refresh();draw();}
   if(!stopped&&mode==='camera')notice("Light mode is on. You can turn object detection back on below the image.",true);
 };
 const feed=new Feed(video,onMedia,msg,endVideo,failure);
 const real=()=>mode==='video'||mode==='camera';
 const full=()=>Boolean(document.fullscreenElement||panel.classList.contains('enlarged'));
 const selected=()=>!real()?'auto':tab==='game'&&activeHand!=null?String(activeHand):choice;
 const sampleItems=()=>[{x:200,y:218,name:"Cup",r:62},{x:500,y:157,name:"Phone",r:57},{x:800,y:221,name:"Book",r:66}];
 const defaultItems=()=>!real()?sampleItems():[];
 const clearEyes=()=>{fit=null;cal=null;gaze=null;feed.face=false;feed.calibrating=false;};
 function notice(s='',good=false){
   clearTimeout(alertTime);$('alert').querySelector('span').textContent=s;
   $('alert').classList.toggle('good',good);show('alert',!!s);
   if(s&&good)alertTime=setTimeout(()=>notice(),6500);
 }
 function displayTime(ms){return ms>=1000?(ms/1000)+' s':ms+' ms';}
 function msg(s=''){text('prompt',s);show('prompt',!!s);}
 function status(s,k=''){text('statusText',s);$('status').className='status '+k;}
 function draw(){
   const bg=real()&&!stopped?feed.last:null;
   Paint.frame(canvas,frame,{...bg,example:mode==='example',tab,game,reach,h,items:stopped?[]:items,edit:!!place,
     route:$('route').checked,trace:$('trace').checked,video:keepVideo,calibration:cal,cursor:place?.point});
 }
 // Keep independent trials per activity. Camera images never enter the journal.
 const saved=new Map(),history=[];
 const sourceNames={camera:"Camera",video:'Video',pointer:"Pointer",example:"Example"};
 const tabNames={game:"Fake-out",motion:"Motion",objects:"Objects"};
 let parked=null,undoItems=[],revision=0,trial=0,trialTime='';
 let keyGoal=null,keyOwner=false,tour=0,filmPlaying=false,filmTimer=0,filmList=[];
 const slot=()=>mode+'/'+tab+(tab==='game'?'/'+kind:'');
 const modeName=s=>s.tab==='game'?(s.game.gesture?"Gestures":s.game.reactive?"Reaction":"Fake-out"):tabNames[s.tab];
 function state(){
   return {session,game,first,player,players,blockTurn,items,undoItems,reach,h,tab,mode,recordDetector,
      simT,frame:mode==='example'?frame:null,stopped,trial,trialTime};
 }
 function count(s){
   if(!s?.session)return 0;
   return s.tab==='motion'?s.session.rows.length:s.tab==='objects'?s.reach.events.length:s.game.hits.length+s.first.length;
 }
 function archive(s){
   if(!count(s))return;
   const {tab,mode,h,recordDetector,trial,trialTime}=s;
   const small={tab,mode,h,recordDetector,trial,trialTime};
   if(tab==='motion')small.session={rows:s.session.rows,series:s.session.series};
   if(tab==='game')Object.assign(small,{game:{hits:s.game.hits,gesture:s.game.gesture,reactive:s.game.reactive},first:s.first,player:s.player,session:{}});
   if(tab==='objects')Object.assign(small,{reach:{events:s.reach.events},session:{}});
   history.unshift(small);history.length=Math.min(6,history.length);
 }
 function leaveView(){
   if(!session)return;
   invalidate();if(mode!=='example')session.break();
   if(game.phase!=='done')game.resetRound();
   reach.release();keyGoal=null;keyOwner=false;
   saved.set(slot(),state());
 }
 function discardWhere(test){
   for(const [key,s] of saved)if(test(s)){archive(s);saved.delete(key);}
 }
 function resumeView(){
   const st=saved.get(slot());
   if(!real()){Motion.targets[0].x=200;Motion.targets[2].x=800;}
   if(!st){if(mode==='example'&&tab==='motion'&&cycle)detector='hand';resetRun({clearItems:true,fresh:true});return;}
   saved.delete(slot());
   if(st.recordDetector!==detector&&real()){
     archive(st);
     items=st.items;undoItems=st.undoItems;
     resetRun({fresh:true});return;
   }
   ({session,game,first,player,players,blockTurn,items,undoItems,reach,h,recordDetector,simT,frame,trial,trialTime}=st);
   if(mode==='example'&&tab==='motion')detector=recordDetector;
   session.profile.disconnect();
   scanID++;scanning=false;activeHand=null;pointer=null;place=null;slow=false;
   lastUI=-Infinity;lastHitCount=-1;lastObjectSize=-1;lastSim=-Infinity;
   show('finish',false);sync();refresh();draw();if(blockTurn)finish();
 }
 function historyPage(){
   const entries=[state(),...saved.values(),...history].filter(count);
   const area=$('results');area.replaceChildren();
   let index=0;
   for(const st of entries){
     const n=count(st);
     const row=document.createElement('article');
     const heading=document.createElement('b'),info=document.createElement('small'),box=document.createElement('div');
     const link=document.createElement('button');
     const current=st.session===session;
     heading.textContent=modeName(st)+' · '+sourceNames[st.mode]+(current?" · now":'');
     const type=st.tab==='motion'?(st.mode==='pointer'?"Pointer":inputType[st.recordDetector]):'';
     if(st.tab==='motion'){
       const arr=st.session.series.get(st.h);
       info.textContent=st.trialTime+'  /  '+type+'  /  '+n+" rows"+(arr.length?'  /  '+displayTime(st.h)+" · error "+pct(Engine.average(arr.map(v=>v.error))):'');
     }else{
       const all=st.tab==='game'?[...st.first,...st.game.hits]:st.reach.events;
       if(st.tab==='game'&&st.game.gesture)info.textContent=st.trialTime+"  /  Gestures "+n+"  /  First guesses "+all.filter(v=>v.early).length;
       else if(st.tab==='game'&&st.game.reactive)info.textContent=st.trialTime+"  /  Correct target "+all.filter(v=>v.success).length+' / '+n;
       else info.textContent=st.trialTime+"  /  Correct predictions "+all.filter(v=>v.correct).length+' / '+n+'  /  '+Math.round(Engine.average(all.map(v=>v.lead)))+" ms lead";
     }
     link.textContent="Export CSV";link.setAttribute('aria-label',"Export CSV · "+heading.textContent+' · '+(++index));
     link.onclick=()=>csv(false,st);
     box.append(heading,info);row.append(box,link);area.append(row);
   }
   if(!entries.length)area.textContent="No results yet. Move a hand, try the pointer or play a round.";
   $('clearJournal').disabled=history.length===0&&![...saved.values()].some(count);
   text('clearJournal',"Remove past runs");text('journalStatus','');
   open('journalPage',"Results");
 }
 $('journal').onclick=historyPage;
 $('clearJournal').onclick=()=>{
   if($('clearJournal').textContent!=="Confirm removal"){
     text('clearJournal',"Confirm removal");text('journalStatus',"This removes previous runs and unfinished results from other views. The current run and your profile will stay.");return;
   }
   history.length=0;saved.clear();historyPage();text('journalStatus',"Previous results removed. Your current run is unchanged.");
 };
 // Object recognition is independent of the landmark loop. At most one scan
 // owns the object worker. All results are tied to the source and frame epoch.
 let desk=new Objects.Scene(),library=[],backdrop=null,objectJob=null,lastScan=-Infinity;
 let recently='',recentUntil=0,modelError=false,bgMoved=false,onlineCount=0,modelRetry=0;
 let crop=null,cropAnchor=null,adapt=false,adaptSession=null,nextAdapt=0,suggestion=0;
 const sourceOK=()=>real()&&!stopped&&!loading&&!cal&&tab!=='game';
 const automatic=()=>$('autoDetect').checked;
 const flow=new Objects.Flow();
 const followMotion=()=>sourceOK()&&tab==='objects'&&automatic()&&$('objectPath').checked;
 $('objectPath').onchange=()=>{
   flow.clear();for(const q of items)q.drift=null;
   refresh();draw();
   notice($('objectPath').checked?"Slide the object sideways slowly. The purple diamond shows the forecast.":"Object motion forecasts are off.",true);
 };
 // The practice clip is decoded locally through the same video and detector path as any file.
 let exercise=false;
 function clipAction(){
   if(!exercise||mode!=='video'||tab!=='objects'||stopped||loading||!feed.last)return 0;
   return feed.last.t<3000?1:feed.last.t<8000&&paused?2:3;
 }
 let clipRequest=0;
 function dismissClipRequest(){
   clipRequest++;
   if($('alert').querySelector('span').textContent==='Loading the sample clip…')notice();
 }
 async function tryClip(){
   if(loading||cal)return;
   if(dialog.open){stoppedForDialog=false;dialog.close();}
   if(tab!=='objects')setTab('objects');
   const request=++clipRequest;
   try{
     const ticket=token;
     if(!$('exercise-data').textContent.trim()){
       notice('Loading the sample clip…');
       await AssetStore.ensure('exercise');
       if(request!==clipRequest||ticket!==token||tab!=='objects'||loading)return;
       notice();
     }
     const data=$('exercise-data').textContent.trim();
     const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),x=>x.charCodeAt(0));
     detector='hand';$('autoDetect').checked=true;$('objectPath').checked=true;$('rate').value='1';
     keepVideo=true;
     startMedia('video',new Blob([bytes],{type:'video/webm'}),true);
   }catch{if(request===clipRequest)notice("Couldn’t open the video. Check your connection and choose Try sample video again, or open samples/ColorBlock.webm from the download.");}
 }
 $('tryClip').onclick=$('sampleClip').onclick=tryClip;
 $('clipStep').onclick=()=>{
   if(!feed.last||scanning||stillPending||place)return;
   const step=clipAction();
   if(step===1){
     invalidate();backdrop=Objects.snapshot(feed.last.image,feed.last.r);bgMoved=false;
     $('autoDetect').checked=true;paused=true;seekVideo(6);
   }else if(step===2){
     $('objectPath').checked=true;$('autoDetect').checked=true;
     togglePause();
   }else if(step===3){
     paused=true;backdrop=null;seekVideo(1);
   }
 };
 function invalidate(){
   scanID++;scanning=false;lastScan=-Infinity;flow.clear();
 }
 function resetDesk(removeBackground=true){
   invalidate();desk=new Objects.Scene();recently='';onlineCount=0;modelError=false;modelRetry=0;
   if(removeBackground)backdrop=null;
   bgMoved=false;
 }
 function currentItems(){
   if(!real()||tab!=='objects'||stopped)return;
   const before=items;
   const after=desk.list(items.filter(x=>!x.uid),feed.last?.t);
   if(followMotion())flow.reconcile(after);
   reach.remap(before,after);items=after;
 }
 function adaptHorizon(t){
   if(!adapt||tab!=='motion')return;
   if(adaptSession!==session||t<nextAdapt-1200){nextAdapt=0;suggestion=0;adaptSession=session;}
   if(t<nextAdapt)return;
   nextAdapt=t+970;
   const common=Engine.matched(session.rows.slice(-4800).filter(r=>r.segment===session.segment)).slice(-90);
   const recommended=Engine.advice(common);
   if(recommended==null)return;
   const ms=recommended||100;
   if(ms!==h&&(ms<h||ms===suggestion)){h=ms;sync();}
   suggestion=ms;
 }
 $('autoTime').onclick=()=>{
   adapt=!adapt;adaptSession=null;
   sync();refresh();draw();
   notice(adapt?"Auto is on. The forecast time adjusts as results come in. Choose a time to override it.":"The selected forecast time is now fixed.",true);
 };
 function liveUI(){
   const valid=sourceOK(),ready=valid&&!!feed.last&&!place&&!scanning&&!stillPending;
   const step=clipAction();
   show('clipStep',step&&!place&&!full());$('clipStep').disabled=!ready;
   text('clipStep',step===1?"Show the block":step===2?"Play motion":"Restart");
   show('sampleClip',!valid&&!loading&&!cal&&tab==='objects');$('sampleClip').disabled=!!place;
   show('lookout',valid);show('deskTools',tab==='objects'&&valid);show('autoTime',tab==='motion');
   toggle($('autoTime'),adapt);$('autoTime').disabled=loading||!!cal;
   $('autoDetect').disabled=!valid||!!place||scanning||stillPending;
   $('learnObject').disabled=!ready;$('openShelf').disabled=!valid||!!place||scanning;
   $('reference').disabled=!ready;
   toggle($('reference'),!!backdrop);label('reference',backdrop?"Clear background":"Capture background");
   text('shelfCount',String(library.length));
   show('manageShelf',!valid&&!loading&&!cal&&tab==='objects');
   $('manageShelf').disabled=!!place;
   show('objectPathLabel',valid&&tab==='objects'&&automatic());
   if(!valid){show('liveGo',false);show('deskAlert',false);return;}
   const sampled=desk.list().filter(q=>!q.lost);
   const live=performance.now()<recentUntil&&recently;
   const main=tab==='motion';
   show('liveGo',main&&!!feed.last&&automatic()&&!full());
   const summary=sampled.length===1?"1 target":sampled.length+" targets";
   const go=live?recently:sampled.length?"Objects · "+sampled.map(x=>x.name).slice(0,3).join(', '):"Open objects";
   if($('liveGo').querySelector('span').textContent!==go)label('liveGo',go);
   text('lookState',scanning?"Checking frame…":!automatic()?"Off · fixed targets":
     !feed.last?"Waiting for a frame…":paused?"Paused · "+summary:modelError?"Detection interrupted":bgMoved?"The background changed":
     !onlineCount?"Starting detection…":sampled.length?summary+" · tracking":"Looking for objects…");
   let note=bgMoved?"The view changed a lot. Clear the background and capture a new one.":
     modelError?"The model didn’t respond. Retrying shortly. You can also add a target manually.":
     live?recently:backdrop&&!exercise?"Background captured. Set the object down and move your hand away.":'';
   
   show('deskAlert',!main&&!!note);text('deskAlert',note||'');
 }
 function applied(raw,t,one,unstable,silent=false){
   bgMoved=unstable;
   if(!desk.merge(raw,t,one))return;
   onlineCount++;
   currentItems();
   const present=desk.list(tab==='objects'?items.filter(q=>!q.uid):[]);
   const fresh=desk.fresh.filter(q=>present.some(x=>x.uid===q.uid));
   if(!present.some(q=>!q.lost))recently='';
   if(fresh.length){
     const names=fresh.map(x=>x.display||x.name);
     recently="Found · "+names.slice(0,2).join(', ')+(names.length>2?' +'+(names.length-2):'');
     recentUntil=performance.now()+2400;
   }
   if(one&&!silent)notice(modelError&&!raw.length?"The detector didn’t respond. Try again shortly or add a target manually.":raw.length?"Scan complete. Visible targets "+items.filter(q=>!q.lost).length+'.':"No objects found. Try Teach object or Add.",true);
   refresh();draw();
 }
 async function inspectObjects(one=false,silent=false){
   if(!sourceOK()||!feed.last||dialog.open||place||document.hidden||stillPending)return;
   if(!one&&(objectJob||scanning||!automatic()))return;
   const tick=performance.now(),sample=feed.last;
   const interval=Math.max(tab==='objects'?310:740,Math.min(1400,sample.cost*4));
   if(!one&&tick-lastScan<interval)return;
   lastScan=tick;
   const job=scanID,epoch=feed.epoch;
   const ok=()=>job===scanID&&epoch===feed.epoch&&sourceOK()&&!dialog.open&&!place&&(one||automatic());
   if(one){
     scanning=true;reach.release();sync();refresh();
     if(objectJob)await objectJob.catch(()=>{});
     if(!ok()){if(job===scanID){scanning=false;sync();refresh();}return;}
   }
   const snap=feed.last;
   if(!snap){scanning=false;return;}
   const run=(async()=>{
     const needSmall=!!(backdrop||library.length);
     const small=needSmall?Objects.snapshot(snap.image,snap.r):null;
     const handMarks=(frame?.tracks||[]).flatMap(tr=>tr.hand?.length?tr.hand:[tr.p]);
     let raw=[];
     // Reserve one immutable copy for the object detector; no queue is built.
     if(one||tick>=modelRetry){
       try{raw=await feed.scan();if(ok()){modelError=false;modelRetry=0;}}
       catch{if(ok()){modelError=true;modelRetry=performance.now()+5000;}}
     }
     if(!ok())return;
     if(!feed.last||!one&&feed.last.t-snap.t>1250&&!paused)return;
     const learned=library.map(v=>Objects.locate(small,v)).filter(Boolean).sort((a,b)=>b.score-a.score);
     const bg=Objects.compare(backdrop,small,handMarks);
     applied([...learned,...raw,...bg.found],snap.t,one,bg.unstable,silent);
   })();
   objectJob=run;
   try{await run;}
   catch(e){if(ok()){modelError=true;notice("Detection failed. Try Scan now or add a target manually.");}console.warn("Detect objects",e.message);}
   finally{
     if(objectJob===run)objectJob=null;
     if(one&&job===scanID){scanning=false;sync();refresh();draw();}
   }
 }
 function scan(){if(!scanning)inspectObjects(true);}
 $('liveGo').onclick=()=>setTab('objects');
 $('autoDetect').onchange=()=>{
   invalidate();reach.release();
   if(automatic()){
     desk.tracks=desk.tracks.filter(q=>!q.missed);
     currentItems();if(feed.last)inspectObjects(true);
   }else{
     recently='';if(tab==='objects'){items=items.filter(q=>!q.lost);for(const q of items)q.drift=null;}
   }
   sync();refresh();draw();
 };
 $('referenceHelp').onclick=()=>open('referencePage',"New objects on the table");
 $('refOK').onclick=()=>dialog.close();
 $('reference').onclick=()=>{
   if(!sourceOK()||!feed.last)return;
   invalidate();reach.release();
   if(backdrop){backdrop=null;notice("Background cleared. Object detection continues.",true);}
   else{
     backdrop=Objects.snapshot(feed.last.image,feed.last.r);$('autoDetect').checked=true;
     notice("Background captured. Place an object in view and move your hand away.",true);
   }
   bgMoved=false;recently='';
   desk.tracks=desk.tracks.filter(x=>x.kind!=='change');
   currentItems();sync();refresh();draw();
 };
 function backupItems(){
   undoItems.push({items:items.map(x=>({...x})),tracks:desk.tracks.map(q=>({...q})),auto:automatic(),t:desk.updated});
   if(undoItems.length>16)undoItems.shift();
 }
 $('undoItem').onclick=()=>{
   if(!undoItems.length||scanning)return;
   const old=undoItems.pop();items=old.items;for(const q of items)q.drift=null;
   if(real()){
     invalidate();desk.tracks=old.tracks;desk.updated=old.t;
     $('autoDetect').checked=old.auto;recently='';
   }
   changedItems();notice("Last change undone.",true);
 };
 $('clearItems').onclick=()=>{
   if(!items.length||scanning)return;
   backupItems();
   if(real()){resetDesk(false);$('autoDetect').checked=false;}
   items=[];changedItems();notice(real()?"Targets cleared and detection paused. Choose Undo to restore targets.":"Targets cleared. Choose Undo to restore them.",true);
 };
 // A frozen teaching view is discarded on exit; only the 10 x 10 feature mosaic remains.
 const cropView=$('cropView');
 function cropPaint(){
   if(!crop)return;
   const g=cropView.getContext('2d'),b=crop.box,r=crop.sample.r;
   b.w=clip(b.w,24,Math.min(610,r.w));b.h=clip(b.h,24,Math.min(510,r.h));
   b.x=clip(b.x,r.x+b.w/2,r.x+r.w-b.w/2);b.y=clip(b.y,r.y+b.h/2,r.y+r.h-b.h/2);
   const l=b.x-b.w/2,top=b.y-b.h/2;
   g.drawImage(crop.source,0,0);
   g.beginPath();g.rect(0,0,1000,600);g.rect(l,top,b.w,b.h);g.fillStyle='#020611a8';g.fill('evenodd');
   g.strokeStyle='#101629';g.lineWidth=7;g.strokeRect(l,top,b.w,b.h);
   g.strokeStyle='#6bffde';g.lineWidth=4;g.strokeRect(l,top,b.w,b.h);g.fillStyle='#cffff5';
   for(const x of [l,l+b.w])for(const y of [top,top+b.h])g.fillRect(x-6,y-6,12,12);
   text('cropSize',Math.round(b.w)+' × '+Math.round(b.h));show('cropError',false);
 }
 function clearCrop(){
   if(crop){crop.source.width=1;cropView.getContext('2d').clearRect(0,0,1000,600);}
   crop=null;cropAnchor=null;
 }
 function teachObject(q=null,alias=''){
   if(!sourceOK()||!feed.last||place||scanning||stillPending)return;
   if(library.length>=8&&!alias){shelf("Your collection already has eight items. Delete one or teach an existing item again.");return;}
   invalidate();clearCrop();
   const {r,image}=feed.last;
   const source=document.createElement('canvas');source.width=1000;source.height=600;
   const g=source.getContext('2d');g.fillStyle='#0a111c';g.fillRect(0,0,1000,600);
   if(r.mirror){g.translate(1000,0);g.scale(-1,1);}
   g.drawImage(image,r.x,r.y,r.w,r.h);
   crop={sample:Objects.snapshot(image,r),source,alias,box:q?{x:q.x,y:q.y,w:q.w||2*q.r,h:q.h||2*q.r}:{x:500,y:300,w:212,h:200}};
   $('ownName').value=alias||(q?.kind==='change'?'':q?.name||'');
   $('ownName').readOnly=!!alias;
   text('confirmCrop',alias?"Replace model":"Teach");
   open('lessonObjectPage',alias?"Teach object again":"Teach a custom object");cropPaint();
   cropView.focus({preventScroll:true});
 }
 function cropAt(e){
   const b=cropView.getBoundingClientRect();
   return {x:clip((e.clientX-b.left)*1000/b.width,0,1000),y:clip((e.clientY-b.top)*600/b.height,0,600)};
 }
 cropView.onpointerdown=e=>{
   if(!crop||!e.isPrimary)return;
   cropAnchor=cropAt(e);cropView.setPointerCapture(e.pointerId);
 };
 function cropDrag(e){
   if(!crop||!cropAnchor||!e.isPrimary)return;
   const end=cropAt(e),a=cropAnchor;
   if(dist(a,end)<14){
     if(e.type==='pointerup')Object.assign(crop.box,end);
   }else crop.box={x:(a.x+end.x)/2,y:(a.y+end.y)/2,w:Math.abs(a.x-end.x),h:Math.abs(a.y-end.y)};
   cropPaint();
 }
 cropView.onpointermove=cropDrag;
 cropView.onpointerup=e=>{cropDrag(e);cropAnchor=null;};
 cropView.onpointercancel=()=>{cropAnchor=null;};
 function zoomCrop(k){
   if(!crop)return;
   crop.box.w*=k;crop.box.h*=k;cropPaint();
 }
 cropView.onkeydown=e=>{
   if(!crop)return;
   const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(arrow){e.preventDefault();const step=e.shiftKey?2:12;crop.box.x+=arrow[0]*step;crop.box.y+=arrow[1]*step;cropPaint();}
   if(['+','=','-'].includes(e.key)){e.preventDefault();zoomCrop(e.key==='-'?.87:1.15);}
 };
 $('larger').onclick=()=>zoomCrop(1.15);$('smaller').onclick=()=>zoomCrop(.87);
 $('centerCrop').onclick=()=>{if(crop){Object.assign(crop.box,{x:500,y:300});cropPaint();}};
 $('cancelCrop').onclick=()=>dialog.close();
 $('learnObject').onclick=()=>{
   const q=clipAction()===2&&items.find(x=>x.uid&&!x.lost);
   teachObject(q?{...q,name:''}:null);
 };
 $('teachMore').onclick=()=>teachObject();
 $('teachTarget').onclick=()=>{if(edit)teachObject({...edit.at,name:$('name').value});};
 function collectionChanged(){
   invalidate();recently='';reach.release();
   desk.tracks=desk.tracks.filter(q=>q.kind!=='learned'||library.some(o=>o.name===q.base));
   if(tab==='objects'&&real()){currentItems();undoItems=[];}
   for(const prior of saved.values())if(prior.tab==='objects'&&(prior.mode==='camera'||prior.mode==='video')){
     prior.undoItems=[];prior.items=prior.items.filter(q=>q.kind!=='learned'||desk.find(q.uid));
   }
   text('shelfCount',String(library.length));
 }
 $('confirmCrop').onclick=()=>{
   if(!crop)return;
   try{
     const obj=Objects.describe(crop.sample,crop.box,$('ownName').value);
     if(!crop.alias&&library.some(v=>Objects.flatName(v.name).toLowerCase()===obj.name.toLowerCase()))throw Error("Name already used. Pick a new name or teach the item again from My objects.");
     const found=Objects.locate(crop.sample,obj);
     if(!found||dist(found,crop.box)>Math.max(52,Math.min(obj.w,obj.h)*.46))
       throw Error("The pattern is hard to distinguish. Select an area with an edge or a logo.");
     if(crop.alias)library=library.filter(v=>v.name!==crop.alias);
     library.push(obj);
     $('autoDetect').checked=true;collectionChanged();
     desk.tracks=desk.tracks.filter(q=>q.label!=='own/'+obj.name);
     if(found){
       const live=desk.tracks.filter(q=>q.shown&&!q.hidden&&!q.missed&&!Objects.near(q,found))
         .map(q=>({x:q.x,y:q.y,w:q.w,h:q.h,r:q.r,label:q.label,kind:q.kind,name:q.base,score:q.score}));
       desk.merge([found,...live],feed.last.t,true);currentItems();
     }
     dialog.close();notice("Learned “"+obj.name+"”. Show it again from the same angle.",true);
   }catch(e){text('cropError',e.message);show('cropError',true);}
 };
 $('ownName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('confirmCrop').click();}};
 function shelf(message=''){
   open('shelfPage',"My objects");
   text('shelfNote',message);$('shelfList').replaceChildren();
   text('classList',Object.values(Engine.labels).sort((a,b)=>a.localeCompare(b,"en")).join(' · '));
   $('teachMore').disabled=library.length>=8||!feed.last||!sourceOK();
   show('shelfHint',!feed.last||!sourceOK());
   $('saveShelf').disabled=!library.length;
   for(const v of library){
     const row=document.createElement('div'),icon=document.createElement('canvas'),name=document.createElement('b');
     icon.width=icon.height=10;icon.setAttribute('aria-hidden','true');
     const g=icon.getContext('2d');for(let i=0;i<100;i++){g.fillStyle='rgb('+v.a.slice(i*3,i*3+3).join(',')+')';g.fillRect(i%10,Math.floor(i/10),1,1);}
     name.textContent=v.name;
     const redo=document.createElement('button'),remove=document.createElement('button');
     redo.textContent="Retrain";redo.setAttribute('aria-label',"Teach again "+v.name);redo.disabled=!feed.last;redo.onclick=()=>teachObject(null,v.name);
     remove.textContent="Delete";remove.setAttribute('aria-label',"Delete "+v.name);
     remove.onclick=()=>{
       if(remove.textContent==="Delete"){remove.textContent="Confirm";return;}
       library=library.filter(o=>o!==v);collectionChanged();shelf("Object removed. Downloaded files are unchanged.");
     };
     row.append(icon,name,redo,remove);$('shelfList').append(row);
   }
   if(!library.length)text('shelfList',"No learned objects yet.");
 }
 $('openShelf').onclick=$('manageShelf').onclick=()=>shelf();
 $('saveShelf').onclick=()=>save("objects.json",'application/json',JSON.stringify({type:"MotionAhead-objects",version:1,list:library}));
 $('readShelf').onclick=()=>$('shelfFile').click();
 $('shelfFile').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{
     if(f.size>100000)throw Error();
     const input=Objects.readLibrary(JSON.parse(await f.text()));
     if(!dialog.open||$('shelfPage').hidden)return;
     const add=input.filter(v=>!library.some(m=>m.name.toLowerCase()===v.name.toLowerCase()));
     if(library.length+add.length>8){shelf("Your collection can hold up to eight items. Remove one to make room.");return;}
     library.push(...add);$('autoDetect').checked=true;collectionChanged();
     shelf("Added "+add.length+' / '+input.length+". Existing names were kept.");
   }catch{text('shelfNote',"Invalid collection. Your existing objects are unchanged.");}
 };
 function resetRun({clearItems=false,keepTurn=false,fresh=false}={}){
   if(!fresh&&!keepTurn&&session)archive(state());
   if(!keepTurn){trial=++revision;trialTime=new Date().toLocaleTimeString("en-US",{hour:'2-digit',minute:'2-digit',second:'2-digit'});}
   if(clearItems){items=defaultItems();undoItems=[];}
   keyOwner=false;keyGoal=null;
   if(!real()){Motion.targets[0].x=200;Motion.targets[2].x=800;}
   if(!keepTurn){player=1;first=[];}
   scanID++;scanning=false;if(tab!=='game'||kind!=='feint')players=1;
   game=tab==='game'&&kind==='reaction'?new Activities.Reaction():tab==='game'&&kind==='gesture'?new Activities.GestureGame(book):new Motion.Challenge();activeHand=null;blockTurn=false;
   recordDetector=detector;session=new Engine.Session(real()&&tab!=='game'?profile:new Engine.Profile());
   reach=new Engine.Reach();frame=null;lastUI=-Infinity;lastHitCount=-1;lastObjectSize=-1;
   simT=0;lastSim=-Infinity;pointer=null;place=null;slow=false;
   show('finish',false);sync();refresh();draw();
   if(paused&&mode==='example')nextFrame(0,Paint.simulate(0,detector,tab==='objects'?items:null,cycle&&tab==='motion'));
 }
 function cut(){
   session.break();frame=null;gaze=null;reach.release();activeHand=null;
   if(game.phase!=='done')game.resetRound();
 }
 function changeSource(next){
   dismissClipRequest();
   const old=mode;
   leaveView();exercise=false;resetDesk();
   if(old==='video'||old==='camera'||parked?.mode==='video')discardWhere(s=>s.mode==='video'||s.mode==='camera');
   parked=null;token++;feed.stop();clearEyes();notice();stopped=false;loading=false;mode=next;
   paused=false;stillPending=false;scrubbing=false;tour=0;
   if(!real())resumeView();
   else resetRun({clearItems:true,fresh:true});
 }
 function terminate(){
   tour=0;
   if(loading){changeSource(tab==='game'?'pointer':'example');return;}
   token++;exercise=false;stillPending=false;resetDesk();feed.stop();clearEyes();stopped=true;paused=true;
   if(tab==='objects'){items=items.filter(o=>!o.uid);undoItems=[];}
   cut();place=null;show('finish',false);sync();refresh();draw();
 }
 function failure(e){
   console.warn("Tracking",e.message);
   const desc={
     NotAllowedError:"Allow camera access in your browser and your device’s privacy settings.",
     NotReadableError:"Camera busy or disabled. Close other camera apps and check the lens cover.",
     NotFoundError:"No camera found. Check the connection or choose Pointer.",
     NotSupportedError:"Unsupported video. Try a local MP4 or WebM file that your browser can play.",
     OverconstrainedError:"Selected camera not found. Choose Default camera in settings."
   };
   const update=desc[e.name]||(e.message.match(/^(Camera|Open|Update|Use HTTPS|Could not load)/)?e.message:"Tracking stopped. Try light mode, check WebGL support or choose Pointer.");
   terminate();notice(update);
 }
 async function startMedia(source,file,sampleVideo=false){
   if(!real()&&tab!=='motion')detector='hand';
   changeSource(source);exercise=sampleVideo;
   const id=token;
   text('cameraInfo','…');text('playback','0:00');loading=true;sync();msg(source==='camera'?"Allow camera access in your browser.":"Opening local video…");
   try{
     const options={mirror,detector,device:$('device').dataset.saved||'',size:$('size').dataset.saved||'960'};
     if(!await feed.open(source,file,options)||id!==token)return;
     // Start warming the detector after the camera permission prompt, before the first frame.
     if(automatic()&&tab!=='game')Vision.load('object').catch(()=>{});
     loading=false;paused=false;
     if(source==='camera')devices();
     if(source==='video'){
       video.playbackRate=Number($('rate').value);
       updateDuration();
     }
     if(sampleVideo){
       paused=true;seekVideo(1);return;
     }
     if(document.hidden){paused=true;feed.pause();sync();refresh();return;}
     sync();msg("Waiting for the first observation…");feed.resume();
   }catch(e){if(id===token)failure(e);}
 }
 function updateDuration(){
   if(mode!=='video'||stopped)return;
   const known=Number.isFinite(video.duration)&&video.duration>0;
   $('videoTime').max=known?video.duration:0;
   $('videoTime').disabled=!known;
   text('duration',known?time(video.duration):'–');
 }
 video.addEventListener('durationchange',updateDuration);
 async function devices(){
   try{
     const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId);
     if(!list.length)return;
     const val=$('device').value;
     $('device').replaceChildren(new Option("Default camera",''));
     list.forEach((v,i)=>$('device').add(new Option(v.label||"Camera "+(i+1),v.deviceId)));
     if(list.some(x=>x.deviceId===val))$('device').value=val;
   }catch{}
 }
 async function tracking(next){
   if(mode==='example'&&tab==='motion')cycle=false;
   detector=next;$('detector').value=next;
   if(!real()||stopped){if(!stopped)resetRun();else notice("The tracking mode will change on the next start.",true);return;}
   const id=++token;
   invalidate();feed.pause();cut();loading=true;sync();msg("Switching model…");
   try{
     await feed.requireModels(next);
     if(id!==token)return;
     loading=false;resetRun();
     if(!paused)feed.resume();
   }catch(e){if(id===token)failure(e);}
 }
 function setTab(next,activity=lastGame){
   if(loading||cal||next===tab&&(tab!=='game'||kind===activity)){
     if(next===tab&&tab==='game'&&mode==='pointer'&&!loading&&!cal)canvas.focus({preventScroll:true});
     return;
   }
   dismissClipRequest();const from=tab;tour=0;
   leaveView();
   tab=next;
   if(tab==='game'){
     kind=activity;
     if(kind!=='gesture')lastGame=kind;
     else clearEyes();
   }
   if(stopped){
     discardWhere(s=>s.mode===mode);
     stopped=false;paused=false;mode=tab==='game'?'pointer':'example';
   }else if(tab==='game'&&(mode==='example'||mode==='video')){
     parked={mode,paused};if(mode==='video')feed.pause();
     mode='pointer';paused=false;
   }else if(tab!=='game'&&from==='game'&&parked){
     ({mode,paused}=parked);parked=null;
     if(mode==='video'&&!paused)feed.resume();
   }
   if(tab==='game'&&saved.get(slot())?.players===2)clearEyes();
   notice();resumeView();
   if(real()&&tab==='objects'){
     if(automatic())currentItems();
     sync();refresh();draw();
     if(automatic()&&paused&&feed.last&&!stillPending)inspectObjects(true,true);
   }
   if(tab!=='motion'&&mode==='camera'&&detector==='pose'){
     notice("Choose Both hands for a close-up.",true);
   }
   if(tab==='game'&&mode==='pointer')canvas.focus({preventScroll:true});
 }
 function togglePause(){
   if(stopped){changeSource(tab==='game'?'pointer':'example');return;}
   if(cal||loading||mode==='pointer'||blockTurn)return;
   invalidate();paused=!paused;stillPending=false;
   if(real()){
     if(paused)feed.pause();
     else{if(mode==='video'&&video.ended){video.currentTime=0;resetDesk(false);clearAutoTargets();resetRun();}cut();feed.resume();}
   }
   sync();refresh();draw();
 }
 function endVideo(){
   paused=true;feed.pause();sync();status("Video ended");refresh();
 }
 function sync(){
   const cam=mode==='camera'&&!stopped,vid=mode==='video'&&!stopped,demo=mode==='example';
   const gameTab=tab==='game',objects=tab==='objects',eyesOn=!!(fit||cal);
   $all('[data-tab]').forEach(e=>{toggle(e,e.dataset.tab===tab&&!(gameTab&&game.gesture));e.disabled=!!cal||loading;});
   $all('[data-ms]').forEach(e=>{toggle(e,+e.dataset.ms===h);e.disabled=loading||!!cal||gameTab&&(game.hits.length!==0||game.phase!=='home'||player===2);});
   $all('[data-players]').forEach(e=>{toggle(e,+e.dataset.players===players);e.disabled=!!cal||loading;});
   const gest=gameTab&&game.gesture;
   toggle($('gestureMode'),gest);
   for(const id of ['gestureMode','feint','reaction','teach','cancelLesson'])$(id).disabled=loading||!!cal;
   show('lesson',gest);show('timing',true);show('gameKinds',gameTab&&!gest);
   toggle($('feint'),kind==='feint');toggle($('reaction'),kind==='reaction');
   show('players',gameTab&&!gest&&!game.reactive);
   show('routeLabel',tab==='motion');show('cycle',demo&&tab==='motion');
   toggle($('cycle'),cycle);label('cycle',cycle?"Basic motion":"Try a rhythm");
   $('cycle').title=cycle?"Return to the original example":"Try a repeating motion";
   text('horizon',String(h>=1000?h/1000:h));text('timeUnit',h>=1000?'s':'ms');longFeedback();text('legendText',gest&&h<1000?"Last gesture":"Forecast +"+displayTime(h));
   label('camera',cam?(loading?"Cancel":"Stop camera"):"Start camera");
   ico('camera',cam?'stop':'cam');$('camera').classList.toggle('off',cam);
   label('openVideo',vid?(loading?"Cancel":"Close video"):"Open video");
   ico('openVideo',vid?'stop':'folder');show('openVideo',!gameTab);
   show('example',!gameTab);
   toggle($('example'),demo);
   toggle($('mouse'),mode==='pointer');
   $('mouse').disabled=false;
   canvas.tabIndex=mode==='pointer'||place?0:-1;
   $('capture').classList.toggle('offlineHands',mode==='pointer'||objects&&demo);
   $('journal').disabled=loading||!!cal;
   $('journal').classList.toggle('hasData',!!history.length||[...saved.values()].some(count));
   $('camera').setAttribute('aria-pressed',String(cam));$('openVideo').setAttribute('aria-pressed',String(vid));
   show('filmBtn',!gameTab&&!objects);
   $('filmBtn').disabled=loading||!!cal;
   show('stats',tab==='motion');show('thing',objects);show('play',gameTab&&!gest);
   const practice=exercise&&vid&&objects;
   show('capture',!practice);show('traceLabel',!gest&&!practice);
   show('sessionTools',!practice);show('objCount',!practice);
   show('clipBook',practice&&!loading);
   text('thingTitle',practice?"Sample video":"Which object will you reach for?");
   show('scrub',vid&&!loading);
   $('board').classList.toggle('pointer',mode==='pointer');
   $('board').classList.toggle('placing',!!place);
   show('eyeLegend',!!fit);toggle($('eyes'),eyesOn);show('eyes',cam&&!gest);
   $('eyes').disabled=loading||scanning||gameTab&&players===2||paused&&!stopped;
   label('eyes',cal?"Cancel":fit?"Gaze ✓":"Gaze");
   $('eyes').title=eyesOn?"Turn off gaze tracking":"Calibrate gaze using the camera";
   $('detector').disabled=loading||!!cal||mode==='pointer'||objects&&demo;
   $('detector').value=detector;
   $('detector').querySelector('[value=pointer]')?.remove();
   if(mode==='pointer'){$('detector').add(new Option("Pointer",'pointer'));$('detector').value='pointer';}
   if(objects&&demo)$('detector').value='hand';
   show('pause',mode!=='pointer'&&!loading&&!cal);
   const instruction=stopped?(gameTab?"Use pointer":"Show example"):paused?(vid&&video.ended?"Play from start":"Resume"):"Pause";
   $('pause').title=instruction;$('pause').setAttribute('aria-label',instruction);
   ico('pause',paused?'play':'pause');
   show('cameraInfo',real()&&!stopped&&!loading);
   show('health',cam&&!loading&&!cal);
   if(!cam)$('health').open=false;
   if(cam&&$('health').open)health();
   show('endFull',full()&&cam);$('configure').disabled=!!cal||loading;
   $('reset').disabled=loading||!!cal;
   $('help').disabled=loading||!!cal;
   $('profile').disabled=loading||!!cal;
   $('scan').disabled=!real()||loading||stopped||scanning||!!cal||!!place||!feed.last||stillPending;
   $('scan').title=!real()?"Choose a camera or video first":"Detect objects in this frame";
   $('add').disabled=loading||stopped||!!cal||scanning||(!place&&items.length>=Objects.MAX);
   label('add',place?"Cancel":"Add");ico('add',place?'close':'plus');
   text('footerText',stopped?"Camera or video closed. Open Results to review earlier runs.":
        practice?"This sample tracks a colored block. Choose Pointer or Start camera to try hand motion.":
        demo?"Simulated motion. Try your own movement with a camera, video or pointer.":
        gest?"Training uses three examples. Images are not saved.":
        gameTab&&game.reactive?"Time runs from the start signal to the first clear movement. It includes device latency.":
        gameTab?"Lead time runs from the first locked guess to the target hit.":
        objects?"The purple ring marks the predicted target. A hit means the hand entered the circle on screen.":
        mode==='pointer'?"The pointer uses the same motion model as the camera.":
        cam?"Camera footage is not recorded. Camera and display latency reduce visible lead time.":
        "Slow motion changes playback speed only. Forecasts use the video clock. Audio is muted.");
   text('footerModel',practice?"Local practice":cam||vid?'MediaPipe · '+(inputType[detector]||''):"On-device processing");
   if(stopped)status("Closed");
   else if(loading)status("Starting",'wait');
   else if(paused)status("Paused");
   else if(demo)status("Example motion");
   else if(mode==='pointer')status("Pointer",'live');
   else if(!feed.last)status("Waiting for video",'wait');
   if(!loading)msg();
   liveUI();guide();hint();
 }
 function hint(){
   if(stopped){
     text('hint',"Camera or video closed. Export your results or start a new run.");
     msg("Input closed. Choose a source to continue.");return;
   }
   if(loading){text('hint',"The downloadable edition includes the models and works offline.");return;}
   if(cal){text('hint',"Look at the yellow dot. Keep your head still. Press Cancel or Esc to stop.");return;}
   if(place){text('hint',"Tap the target or move the crosshair with the arrow keys and press Enter. Esc cancels.");return;}
   if(stillPending){text('hint',"Getting frame…");return;}
   if(exercise&&mode==='video'&&tab==='motion'){
     text('hint',"This clip shows a colored block. Choose Objects to track it or Example to see hands.");return;
   }
   if(clipAction()&&full()){
     text('hint',"The diamond shows predicted motion. Press Esc to return to the sample controls.");return;
   }
   if(clipAction()&&!full()){
     const step=clipAction();
     text('hint',step===1?"Sample video · Select Show the block. The empty frame becomes your reference.":
       step===2?(scanning?"Checking for changes…":items.some(q=>q.kind==='learned')?"Block learned. Select Play motion.":"Select Teach object to name the block, or go straight to Play motion."):
       video.ended?"Sample complete. Restart shows the empty frame. Close video ends the exercise.":
       paused?"Sample paused. Press Play or restart.":!followMotion()?"To see the forecast, turn on Detect objects and Object motion.":"The purple diamond predicts the block’s position. The block leaves and comes back larger.");
     return;
   }
   if(paused&&mode==='video'&&video.ended){text('hint',"Video ended. Change the forecast time or compare results. Replaying starts a new run.");return;}
   if(paused&&tab==='objects'&&real()){text('hint',mode==='camera'?"Paused. The camera is still on. You can teach an object using this frame.":"Paused. Scan now checks this frame.");return;}
   if(paused&&mode==='video'&&!frame?.tracks.some(v=>v.ready)){
     text('hint',"Still frame. Play the video briefly to capture more motion.");return;
   }
   if(paused&&mode==='example'&&h>=1000&&!$('quickReplay').hidden){text('hint',"Paused. Replay shows the prediction and the actual position.");return;}
   if(paused){text('hint',mode==='camera'?"Paused. The camera is still on. Press Play to resume or stop the camera.":"Paused. Change the forecast time or press Play to resume.");return;}
   if(mode==='pointer'&&tab==='motion'&&!pointer)msg("Move your pointer here or drag a finger.");
   if(real()&&!frame?.tracks.length&&tab!=='objects'){
     text('hint',detector==='hand'?"Show an open palm, including your wrist.":"Step back to show both shoulders and wrists. Try Both hands for close-ups.");
     return;
   }
   if(tab!=='motion'&&!frame?.main&&frame?.tracks.length){text('hint',"Selected hand out of view. Bring it back or choose Automatic in settings.");return;}
   if(tab==='game'){
     if(game.gesture){
       const how=mode==='pointer'?"Hold your finger or pointer in Start. With a keyboard, press Enter, then use the arrows.":"Hold the green dot in Start.";
       const tip=game.phase==='ready'?"Go! Draw "+(book.training?"the gesture “"+book.training.name+'”.':"a gesture, then pause."):
         game.phase==='drawing'?(game.early?"Guess “"+game.early+'”. ':'')+"Pause at the end or lift your finger.":
         game.note?game.note+(game.note.includes("Return")?'':" Return to the center."):how;
       text('hint',tip);return;
     }
     if(game.reactive){
       text('hint',game.phase==='done'?"Five rounds complete. See your score above.":
         game.phase==='wait'?"Wait for the green target. Keep the dot still.":
         game.goal>=0?"Go! "+Motion.targets[game.goal].name+" · hit the green target.":
         game.note||(mode==='pointer'?"Hold your finger or pointer in Start. Wait for green. On a keyboard, press Enter, then an arrow key.":
          "Hold the dot in the center. Reach for the green target when it appears."));return;
     }
     const s=game.phase==='done'?"Game over. You can export the rounds as CSV.":
       game.phase==='ready'?"Go! Pick a target and move toward it.":
       game.phase==='locked'&&game.later&&game.later.pick!==game.pick?"Direction changed! Second guess “"+Motion.targets[game.later.pick].name+"”. The first guess decides the score.":
       game.phase==='locked'?"Guess locked. You can change direction. Hit a target within "+Math.max(3,1+h/1000)+" seconds.":
       (mode==='pointer'?"Hold the pointer or your finger in Start. On a keyboard, press Enter, then an arrow key.":"Keep the green dot in Start until the signal.")+(game.slow?" Start a little slower.":'');
     text('hint',s);return;
   }
   if(tab==='objects'){
     text('hint',scanning?"Checking frame…":
       !items.length&&real()?(automatic()?"Hold an object still in the frame. If it has no name, choose Teach object.":"Turn on Detect objects, choose Scan now or add a target manually."):
       !items.length?"Choose Add, then select a position in the frame.":
       followMotion()&&items.some(q=>Objects.future(q,h))?"The purple diamond predicts where the object might be in "+displayTime(h)+".":
       real()&&!frame?.main?"Show your hand. Start outside the circles and reach for an object.":
       mode==='example'?"The example hand reaches for three targets. Try it with the camera or pointer.":
       "Start outside the circles. Move the green dot to a target.");return;
   }
   if(mode==='example'&&h>=1000&&!$('quickReplay').hidden){
     text('hint',(frame?.main?.period?'Rhythm found! ':'')+'Replay compares the purple prediction with the yellow result.');return;
   }
   text('hint',mode==='example'&&cycle?(frame?.main?.period?
      (h===5000?"Rhythm found! The replay will appear after the first five-second check.":"Rhythm found! Choose 5 s. Let it run for 15 seconds, then open Replay."):"Watch a few cycles while the tracker looks for a rhythm."):
     frame?.main?.period?"Repeating motion detected. Change direction to surprise the model.":
     mode==='example'?"Mint shows the current position. Purple shows the prediction. Choose Start here to try it.":
     mode==='pointer'?"Draw a curve, then turn sharply. Watch how the purple dot responds.":
     slow&&mode==='video'?"Low frame rate. Try playing the video at 0.5× or 0.25×.":
     slow?"Low frame rate. Try one tracking model or a lower camera resolution.":
     fit&&!gaze?"Gaze lost. Return to your calibration position or recalibrate. Motion tracking continues.":
     detector==='hand'?"Move one or two open hands. Error is measured at the center of each palm.":
     "Alternate hands, then switch direction. Error is measured at the tracked point.");
 }
 function nextFrame(t,input){
   adaptHorizon(t);
   const f=session.step(t,input,h,selected());
   if(!f)return;
   frame=f;
   if(tab==='game'&&!blockTurn&&game.phase!=='done'){
     if(f.main){
       if(activeHand==null&&dist(f.main.p,Motion.center)<48)activeHand=f.main.id;
       const phase=game.phase;
       game.update(f.main,players===1?f.gaze:null);
       if(phase!==game.phase)sync();
       if(game.phase==='home'&&game.since==null)activeHand=null;
       if(game.phase==='done')finish();
     }else{const changed=game.phase!=='home';activeHand=null;game.resetRound();if(changed)sync();}
   }
   if(tab==='objects'&&!place&&!scanning){reach.update(f,items);if(reach.lock)f.main=f.tracks.find(tr=>tr.id===reach.lock.hand)||f.main;}
   if(t-lastUI>90||t<lastUI||game.hits.length!==lastHitCount||reach.events.length!==lastObjectSize){
     lastUI=t;refresh();
   }
   draw();
 }
 function longFeedback(){
   const line=$('longInfo');
   line.hidden=h<1000;
   if(line.hidden)return;
   const tr=frame?.main;
   const seconds=h/1000;
   if(tab==='game'){line.textContent="The ring predicts position. Game scores and gestures use observed motion.";return;}
   if(tab==='objects'){line.textContent="The purple diamond predicts object position. A hit is checked when your hand reaches a target.";return;}
   const records=session.series.get(h).filter(r=>r.segment===session.segment);
   const count=records.length;
   if(!count){
     const due=tr&&session.models[tr.key+h]?.pending[0]?.due;
     const wait=due==null?null:Math.max(0,due-frame.t);
     line.textContent=wait==null?"Move steadily for more than "+seconds+" s. Sudden turns are hard to predict.":
       (paused?"Paused. Press Play to finish the first check.":mode==='example'?"Checking the first prediction in "+(wait/1000).toFixed(1)+" s.":"First check in "+(wait/1000).toFixed(1)+" s of input time. Stay in view.");
     return;
   }
   const hits=records.filter(r=>r.error<=50).length;
   line.textContent=hits+' of '+count+(count===1?" forecast was":" forecasts were")+" within 5% of the view width." +
     (tr?.period&&!records.some(r=>r.period)?" The first rhythm forecasts are still pending.":'');
 }
 function refresh(){
   longFeedback();
   liveUI();lastHitCount=game.hits.length;lastObjectSize=reach.events.length;
   guide();
   if(tab==='motion'){
     const {n,err,still,gain,rows}=session.stats(h);
     text('err',pct(err));text('still',pct(still));
     const valid=n>=6&&gain!==null;
     const val=Math.round(Math.abs(gain||0));
     text('insight',!valid?(stopped?"Too few forecasts to compare.":n?"Collecting the first six results…":frame?.main?"Waiting for the first result…":"Waiting for movement…"):
       val<1?"Average errors are almost equal.":
       gain>0?"Error was "+val+"% lower than staying still.":
       "Staying still did better. Forecast error was "+val+"% higher.");
     $('insight').classList.toggle('worse',valid&&gain<0);
     text('sample',n+(n===1?" forecast":" forecasts"));text('kind',mode==='pointer'?"Pointer":mode==='example'?"Example":inputType[recordDetector]);
     $('export').disabled=!session.series.get(h).length;
     $('filmBtn').title=n?"See forecasts and observed positions":"Move for a few seconds to enable replay";
     Paint.chart($('history'),rows);
   }else if(tab==='objects'){
     $('export').disabled=!reach.events.length;
     $('scan').disabled=!real()||loading||stopped||scanning||!!cal||!!place||!feed.last||stillPending;
     $('undoItem').disabled=loading||scanning||stopped||!!place||!!cal||!undoItems.length;
     $('clearItems').disabled=loading||scanning||stopped||!!place||!!cal||!items.length;
     text('objStatus',scanning?"Detecting objects…":exercise?(items.length?"Select a row to edit its name.":"Video detections appear here."):items.length===Objects.MAX?"12 / 12 · Remove a target to make room.":!items.length?"Room for 12 targets.":items.length+" / 12 · Direction scores range from 0 to 100. Select a row to edit.");
     $('add').disabled=loading||stopped||!!cal||scanning||(!place&&items.length>=Objects.MAX);
     if($('targets').children.length!==items.length){
       $('targets').replaceChildren(...items.map((_,i)=>{
         const el=document.createElement('button');
         el.innerHTML='<b></b><strong></strong><span></span><svg><use href="#ic-edit"/></svg>';
         el.onclick=()=>openTarget(i);return el;
       }));
     }
     items.forEach((q,i)=>{
       const el=$('targets').children[i],v=reach.rank.find(k=>k.i===i);
       el.querySelector('b').textContent=String(i+1).padStart(2,'0');
       el.querySelector('strong').textContent=q.name;
       el.querySelector('span').textContent=q.lost?"Hidden":v&&v.score>9?String(v.score):followMotion()&&Objects.future(q,h)?"Moving":
        q.renamed?"Named":q.kind==='learned'?"Custom":q.kind==='change'?"Change":q.kind==='model'?"Estimate":real()?"Fixed":'–';
       el.classList.toggle('lost',!!q.lost);
       el.classList.toggle('newObject',!!q.newly);el.classList.toggle('own',q.kind==='learned');
       el.style.setProperty('--score',(v?.score??0)+'%');
       el.classList.toggle('active',reach.lock?.i===i);
       el.title=q.kind==='model'?"Model score "+Math.round(q.score*100)+"/100. Edit target.":"Edit target";
       el.disabled=stopped||loading||scanning||!!cal;
     });
     const last=reach.events.at(-1),lock=reach.lock;
     if(exercise){
       const own=items.find(q=>q.kind==='learned'&&!q.lost);
       const t=feed.last?.t??0;
       text('objEvent',loading||stillPending||scanning?'':!automatic()?"Object detection is off.":
         t<3000?"1 / 3  ·  Start with an empty frame.":
         clipAction()===2?(own?"2 / 3  ·  Name recognized. Try Play motion.":"2 / 3  ·  Name the block or play its motion."):
         own&&t>17000?"3 / 3  ·  Learned pattern recognized again.":
         t>=14000&&t<17300?"3 / 3  ·  Wait for the block to return.":"3 / 3  ·  Watch the motion. Check the name when the block returns.");
     }else text('objEvent',lock?"Locked guess · "+items[lock.i].name:
       last?(last.correct?"Correct! ":"Guess was "+last.name+'. ')+last.actual+' · '+Math.round(last.lead)+" ms before the hit.":
       items.length?"Reach for a target.":"Try a cup, a book or a phone.");
     text('objCount',reach.events.filter(l=>l.correct).length+' / '+reach.events.length+" correct");
   }else{
     $('export').disabled=!(game.hits.length||first.length);
     if(game.gesture){gestureUI();hint();return;}
     text('gameHeading',game.reactive?"Hit the green target":players===2?"Player "+player+' / 2':"Beat the forecast");
     for(let i=0;i<5;i++){
       let el=$('rounds').children[i];
       if(!el){el=document.createElement('div');el.innerHTML='<b>0'+(i+1)+'</b><strong></strong><span></span>';$('rounds').append(el);}
       const q=game.hits[i];
       el.querySelector('strong').textContent=q?(game.reactive?(q.success?"Hit":"Wrong target"):q.correct?"Model won":"You fooled it!"):game.hits.length===i?"Up next":'–';
       const span=el.querySelector('span');span.textContent=q?Math.round(game.reactive?q.response:q.lead)+' ms':'';
       span.className=q?((game.reactive?!q.success:q.correct)?'correct':'fooled'):'';
     }
     const last=game.hits.at(-1),pts=game.hits.filter(q=>!q.correct).length;
     const diff=last?.gain;
     show('timeGain',!game.reactive&&diff!=null);
     if(!game.reactive&&diff!=null)text('timeGain',diff===0?"Locked at the same time as the v1.1 threshold":
       "Locked "+Math.round(Math.abs(diff))+' ms '+(diff>0?"before the v1.1 threshold":"after the v1.1 threshold"));
     if(game.reactive){
       text('gameNote',last?"Start "+Math.round(last.response)+" ms · time to target "+Math.round(last.travel)+' ms. '+
         (last.pick<0?"No guess before the hit.":"The model guessed “"+Motion.targets[last.pick].name+'”.'):"Wait for the green target, then hit it. False starts get a retry.");
       text('gameCount',"Hits "+game.hits.filter(q=>q.success).length+" / 5 · False starts "+game.falseStarts);
     }else{
     text('gameNote',last?"Guess “"+Motion.targets[last.pick].name+'”'+(last.second!=null&&last.second!==last.pick?", second guess “"+Motion.targets[last.second].name+'”':'')+", hit “"+Motion.targets[last.hit].name+'”.':"Change direction early to fool the model.");
     text('gameCount',(first.length?"P1 scored "+first.filter(q=>!q.correct).length+" pts  ·  ":'')+"Your score "+pts+' / 5');
     }
   }
   hint();
 }
 function finish(){
   blockTurn=true;
   if(game.reactive){
     text('roundTitle',"REACTION  ·  "+game.hits.filter(q=>q.success).length+" / 5 HITS");
     text('score',game.hits.some(q=>q.success)?"Median "+game.median():"Try again");
     text('lead',"Correct targets predicted "+game.hits.filter(q=>q.correct).length+" / 5 times. False starts "+game.falseStarts+'.');
     text('again',"Play again");show('finish',true);return;
   }
   const pts=game.hits.filter(l=>!l.correct).length,orig=first.filter(l=>!l.correct).length;
   const more=players===2&&player===1;
   const gains=game.hits.filter(q=>q.gain!=null).map(q=>q.gain);
   const adv=gains.length?Math.round(Engine.average(gains)):0;
   text('score',!first.length?"You fooled the model "+pts+" / 5 times":orig===pts?"Tie "+orig+'–'+pts:"Player "+(orig>pts?1:2)+" won · "+orig+'–'+pts);
   text('roundTitle',more?"FIRST TURN":"GAME OVER");
   text('lead',more?"Pass the controls to the next player.":"Average lead "+Math.round(Engine.average([...first,...game.hits].map(l=>l.lead)))+" ms before the hit."+(players===1&&gains.length?
     " Average difference from the v1.1 threshold "+(adv>0?'+':'')+adv+' ms ('+gains.length+'/5).':''));
   text('again',more?"Next player":"Play again");
   show('finish',true);
 }
 function onMedia({t,body,hands,eye,fps,cost,preview=false}){
   if(stopped||loading||paused!==preview||!real())return;
   if(feed.last){
     const x=clip(feed.last.r.x+66,200,330);
     Motion.targets[0].x=x;Motion.targets[2].x=1000-x;
   }
   slow=fps>0&&fps<10;
   text('cameraInfo',fps?Math.round(fps*(mode==='video'?video.playbackRate:1))+" fps · "+Math.round(cost)+' ms':'…');
   if(mode==='video'&&!scrubbing){text('playback',time(t/1000));$('videoTime').value=t/1000;}
   if(preview){
     stillPending=false;
     frame=session.step(t,{body,hands},h,selected());
     text('cameraInfo',"Paused");sync();refresh();draw();if(automatic()&&tab==='objects')inspectObjects(true,true);return;
   }
   if(cal){calibrate(eye);draw();return;}
   if(fit&&eye!==undefined){
     if(eye&&fit.accepts(eye)){
       const point=fit.apply(eye);
       if(point.x>=-280&&point.x<=1280&&point.y>=-240&&point.y<=840){
         point.x=clip(point.x,0,1000);point.y=clip(point.y,0,600);
         gaze=gaze?mix(gaze,point,.47):point;eyeAge=t;
       }else gaze=null;
     }else gaze=null;
   }
   if(!fit||t-eyeAge>310)gaze=null;
   if(followMotion()&&!place&&!scanning&&items.some(q=>q.uid&&!q.lost)){
     const small=Objects.snapshot(feed.last.image,feed.last.r);
     flow.step(small,t,items);
     if(reach.lock)reach.remap(items,items);
   }
   nextFrame(t,{body,hands,gaze});
   inspectObjects();
   if($('health').open&&(t<lastHealth||t-lastHealth>=500))health();
   const n=frame?.tracks.length||0;
   if(exercise&&mode==='video')status("Sample video",'live');
   else status(n===2?"Both hands":n?("Hand "+(frame.tracks[0].id?'B':'A')):body?"Body detected":"Looking for motion",n?'live':'wait');
   if(!place&&!scanning)msg(!body&&!hands.length&&tab!=='objects'?
      (detector==='hand'?"Show one or two open hands.":"Step back until your upper body is visible."):'');
 }
 async function startEyes(){
   if(cal||fit){clearEyes();cut();sync();draw();notice("Gaze tracking off.",true);return;}
   if(mode!=='camera'||stopped){notice("Start your camera first. Follow the dots to calibrate gaze.",true);return;}
   const id=token;
   notice();
   cal={idx:0,groups:[],samples:[],start:0,last:0,progress:0,message:"Preparing gaze tracking…"};
   place=null;feed.calibrating=true;cut();sync();draw();
   try{
     await Vision.load('face');
     if(id!==token||!cal)return;
     cal.start=performance.now();cal.message="Look at the yellow dot and keep your head still";
   }catch(e){if(id===token){clearEyes();sync();notice("Couldn’t load the gaze model. You can continue tracking motion.");}}
 }
 function calibrate(f){
   if(!cal||!cal.start)return;
   status("Gaze "+(cal.idx+1)+' / 6','wait');
   const now=performance.now();
   if(now-cal.start>13500){
     clearEyes();sync();notice("Eyes not detected. Move closer and add light.");return;
   }
   if(!f){
     cal.message="Move closer and keep your eyes in view.";
     if(now-cal.last>650){cal.samples=[];cal.progress=0;}
     return;
   }
   cal.last=now;cal.message="Look at the dot · "+(cal.idx+1)+' / 6';
   if(now-cal.start<730)return;
   cal.samples.push(f);
   cal.progress=Math.min(1,cal.samples.length/6);
   if(cal.progress<1)return;
   cal.groups.push(cal.samples);cal.idx++;cal.samples=[];cal.start=now;cal.progress=0;
   if(cal.idx===6){
     const fitted=Engine.fitEyes(cal.groups);
     clearEyes();fit=fitted;feed.face=!!fit;
     cut();sync();
     if(fit)notice("Gaze on. Center check error was "+pct(fit.check)+" of the view width.",true);
     else notice("Gaze check failed. Move closer, look at each dot and keep your head still. Motion tracking continues.");
   }
 }
 function togglePlace(moving=null){
   invalidate();
   if(place){place=null;sync();refresh();draw();return;}
   if(!full()){
     place={moving,point:moving!=null?{x:items[moving].x,y:items[moving].y}:{x:500,y:370}};
     canvas.tabIndex=0;canvas.focus({preventScroll:true});reach.release();sync();refresh();draw();
     if(canvas.getBoundingClientRect().top<0||canvas.getBoundingClientRect().bottom>innerHeight)canvas.scrollIntoView({block:'center'});
   }
 }
 function openTarget(i,at=null){
   const q=at||items[i];if(!q)return;
   invalidate();edit={i,at:q};
   text('targetType',q.uid?(q.kind==='change'?"Change from background.":q.kind==='learned'?"Custom object.":"Model estimate · "+(Engine.labels[q.label]||q.name)+" · detection score "+Math.round(q.score*100)+'/100.')+" Edit the name here. Turn off tracking to pin this circle in place.":real()?"Fixed targets stay here.":'');
   show('followRow',!!q.uid);$('followItem').checked=!!q.uid;
   show('teachTarget',real()&&!!feed.last&&q.kind!=='learned'&&!q.lost);
   show('targetError',false);$('name').value=q.name||"Target "+(items.length+1);$('radius').value=q.r||52;text('radText',$('radius').value);
   show('moveTarget',i>=0);show('deleteTarget',i>=0);
   open('targetPage',i<0?"New target":"Edit target");
   $('name').select();
 }
 function changedItems(){
   invalidate();place=null;reach.release();lastUI=-Infinity;sync();refresh();draw();
 }
 function pointerPos(e){
   const r=canvas.getBoundingClientRect();
   return {x:clip((e.clientX-r.left)*1000/r.width,0,1000),y:clip((e.clientY-r.top)*600/r.height,0,600)};
 }
 function pointerEvent(e){
   if(place||mode!=='pointer'||blockTurn||dialog.open||paused)return;
   keyGoal=null;keyOwner=false;
   pointer=pointerPos(e);msg();
 }
 function leavePointer(){
   if(mode==='pointer'&&pointer){keyGoal=null;keyOwner=false;pointer=null;cut();sync();refresh();draw();}
 }
 function placeAt(pos){
   if(!place||dialog.open)return;
   const i=place.moving;
   if(i==null){place=null;openTarget(-1,pos);}
   else{
     if(items.some((q,k)=>i!==k&&dist(q,pos)<.8*Math.max(q.r,items[i].r))){notice("Too close to another target. Choose a new position or press Esc.",true);return;}
     backupItems();const old=desk.find(items[i].uid);if(old)old.hidden=true;items[i]={name:items[i].name,r:items[i].r,...pos};changedItems();
   }
 }
 canvas.addEventListener('click',e=>{
   if(place){placeAt(pointerPos(e));return;}
   if(tab!=='objects'||cal||stopped||loading||scanning||mode==='pointer'||dialog.open)return;
   const pos=pointerPos(e);
   const id=items.findIndex(v=>dist(v,pos)<=v.r);
   if(id!==-1)openTarget(id);
 });
 canvas.addEventListener('keydown',e=>{
   if(!place||dialog.open||e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();placeAt(place.point);return;}
   const step={ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowRight:[1,0],ArrowDown:[0,1]}[e.key];
   if(!step)return;
   e.preventDefault();e.stopImmediatePropagation();
   const d=e.shiftKey?4:24;
   place.point={x:clip(place.point.x+step[0]*d,8,992),y:clip(place.point.y+step[1]*d,8,592)};
   draw();
 });
 for(const type of ['pointerenter','pointermove','pointerdown'])canvas.addEventListener(type,pointerEvent);
 for(const type of ['pointerleave','pointercancel'])canvas.addEventListener(type,leavePointer);
 canvas.addEventListener('pointerup',e=>{
   if(e.pointerType==='touch'){
     if(mode==='pointer'&&tab==='game'&&game.gesture&&game.phase==='drawing'){game.end();sync();}
     leavePointer();
   }
 });
 function tick(now){
   const dt=now-simStamp;simStamp=now;
   if(!paused&&!loading&&!dialog.open&&!stopped&&!place&&now-lastSim>15){
     lastSim=now;
     if(mode==='example'){
       simT+=Math.min(dt,56);
       nextFrame(simT,Paint.simulate(simT,detector,tab==='objects'?items:null,cycle&&tab==='motion'));
     }else if(mode==='pointer'&&pointer&&!blockTurn){drive(dt);nextFrame(now,{pointer});}
     else if(real()&&now-feed.clock>4600&&!video.ended){
       msg("Frozen frame. Try lighter tracking or restart the input.");
     }
   }
   requestAnimationFrame(tick);
 }
 // Inspection uses only matched predictions for a common source, track and timestamp.
 let compareRows=[],evidenceRows=[];
 function inspect(){
   const matches=Engine.matched(session.rows);
   const suggested=Engine.advice(matches);
   const advice=suggested==null?"A recommendation needs at least 20 matching starting points at all forecast times.":suggested?
     "At least 75% of forecasts were within 5% of the view width. The longest qualifying time was "+displayTime(suggested)+'.':
     "No time meets the goal yet. At least 75% of forecasts should land within 5% of the view width.";
   text('advice',advice);
   show('useAdvice',!!suggested&&suggested!==h);
   if(suggested){text('useAdvice',"Use "+displayTime(suggested));$('useAdvice').onclick=()=>{dialog.close();document.querySelector('[data-ms="'+suggested+'"]').click();};}
   compareRows=matches.flatMap(m=>[...m.values()]);
   text('basis',matches.length?"Using the same "+matches.length+" starting points for every time. Mean error is shown as a percentage of the view width. Green marks the lowest value in each row.":
      "Move continuously for at least 6 seconds. All eight forecasts need an outcome from the same start. If tracking is slow, use one model or slow the video down.");
   const rows=Engine.horizons.map(ms=>{
     const list=matches.map(m=>m.get(ms));
     return {ms,values:['error','still','linear'].map(k=>list.length?Math.round(10*Engine.average(list.map(q=>q[k]))):null)};
   });
   $('accuracy').replaceChildren(...rows.map(({ms,values})=>{
     const r=document.createElement('tr');r.classList.toggle('selected',ms===h);
     for(const [i,s] of [displayTime(ms),...values.map(n=>n==null?'–':(n/100).toFixed(2)+'%')].entries()){
       const el=document.createElement('td');el.textContent=s;
       if(i>0&&matches.length&&values[i-1]===Math.min(...values))el.className='best';
       r.append(el);
     }
     return r;
   }));
   const better=rows.filter(q=>q.values[0]<Math.min(q.values[1],q.values[2]));
   text('summary',matches.length<10?"Small sample. Neighboring video frames are related.":
     better.length?"The model beat both baselines at these times — "+better.map(q=>displayTime(q.ms)).join(', ')+'.':
     "In this sample, no forecast time beat both baselines.");
   evidenceRows=session.rows.filter(r=>r.h===h).slice(-200);
   show('evidenceBox',!!evidenceRows.length);$('allCSV').disabled=!compareRows.length;
   $('moment').max=Math.max(0,evidenceRows.length-1);$('moment').value=$('moment').max;
   evidence();open('comparePage',"Compare forecast times");
 }
 function evidence(){
   const idx=+$('moment').value,s=evidenceRows[idx];if(!s)return;
   Paint.evidence($('evidence'),evidenceRows,idx);
   text('evLabel',(idx+1)+' / '+evidenceRows.length+' · '+displayTime(s.h));
   text('evText',(s.key==='pointer'?"Pointer":"Hand "+(s.id?'B':'A'))+" · Error "+pct(s.error)+'. '+(s.gazeUsed?"Gaze contributed to the forecast. ":'')+(s.armUsed?"Arm motion contributed to the forecast. ":'')+"Zoomed to the movement. Use the slider to select a moment.");
 }
 function save(name,mime,contents){
   const url=URL.createObjectURL(new Blob([contents],{type:mime})),a=document.createElement('a');
   a.href=url;a.download="MotionAhead_"+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 function csv(matched=false,record=null){
   const {tab,mode,session,recordDetector,h,game,first,player,reach,trial}=record||state();
   const src=mode,fmt=v=>typeof v==='number'?String(Math.round(v*1000)/1000):
     '"'+String(v??'').replace(/^[\s\u0000-\u001f]*[=+@-]/,x=>"'"+x).replace(/"/g,'""')+'"';
   let rows;
   if(tab==='game'&&game.gesture){
     rows=[["source","attempt","first_guess","full_gesture","lead_ms"],...game.hits.map((q,i)=>[src,i+1,q.early,q.final,q.lead])];
   }else if(tab==='game'&&game.reactive){
     rows=[["source","round","goal","hit","success","start_ms","time_to_target_ms","guess","model_correct","lead_ms","cue"],
       ...game.hits.map((q,i)=>[src,i+1,Motion.targets[q.goal].name,Motion.targets[q.hit].name,+q.success,q.response,q.travel,Motion.targets[q.pick]?.name,+q.correct,q.lead,q.source])];
   }else if(tab==='game'){
     const rounds=(list,who)=>list.map((r,i)=>[src,who,i+1,h,Motion.targets[r.pick].name,Motion.targets[r.hit].name,+r.correct,r.lead,+r.gaze,r.source,Motion.targets[r.second]?.name,r.secondLead,r.gain]);
     rows=[["source","player","round","horizon_ms","guess","goal","model_correct","lead_ms","gaze","cue","second_guess","second_lead_ms","lead_vs_v1_1_ms"],...rounds(first,1),...rounds(game.hits,player)];
   }else if(tab==='objects'){
     rows=[["source","lock_ms","horizon_ms","hand","guess","target","model_correct","lead_ms","score","gaze","cue","guess_type","hit_type"],
       ...reach.events.map(r=>[src,r.t,r.h,r.hand?'B':'A',r.name,r.actual,+r.correct,r.lead,r.score,+r.eye,r.source,r.kind,r.mode])];
   }else{
     rows=[["source","tracking","track","start_ms","target_ms","horizon_ms","start_x","start_y","forecast_x","forecast_y","actual_x","actual_y","error_pct","still_error_pct","linear_error_pct","gaze_used","arm_used","segment","method","period_ms","early","arm_launch"],
       ...(matched?compareRows:record?session.rows:session.rows.filter(r=>r.h===h)).map(r=>[src,mode==='pointer'?'pointer':recordDetector,r.key,r.t,r.due,r.h,r.p.x,r.p.y,r.pred.x,r.pred.y,r.real.x,r.real.y,r.error/10,r.still/10,r.linear/10,+r.gazeUsed,+r.armUsed,r.segment,r.method,r.period||'',+r.early,+r.fromArm])];
   }
   if(rows.length<2)return;
   const code=record?"run_"+trial+'_'+({game:"game",objects:"objects",motion:"motion"})[tab]:matched?"comparison":tab==='motion'?"motion_"+h+'ms':tab==='objects'?"objects":game.reactive?"reaction":game.gesture?"gestures":"game";
   const label={example:"example",pointer:"pointer",camera:"camera",video:'video'}[mode];
   save(code+'_'+label+'.csv','text/csv;charset=utf-8','\ufeff'+rows.map(row=>row.map(fmt).join(',')).join('\r\n'));
 }
 function stopFilm(){
   clearTimeout(filmTimer);filmPlaying=false;ico('filmRun','play');
   $('filmRun').setAttribute('aria-label',"Play replay");$('filmRun').title="Play replay";
 }
 function displayShot(i){
   if(!filmList.length)return;
   i=clip(i,0,filmList.length-1);
   const r=filmList[i];$('filmTime').value=i;
   Paint.film($('film'),filmList,i);
   $('filmPrev').disabled=i===0;$('filmNext').disabled=i===filmList.length-1;
   text('filmStamp',(i+1)+' / '+filmList.length+' · +'+displayTime(r.h));
   text('filmError',"Error "+pct(r.error));
   const reason=r.period?"Repeating motion, period "+Math.round(r.period)+' ms. ':r.fromArm?"Shoulder and elbow movement suggested a direction. ":r.early?"Estimated at the very start of motion. ":r.method==="stop"?"The hand slowed quickly. The forecast distance was reduced. ":r.method==="reversal"?"Direction changed. ":'';
   text('filmText',reason+"The yellow ring shows the actual position "+displayTime(r.h)+" later. Staying still would have produced an error of "+pct(r.still)+'.');
   $('filmTime').setAttribute('aria-valuetext',"Observation "+(i+1)+' / '+filmList.length+", error "+pct(r.error));
 }
 function runFilm(){
   if(filmPlaying||filmList.length<2){stopFilm();return;}
   if(+$('filmTime').value===filmList.length-1)displayShot(0);
   filmPlaying=true;ico('filmRun','pause');$('filmRun').title="Pause replay";$('filmRun').setAttribute('aria-label',"Pause replay");
   function next(){
     const i=+$('filmTime').value,cur=filmList[i],other=filmList[i+1];
     if(!filmPlaying||!dialog.open||!other){stopFilm();return;}
     const dt=cur.segment===other.segment?clip(other.t-cur.t,15,175):125;
     filmTimer=setTimeout(()=>{if(filmPlaying){displayShot(i+1);next();}},dt/Number($('filmSpeed').value));
   }
   next();
 }
 function setFilm(ms,id,anchor=null){
   stopFilm();
   const film=session.film;
   const all=Engine.horizons.map(h=>[h,film.entries(session.rows,h)]).filter(a=>a[1].length);
   if(!all.length)return false;
   if(!all.some(a=>a[0]===ms))ms=all[0][0];
   $('filmH').replaceChildren(...all.map(([h])=>new Option('+'+displayTime(h),h,false,h===ms)));
   const rows=all.find(([h])=>h===ms)[1];
   const options=[...new Set(rows.map(r=>r.id))].sort();
   if(!options.includes(id))id=options[0];
   $('filmHand').replaceChildren(...options.map(i=>new Option(mode==='pointer'?"Pointer":"Hand "+(i?'B':'A'),i,false,i===id)));
   filmList=rows.filter(q=>q.id===id);
   let i=0;
   if(anchor!=null)for(let k=1;k<filmList.length;k++)if(Math.abs(filmList[k].clock-anchor)<Math.abs(filmList[i].clock-anchor))i=k;
   $('filmTime').max=filmList.length-1;$('filmRun').disabled=filmList.length<2;
   $('filmTime').disabled=filmList.length<2;
   displayShot(i);return true;
 }
 function review(){
   if(!session.film.entries(session.rows,h).length){
     const cue=paused?"Press Play to collect more motion.":mode==='example'?"Let the example run a little longer.":"Move continuously for at least "+Math.ceil(h/1000+1)+" seconds.";
     notice("No replay for this time yet. "+cue,true);return;
   }
   if(!setFilm(h,frame?.main?.id)){
     notice("Replay needs movement. Draw a gentle curve and stay visible a little longer.",true);return;
   }
   if(tour){tour=0;guide();$('filmBtn').focus({preventScroll:true});}
   open('filmPage',"Slow-motion replay");
   const i=Math.max(0,filmList.length-1);
   displayShot(i);
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)runFilm();
 }
 $('quickReplay').onclick=$('filmBtn').onclick=$('tourReview').onclick=review;
 $('filmRun').onclick=runFilm;
 for(const id of ['filmHand','filmH'])$(id).onchange=()=>{
   setFilm(+$('filmH').value,+$('filmHand').value,filmList[+$('filmTime').value]?.clock);
 };
 $('filmTime').oninput=()=>{stopFilm();displayShot(+$('filmTime').value);};
 $('filmWorst').onclick=()=>{stopFilm();displayShot(filmList.reduce((a,s,i)=>s.error>filmList[a].error?i:a,0));};
 $('filmPrev').onclick=()=>{stopFilm();displayShot(+$('filmTime').value-1);};
 $('filmNext').onclick=()=>{stopFilm();displayShot(+$('filmTime').value+1);};
 function quickStart(){open('quickPage',"Start here");}
 function guide(){
   const cam=mode==='camera'&&!stopped&&!loading;
   const replayReady=tab==='motion'&&mode==='example'&&h>=1000&&!tour&&!stopped&&!full()&&session.series.get(h).some(row=>row.segment===session.segment);
   show('quickReplay',replayReady);
   if(replayReady)text('quickReplay','Replay '+displayTime(h));
   const showQuick=!cal&&!loading&&!full()&&(mode==='example'&&tab==='motion'||stopped||cam&&detector==='pose'&&!frame?.tracks.length&&!paused&&tab!=='game');
   show('quick',showQuick&&!tour);
   if(showQuick)text('quick',cam?"Track hands":stopped?"Choose a source":"Start here");
   show('tour',!!tour&&!loading&&!stopped&&!cal);
   if(!tour)return;
   const ready=!!session.series.get(h).length;
   const started=ready||frame?.tracks.length;
   text('tourStep',ready?"3 / 3  ·  Check the forecast":started?"2 / 3  ·  Draw a curve":"1 / 3  ·  Start moving");
   text('tourNote',ready?"Try a sudden turn. Then check where the dot ended up.":started?"Move slowly from left to right. The purple dot predicts your position.":
     mode==='pointer'?"Move your mouse over the view, drag a finger or press an arrow key.":
     detector==='hand'?"Show an open palm and your wrist.":"Step back until both wrists are visible.");
   show('tourReview',ready);
 }
 function beginTrial(source,model,activity){
   if(activity==='objects')$('autoDetect').checked=true;
   dialog.close();stoppedForDialog=false;
   if(tab!==activity)setTab(activity);
   if(model)detector=model;
   if(source==='pointer'){
     if(mode!=='pointer'||stopped)changeSource('pointer');
     if(count(state()))resetRun();
     paused=false;canvas.focus({preventScroll:true});
   }else startMedia(source);
   tour=activity==='motion'?1:0;sync();refresh();draw();
 }
 $('startFive').onclick=()=>{
   if(loading||cal)return;
   if(dialog.open){stoppedForDialog=false;dialog.close();}
   if(tab!=='motion')setTab('motion');
   if(mode!=='example'||stopped)changeSource('example');
   if(!cycle)normalDetector=detector;
   cycle=true;detector='hand';$('route').checked=true;
   tour=0;adapt=false;h=5000;
   paused=false;notice();resetRun();
   $('pause').focus({preventScroll:true});
 };
 $('tryPointer').onclick=()=>beginTrial('pointer',null,'motion');
 $('tryHand').onclick=()=>beginTrial('camera','hand','motion');
 $('tryBody').onclick=()=>beginTrial('camera','pose','motion');
 $('tryObjects').onclick=()=>beginTrial('camera','hand','objects');
 $('howStart').onclick=quickStart;
 $('quick').onclick=()=>{if(mode==='camera'&&!stopped)tracking('hand');else quickStart();};
 $('tourEnd').onclick=()=>{tour=0;guide();};
 function keyMove(e){
   if(mode!=='pointer'||dialog.open||place||paused||blockTurn||e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.target!==canvas&&e.target!==document.body)return;
   const keys={ArrowLeft:0,ArrowUp:1,ArrowRight:2};
   if(!['Home','Enter','ArrowDown',...Object.keys(keys)].includes(e.key))return;
   e.preventDefault();keyOwner=true;
   if(e.repeat)return;
   if(!pointer||e.key==='Home'||e.key==='Enter'||(e.key==='ArrowDown'&&tab==='game'&&!game.gesture)){
      pointer={...Motion.center};keyGoal=null;cut();msg();
      if(tab==='game'||e.key==='Home'||e.key==='Enter')return;
   }
   if(tab==='game'&&!game.gesture){
      if(game.phase==='home')return;
      keyGoal=Motion.targets[keys[e.key]];return;
   }
   const dx=e.key==='ArrowLeft'?-330:e.key==='ArrowRight'?330:0;
   const dy=e.key==='ArrowUp'?-235:e.key==='ArrowDown'?235:0;
   keyGoal={x:clip(pointer.x+dx,35,965),y:clip(pointer.y+dy,50,565)};
 }
 function drive(dt){
   if(!keyGoal||!pointer)return;
   const d=dist(pointer,keyGoal),delta=clip(dt,1,55)*.48;
   pointer=mix(pointer,keyGoal,Math.min(1,delta/Math.max(.001,d)));
   if(d<=delta)keyGoal=null;
 }
 canvas.addEventListener('keydown',keyMove);
 document.addEventListener('keydown',e=>{if(e.target===document.body)keyMove(e);});
 canvas.addEventListener('blur',()=>{if(keyOwner){keyOwner=false;leavePointer();}});
 let stoppedForDialog=false;
 function open(page,title){
   for(const el of dialog.querySelectorAll('section'))el.hidden=el.id!==page;
   text('title',title);
   if(!dialog.open){
     invalidate();stoppedForDialog=real()&&!paused&&!loading&&!stopped;
     if(stoppedForDialog)feed.pause();
     dialog.showModal();
   }
   dialog.scrollTop=0;
 }
 const chapter=$('chapter');
 for(const [i,[name]] of DemoGuide.entries()){
   chapter.add(new Option(String(i+1).padStart(2,'0')+'   '+name, String(i)));
 }
 function showChapter(i,focus=true){
   const last=DemoGuide.length-1;
   i=clip(i,0,last);
   chapter.selectedIndex=i;
   // Guide markup is part of the application bundle. No user input is inserted here.
   $('manualText').innerHTML=DemoGuide[i][1];
   $('bookBack').disabled=i===0;
   $('bookNext').disabled=i===last;
   if(focus)chapter.focus({preventScroll:true});
   dialog.scrollTop=0;
 }
 $('clipBook').onclick=()=>{open('manualPage',"Demo guide");showChapter(6);};
 $('openGuide').onclick=()=>{
   open('manualPage',"Demo guide");
   showChapter(chapter.selectedIndex);
 };
 chapter.onchange=()=>showChapter(chapter.selectedIndex,false);
 $('bookBack').onclick=()=>showChapter(chapter.selectedIndex-1);
 $('bookNext').onclick=()=>showChapter(chapter.selectedIndex+1);
 $('backHelp').onclick=()=>{help();$('openGuide').focus({preventScroll:true});};
 function help(which=0){
   $all('#helpPage details').forEach((el,i)=>el.open=which===i);
   open('helpPage',"User guide");
 }
 function showProfile(){
   text('learnCount',profile.count.toLocaleString("en-US"));$('saveProfile').disabled=$('erase').disabled=!profile.count;
   text('erase',"Clear learned data");text('profileMsg','');
   open('profilePage',"My motion profile");
 }
 dialog.addEventListener('close',()=>{
   if(dialog.open)return;
   stopFilm();clearCrop();filmList=[];edit=null;
   if(stoppedForDialog&&real()&&!stopped&&!loading&&!paused){
     cut();if(document.hidden)paused=true;else feed.resume();
   }
   stoppedForDialog=false;sync();refresh();draw();
 });
 $('close').onclick=()=>dialog.close();
 dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
 $('profile').onclick=showProfile;
 $('saveProfile').onclick=()=>save("profile.json",'application/json',JSON.stringify(profile.dump(),null,2));
 $('import').onclick=()=>$('profileFile').click();
 $('profileFile').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{
     if(f.size>40000)throw new Error('size');
     const fresh=Engine.Profile.restore(JSON.parse(await f.text()));
     discardWhere(s=>s.mode==='camera'||s.mode==='video');profile=fresh;resetRun();showProfile();text('profileMsg',"Profile loaded. Use the camera or your own video.");
   }catch{text('profileMsg',"Unknown profile. Your existing profile is unchanged.");}
 };
 $('erase').onclick=()=>{
   if($('erase').textContent!=="Confirm reset"){text('erase',"Confirm reset");return;}
   discardWhere(s=>s.mode==='camera'||s.mode==='video');profile=new Engine.Profile();resetRun();showProfile();text('profileMsg',"Learned data cleared. Downloaded files are unchanged.");
 };
 $('configure').onclick=()=>{
   $('choice').value=choice;$('showVideo').checked=keepVideo;$('mirror').checked=mirror;
   $('size').value=$('size').dataset.saved||'960';
   $('device').value=$('device').dataset.saved||'';
   open('configPage',"Tracking settings");
 };
 $('saveSettings').onclick=()=>{
   const restart=mode==='camera'&&!stopped&&($('size').value!==($('size').dataset.saved||'960')||$('device').value!==($('device').dataset.saved||''));
   const changed=mirror!==$('mirror').checked&&mode==='camera';
   const both=choice!==$('choice').value;
   choice=$('choice').value;keepVideo=$('showVideo').checked;mirror=$('mirror').checked;
   $('size').dataset.saved=$('size').value;$('device').dataset.saved=$('device').value;
   if(feed.settings)feed.settings.mirror=mirror;
   if(restart){
     stoppedForDialog=false;dialog.close();startMedia('camera');return;
   }
   if(changed||both){
     if(changed){
       for(const s of [state(),...saved.values()])if(s.mode==='camera'){
         for(const q of s.items)q.x=1000-q.x;s.undoItems.length=0;
       }
       if(feed.last)feed.last.r.mirror=mirror;
       backdrop=null;bgMoved=false;
       for(const q of desk.tracks){q.x=1000-q.x;q.vx=-q.vx;}
       desk.tracks=desk.tracks.filter(q=>q.kind!=='change');
       if(tab==='objects')currentItems();
     }
     if(real())resetRun();
   }
   dialog.close();
 };
 $('radius').oninput=e=>text('radText',e.target.value);
 $('saveTarget').onclick=()=>{
   if(!edit)return;
   const {i,at}=edit;
   const name=$('name').value.trim().replace(/[\r\n\t]/g,' ').slice(0,24);
   const err=!name?"Name the target.":items.some((q,k)=>k!==i&&q.name.toLocaleLowerCase("en")===name.toLocaleLowerCase("en"))?"That name is taken. Choose a different name.":
     items.some((q,k)=>k!==i&&dist(q,at)<Math.max(q.r,+$('radius').value)*.8)?"Too close to another target. Reduce the radius or choose another position.":'';
   if(err){text('targetError',err);show('targetError',true);$('name').focus();return;}
   backupItems();
   const q={x:at.x,y:at.y,name,r:+$('radius').value};
   const track=desk.find(at.uid);
   if(track&&$('followItem').checked){
     track.alias=name;track.display=name;track.radius=q.r;track.renamed=track.renamed||at.name!==name;
     items[i]={...at,...q,renamed:track.renamed};
   }else if(i>=0){
     if(track)track.hidden=true;
     items[i]=q;
   }else if(items.length<Objects.MAX)items.push(q);
   changedItems();dialog.close();
 };
 $('name').onkeydown=e=>{if(e.key==='Enter')$('saveTarget').click();};
 $('deleteTarget').onclick=()=>{if(edit?.i>=0){backupItems();const x=desk.find(items[edit.i].uid);if(x)x.hidden=true;recently='';items.splice(edit.i,1);}changedItems();dialog.close();};
 $('moveTarget').onclick=()=>{const i=edit.i;dialog.close();togglePlace(i);};
 $('add').onclick=()=>togglePlace();
 $('scan').onclick=scan;$('help').onclick=()=>help();$('info').onclick=()=>help(4);
 $('thingHelp').onclick=()=>help(1);$('gameHelp').onclick=()=>help(2);
 $('compare').onclick=inspect;$('moment').oninput=evidence;
 $('export').onclick=()=>csv();$('allCSV').onclick=()=>csv(true);
 $('alert').querySelector('button').onclick=()=>notice();
 $('pause').onclick=togglePause;$('trace').onchange=draw;$('route').onchange=draw;
 $('cycle').onclick=()=>{
   if(mode!=='example'||tab!=='motion')return;
   cycle=!cycle;
   if(cycle){normalDetector=detector;detector='hand';$('route').checked=true;}
   else detector=normalDetector;
   paused=false;resetRun();
 };
 $('reaction').onclick=()=>setTab('game','reaction');
 $('feint').onclick=()=>setTab('game','feint');
 $('gestureMode').onclick=()=>setTab('game','gesture');
 $('gestureHelp').onclick=()=>help(6);
 function gestureIcon(model){
   const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
   const icon=svg('svg'),path=svg('polyline'),origin=svg('circle');
   icon.setAttribute('viewBox','0 0 52 34');icon.setAttribute('aria-hidden','true');
   const xs=model.a.map(p=>p.x),ys=model.a.map(p=>p.y);
   const mid=v=>(Math.min(...v)+Math.max(...v))/2;
   const scale=Math.min(40/(Math.max(...xs)-Math.min(...xs)||.001),24/(Math.max(...ys)-Math.min(...ys)||.001));
   const pathPoints=model.a.map(p=>[26+(p.x-mid(xs))*scale,17+(p.y-mid(ys))*scale]);
   path.setAttribute('points',pathPoints.map(p=>p.join(',')).join(' '));
   origin.setAttribute('cx',pathPoints[0][0]);origin.setAttribute('cy',pathPoints[0][1]);
   origin.setAttribute('r','3.3');origin.setAttribute('fill','currentColor');
   icon.append(path,origin);return icon;
 }
 function gestureUI(){
   const teach=book.training,q=game.hits.at(-1),moving=game.phase==='drawing';
   show('training',!!teach);show('newGesture',!teach&&book.data.size<5);
   if(teach)text('progress',teach.name+' · '+teach.samples.length+' / 3');
   text('guess',teach?"Training":moving?(game.early||'…'):(q?.early||'–'));
   text('outcome',teach?'–':moving?'…':q?(q.final||"Unknown"):'–');
   if(shownBook===book.changed)return;
   shownBook=book.changed;
   const box=$('gestures');box.replaceChildren();
   for(const [name,list] of book.data){
     const el=document.createElement('div'),b=document.createElement('b');
     b.textContent=name;el.append(gestureIcon(list[0]),b);
     if(list.length===1){const note=document.createElement('small');note.textContent="Built-in gesture";el.append(note);}
     else{
       const del=document.createElement('button');del.textContent="Delete";del.setAttribute('aria-label',"Remove gesture "+name);
       del.onclick=()=>{
         if(del.textContent==="Delete"){del.textContent="Confirm";return;}
         book.remove(name);cut();game.note="Gesture removed.";sync();refresh();draw();$('gestureName').focus();
       };
       el.append(del);
     }
     box.append(el);
   }
 }
 $('teach').onclick=()=>{
   if(!game.gesture)return;
   const err=book.begin($('gestureName').value);
   show('gNotice',!!err);text('gNotice',err);
   if(err){$('gestureName').focus();return;}
   $('gestureName').value='';game.note='';cut();sync();refresh();draw();
   if(mode==='pointer')canvas.focus({preventScroll:true});
   if(innerWidth<920)panel.scrollIntoView({block:'nearest'});
 };
 $('gestureName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();$('teach').click();}};
 $('gestureName').oninput=()=>show('gNotice',false);
 $('cancelLesson').onclick=()=>{book.cancel();game.note="Training canceled.";cut();sync();refresh();draw();$('gestureName').focus();};
 $('camera').onclick=()=>mode==='camera'&&!stopped?terminate():startMedia('camera');
 $('openVideo').onclick=()=>mode==='video'&&!stopped?terminate():$('videoFile').click();
 $('videoFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)startMedia('video',f);};
 $('rate').onchange=()=>{if(mode==='video'&&!stopped)video.playbackRate=Number($('rate').value);};
 $('videoTime').onpointerdown=()=>{scrubbing=true;};
 $('videoTime').oninput=()=>text('playback',time(+$('videoTime').value));
 for(const k of ['pointerup','pointercancel','blur'])$('videoTime').addEventListener(k,()=>{scrubbing=false;});
 function clearAutoTargets(){
   if(tab==='objects'){items=items.filter(q=>!q.uid);undoItems=[];}
   const prior=saved.get('video/objects');if(prior){prior.items=prior.items.filter(q=>!q.uid);prior.undoItems=[];}
 }
 function seekVideo(seconds){
   scrubbing=false;
   if(mode!=='video'||stopped||loading)return;
   feed.pause();cut();stillPending=paused;
   // Keep the explicit reference image until the user clears it or changes source.
   resetDesk(false);clearAutoTargets();
   video.currentTime=seconds;sync();refresh();
   if(paused){
     msg("Getting frame…");
     if(!video.seeking)feed.still();
   }else feed.resume();
 }
 $('videoTime').onchange=()=>seekVideo(+$('videoTime').value);
 video.addEventListener('seeked',()=>{
   if(mode==='video'&&!loading&&!stopped&&paused&&stillPending&&!video.seeking)feed.still();
 });
 $('mouse').onclick=()=>{
   if(mode!=='pointer'||stopped)changeSource('pointer');
   canvas.focus({preventScroll:true});
 };
 $('example').onclick=()=>{if(mode!=='example'||stopped)changeSource('example');else if(paused)togglePause();};
 $('eyes').onclick=startEyes;
 $('detector').onchange=e=>tracking(e.target.value);
 $('again').onclick=()=>{
   if(players===2&&player===1){
     first=game.hits.slice();player=2;resetRun({keepTurn:true});
   }else resetRun();
 };
 $('back').onclick=()=>setTab('motion');
 $('reset').onclick=()=>{
   if(stopped){changeSource(tab==='game'?'pointer':'example');return;}
   const held=count(state());resetRun();
   if(paused&&mode==='example')togglePause();
   notice(held?"New run started. Open Results to see your previous run.":"Run reset.",true);
 };
 $all('[data-tab]').forEach(e=>e.onclick=()=>setTab(e.dataset.tab));
 $all('[data-ms]').forEach(e=>e.onclick=()=>{
   if(tab==='motion'&&adapt){adapt=false;toggle($('autoTime'),false);notice();}
   if(h===+e.dataset.ms)return;
   h=+e.dataset.ms;
   if(tab==='objects')reach.release();
   frame=session.atHorizon(h);
   sync();refresh();draw();
 });
 $all('[data-players]').forEach(e=>e.onclick=()=>{
   if(players===+e.dataset.players)return;
   players=+e.dataset.players;
   if(players===2)clearEyes();
   resetRun();
 });
 function fullChanged(){
   const f=full();
   const title=f?"Exit full screen":"Full screen";
   $('expand').title=title;$('expand').setAttribute('aria-label',title);
   if(fit||cal){clearEyes();cut();refresh();draw();notice("View size changed. Recalibrate gaze.",true);}
   sync();
 }
 $('expand').onclick=async()=>{
   if(document.fullscreenElement)await document.exitFullscreen();
   else if(panel.classList.contains('enlarged'))panel.classList.remove('enlarged');
   else {try{await panel.requestFullscreen();}catch{panel.classList.add('enlarged');}}
   fullChanged();
 };
 document.addEventListener('fullscreenchange',fullChanged);
 $('endFull').onclick=()=>{terminate();if(full())$('expand').click();};
 document.addEventListener('keydown',e=>{
   if(dialog.open)return;
   if(e.key==='Escape'){
     if(panel.classList.contains('enlarged')){panel.classList.remove('enlarged');fullChanged();}
     if(place)togglePlace();if(cal)startEyes();
   }
   if(e.code==='Space'&&!e.repeat&&e.target===document.body){e.preventDefault();togglePause();}
 });
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden){
     if(mode==='pointer')leavePointer();
     if(real()&&!paused&&!loading&&!stopped&&!dialog.open){if(cal)clearEyes();togglePause();}
   }
 });
 window.addEventListener('pagehide',()=>{if(real())terminate();});
 window.addEventListener('resize',()=>{if(paused||mode==='pointer')requestAnimationFrame(draw);if(fit||cal){clearEyes();cut();sync();refresh();draw();notice("Window resized. Recalibrate gaze if needed.",true);}});
 paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
 resetRun({clearItems:true});requestAnimationFrame(tick);
})();
