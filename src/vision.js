'use strict';
// Each worker consumes at most one frame at a time. Frames are never queued.
const Vision=(()=>{
  let core;
  async function unpack(name){
    await AssetStore.ensure(name);
    const data=document.getElementById('asset-'+name).textContent.trim();
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function urls(){
    const [main,js,wasm]=await Promise.all(['mp','loader','wasm'].map(unpack));
    function file(b,type='text/javascript'){return new Blob([b],{type});}
    return {main:file(main), files:{wasmLoaderPath:file(js),wasmBinaryPath:file(wasm,'application/wasm')}};
  }
  // Also usable in the main window if a browser does not support WebGL in a worker.
  async function openModel(which,urls,bytes){
    const main=URL.createObjectURL(urls.main);
    const files={wasmLoaderPath:URL.createObjectURL(urls.files.wasmLoaderPath),wasmBinaryPath:URL.createObjectURL(urls.files.wasmBinaryPath)};
    const lib=await import(main);
    const baseOptions={modelAssetBuffer:bytes,delegate:'CPU'};
    const opts={baseOptions,runningMode:which==='object'?'IMAGE':'VIDEO'};
    if(which==='hand')return lib.HandLandmarker.createFromOptions(files,{...opts,numHands:2,minHandDetectionConfidence:.48,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
    if(which==='pose')return lib.PoseLandmarker.createFromOptions(files,{...opts,numPoses:1,outputSegmentationMasks:false,minPoseDetectionConfidence:.46,minPosePresenceConfidence:.47,minTrackingConfidence:.5});
    if(which==='face')return lib.FaceLandmarker.createFromOptions(files,{...opts,numFaces:1,minFaceDetectionConfidence:.52,minFacePresenceConfidence:.52,minTrackingConfidence:.52});
    return lib.ObjectDetector.createFromOptions(files,{...opts,scoreThreshold:.295,maxResults:24,categoryDenylist:['person']});
  }
  function detect(which,model,image,ts){
    if(which==='object')return model.detect(image).detections.map(d=>({box:d.boundingBox,label:d.categories[0].categoryName,score:d.categories[0].score}));
    const r=model.detectForVideo(image,ts);
    if(which==='hand')return r.landmarks.map((lm,i)=>({lm,side:r.handedness?.[i]?.[0]?.categoryName||'',score:r.handedness?.[i]?.[0]?.score||0}));
    if(which==='pose')return r.landmarks[0]||null;
    const face=r.faceLandmarks[0];
    if(!face)return null;
    // Return only the iris centers, eye corners, lids and reference points.
    const out={};
    for(const i of [1,33,133,159,145,362,263,386,374,468,473,10,152])out[i]=face[i];
    return out;
  }
  function workerLoop(){
    let model,which;
    self.onmessage=async({data})=>{
      try{
        if(data.op==='load'){
          which=data.which;model=await openModel(which,data.urls,data.bytes);
          self.postMessage({ok:true});
        }else self.postMessage({result:detect(which,model,data.image,data.ts)});
      }catch(e){self.postMessage({error:String(e?.message||e)});}
      finally{data.image?.close();}
    };
  }
  const slots=new Map();
  let inline=Promise.resolve();
  function task(w,data,transfer,timeout=14000){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Detection timed out")),timeout);
      w.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(new Error(data.error));else resolve(data.result);};
      w.onerror=e=>{clearTimeout(timer);reject(new Error(e.message||"Worker failed"));};
      try{w.postMessage(data,transfer);}catch(e){clearTimeout(timer);reject(e);}
    });
  }
  async function setup(which){
    const libs=await (core??=urls().catch(e=>{core=null;throw e;}));
    await AssetStore.ensure(which);
    let worker,url;
    try{
      const body=[openModel.toString(),detect.toString(),'('+workerLoop.toString()+')();'].join('\n');
      url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}));
      worker=new Worker(url);
      const bytes=await unpack(which);
      await task(worker,{op:'load',which,urls:libs,bytes},[bytes.buffer],25000);
      return {worker};
    } catch(e){
      worker?.terminate();
      console.warn("Switching to the main thread",which,e.message);
      const init=inline.then(async()=>openModel(which,libs,await unpack(which)));
      inline=init.catch(()=>{});
      return {model:await init};
    }finally{if(url)URL.revokeObjectURL(url);}
  }
  async function load(which){
    if(!slots.has(which))slots.set(which,setup(which).catch(e=>{slots.delete(which);throw e;}));
    return slots.get(which);
  }
  async function run(which,image){
    const slot=await load(which);
    if(slot.busy)throw new Error("Detector is busy");
    slot.busy=true;
    const ts=slot.last=Math.max((slot.last||0)+1,Math.floor(performance.now()));
    try{
      if(slot.worker){
        const bitmap=await createImageBitmap(image);
        return await task(slot.worker,{op:'frame',image:bitmap,ts},[bitmap],8000);
      }
      return detect(which,slot.model,image,ts);
    }catch(e){slot.worker?.terminate();slot.model?.close();slots.delete(which);throw e;}
    finally{slot.busy=false;}
  }
  return {load,run};
})();
