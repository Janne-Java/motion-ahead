'use strict';
// Hand-only trajectories. Fixed seed for reproduction. Both methods always see the same points.
const M=require('../src/motion.js'),V=require('./reference_1_1/motion.js');
const assert=require('node:assert/strict');
let seed=20261220;
function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
const between=(a,b)=>a+(b-a)*random();
function sample(i){
 const goal=i%3,offset={x:between(-20,20),y:between(-20,20)},dur=between(400,1050);
 const start={x:500+offset.x,y:374+offset.y},stop=M.targets[goal];
 const dx=stop.x-start.x,dy=stop.y-start.y,len=Math.hypot(dx,dy);
 const deviation=between(-64,64),dt=between(17,92),noise=between(.2,4.4);
 const path=[];let t=0;
 while(t<2100){
    const u=M.clip((t-690)/dur,0,1),k=u*u*(3-2*u),w=deviation*Math.sin(k*Math.PI);
    const p={x:start.x+dx*k-dy*w/len+between(-noise,noise),y:start.y+dy*k+dx*w/len+between(-noise,noise)};
    path.push({t,p});t+=dt*between(.7,1.3);
 }
 return path;
}
function play(system,points){
 const pred=new system.Predictor(200),g=new system.Challenge();
 for(const {t,p} of points){
   g.update(pred.update(t,p));if(g.hits.length)return g.hits[0];
 }
}
const data=Array.from({length:360},(_,i)=>{
 const seq=sample(i);
 return [play(V,seq),play(M,seq)];
});
const paired=data.filter(([a,b])=>a&&b);
const gains=paired.map(([a,b])=>b.lead-a.lead).sort((a,b)=>a-b);
for(const [a,b] of paired)assert.ok(b.gain!=null&&Math.abs((b.lead-a.lead)-b.gain)<.00001);
const right=list=>list.filter(q=>q?.correct).length;
for(const i of [0,1]){
 const qs=data.map(row=>row[i]).filter(Boolean);
 console.log(i?'2.2.0':'1.1',"checked",qs.length,"correct",right(qs),"second or first guess",qs.filter(q=>(q.second??q.pick)===q.hit).length);
}
const half=Math.floor(gains.length/2);
console.log("Pairs",paired.length,"earlier",gains.filter(q=>q>0).length,"same",gains.filter(q=>q===0).length,
 "later",gains.filter(q=>q<0).length,"median",Math.round((gains[half]+gains[Math.ceil(gains.length/2)-1])/2),'ms');
