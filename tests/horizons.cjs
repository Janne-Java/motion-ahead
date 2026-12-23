'use strict';
// Node.js. Every input is simulated. Never read a future point before issuing a forecast.
const E=require('../src/engine.js'),O=require('../src/objects.js'),M=require('../src/motion.js'),assert=require('node:assert/strict');
let count=0;
function test(name,run){run();console.log('OK '+(++count)+'  '+name);}
const start=()=>new E.Session(new E.Profile());
const straight=t=>({x:110+t*.12,y:115+t*.037});
const circle=(t,period=2300)=>({x:430+141*Math.cos(2*Math.PI*t/period),y:300+112*Math.sin(2*Math.PI*t/period)});
const times=[1000,3000,5000];
for(const h of times)test("Locked forecast and interpolated outcome "+h+' ms',()=>{
  const s=start();
  for(let t=0;t<=1000;t+=40)s.step(t,{pointer:straight(t)},h);
  const issue=s.frame.main.pred,copy={...issue};
  assert.ok(M.dist(issue,straight(1000+h))<.001);
  for(let t=1037;t<1000+h;t+=37)s.step(t,{pointer:straight(t)},h);
  assert.ok(!s.rows.some(q=>q.h===h&&q.t===1000));
  s.step(1010+h,{pointer:straight(1010+h)},h);
  const r=s.rows.find(q=>q.h===h&&q.t===1000);
  assert.deepEqual(r.pred,copy);assert.equal(r.due,1000+h);
  assert.ok(M.dist(r.real,straight(r.due))<1e-7&&r.error<.01);
});
test("A surprise stop counts as error",()=>{
  const s=start();
  for(let t=0;t<=1000;t+=40)s.step(t,{pointer:straight(t)},5000);
  const old={...s.frame.main.pred};
  for(let t=1040;t<=6000;t+=40)s.step(t,{pointer:straight(1000)},5000);
  const r=s.rows.find(q=>q.t===1000&&q.h===5000);
  assert.deepEqual(r.pred,old);assert.ok(r.error>500);
});
test("Lost tracking discards pending forecasts",()=>{
 for(const lost of [true,false]){
  const s=start();for(let t=0;t<=3200;t+=40)s.step(t,{pointer:circle(t)},5000);
  if(lost)s.step(3240,{},5000);
  for(let t=lost?3280:3800;t<=8400;t+=40)s.step(t,{pointer:circle(t)},5000);
  assert.ok(!s.rows.some(q=>q.h===5000&&q.t<=3200));
 }
});
test("120 Hz replay and automatic rhythm",()=>{
 const s=start();
 for(let i=0;i<1900;i++){const t=i*1000/120;s.step(t,{pointer:circle(t)},5000);}
 const common=E.matched(s.rows).slice(-90);
 assert.equal(E.advice(common),5000);assert.ok(s.film.frames.length<=340);
 const events=s.film.entries(s.rows,5000);assert.ok(events.length>50);
 assert.ok(events.every(r=>Math.abs(r.due-r.t-5000)<.00001&&r.error<10));
 const n=s.profile.count;
 for(const h of times){const f=s.atHorizon(h);assert.equal(f.h,h);assert.ok(M.dist(f.main.pred,circle(f.t+h))<10);}
 assert.equal(s.profile.count,n);
});
test("Old profile compatibility and new times",()=>{
 const s=start();
 for(let t=0;t<6500;t+=40)s.step(t,{pointer:circle(t)},5000);
 const d=s.profile.dump();
 assert.deepEqual(E.Profile.restore(d).dump(),d);
 for(const h of times){assert.ok(d.models['pointer'+h]);delete d.models['pointer'+h];}
 const old=E.Profile.restore(d);
 for(const h of times)assert.equal(old.get('pointer',h).n,0);
});
test("Leg rhythm without hands, reset after dropout",()=>{
 const s=start();
 for(let t=0;t<=12800;t+=40){
   const b=Array(33).fill(null);b[27]=circle(t,4400);s.step(t,{body:b},5000);
 }
 for(const h of times){const f=s.atHorizon(h);assert.ok(M.dist(f.future[27],circle(f.t+h,4400))<9);}
 s.step(13200,{},5000);assert.equal(s.frame.future,null);
});
test("Slow reach lock lasts over 3 seconds and requires a hit",()=>{
 const s=start(),reach=new E.Reach(),items=[{x:700,y:310,r:38,name:"Ball"}];
 for(let t=0;t<4600;t+=40){
   reach.update(s.step(t,{pointer:{x:100+t*.13,y:310}},5000),items);
   if(t<4300)assert.equal(reach.events.length,0);
 }
 assert.equal(reach.events.length,1);assert.ok(reach.events[0].correct&&reach.events[0].lead>3000);
});
test("Moving frame sequence at 1, 3 and 5 seconds",()=>{
 const f=new O.Flow(),q={x:200,y:287.5,w:200,h:175,r:80,uid:7};
 for(let i=0;i<=24;i++){
   const p=new Uint8ClampedArray(160*96*4);
   for(let j=0;j<96;j++)for(let k=0;k<160;k++){
     const x=k-16-i,y=j-32;
     const c=x>=0&&x<32&&y>=0&&y<28?(x<12?[25,220,210]:y<11?[215,30,45]:[240,195,68]):[15,33,66];
     p.set([...c,255],4*(160*j+k));
   }
   f.step({p},i*60,[q]);
 }
 assert.ok(q.drift&&q.outlook);
 for(const h of times)assert.ok(Math.abs(O.future(q,h).x-(350+h*6.25/60))<15);
 assert.equal(O.future({...q,lost:true},5000),null);
 assert.ok(O.future({x:850,y:270,drift:{x:.5,y:0}},5000).x<=1000);
});
test("Two hands with independent rhythms",()=>{
 const s=start();
 for(let t=0;t<=14080;t+=40){
   const b=Array(33).fill(null);
   b[15]=circle(t,1777);b[16]={...circle(t,2717),x:circle(t,2717).x+300};
   s.step(t,{body:b},5000);
 }
 for(const id of [0,1]){
   const rows=s.rows.filter(q=>q.id===id&&q.h===5000&&q.t>6600);
   assert.ok(rows.length>30&&rows.every(q=>q.error<15));
 }
});
test("Gaze extrapolation and reset",()=>{
 const s=start();
 for(let t=0;t<=1000;t+=40)s.step(t,{gaze:straight(t)},5000);
 for(const h of times)assert.ok(M.dist(s.atHorizon(h).gazeFuture,straight(1000+h))<.01);
 assert.equal(s.step(1040,{},5000).gazeFuture,null);
});
test("Allow changing angular speed and detect a stop",()=>{
 const s=start();
 const pt=t=>circle(t+80*Math.sin(t/1275),2200);
 for(let t=0;t<=12500;t+=25)s.step(t,{pointer:pt(t)},5000);
 const q=s.rows.filter(r=>r.h===5000&&r.method==="rotation");
 assert.ok(q.length>15&&E.average(q.map(r=>r.error))<110);
 for(let t=12525;t<=13600;t+=25)s.step(t,{pointer:pt(12500)},5000);
 assert.ok(!s.frame.main.moving&&M.dist(s.frame.main.pred,pt(12500))<1);
});
const A=require('../src/activities.js');
const sample=(t,p)=>({t,p,h:5000,pred:p,v:{x:0,y:0},moving:true});
test("Five-second fake-out lock needs an actual hit",()=>{
 const game=new M.Challenge();
 game.update(sample(0,M.center));game.update(sample(380,M.center));
 const first=M.mix(M.center,M.targets[0],.49);
 game.update(sample(520,first));assert.equal(game.phase,'locked');
 for(let t=550;t<5520;t+=50)game.update(sample(t,first));
 game.update(sample(5520,M.targets[0]));
 assert.equal(game.hits.length,1);assert.equal(game.hits[0].lead,5000);
});
test("Reaction time is independent of forecast time",()=>{
 const game=new A.Reaction(()=>0);
 for(let t=0;t<=1000;t+=40)game.update(sample(t,M.center));
 assert.equal(game.phase,'ready');const cue=game.cue;
 for(let t=cue+120;t<cue+5400;t+=40)game.update(sample(t,M.mix(M.center,M.targets[0],.42)));
 game.update(sample(cue+5400,M.targets[0]));
 assert.equal(game.hits[0].response,120);assert.equal(game.hits[0].travel,5400);
});
test("Gestures over five seconds",()=>{
 const game=new A.GestureGame(new A.GestureBook());
 game.update(sample(0,M.center));game.update(sample(380,M.center));
 for(let t=420;t<=5620;t+=40)game.update(sample(t,{x:M.center.x+24+(t-420)*.07,y:M.center.y}));
 assert.equal(game.phase,'drawing');game.end();assert.equal(game.hits.length,1);
});
console.log("DONE "+count+" tests");
