'use strict';
// All positions outside the sampler are in the same 1000 x 600 plane as the hands.
const Objects=(()=>{
 const M=typeof Motion==='undefined'?require('./motion.js'):Motion;
 const {dist,clip,mix}=M;
 const W=160,H=96,K=1000/W,MAX=12,GRID=10;
 const flatName=v=>String(v||'').trim().replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/gu,' ').slice(0,24);
 const same=(a,b)=>a.toLocaleLowerCase("en")===b.toLocaleLowerCase("en");
 const closest=(v,n)=>clip(Math.round(v),0,n-1);
 function overlap(a,b){
   const dx=Math.max(0,Math.min(a.x+a.w/2,b.x+b.w/2)-Math.max(a.x-a.w/2,b.x-b.w/2));
   const dy=Math.max(0,Math.min(a.y+a.h/2,b.y+b.h/2)-Math.max(a.y-a.h/2,b.y-b.h/2));
   const area=dx*dy;
   return area/Math.max(1,a.w*a.h+b.w*b.h-area);
 }
 function near(a,b){
   return dist(a,b)<.78*(a.r+b.r)||a.w&&b.w&&overlap(a,b)>.36;
 }
 function snapshot(image,r){
   const c=document.createElement('canvas');c.width=W;c.height=H;
   const g=c.getContext('2d',{alpha:false,willReadFrequently:true});
   if(r.mirror){g.translate(W,0);g.scale(-1,1);}
   g.drawImage(image,r.x/K,r.y/K,r.w/K,r.h/K);
   const p=g.getImageData(0,0,W,H).data;c.width=c.height=1;
   return {p,r:{...r}};
 }
 // A template holds only a 10 by 10 color mosaic, size and orientation.
 function describe(s,box,name){
   if(!flatName(name))throw Error("Name the object.");
   const {w,h,x,y}=box,r=s.r;
   if(![x,y,w,h].every(Number.isFinite)||w<58||h<58||w>610||h>510)throw Error("Make the selection at least 58 pixels on each side.");
   if(x-w/2<r.x-1||x+w/2>r.x+r.w+1||y-h/2<r.y-1||y+h/2>r.y+r.h+1)throw Error("Keep the selection inside the camera frame.");
   const a=[];let min=255,max=0;const lo=[255,255,255],hi=[0,0,0];
   for(let j=0;j<GRID;j++)for(let i=0;i<GRID;i++){
     const px=closest((x+w*((i+.5)/GRID-.5))/K-.5,W),py=closest((y+h*((j+.5)/GRID-.5))/K-.5,H);
     const k=(py*W+px)*4,red=s.p[k],green=s.p[k+1],blue=s.p[k+2];
     const l=(red+2*green+blue)/4;
     min=Math.min(min,l);max=Math.max(max,l);for(let c=0;c<3;c++){lo[c]=Math.min(lo[c],s.p[k+c]);hi[c]=Math.max(hi[c],s.p[k+c]);}
     a.push(red,green,blue);
   }
   if(max-min<32&&hi.every((n,i)=>n-lo[i]<50))throw Error("The selection looks too uniform. Include an edge or a distinctive feature.");
   return {name:flatName(name),w:Math.round(w),h:Math.round(h),mirror:!!r.mirror,a};
 }
 function readLibrary(o){
   const fail=()=>{throw Error("Choose a collection exported by Motion Ahead. Existing objects are unchanged.");};
   if(!["MotionAhead-objects","Tulevaisuuskamera-objects"].includes(o?.type)||o.version!==1||!Array.isArray(o.list)||!o.list.length||o.list.length>8)fail();
   const out=[];
   for(const v of o.list){
     if(!v||typeof v.name!=='string'||!flatName(v.name)||out.some(q=>same(q.name,flatName(v.name)))||
        typeof v.mirror!=='boolean'||!Number.isInteger(v.w)||!Number.isInteger(v.h)||v.w<58||v.w>610||v.h<58||v.h>510||
        !Array.isArray(v.a)||v.a.length!==300||!v.a.every(n=>Number.isInteger(n)&&n>=0&&n<=255))fail();
     out.push({name:flatName(v.name),w:v.w,h:v.h,mirror:v.mirror,a:v.a.slice()});
   }
   return out;
 }
 const quick=[11,14,18,41,44,48,81,84,88],full=Array.from({length:100},(_,i)=>i);
 // Multiscale coarse-to-fine matching. Compare channel residuals, not just average color.
 function locate(s,v){
   const a=v.a,p=s.p,flip=!!s.r.mirror!==v.mirror;
   const rx=s.r.x/K,ry=s.r.y/K,rw=s.r.w/K,rh=s.r.h/K;
   const top=[];
   function kernel(w,h){
     const idx=[];
     for(let j=0;j<10;j++)for(let i=0;i<10;i++){
       const ox=Math.round(w*(flip?.95-i*.1:i*.1+.05)-.5),oy=Math.round(h*(j*.1+.05)-.5);
       idx.push(4*(oy*W+ox));
     }
     return idx;
   }
   function cost(x,y,idx,list,limit){
     let sum=0,raw=0,bad=0;
     const origin=4*(y*W+x),budget=limit*list.length*3;
     for(const i of list){
       const k=origin+idx[i],j=i*3;
       const dr=a[j]-p[k],dg=a[j+1]-p[k+1],db=a[j+2]-p[k+2];
       const e=Math.abs(dr)+Math.abs(dg)+Math.abs(db)+.65*(Math.abs(dr-dg)+Math.abs(db-dg));
       // Strong edges move across sample boundaries as the scale changes.
       // Count these outliers separately and retain a bound on the untrimmed error.
       raw+=e;
       if(list===full&&e>250){sum+=250;if(++bad>24)return Infinity;}
       else sum+=e;
       if(sum>budget||raw>13500)return Infinity;
     }
     return sum/(list.length*3);
   }
   for(const scale of [.68,.80,.90,1,1.10,1.20,1.32,1.46]){
     const w=Math.round(scale*v.w/K),h=Math.round(scale*v.h/K),idx=kernel(w,h);
     const stride=Math.max(2,Math.min(4,Math.round(Math.min(w,h)*.12)));
     for(let y=Math.ceil(ry);y<=ry+rh-h;y+=stride)for(let x=Math.ceil(rx);x<=rx+rw-w;x+=stride){
       const value=cost(x,y,idx,quick,top.length===14?top[13].value:60);
       if(value===Infinity||top.length===14&&value>=top[13].value)continue;
       top.push({x,y,w,h,value,stride,scale});top.sort((a,b)=>a.value-b.value);if(top.length>14)top.pop();
     }
   }
   let best=27,match=null;
   for(const c of top)for(const d of [0,-.03,.03,-.06,.06]){
     const w=Math.round(v.w*(c.scale+d)/K),h=Math.round(v.h*(c.scale+d)/K);
     const idx=kernel(w,h),step=Math.ceil(c.stride/2)+1;
     const xx=c.x+Math.round((c.w-w)/2),yy=c.y+Math.round((c.h-h)/2);
     for(let y=yy-step;y<=yy+step;y++)for(let x=xx-step;x<=xx+step;x++){
       if(x<rx||y<ry||x+w>rx+rw||y+h>ry+rh)continue;
       const value=cost(x,y,idx,full,best)+Math.abs(1-c.scale-d)*5;
       if(value<best){
         best=value;match={x:(x+w/2)*K,y:(y+h/2)*K,w:w*K,h:h*K,r:clip(Math.min(w,h)*K*.45,30,82),
           kind:'learned',label:'own/'+v.name,name:v.name,score:1-best/90};
       }
     }
   }
   return match;
 }
 // A reference is optional. Reject scene-wide motion, isolated noise and areas occupied by hands.
 function compare(bg,s,hands=[]){
   if(!bg||!s)return {found:[],unstable:false};
   const p=s.p,q=bg.p,mask=new Uint8Array(W*H),r=s.r;
   if(bg.r.mirror!==r.mirror||Math.abs(r.w-bg.r.w)>3||Math.abs(r.h-bg.r.h)>3)return {found:[],unstable:true};
   let count=0;
   for(let i=0;i<W*H;i++){
     const j=4*i;
     const red=p[j]-q[j],green=p[j+1]-q[j+1],blue=p[j+2]-q[j+2];
     if(Math.abs(red)+Math.abs(blue)+Math.abs(green)>126||Math.max(Math.abs(red-green),Math.abs(green-blue))>54){
       mask[i]=1;count++;
     }
   }
   if(count>r.w*r.h/(K*K)*.27)return {found:[],unstable:true};
   const found=[],queue=new Int32Array(W*H);
   for(let i=0;i<mask.length;i++){
     if(!mask[i])continue;
     let n=1,minX=W,maxX=0,minY=H,maxY=0;queue[0]=i;mask[i]=0;
     for(let a=0;a<n;a++){
       const z=queue[a],x=z%W,y=(z/W)|0;
       minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
       for(let v=Math.max(0,y-1);v<=Math.min(H-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(W-1,x+1);u++){
         const id=v*W+u;if(mask[id]){mask[id]=0;queue[n++]=id;}
       }
     }
     const w=(maxX-minX+1)*K,h=(maxY-minY+1)*K;
     if(n<67||n*K*K/(w*h)<.28||Math.min(w,h)<30||w*h>117000)continue;
     if(minX*K<r.x+4||minY*K<r.y+4||(maxX+1)*K>r.x+r.w-4||(maxY+1)*K>r.y+r.h-4)continue;
     const x=(maxX+minX+1)*K/2,y=(maxY+minY+1)*K/2;
     if(hands.some(t=>Math.abs(t.x-x)<w/2+34&&Math.abs(t.y-y)<h/2+34))continue;
     found.push({x,y,w,h,r:clip(Math.min(w,h)*.46,32,78),label:'change',name:"New object",kind:'change',score:.42});
   }
   return {found:found.sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,MAX),unstable:false};
 }
 let serial=0;
 class Scene {
   constructor(){this.tracks=[];this.revision=0;this.fresh=[];this.updated=-Infinity;}
   merge(raw,t,immediate=false){
     if(t<this.updated)return false;
     this.updated=t;this.fresh=[];
     const det=[];
     for(const q of raw){
       if(!q||!Number.isFinite(q.x+q.y+q.w+q.h+q.r+q.score)||q.w<4||q.h<4||!q.label)continue;
       if(det.some(d=>near(d,q)))continue;
       det.push(q);
     }
     const pairs=[];
     for(const x of this.tracks)for(const d of det){
       if(x.label!==d.label)continue;
       const dt=clip(t-x.seen,0,800),guess={x:x.x+dt*x.vx,y:x.y+dt*x.vy};
       const far=dist(x,d),forward=dist(guess,d);
       const limit=x.kind==='learned'?1400:Math.min(375,Math.max(88,Math.max(d.w,d.h)*1.1)+(dt*.20));
       if(far>limit)continue;
       pairs.push({x,d,cost:.45*far+.55*forward+24*(1-overlap(x,d))+17*Math.abs(Math.log(x.w/d.w))});
     }
     const seen=new Set(),used=new Set();
     for(const {x,d} of pairs.sort((a,b)=>a.cost-b.cost)){
       if(seen.has(x)||used.has(d))continue;
       seen.add(x);used.add(d);
       const dt=Math.max(60,t-x.seen),distance=dist(x,d),blend=distance<6?.29:distance<30?.66:.95;
       x.vx=clip(.38*x.vx+.62*(d.x-x.x)/dt,-.65,.65);
       x.vy=clip(.38*x.vy+.62*(d.y-x.y)/dt,-.65,.65);
       const still=distance<Math.max(23,.28*x.r)&&overlap(x,d)>.44;
       x.repeats=(!x.missed&&(x.kind!=='change'||still))?x.repeats+1:1;
       if(!still)x.stable=t;
       x.missed=0;x.seen=t;x.score=d.score;x.x+=(d.x-x.x)*blend;x.y+=(d.y-x.y)*blend;
       x.r+=(d.r-x.r)*.4;x.w+=(d.w-x.w)*.5;x.h+=(d.h-x.h)*.5;
     }
     for(const x of this.tracks)if(!seen.has(x))x.missed++;
     for(const d of det)if(!used.has(d)){
       this.tracks.push({...d,uid:++serial,base:d.name,shown:false,seen:t,stable:t,missed:0,repeats:1,vx:0,vy:0});
     }
     // Prefer learned objects over equivalent category detections, and both over background changes.
     const priority=x=>x.kind==='learned'?0:x.kind==='change'?2:1;
     for(const x of this.tracks){
       if(x.hidden||x.missed||x.shown)continue;
       if(immediate||(x.kind==='change'?x.repeats>=2&&t-x.stable>=310:x.repeats>=2||x.score>=(x.kind==='learned'?.88:.63))){
         x.shown=true;x.born=t;this.fresh.push(x);
       }
     }
     this.tracks=this.tracks.filter(x=>{
       if(x.missed&&(!x.shown&&!x.hidden||x.missed>=3||t-x.seen>=1850||immediate&&!x.hidden))return false;
       if(x.hidden)return true;
       return !this.tracks.some(b=>b!==x&&!b.hidden&&b.shown&&!b.missed&&near(x,b)&&
         (priority(b)<priority(x)||x.missed&&priority(b)<=priority(x)));
     }).slice(-50);
     this.revision++;
     return true;
   }
   list(manual=[],t=this.updated){
     const out=manual.slice(0,MAX);
     const order=this.tracks.filter(x=>x.shown&&!x.hidden);
     for(const x of order){
       if(out.length>=MAX||out.some(q=>near(q,x)))continue;
       let name=x.alias||x.display||x.base;
       for(let n=2;out.some(q=>same(q.name,name));n++)name=(x.alias||x.base).slice(0,20)+' '+n;
       x.display=name;
       out.push({uid:x.uid,kind:x.kind,label:x.label,x:x.x,y:x.y,w:x.w,h:x.h,name,r:x.radius||x.r,score:x.score,
        renamed:!!x.renamed,lost:!!x.missed,seen:x.seen,newly:t-x.born<1550});
     }
     return out;
   }
   find(id){return this.tracks.find(x=>x.uid===id);}
 }
 // Track distinctive patches between detector frames. Never feed an extrapolated
 // position back into recognition, the next match or the reach scorer.
 class Flow{
   constructor(){this.cache=new Map();}
   clear(){this.cache.clear();}
   reconcile(items){
     const valid=new Set();
     for(const q of items){
       if(!q.uid||q.lost)continue;
       const f=this.cache.get(q.uid);
       if(!f)continue;
       const at=M.atTime(f.samples,q.seen)||f.p;
       if(dist(at,q)>Math.max(31,.58*q.r)||Math.abs(q.w-f.w)>q.w*.22||Math.abs(q.h-f.h)>q.h*.22)continue;
       if(dist(q,f.p)>Math.max(96,q.r*1.65))continue;
       valid.add(q.uid);q.x=f.p.x;q.y=f.p.y;q.drift=f.drift;q.outlook=f.outlook;
       // Re-anchor periodically on a fresh classification to cap cumulative error.
       if(q.seen-f.seed>1150)f.refresh=true;
     }
     for(const id of this.cache.keys())if(!valid.has(id))this.cache.delete(id);
   }
   seed(s,q,t){
     const {p}=s,cols=[],x0=closest(q.x/K-.5,W),y0=closest(q.y/K-.5,H);
     let contrast=0;
     for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
       const dx=Math.round(i*q.w*.111/K),dy=Math.round(j*q.h*.111/K);
       const x=x0+dx,y=y0+dy;if(x<1||x>=W-1||y<1||y>=H-1)continue;
       const k=(y*W+x)*4;
       const edge=Math.abs(p[k-4]-p[k+4])+Math.abs(p[k+1-4]-p[k+1+4])+Math.abs(p[k+2-4]-p[k+2+4])+
         Math.abs(p[k-4*W]-p[k+4*W])+Math.abs(p[k+1-4*W]-p[k+1+4*W])+Math.abs(p[k+2-4*W]-p[k+2+4*W]);
       contrast+=edge;cols.push({dx,dy,k:(dy*W+dx)*4,a:p[k],b:p[k+1],c:p[k+2],edge});
     }
     if(cols.length<38||contrast<740)return null;
     cols.sort((a,b)=>b.edge-a.edge);
     const f={seed:t,p:{x:q.x,y:q.y,t},w:q.w,h:q.h,cols,x0,y0,
       l:Math.min(...cols.map(c=>c.dx)),u:Math.min(...cols.map(c=>c.dy)),
       r:Math.max(...cols.map(c=>c.dx)),b:Math.max(...cols.map(c=>c.dy))};
     f.samples=[f.p];f.sense=new M.Sense();f.sense.read(t,f.p);this.cache.set(q.uid,f);return f;
   }
   step(s,t,items){
     if(!s)return;
     const {p}=s;
     for(const q of items){
       q.drift=null;q.outlook=null;
       if(!q.uid||q.lost)continue;
       let f=this.cache.get(q.uid);
       if(!f||t-f.p.t>245||f.refresh){
         const before=f;this.cache.delete(q.uid);f=this.seed(s,q,t);
         if(f&&before?.refresh&&t-before.p.t<120){
           f.samples=[...before.samples,f.p];f.sense=before.sense;f.sense.read(t,f.p);
         }
         continue;
       }
       if(t<=f.p.t)continue;
       const gap=t-f.p.t;
       const range=clip(Math.ceil(gap*.85/K),4,13);
       let best=32,bx=0,by=0,found=false;
       const {cols,x0,y0}=f;
       const cost=(dx,dy)=>{
         const x=x0+dx,y=y0+dy;
         if(x+f.l<0||x+f.r>=W||y+f.u<0||y+f.b>=H)return;
         const k=(y*W+x)*4;
         let sum=0;
         const penalty=.59*(Math.abs(dx)+Math.abs(dy));
         const limit=(best-penalty)*3*cols.length;
         for(const c of cols){
           const u=k+c.k;sum+=Math.min(294,Math.abs(p[u]-c.a)+Math.abs(p[u+1]-c.b)+Math.abs(p[u+2]-c.c));
           if(sum>=limit)return;
         }
         const value=sum/(3*cols.length)+penalty;
         if(value<best){best=value;bx=dx;by=dy;found=true;}
       };
       cost(0,0);
       if(best>=2.4)for(let y=-range;y<=range;y++)for(let x=-range;x<=range;x++)if(x||y)cost(x,y);
       if(!found){this.cache.delete(q.uid);continue;}
       f.x0+=bx;f.y0+=by;
       q.x=f.p.x+K*bx;q.y=f.p.y+K*by;f.p={x:q.x,y:q.y,t};
       const a=f.samples;a.push(f.p);
       while(a.length>3&&t-a[0].t>255)a.shift();
       f.drift=null;
       const motion=f.sense.read(t,f.p);
       q.outlook=f.outlook={};
       for(const ms of [1000,3000,5000]){
         const turn=motion.rotate?.(ms);
         if(motion.loop||turn)f.outlook[ms]=motion.loop?.project(ms)??turn;
         else {
           const ctx=motion.extended?.(ms);
           if(ctx)f.outlook[ms]=M.mix(ctx.center,ctx.line,ctx.straight);
         }
       }
       const first=a[0],last=a.at(-1),recent=M.atTime(a,t-95);
       if(a.length>=3&&recent&&t-first.t>=108&&dist(first,last)>=16&&dist(recent,last)>=7){
         const v=M.velocity(a,224),u=M.delta(last,recent);
         if(M.cos(v,u)>.74&&M.norm(v)>.078&&M.norm(v)<1.65)q.drift=f.drift=v;
       }
     }
   }
 }
 function future(q,h){
   if(!q||q.lost)return null;
   if(h>=1000&&q.drift&&q.outlook?.[h]){
     const v=q.outlook[h],p={x:clip(v.x,6,994),y:clip(v.y,6,594)};
     return dist(p,q)>12?p:null;
   }
   if(!q.drift)return null;
   const d=h>=1000?h:Math.min(h,320/M.norm(q.drift));
   const p={x:clip(q.x+d*q.drift.x,6,994),y:clip(q.y+d*q.drift.y,6,594)};
   return dist(p,q)>12?p:null;
 }
 return {Scene,Flow,future,describe,locate,readLibrary,compare,snapshot,near,flatName,MAX,W,H,K};
})();
if(typeof module!=='undefined')module.exports=Objects;
