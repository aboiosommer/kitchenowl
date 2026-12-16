import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium, webkit, devices } from '@playwright/test';

const url='https://manzil-bdcbf.web.app/';
const names=['index.html','app.js','service-worker.js','style.css','catalog.json','manifest.webmanifest',
  'manzil.svg','manzil-180.png','manzil-192.png','manzil-512.png','noto-sans-arabic.woff2'];
const before=new Map(await Promise.all(names.map(async name=>{
  const response=await fetch(new URL(name,url));
  assert.equal(response.status,200,name);
  return [name,Buffer.from(await response.arrayBuffer())];
})));
assert.doesNotMatch(before.get('index.html').toString(),/id="receiptContrast"/);
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};

for (const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]) {
  let useCandidate=false;
  const server=createServer(async (req,res)=>{
    const file=new URL(req.url,'http://local').pathname.slice(1)||'index.html';
    if(!/^(?:catalog-media\/)?[A-Za-z0-9_.-]+$/.test(file)) {res.writeHead(404).end();return;}
    try {
      const bytes=useCandidate?await readFile(join('.test-dist',file)):before.get(file);
      if(!bytes) {res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-cache'}).end(bytes);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await engine.launch(name==='Chromium'&&process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{});
    const ctx=await browser.newContext(devices['iPhone 13']);
    const page=await ctx.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await page.reload();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    useCandidate=true;
    await page.evaluate(async()=>{
      const activated=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
      await (await navigator.serviceWorker.getRegistration()).update();
      await Promise.race([activated,new Promise((_,reject)=>setTimeout(()=>reject(Error('No activation')),15000))]);
    }).catch(error=>{if(!/context was destroyed|navigation/i.test(error.message))throw error;});
    await page.waitForFunction(()=>Boolean(document.querySelector('#receiptContrast') && document.querySelector('#addStatus')),null,{timeout:20000});
    await ctx.setOffline(true);
    await page.reload();
    await page.locator('#login').waitFor();
    await page.waitForFunction(()=>Boolean(document.querySelector('#receiptContrast') && document.querySelector('#addStatus')));
    const cached=await page.evaluate(async()=>{
      const versions=(await caches.keys()).filter(name=>name.startsWith('manzil-static-'));
      const keys=(await Promise.all(versions.map(async name=>(await caches.open(name)).keys()))).flat();
      return {versions:versions.length,preloadedAssets:keys.length,
        hasOcr:keys.some(req=>/ocr-worker|traineddata|zxing-reader/.test(req.url))};
    });
    assert.equal(cached.versions,1);
    assert.equal(cached.hasOcr,false);
    console.log(JSON.stringify({engine:name,updatedFromLiveV22:true,offlineShell:true,...cached}));
  } finally {
    await browser?.close();
    await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});
  }
}
