'use strict';
// Matched-start tests. No camera, no lookahead, no persistent training.
const E=require('../src/engine.js'),assert=require('node:assert/strict');
const run=(fn,end,from)=>{
 const s=new E.Session(new E.Profile());
 for(let t=0,i=0;t<=end;t+=[23,46,19,32,28,40,33,39,48][i++%9]){
   s.step(t,{pointer:fn(t)},5000);
 }
 const rows=E.matched(s.rows).filter(g=>g.get(5000).t>=from);
 assert.ok(rows.length>=15);
 return {from,end,n:rows.length,values:[1000,3000,5000].map(h=>{
   const series=rows.map(g=>g.get(h));
   assert.ok(series.every(r=>r.due-r.t===h&&Number.isFinite(r.error)));
   const avg=k=>+(E.average(series.map(r=>r[k]))/10).toFixed(2);
   return {h,error:avg('error'),still:avg('still'),linear:avg('linear'),within5:series.filter(r=>r.error<=50).length};
 })};
};
let seed=2110;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
// Predetermine targets. Only the current observation is passed to the predictor.
const goals=Array.from({length:50},()=>({x:120+760*rand(),y:100+400*rand()}));
function abrupt(t){
 const j=Math.floor(t/975),u=Math.min(1,(t%975)/720),w=u*u*(3-2*u);
 return {x:goals[j].x*(1-w)+goals[j+1].x*w,y:goals[j].y*(1-w)+goals[j+1].y*w};
}
function orbit(t,uneven=false){
 const u=2*Math.PI*t/2173+(uneven?.29*Math.sin(t/1380):0);
 return {x:500+166*Math.cos(u)+(uneven?6*(rand()-.5):0),y:300+112*Math.sin(u)+(uneven?6*(rand()-.5):0)};
}
const results=[
 {label:"Straight line",...run(t=>({x:82+.092*t,y:116+.031*t}),9000,0)},
 {label:"Steady orbit",...run(t=>orbit(t),35000,0)},
 {label:"Steady orbit after two cycles",...run(t=>orbit(t),35000,4500)},
 {label:"Variable orbit with noise",...run(t=>orbit(t,true),35000,0)},
 {label:"Changing targets and stops",...run(abrupt,35000,0)}
];
console.log(JSON.stringify(results,null,2));
