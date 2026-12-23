'use strict';
// Run with Node.js 18+ using "node tests/core.cjs". No external packages.
const assert=require('node:assert/strict');
const M=require('../src/motion.js');
const {Predictor,Challenge,dist,center,targets}=M;
let tests=0;
function test(label,fn){fn();tests++;console.log('OK',label);}
test("Rest does not create hits",()=>{
  const a=new Predictor();
  for(let t=0;t<2000;t+=20){const s=a.update(t,center);assert.deepEqual(s.pred,center);}
  assert.equal(a.samples.length,0);
});
for(const h of [100,200,300,500,750]){
  test(h+" ms steady path with irregular observations",()=>{
    const a=new Predictor(h);
    let issued;
    for(let i=0,t=0;t<=1700;t+=([23,37,44,31,16][i++%5])){
      const s=a.update(t,{x:40+.34*t,y:78+.16*t});
      if(!issued&&s.moving)issued={...s.pred,t};
      if(issued&&t<issued.t+h)assert.equal(a.samples.length,0);
    }
    assert.ok(a.rows.length>14);
    const first=a.rows[0];
    assert.equal(first.pred.x,issued.x);assert.equal(first.t,issued.t);
    for(const s of a.rows){
      assert.ok(Math.abs((s.due-s.t)-h)<1e-8);
      assert.ok(Math.abs(s.real.x-(40+.34*s.due))<1e-7);
      assert.ok(Math.abs(s.real.y-(78+.16*s.due))<1e-7);
      assert.ok(s.error<s.still);
    }
    assert.ok(a.rows.at(-1).error<a.rows[0].error);
    console.log('  n='+a.samples.length+", forecast "+(a.stats().err/10).toFixed(2)+" %, still "+(a.stats().still/10).toFixed(2)+' %');
  });
}
test("Guesses before a surprise turn are identical",()=>{
  const a=new Predictor(),b=new Predictor();
  for(let t=0;t<500;t+=20){
    const p={x:300+.35*t,y:250};
    a.update(t,p);b.update(t,t<=180?p:{x:363-.35*(t-180),y:250});
  }
  const first=a.rows.find(r=>r.t===180),second=b.rows.find(r=>r.t===180);
  assert.deepEqual(first.pred,second.pred);assert.ok(second.error>second.still);
});
test("Gaps, time jumps and tracking jumps never count",()=>{
  for(const stop of ['lost','time','jump']){
    const a=new Predictor();
    for(let t=0;t<=200;t+=25)a.update(t,{x:50+t,y:180});
    assert.ok(a.pending.length>0);
    if(stop==='lost')a.breakTrace();
    if(stop==='time')a.update(501,{x:260,y:180});
    if(stop==='jump')a.update(225,{x:910,y:180});
    assert.equal(a.rows.length,0);assert.equal(a.pending.length,0);
    assert.equal(a.trace.length,stop==='lost'?0:1);
  }
});
test("Long run, reset and bounds",()=>{
  const a=new Predictor(500);
  for(let t=0;t<=70000;t+=33){
    const {pred}=a.update(t,{x:500+465*Math.sin(t/300),y:300+285*Math.cos(t/216)});
    assert.ok(pred.x>=0&&pred.x<=1000&&pred.y>=0&&pred.y<=600);
  }
  assert.equal(a.samples.length,120);assert.ok(a.learner.n>1500);a.reset(100);
  assert.equal(a.h,100);assert.equal(a.learner.n,0);assert.equal(a.samples.length,0);assert.equal(a.rows.length,0);
});
test("A locked guess cannot be changed",()=>{
  const c=new Challenge();
  const set=(t,p,pred=p)=>c.update({t,p,pred});
  for(let i=0;i<5;i++){
    const t=i*1500,j=i%3,dir=targets[j];
    set(t,center);set(t+380,center);assert.equal(c.phase,'ready');
    set(t+500,M.mix(center,dir,.4),dir);assert.equal(c.pick,j);
    set(t+600,center,targets[1]);assert.equal(c.pick,j);assert.equal(c.hits.length,i);
    set(t+890,targets[(j+(i%2))%3]);assert.equal(c.hits.at(-1).correct,i%2===0);
    assert.equal(c.hits.at(-1).lead,390);
  }
  assert.equal(c.phase,'done');assert.equal(c.hits.length,5);
});
test("No guess from the hit frame",()=>{
  const c=new Challenge();
  for(const [t,p] of [[0,center],[400,center],[420,targets[1]]])c.update({t,p,pred:p});
  assert.equal(c.hits.length,0);assert.equal(c.phase,'home');
});
const E=require('../src/engine.js');
test("All forecast times share an observation",()=>{
  const learner=new E.Profile(),s=new E.Session(learner);
  for(let t=0;t<=5200;t+=40)s.step(t,{pointer:{x:140+t*.12,y:180+t*.05}},200);
  const rows=E.horizons.map(ms=>s.rows.find(q=>q.h===ms&&q.t===200));
  assert.deepEqual(rows.map(q=>q.h),[100,200,300,500,750,1000,3000,5000]);
  assert.ok(rows.every(q=>q.p.x===164&&q.p.y===190&&q.key==='pointer'));
  assert.ok(rows.every(q=>Math.abs(q.real.x-(140+q.due*.12))<1e-8));
  assert.ok(rows.every(q=>q.linear<1e-9));
  assert.equal(learner.count,s.rows.length);
});
test("Switching time while paused is read-only",()=>{
  const learner=new E.Profile(),s=new E.Session(learner);
  let frame;
  for(let t=0;t<=1000;t+=40)frame=s.step(t,{pointer:{x:120+t*.34,y:235}},200);
  const count=learner.count;
  const long=s.atHorizon(500);
  assert.equal(long.t,frame.t);assert.deepEqual(frame.main.p,long.main.p);
  assert.ok(long.main.pred.x>frame.main.pred.x);
  assert.deepEqual(frame.main.pred,s.atHorizon(200).main.pred);assert.equal(count,learner.count);
});
test("Same timestamp in another run stays separate",()=>{
  const s=new E.Session(new E.Profile());
  for(const max of [1200,600]){
    s.break();
    for(let t=0;t<=max;t+=40)s.step(t,{pointer:{x:240+t*.31,y:320}},200);
  }
  const repeated=s.rows.filter(r=>r.t===200&&r.h===200);
  assert.equal(repeated.length,2);
  assert.notEqual(repeated[0].segment,repeated[1].segment);
  assert.equal(s.rows.filter(r=>r.t===200&&r.h===500).length,1);
});
test("Round trip and reject invalid profiles",()=>{
  const profile=new E.Profile(),s=new E.Session(profile);
  const hand=t=>({ps:Array.from({length:21},(_,i)=>({x:90+.3*t+i,y:130+i}))});
  for(let t=0;t<=1500;t+=30)s.step(t,{hands:[hand(t)]},300);
  const obj=JSON.parse(JSON.stringify(profile.dump()));
  assert.ok(profile.count>30);
  const restored=E.Profile.restore(obj);
  assert.equal(profile.count,restored.count);
  assert.deepEqual(profile.dump(),restored.dump());
  assert.ok(Object.values(obj.models).every(a=>a.length===6&&a.every(Number.isFinite)));
  assert.throws(()=>E.Profile.restore({...obj,version:0}));
  assert.throws(()=>E.Profile.restore({...obj,models:{palmA200:[1,8,2,2,2,2]}}));
  assert.throws(()=>E.Profile.restore({...obj,models:{palmA200:[1,0,2,2,NaN,2]}}));
  assert.throws(()=>E.Profile.restore({...obj,models:{face:[1,0,2,2,1,2]}}));
});
test("Stable hand IDs under reordering",()=>{
  const slots=new E.Slots();
  const hand=(x,side)=>({ps:[{x,y:280}],side,score:1});
  const a=hand(225,'Left'),b=hand(779,'Right');
  assert.deepEqual(slots.assign([b,a],null,0),[a,b]);
  assert.deepEqual(slots.assign([a,b],null,40),[a,b]);
  assert.deepEqual(slots.assign([b,a],null,80),[a,b]);
  assert.deepEqual(slots.assign([b],null,120),[null,b]);
  const c=hand(635,'Right');
  assert.deepEqual(slots.assign([c],null,180),[null,c]);
});
test("Wrist tracking does not fill missing hands",()=>{
  const s=new E.Session(new E.Profile());
  let f;
  for(let t=0;t<=800;t+=40){
    const body=Array(33).fill(null);
    for(const i of [11,13,15])body[i]={x:100+.5*t+(i-11)*24,y:240};
    f=s.step(t,{body},200);
  }
  assert.equal(f.tracks.length,1);assert.equal(f.main.key,'armA');
  assert.ok(f.main.armUsed);assert.equal(f.future[16],null);
  assert.ok(dist(f.main.pred,f.future[15])<1e-8);
  assert.equal(s.step(840,{},200).tracks.length,0);
});
test("Gaze fit uses five points and one check",()=>{
  const sample=(x,y)=>[.12*(x-.5),.09*(y-.5),0,0,.4,.6];
  const groups=E.eyeTargets.map(([x,y])=>Array.from({length:6},()=>sample(x,y)));
  const fit=E.fitEyes(groups);assert.ok(fit&&fit.check<2);
  assert.ok(dist(fit.apply(sample(.7,.25)),{x:700,y:150})<6);
  assert.equal(E.fitEyes(groups.map(()=>groups[0])),null);
  assert.equal(E.fitEyes([...groups.slice(0,5),groups[2]]),null);
  assert.ok(fit.accepts(sample(.5,.3)));
  assert.equal(fit.accepts([0,0,0,0,.7,.6]),false);
  assert.equal(E.eyes(null),null);
  assert.equal(E.eyes({473:{x:1,y:.3}}),null);
});
test("Reject head movement and horizontal-only gaze",()=>{
  const moving=E.eyeTargets.map(([x,y])=>Array.from({length:6},()=>[.12*(x-.5),.09*(y-.5),0,0,x,.5]));
  const flat=E.eyeTargets.map(([x,y])=>Array.from({length:6},()=>[.12*(x-.5),0,0,0,.5,.5]));
  assert.equal(E.fitEyes(moving),null);assert.equal(E.fitEyes(flat),null);
});
test("Gaze can steer but cannot initiate movement",()=>{
  const a=new Predictor(200);
  for(let t=0;t<500;t+=25){
    const v=a.update(t,{x:200,y:250},{gaze:{x:450,y:140}});
    assert.deepEqual(v.p,v.pred);
    assert.equal(v.gazeUsed,false);
  }
  for(let t=500;t<900;t+=25){
    const q=a.update(t,{x:200+(t-500)*.5,y:250},{gaze:{x:800,y:100}});
    if(t>600){assert.ok(q.gazeUsed);assert.ok(q.pred.y<250);}
  }
  const q=a.update(930,{x:415,y:250},{gaze:{x:100,y:250}});
  assert.equal(q.gazeUsed,false);
});
test("Mirroring, deduplication and person exclusion",()=>{
  const a={label:'cup',box:{originX:120,originY:120,width:120,height:80},score:.8};
  const items=E.objects([a,{...a,label:'person',box:{...a.box,originX:500}},a],{x:0,y:0,w:1000,h:600,mirror:true},1000,600);
  assert.equal(items.length,1);assert.equal(items[0].name,"Cup");assert.ok(dist(items[0],{x:820,y:160})<1e-8);
});
test("Reach guess precedes outcome",()=>{
  const s=new E.Session(new E.Profile()),r=new E.Reach();
  const items=[{x:780,y:290,name:"Cup",r:55},{x:380,y:50,name:"Pen",r:45}];
  let lock;
  for(let t=0;t<=1120;t+=40){
    const f=s.step(t,{pointer:{x:150+.62*t,y:290}},200);
    r.update(f,items);if(r.lock)lock=r.lock;
  }
  assert.ok(lock&&lock.i===0);assert.equal(r.events.length,1);
  assert.equal(r.events[0].t,lock.t);assert.equal(r.events[0].correct,true);
  assert.ok(r.events[0].lead>0);assert.equal(r.events[0].name,"Cup");
});
test("Hand starting inside is not a hit",()=>{
  const s=new E.Session(new E.Profile()),r=new E.Reach();
  const items=[{x:750,y:340,name:"Ball",r:68}];
  for(let t=0;t<=1800;t+=30)r.update(s.step(t,{pointer:{x:750+35*Math.cos(t/45),y:340}},200),items);
  assert.equal(r.events.length,0);assert.equal(r.lock,null);
});
test("Curved motion beats constant velocity on the arc",()=>{
  const pred=new Predictor(200);
  for(let t=0;t<=10000;t+=40)pred.update(t,{x:500+170*Math.cos(t/385),y:300+170*Math.sin(t/385)});
  assert.ok(pred.rows.some(r=>r.method==="arc"));assert.ok(pred.samples.some(r=>r.method==="rhythm"));
  assert.ok(E.average(pred.samples.map(r=>r.error))<E.average(pred.samples.map(r=>r.linear)));
});
test("Mixer updates on outcomes and resets on gaps",()=>{
  const p=new Predictor(300);
  for(let t=0;t<=315;t+=35)p.update(t,{x:110+t*.41,y:195});
  assert.equal(p.mixer.weight,0);assert.ok(p.pending.length);
  const x={...p.pending[0].pred};
  for(let t=350;t<650;t+=35)p.update(t,{x:110+t*.41,y:195});
  assert.deepEqual(p.rows[0].pred,x);assert.ok(p.mixer.weight>0);
  p.breakTrace();assert.equal(p.mixer.weight,0);
});
test("Replay matches original segments",()=>{
  const s=new E.Session(new E.Profile());
  for(const x of [180,480]){
    s.break();
    for(let t=0;t<1200;t+=40)s.step(t,{pointer:{x:x+t*.2,y:210}},200);
  }
  const clips=s.film.entries(s.rows,200);
  assert.ok(clips.length>30);
  assert.ok(clips.every((r,i)=>!i||r.clock>clips[i-1].clock));
  assert.equal(new Set(clips.map(q=>q.segment)).size,2);
  assert.deepEqual(clips.map(q=>q.pred),s.rows.filter(q=>q.h===200).map(q=>q.pred));
  assert.deepEqual(s.film.entries(s.rows,200,1),[]);
});
test("Replay keeps at most eight seconds and no images",()=>{
  const s=new E.Session(new E.Profile());
  for(let t=0;t<22000;t+=15)s.step(t,{pointer:{x:510+300*Math.cos(t/540),y:240+140*Math.sin(t/540)}},200);
  const a=s.film.frames;
  assert.ok(a.length<=340&&a.length>80);assert.ok(a.at(-1).clock-a[0].clock<=8000);
  assert.ok(a.every(q=>!('image' in q)&&!('gaze' in q)&&!('video' in q)));
});
test("Comparison excludes unmatched starts",()=>{
  const make=(key,t,segment,h)=>({key,t,segment,h});
  const rows=E.horizons.map(h=>make('palmA',250,1,h));
  assert.equal(E.matched(rows).length,1);
  rows.pop();rows.push(make('palmB',250,1,500),make('palmA',250,2,500));
  assert.equal(E.matched(rows).length,0);
});
test("Auto requires 20 samples and 75% within tolerance",()=>{
  const rows=Array.from({length:20},(_,i)=>new Map(E.horizons.map(h=>[h,{error:h>300?60:i<15?50:90}])));
  assert.equal(E.advice(rows),300);assert.equal(E.advice(rows.slice(1)),null);
  rows[0].get(300).error=51;assert.equal(E.advice(rows),200);
  assert.equal(E.advice(rows,10),0);
});
test("Locked object survives direction changes",()=>{
  const r=new E.Reach(),s=new E.Session(new E.Profile());
  const items=[{name:"Glass",x:780,y:315,r:45},{name:"Pen",x:200,y:315,r:48}];
  for(let t=0;t<=1250;t+=25){
    const x=t<400?440+t*.5:640-(t-400)*.51;
    r.update(s.step(t,{pointer:{x,y:315}},200),items);
  }
  assert.equal(r.events.length,1);assert.equal(r.events[0].name,"Glass");
  assert.equal(r.events[0].actual,"Pen");assert.equal(r.events[0].correct,false);
});
test("Tracking loss clears target lock",()=>{
  const r=new E.Reach(),s=new E.Session(new E.Profile());
  const items=[{name:"Glass",x:780,y:315,r:45}];
  for(let t=0;t<=450;t+=30)r.update(s.step(t,{pointer:{x:260+.7*t,y:315}},200),items);
  assert.ok(r.lock);r.update(s.step(490,{},200),items);
  r.update(s.step(620,{pointer:{x:780,y:315}},200),items);
  assert.equal(r.events.length,0);assert.equal(r.lock,null);
});
test("Late hits do not score",()=>{
  const g=new Challenge();
  for(const [t,p] of [[0,center],[390,center],[510,{x:610,y:360}],[3700,targets[2]]])g.update({t,p,pred:p});
  assert.equal(g.phase,'home');assert.equal(g.hits.length,0);
});
test("Long session with jumps and jitter",()=>{
  let seed=6849;
  const rnd=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  const s=new E.Session(new E.Profile());
  for(let t=0;t<380000;t+=Math.round(22+rnd()*38)+(rnd()<.012?375:0)){
    const x=500+408*Math.sin(t/415)+rnd()*10,y=280+187*Math.cos(t/244)+rnd()*11;
    const f=s.step(t,{pointer:{x,y}},E.horizons[Math.floor(rnd()*E.horizons.length)]);
    assert.ok(Number.isFinite(f.main.pred.x+f.main.pred.y));
    assert.ok(f.main.pred.x>=0&&f.main.pred.x<=1000&&f.main.pred.y>=0&&f.main.pred.y<=600);
  }
  assert.ok(s.rows.length<=24000&&s.rows.length>15000);
  assert.ok(s.rows.every(r=>Number.isFinite(r.error)&&r.due===r.t+r.h));
});
const A=require('../src/activities.js');
test("Jitter cannot lock targets or start a rhythm",()=>{
  const se=new E.Session(new E.Profile()),g=new Challenge();
  for(let t=0;t<10000;t+=33){
    const tr=se.step(t,{pointer:{x:500+1.6*Math.cos(t/45),y:374+1.3*Math.sin(t/64)}},200).main;
    g.update(tr);assert.equal(tr.period,0);assert.equal(g.pick,-1);assert.ok(!tr.early);
  }
  assert.equal(g.phase,'ready');
});
function prepCase(pan,moveElbow=true){
 const se=new E.Session(new E.Profile()),samples=[];
 for(let t=0;t<925;t+=33){
   const body=Array(33).fill(null),a=Math.max(0,Math.min(190,t-530))*.29;
   const shift=pan?a:0;
   body[11]={x:420+(pan?a:a*.45),y:180};
   body[13]={x:430+(pan||moveElbow?a:0),y:308};
   body[15]={x:500+shift,y:374};
   body[23]={x:378+shift,y:510};body[24]={x:523+shift,y:510};
   samples.push(se.step(t,{body},200).main);
 }
 return samples;
}
test("Arm preparation can precede wrist motion",()=>{
  const xs=prepCase(false),r=xs.find(x=>x.fromArm&&x.early);
  assert.ok(r&&r.pred.x>r.p.x+12);assert.equal(r.p.x,500);
});
test("Shoulder or global pan alone cannot trigger a cue",()=>{
 assert.ok(!prepCase(false,false).some(x=>x.fromArm));
 assert.ok(!prepCase(true).some(x=>x.fromArm));
});
test("Launch cue shortens lock distance without changing scores",()=>{
 const g=new Challenge(),se=new E.Session(new E.Profile());
 let first;
 for(let t=0;t<2100;t+=33){
   const x=t<755?500+Math.max(0,t-510)*.25:561-Math.min(355,(t-755)*.42);
   const v=se.step(t,{pointer:{x,y:374}},200).main;
   g.update(v);if(g.phase==='locked'&&!first)first={pick:g.pick,x};
 }
 assert.equal(first.pick,2);assert.ok(first.x<584);
 const q=g.hits[0];assert.equal(q.hit,0);assert.equal(q.correct,false);assert.equal(q.pick,2);
 assert.equal(q.second,0);assert.ok(q.secondLead>0&&q.secondLead<q.lead);
});
test("Rhythm with variable frame time and stopping",()=>{
 const s=new E.Session(new E.Profile()),period=1270;let last,now;
 for(let t=0,i=0;t<6600;t+=[23,42,45,33][i++%4]){
   now=t;last=s.step(t,{pointer:{x:500+171*Math.cos(t*2*Math.PI/period)+Math.sin(i),y:338+112*Math.sin(t*2*Math.PI/period)}},750).main;
 }
 assert.ok(Math.abs(last.period-period)<=10);
 const score=s.rows.filter(x=>x.h===750&&x.period);assert.ok(score.length>45&&E.average(score.map(r=>r.error))<25);
 for(let j=1;j<=6;j++)last=s.step(now+j*33,{pointer:last.p},750).main;
 assert.equal(last.period,0);assert.equal(last.moving,false);
});
test("Gaps discard rhythm and arm cues",()=>{
 const m=new Predictor(200);let v;
 for(let t=0;t<5400;t+=40)v=m.update(t,{x:500+140*Math.sin(t/172),y:312+145*Math.cos(t/172)});
 assert.ok(v.period);v=m.update(5880,center);
 assert.ok(v.interrupted&&!v.period&&!v.moving&&!v.early);
});
test("No future data after breaking a rhythm",()=>{
 const a=new Predictor(500),b=new Predictor(500);
 for(let t=0;t<=4200;t+=40){
   const p={x:510+90*Math.cos(t/220),y:315+87*Math.sin(t/220)};
   assert.deepEqual(a.update(t,p).pred,b.update(t,p).pred);
 }
 const original={...a.pending.at(-1).pred};
 for(let t=4240;t<4800;t+=40){
   a.update(t,{x:594-.32*(t-4200),y:335});
   b.update(t,{x:594+.32*(t-4200),y:335});
 }
 const one=a.rows.find(x=>x.t===4200),two=b.rows.find(x=>x.t===4200);
 assert.deepEqual(one.pred,original);assert.deepEqual(two.pred,original);assert.notEqual(one.real.x,two.real.x);
});
function stroke(ga,start,x,y,steps=23){
 const sample=(n,k)=>ga.update({t:start+n*33,p:{x:500+k*x,y:374+k*y}});
 for(let n=0;n<14;n++)sample(n,0);
 for(let n=1;n<=steps;n++)sample(14+n,n/steps);
 for(let n=1;n<=12;n++)sample(14+steps+n,1);
}
test("Learn three gestures with scale and speed changes",()=>{
 const book=new A.GestureBook(),ga=new A.GestureGame(book);
 assert.equal(book.begin("Lift"),'');
 for(let i=0;i<3;i++)stroke(ga,2400*i,10+i, -170-i*15);
 assert.ok(!book.training&&book.data.has("Lift"));
 assert.equal(ga.hits.length,0);stroke(ga,7500,1,-257,15);
 assert.equal(ga.hits[0].final,"Lift");assert.equal(ga.hits[0].early,"Lift");assert.ok(ga.hits[0].lead>0);
 book.remove("Lift");stroke(ga,9900,1,-230);assert.equal(ga.hits[1].final,null);
});
test("Reject unclear, short or duplicate gestures and cancel training",()=>{
 const book=new A.GestureBook(),ga=new A.GestureGame(book);
 assert.ok(book.begin('  '));assert.ok(book.begin(" leFT "));assert.equal(book.begin("Try"),'');
 stroke(ga,0,-44,0);assert.equal(book.training.samples.length,0);
 stroke(ga,2200,0,-210);stroke(ga,4400,0,180);
 assert.equal(book.training.samples.length,1);book.cancel();assert.equal(book.data.size,2);
 stroke(ga,6600,0,180);assert.equal(ga.hits[0].final,null);assert.equal(ga.hits[0].early,null);
});
test("Ambiguous beginnings do not force a guess",()=>{
 const book=new A.GestureBook(),p=(x,y)=>({x,y});
 const rightAngle=A.shape([p(0,0),p(160,0),p(160,-160)]);
 book.begin("Corner");for(let i=0;i<3;i++)book.learn(rightAngle);
 assert.equal(book.guess(A.shape([p(0,0),p(100,0)]),true),null);
 assert.equal(book.guess(rightAngle,false),"Corner");
});
test("False starts and gaps do not cost a round",()=>{
 const g=new A.Reaction(()=>.2),at=(t,x=500)=>g.update({t,p:{x,y:374}});
 at(0);at(380);assert.equal(g.phase,'wait');at(400,532);assert.equal(g.falseStarts,1);
 at(500);at(880);at(1640);assert.equal(g.phase,'ready');
 g.update({t:1950,p:center,interrupted:true});assert.equal(g.phase,'home');assert.equal(g.hits.length,0);
});
test("Reaction target is isolated, median uses successful rounds",()=>{
 const g=new A.Reaction(()=>0);
 for(let j=0;j<5;j++){
   const k=j*3000;
   g.update({t:k,p:center});g.update({t:k+370,p:center});g.update({t:k+950,p:center});
   const target=j===0?2:0;
   for(let i=0;i<11;i++){
     const p=M.mix(center,targets[target],i/10);
     g.update({t:k+950+100+j*50+i*35,p,pred:p,v:{x:target===2?.5:-.5,y:0},moving:true});
   }
   assert.equal(g.hits[j].pick,target);assert.equal(g.hits[j].goal,0);
   assert.equal(g.hits[j].response,135+j*50);assert.equal(g.hits[j].success,!!j);
 }
 assert.equal(g.phase,'done');assert.equal(g.median(),'260 ms');
});
test("Elbow at rest and wrist projection",()=>{
 const s=new E.Session(new E.Profile()),body=Array(33).fill(null);
 body[11]={x:345,y:196};body[13]={x:303,y:307};body[15]={x:209,y:282};
 for(let t=0;t<1950;t+=30){
   if(t>600)body[15]={x:209+90*Math.sin((t-600)/400),y:282-108*Math.sin((t-600)/317)};
   const f=s.step(t,{body},750);
   assert.ok(dist(f.future[15],f.main.pred)<1e-6);
   if(t<=600)assert.ok(dist(f.future[13],body[13])<.00001);
   assert.ok(Number.isFinite(f.future[13].x+f.future[13].y));
 }
});
test("Displayed v1.1 delta matches the 84-unit crossing",()=>{
 const g=new Challenge(),m=new Predictor(200);let then=null,now=null;
 for(let t=0;t<1800;t+=30){
   const p={x:500+M.clip((t-540)*.29,0,300),y:374};
   if(!then&&dist(p,center)>=84)then=t;
   g.update(m.update(t,p));if(!now&&g.phase==='locked')now=g.lock;
 }
 assert.equal(g.hits[0].gain,then-now);assert.ok(then>now);
});
console.log(tests+" tests passed.");
