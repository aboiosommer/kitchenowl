import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium, webkit, devices, expect } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, deleteField, getDocFromServer, setDoc, updateDoc } from 'firebase/firestore';
import { publishRelease } from '../ops/publish-release.mjs';

const projectId = 'demo-manzil';
const authHost = 'http://127.0.0.1:9099';
let env;
let server;
let base;
let members;

async function localAccount(role) {
  const email = role + '-' + randomUUID() + '@example.test';
  const password = randomUUID();
  const response = await fetch(authHost + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-manzil-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
  });
  assert.equal(response.ok, true, 'The local Auth emulator must create the synthetic account');
  const { localId } = await response.json();
  return { email, password, uid: localId };
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run under Firebase emulators:exec');
  env = await initializeTestEnvironment({
    projectId, firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url,'http://127.0.0.1').pathname;
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!/^(?:catalog-media\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(file)) return response.writeHead(404).end();
    const extension = file.split('.').at(-1);
    const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json',
      webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', webp: 'image/webp' };
    try {
      const asset = await readFile('.test-dist/' + file);
      response.writeHead(200, { 'Content-Type': mime[extension] ?? 'application/octet-stream' }).end(asset);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  members = await Promise.all(['alpha', 'bravo', 'outsider'].map(localAccount));
});

after(async () => {
  await env?.cleanup();
  server?.closeAllConnections();
  if (server) await new Promise(resolve => server.close(resolve));
});

async function signIn(page, account) {
  await page.waitForFunction(() => typeof document.querySelector('#login')?.onsubmit === 'function');
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#login button[type=submit]').click();
}

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
  test(name + ' uses session or remembered authentication and clears both on explicit sign-out', {timeout: 90000}, async()=> {
    await env.clearFirestore();
    const user=await localAccount('persistence');
    await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'households/home'),{memberUids:[user.uid,members[1].uid]}));
    const browser=await engine.launch(name==='Chromium' && process.env.MANZIL_CHROME ? {executablePath:process.env.MANZIL_CHROME} : {});
    try {
      const context=await browser.newContext(devices['iPhone 13']);
      const page=await context.newPage();
      await page.goto(base);
      await expect(page.locator('#guestLanguage')).toHaveText('English');
      await page.locator('#guestLanguage').click();
      await expect(page.locator('#guestLanguage')).toHaveText('العربية');
      await page.locator('#guestLanguage').click();
      await expect(page.locator('#guestLanguage')).toHaveText('English');
      await page.locator('#guestLanguage').click();
      async function stored(tab) {
        return tab.evaluate(()=>[sessionStorage,localStorage].map(storage=>
          Object.keys(storage).some(key=>key.startsWith('firebase:authUser:')&&storage.getItem(key)!==null)));
      }
      async function signOut(tab) {
        await tab.locator('[data-tab=account]').click();
        await tab.locator('#openLogout').click();
        await tab.locator('#logoutDialog button[value=logout]').click();
        await expect(tab.locator('#login')).toBeVisible();
      }
      await expect(page.locator('#rememberMe')).not.toBeChecked();
      await page.locator('#forgotPassword').click();
      await expect(page.locator('#resetHeading')).toHaveText('Reset your password');
      await page.locator('#backLogin').click();
      await signIn(page,user);
      await expect(page.locator('#connection')).toHaveText('Connected',{timeout:20000});
      assert.deepEqual(await stored(page),[true,false]);
      await page.reload();
      await expect(page.locator('#connection')).toHaveText('Connected',{timeout:20000});
      const unrelatedTab=await context.newPage();
      await unrelatedTab.goto(base);
      await expect(unrelatedTab.locator('#login')).toBeVisible();
      assert.deepEqual(await stored(unrelatedTab),[false,false]);
      await unrelatedTab.close();
      await signOut(page);
      assert.deepEqual(await stored(page),[false,false]);

      await page.locator('#rememberMe').check();
      await signIn(page,user);
      await expect(page.locator('#connection')).toHaveText('Connected',{timeout:20000});
      assert.deepEqual(await stored(page),[false,false]);
      const durableState=await context.storageState({indexedDB:true});
      assert.equal(await page.evaluate(()=>new Promise((resolve,reject)=>{
        const open=indexedDB.open('firebaseLocalStorageDb');
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
          const db=open.result;
          const read=db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys();
          read.onerror=()=>{db.close();reject(read.error);};
          read.onsuccess=()=>{db.close();resolve(read.result.some(key=>String(key).startsWith('firebase:authUser:')));};
        };
      })),true);
      await context.close();
      const relaunched=await browser.newContext({...devices['iPhone 13'],storageState:durableState});
      const reopened=await relaunched.newPage();
      await reopened.goto(base);
      await expect(reopened.locator('#connection')).toHaveText('Connected',{timeout:20000});
      await signOut(reopened);
      assert.deepEqual(await stored(reopened),[false,false]);
      await reopened.reload();
      await expect(reopened.locator('#login')).toBeVisible();
      await expect(reopened.locator('#rememberMe')).not.toBeChecked();
      const reopenedAgain=await relaunched.newPage();
      await reopenedAgain.goto(base);
      await expect(reopenedAgain.locator('#login')).toBeVisible();
      assert.deepEqual(await stored(reopenedAgain),[false,false]);
    } finally {
      await browser.close();
    }
  });

  test(name + ' keeps independent Arabic and English preferences and the same stored household records', {timeout: 90000}, async()=>{
    await env.clearFirestore();
    const [owner,partner]=members;
    const item=doc(env.authenticatedContext(owner.uid).firestore(),'households/home/items/localized-fixture');
    await env.withSecurityRulesDisabled(async context=>{
      const database=context.firestore();
      await setDoc(doc(database,'households/home'),{memberUids:[owner.uid,partner.uid]});
      await setDoc(doc(database,item.path),{
        name:'اسم محفوظ', category:'الألبان', quantity:2, unit:'حبة',
        status:'pending', addedBy:owner.uid, updatedAt:new Date(),
      });
    });
    const before=(await getDocFromServer(item)).data();
    const browser=await engine.launch(name==='Chromium' && process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{});
    try {
      const [contextA,contextB]=await Promise.all([browser.newContext(devices['iPhone 13']),browser.newContext(devices['iPhone 13'])]);
      const [a,b]=await Promise.all([contextA.newPage(),contextB.newPage()]);
      await Promise.all([a.goto(base),b.goto(base)]);
      await a.locator('#guestLanguage').click();
      await expect(a.locator('html')).toHaveAttribute('dir','ltr');
      await expect(a.locator('#login h2')).toHaveText('Sign in');
      await expect(a.locator('#showPassword')).toHaveAttribute('aria-label','Show password');
      await a.locator('#resetPassword').click();
      await expect(a.locator('#resetForm h2')).toHaveText('Set a password for the first time');
      await a.locator('#backLogin').click();
      await Promise.all([signIn(a,owner),signIn(b,partner)]);
      await expect(a.locator('#connection')).toHaveText('Connected');
      await expect(b.locator('#connection')).toHaveText('متصل');
      await expect(a.locator('#pending')).toContainText('اسم محفوظ');
      await expect(a.locator('#pending')).toContainText('2 pieces');
      await expect(b.locator('#pending')).toContainText('اسم محفوظ');
      await a.locator('#pending .item-more').click();
      await a.getByRole('button',{name:'Edit item',exact:true}).click();
      await expect(a.locator('#editUnit')).toHaveValue('حبة');
      await expect(a.locator('#editUnit option:checked')).toHaveText('piece');
      await a.locator('#closeItemActions').click();
      await a.locator('[data-tab=account]').click();
      await a.locator('#accountLanguage').selectOption('ar');
      await expect(a.locator('#connection')).toHaveText('متصل');
      await a.locator('#accountLanguage').selectOption('en');
      await expect(a.locator('#connection')).toHaveText('Connected');
      await expect(a.locator('#profileRole')).toContainText('Member');
      await a.locator('[data-tab=catalog]').click();
      await a.locator('#search').fill('Tea');
      await a.locator('#search').blur();
      await expect(a.locator('.favorite-filter')).toContainText('Favorites only');
      await expect(a.getByRole('button',{name:'Tea',exact:true})).toBeVisible();
      await expect(a.getByRole('button',{name:'Quick add: Tea',exact:true})).toBeVisible();
      await a.reload();
      await expect(a.locator('#connection')).toHaveText('Connected');
      await expect(a.locator('html')).toHaveAttribute('dir','ltr');
      await a.locator('[data-tab=account]').click();
      await a.locator('#openLogout').click();
      await a.locator('#logoutDialog button[value=logout]').click();
      await expect(a.locator('#login')).toBeVisible();
      await signIn(a,partner);
      await expect(a.locator('#connection')).toHaveText('متصل');
      await a.locator('[data-tab=account]').click();
      await a.locator('#openLogout').click();
      await a.locator('#logoutDialog button[value=logout]').click();
      await expect(a.locator('#login')).toBeVisible();
      await signIn(a,owner);
      await expect(a.locator('#connection')).toHaveText('Connected');
      assert.deepEqual((await getDocFromServer(item)).data(),before,'language changes preserve the exact shared document');
    } finally {
      await browser.close();
    }
  });

  test(name + ' adds a variety and the generic product as separate purchases', {timeout:90000}, async()=>{
    await env.clearFirestore();
    const [owner,partner]=members;
    await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'households/home'),{memberUids:[owner.uid,partner.uid]}));
    const browser=await engine.launch(name==='Chromium'&&process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{});
    try {
      const context=await browser.newContext(devices['iPhone 13']);
      const page=await context.newPage();
      await page.goto(base);
      await page.locator('#guestLanguage').click();
      await signIn(page,owner);
      await expect(page.locator('#connection')).toHaveText('Connected',{timeout:20000});
      await page.locator('[data-tab=catalog]').click();
      await page.locator('#search').fill('Onion');
      await page.locator('#search').blur();
      await page.getByRole('button',{name:'Onion',exact:true}).click();
      await page.locator('#browseVariants').click();
      await expect(page.locator('#variantChoices')).toContainText('White onion');
      await page.locator('#variantChoices').getByRole('button',{name:'Red onion',exact:true}).click();
      await expect(page.locator('#chosenName')).toHaveText('Red onion');
      await page.locator('#quantityForm button[type=submit]').click();
      await expect(page.getByRole('button',{name:'Quick add: Onion',exact:true})).toBeEnabled();
      await page.getByRole('button',{name:'Quick add: Onion',exact:true}).click();
      await page.locator('[data-tab=shopping]').click();
      await expect(page.locator('#pending article')).toHaveCount(2,{timeout:15000});
      const db=env.authenticatedContext(partner.uid).firestore();
      const [variant,generic]=await Promise.all([
        getDocFromServer(doc(db,'households/home/items/variant_onion_red')),
        getDocFromServer(doc(db,'households/home/items/onion')),
      ]);
      assert.equal(variant.data().name,'بصل أحمر');
      assert.equal(generic.exists(),true);
    } finally {
      await browser.close();
    }
  });

  test(name + ' registers a barcode for a catalog variant and shares the private mapping', {timeout:90000}, async()=>{
    await env.clearFirestore();
    const [owner,partner]=members;
    await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),'households/home'),{memberUids:[owner.uid,partner.uid]}));
    const browser=await engine.launch(name==='Chromium'&&process.env.MANZIL_CHROME?{executablePath:process.env.MANZIL_CHROME}:{});
    try {
      const first=await browser.newContext(devices['iPhone 13']);
      const second=await browser.newContext(devices['iPhone 13']);
      await first.addInitScript(()=>{
        Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
          throw new DOMException('Fixture denies camera permission','NotAllowedError');
        }});
      });
      const a=await first.newPage(), b=await second.newPage();
      for(const [page,member] of [[a,owner],[b,partner]]){
        await page.goto(base);
        await page.locator('#guestLanguage').click();
        await signIn(page,member);
        await expect(page.locator('#connection')).toHaveText('Connected',{timeout:20000});
        await page.locator('[data-tab=catalog]').click();
        const scan=page.getByRole('button',{name:'Scan barcode',exact:true});
        await expect(scan).toHaveAttribute('aria-controls','barcodeDialog');
        assert.ok(await scan.evaluate(el=>el.parentElement.querySelector('#search')));
        await scan.click();
        await expect(page.locator('#barcodeDialog')).toBeVisible();
      }
      const lookup=async(page,value)=>{
        await page.locator('#barcodeValue').fill(value);
        await page.locator('#barcodeManual button[type=submit]').click();
      };
      await a.locator('#barcodeCamera').click();
      await expect(a.locator('#barcodeStatus')).toHaveText('Camera unavailable. Enter the barcode manually.');
      await lookup(a,'2000000000009');
      await expect(a.locator('#barcodeStatus')).toHaveText('Check the barcode format and check digit.');
      await lookup(a,'6271002107989');
      await expect(a.locator('#barcodeStatus')).toHaveText('Verified Kuwait catalogue package.');
      await expect(a.locator('#barcodeDescription')).toContainText('6 × 200 g');
      await expect(a.locator('#barcodeRegistration')).toBeHidden();
      const householdDb=env.authenticatedContext(owner.uid).firestore();
      assert.equal((await getDocFromServer(doc(householdDb,'households/home/barcodes/06271002107989'))).exists(),false);
      await lookup(a,'٢٠٠٠٠٠٠٠٠٠٠٠٨');
      await expect(a.locator('#barcodeRegistration')).toBeVisible({timeout:12000});
      await expect(a.locator('#barcodeCanonical')).toHaveText('02000000000008');
      await a.locator('#barcodeProductSearch').fill('Red onion');
      await a.locator('#barcodeProduct').selectOption('variant_onion_red',{timeout:15000});
      await a.locator('#barcodeNameAr').fill('بصل أحمر معبأ');
      await a.locator('#barcodeNameEn').fill('Packed red onion');
      await a.locator('#barcodeBrand').fill('Private fixture label');
      await a.locator('#barcodeSize').fill('250');
      await a.locator('#saveBarcode').click();
      assert.equal((await getDocFromServer(doc(householdDb,'households/home/barcodes/02000000000008'))).exists(),false);
      await a.locator('#barcodeConfirm').check();
      await a.locator('#saveBarcode').click();
      await expect(a.locator('#barcodeDescription')).toContainText('Private fixture label',{timeout:20000});
      await lookup(b,'02000000000008');
      await expect(b.locator('#barcodeDescription')).toContainText('Packed red onion',{timeout:15000});
      await expect(b.locator('#barcodeStatus')).toHaveText('Private household package.');
      await b.locator('#barcodeAdd').click();
      await expect(b.locator('#chosenName')).toHaveText('Red onion');
      const stored=await getDocFromServer(doc(env.authenticatedContext(partner.uid).firestore(),'households/home/barcodes/02000000000008'));
      assert.equal(stored.data().createdBy,owner.uid);
      assert.equal(stored.data().genericId,'variant_onion_red');
    } finally {
      await browser.close();
    }
  });

  test(name + ' opens only authorized tenant routes and resets the visible household on navigation', { timeout: 45000 }, async () => {
    await env.clearFirestore();
    const [owner,other,outsider]=members;
    await env.withSecurityRulesDisabled(async context=>{
      const db=context.firestore();
      for (const [household,user,label,member] of [
        ['east',owner,'البيت الشرقي',other], ['west',outsider,'البيت الغربي',other],
      ]) {
        const path='households/'+household;
        const roster={
          schema:1,ownerUid:user.uid,lastChangedUid:user.uid,updatedAt:new Date(),members:{
            [user.uid]:{name:'Fixture owner',role:'owner',invitationId:null},
            [member.uid]:{name:'Fixture member',role:'member',invitationId:null},
          },
        };
        await setDoc(doc(db,path,'access','roster'),roster);
        await setDoc(doc(db,path,'settings','profile'),{name:label});
        await setDoc(doc(db,path,'items','fixture'),{name:label+' · عنصر خاص',category:'اختبار',quantity:1,unit:'حبة',
          status:'pending',addedBy:user.uid,updatedAt:new Date()});
      }
      await setDoc(doc(db,'householdDirectories',other.uid),{householdIds:['east','west','private']});
    });
    const browser=await engine.launch(name==='Chromium' && process.env.MANZIL_CHROME
      ? {executablePath:process.env.MANZIL_CHROME} : {});
    try {
      const context=await browser.newContext(name==='WebKit'?devices['iPhone 13']:{viewport:{width:390,height:844}});
      const page=await context.newPage();
      let releaseBundle;
      const bundleReady = new Promise(resolve => { releaseBundle = resolve; });
      await page.route('**/app.js', async route => {
        await bundleReady;
        await route.continue();
      }, { times: 1 });
      const submit=page.locator('#login button[type=submit]');
      try {
        await page.goto(base+'/?household=east', { waitUntil: 'commit' });
        await page.locator('#email').fill(other.email);
        await page.locator('#password').fill(other.password);
        await expect(submit).toBeDisabled();
      } finally {
        releaseBundle();
      }
      await expect(submit).toBeEnabled();
      await expect(page.locator('#email')).toHaveValue(other.email);
      assert.equal(await page.locator('#password').inputValue() === other.password, true,
        'The initial guest callback preserves the password typed while the page was loading');
      await submit.click();
      await expect(page.locator('#householdLabel')).toHaveText('البيت الشرقي');
      await expect(page.locator('#pending')).toContainText('البيت الشرقي');
      await page.locator('[data-tab="account"]').click();
      await page.locator('#openHouseholdPicker').click();
      await expect(page.locator('#householdChoices').getByRole('link')).toHaveCount(2);
      await page.locator('#householdChoices').getByRole('link',{name:'البيت الغربي'}).click();
      await expect(page.locator('#householdLabel')).toHaveText('البيت الغربي');
      await expect(page.locator('#pending')).toContainText('البيت الغربي');
      await expect(page.locator('#pending')).not.toContainText('البيت الشرقي');
      await page.locator('[data-tab="account"]').click();
      await page.locator('#openFamily').click();
      await expect(page.locator('#familyList')).toContainText('Fixture member');
      await page.locator('#closeFamily').click();
      await expect(page.locator('#familyDialog')).toBeHidden();
      await env.withSecurityRulesDisabled(context=>updateDoc(doc(context.firestore(),'households/west/access/roster'),
        'members.'+other.uid,deleteField()));
      await expect(page.locator('#gateHeading')).toHaveText('الحساب غير مصرح له',{timeout:15000});
      await expect(page.locator('#home')).toBeHidden();
      await expect(page.locator('#pending')).toBeEmpty();
      await page.goto(base+'/?household=east&household=west');
      await expect(page.locator('#gateHeading')).toHaveText('رابط البيت غير صالح');
      await expect(page.locator('#home')).toBeHidden();
      await page.goto(base+'/?household=missing');
      await expect(page.locator('#gateHeading')).toHaveText('الحساب غير مصرح له',{timeout:15000});
      await expect(page.locator('#home')).toBeHidden();
      await expect(page.locator('#pending')).toBeEmpty();
    } finally {
      await browser.close();
    }
  });

  test(name + ' household workflow, isolation and mobile PWA', { timeout: 180000 }, async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), 'households/home'), {
      memberUids: members.slice(0, 2).map(member => member.uid),
    }));
    const browser = await engine.launch(name === 'Chromium' && process.env.MANZIL_CHROME
      ? { executablePath: process.env.MANZIL_CHROME } : {});
    try {
      const options = name === 'WebKit' ? devices['iPhone 13'] : { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
      const contextA = await browser.newContext(options);
      const contextB = await browser.newContext(options);
      const a = await contextA.newPage();
      const b = await contextB.newPage();
      await Promise.all([a.goto(base), b.goto(base)]);
      await expect(a.locator('html')).toHaveAttribute('lang', 'ar');
      await expect(a.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(a.locator('link[rel=apple-touch-icon]')).toHaveAttribute('href', './manzil-180.png');
      assert.equal(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const manifest = await (await a.request.get(base + '/manifest.webmanifest')).json();
      assert.equal(manifest.display, 'standalone');
      for (const size of [180, 192, 512]) {
        const png = await (await a.request.get(base + '/manzil-' + size + '.png')).body();
        assert.equal(png.readUInt32BE(16), size);
        assert.equal(png.readUInt32BE(20), size);
      }
      await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));

      await a.locator('#resetPassword').click();
      await a.locator('#resetEmail').fill(members[0].email);
      await a.locator('#resetForm button[type=submit]').click();
      await expect(a.locator('#notice')).toContainText('رابط تعيين كلمة المرور');
      await a.locator('#backLogin').click();
      await signIn(a, { ...members[0], password: randomUUID() });
      await expect(a.locator('#notice')).toContainText('تعذر تسجيل الدخول');
      await Promise.all([signIn(a, members[0]), signIn(b, members[1])]);
      await expect(a.locator('#connection')).toContainText('متصل');
      await expect(b.locator('#connection')).toContainText('متصل');
      for (const [page, displayName, username] of [[a, 'نور الاختبار', 'noor_qa'], [b, 'راشد الاختبار', '']]) {
        await page.locator('[data-tab=account]').click();
        await page.locator('#displayName').fill(displayName);
        if (username) await page.locator('#householdUsername').fill(username);
        await page.locator('#saveDisplayName').click();
        await expect(page.locator('#accountProfileName')).toHaveText(displayName);
        await expect(page.locator('#profileAvatarIcon')).toBeHidden();
        await expect(page.locator('#profileInitial')).toBeVisible();
        assert.ok((await page.viewportSize())?.width <= 430, 'Identity screenshots must use a phone viewport');
        await expect(page.locator('.account-card')).not.toContainText('@example.test');
        if (username) await expect(page.locator('#accountUsername')).toHaveText('@'+username);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        if (username && process.env.MANZIL_IDENTITY_SCREENSHOTS) {
          await page.screenshot({path:process.env.MANZIL_IDENTITY_SCREENSHOTS+'/identity-'+name.toLowerCase()+'.png',animations:'disabled'});
        }
      }
      await b.locator('[data-tab=shopping]').click();
      await a.locator('[data-tab=catalog]').click();
      await expect(a.locator('#cards .product')).toHaveCount(28);
      const initialProduct = await a.locator('#cards .product-name').first().textContent();
      await a.locator('#catalogMore').click();
      await expect(a.locator('#cards .product')).toHaveCount(28);
      await expect(a.locator('#cards .product-name').first()).not.toHaveText(initialProduct);
      await a.locator('#catalogPrevious').click();
      await expect(a.locator('#cards .product-name').first()).toHaveText(initialProduct);
      await a.locator('#categories').getByRole('button',{name:'الخضار والأعشاب',exact:true}).click();
      await expect(a.locator('#subcategory')).toBeVisible();
      await a.locator('#subcategory').selectOption('vegetables/fruiting');
      await a.locator('#search').fill('بندورة');
      await expect(a.locator('#cards .product-name')).toHaveText(['طماطم', 'طماطم روما']);
      const thumbnail = a.locator('#cards .product').filter({
        has:a.locator('[data-favorite=tomatoes]'),
      }).locator('.catalog-thumbnail-image');
      await expect(thumbnail).toHaveAttribute('loading','lazy');
      await expect(thumbnail).toBeVisible();
      await a.getByRole('button',{name:'إضافة سريعة: طماطم',exact:true}).click();
      await expect(b.locator('#pending')).toContainText('طماطم');
      await expect(a.locator('#cards')).toContainText('في القائمة');
      await expect(a.locator('#notificationCount')).toBeHidden();
      await expect(b.locator('#notificationCount')).toBeVisible({timeout:15000});
      await b.locator('#openNotifications').click();
      const alerts=b.locator('#notificationItems');
      const tomato=alerts.locator('article').filter({hasText:'طماطم'});
      await expect(tomato).toContainText('نور الاختبار');
      await expect(tomato).toHaveClass(/notification-unread/);
      assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if(process.env.MANZIL_NOTIFICATION_SCREENSHOTS)
        await b.screenshot({path:process.env.MANZIL_NOTIFICATION_SCREENSHOTS+'/'+name.toLowerCase()+'-notifications.png',animations:'disabled'});
      await tomato.getByRole('button',{name:'تمييز كمقروء'}).click();
      await expect(tomato).not.toHaveClass(/notification-unread/);
      await expect(b.locator('#notificationCount')).toBeHidden();
      await tomato.getByRole('button',{name:/طماطم/}).click();
      await expect(b.locator('#notificationDialog')).not.toBeVisible();
      await expect(b.locator('#activityScope')).toContainText('طماطم');
      await expect(b.locator('#activityScope')).toBeFocused();
      await expect(b.locator('#activity')).toContainText('نور الاختبار',{timeout:15000});
      await b.locator('[data-tab=shopping]').click();
      await a.locator('#categories').getByRole('button',{name:'الكل',exact:true}).click();
      await a.locator('#search').fill('');
      await a.locator('#openCustom').click();
      await a.locator('#customName').fill('شاي اختبار');
      await a.locator('#customForm button[type=submit]').click();
      await a.locator('#presets').getByRole('button', { name: '٢', exact: true }).click();
      await a.locator('#unit').selectOption('علبة');
      await a.locator('#quantityForm button[type=submit]').click();
      const pending = b.locator('#pending article').filter({ hasText: 'شاي اختبار' });
      await expect(pending).toContainText('٢ علبة');
      await expect(pending).toContainText('نور الاختبار');
      await a.getByRole('button', { name: 'المفضلة: شاي اختبار' }).click();
      await a.locator('label.favorite-filter').click();
      await expect(a.locator('#favoritesOnly')).toBeChecked();
      await expect(a.locator('#cards .product')).toHaveCount(1);
      const optionsButton=pending.getByRole('button',{name:'إجراءات شاي اختبار'});
      await optionsButton.click();
      await b.getByRole('button',{name:'تعديل الغرض',exact:true}).click();
      await b.locator('#editPriority').selectOption('urgent');
      await b.locator('#editNotes').fill('يُشترى من السوق');
      await b.locator('#saveItemAction').click();
      await expect(pending).toContainText('عاجلة');
      await optionsButton.click();
      await b.getByRole('button',{name:'تأجيل',exact:true}).click();
      await b.locator('#postponeWhen').selectOption('none');
      await b.locator('#saveItemAction').click();
      await expect(pending).toHaveCount(0);
      await b.locator('[data-list-view=postponed]').click();
      const postponed=b.locator('#postponed article').filter({hasText:'شاي اختبار'});
      await expect(postponed).toContainText('بلا موعد');
      await postponed.getByRole('button',{name:'إجراءات شاي اختبار'}).click();
      await b.getByRole('button',{name:'إلغاء الغرض',exact:true}).click();
      await b.locator('#cancelReason').selectOption('at_home');
      await b.locator('#saveItemAction').click();
      await b.locator('[data-list-view=cancelled]').click();
      const cancelled=b.locator('#cancelled article').filter({hasText:'شاي اختبار'});
      await expect(cancelled).toContainText('متوفر في المنزل');
      await cancelled.getByRole('button',{name:'إجراءات شاي اختبار'}).click();
      await b.getByRole('button',{name:'إعادة إلى القائمة'}).click();
      await b.locator('[data-list-view=pending]').click();
      await expect(pending).toContainText('عاجلة');
      await pending.getByRole('button', { name: 'تم الشراء' }).click();
      await a.locator('[data-tab=history]').click();
      await b.locator('[data-tab=history]').click();
      await b.locator('#showCompleted').click();
      await expect(a.locator('#completed')).toContainText('راشد الاختبار');
      await expect(b.locator('#completed')).toContainText('راشد الاختبار');
      await b.locator('#completed').getByRole('button', { name: 'تراجع' }).click();
      await b.locator('[data-tab=shopping]').click();
      await expect(pending).toContainText('٢ علبة');
      await pending.getByRole('button', { name: 'تم الشراء' }).click();
      await expect(a.locator('#completed')).toContainText('راشد الاختبار');
      await a.locator('[data-tab=catalog]').click();
      await a.locator('#cards').getByRole('button', { name: 'شاي اختبار', exact: true }).click();
      await a.locator('#presets').getByRole('button', { name: '٥', exact: true }).click();
      await a.locator('#unit').selectOption('غرام');
      await a.locator('#quantityForm button[type=submit]').click();
      await expect(pending).toContainText('٥ غرام');
      await a.locator('[data-tab=history]').click();
      await a.locator('#loadArchive').click();
      await expect(a.locator('#archive article')).toHaveCount(1);
      await expect(a.locator('#archive')).toContainText('٢ علبة');
      await expect(a.locator('#archive')).toContainText('راشد الاختبار');
      await a.locator('#showActivity').click();
      await expect(a.locator('#activity')).toContainText('إلغاء · شاي اختبار');
      await expect(a.locator('#activity')).toContainText('راشد الاختبار');
      await expect(a.locator('#activity')).toContainText('نور الاختبار');
      await a.locator('#openNotifications').click();
      await a.locator('#notificationSettings summary').click();
      await a.locator('#notificationPreferences [name=self]').check();
      await a.locator('#notificationPreferences button[type=submit]').click();
      await expect(a.locator('#notificationItems')).toContainText('نور الاختبار');
      await a.locator('#readAllNotifications').click();
      await expect(a.locator('#notificationItems .notification-unread')).toHaveCount(0);
      await a.locator('#closeNotifications').click();

      await contextB.setOffline(true);
      await expect(b.locator('#connection')).toContainText('انقطع الاتصال');
      await expect(pending.getByRole('button',{name:'تم الشراء'})).toBeDisabled();
      await contextB.setOffline(false);
      await expect(b.locator('#connection')).toContainText('متصل');
      await expect(pending.getByRole('button',{name:'تم الشراء'})).toBeEnabled();
      await pending.getByRole('button',{name:'تم الشراء'}).click();
      await a.locator('[data-tab=catalog]').click();
      await a.locator('[data-catalog-view=recent]').click();
      await expect(a.locator('#cards')).toContainText('شاي اختبار');
      await a.locator('[data-catalog-view=frequent]').click();
      await expect(a.locator('#cards')).toContainText('مرات الشراء: ٢');
      await a.locator('[data-tab=account]').click();
      await a.locator('#openLogout').click();
      await a.locator('#logout').click();
      await expect(a.locator('#home')).toBeHidden();
      await signIn(a, members[2]);
      await expect(a.locator('#notice')).toContainText('غير مصرح');
      await expect(a.locator('#pending')).toBeEmpty();
      await expect(a.locator('#archive')).toBeEmpty();
      await a.locator('#gateLogout').click();
      await signIn(a, members[1]);
      await expect(a.locator('#connection')).toContainText('متصل');
      await a.locator('[data-tab=catalog]').click();
      await a.locator('label.favorite-filter').click();
      await expect(a.locator('#favoritesOnly')).toBeChecked();
      await expect(a.locator('#cards .product')).toHaveCount(0);
    } finally {
      await browser.close();
    }
  });

  test(name + ' displays Arabic release notifications, persists per-user read state, and renders mobile RTL', {timeout: 60000}, async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'households/home'), { memberUids: [members[0].uid, members[1].uid] }));
    await publishRelease({
      releaseId: 'v2-7-1-test',
      version: '2.7.1',
      publishedAt: new Date(Date.now() - 60000).toISOString(),
      titleAr: 'تحسين استقرار تسجيل الدخول',
      summaryAr: 'يعزز التحديث موثوقية تهيئة المصادقة ويحفظ المدخلات.',
      improvementsAr: ['منع الإرسال قبل اكتمال تهيئة الجلسة'],
      fixesAr: ['تثبيت حقول الإدخال أثناء التحميل البطيء'],
    }, { emulator: true, project: projectId });

    const browser = await engine.launch(name === 'Chromium' && process.env.MANZIL_CHROME ? { executablePath: process.env.MANZIL_CHROME } : {});
    try {
      const ctxA = await browser.newContext(name === 'WebKit' ? devices['iPhone 13'] : { viewport: { width: 390, height: 844 } });
      const pageA = await ctxA.newPage();
      await pageA.goto(base);
      await signIn(pageA, members[0]);
      await expect(pageA.locator('#notificationCount')).toHaveText('١', { timeout: 15000 });
      await pageA.locator('#openNotifications').click();
      await expect(pageA.locator('#notificationItems .notification-release')).toContainText('تحسين استقرار تسجيل الدخول');
      await expect(pageA.locator('#notificationItems .notification-release')).toContainText('2.7.1');
      if (process.env.MANZIL_RELEASE_SCREENSHOT_DIR) {
        await pageA.locator('#notificationDialog').screenshot({ path: process.env.MANZIL_RELEASE_SCREENSHOT_DIR + `/release-notifications-${name.toLowerCase()}-ar.png` });
      }
      await pageA.locator('#notificationItems .notification-release .notification-read').click();
      await expect(pageA.locator('#notificationItems .notification-release.notification-unread')).toHaveCount(0);
      await expect(pageA.locator('#notificationCount')).toBeHidden();
      await pageA.reload();
      await expect(pageA.locator('#connection')).toHaveText('متصل', { timeout: 15000 });
      await expect(pageA.locator('#notificationCount')).toBeHidden();

      const ctxB = await browser.newContext(name === 'WebKit' ? devices['iPhone 13'] : { viewport: { width: 390, height: 844 } });
      const pageB = await ctxB.newPage();
      await pageB.goto(base);
      await signIn(pageB, members[1]);
      await expect(pageB.locator('#notificationCount')).toHaveText('١', { timeout: 15000 });
    } finally {
      await browser.close();
    }
  });

  test(name + ' creates a secondary household, manages members/ownership, and captures mobile RTL screenshots', {timeout: 60000}, async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'householdCreationPermits', members[0].uid), {
        householdId: 'H'.repeat(20),
      });
      await setDoc(doc(ctx.firestore(), 'households/home'), { accessMode: 'roster-required' });
      await setDoc(doc(ctx.firestore(), 'households/home/access/roster'), {
        schema: 1, ownerUid: members[0].uid, lastChangedUid: members[0].uid, updatedAt: new Date(),
        members: {
          [members[0].uid]: { name: 'نور الاختبار', role: 'owner', invitationId: null },
          [members[1].uid]: { name: 'راشد الاختبار', role: 'member', invitationId: 'A'.repeat(20) },
        },
      });
    });

    const browser = await engine.launch(name === 'Chromium' && process.env.MANZIL_CHROME ? { executablePath: process.env.MANZIL_CHROME } : {});
    try {
      const ctx = await browser.newContext(name === 'WebKit' ? devices['iPhone 13'] : { viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.goto(base);
      await signIn(page, members[0]);
      await expect(page.locator('#connection')).toHaveText('متصل', { timeout: 15000 });
      await page.locator('[data-tab=account]').click();
      await page.locator('#verifyMemberEmail').click();
      await expect(page.locator('#notice')).toContainText(/أرسلنا رابط تأكيد|البريد الإلكتروني مؤكّد/, { timeout: 10000 });
      if ((await page.locator('#notice').textContent()).includes('أرسلنا رابط تأكيد')) {
        const oobRes = await fetch(authHost + '/emulator/v1/projects/' + projectId + '/oobCodes');
        const { oobCodes } = await oobRes.json();
        const latest = oobCodes.filter(c => c.email === members[0].email && c.requestType === 'VERIFY_EMAIL').at(-1);
        await fetch(authHost + '/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-manzil-api-key', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ oobCode: latest.oobCode }),
        });
      }

      await page.locator('#openFamily').scrollIntoViewIfNeeded();
      await page.locator('#openFamily').click();
      await expect(page.locator('#familyDialog')).toBeVisible();
      await expect(page.locator('#familyList')).toContainText('راشد الاختبار', { timeout: 15000 });
      if (process.env.MANZIL_MULTI_TENANT_SCREENSHOT_DIR) {
        await page.locator('#familyDialog').screenshot({ path: process.env.MANZIL_MULTI_TENANT_SCREENSHOT_DIR + `/multi-tenant-family-${name.toLowerCase()}-ar.png` });
      }
      await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(),'households/home/access/roster'),
        'ownerUid',members[1].uid,
        'members.'+members[0].uid+'.role','member',
        'members.'+members[1].uid+'.role','owner'));
      await expect(page.locator('#familyDialog')).toBeHidden();
      await expect(page.locator('#familyInvitations')).toBeEmpty();
      await page.locator('#openFamily').click();
      await expect(page.locator('#familyList')).toContainText('راشد الاختبار');
      await expect(page.locator('#familyCreateInvite')).toBeHidden();
      await page.locator('#closeFamily').click();

      await page.locator('#openHouseholdPicker').click();
      await page.locator('#createHouseholdSection summary').click();
      if (process.env.MANZIL_MULTI_TENANT_SCREENSHOT_DIR) {
        await page.locator('#householdPicker').screenshot({ path: process.env.MANZIL_MULTI_TENANT_SCREENSHOT_DIR + `/multi-tenant-picker-${name.toLowerCase()}-ar.png` });
      }
      await page.locator('#newHouseholdName').fill('الشاليه');
      await page.locator('#newHouseholdOwnerName').fill('نور');
      await page.locator('#createHouseholdForm button[type=submit]').click();
      await expect(page.locator('#householdLabel')).toHaveText('الشاليه', { timeout: 15000 });
    } finally {
      await browser.close();
    }
  });
}
