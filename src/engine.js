'use strict';
// Causal geometry and measurements. The camera, demo and pointer use the same path.
const Engine=(()=>{
  const M=typeof Motion==='undefined'?require('./motion.js'):Motion;
  const {mix,dist,clip}=M;
  const horizons=[100,200,300,500,750,1000,3000,5000];
  const fields=['aa','ab','bb','ay','by','n'];
  const keys=['palmA','palmB','armA','armB','pointer'];
  const value=(p)=>p&&Number.isFinite(p.x+p.y);
  const mean=hand=>[0,5,9,13,17].reduce((r,i)=>({x:r.x+hand[i].x/5,y:r.y+hand[i].y/5}),{x:0,y:0});
  function average(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:null;}
  class Profile{
    constructor(){this.models={};}
    get(key,h){return this.models[key+h]??=new M.Regressor(h);}
    disconnect(){for(const m of Object.values(this.models))delete m.last;}
    get count(){return Object.values(this.models).reduce((sum,m)=>sum+m.n,0);}
    dump(){
      const models={};
      for(const [id,m] of Object.entries(this.models))if(m.n>0)models[id]=fields.map(k=>m[k]);
      return {type:"MotionAhead-motion",version:1,models};
    }
    static restore(o){
      const fail=()=>{throw new Error("Invalid profile. Choose a JSON file exported from this app.");};
      if(!o||Array.isArray(o.models)||!["MotionAhead-motion","Tulevaisuuskamera-motion"].includes(o.type)||o.version!==1||!o.models||typeof o.models!=='object')fail();
      const p=new Profile();
      for(const [id,a] of Object.entries(o.models)){
        const key=keys.find(k=>horizons.some(h=>k+h===id));
        if(!key||!Array.isArray(a)||a.length!==6||!a.every(v=>Number.isFinite(v)&&Math.abs(v)<1e10))fail();
        if(a[0]<0||a[2]<0||a[0]*a[2]+0.001<a[1]*a[1]||a[5]<1||!Number.isInteger(a[5]))fail();
        const obj=p.get(key,Number(id.slice(key.length)));
        fields.forEach((f,i)=>obj[f]=a[i]);
      }
      if(!p.count)fail();
      return p;
    }
  }

  // Landmark slots A and B are kept by wrist continuity, rather than array order.
  class Slots{
    constructor(){this.clear();}
    clear(){this.last=[null,null];}
    assign(hands,pose,t){
      const out=[null,null];
      if(!hands.length)return out;
      const cost=(h,i)=>{
        const hist=this.last[i],arm=pose?.[15+i],active=hist&&t-hist.t<550;
        let c=active?dist(h.ps[0],hist.p)*.85:92;
        if(arm)c+=dist(h.ps[0],arm)*1.3;
        if(active&&hist.label&&h.side&&hist.label!==h.side)c+=82*(h.score||0);
        if(!active&&!arm&&hands.length===1){const other=this.last[1-i];if(other&&t-other.t<380&&other.label===h.side)c+=80;}
        if(!active&&!arm)c+=i===0?h.ps[0].x*.025:(1000-h.ps[0].x)*.025;
        return c;
      };
      const a=hands[0],b=hands[1];
      if(b){
        const rev=cost(a,0)+cost(b,1)>cost(a,1)+cost(b,0);
        out[0]=rev?b:a;out[1]=rev?a:b;
      }else out[cost(a,0)<=cost(a,1)?0:1]=a;
      out.forEach((h,i)=>{if(h)this.last[i]={t,p:h.ps[0],label:h.side};});
      return out;
    }
  }
  const skeleton=[[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[28,30],[30,32]];
  // A short causal low-pass filter and a soft length constraint for the displayed skeleton.
  class Body {
    constructor(){this.hist=[];this.cycles=new Map();}
    update(t,raw){
      if(!raw){this.hist=[];this.cycles.clear();return null;}
      return raw.map((q,i)=>{
        if(!value(q)){this.hist[i]=[];this.cycles.delete(i);return null;}
        const track=this.hist[i]??=[],prev=track.at(-1),dt=t-(prev?.t??t);
        if(prev&&(dt>250||dt<=0||dist(prev,q)>Math.max(125,3*dt)))track.length=0;
        const x=track.length?mix(prev,q,clip(dt/(dt+17),.47,.96)):q;
        track.push({x:x.x,y:x.y,t});
        while(track.length>2 && t-track[0].t>310)track.shift();
        // Each joint has its own rhythm and direction. An arm cannot impose
        // a period on the feet. Only recent numerical coordinates are retained.
        if(i===0||i>=11&&i<=16||i>=23&&i<=28){
          if(!this.cycles.has(i))this.cycles.set(i,{sense:new M.Sense()});
          const joint=this.cycles.get(i);
          joint.now=joint.sense.read(t,x);
        }
        return {...x};
      });
    }
    velocity(i){return this.hist[i]?.length>1?M.velocity(this.hist[i],140):{x:0,y:0};}
    cue(i,p){
      const elbow=this.velocity(13+i),shoulder=this.velocity(11+i);
      const x=.72*elbow.x+.28*shoulder.x,y=.72*elbow.y+.28*shoulder.y;
      return Math.hypot(x,y)>.055?{x:p.x+x*220,y:p.y+y*220}:null;
    }
    prepare(i,p){
      // Require consistent elbow/shoulder motion relative to the hips, with
      // the hand still in the starting region. Discard global camera pans.
      const el=this.hist[13+i],sh=this.hist[11+i];
      if(!el||!sh||el.length<3||sh.length<3||el.at(-1).t-el[0].t<100)return null;
      if(dist(el.at(-1),p)>385||dist(sh.at(-1),el.at(-1))>410)return null;
      const fast=a=>a?.length>=2?M.velocity(a,86):{x:0,y:0};
      const pelvis=mix(fast(this.hist[23]),fast(this.hist[24]),.5);
      const a=M.delta(fast(el),pelvis),b=M.delta(fast(sh),pelvis);
      const recent=M.delta(el.at(-1),el.at(-2));
      if(M.norm(a)<.112||M.norm(a)>1.65||M.norm(b)<.034||M.cos(a,b)<.62||
         M.cos(a,recent)<.6||M.norm(recent)<1.9)return null;
      const v=mix(a,b,.21);
      return {x:v.x*1.25,y:v.y*1.25};
    }
    project(body,h,tracks){
      if(!body)return null;
      const out=body.map((p,i)=>{
        if(!p)return null;
        const ref=i<11?0:i>=17&&i<=22?15+(i%2===0?1:0):i>=29?27+(i%2===0?1:0):i;
        const cue=h>=1000&&this.cycles.get(ref)?.now;
        if(cue&&body[ref]){
          const ctx=cue.extended?.(h);
          const target=cue.loop?.project(h)??cue.rotate?.(h)??(ctx?.straight>.72?ctx.line:null);
          if(target){
            const w=cue.loop?.strength??(ctx?.straight>.72?ctx.straight:.95);
            return {x:p.x+w*(target.x-body[ref].x),y:p.y+w*(target.y-body[ref].y)};
          }
        }
        const v=this.velocity(i<11?0:i);
        const speed=Math.hypot(v.x,v.y);
        const f=speed>.036?Math.min(h/(1+h/620),210/speed):0;
        return {x:p.x+v.x*f,y:p.y+v.y*f};
      });
      // One display bone can shorten through perspective but cannot fly apart at a turn.
      for(const [a,b] of skeleton){
        if(!body[a]||!body[b])continue;
        const length=dist(body[a],body[b]),projected=dist(out[a],out[b]);
        if(length<2||projected<1)continue;
        const bound=clip(projected,length*.79,length*1.21);
        out[b]=mix(out[a],out[b],bound/projected);
      }
      for(let i=0;i<2;i++){
        const w=15+i,e=13+i,tr=tracks.find(tr=>tr.id===i);
        if(!body[w]||!tr)continue;
        const target={x:body[w].x+tr.pred.x-tr.p.x,y:body[w].y+tr.pred.y-tr.p.y};
        if(out[e]&&body[e]){
          const err={x:target.x-out[w].x,y:target.y-out[w].y};
          let elbow={x:out[e].x+.45*err.x,y:out[e].y+.45*err.y};
          const shoulder=out[11+i];
          if(shoulder){
            // Select the nearby 2-link solution in the image plane. Retain the
            // observation at rest and fade the constraint near a straight arm.
            const a=dist(body[11+i],body[e]),b=dist(body[e],body[w]),c=dist(shoulder,target);
            if(a>8&&b>8&&c>12){
              const axis=M.delta(target,shoulder),u={x:axis.x/c,y:axis.y/c};
              if(c>=a+b)elbow=mix(shoulder,target,a/(a+b));
              else if(c>Math.abs(a-b)){
                const d=(a*a+c*c-b*b)/(2*c),z=Math.sqrt(Math.max(0,a*a-d*d));
                const r=M.delta(elbow,shoulder),cross=u.x*r.y-u.y*r.x;
                const f=z*Math.sign(cross);
                const bend={x:shoulder.x+d*u.x-f*u.y,y:shoulder.y+d*u.y+f*u.x};
                const influence=clip(Math.abs(cross)/18,0,1)*.84;
                elbow=mix(elbow,bend,influence);
              }
            }
          }
          out[e]=elbow;
        }
        out[w]=target;
      }
      return out;
    }
  }

  // Keep the latest eight seconds of moving poses, never a camera image.
  class Film{
    constructor(){this.frames=[];this.clock=0;}
    add(segment,f){
      const prev=this.frames.at(-1),delta=prev&&segment===prev.segment?f.t-prev.t:0;
      if(prev&&delta===0&&prev.segment===segment)return;
      this.clock+=Math.max(1,delta);
      this.frames.push({segment,t:f.t,clock:this.clock,body:f.body,hands:f.tracks.map(v=>({id:v.id,hand:v.hand}))});
      while(this.frames.length>340||this.clock-this.frames[0].clock>8000)this.frames.shift();
    }
    entries(rows,h,id=null){
      const map=new Map(this.frames.map(f=>[f.segment+'_'+f.t,f]));
      const out=[];
      for(let i=rows.length-1;i>=0;i--){
        const r=rows[i];
        if(r.segment<this.frames[0]?.segment)break;
        if(r.segment===this.frames[0]?.segment&&r.t<this.frames[0].t-horizons.at(-1)-200)break;
        if(r.h!==h||id!=null&&r.id!==id)continue;
        const shot=map.get(r.segment+'_'+r.t);
        if(shot)out.push({...r,body:shot.body,hand:shot.hands.find(o=>o.id===r.id)?.hand,clock:shot.clock});
      }
      return out.reverse();
    }
  }
  function matched(rows){
    const groups=new Map();
    for(const r of rows){
      const id=r.segment+'_'+r.key+'_'+r.t;
      if(!groups.has(id))groups.set(id,new Map());
      groups.get(id).set(r.h,r);
    }
    return [...groups.values()].filter(q=>q.size===horizons.length);
  }
  function advice(groups,limit=50){
    if(groups.length<20)return null;
    const valid=horizons.filter(ms=>{
      const errors=groups.map(m=>m.get(ms).error).sort((a,b)=>a-b);
      return errors[Math.ceil(.75*errors.length)-1]<=limit;
    });
    return valid.at(-1)||0;
  }
  class Session{
    constructor(profile){
      this.profile=profile;profile.disconnect();this.gazeTrack=new M.Sense();this.body=new Body();this.slots=new Slots();
      this.film=new Film();this.segment=1;this.models={};this.rows=[];this.series=new Map(horizons.map(h=>[h,[]]));
      this.focus=0;this.lastSwitch=-Infinity;this.lost=0;this.sources=[null,null];this.senses=[new M.Sense(),new M.Sense()];
      this.lastT=-Infinity;this.frame=null;
    }
    break(){
      this.segment++;this.profile.disconnect();
      for(const m of Object.values(this.models))m.breakTrace();
      this.gazeTrack=new M.Sense();this.body=new Body();this.slots.clear();this.sources=[null,null];this.senses=[new M.Sense(),new M.Sense()];
      this.lastT=-Infinity;this.frame=null;this.lastSwitch=-Infinity;
    }
    look(h){
      if(h<1000||!this.lookNow)return null;
      const ctx=this.lookNow.extended?.(h);
      return this.lookNow.loop?.project(h)??this.lookNow.rotate?.(h)??(ctx?.straight>.82?ctx.line:null);
    }
    step(t,{body=null,hands=[],pointer=null,gaze=null},h,choice='auto'){
      if(t<=this.lastT)return this.frame;
      const gap=this.lastT>-Infinity&&t-this.lastT>230;
      if(gap)this.break();
      this.lastT=t;
      if(!value(gaze))this.gazeTrack.clear();
      this.lookNow=value(gaze)?this.gazeTrack.read(t,gaze):null;
      const current=this.body.update(t,body);
      const assigned=this.slots.assign(hands,current,t);
      const tracks=[];
      for(let id=0;id<2;id++){
        const hand=assigned[id]?.ps||null;
        const wrist=current?.[15+id];
        const p=pointer&&id===0?pointer:hand?mean(hand):wrist;
        const key=p?(pointer?'pointer':(hand?'palm':'arm')+(id?'B':'A')):null;
        const before=this.sources[id],swap=key!==before;
        if(before&&swap){
          horizons.forEach(ms=>this.models[before+ms]?.breakTrace());
          this.lost++;
        }
        this.sources[id]=key;
        if(!value(p))continue;
        const arm=this.body.cue(id,p);
        if(swap)this.senses[id].clear();
        const sense=this.senses[id].read(t,p,this.body.prepare(id,p));
        let source,selected;
        const estimates={};
        for(const ms of horizons){
          const m=this.models[key+ms]??=new M.Predictor(ms,this.profile.get(key,ms));
          const n=m.learner.n;
          const trace=m.update(t,p,{arm,gaze,sense});
          const count=m.learner.n-n;
          if(count){
            const series=this.series.get(ms);
            for(const r of m.rows.slice(-count)){
              const row={...r,h:ms,id,key,segment:this.segment};
              this.rows.push(row);series.push(row);
            }
            if(series.length>120)series.splice(0,series.length-120);
          }
          estimates[ms]=trace;
          if(ms===h){source=m;selected=trace;}
        }
        if(this.rows.length>24000)this.rows.splice(0,2000);
        if(!selected)continue;
        const pred=selected.pred;
        let path=null;
        if(sense.loop&&sense.loop.strength>.72){
          // Draw just one revolution when the forecast spans several turns.
          const span=Math.min(horizons.at(-1),sense.loop.lag);
          path=[];
          for(let dt=50;dt<span;dt+=50){
            const q=sense.loop.project(dt);
            if(q)path.push({dt,...q});
          }
          path.push({dt:span,...p});
        }
        tracks.push({...selected,id,key,h,path,hand,estimates,trace:source.trace,interrupted:gap||swap||selected.interrupted,
          ghost:hand?.map(v=>({x:v.x+pred.x-p.x,y:v.y+pred.y-p.y})),
          speed:Math.hypot(selected.v.x,selected.v.y)});
      }
      if(choice==='auto'&&tracks.length){
        const cur=tracks.find(s=>s.id===this.focus),best=tracks.reduce((a,b)=>a.speed>b.speed?a:b);
        if(!cur||(best.speed>cur.speed*1.35+.095&&t-this.lastSwitch>380)){
          this.focus=best.id;this.lastSwitch=t;
        }
      }
      const main=tracks.find(q=>q.id===(choice==='auto'?this.focus:Number(choice)))||null;
      this.frame={t,body:current,future:this.body.project(current,h,tracks),tracks,main,gaze,gazeFuture:this.look(h),h};
      if(tracks.some(q=>this.models[q.key+h].pending.at(-1)?.t===t))this.film.add(this.segment,this.frame);
      return this.frame;
    }
    atHorizon(h){
      // A paused view must use the forecasts issued at that instant. No new learning.
      const f=this.frame;
      if(!f||f.h===h)return f;
      const tracks=f.tracks.map(tr=>{
        const {pred,armUsed,gazeUsed,method,period,early,fromArm}=tr.estimates[h],p=tr.p;
        return {...tr,h,pred,armUsed,gazeUsed,method,period,early,fromArm,
          ghost:tr.hand?.map(v=>({x:v.x+pred.x-p.x,y:v.y+pred.y-p.y}))};
      });
      const main=tracks.find(tr=>tr.id===f.main?.id)||null;
      this.frame={...f,h,tracks,main,gazeFuture:this.look(h),future:this.body.project(f.body,h,tracks)};
      return this.frame;
    }
    stats(h){
      const rows=this.series.get(h),avg=k=>average(rows.map(q=>q[k]));
      const err=avg('error'),linear=avg('linear'),still=avg('still');
      return {err,linear,still,n:rows.length,gain:still>.01?(1-err/still)*100:null,rows};
    }
  }

  // Gaze uses normalized iris position, eye aperture and head orientation.
  function eyes(face,ratio=1){
    const indices=[33,133,159,145,468,362,263,386,374,473,1];
    if(!face||indices.some(i=>!value(face[i]))||!Number.isFinite(ratio)||ratio<=0)return null;
    // Landmarks are normalized separately per axis. Use equal units for pixel distances.
    const f={};
    for(const i of indices)f[i]={x:face[i].x,y:face[i].y*ratio};
    const lens=[];
    for(const [a,b,u,d,k] of [[33,133,159,145,468],[362,263,386,374,473]]){
      const width=dist(f[a],f[b]);
      if(width<.009||dist(f[d],f[u])/width<.105)return null;
      const dx=(f[b].x-f[a].x)/width,dy=(f[b].y-f[a].y)/width;
      const x=f[k].x-(f[a].x+f[b].x)/2,y=f[k].y-(f[a].y+f[b].y)/2;
      lens.push([(x*dx+y*dy)/width,(y*dx-x*dy)/width]);
    }
    const w=dist(f[33],f[263]);
    if(w<.052)return null;
    const cx=(f[33].x+f[263].x)/2,cy=(f[33].y+f[263].y)/2;
    return [(lens[0][0]+lens[1][0])*.5,(lens[0][1]+lens[1][1])*.5,
       (f[1].x-cx)/w,(f[1].y-cy)/w,cx,cy/ratio];
  }
  const eyeTargets=[[.5,.5],[.13,.22],[.87,.22],[.87,.79],[.13,.79],[.5,.5]];
  const median=a=>{const x=[...a].sort((a,b)=>a-b);return x[Math.floor(x.length/2)];};
  function fitEyes(groups){
    if(groups.length!==6||groups.some(g=>g.length<4||g.some(f=>f.length!==6||!f.every(Number.isFinite))))return null;
    const features=groups.map(g=>g[0].map((_,k)=>median(g.map(r=>r[k]))));
    // Six samples with six features can fit a moving portrait by accident. Reject
    // head translation and demand a repeatable eye signal on opposing target pairs.
    for(const j of [4,5]){
      const positions=groups.flat().map(s=>s[j]);
      if(Math.max(...positions)-Math.min(...positions)>.11)return null;
    }
    const pair=(a,b,j)=>features[a][j]-features[b][j];
    const ax=pair(2,1,0),bx=pair(3,4,0),ay=pair(4,1,1),by=pair(3,2,1);
    if(ax*bx<=0||Math.abs(ax+bx)<.026||Math.min(Math.abs(ax),Math.abs(bx))<.005)return null;
    if(ay*by<=0||Math.abs(ay+by)<.010||Math.min(Math.abs(ay),Math.abs(by))<.001)return null;
    for(const j of [0,1]){
      const signal=j===0?Math.abs(ax+bx)/2:Math.abs(ay+by)/2;
      const noise=median(groups.flatMap((g,i)=>g.map(f=>Math.abs(f[j]-features[i][j]))));
      if(signal<noise*2.7)return null;
    }
    const means=features[0].map((_,j)=>average(features.slice(0,5).map(f=>f[j])));
    const scales=[.038,.024,.15,.16,.28,.28];
    const row=f=>[1,...means.map((m,i)=>(f[i]-m)/scales[i])];
    const X=features.map(row);
    const n=X[0].length;
    const A=Array.from({length:n},(_,i)=>Array.from({length:n+2},(_,j)=>
      X.slice(0,5).reduce((sum,r,k)=>sum+r[i]*(j<n?r[j]:eyeTargets[k][j-n]),0)+(i===j?(i?.036:.0001):0)));
    for(let i=0;i<n;i++){
      const pivot=A[i][i];
      if(!Number.isFinite(pivot)||Math.abs(pivot)<1e-10)return null;
      A[i]=A[i].map(x=>x/pivot);
      for(let j=0;j<n;j++)if(i!==j){
        const factor=A[j][i];A[j]=A[j].map((x,k)=>x-factor*A[i][k]);
      }
    }
    function apply(x){
      const r=row(x),axis=j=>r.reduce((v,p,k)=>v+p*A[k][n+j],0);
      return {x:axis(0)*1000,y:axis(1)*600};
    }
    const errors=features.map((f,i)=>dist(apply(f),{x:eyeTargets[i][0]*1000,y:eyeTargets[i][1]*600}));
    if(!errors.every(Number.isFinite)||average(errors.slice(0,5))>95||errors[5]>145)return null;
    const accepts=f=>Math.abs(f[4]-means[4])<.095&&Math.abs(f[5]-means[5])<.095&&
      Math.abs(f[2]-means[2])<.22&&Math.abs(f[3]-means[3])<.20;
    return {apply,accepts,check:errors[5]};
  }
  const classNames={
    'cell phone':"Phone",bottle:"Bottle",book:"Book",cup:"Cup",'wine glass':"Wine glass",
    scissors:"Scissors",laptop:"Laptop",mouse:"Mouse",keyboard:"Keyboard",remote:"Remote",
    banana:"Banana",apple:"Apple",orange:"Orange",spoon:"Spoon",fork:"Fork",knife:"Knife",bowl:"Bowl",
    chair:"Chair",tv:"TV",clock:"Clock",vase:"Vase",backpack:"Backpack",cat:"Cat",dog:"Dog",
    'sports ball':"Ball",'teddy bear':"Teddy bear",'potted plant':"Plant",pizza:'Pizza',sandwich:"Sandwich",toothbrush:"Toothbrush",
    couch:"Couch",bird:"Bird",handbag:"Handbag",suitcase:"Suitcase",umbrella:"Umbrella",car:'Car',bicycle:"Bicycle",
    'tennis racket':"Tennis racket",carrot:"Carrot",cake:"Cake",donut:"Donut",broccoli:"Broccoli",bus:"Bus",
    motorcycle:"Motorcycle",kite:"Kite",sink:"Sink",tie:"Tie",bed:"Bed",'dining table':"Table",
    refrigerator:"Refrigerator",oven:"Oven",toaster:"Toaster",microwave:"Microwave",
    airplane:"Airplane",train:"Train",truck:"Truck",boat:"Boat",'traffic light':"Traffic light",
    'fire hydrant':"Fire hydrant",'stop sign':"Stop sign",'parking meter':"Parking meter",bench:"Bench",
    horse:"Horse",sheep:"Sheep",cow:"Cow",elephant:"Elephant",bear:"Bear",zebra:"Zebra",giraffe:"Giraffe",
    frisbee:'Frisbee',skis:"Skis",snowboard:"Snowboard",'baseball bat':"Baseball bat",
    'baseball glove':"Baseball glove",skateboard:"Skateboard",surfboard:"Surfboard",'hot dog':"Hot dog",
    toilet:"Toilet",'hair drier':"Hair dryer"
  };
  function objects(dets,r,imgW,imgH){
    const all=[];
    if(!Array.isArray(dets)||!r||!(imgW>0&&imgH>0))return all;
    for(const d of [...dets].filter(q=>q?.box).sort((a,b)=>b.score-a.score)){
      const b=d.box;
      if(!Object.hasOwn(classNames,d.label)||!Number.isFinite(d.score)||d.score<.295)continue;
      const l=clip(b.originX,0,imgW),u=clip(b.originY,0,imgH);
      const w=(clip(b.originX+b.width,0,imgW)-l)/imgW*r.w;
      const h=(clip(b.originY+b.height,0,imgH)-u)/imgH*r.h;
      if(!Number.isFinite(l+u+w+h)||w<11||h<11||w*h>r.w*r.h*.86)continue;
      const cx=l/imgW*r.w+w/2;
      const x=r.x+(r.mirror?r.w-cx:cx),y=r.y+u/imgH*r.h+h/2;
      const radius=clip(Math.min(w,h)*.47,26,82);
      if(all.some(a=>dist(a,{x,y})<.74*(radius+a.r)))continue;
      all.push({x,y,r:radius,w,h,score:d.score,name:classNames[d.label],label:d.label,kind:'model'});
      if(all.length>=16)break;
    }
    return all;
  }

  // Scores are ranking points, not probability estimates.
  class Reach{
    constructor(){this.events=[];this.release();}
    release(){this.lock=null;this.rank=[];this.owner=null;this.armed=false;this.candidate=null;this.since=0;}
    // Reconcile changing order using an identity, never an old list index.
    remap(before,items){
      const index=i=>{
        const old=before[i];
        return old?items.findIndex(q=>old.uid?q.uid===old.uid:!q.uid&&q.name===old.name):-1;
      };
      if(this.lock){
        const i=index(this.lock.i);
        if(i<0||items[i].lost||this.lock.anchor&&dist(this.lock.anchor,items[i])>Math.max(32,items[i].r*.68)){
          this.release();return;
        }
        this.lock.i=i;
      }
      if(this.candidate!=null){
        const i=index(this.candidate);
        this.candidate=i<0||items[i].lost?null:i;
      }
      this.rank=this.rank.map(q=>({...q,i:index(q.i)})).filter(q=>q.i>=0&&!items[q.i].lost);
    }
    update(frame,items){
      const tr=this.lock?frame.tracks.find(z=>z.id===this.lock.hand):frame.main;
      if(!tr||tr.interrupted||!items.some(o=>!o.lost)||this.lock&&(!items[this.lock.i]||items[this.lock.i].lost)){this.release();return;}
      if(this.owner!==tr.id){this.release();this.owner=tr.id;}
      const t=frame.t,{p,pred,v,speed}=tr;
      const at=items.findIndex(o=>!o.lost&&dist(o,p)<=o.r);
      if(at<0 && items.every(q=>q.lost||dist(p,q)>q.r+20))this.armed=true;
      this.rank=items.map((o,i)=>{
        const delta=M.delta(pred,p),velocity=tr.fromArm&&tr.moving?
          {x:delta.x/Math.min(220,frame.h),y:delta.y/Math.min(220,frame.h)}:v;
        const pace=tr.braking?0:M.norm(velocity);
        const d=dist(o,p),along=(velocity.x*(o.x-p.x)+velocity.y*(o.y-p.y))/Math.max(.001,d);
        const dir=clip(along/Math.max(.05,pace),0,1);
        const prox=Math.exp(-Math.max(0,dist(pred,o)-o.r)/265);
        const eye=frame.gaze?Math.exp(-dist(o,frame.gaze)/135):0;
        const motion=clip(pace/.23,0,1);
        const score=Math.round(100*((.06+.29*motion)*prox+.49*motion*dir+.16*eye));
        return {score,i,along,d,tau:along>.08?(d-o.r)/along:null};
      }).filter(q=>!items[q.i].lost).sort((a,b)=>b.score-a.score);
      const top=this.rank[0];
      if(this.lock){
        if(t-this.lock.t>Math.max(2200,(this.lock.h||0)+250)){this.release();return;}
        if(at>=0&&t>this.lock.t){
          const q=this.lock;
          this.events.push({name:items[q.i].name,actual:items[at].name,correct:q.i===at,
            lead:t-q.t,t:q.t,hand:q.hand,eye:q.eye,score:q.score,h:q.h,source:q.source,kind:items[q.i].kind||'fixed',mode:items[at].kind||'fixed'});
          if(this.events.length>500)this.events.shift();
          this.release();return;
        }
      }else if(at>=0){this.armed=false;this.candidate=null;}
      else if(this.armed&&tr.moving&&top.score>=42&&top.along>(frame.h>=1000?.085:.105)&&top.tau<Math.max(tr.fromArm?3100:2200,(frame.h||0)+250)&&
         (!this.rank[1]||top.score-this.rank[1].score>=4)){
        if(this.candidate!==top.i){this.candidate=top.i;this.since=t;}
        else if(t-this.since>=(top.score>53&&(!this.rank[1]||top.score-this.rank[1].score>11)?26:48))
          this.lock={t,i:top.i,anchor:{x:items[top.i].x,y:items[top.i].y},score:top.score,hand:tr.id,eye:!!frame.gaze,h:frame.h,source:tr.fromArm?"arm":"launch"};
      }else this.candidate=null;
    }
  }
  return {horizons,matched,advice,Film,Profile,Session,Reach,objects,labels:classNames,eyes,fitEyes,eyeTargets,skeleton,average,mean,Slots};
})();
if(typeof module!=='undefined')module.exports=Engine;
