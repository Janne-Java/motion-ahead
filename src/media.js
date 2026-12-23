'use strict';
// Pass an immutable frame to each model. Skip frames while the worker is busy.
class Feed {
  constructor(video,onFrame,onMessage,onEnd,onError){
    Object.assign(this,{video,onFrame,onMessage,onEnd,onError});
    this.epoch=0;this.streamEpoch=0;this.paused=true;this.busy=false;this.face=false;this.calibrating=false;this.mode=null;
    this.buffers=[0,1].map(()=>document.createElement('canvas'));
    this.video.addEventListener('ended',()=>{if(this.mode==='video'&&!this.paused)this.onEnd();});
  }
  async open(source,file,settings){
    this.stop();
    const id=this.epoch;
    this.mode=source;
    this.settings={...settings};
    const v=this.video;
    if(source==='camera'){
      if(!navigator.mediaDevices?.getUserMedia)throw new Error("Use HTTPS or open the extracted app in Edge or Chrome and allow camera access.");
      const opt={width:{ideal:+settings.size},height:{ideal:Math.round(settings.size*9/16)},frameRate:{ideal:30,max:60}};
      if(settings.device)opt.deviceId={exact:settings.device};else opt.facingMode='user';
      let s=await navigator.mediaDevices.getUserMedia({video:opt,audio:false});
      if(id!==this.epoch){s.getTracks().forEach(t=>t.stop());return false;}
      this.stream=s;
      const track=s.getVideoTracks()[0];
      track.addEventListener('ended',()=>{if(id===this.epoch)this.onError(new Error("Camera disconnected. Check it and restart."));});
      v.srcObject=s;
    }else{
      this.url=URL.createObjectURL(file);
      v.src=this.url;
    }
    const play=v.play();
    this.onMessage("Starting on-device detection…");
    await Promise.all([play,this.requireModels(settings.detector)]);
    if(id!==this.epoch)return false;
    if(source==='video'){v.pause();v.currentTime=0;}
    return true;
  }
  async requireModels(which){
    if(!window.DecompressionStream||!window.createImageBitmap)throw new Error("Update your browser or try Edge or Chrome.");
    this.detector=which;
    await Promise.all((which==='mix'?['pose','hand']:[which]).map(name=>Vision.load(name)));
  }
  stop(){
    this.epoch++;this.cancel();this.paused=true;this.mode=null;
    if(this.stream)this.stream.getTracks().forEach(t=>t.stop());
    this.stream=null;
    const v=this.video;
    v.pause();v.srcObject=null;v.removeAttribute('src');v.load();
    if(this.url)URL.revokeObjectURL(this.url);
    this.url=null;
    this.resetTime();this.face=false;this.calibrating=false;
    this.last=null;
    this.buffers.forEach(c=>{c.width=1;c.height=1;});
  }
  resetTime(){this.times=[];this.lastEye=-Infinity;this.lastInput=-Infinity;this.clock=performance.now();}
  cancel(){
    if(this.ticket!=null){
      if(this.video.cancelVideoFrameCallback)this.video.cancelVideoFrameCallback(this.ticket);
      else cancelAnimationFrame(this.ticket);
    }
    this.ticket=null;
  }
  pause(){
    this.streamEpoch=(this.streamEpoch||0)+1;
    this.paused=true;this.cancel();
    if(this.mode==='video')this.video.pause();
    this.resetTime();
  }
  async resume(){
    if(!this.mode)return;
    const id=this.epoch;
    const run=++this.streamEpoch;
    this.cancel();this.resetTime();this.paused=false;
    try{
      if(this.video.ended&&this.mode==='video')this.video.currentTime=0;
      if(this.video.paused)await this.video.play();
      if(id===this.epoch&&run===this.streamEpoch&&!this.paused)this.next(id,run);
    }catch(e){if(id===this.epoch&&run===this.streamEpoch)this.onError(e);}
  }
  next(id,run=this.streamEpoch){
    if(this.paused||id!==this.epoch)return;
    const v=this.video;
    if(v.requestVideoFrameCallback)this.ticket=v.requestVideoFrameCallback((now,meta)=>run===this.streamEpoch&&this.frame(id,meta.mediaTime*1000));
    else this.ticket=requestAnimationFrame(()=>run===this.streamEpoch&&this.frame(id,v.currentTime*1000));
  }
  async still(){
    const id=this.epoch,turn=this.streamEpoch;
    // A previous detector can still own the other buffer after a fast drag.
    while(this.busy&&id===this.epoch&&turn===this.streamEpoch&&this.paused)await new Promise(r=>setTimeout(r,16));
    if(id!==this.epoch||turn!==this.streamEpoch||!this.paused||this.mode!=='video'||this.video.seeking)return;
    await this.frame(id,this.video.currentTime*1000,true);
  }
  async frame(id,t,preview=false){
    if(id!==this.epoch||this.paused!==preview)return;
    this.ticket=null;
    if(!preview)this.next(id);
    const v=this.video;
    if(this.busy||!v.videoWidth||v.readyState<2||v.seeking||t<=this.lastInput)return;
    this.busy=true;
    const turn=this.streamEpoch;
    this.lastInput=t;this.clock=performance.now();
    try{
      const image=this.buffers[this.last?.image===this.buffers[0]?1:0];
      const factor=Math.min(1,Math.min(1280,+this.settings.size)/Math.max(v.videoWidth,v.videoHeight));
      const w=Math.round(v.videoWidth*factor),h=Math.round(v.videoHeight*factor);
      if(image.width!==w||image.height!==h){image.width=w;image.height=h;}
      const ctx=image.getContext('2d',{alpha:false,willReadFrequently:true});
      ctx.drawImage(v,0,0,w,h);
      const f=Math.min(1000/w,600/h);
      const r={w:f*w,h:f*h,x:(1000-f*w)/2,y:(600-f*h)/2,mirror:this.mode==='camera'&&this.settings.mirror};
      const eye=this.calibrating||(this.face&&t-this.lastEye>=105);
      const detect=name=>Vision.run(name,image);
      const [pose,hands,face]=await Promise.all([
        !this.calibrating&&this.detector!=='hand'?detect('pose'):null,
        !this.calibrating&&this.detector!=='pose'?detect('hand'):[],
        eye?detect('face'):undefined
      ]);
      if(id!==this.epoch||this.paused!==preview||turn!==this.streamEpoch)return;
      if(eye)this.lastEye=t;
      const point=p=>({x:r.x+(r.mirror?1-p.x:p.x)*r.w,y:r.y+p.y*r.h});
      const body=pose?.map(p=>p.visibility<.48||p.x<-.02||p.x>1.02||p.y<-.02||p.y>1.02?null:point(p))??null;
      const tracked=hands.map(h=>({ps:h.lm.map(point),side:h.side,score:h.score}))
        .filter(x=>{const p=Engine.mean(x.ps);return p.x>=0&&p.x<=1000&&p.y>=0&&p.y<=600;});
      this.times.push(t);if(this.times.length>20)this.times.shift();
      const fps=this.times.length>1?1000*(this.times.length-1)/(t-this.times[0]):0;
      const cost=performance.now()-this.clock;
      this.last={r,image,t,fps,cost};
      this.onFrame({t,preview,body,hands:tracked,eye:face===undefined?undefined:Engine.eyes(face,h/w),fps,cost});
    }catch(e){if(id===this.epoch&&turn===this.streamEpoch)this.onError(e);}
    finally{this.busy=false;}
  }
  async scan(){
    if(!this.last)throw new Error("Wait for the first frame before scanning.");
    const {image,r}=this.last;
    // The hand worker reuses the camera buffers. Copy this frame before yielding.
    const still=document.createElement('canvas'),s=Math.min(1,768/Math.max(image.width,image.height));
    still.width=Math.round(image.width*s);still.height=Math.round(image.height*s);
    still.getContext('2d').drawImage(image,0,0,still.width,still.height);
    try{
      const result=await Vision.run('object',still);
      return Engine.objects(result,r,still.width,still.height);
    }finally{still.width=still.height=1;}
  }
}
