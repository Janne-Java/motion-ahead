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
  class Predictor {
    constructor(h=200,learner=null){ this.reset(h);if(learner)this.learner=learner; }
    reset(h=this.h){
      this.pending=[]; this.h=h; this.learner=new Regressor(h);this.samples=[];this.rows=[];this.discarded=0;this.mixer=new Mixer();
      this.breakTrace();
    }
    breakTrace(){
      this.discarded+=this.pending?.length||0;
      this.pending=[]; this.trace=[]; this.lastIssue=-Infinity;this.mixer=new Mixer();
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
        const {candidates,...fixed}=q;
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
      const moving=ready && Math.hypot(v.x,v.y)>=0.085;
      const linePred={x:clip(p.x+v.x*this.h,0,1000),y:clip(p.y+v.y*this.h,0,600)};
      const {pred,candidates,method}=moving?this.mixer.predict(this.trace,p,v,this.h,this.learner.predict(p,v,dv),linePred)
        :{pred:{...p},method:"rest"};
      // A small directional adjustment uses only simultaneous or older measurements.
      let gazeUsed=false,armUsed=false;
      if(moving){
        const len=dist(p,pred);
        for(const [cue,weight] of [[signals.arm,0.12],[signals.gaze,0.15]]){
          if(!cue)continue;
          const d=dist(p,cue);
          if(d<5||len<1)continue;
          const alignment=((cue.x-p.x)*(pred.x-p.x)+(cue.y-p.y)*(pred.y-p.y))/(d*len);
          if(alignment<=.18)continue;
          const f=weight*clip(alignment,0,1);
          const z=mix(pred,mix(p,cue,Math.min(1,len/d)),f);
          pred.x=clip(z.x,0,1000);pred.y=clip(z.y,0,600);
          if(cue===signals.gaze)gazeUsed=true;else armUsed=true;
        }
      }
      // Count only frames where speed at issue time exceeded the threshold.
      if(moving && t-this.lastIssue>=30){
        this.pending.push({t,due:t+this.h,p:{...p},pred:{...pred},linePred,v,dv,gazeUsed,armUsed,candidates,method});
        this.lastIssue=t;
      }
      return {t,p,pred,moving,ready,interrupted,v,gazeUsed,armUsed,method};
    }
    stats(){
      const n=this.samples.length;
      const avg=k=>n?this.samples.reduce((a,r)=>a+r[k],0)/n:null;
      const err=avg('error'), still=avg('still');
      return {n,err,still,improvement:still>0.1?(1-err/still)*100:null};
    }
  }

  // Game guesses are fixed when the hand first crosses the inner threshold.
  // The target label is scored only on a separate, later frame.
  class Challenge {
    constructor(){this.hits=[];this.slow=0;this.resetRound();}
    resetRound(){
      if(this.hits.length>=5){this.phase='done';return;}
      this.phase='home';this.since=null;this.pick=-1;this.lock=null;
    }
    update(s,gaze=null) {
      const {p,t,pred}=s;
      if(this.phase==='done')return;
      if(s.interrupted)this.resetRound();
      const d=dist(center,p);
      if(this.phase==='home'){
        if(d>47){this.since=null;return;}
        this.since??=t;
        if(t-this.since>=360)this.phase='ready';
        return;
      }
      const hit=targets.findIndex(q=>dist(q,p)<=radius);
      if(this.phase==='ready' && d>=84) {
        if(hit!==-1){
          this.slow++;this.resetRound();return;
        }
        let best=-Infinity;
        targets.forEach((g,i)=>{
          const dot=((pred.x-center.x)*(g.x-center.x)+(pred.y-center.y)*(g.y-center.y))/dist(g,center);
          const effective=dot+(gaze?36*Math.exp(-dist(g,gaze)/190):0);
          if(effective>best){best=effective;this.pick=i;}
        });
        this.phase='locked'; this.lock=t;this.usedEye=!!gaze;
      } else if(this.phase==='locked'){
        if(t-this.lock>3000){this.resetRound();return;}
        if(hit!==-1 && t>this.lock){
          this.hits.push({pick:this.pick,hit,correct:this.pick===hit,lead:t-this.lock,gaze:!!this.usedEye});
          this.resetRound();
        }
      }
    }
  }
  return {Predictor,Challenge,Regressor,targets,center,radius,dist,mix,clip,velocity};
})();
if(typeof module!=='undefined') module.exports=Motion;
