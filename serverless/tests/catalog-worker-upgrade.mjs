import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium, devices, expect, webkit } from '@playwright/test';

const before=resolve(process.env.MANZIL_WORKER_BASELINE);
const after=resolve(process.env.MANZIL_WORKER_CANDIDATE ?? 'dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const stamp=async dir=>(await readFile(resolve(dir,'service-worker.js'),'utf8'))
  .match(/(?:const version = |const cacheName = prefix \+ )'([0-9a-f]+)'/)[1];
const baseline=await stamp(before), candidate=await stamp(after);
assert.notEqual(baseline,candidate);
const digest=async (dir,file)=>createHash('sha256').update(await readFile(resolve(dir,file))).digest('hex');
const probes=await Promise.all(['index.html','app.js','style.css','photo-credits.html'].map(async file=>({
  file, oldDigest:await digest(before,file), newDigest:await digest(after,file),
})));
const probe=probes.find(({oldDigest,newDigest})=>oldDigest!==newDigest);
assert.ok(probe,'An eager asset must differ between the test releases');
let served=before, disconnected=false, mismatched=false;
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
  if (disconnected || !/^[a-z0-9._-]+$/i.test(file)) return res.writeHead(503).end();
  try {
    const directory=mismatched && file===probe.file?before:served;
    const body=await readFile(resolve(directory,file));
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base='http://127.0.0.1:'+server.address().port+'/';

async function waitForRelease(page, id, newRelease) {
  await expect.poll(async()=>page.evaluate(async ({id,newRelease,probe})=>{
    const registration=await navigator.serviceWorker.getRegistration();
    const controller=navigator.serviceWorker.controller;
    if(!registration || !controller || controller!==registration.active || controller.state!=='activated')return false;
    const cacheName='manzil-static-'+id;
    const cached=await caches.match(new URL(probe.file,location.href),{cacheName});
    if(!cached)return false;
    const bytes=await crypto.subtle.digest('SHA-256',await cached.arrayBuffer());
    const hash=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(hash!==(newRelease?probe.newDigest:probe.oldDigest))return false;
    if(!newRelease)return true;
    const channel=new MessageChannel();
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{channel.port1.close();resolve(false);},350);
      channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data===id);};
      controller.postMessage('manzil:release',[channel.port2]);
    });
  },{id,newRelease,probe}).catch(error=>{
    if(/context was destroyed/i.test(error.message))return false;
    throw error;
  }),{timeout:20000}).toBe(true);
}

async function offlineInFreshTab(context, newRelease, label) {
  disconnected=true;
  const page=await context.newPage();
  try {
    await page.goto(base+'?probe='+label);
    await page.locator('#login').waitFor({state:'visible'});
    const result=await page.evaluate(async file=>{
      const response=await fetch('./'+file,{cache:'no-store'});
      const bytes=await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
      const hash=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
      const names=await caches.keys();
      let worker=null;
      const controller=navigator.serviceWorker.controller;
      if (controller) {
        const chan=new MessageChannel();
        worker=await new Promise(resolve=>{
          chan.port1.onmessage=event=>resolve(event.data);
          setTimeout(()=>resolve(null),350);
          controller.postMessage('manzil:release',[chan.port2]);
        });
      }
      return {status:response.status,hash,names,worker};
    },probe.file);
    console.log(label,JSON.stringify(result));
    assert.deepEqual([result.status,result.hash],[200,newRelease?probe.newDigest:probe.oldDigest],label);
  } finally { await page.close(); disconnected=false; }
}

try {
  for (const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]) {
    served=before;
    const browser=await engine.launch(name==='Chromium' && process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{});
    try {
      const context=await browser.newContext(devices['iPhone 13']);
      await context.route(url=>url.hostname!=='127.0.0.1',route=>route.abort());
      const page=await context.newPage();
      await page.goto(base);
      await page.evaluate(()=>navigator.serviceWorker.ready);
      await waitForRelease(page,baseline,false);
      await offlineInFreshTab(context,false,'baseline');
      served=after;
      mismatched=true;
      const installState=await page.evaluate(async()=>{
        const registration=await navigator.serviceWorker.getRegistration();
        const result=new Promise(resolve=> {
          registration.addEventListener('updatefound',()=>{
            const worker=registration.installing;
            worker.addEventListener('statechange',()=>{
              if (worker.state==='redundant' || worker.state==='activated') resolve(worker.state);
            });
          },{once:true});
          setTimeout(()=>resolve('timeout'),10000);
        });
        await registration.update();
        return result;
      });
      assert.equal(installState,'redundant');
      await waitForRelease(page,baseline,false);
      mismatched=false;
      await page.evaluate(()=>navigator.serviceWorker.getRegistration().then(registration=>registration.update()))
        .catch(error=>{if(!/context was destroyed/i.test(error.message))throw error;});
      await waitForRelease(page,candidate,true);
      await offlineInFreshTab(context,true,'upgraded');
      served=before;
      await page.evaluate(()=>navigator.serviceWorker.getRegistration().then(registration=>registration.update()))
        .catch(error=>{if(!/context was destroyed/i.test(error.message))throw error;});
      await waitForRelease(page,baseline,false);
      await offlineInFreshTab(context,false,'rollback');
      console.log(name+' rejected a mixed release and passed offline upgrade and rollback');
    } finally { await browser.close(); }
  }
} finally {
  server.closeAllConnections();
  await new Promise(done=>server.close(done));
}
