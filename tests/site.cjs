'use strict';
// Intercept every HTTPS request. No real site, account or camera is used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-gpu-compositing','--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const p=await b.newPage({viewport:{width:1366,height:840},acceptDownloads:true});
  const base='https://demo-test.github.io/motion-ahead/', root=path.resolve(__dirname,'../docs');
  const seen=[],unexpected=[],errors=[];let cameras=0,n=0,failNext=false;
  const ok=label=>console.log('OK '+(++n)+'  '+label);
  p.setDefaultTimeout(24000);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  await p.exposeFunction('unexpectedCamera',()=>cameras++);
  await p.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{await window.unexpectedCamera();throw new Error('No camera in site test');};});
  await p.context().route('**/*',r=>{
   const url=r.request().url();
   if(/^(blob|data):/.test(url))return r.continue();
   if(!url.startsWith(base)||r.request().method()!=='GET'){unexpected.push(url);return r.abort();}
   const name=url.slice(base.length).split(/[?#]/)[0]||'index.html';
   if(!/^[a-zA-Z0-9._/-]+$/.test(name)||name.includes('..'))return r.abort();
   seen.push(name);
   if(name==='models/exercise.js'&&failNext){failNext=false;return r.abort();}
   return r.fulfill({path:path.join(root,name)});
  });
  const $=s=>p.locator(s);
  async function fit(){
   for(const width of [320,375,720,1024,1366]){
    await p.setViewportSize({width,height:820});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout '+width+' '+p.url());
   }
  }
  await p.goto(base);
  assert.equal(await $('#download').getAttribute('href'),'https://github.com/demo-test/motion-ahead/releases/download/v2.3.0/MotionAhead_2.3.0.zip');
  assert.equal(await $('#source').getAttribute('href'),'https://github.com/demo-test/motion-ahead');
  await fit();ok('Project subdirectory, release link and responsive layout');
  await $('[href="app.html#five"]').click();
  await $('#horizon').waitFor();
  assert.equal(await $('#horizon').innerText(),'5');assert.equal(await $('#timeUnit').innerText(),'s');ok('Five-second entry point');
  await p.goto(base);await $('[href="app.html#pointer"]').click();
  await p.waitForFunction(()=>document.querySelector('#statusText').textContent==='Pointer');ok('Pointer entry point');
  await p.goto(base);await $('[href="app.html#guide"]').click();
  await $('#chapter').waitFor();assert.equal(await $('#chapter option').count(),18);
  assert.ok(!seen.some(q=>q.startsWith('models/')));ok('Guide and light demos load without models');
  await p.goto(base);failNext=true;await $('[href="app.html#sample"]').click();
  await p.waitForFunction(()=>document.body.innerText.includes('Couldn’t open the video'));
  await $('#sampleClip').click();await $('#clipStep:enabled').waitFor();
  await $('#clipStep').click();
  await p.waitForFunction(()=>document.querySelector('#targets').innerText.includes('New object'));
  assert.equal(await $('#clipStep').innerText(),'Play motion');ok('Sample recovers from interrupted transfer');
  const downloads=seen.filter(q=>q.startsWith('models/')).map(q=>q.slice(7,-3)).sort();
  assert.deepEqual(downloads,['exercise','exercise','hand','loader','mp','object','wasm']);ok('No unused face or body weights');
  await p.goto(base+'Validation.html');await fit();
  assert.equal(await $('tbody tr').count(),5);ok('Results table and mobile layout');
  await p.goto(base+'User-Test.html');await fit();
  await $('#start').click();await $('#notes').fill('=1+2');await $('[data-grade="Independent"]').click();
  await $('#start').click();await $('[data-grade="With help"]').click();
  await $('#start').click();await $('[data-grade="Unfinished"]').click();
  for(let i=3;i<18;i++)await $('[data-grade="Skipped"]').click();
  assert.equal(await $('#list tr').count(),18);assert.ok((await $('#summary').innerText()).includes('Skipped 15'));ok('First-use summary');
  const [down]=await Promise.all([p.waitForEvent('download'),$('#csv').click()]);
  const rows=fs.readFileSync(await down.path(),'utf8').trim().split(/\r?\n/);
  assert.equal(rows.length,19);assert.ok(rows[1].includes("'=1+2"));
  p.once('dialog',d=>d.accept());await $('#clear').click();
  assert.equal(await $('#list tr').count(),0);ok('CSV export, formula protection and reset');
  assert.equal(cameras,0);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);ok('Only project assets, no automatic camera requests');
  console.log('DONE '+n+' tests, Chromium '+b.version());
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
