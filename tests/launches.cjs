'use strict';
// A synthetic stress test. Same input streams for both versions, no webcam needed.
// Poses deliberately include elbow and shoulder lead. Feints always start in the wrong direction.
const path=require('node:path');
const old=process.argv[2]||path.resolve(__dirname,'reference_1_1'),nw=process.argv[3]||path.resolve(__dirname,'../src');
function dataset(dir){
 const E=require(path.resolve(dir,'engine.js')),M=require(path.resolve(dir,'motion.js'));
 function round(i,pose,feint=false){
   const session=new E.Session(new E.Profile()),g=new M.Challenge();
   const goal=M.targets[i%3],dur=[390,510,640,760,840,1000][Math.floor(i/3)%6];
   const start=M.center,dt=[20,33,42,55,66,80][Math.floor(i/18)%6];
   const delta=(to,s)=>({x:start.x+(to.x-start.x)*s,y:start.y+(to.y-start.y)*s});
   const smooth=f=>f**3*(10+f*(-15+6*f));
   const phase=t=>smooth(M.clip((t-660)/dur,0,1));
   let guess=null,lock=null,first=null;
   for(let t=0;t<2700;t+=dt){
     const decoy=M.targets[(i+1)%3];
     const noise=(j)=>({x:1.04*Math.sin(t*.04+i+j),y:.82*Math.cos(t*.068+3*i+j)});
     const pos=(k,pre,tag)=>{const u=phase(t+pre),wrong=delta(decoy,u*k),right=delta(goal,u*k),a=M.mix(wrong,right,feint?smooth(M.clip((u-.15)/.48,0,1)):1),e=noise(tag);return {x:a.x+e.x,y:a.y+e.y};};
     const p=pos(1,0,0);let body=null;
     if(pose){
       body=Array(33).fill(null);const elbow=pos(.64,115,2),shoulder=pos(.25,135,1);
       body[11]={x:shoulder.x-65,y:shoulder.y-146};body[13]={x:elbow.x-43,y:elbow.y-25};
       body[15]=p;body[23]={x:385,y:510};body[24]={x:535,y:510};
     }
     const f=session.step(t,pose?{body}:{pointer:p},200);
     if(!f.main)continue;
     if(f.main.moving&&first===null&&t>=500)first=t-660;
     g.update(f.main);
     if(g.phase==='locked'&&lock===null){lock=t-660;guess=g.pick;}
     if(g.hits.length)break;
   }
   const q=g.hits[0];
   return {first,lock,guess,lead:q?.lead,second:q?.second!=null,check:q?.second!=null?q.second===q.hit:q?.correct,correct:q?.correct,ok:!!q};
 }
 return {round};
}
const a=dataset(old),b=dataset(nw);
function median(ls){let x=ls.sort((a,b)=>a-b);return (x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2;}
for(const pose of [false,true])for(const fake of [false,true]){
 let rows=Array.from({length:108},(_,i)=>[a.round(i,pose,fake),b.round(i,pose,fake)]);
 console.log(pose?"arm":"track",fake?"fake-out":"linear");
 for(const k of [0,1]){
  const list=rows.map(q=>q[k]).filter(q=>q.ok);
  console.log(k?'2.2.0':'1.1',"completed",list.length,"correct",list.filter(q=>q.correct).length,"second",list.filter(q=>q.second).length,"together",list.filter(q=>q.check).length,"start",median(list.map(q=>q.first)),"lock",median(list.map(q=>q.lock)),"early",median(list.map(q=>q.lead)));
 }
 const pairs=rows.filter(q=>q.every(r=>r.ok));
 console.log("Earlier",pairs.filter(([a,b])=>b.lock<a.lock).length,"same",pairs.filter(([a,b])=>b.lock===a.lock).length,"median",median(pairs.map(([a,b])=>a.lock-b.lock)));
}
