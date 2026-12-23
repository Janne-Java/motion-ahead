'use strict';
const Paint = (() => {
  const mint='#68edcf',purple='#bd99ff',amber='#ffca76';
  const base=[[5,109],[-47,69],[-77,31],[-110,0],[-136,-28],
    [-46,-34],[-60,-96],[-66,-130],[-70,-162],
    [-10,-45],[-12,-115],[-11,-155],[-10,-188],
    [26,-40],[37,-102],[44,-139],[49,-167],
    [57,-24],[80,-65],[94,-91],[105,-116]];
  const fingers=[[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
  const mean = hand => [0,5,9,13,17].reduce((r,i)=>({x:r.x+hand[i].x/5,y:r.y+hand[i].y/5}),{x:0,y:0});
  function line(g,ps,color,width=1) {
    g.beginPath();ps.forEach((v,i)=>i?g.lineTo(v.x,v.y):g.moveTo(v.x,v.y));
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  // A low-tension curve interpolates the actual 5 estimates, never future measurements.
  function forecastPath(g,ps){
    g.beginPath();g.moveTo(ps[0].x,ps[0].y);
    for(let i=1;i<ps.length;i++){
      const a=ps[Math.max(0,i-2)],b=ps[i-1],c=ps[i],d=ps[Math.min(ps.length-1,i+1)];
      const k=Math.min(.16,Motion.dist(b,c)*.41/Math.max(1,Motion.dist(a,c),Motion.dist(b,d)));
      g.bezierCurveTo(b.x+(c.x-a.x)*k,b.y+(c.y-a.y)*k,c.x-(d.x-b.x)*k,c.y-(d.y-b.y)*k,c.x,c.y);
    }
    g.strokeStyle='#130d2399';g.lineWidth=6;g.stroke();
    g.setLineDash([6,5]);g.strokeStyle='#d7c5ff';g.lineWidth=2.8;g.stroke();g.setLineDash([]);
  }
  function disk(g,p,r,color,border,width=1){
    g.beginPath();g.arc(p.x,p.y,r,0,Math.PI*2);
    if(color){g.fillStyle=color;g.fill();}
    if(border){g.lineWidth=width;g.strokeStyle=border;g.stroke();}
  }
  function fillPoly(g,ps,color){
    g.beginPath();ps.forEach(v=>g.lineTo(v.x,v.y));g.closePath();g.fillStyle=color;g.fill();
  }
  function glow(g,p,r,color) {
    const grad=g.createRadialGradient(p.x,p.y,0,p.x,p.y,r);
    grad.addColorStop(0,color+'2b');grad.addColorStop(1,color+'00');
    g.fillStyle=grad;g.fillRect(p.x-r,p.y-r,2*r,2*r);
  }
  const bg=document.createElement('canvas');
  bg.width=1500;bg.height=900;
  function makeGrid(){
    const g=bg.getContext('2d');g.scale(1.5,1.5);
    const grad=g.createLinearGradient(0,0,870,600);
    grad.addColorStop(0,'#0a1a28');grad.addColorStop(.58,'#101626');grad.addColorStop(1,'#19152c');
    g.fillStyle=grad;g.fillRect(0,0,1000,600);
    for(let i=0;i<1000;i+=20){
      if(i%100===0){
        line(g,[{x:i,y:0},{x:i,y:600}],'#809bcc12');
        line(g,[{x:0,y:i},{x:1000,y:i}],'#809bcc12');
      }
      for(let j=0;j<600;j+=20){
        g.fillStyle='#849ab636';g.fillRect(i-.85,j-.85,1.7,1.7);
        if(i%100===0 && j%100===0) {
          g.fillStyle='#92a9cf46';g.fillRect(i-4,j-.55,8,1.1);g.fillRect(i-.55,j-4,1.1,8);
        }
      }
    }
    for(const x of [1,-1])for(const y of [1,-1]){
      g.save();g.translate(x===1?32:968,y===1?87:568);g.scale(x,y);
      line(g,[{x:0,y:19},{x:0,y:0},{x:19,y:0}],'#9fb5de80',1.8);
      g.restore();
    }
  }
  makeGrid();
  function drawHand(g,ps,col,ghost,synthetic){
    const scale=Motion.clip(Motion.dist(ps[0],ps[9])/150,.19,1.65);
    const m=mean(ps);
    g.save();g.lineCap='round';g.lineJoin='round';
    if(ghost||synthetic)glow(g,m,225*scale,col);
    const palm=[0,1,2,5,9,13,17,0].map(i=>ps[i]);
    fillPoly(g,palm,col+(ghost?'26':'19'));
    if(ghost||synthetic){
      
      line(g,palm,col+'42',scale*12);
      for(const finger of fingers)line(g,finger.map(i=>ps[i]),col+'31',scale*20);
      
      // Wireframe surfaces around the measured bones.
      for(const finger of fingers){
        let edges=[];
        for(let i=0;i<4;i++){
          const a=ps[finger[Math.max(0,i-1)]],b=ps[finger[Math.min(3,i+1)]], p=ps[finger[i]];
          const w=(15-i*1.6)*scale, f=w/Math.max(1,Motion.dist(a,b));
          edges.push([1,-1].map(j=>({x:p.x+j*(b.y-a.y)*f,y:p.y-j*(b.x-a.x)*f})));
          if(i){
            const [l,r]=edges[i-1],[u,v]=edges[i];
            fillPoly(g,[l,r,v,u],col+'19');line(g,[l,u,v,r,u],col+'66',1.2*scale);
            line(g,[Motion.mix(l,u,.5),Motion.mix(r,v,.5)],col+'44',1*scale);
          }
        }
        disk(g,ps[finger[3]],10*scale,col+'34',col+'95',1.2*scale);
      }
    }
    for(const [i,j] of [[1,5],[1,9],[0,9],[0,13],[5,13],[9,17]]){
      line(g,[ps[i],ps[j]],col+(ghost?'79':'62'),1.4*scale);
    }
    const skeleton=[[0,1,2,3,4],[0,5,9,13,17,0],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
    for(const chain of skeleton){
      const segment=chain.map(i=>ps[i]);
      line(g,segment,'#06082072',4.6*scale);
      line(g,segment,col,2.4*scale);
    }
    for(const p of ps){
      disk(g,p,5*scale,'#0b172a',col,1.9*scale);
      disk(g,p,1.8*scale,ghost?'#ebddff':'#bcfff0');
    }
    g.restore();
  }
  function marker(g,p,col,ghost,scale=1){
    g.save();g.translate(p.x,p.y);g.scale(scale,scale);p={x:0,y:0};
    g.save();
    glow(g,p,42,col);
    disk(g,p,19,'#091625a0',col,1.8);
    disk(g,p,9,ghost?'#1a1432':col,ghost?col:'#ddfff8',2.4);
    if(ghost)disk(g,p,3.8,'#e7d9ff');g.restore();
    g.restore();
  }
  function caption(g,p,text,col,w){
    const size=Math.min(1.48,Math.max(1,630/(g.canvas.clientWidth||800)),950/w);
    g.save();g.translate(Motion.clip(p.x,w*size/2+12,988-w*size/2),Motion.clip(p.y,85,565));g.scale(size,size);
    g.beginPath();g.roundRect(-w/2,-16,w,32,8);g.fillStyle='#0b1021ee';g.fill();
    g.lineWidth=1.1;g.strokeStyle=col+'85';g.stroke();
    g.textBaseline='middle';g.font='500 16px PlexMono, monospace';g.fillStyle=col;
    g.textAlign='center';g.fillText(text,0,1);g.restore();
  }
  function playField(g,s,game){
    g.save();g.textAlign='center';g.textBaseline='middle';g.font='800 '+(g.canvas.clientWidth<530?31:22)+'px Manrope, sans-serif';
    const live=game.phase!=='home',wait=game.phase==='wait';
    const gest=game.gesture,rx=game.reactive;
    if(gest){
      const shape=game.path.length?game.path:game.previous;
      if(shape.length>1){
        line(g,shape,'#121b2bbd',10);
        line(g,shape,game.path.length?mint:purple+'bb',4.5);
      }
    }
    for(let i=-1;i<(gest?0:3);i++){
      const home=i===-1,p=home?Motion.center:Motion.targets[i],r=home?47:Motion.radius;
      const picked=!home&&!rx&&game.pick===i,active=home?!live:rx?game.goal===i:live;
      if(rx&&!home&&active){
        glow(g,p,126,mint);disk(g,p,r+11,'#126259',mint,5);
      }
      const c=picked?purple:active?mint:'#b9c9e6';
      disk(g,p,r+6,'#08101ca6',c+'35',2);
      disk(g,p,r,c+'17',c,active?3:1.6);
      if(home&&game.since!==null && s && !live){
        g.beginPath();g.arc(p.x,p.y,r,-Math.PI/2,Math.PI*2*Motion.clip((s.t-game.since)/360,0,1)-Math.PI/2);
        g.strokeStyle=mint;g.lineWidth=8;g.stroke();
      }
      g.fillStyle=c;g.fillText(home?(wait?"Wait":live?"Go":"Start"):p.name,p.x,p.y);
      if(rx&&!home&&active)caption(g,{x:p.x,y:p.y+r+38},"GO!",mint,102);
      if(game.later?.pick===i&&game.pick!==i)caption(g,{x:p.x,y:p.y+r+32},"2ND GUESS",amber,130);
      if(picked)caption(g,{x:p.x,y:p.y+r+32},"GUESS",purple,106);
    }
    if(gest){
      const name=game.book.training;
      const title=game.early?"Guess · "+game.early:game.phase==='drawing'?"Pause to finish":
        game.phase==='ready'?"Go! Draw a gesture":name?"Training "+(name.samples.length+1)+' / 3  ·  '+name.name:"Start at center";
      caption(g,{x:500,y:126},title,game.early?purple:mint,44+title.length*13);
    }
    if(!rx&&!gest&&game.phase==='ready')caption(g,{x:500,y:474},"GO! Pick a target",mint,254);
    if(wait)caption(g,{x:500,y:490},"Wait for green",amber,286);
    g.restore();
  }
  function chart(canvas,items){
    const W=canvas.width,H=canvas.height,g=canvas.getContext('2d',{willReadFrequently:true});
    g.clearRect(0,0,W,H);
    for(let k=0;k<4;k++){
      const y=5+k*(H-10)/3;
      line(g,[{x:0,y},{x:W,y}],'#839ac432',1.6);
    }
    if(!items.length)return;
    const points=[];
    for(const s of items){
      const last=points.at(-1);
      if(last&&s.t===last.t&&s.segment===last.segment){
        last.error=(last.error+s.error)/2;last.still=(last.still+s.still)/2;
      }else points.push({t:s.t,segment:s.segment,error:s.error,still:s.still});
    }
    const span=Math.max(40,points.length);
    const max=Math.max(24,...points.map(s=>Math.max(s.error,s.still)))*1.1;
    for(const key of ['still','error']){
      const color=key==='still'?'#9caac3':purple;
      const ps=points.map((s,i)=>({x:6+(i+span-points.length)*(W-12)/(span-1),y:H-6-s[key]*(H-14)/max}));
      if(key==='error'){
        const grad=g.createLinearGradient(0,0,0,H);
        grad.addColorStop(0,'#af95ff44');grad.addColorStop(1,'#af95ff04');
        fillPoly(g,[...ps,{x:ps.at(-1).x,y:H},{x:ps[0].x,y:H}],grad);
      }
      g.setLineDash(key==='still'?[9,7]:[]);line(g,ps,color,key==='still'?3:4);
      g.setLineDash([]);disk(g,ps.at(-1),5,color);
    }
  }
  function fakeHand(p,size,angle,i,atWrist=false){
    const c=Math.cos(angle),s=Math.sin(angle);
    const ps=base.map(([x,y])=>{if(i===0)x=-x;return {x:(x*c-y*s)*size,y:(x*s+y*c)*size};});
    const origin=atWrist?ps[0]:mean(ps);
    return {ps:ps.map(q=>({x:q.x+p.x-origin.x,y:q.y+p.y-origin.y})),side:String(i),score:1};
  }
  function simulate(t,model,items=null,cycle=false){
    if(cycle&&!items){
      const u=2*Math.PI*t/2300;
      return {hands:[fakeHand({x:500+196*Math.sin(u),y:312-158*Math.cos(u)},.60,.14*Math.sin(u),1)]};
    }
    if(items?.length){
      const epoch=t/2400,f=epoch%1;
      const goal=items[Math.floor(epoch)%items.length];
      const reach=.5-.5*Math.cos(Math.min(1,f*1.1)*Math.PI*2);
      const p=Motion.mix({x:500,y:480},goal,reach);
      return {hands:[fakeHand(p,.56,.05,1)]};
    }
    const a=t/434;
    if(model==='hand'){
      const hands=[0,1].map(i=>{
        const ph=a+(i?.85:0);
        const p={x:(i?718:282)+127*Math.sin(ph*1.4),y:320+102*Math.sin(1.7*ph)};
        return fakeHand(p,.76,.17*Math.cos(ph),i);
      });
      return {hands};
    }
    // A linked 2D rig. Every upper and lower arm segment keeps its own length.
    const body=Array(33).fill(null),hands=[];
    const b=t/610,lean=61*Math.sin(b),bob=11*(1-Math.cos(b*2));
    const hx=500+lean,hy=299+bob,tx=hx+27*Math.sin(a),ty=160+bob;
    const point=(x,y)=>({x,y});
    body[0]=point(tx+11*Math.sin(a),ty-62);
    for(let i=0;i<2;i++){
      const sign=i?1:-1,ph=a+(i?.3:2.9);
      body[7+i]=point(body[0].x+sign*25,body[0].y);
      body[2+3*i]=point(body[0].x+sign*13,body[0].y-7);
      const root=body[11+i]=point(tx+sign*56,ty+sign*6*Math.sin(a));
      const angle=.29+.88*Math.cos(ph),fore=angle-.92-.46*Math.sin(ph+.24);
      const extend=(p,theta,len)=>point(p.x+sign*Math.cos(theta)*len,p.y+Math.sin(theta)*len);
      const elbow=body[13+i]=extend(root,angle,81);
      const wrist=body[15+i]=extend(elbow,fore,78);
      if(model==='mix')hands.push(fakeHand(wrist,.17,sign*(Math.PI/2+fore),i,true));
      const hip=body[23+i]=point(hx+sign*37,hy);
      const ankle=body[27+i]=point(500+sign*110,527);
      const mid=Motion.mix(hip,ankle,.5);
      const length=Motion.dist(hip,ankle);
      const bend=Math.sqrt(Math.max(100,131**2-(length/2)**2));
      body[25+i]=point(mid.x+sign*bend*(ankle.y-hip.y)/length,mid.y-sign*bend*(ankle.x-hip.x)/length);
      body[29+i]=point(ankle.x-sign*8,541);
      body[31+i]=point(ankle.x+sign*36,545);
    }
    return {body,hands};
  }
  function strokeBody(g,ps,color,ghost,example){
    if(!ps)return;
    const {dist,mix,clip}=Motion;
    const both=(i,j)=>ps[i]&&ps[j]?mix(ps[i],ps[j],.5):null;
    const neck=both(11,12),pelvis=both(23,24);
    const scale=clip((neck&&pelvis?dist(neck,pelvis)/139:neck?dist(ps[11],ps[12])/112:1),.6,2.4);
    g.save();
    const area=ghost?'31':example?'39':'16',thin=ghost?'80':'a0';
    function segment(a,b,wa,wb){
      if(!a||!b)return;
      const d=Math.max(1,dist(a,b));
      const offset=(p,w)=>({x:p.x+(b.y-a.y)*w*scale/d,y:p.y-(b.x-a.x)*w*scale/d});
      const l=offset(a,wa),r=offset(a,-wa),u=offset(b,wb),v=offset(b,-wb);
      fillPoly(g,[l,r,v,u],color+area);
      line(g,[l,u,v,r,l],color+thin,1.3);
      if(example||ghost){
        line(g,[l,v,mix(l,u,.4),r],color+'55',1);
        line(g,[mix(l,u,.4),mix(r,v,.4)],color+'77',1);
      }
    }
    if(neck&&pelvis){
      glow(g,mix(neck,pelvis,.4),215*scale,color);
      const torso=[11,12,24,23,11].map(k=>ps[k]);
      const heart=mix(neck,pelvis,.36);
      fillPoly(g,torso,color+area);
      for(const q of torso.slice(0,4))line(g,[q,heart],color+'aa',1.25);
      for(let i=1;i<6;i++)line(g,[mix(ps[11],ps[23],i/6),mix(ps[12],ps[24],i/6)],color+'57',1);
      line(g,[neck,pelvis],color+'bd',2);
      disk(g,heart,7*scale,color+'45',color,1.5);
    }
    const head=both(7,8)||ps[0];
    if(head&&neck){
      const r=clip(dist(head,neck)*.51,13*scale,43*scale);
      segment(mix(head,neck,.38),neck,11,15);
      const outline=Array.from({length:15},(_,i)=>({x:head.x+.85*r*Math.cos(i*Math.PI/7),y:head.y+r*1.09*Math.sin(i*Math.PI/7)}));
      fillPoly(g,outline,color+area);line(g,outline,color,1.8);
      line(g,[outline[0],outline[9],outline[12],outline[7],outline[4],outline[0]],color+'72',1.35);
      line(g,[outline[0],outline[7]],color+'ad',1.4);
      line(g,[outline[10],outline[4]],color+'75',1.2);
      if(ps[0])disk(g,ps[0],2.7*scale,color);
    }
    for(let i=0;i<2;i++){
      segment(ps[11+i],ps[13+i],14,10);
      segment(ps[13+i],ps[15+i],11,7);
      segment(ps[23+i],ps[25+i],21,13);
      segment(ps[25+i],ps[27+i],14,8);
      segment(ps[29+i],ps[31+i],9,5);
    }
    for(const [a,b] of Engine.skeleton){
      if(!ps[a]||!ps[b])continue;
      line(g,[ps[a],ps[b]],'#030e1e70',4.4);
      line(g,[ps[a],ps[b]],color,2.4);
    }
    for(const index of [11,12,13,14,15,16,23,24,25,26,27,28,29,30,31,32]){
      const p=ps[index];if(!p)continue;
      disk(g,p,5.5,'#0e1725',color,2);
      disk(g,p,2,color);
    }
    g.restore();
  }
  function objects(g,items,reach,edit,h){
    const likely=reach.lock?.i??reach.candidate??-1,placed=[];
    const scale=Math.min(1.48,Math.max(1,630/(g.canvas.clientWidth||800)));
    const paint=items.map((q,i)=>({q,i})).sort((a,b)=>(a.i===likely?-1:0)-(b.i===likely?-1:0)||Number(a.q.lost)-Number(b.q.lost));
    for(const entry of paint){
      const {q,i}=entry;
      const col=entry.col=q.lost?'#c3cadb':i===likely?purple:edit?amber:q.newly||q.kind==='learned'?mint:'#e5efff';
      g.save();
      if(q.lost){g.globalAlpha=.6;g.setLineDash([6,7]);}
      if(q.w&&q.h){
        const len=Math.min(20,.27*Math.min(q.w,q.h));
        g.lineCap='round';g.lineJoin='round';
        g.beginPath();
        for(const x of [-1,1])for(const y of [-1,1]){
          const u=q.x+x*q.w/2,v=q.y+y*q.h/2;
          g.moveTo(u-len*x,v);g.lineTo(u,v);g.lineTo(u,v-len*y);
        }
        g.strokeStyle='#07132599';g.lineWidth=5;g.stroke();
        g.strokeStyle=col;g.lineWidth=2.5;g.stroke();
      }
      disk(g,q,q.r,q.uid?(i===likely?'#36275848':'#0b14211c'):'#09142677','#050b1899',4);
      disk(g,q,q.r,null,col,likely===i?3:1.75);
      if(reach.lock?.i===i)disk(g,q,q.r+7,null,purple,3);
      const end=!edit&&Objects.future(q,h);
      if(end){
        g.save();
        const len=Motion.dist(q,end),angle=Math.atan2(end.y-q.y,end.x-q.x);
        g.translate(q.x,q.y);g.rotate(angle);g.setLineDash([6,6]);
        line(g,[{x:0,y:0},{x:len,y:0}],'#160c2aaf',6);
        line(g,[{x:0,y:0},{x:len,y:0}],'#d2afff',3);g.setLineDash([]);
        g.translate(len,0);g.rotate(Math.PI/4-angle);
        g.fillStyle=purple;g.fillRect(-8,-8,16,16);g.strokeStyle='#25163f';g.lineWidth=2;g.strokeRect(-8,-8,16,16);
        g.restore();
      }
      if(!q.uid){
        g.textAlign='center';g.fillStyle=col;g.textBaseline='middle';
        g.font='500 '+(g.canvas.clientWidth<530?31:22)+'px PlexMono, monospace';g.fillText(String(i+1).padStart(2,'0'),q.x,q.y);
      }
      g.restore();
    }
    for(const {q,i,col} of paint){
      const short=q.name.length>16?q.name.slice(0,15)+'…':q.name;
      const title=q.uid?String(i+1).padStart(2,'0')+'  '+(q.lost?"Hidden":short):short;
      const w=22+title.length*10,half=w*scale/2,offset=Math.max(q.r,q.h/2||0)+23*scale;
      const options=[-offset,offset,-q.r-23*scale,q.r+23*scale,-offset-39*scale,offset+39*scale];
      let best=Infinity,at;
      for(const dy of options){
        const x=Motion.clip(q.x,half+12,988-half),y=Motion.clip(q.y+dy,85,565);
        const overlap=placed.filter(v=>Math.abs(v.y-y)<36*scale&&Math.abs(v.x-x)<v.half+half+4).length;
        const occlusion=items.filter(v=>Math.abs(v.x-x)<half+v.r*.65&&Math.abs(v.y-y)<v.r*.65+16*scale).length;
        const loss=overlap*10000+occlusion*500+Math.abs(q.y+dy-y);
        if(loss<best){best=loss;at={x,y,half};}
        if(!best)break;
      }
      placed.push(at);caption(g,at,title,col,w);
    }
  }
  function path(g,points,t){
    if(!points?.length)return;
    g.save();
    for(let i=1;i<points.length;i++){
      const f=Motion.clip(1-(t-points[i].t)/600,0,1);
      g.globalAlpha=f*f*.95;
      line(g,[points[i-1],points[i]],mint,1+f*4);
      if(i%4===0)disk(g,points[i],2+f*1.5,mint);
    }
    g.restore();
  }
  function frame(canvas,s,opt){
    const g=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    g.setTransform(canvas.width/1000,0,0,canvas.height/600,0,0);
    g.drawImage(bg,0,0,1000,600);
    const {r,image,tab,example,game,reach,items,edit,calibration}=opt;
    const exp=tab==='motion',play=tab==='game';
    if(image&&r&&opt.video){
      g.save();if(r.mirror){g.translate(1000,0);g.scale(-1,1);}
      g.drawImage(image,r.x,r.y,r.w,r.h);g.restore();
      g.fillStyle=exp?'#04102445':tab==='objects'?'#0410222e':'#04102273';g.fillRect(0,0,1000,600);
    }
    g.lineCap='round';g.lineJoin='round';
    if(calibration){
      g.fillStyle='#061322ce';g.fillRect(0,0,1000,600);
      const [x,y]=Engine.eyeTargets[calibration.idx]||[.5,.5],p={x:x*1000,y:y*600};
      glow(g,p,103,amber);disk(g,p,28,'#110e18',amber+'90',2);disk(g,p,8,amber);
      g.beginPath();g.arc(p.x,p.y,28,-Math.PI/2,2*Math.PI*calibration.progress-Math.PI/2);
      g.strokeStyle=amber;g.lineWidth=6;g.stroke();
      caption(g,{x:500,y:520},calibration.message,amber,Math.min(940,36+calibration.message.length*10));
      return;
    }
    if(play&&game)playField(g,s?.main,game);
    if(tab==='objects')objects(g,items,reach,edit,s?.h||opt.h||200);
    if(opt.cursor){
      const p=opt.cursor;
      glow(g,p,46,amber);disk(g,p,17,'#17111bb0',amber,2);
      line(g,[{x:p.x-30,y:p.y},{x:p.x+30,y:p.y}],amber,2);
      line(g,[{x:p.x,y:p.y-30},{x:p.x,y:p.y+30}],amber,2);
    }
    if(!s)return;
    const main=s.main;
    if(exp){
      if(s.future&&s.body&&s.body.some((q,i)=>q&&s.future[i]&&Motion.dist(q,s.future[i])>5)){
        g.save();g.globalAlpha=.76;strokeBody(g,s.future,purple,true,example);g.restore();
      }
      strokeBody(g,s.body,mint,false,example);
    }
    for(const tr of s.tracks){
      if(!exp&&main!==tr)continue;
      const {p,pred,hand,ghost}=tr,d=Motion.dist(p,pred);
      if(opt.trace&&!(play&&game.gesture))path(g,tr.trace,s.t);
      const route=opt.route&&exp&&tr===main&&tr.moving;
      if(route){
        const points=[p,...Engine.horizons.filter(ms=>ms<=Math.max(750,s.h)).map(ms=>tr.estimates[ms].pred)];
        if(tr.path&&tr.period&&s.h>=1000){
          const arc=tr.path.filter(q=>q.dt<=s.h);
          forecastPath(g,[p,...arc,...(s.h<tr.period?[pred]:[])]);
        }else forecastPath(g,points);
        points.slice(1).forEach((q,i)=>{
          if(Motion.dist(p,q)>14&&Engine.horizons[i]!==s.h)disk(g,q,4+i*.44,'#1c102c',purple,2.4);
        });
      }
      if(hand&&exp){
        if(d>10)drawHand(g,ghost,purple,true,example);
        drawHand(g,hand,mint,false,example);
      }
      if((d>10||s.h>=1000&&tr.moving)&&(!(play&&game.gesture)||s.h>=1000)){
        if(!route){g.setLineDash([5,6]);line(g,[p,pred],'#faf7ffed',2.2);g.setLineDash([]);}
        marker(g,pred,purple,true,s.body?.[11]?0.76:.96);
      }
      marker(g,p,mint,false,s.body?.[11]?0.75:.95);
      if(exp&&tr.key!=='pointer'&&(s.body||s.tracks.length>1)){
        const sign=p.x<500?-1:1;
        const id=tr.id?'B':'A';
        if(s.body&&example){
          const q={x:p.x+sign*99,y:p.y>360?p.y-44:p.y+45};
          line(g,[{x:p.x+sign*17,y:p.y},q],mint+'8a',1.3);
          caption(g,q,"HAND "+id,mint,91);
        }else caption(g,{x:p.x+sign*39,y:p.y-32},id,mint,34);
      }
      if(tr===main&&exp&&d>33&&!s.body)caption(g,{x:pred.x,y:pred.y+46},'+'+(s.h>=1000?s.h/1000+' s':s.h+' ms'),purple,104);
    }
    if(exp&&main?.period){
      caption(g,{x:500,y:549},"Rhythm  ·  "+(main.period/1000).toFixed(2)+' s',purple,227);
    }
    if(play&&game?.reactive&&game.phase==='home'&&game.hits.length){
      const last=game.hits.at(-1),v=(last.success?"Hit":"Wrong target")+'  ·  '+Math.round(last.response)+' ms';
      caption(g,{x:500,y:536},v,last.success?mint:amber,v.length*11+60);
    }
    if(play&&game&&!game.reactive&&!game.gesture&&game.phase==='home'&&game.hits.length){
      const last=game.hits.at(-1),v=(last.correct?"Model won":"You fooled it!")+'  ·  '+Math.round(last.lead)+' ms';
      caption(g,{x:500,y:542},v,last.correct?mint:purple,v.length*10+52);
    }
    if(tab==='objects'&&!edit){
      const last=reach.events.at(-1),locked=reach.lock;
      if(locked||last&&s.t-last.t-last.lead<1600){
        const name=locked?items[locked.i].name:last.actual;
        const v=locked?"Guess locked  ·  "+name:
          (last.correct?"Correct!  ":"Hit  ")+name+'  ·  '+Math.round(last.lead)+' ms';
        caption(g,{x:500,y:550},v,locked?purple:last.correct?mint:amber,v.length*10+54);
      }
    }
    if(s.gaze){
      const v=s.gaze;
      if(s.gazeFuture&&Motion.dist(v,s.gazeFuture)>18){
        g.save();g.setLineDash([6,6]);line(g,[v,s.gazeFuture],amber,2);
        disk(g,s.gazeFuture,17,null,amber,3);g.restore();
      }
      glow(g,v,54,amber);disk(g,v,15,null,amber,2.5);
      disk(g,v,4,amber);disk(g,v,21,null,amber+'a0');
    }
  }
  function evidence(canvas,rows,idx){
    const g=canvas.getContext('2d');g.setTransform(canvas.width/1000,0,0,canvas.height/600,0,0);
    g.drawImage(bg,0,0,1000,600);
    const s=rows[idx];if(!s)return;
    const previous=rows.slice(Math.max(0,idx-36),idx+1).filter(q=>q.key===s.key&&q.segment===s.segment&&q.t>=s.t-550&&q.t<=s.t);
    const xs=[s.p.x,s.pred.x,s.real.x],ys=[s.p.y,s.pred.y,s.real.y];
    const x0=Math.min(...xs),y0=Math.min(...ys),dx=Math.max(...xs)-x0,dy=Math.max(...ys)-y0;
    const zoom=Math.min(8,800/Math.max(1,dx),430/Math.max(1,dy));
    const map=p=>({x:500+zoom*(p.x-x0-dx/2),y:300+zoom*(p.y-y0-dy/2)});
    const p=map(s.p),pred=map(s.pred),real=map(s.real);
    path(g,previous.map(q=>({...map(q.p),t:q.t})),s.t);
    line(g,[p,pred],purple,5);
    g.setLineDash([11,9]);line(g,[pred,real],amber,4);g.setLineDash([]);
    marker(g,p,mint,false,1.35);marker(g,pred,purple,true,1.35);
    disk(g,real,18,null,amber,5);disk(g,real,6,amber);
  }
  function film(canvas,rows,idx){
    const g=canvas.getContext('2d',{alpha:false});
    g.setTransform(canvas.width/1000,0,0,canvas.height/600,0,0);
    g.drawImage(bg,0,0,1000,600);
    const s=rows[idx];
    if(!s)return;
    const before=rows.slice(Math.max(0,idx-24),idx+1).filter(q=>q.segment===s.segment&&q.key===s.key&&q.t>=s.t-550);
    g.save();g.lineCap='round';g.lineJoin='round';
    g.globalAlpha=.66;
    if(s.body)strokeBody(g,s.body,mint,false,false);
    if(s.hand)drawHand(g,s.hand,mint,false,false);
    g.globalAlpha=1;
    path(g,before.map(q=>({...q.p,t:q.t})),s.t);
    const scale=canvas.clientWidth<510?1.5:1.04;
    line(g,[s.p,s.pred],purple,3*scale);
    g.setLineDash([9,7]);line(g,[s.pred,s.real],amber,3.8*scale);g.setLineDash([]);
    marker(g,s.p,mint,false,scale);marker(g,s.pred,purple,true,scale);
    glow(g,s.real,55,amber);disk(g,s.real,15*scale,null,amber,3*scale);disk(g,s.real,4.5*scale,amber);
    g.restore();
  }
  return {frame,chart,simulate,evidence,film};
})();
