'use strict';
// Paired streams, all inputs generated separately from the predictors.
// Vary motion direction, speed, sample rate, noise and the time of stopping.
const prev=require('./reference_1_2/motion.js'),now=require('../src/motion.js'),assert=require('node:assert/strict');
let seed=58251;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function sequence(i){
 const a=rand()*2*Math.PI,dx=Math.sin(a),dy=Math.cos(a),length=120+rand()*117;
 const start=250+170*rand(),stop=start+240+240*rand(),rate=16+rand()*34,noise=rand()*1.7;
 const points=[];
 for(let t=0;t<stop+1100;t+=rate*(.83+rand()*.34)){
  const s=Math.max(0,Math.min(1,(t-start)/(stop-start)));
  const dev=i%2?Math.sin(s*Math.PI)*28:0;
  points.push({t,x:500+s*length*dx+dy*dev+noise*(2*rand()-1),y:300+s*length*dy-dx*dev+noise*(2*rand()-1)});
 }
 return {points,stop};
}
const data=Array.from({length:240},(_,i)=>sequence(i));
const rows=(M,h,points)=>{
 const predictor=new M.Predictor(h);for(const {t,x,y} of points)predictor.update(t,{x,y});return predictor.rows;
};
const mean=a=>(a.reduce((s,n)=>s+n,0)/a.length/10).toFixed(3);
for(const h of [100,200,300,500,750]){
 const all=[],early=[];
 for(const {points,stop} of data){
  const a=rows(prev,h,points),b=rows(now,h,points);
  assert.deepEqual(a.map(q=>q.t),b.map(q=>q.t));
  for(let k=0;k<a.length;k++){
   const pair=[a[k],b[k]];all.push(pair);
   if(a[k].t>=stop&&a[k].t<stop+120)early.push(pair);
  }
 }
 for(const [name,list] of [["All",all],["0–120 ms after stop",early]]){
  console.log(h,'ms',name,list.length,mean(list.map(q=>q[0].error)),'→',mean(list.map(q=>q[1].error)),'%',list.filter(q=>q[1].method==="stop").length,"braking");
 }
}
