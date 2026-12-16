import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

const paths = new Map([
  ['/', ['text/html', '<!doctype html><title>Synthetic MANZIL app</title>']],
  ['/inspect', ['text/html', '<!doctype html><title>Synthetic notification inspector</title>']],
  ['/entry.js', ['text/javascript', "import { registerPushHandlers } from '/worker.mjs'; registerPushHandlers(self);"]],
  ['/worker.mjs', ['text/javascript', await readFile(new URL('./worker.mjs',import.meta.url))]],
  ['/manzil-192.png', ['image/png', await readFile(new URL('../../public/manzil-192.png',import.meta.url))]],
]);
const server = createServer((req,res)=>{
  const file = paths.get(req.url);
  if (!file) return res.writeHead(404).end();
  return res.writeHead(200,{'Content-Type':file[0],'Cache-Control':'no-store'}).end(file[1]);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch(process.env.MANZIL_CHROME ? {executablePath:process.env.MANZIL_CHROME} : {});
  const context = await browser.newContext();
  await context.grantPermissions(['notifications'],{origin});
  const app = await context.newPage();
  const inspector = await context.newPage();
  await inspector.goto(origin+'/inspect');
  const cdp = await context.newCDPSession(inspector);
  let registrationId;
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({registrations})=>{
    const matching = registrations.find(entry=>entry.scopeURL===origin+'/' && !entry.isDeleted);
    if (matching) registrationId = matching.registrationId;
  });
  await cdp.send('ServiceWorker.enable');
  await app.goto(origin);
  await app.evaluate(async()=>{
    await navigator.serviceWorker.register('/entry.js',{type:'module'});
    await navigator.serviceWorker.ready;
  });
  assert.ok(registrationId);
  await app.close();
  const tag='manzil-'+'b'.repeat(64);
  const data=JSON.stringify({version:1,id:'b'.repeat(64),body:'Private data not rendered',route:'https://example.test'});
  const collect = ()=>inspector.evaluate(async tag=>{
    const registration = await navigator.serviceWorker.getRegistration('/');
    return (await registration.getNotifications({tag})).map(({title,body})=>({title,body}));
  },tag);
  for(let delivery=0; delivery<2; ++delivery) {
    await cdp.send('ServiceWorker.deliverPushMessage',{origin,registrationId,data});
    await inspector.waitForFunction(async tag=>{
      const registration=await navigator.serviceWorker.getRegistration('/');
      return (await registration.getNotifications({tag})).length===1;
    },tag,{timeout:15000});
    assert.deepEqual(await collect(),[{title:'منزل',body:'لديك تحديث جديد.'}]);
  }
  console.log('Synthetic push reached an active Chromium worker after the app tab closed. The browser registered one generic notification.');
} finally {
  await browser?.close();
  await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});
}
