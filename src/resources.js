'use strict';
// Embedded resources are ready at startup in the download. On the site each
// resource comes from the same directory tree, only when its feature is used.
const AssetStore=(()=>{
  const files=new Set(['mp','loader','wasm','pose','hand','face','object','exercise']);
  const inFlight=new Map();
  function ensure(key){
    if(!files.has(key))throw new Error('Unknown resource');
    const data=document.getElementById(key==='exercise'?'exercise-data':'asset-'+key);
    if(data.textContent.length)return Promise.resolve();
    if(inFlight.has(key))return inFlight.get(key);
    const pending=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const finish=ok=>{
        clearTimeout(timeout);script.onload=script.onerror=null;script.remove();
        if(ok&&data.textContent.length)resolve();
        else reject(new Error('Could not load '+key+'. Check the connection or use the offline download.'));
      };
      const timeout=setTimeout(()=>finish(false),45000);
      script.src='models/'+key+'.js';
      script.async=true;
      script.onload=()=>finish(true);script.onerror=()=>finish(false);
      document.head.append(script);
    }).finally(()=>inFlight.delete(key));
    inFlight.set(key,pending);
    return pending;
  }
  return {ensure};
})();
