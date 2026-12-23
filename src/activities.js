'use strict';
// Each activity consumes tracking samples in order. Never pass the lit goal to FirstMove.
const Activities=(()=>{
 const M=typeof Motion==='undefined'?require('./motion.js'):Motion;
 const {targets,dist,mix,center,clip}=M;
 class Reaction {
   constructor(random=Math.random){
     this.random=random;this.reactive=true;this.hits=[];this.falseStarts=0;this.resetRound();
   }
   resetRound(msg=''){
     this.phase=this.hits.length>=5?'done':'home';this.since=null;this.pick=-1;this.goal=-1;
     this.response=null;this.note=msg;this.first=new M.FirstMove();this.lock=null;
   }
   update(s,gaze=null){
     if(this.phase==='done')return;
     if(s.interrupted)this.resetRound();
     const {p,t}=s,d=dist(p,center);
     if(this.phase==='home'){
       if(d>47){this.since=null;return;}
       if(this.since===null||dist(this.rest,p)>16){this.since=t;this.rest={...p};return;}
       if(t-this.since>=360){
         this.phase='wait';this.rest={...p};this.when=t+550+700*this.random();this.note='';
       }
       return;
     }
     if(this.phase==='wait'){
       if(d>47||dist(this.rest,p)>22){
         this.falseStarts++;this.resetRound("False start! Return to Start and wait for green.");return;
       }
       if(t>=this.when){
         this.phase='ready';this.origin={...p};this.cue=t;this.goal=Math.floor(this.random()*3);
       }
       return;
     }
     if(t-this.cue>Math.max(4000,(s.h||0)+1000)){this.resetRound("Time’s up. Try again.");return;}
     if(this.response===null&&dist(this.origin,p)>=18)this.response=t-this.cue;
     const hit=targets.findIndex(q=>dist(p,q)<=M.radius);
     if(hit>=0){
       this.hits.push({goal:this.goal,hit,pick:this.pick,correct:this.pick===hit,success:hit===this.goal,
         response:this.response,travel:t-this.cue,lead:this.lock==null?null:t-this.lock,source:this.first.result?.source||''});
       this.resetRound();return;
     }
     const guess=this.first.step(s,gaze,this.origin);
     if(guess&&this.lock===null){this.pick=guess.pick;this.lock=t;this.phase='locked';}
   }
   median(){
     const xs=this.hits.filter(q=>q.success).map(q=>q.response).sort((a,b)=>a-b);
     return xs.length?Math.round((xs[Math.floor(xs.length/2)]+xs[Math.floor((xs.length-1)/2)])/2)+' ms':'–';
   }
 }
 // Equidistant arc-length samples. Translation, size and speed are free, orientation matters.
 function shape(points){
   if(points.length<2)return null;
   const arc=[0];
   for(let i=1;i<points.length;i++)arc.push(arc.at(-1)+dist(points[i-1],points[i]));
   const len=arc.at(-1);
   if(len<1)return null;
   const a=[];let j=1;
   for(let k=0;k<=24;k++){
     const l=len*k/24;
     while(j<arc.length-1&&arc[j]<l)j++;
     const q=mix(points[j-1],points[j],clip((l-arc[j-1])/Math.max(.0001,arc[j]-arc[j-1]),0,1));
     a.push({x:(q.x-points[0].x)/len,y:(q.y-points[0].y)/len});
   }
   return {a,len};
 }
 function loss(query,model,f){
   let sum=0;
   for(let i=1;i<=24;i++){
     const j=Math.min(23,Math.floor(f*i)),p=mix(model.a[j],model.a[j+1],f*i-j);
     sum+=dist(query.a[i],{x:p.x/f,y:p.y/f});
   }
   return sum/24;
 }
 class GestureBook {
   constructor(){
     this.data=new Map();this.training=null;this.changed=0;
     for(const [name,x] of [["Left",-270],["Right",270]])this.data.set(name,[shape([{x:0,y:0},{x,y:0}])]);
   }
   begin(value){
     const name=value.trim().replace(/\s+/gu,' ').slice(0,22);
     if(!name)return "Name the gesture first.";
     if(this.data.size>=5)return "Remove a custom gesture first.";
     if([...this.data.keys()].some(n=>n.toLowerCase()===name.toLowerCase()))return "That name is taken. Choose another.";
     this.training={name,samples:[]};this.changed++;return '';
   }
   cancel(){this.training=null;this.changed++;}
   remove(name){if(this.data.get(name)?.length===3){this.data.delete(name);this.changed++;}}
   learn(q){
     const {name,samples}=this.training;
     if(samples.length&&samples.every(v=>loss(q,v,1)>.215))return "That motion was different. Repeat the same shape and direction.";
     samples.push(q);this.changed++;
     if(samples.length<3)return "Sample "+samples.length+" / 3 recorded. Return to Start.";
     this.data.set(name,samples);this.cancel();return "Gesture “"+name+"” learned! Try it now.";
   }
   guess(q,partial){
     if(!q)return null;
     const choices=[];
     for(const [name,set] of this.data){
       let best=Infinity;
       for(const example of set){
         for(let j=partial?4:20;j<=20;j++){
           const f=j/20,ratio=q.len/(f*example.len);
           if(partial&&(ratio<.33||ratio>3))continue;
           best=Math.min(best,loss(q,example,f)+Math.max(0,Math.abs(Math.log(ratio))-.55)*.046);
         }
       }
       choices.push({name,best});
     }
     choices.sort((a,b)=>a.best-b.best);
     const [a,b]=choices;
     if(a.best>(partial?.117:.158)||b.best-a.best<(partial?.056:.032))return null;
     return a.name;
   }
 }
 class GestureGame {
   constructor(book){this.gesture=true;this.book=book;this.hits=[];this.note='';this.previous=[];this.resetRound();}
   resetRound(){
     this.phase='home';this.since=null;this.path=[];this.pick=-1;this.early=null;this.candidate=null;
   }
   update(s){
     if(s.interrupted)this.resetRound();
     const {p,t}=s,d=dist(p,center);
     if(this.phase==='home'){
       if(d>47){this.since=null;return;}
       if(this.since===null||dist(p,this.origin)>19){this.since=t;this.origin={...p};}
       if(t-this.since>=360){this.phase='ready';this.origin={...p};this.note='';this.previous=[];}
       return;
     }
     if(this.phase==='ready'){
       if(dist(p,this.origin)<23)return;
       this.phase='drawing';this.path=[this.origin];this.start=t;this.check=-Infinity;
       this.still=t;this.endPoint=p;
     }
     if(dist(p,this.endPoint)>12){this.still=t;this.endPoint=p;}
     if(dist(p,this.path.at(-1))>=6){
       this.path.push({...p});
       if(!this.early&&!this.book.training&&t-this.start>=65&&t-this.check>=32){
         this.check=t;
         const q=shape(this.path),name=q?.len>=67?this.book.guess(q,true):null;
         if(name&&name===this.candidate){this.early=name;this.at=t;}
         this.candidate=name;
       }
     }
     if(t-this.still>=320||t-this.start>=Math.max(3050,(s.h||0)+1000))this.end();
   }
   end(){
     if(this.phase!=='drawing')return;
     const q=shape(this.path);
     if(!q||q.len<95||!this.path.some(p=>dist(p,this.origin)>=60))this.note="Motion too short. Try a bigger gesture.";
     else if(this.book.training)this.note=this.book.learn(q);
     else{
       const final=this.book.guess(q,false);
       // Exclude the end-of-gesture dwell time from the reported lead.
       const early=this.early&&this.at<this.still?this.early:null;
       this.hits.push({early,final,lead:early?this.still-this.at:null});
       if(this.hits.length>500)this.hits.shift();
       this.note=final?"Recognized “"+final+'”.':"Gesture not recognized. Try again.";
     }
     this.previous=this.path;this.resetRound();
   }
 }
 return {Reaction,GestureGame,GestureBook,shape};
})();
if(typeof module!=='undefined')module.exports=Activities;
