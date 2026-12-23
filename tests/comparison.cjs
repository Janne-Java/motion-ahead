'use strict';
// Compare matching forecasts. Only load a trusted reference source.
const V1=process.argv[2]?require(require('node:path').resolve(process.argv[2])):require('./reference_1_1/motion.js');
const V2=require('../src/motion.js');
console.log("Mean error as a percentage of view width for 100, 200, 300 and 500 ms. The current 750 ms result is separate.");
const paths={
  "Straight line":t=>[120+t*.14,300],
  "Circle":t=>[500+202*Math.cos(t/344),300+202*Math.sin(t/344)],
  "Figure eight":t=>[500+310*Math.sin(t/502),300+190*Math.sin(t/251)],
  "Swing":t=>[500+340*Math.cos(t/510),300],
  "Stops":t=>[500+280*Math.sin(Math.floor(t/1500)*Math.PI+Math.min(1,(t%1500)/875)*Math.PI),290],
  "Sharp turn":t=>[170+Math.abs(t%1320-660),320],
  "Repeated tilted arc":t=>[500+250*Math.sin(t/288),280+132*Math.cos(t/460)],
};
for(const [name,path] of Object.entries(paths)){
 const test=(M,h)=>{const a=new M.Predictor(h);let i=0;
 for(let t=0;t<=(name==="Straight line"?5000:15000);t+=[34,33,45,36,39,30][i++%6]){
  const [x,y]=path(t);a.update(t,{x,y});
 }

 return a.rows;};
 const runs=[100,200,300,500].map(h=>{
   const newer=new Map(test(V2,h).map(q=>[q.t,q]));
   const matched=test(V1,h).filter(q=>newer.has(q.t));
   const mean=a=>(a.reduce((s,q)=>s+q.error,0)/a.length/10).toFixed(2);
   return mean(matched)+' → '+mean(matched.map(q=>newer.get(q.t)))+' ('+matched.length+')';
 });
 const far=test(V2,750);
 console.log(name,runs.join(' | '),'| 750 ms',(far.reduce((s,q)=>s+q.error,0)/far.length/10).toFixed(2));
}
