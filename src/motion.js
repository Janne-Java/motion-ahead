'use strict';
// Coordinates are in a 1000 x 600 viewport. All times are source frame times in ms.
// Only past and present frames may be read when publishing a prediction.
const Motion = (() => {
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const clip = (v,lo,hi) => Math.max(lo,Math.min(v,hi));
  const mix = (a,b,f) => ({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
  const center = {x:500,y:374};
  const targets = [{name:"Left",x:200,y:354},{name:"Up",x:500,y:119},{name:"Right",x:800,y:354}];
  const radius = 65;
  // Least squares slope from recent measured positions. One slope for each timescale.
  function velocity(trace,windowMs) {
    const t = trace.at(-1).t;
    let n=0,s=0,st=0,x=0,y=0,xt=0,yt=0;
    for(let i=trace.length-1;i>=0;i--){
      const p=trace[i], dt=p.t-t;
      if(dt < -windowMs && n>=2) break;
      n++; s+=dt; st+=dt*dt; x+=p.x; y+=p.y; xt+=dt*p.x; yt+=dt*p.y;
    }
    const den=n*st-s*s;
    if(den < 60) return {x:0,y:0};
    return {x:(n*xt-s*x)/den, y:(n*yt-s*y)/den};
  }
  // Online regularized least squares. The same coefficients model both axes.
  // Learn the mean future velocity from smoothed velocity and recent acceleration.
  class Regressor {
    constructor(h){
      this.h=h; this.prior=1/(1+h/800); this.n=0;
      this.aa=0; this.ab=0; this.bb=0; this.ay=0; this.by=0;
    }
    learn(q,actual) {
      const dt = q.t - (this.last ?? q.t-33);
      this.last=q.t;
      const forget=Math.exp(-Math.max(0,dt)/18000);
      for(const k of ['aa','ab','bb','ay','by'])this[k]*=forget;
      const w=clip(dt,5,55)/33;
      for(const k of ['x','y']){
        const a=q.v[k], b=q.dv[k], y=(actual[k]-q.p[k])/this.h;
        this.aa+=w*a*a; this.ab+=w*a*b; this.bb+=w*b*b;
        this.ay+=w*a*y; this.by+=w*b*y;
      }
      this.n++;
    }
    predict(p,v,dv) {
      const A=this.aa+16, B=this.ab, C=this.bb+22;
      const u=this.ay+16*this.prior, w=this.by;
      const det=A*C-B*B;
      const k=clip((C*u-B*w)/det,0.12,1.14);
      const b=clip((A*w-B*u)/det,-0.65,0.92);
      const speed=Math.hypot(v.x,v.y);
      let dx=(k*v.x+b*dv.x)*this.h, dy=(k*v.y+b*dv.y)*this.h;
      // Guard against loss of tracking and abrupt stops.
      const factor=Math.min(1,Math.min(390,speed*this.h*1.35)/Math.max(1,Math.hypot(dx,dy)));
      return {x:clip(p.x+dx*factor,0,1000),y:clip(p.y+dy*factor,0,600)};
    }
  }
  // The slope of a short window describes the velocity at its midpoint.
  // Estimate the rotation between two windows, then integrate the turning velocity.
  function arc(trace,v,h){
    const t=trace.at(-1).t,speed=Math.hypot(v.x,v.y);
    if(trace.length<5||speed<.085)return null;
    let mid=trace.length-2;
    while(mid>0&&t-trace[mid-1].t<=105)mid--;
    if(mid<1)return null;
    let begin=mid-1;
    while(begin>0&&trace[mid].t-trace[begin-1].t<=105)begin--;
    const old=velocity(trace.slice(begin,mid+1),105);
    const ratio=Math.hypot(old.x,old.y)/speed;
    const dt=(t-trace[begin].t)*.5;
    if(dt<32||dt>200||ratio<.58||ratio>1.72)return null;
    const omega=clip(Math.atan2(old.x*v.y-old.y*v.x,old.x*v.x+old.y*v.y)/dt,-.007,.007);
    if(Math.abs(omega)<.00014)return null;
    const z=omega*h*.5,angle=z+omega*(t-trace[mid].t)*.5;
    const len=h*Math.sin(z)/z;
    const c=Math.cos(angle),s=Math.sin(angle),p=trace.at(-1);
    return {x:clip(p.x+len*(c*v.x-s*v.y),0,1000),y:clip(p.y+len*(s*v.x+c*v.y),0,600)};
  }
  class Mixer{
    constructor(){this.loss=[0,0,0,0];this.weight=0;this.last=null;}
    observe(q,actual){
      const dt=this.last===null?33:clip(q.t-this.last,5,5000);
      this.last=q.t;
      const retain=Math.exp(-dt/1450),w=Math.min(1,dt/40);
      const scale=Math.max(16,dist(q.p,actual),dist(q.p,q.linePred)*.65);
      this.weight=this.weight*retain+w;
      q.candidates.forEach((v,i)=>{
        const error=Math.min(2.2,dist(v,actual)/scale);
        this.loss[i]=retain*this.loss[i]+w*error;
      });
    }
    predict(trace,p,v,h,learned,line){
      const curved=arc(trace,v,h);
      const candidates=[learned,line,curved||line,mix(p,learned,.19)];
      const priors=[1,.52,curved?.39:0,.14];
      const strength=8/(this.weight+7);
      const weights=priors.map((prior,i)=>prior*Math.exp(-strength*this.loss[i]));
      const sum=weights.reduce((x,y)=>x+y,0);
      const target=candidates.reduce((s,a,i)=>({x:s.x+a.x*weights[i]/sum,y:s.y+a.y*weights[i]/sum}),{x:0,y:0});
      const edge=this.loss[0]-Math.min(this.loss[0],this.loss[1],curved?this.loss[2]:1e10,this.loss[3]);
      const impact=.97*Math.min(1,this.weight/12)*clip(edge/(.095*this.weight+.001),0,1);
      const pred=mix(learned,target,impact);
      const displacement=dist(p,pred);
      const shares=weights.map((w,i)=>w/sum*impact+(i===0?1-impact:0));
      const method=["learned","linear","arc","damped"][shares.indexOf(Math.max(...shares))];
      return {pred:displacement>390?mix(p,pred,390/displacement):pred,candidates,method};
    }
  }
  // Only past positions are available to these two functions. Distances are in
  // viewport units. Timestamps remain media times even during slow playback.
  const norm=a=>Math.hypot(a.x,a.y);
  const delta=(p,q)=>({x:p.x-q.x,y:p.y-q.y});
  const cos=(u,v)=>(u.x*v.x+u.y*v.y)/Math.max(.0000001,norm(u)*norm(v));
  const offset=(p,v,k)=>({x:clip(p.x+v.x*k,0,1000),y:clip(p.y+v.y*k,0,600)});
  function atTime(a,t){
    if(!a.length||t<a[0].t-.01||t>a.at(-1).t+.01)return null;
    let lo=0,hi=a.length-1;
    while(hi-lo>1){let m=(hi+lo)>>1;if(a[m].t<=t)lo=m;else hi=m;}
    if(lo===hi)return a[lo];
    return mix(a[lo],a[hi],clip((t-a[lo].t)/(a[hi].t-a[lo].t),0,1));
  }
  // Estimate the shortest repeating lag over a whole cycle and refine to 1 ms.
  // Fits need motion in both windows. The most recent points veto a stale match.
  function periodOf(a,t){
    const limit=Math.min(5600,(t-a[0].t)/2.02);
    if(limit<400||a.length<16)return null;
    function evaluate(lag){
      if(lag<380||lag>limit)return null;
      let sx=0,sy=0,energy=0,e=0,worst=0;
      const n=19;
      for(let j=0;j<n;j++){
        const tau=t-j*lag/(n-1);
        const u=atTime(a,tau),v=atTime(a,tau-lag);
        if(!u||!v)return null;
        const err=(u.x-v.x)**2+(u.y-v.y)**2;
        worst=Math.max(worst,err);
        sx+=u.x;sy+=u.y;energy+=u.x*u.x+u.y*u.y;e+=err;
      }
      const spread=Math.sqrt(Math.max(0,energy/n-(sx*sx+sy*sy)/(n*n)));
      if(spread<27||Math.sqrt(worst)>spread*.44+8)return null;
      return {lag,spread,loss:Math.sqrt(e/n)/spread};
    }
    let best=null;
    const take=m=>{if(m&&(!best||m.loss+.000033*m.lag<best.loss+.000033*best.lag))best=m;};
    for(let ms=400;ms<=limit;ms+=35)take(evaluate(ms));
    if(!best)return null;
    const b=best.lag;
    for(let ms=b-35;ms<=b+35;ms+=5)take(evaluate(ms));
    // With nearly perfect signals the second harmonic may win the coarse search.
    for(const n of [2,3,4]){
      const near=Math.round(best.lag/(n*5))*5;
      for(let ms=near-15;ms<=near+15;ms+=5)take(evaluate(ms));
    }
    const fine=best.lag;
    for(let ms=fine-5;ms<=fine+5;ms++)take(evaluate(ms));
    return best.loss<.166?best:null;
  }
  // A long straight extrapolation requires agreement across three intervals.
  // Time sampling avoids giving extra weight to bursts of high-rate frames.
  // Variable-rate rotation. Infer axes and phase from previous observations,
  // and stop extrapolating if speed, direction or radial fit no longer agree.
  function orbit(a,t){
    const span=Math.min(8100,t-a[0].t);
    if(span<1250||a.length<18)return null;
    const n=Math.ceil(span/72),step=span/n,pts=[];
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let i=0;i<=n;i++){
      const p=atTime(a,t-(n-i)*step);if(!p)return null;
      pts.push(p);left=Math.min(left,p.x);right=Math.max(right,p.x);
      top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
    }
    const rx=(right-left)/2,ry=(bottom-top)/2,x=left+rx,y=top+ry;
    if(Math.min(rx,ry)<33)return null;
    const angle=p=>Math.atan2((p.y-y)/ry,(p.x-x)/rx);
    const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
    let total=0,last=0,abs=0,tail=0,err=0;
    for(let i=0;i<=n;i++){
      const p=pts[i],angleNow=angle(p),radial=Math.hypot((p.x-x)/rx,(p.y-y)/ry)-1;
      if(Math.abs(radial)>.23)return null;
      err+=radial**2;
      if(i){
        const d=wrap(angleNow-last);
        total+=d;abs+=Math.abs(d);
        if(i>n-7)tail+=d;
      }
      last=angleNow;
    }
    if(Math.abs(total)<6.65||Math.abs(total)<.96*abs||Math.sqrt(err/n)>.088)return null;
    const rate=total/span,near=tail/(7*step);
    if(near/rate<.58||near/rate>1.55)return null;
    return (p,fast,h)=>{
      const phase=angle(p);
      const turn=((p.x-x)*fast.y-(p.y-y)*fast.x)/(rx*ry);
      if(turn/rate<.31||turn/rate>2.1)return null;
      const theta=phase+rate*h+(near-rate)*Math.min(800,h*.65);
      return {x:x+rx*Math.cos(theta),y:y+ry*Math.sin(theta)};
    };
  }
  function context(a,t,p){
    const span=Math.min(720,t-a[0].t);
    if(span<170||a.length<5)return null;
    const sample=dt=>atTime(a,t-dt*span/720), start=sample(720);
    if(!start)return null;
    const u=sample(480),v=sample(240),d=delta(p,start);
    const length=norm(d),speed=length/span;
    const deviation=Math.max(dist(u,mix(start,p,1/3)),dist(v,mix(start,p,2/3)),
      dist(sample(105),mix(start,p,615/720)),dist(sample(600),mix(start,p,1/6)));
    const straight=length>10?clip((.096-deviation/length)/.075,0,1)*
      (span>=720?1:clip((.018-deviation/length)/.016,0,1)):0;
    if(span<720&&straight<.85)return null;
    const velocity={x:d.x/span,y:d.y/span};
    let center={...p},n=1;
    for(let ms=120;ms<=3600;ms+=120){
      const q=atTime(a,t-ms);if(!q)break;
      center=mix(center,q,1/++n);
    }
    const turn=dist(start,p)<dist(u,v)*1.2;
    return h=>({center,line:offset(p,velocity,h),straight,speed,turn});
  }
  // Score only previously issued candidates. Independent per track and lead.
  class LongChoice{
    constructor(){this.errors=[85,115,125];}
    observe(options,real){
      if(!options)return;
      options.forEach((q,i)=>this.errors[i]=.94*this.errors[i]+.06*Math.min(700,dist(q,real)));
    }
    choose(options,h,turn){
      let point=options[0],sum=0;
      const priors=h===1000?[1.2,1.1,.65]:[.6,1.2,turn?2.3:1.55];
      for(let i=0;i<options.length;i++){
        const w=priors[i]/(32+this.errors[i])**3;
        sum+=w;point=mix(point,options[i],w/sum);
      }
      return point;
    }
  }
  class Sense{
    constructor(){this.clear();}
    clear(){this.a=[];this.cycle=null;this.orbit=null;this.checked=-Infinity;this.rest=null;this.launch=null;this.cool=-Infinity;}
    read(t,p,prep=null){
      const prev=this.a.at(-1);
      if(prev&&(t<=prev.t||t-prev.t>230||dist(prev,p)>Math.max(94,4.2*(t-prev.t)+16)))this.clear();
      const a=this.a;a.push({x:p.x,y:p.y,t});
      while(a.length>1900||t-a[0].t>12500)a.shift();
      const fast=velocity(a,54),medium=velocity(a,105);
      const speed=norm(fast);
      const before=atTime(a,t-120),prior=atTime(a,t-220);
      if(prior&&before&&speed<.047&&dist(prior,p)<5&&dist(before,p)<4){
        this.rest={t,p:mix(prior,p,.53)};
      }
      const held=this.rest&&t-this.rest.t<240;
      const off=held?delta(p,this.rest.p):null;
      const step=prev?delta(p,prev):null;
      const jump=step&&norm(step);
      const dt=prev?t-prev.t:0;
      const start=held&&norm(off)>3.4&&speed>.076&&cos(off,fast)>.86&&step&&cos(step,off)>.68;
      const two=a.length===2&&dt>=22&&dt<130&&jump>7&&speed>.17;
      // An elbow and shoulder moving together can precede a stationary wrist.
      const arm=prep&&held&&norm(off)<11&&t>this.cool&&
        (norm(off)<3||cos(prep,off)>.36);
      if((start||two||arm)&&(!this.launch||t-this.launch.t>260)){
        this.launch={t,arm:!!arm,vec:arm?prep:fast};
        this.cool=t+330;
      }
      if(this.launch&&(t-this.launch.t>135||speed>.095&&cos(this.launch.vec,fast)<.1))this.launch=null;
      const lead=this.launch&&t-this.launch.t<115&&
        (this.launch.arm?(prep||speed>.062):speed>.074)?this.launch:null;
      if(t-this.checked>=95){this.cycle=periodOf(a,t);this.orbit=orbit(a,t);this.checked=t;}
      let loop=null;
      if(this.cycle){
        const {lag,spread,loss}=this.cycle;
        const old=atTime(a,t-lag),old2=atTime(a,t-lag-70),now2=atTime(a,t-70);
        if(old&&old2&&now2){
          const d=dist(old,p),v1=delta(p,now2),v2=delta(old,old2);
          const change=dist(v1,v2);
          const aligned=norm(v1)<4||norm(v2)<4||cos(v1,v2)>.65;
          const strength=clip(1.02-3.1*loss,0,.99)*clip(1.36-d/(spread*.18+2),0,1)*clip(1.6-change/(.15*spread+4),0,1);
          if(aligned&&strength>.28&&!(norm(v1)<2&&norm(v2)>9)){
            loop={lag,strength,project:h=>{
              const at=atTime(a,t+h-Math.max(1,Math.ceil(h/lag))*lag);
              return at?offset(at,delta(p,old),.5):null;
            }};
          }else if(!aligned||d>spread*.28+5)this.cycle=null;
        }
      }
      const reversing=speed>.12&&norm(medium)>.088&&cos(fast,medium)<-.28&&jump>3;
      // When the last 40 ms fall still after a clear move, the longer window can
      // still suggest motion. Require two actual samples and keep periodic turns.
      const recent=atTime(a,t-40);
      const braking=!!(recent&&before&&!loop&&!lead&&dt>0&&dt<=80&&jump<2.8&&
        dist(recent,p)<2.35&&speed<.079&&norm(medium)>.09&&dist(before,p)>14);
      return {lead,loop,fast,reversing,braking,extended:context(a,t,p),rotate:this.orbit?(h=>this.orbit?.(p,fast,h)):null};
    }
  }
  // Return an immutable directional vote, never the active game target.
  function direction(s,gaze=null,goals=targets,origin=center){
    const {p,pred}=s;
    const vote=delta(pred,origin);
    const measured=delta(p,origin);
    const fused=norm(measured)>4?mix(vote,measured,.18):vote;
    const ranks=goals.map((q,i)=>{
      const dir=cos(fused,delta(q,origin));
      const bias=gaze?.12*Math.exp(-dist(gaze,q)/165):0;
      return {i,dir,score:dir+bias};
    }).sort((a,b)=>b.score-a.score);
    return {i:ranks[0].i,gap:ranks[0].score-(ranks[1]?.score??-1),dir:ranks[0].dir};
  }
  class FirstMove{
    constructor(){this.reset();}
    reset(){this.index=-1;this.since=0;this.result=null;}
    step(s,gaze,origin=center){
      if(this.result)return this.result;
      const d=dist(s.p,origin),vote=direction(s,gaze,targets,origin),t=s.t;
      const prep=s.fromArm&&dist(s.pred,s.p)>12&&s.moving;
      const stable=vote.dir>.78&&vote.gap>.22;
      const moving=s.moving&&(d>=11&&norm(s.v)>.11||prep);
      if(moving&&stable){
        if(this.index!==vote.i){this.index=vote.i;this.since=t;}
      }else this.index=-1;
      const sure=this.index===vote.i&&(t-this.since>=29&&(d>=17||prep&&t-this.since>=45)||d>=41&&vote.dir>.93);
      if(sure||d>=84){
        this.result={t,pick:vote.i,source:prep?"arm":d>=84?"direction":"launch",gaze:!!gaze};
      }
      return this.result;
    }
  }
  class Predictor {
    constructor(h=200,learner=null){ this.reset(h);if(learner)this.learner=learner; }
    reset(h=this.h){
      this.pending=[]; this.h=h; this.learner=new Regressor(h);this.samples=[];this.rows=[];this.discarded=0;this.mixer=new Mixer();
      this.breakTrace();
    }
    breakTrace(){
      this.discarded+=this.pending?.length||0;
      this.pending=[]; this.trace=[]; this.lastIssue=-Infinity;this.mixer=new Mixer();this.localSense=null;this.choice=this.h>=1000?new LongChoice():null;
    }
    update(t,p,signals={}) {
      const prev=this.trace.at(-1);
      if(!Number.isFinite(t+p.x+p.y)) throw new Error('Invalid sample');
      if(prev && t<=prev.t) return null;
      const interrupted=!!(prev && (t-prev.t>230 || dist(prev,p)>Math.max(94,4.2*(t-prev.t)+16)));
      if(interrupted) this.breakTrace();
      // A target between observations uses interpolation, never a later point as-is.
      // Score the immutable, already-issued estimate BEFORE learning from the outcome.
      while(this.pending.length && this.pending[0].due<=t){
        const q=this.pending.shift(), f=(q.due-prev.t)/(t-prev.t);
        if(f<0||f>1||t-prev.t>Math.min(185,this.h)+0.02){this.discarded++;continue;}
        const real=mix(prev,p,f);
        this.mixer.observe(q,real);
        this.choice?.observe(q.options,real);
        const {candidates,options,...fixed}=q;
        const row={...fixed,real,error:dist(real,q.pred),still:dist(real,q.p),linear:dist(real,q.linePred)};
        this.samples.push(row);
        if(this.samples.length>120)this.samples.shift();
        this.rows.push(row);
        if(this.rows.length>6000)this.rows.shift();
        this.learner.learn(q,real);
      }
      this.trace.push({t,x:p.x,y:p.y});
      while(this.trace.length>2 && t-this.trace[0].t>600)this.trace.shift();
      const v=velocity(this.trace,105), long=velocity(this.trace,250);
      const dv={x:v.x-long.x, y:v.y-long.y};
      const ready=this.trace.length>=3 && t-this.trace[0].t>=55;
      const sense=signals.sense||(this.localSense??=new Sense()).read(t,p);
      const normal=ready&&(norm(v)>=.085||sense.extended?.(1000).straight>.72&&norm(v)>.036||!!sense.loop);
      const moving=normal||!!sense.lead;
      const early=!!sense.lead&&!normal;
      const fromArm=!!sense.lead?.arm&&norm(v)<.16;
      const linePred={x:clip(p.x+v.x*this.h,0,1000),y:clip(p.y+v.y*this.h,0,600)};
      const {pred,candidates,method}=moving?this.mixer.predict(this.trace,p,v,this.h,this.learner.predict(p,v,dv),linePred)
        :{pred:{...p},method:"rest"};
      let reason=method,period=0,options;
      if(moving){
        let aim=null,alpha=0;
        if(sense.loop){
          aim=sense.loop.project(this.h);alpha=sense.loop.strength;
          if(aim){period=sense.loop.lag;if(alpha>=.5)reason="rhythm";}
        }else if(sense.braking){
          aim=p;alpha=.94;reason="stop";
        }else if(sense.reversing){
          aim=offset(p,sense.fast,Math.min(this.h*.43,108));alpha=.82;reason="reversal";
        }else if(fromArm){
          aim=offset(p,sense.lead.vec,Math.min(1.16*this.h,260));alpha=early?.9:.42;reason="arm";
        }else if(sense.lead&&cos(sense.fast,sense.lead.vec)>.7&&norm(sense.fast)>norm(v)*1.13){
          aim=offset(p,sense.fast,Math.min(this.h*.94,245));alpha=early?.87:.5;reason="launch";
        }else if(early){reason="launch";}
        if(this.choice&&(!aim||period&&alpha<.925)){
          const turn=sense.rotate?.(this.h);
          if(turn){aim=turn;alpha=.985;reason="rotation";}
        }
        if(this.choice&&!aim){
          const ctx=sense.extended?.(this.h);
          if(ctx){
            options=[{...pred},{...p},ctx.center];
            const blend=this.choice.choose(options,this.h,ctx.turn);
            aim=mix(blend,ctx.line,ctx.straight);alpha=1;
            reason=ctx.straight>.72?"steady":"long";
          }else{
            // A short launch does not yet justify seconds of full-speed travel.
            aim=offset(p,v,Math.min(420,this.h*.32));alpha=.75;reason="initial";
          }
        }
        if(aim){
          const blend=mix(pred,aim,alpha);
          pred.x=blend.x;pred.y=blend.y;
        }
      }
      let gazeUsed=false,armUsed=fromArm;
      if(moving){
        const len=dist(p,pred);
        for(const [cue,weight] of [[signals.arm,0.12],[signals.gaze,0.15]]){
          if(!cue)continue;
          const d=dist(p,cue);
          if(d<5||len<1)continue;
          const alignment=((cue.x-p.x)*(pred.x-p.x)+(cue.y-p.y)*(pred.y-p.y))/(d*len);
          if(alignment<=.18)continue;
          const f=weight*clip(alignment,0,1)*(this.choice&&(period||reason==="rotation"||reason==="steady")?0:period?.24:1);
          const z=mix(pred,mix(p,cue,Math.min(1,len/d)),f);
          pred.x=clip(z.x,0,1000);pred.y=clip(z.y,0,600);
          if(cue===signals.gaze)gazeUsed=true;else armUsed=true;
        }
      }
      // Include every issued early forecast, even if a motion stops short.
      if(moving && t-this.lastIssue>=30){
        this.pending.push({t,due:t+this.h,p:{...p},pred:{...pred},linePred,v,dv,gazeUsed,armUsed,candidates,options,method:reason,period,early,fromArm});
        this.lastIssue=t;
      }
      return {t,p,pred,moving,ready,interrupted,braking:sense.braking,v,gazeUsed,armUsed,method:reason,period,early,fromArm};
    }
    stats(){
      const n=this.samples.length;
      const avg=k=>n?this.samples.reduce((a,r)=>a+r[k],0)/n:null;
      const err=avg('error'), still=avg('still');
      return {n,err,still,improvement:still>0.1?(1-err/still)*100:null};
    }
  }

  // Fix the first guess from a clear launch. A separate later vote is informational.
  // The target label is scored only on a separate, later frame.
  class Challenge {
    constructor(){this.hits=[];this.slow=0;this.resetRound();}
    resetRound(){
      if(this.hits.length>=5){this.phase='done';return;}
      this.phase='home';this.since=null;this.pick=-1;this.lock=null;this.start=null;this.first=new FirstMove();this.check=null;this.later=null;this.oldTime=null;
    }
    update(s,gaze=null) {
      const {p,t,pred}=s;
      if(this.phase==='done')return;
      if(s.interrupted)this.resetRound();
      const d=dist(center,p);
      if(this.phase==='home'){
        if(d>47){this.since=null;return;}
        this.since??=t;
        if(t-this.since>=360){this.phase='ready';this.start={...p};}
        return;
      }
      const hit=targets.findIndex(q=>dist(q,p)<=radius);
      // Separate timing counter for the 1.1 distance rule, not a second scoring event.
      if(hit===-1&&d>=84&&this.oldTime===null)this.oldTime=t;
      if(this.phase==='ready') {
        if(hit!==-1){
          this.slow++;this.resetRound();return;
        }
        const vote=this.first.step(s,gaze,this.start||center);
        if(!vote)return;
        this.pick=vote.pick;this.source=vote.source;
        this.phase='locked';this.lock=t;this.usedEye=vote.gaze;
      } else if(this.phase==='locked'){
        if(t-this.lock>Math.max(3000,(s.h||0)+1000)){this.resetRound();return;}
        if(hit===-1 && !this.later && d>=84){
          const q=direction(s,gaze,targets,this.start||center);
          if(q.dir>.78&&q.gap>.19){
            if(q.i!==this.check?.i)this.check={i:q.i,t};
            if(t-this.check.t>=26||d>140&&q.dir>.9)this.later={pick:q.i,t};
          }else this.check=null;
        }
        if(hit!==-1 && t>this.lock){
          this.hits.push({pick:this.pick,hit,correct:this.pick===hit,lead:t-this.lock,gaze:!!this.usedEye,source:this.source,
            gain:this.oldTime==null?null:this.oldTime-this.lock,second:this.later?.pick??null,secondLead:this.later?t-this.later.t:null});
          this.resetRound();
        }
      }
    }
  }
  return {Predictor,Challenge,Regressor,targets,center,radius,dist,mix,clip,velocity,FirstMove,Sense,cos,norm,delta,atTime};
})();
if(typeof module!=='undefined') module.exports=Motion;
