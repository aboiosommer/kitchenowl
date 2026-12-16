import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium, webkit, devices, expect } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const projectId = 'demo-manzil';
const authHost = 'http://127.0.0.1:'+(process.env.MANZIL_AUTH_EMULATOR_PORT ?? 9099);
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
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!/^(?:(?:ocr-[0-9a-f]{16}|catalog-media)\/)?[a-zA-Z0-9._-]+$/.test(file)) return response.writeHead(404).end();
    const extension = file.split('.').at(-1);
    const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json',
      webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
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
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#login button[type=submit]').click();
}

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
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
      await page.goto(base+'/?household=east');
      await signIn(page,other);
      await expect(page.locator('#householdLabel')).toHaveText('البيت الشرقي');
      await expect(page.locator('#pending')).toContainText('البيت الشرقي');
      await page.locator('[data-tab="account"]').click();
      await page.locator('#openHouseholdPicker').click();
      await expect(page.locator('#householdChoices').getByRole('link')).toHaveCount(2);
      await page.locator('#householdChoices').getByRole('link',{name:'البيت الغربي'}).click();
      await expect(page.locator('#householdLabel')).toHaveText('البيت الغربي');
      await expect(page.locator('#pending')).toContainText('البيت الغربي');
      await expect(page.locator('#pending')).not.toContainText('البيت الشرقي');
      await page.goto(base+'/?household=east&household=west');
      await expect(page.locator('#gateHeading')).toHaveText('رابط البيت غير صالح');
      await expect(page.locator('#home')).toBeHidden();
      await page.goto(base+'/?household=missing');
      await expect(page.locator('#gateHeading')).toHaveText('الحساب غير مصرح له');
      await expect(page.locator('#home')).toBeHidden();
      await expect(page.locator('#pending')).toBeEmpty();
    } finally {
      await browser.close();
    }
  });

  test(name + ' household workflow, isolation and mobile PWA', { timeout: 170000 }, async () => {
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
      await expect(a.locator('#cards .product')).toHaveCount(1);
      await a.getByRole('button',{name:'إضافة سريعة: طماطم',exact:true}).click();
      await expect(b.locator('#pending')).toContainText('طماطم');
      await expect(a.locator('#cards')).toContainText('في القائمة');
      await expect(a.locator('#notificationCount')).toBeHidden();
      await expect(b.locator('#notificationCount')).toBeVisible();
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
      await expect(b.locator('#activity')).toContainText('نور الاختبار');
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
      await a.locator('#favoritesOnly').check();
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
      await a.locator('#favoritesOnly').check();
      await expect(a.locator('#cards .product')).toHaveCount(0);
      await a.locator('[data-tab=shopping]').click();
      await a.locator('#openBarcode').click();
      await a.locator('#barcodeValue').fill('4006381333932');
      await a.locator('#barcodeManual button[type=submit]').click();
      await expect(a.locator('#barcodeStatus')).toContainText('الرمز غير صالح');
      await a.locator('#barcodeValue').fill('4006381333931');
      await a.locator('#barcodeManual button[type=submit]').click();
      await expect(a.locator('#barcodeMapping')).toBeVisible();
      await a.locator('#barcodeProductSearch').fill('حليب');
      await a.locator('#barcodeProduct').selectOption({index:1});
      await a.locator('#barcodeBrand').fill('Fixture');
      await a.locator('#barcodeSize').fill('100');
      await a.locator('#barcodeMapping button[type=submit]').click();
      await expect(a.locator('#quantityDialog')).toBeVisible();
      await a.locator('#cancelQty').click();
      await a.locator('#openBarcode').click();
      await a.locator('#barcodeValue').fill('4006381333931');
      await a.locator('#barcodeManual button[type=submit]').click();
      await expect(a.locator('#barcodeMatch')).toBeVisible();
      const cameraSupported=await a.evaluate(()=>{
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return false;
        Object.defineProperty(navigator.mediaDevices,'getUserMedia',{
          configurable:true,value:()=>Promise.reject(new DOMException('Synthetic permission denial','NotAllowedError')),
        });
        return true;
      });
      await a.locator('#startBarcodeCamera').click();
      await expect(a.locator('#barcodeStatus')).toContainText(cameraSupported?'تعذر فتح الكاميرا':'الكاميرا غير متاحة هنا');
      await expect(a.locator('#barcodeVideo')).toBeHidden();
      const barcode=await a.evaluate(()=>{
        const code='4006381333931', parity='LGLLGG';
        const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
        const invert=value=>[...value].map(bit=>bit==='0'?'1':'0').join('');
        const leftSide=[...code.slice(1,7)].map((digit,index)=>parity[index]==='L'?left[Number(digit)]:[...invert(left[Number(digit)])].reverse().join('')).join('');
        const rightSide=[...code.slice(7)].map(digit=>invert(left[Number(digit)])).join('');
        const barcode='0'.repeat(15)+'101'+leftSide+'01010'+rightSide+'101'+'0'.repeat(15);
        const canvas=document.createElement('canvas');canvas.width=barcode.length*5;canvas.height=250;
        const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.fillStyle='black';
        [...barcode].forEach((bar,index)=>{if(bar==='1')ctx.fillRect(index*5,35,5,180);});
        return canvas.toDataURL('image/png').split(',')[1];
      });
      await a.locator('#barcodeImage').setInputFiles({name:'synthetic-ean13.png',mimeType:'image/png',buffer:Buffer.from(barcode,'base64')});
      await expect(a.locator('#barcodeStatus')).toContainText('بيانات الصنف مسجلة',{timeout:15000});
      await expect(a.locator('#barcodeMatch')).toBeVisible();
      await expect(a.locator('#barcodeVideo')).toBeHidden();
      await a.locator('#closeBarcode').click();

      await a.locator('#openReceipt').click();
      if (name==='Chromium') {
        const png=await a.evaluate(()=>{
          const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=420;
          const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1000,420);
          ctx.fillStyle='#000';ctx.font='bold 64px Arial';ctx.fillText('MANZIL TEST',55,100);
          ctx.font='52px Arial';ctx.fillText('GRAND TOTAL 1.250',55,220);
          return canvas.toDataURL('image/png').split(',')[1];
        });
        await a.locator('#receiptImage').setInputFiles({name:'synthetic-receipt.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
        await a.locator('#scanReceiptOcr').click();
        await expect(a.locator('#receiptStatus')).toContainText('راجع البيانات المقترحة',{timeout:40000});
        await expect(a.locator('#receiptHints')).toContainText('MANZIL');
        await expect(a.locator('#receiptTotal')).toHaveValue('1.250');
      }
      await a.locator('#receiptRetailer').fill('متجر الاختبار');
      await a.locator('#receiptLines input[name=label]').fill('أرز');
      await a.locator('#receiptLines input[name=unitPrice]').fill('1.250');
      await a.locator('#receiptLines input[name=total]').fill('1.250');
      await a.locator('#receiptTotal').fill('1.000');
      await a.locator('#approveReceipt').click();
      await expect(a.locator('#receiptStatus')).toContainText('تطابق الإجمالي');
      await a.locator('#receiptTotal').fill('1.250');
      await a.locator('#approveReceipt').click();
      await expect(a.locator('#reconcileDialog')).toBeVisible();
      await expect(a.locator('#reconcileLine option')).toContainText('أرز');
      await a.locator('#closeReconcile').click();
      await expect(a.locator('#notice')).toContainText('تم اعتماد الفاتورة');
      await a.locator('[data-tab=account]').click();
      await a.locator('#openSpending').click();
      await expect(a.locator('#spendingTotals')).toContainText('متجر الاختبار');
      await a.locator('#closeSpending').click();

    } finally {
      await browser.close();
    }
  });
}
