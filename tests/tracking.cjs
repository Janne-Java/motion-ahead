'use strict';
const O=require('../src/objects.js'),E=require('../src/engine.js'),M=require('../src/motion.js'),assert=require('node:assert/strict');
let count=0;
const test=(title,run)=>{run();console.log('OK '+(++count)+'  '+title);};
const r={x:0,y:0,w:1000,h:600,mirror:false};
const cup=(x=200,y=200,score=.83)=>({label:'cup',name:"Cup",kind:'model',x,y,w:96,h:103,r:40,score});
const tile=(x=0,y=0,scale=1,light=0,mirror=false)=>{
 const p=new Uint8ClampedArray(160*96*4);
 for(let j=0;j<96;j++)for(let i=0;i<160;i++){
  const u=((i+.5)*O.K-x)/scale,v=((j+.5)*O.K-y)/scale;
  const on=x>0&&u>=0&&u<200&&v>=0&&v<175;
  const color=on?(u<80?[33,177,200]:v<70?[208,40,41]:[235,198,70]):[22,33,66];
  p.set([...color.map(c=>c+light),255],4*(160*j+(mirror?159-i:i)));
 }
 return {r:{...r,mirror},p};
};
const box={x:400,y:287.5,w:200,h:175},blank=tile(),pattern=tile(300,200);
const trained=O.describe(pattern,box,"Pattern");
test("79 classes exclude unknowns and people",()=>{
 const one=label=>({box:{originX:15,originY:30,width:130,height:155},score:.6,label});
 assert.equal(Object.keys(E.labels).length,79);
 assert.equal(E.labels.car,"Car");assert.equal(E.labels.sandwich,"Sandwich");
 for(const label of Object.keys(E.labels))assert.equal(E.objects([one(label)],r,500,300)[0]?.name,E.labels[label]);
 assert.equal(E.objects([one('person'),one('undefined'),one('__proto__')],r,500,300).length,0);
});
test("Unconfirmed weak match disappears",()=>{
 const s=new O.Scene();s.merge([cup(150,200,.4)],0);assert.equal(s.list().length,0);
 s.merge([],310);assert.equal(s.tracks.length,0);
 s.merge([cup(155,205,.36)],620);s.merge([cup(160,205,.49)],930);assert.equal(s.list().length,1);
});
test("Two cups retain their names and IDs when order changes",()=>{
 const s=new O.Scene();s.merge([cup(),cup(760)],0);const a=s.list();
 s.merge([cup(650),cup(280)],340);const b=s.list();
 assert.deepEqual(b.map(q=>q.uid),a.map(q=>q.uid));assert.deepEqual(b.map(q=>q.name),["Cup","Cup 2"]);assert.ok(b[0].x>270);
});
test("Occlusion, return, exit and new ID",()=>{
 const s=new O.Scene();s.merge([cup()],0);const id=s.list()[0].uid;s.merge([],350);assert.ok(s.list()[0].lost);
 s.merge([cup(210)],710);assert.equal(s.list()[0].uid,id);assert.ok(!s.list()[0].lost);
 s.merge([],1060);s.merge([],1410);s.merge([],1760);assert.equal(s.list().length,0);
 s.merge([cup()],2100);assert.notEqual(s.list()[0].uid,id);
});
test("Old frames cannot replace new. Long occlusion clears tracking",()=>{
 const s=new O.Scene();s.merge([cup()],2310);assert.equal(s.merge([],0,true),false);
 assert.equal(s.list().length,1);s.merge([],4600);assert.equal(s.list().length,0);
});
test("No duplicate targets. Hidden targets stay hidden",()=>{
 const s=new O.Scene();s.merge([cup(),cup(206)],0);assert.equal(s.list().length,1);
 assert.equal(s.list([{name:"Custom",x:200,y:200,r:50}]).length,1);
 s.find(s.list()[0].uid).hidden=true;s.merge([cup()],320);assert.equal(s.list().length,0);
});
test("Twelve distinct targets with unique names",()=>{
 const s=new O.Scene();s.merge(Array.from({length:18},(_,i)=>cup(90+i%6*160,70+165*Math.floor(i/6))),0);
 assert.equal(s.list().length,12);assert.equal(new Set(s.list().map(q=>q.name)).size,12);
});
test("Lock follows the object, not its index",()=>{
 const reach=new E.Reach(),a={...cup(),uid:12},b={...cup(620),uid:13};
 reach.lock={i:1,anchor:{...b}};reach.candidate=1;reach.rank=[{i:1,score:62}];reach.remap([a,b],[b]);
 assert.equal(reach.lock.i,0);assert.equal(reach.candidate,0);assert.equal(reach.rank[0].i,0);
 reach.remap([b],[{...b,x:820}]);assert.equal(reach.lock,null);
});
test("Occlusion cannot produce hits",()=>{
 const reach=new E.Reach(),a={...cup(),uid:7};
 reach.lock={i:0,anchor:{...a},hand:0,t:230};reach.remap([a],[{...a,lost:true}]);
 assert.equal(reach.lock,null);assert.equal(reach.events.length,0);
});
test("Background changes must be stable, hand and light filtered",()=>{
 const s=new O.Scene();const det=O.compare(blank,pattern).found;
 assert.equal(det.length,1);s.merge(det,0);s.merge(det,130);
 assert.equal(s.list().length,0);s.merge(det,370);assert.equal(s.list()[0].kind,'change');
 assert.equal(O.compare(blank,pattern,[{x:390,y:200}]).found.length,0);
 assert.ok(O.compare(blank,tile(0,0,1,92)).unstable);
 assert.equal(O.compare(blank,tile(0,0,1,10)).found.length,0);
});
test("Custom pattern matches translation, scale and mirroring",()=>{
 for(const z of [.82,1,1.2,1.46])for(const flip of [true,false]){
  const o=O.locate(tile(550,250,z,9,flip),trained);
  assert.ok(o);assert.ok(M.dist(o,{x:flip?450-100*z:550+100*z,y:250+87.5*z})<25,JSON.stringify(o));
 }
 assert.equal(O.locate(blank,trained),null);
});
test("Custom label takes priority",()=>{
 const s=new O.Scene();s.merge([cup(400,288)],0);
 s.merge([O.locate(pattern,trained),cup(400,288),...O.compare(blank,pattern).found],310);
 assert.deepEqual(s.list().map(q=>q.name),["Pattern"]);
});
test("Reject small, plain or out-of-frame selections",()=>{
 assert.throws(()=>O.describe(pattern,{...box,w:21},"Small"));
 assert.throws(()=>O.describe(pattern,{...box,x:-10},"Outside"));
 assert.throws(()=>O.describe(blank,box,"Empty"));
});
test("Validate entire collections before use",()=>{
 const lib={type:"MotionAhead-objects",version:1,list:[trained]};
 assert.deepEqual(O.readLibrary(lib),[trained]);
 for(const list of [[],[trained,trained],[{...trained,a:[NaN]}],[{...trained,h:-1}],[{...trained,a:Array(300).fill(256)}],Array(9).fill(trained)])assert.throws(()=>O.readLibrary({...lib,list}));
});
test("Auto needs 20 common starts and at least 75% within tolerance",()=>{
 const g=Array.from({length:20},(_,i)=>new Map(E.horizons.map(h=>[h,{error:h>300?60:i<15?50:65}])));
 assert.equal(E.advice(g.slice(1)),null);assert.equal(E.advice(g),300);g[0].get(300).error=51;assert.equal(E.advice(g),200);
});
test("Sudden stops shorten the forecast. Gaps clear velocity",()=>{
 const m=new M.Predictor(300);let q;
 for(let t=0;t<=360;t+=20)q=m.update(t,{x:120+.7*Math.min(t,300),y:300});
 assert.equal(q.method,"stop");assert.ok(M.dist(q.p,q.pred)<12);
 q=m.update(1040,{x:340,y:230});assert.equal(q.interrupted,true);assert.ok(!q.moving);
});
test("Displacement and object forecast direction",()=>{
 for(const dir of [1,-1]){
   const f=new O.Flow(),q={...box,r:80,uid:7};
   for(let j=0;j<=10;j++)f.step(tile(300+dir*j*12.5,200),40*j,[q]);
   assert.ok(Math.abs(q.x-(400+dir*125))<15,JSON.stringify(q));
   const end=O.future(q,200);assert.ok(end&&Math.abs(end.x-(400+dir*187.5))<22,JSON.stringify(end));
   assert.ok(Math.abs(end.y-287.5)<14);
   const still=tile(300+dir*125,200);
   for(let j=11;j<=17;j++)f.step(still,j*40,[q]);
   assert.equal(O.future(q,200),null);
 }
});
test("No forecast for plain backgrounds or lost motion",()=>{
 const f=new O.Flow(),q={...box,r:80,uid:4};
 for(let j=0;j<20;j++)f.step(blank,j*30,[q]);
 assert.equal(O.future(q,750),null);assert.equal(q.x,400);assert.equal(q.y,287.5);
 assert.equal(O.future({...q,lost:true,drift:{x:.8,y:.3}},100),null);
});
test("Still frame accepts one change, live tracking waits",()=>{
 const d=O.compare(blank,pattern).found,s=new O.Scene(),live=new O.Scene();
 s.merge(d,100,true);live.merge(d,100);
 assert.equal(s.list().length,1);assert.equal(s.list()[0].kind,'change');assert.equal(live.list().length,0);
});
test("Return 12% larger with the same name",()=>{
 for(const flip of [true,false])for(const x of [150,304,580]){
  const item=O.locate(tile(x,250,1.12,-6,flip),trained);
  assert.equal(item?.name,"Pattern");assert.ok(M.dist(item,{x:flip?888-x:x+112,y:348})<25);
 }
});
test("Equal colors in another order do not match",()=>{
 const diff=tile(300,200);
 for(let y=32;y<60;y++)for(let x=48;x<80;x++){
  const src=4*(160*(91-y)+127-x);
  diff.p.set(pattern.p.subarray(src,src+4),4*(160*y+x));
 }
 assert.equal(O.locate(diff,trained),null);
});
console.log("DONE "+count+" tests");
