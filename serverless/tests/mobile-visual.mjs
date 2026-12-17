import { english } from '../public/ui-copy.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium, webkit, devices, expect } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';

const report = process.env.MANZIL_VISUAL_OUTPUT;
const baseline = process.env.MANZIL_BEFORE;
const widths = [320, 375, 390, 393, 430, 440];
const height = 852;
const locale = process.env.MANZIL_VISUAL_LANGUAGE ?? 'ar';
const writingDirection = locale === 'en' ? 'ltr' : 'rtl';
const localized = (copy,alternate) => locale === 'en' ? (alternate ?? english[copy]) : copy;
const mime = { html:'text/html', css:'text/css', js:'text/javascript', woff2:'font/woff2', webp:'image/webp',
  svg:'image/svg+xml', png:'image/png', json:'application/json', webmanifest:'application/manifest+json' };

async function serve(initial) {
  let directory = initial;
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (file.startsWith('catalog-media/photo-m3_romaine_lettuce-')) return response.writeHead(404,{'Cache-Control':'no-store'}).end();
    if (!/^(?:catalog-media\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(file)) return response.writeHead(404).end();
    try {
      const bytes = await readFile(resolve(directory, file));
      response.writeHead(200, { 'Content-Type':mime[file.split('.').at(-1)] ?? 'text/plain', 'Cache-Control':'no-cache' }).end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    switchTo: path => { directory = path; },
    close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
  };
}

async function syntheticAccount() {
  const email = 'visual-' + randomUUID().slice(0, 8) + '@example.test';
  const password = randomUUID();
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-manzil-api-key', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ email, password }),
  });
  assert.equal(response.ok, true, 'local synthetic account created');
  const { localId } = await response.json();
  return { email, password, uid:localId };
}

async function signIn(page, member) {
  await page.locator('#email').fill(member.email);
  await page.locator('#password').fill(member.password);
  await page.locator('#login button[type=submit]').click();
  await expect(page.locator('#connection')).toHaveText(localized('متصل'));
}

async function screenshot(page, root, name) {
  if (!report) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const folder = resolve(report, root);
  await mkdir(folder, {recursive:true});
  await page.screenshot({path:resolve(folder, name + '.png'), animations:'disabled'});
}

async function check(page, width, name) {
  const diagnostic = await page.evaluate(() => {
    const visible = el => !!el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('horizontal overflow');
    const dialog = document.querySelector('dialog[open]');
    const controls = [...(dialog ?? document).querySelectorAll('input:not([type="checkbox"]),select,textarea')].filter(visible);
    if (controls.some(el => parseFloat(getComputedStyle(el).fontSize) < 16)) issues.push('native input zoom');
    const buttons = [...(dialog ?? document).querySelectorAll('button')].filter(visible);
    if (buttons.some(el => el.getBoundingClientRect().height < 44 || el.getBoundingClientRect().width < 44)) issues.push('undersized touch targets');
    if (document.querySelector('.dock') && visible(document.querySelector('.dock'))) {
      const dock = document.querySelector('.dock').getBoundingClientRect();
      if (dock.bottom > innerHeight + 1 || dock.left < 0 || dock.right > innerWidth + 1) issues.push('navigation outside viewport');
    }
    if (dialog) {
      const box = dialog.getBoundingClientRect();
      if (box.top < 0 || box.left < 0 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) issues.push('dialog outside viewport');
    }
    return issues;
  });
  assert.deepEqual(diagnostic, [], width + ' px / ' + name);
}

async function matrix(browser, engine, theme, app, member) {
  const context = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor:1, colorScheme:theme, reducedMotion:'reduce' });
  try {
    const guest = await context.newPage();
    const page = await context.newPage();
    for (const tab of [guest, page]) {
      await tab.goto(app);
      if (locale==='en') await tab.locator('#guestLanguage').selectOption('en');
      await expect(tab.locator('html')).toHaveAttribute('dir',writingDirection);
    }
    await signIn(page, member);
    await expect(page.locator('#pending article')).toHaveCount(4);
    await page.locator('[data-tab=catalog]').click();
    await page.locator('#search').fill('شاي');
    await page.getByRole('button', {name:localized('المفضلة: شاي','Favorite: Tea'),exact:true}).click();
    await page.locator('#search').fill('');
    await page.locator('#search').blur();
    for (const width of widths) {
      const root = 'after-' + engine + '-' + theme;
      let actual = 0;
      for (const tab of [guest, page]) await tab.setViewportSize({width,height});
      const inspect = async (tab, name) => {
        await check(tab, width, name);
        actual += 1;
        if (width === 393) await screenshot(tab, root, name);
      };
      await guest.evaluate(() => window.scrollTo(0,0));
      await inspect(guest, '01-sign-in');
      await guest.locator('#resetPassword').click();
      await guest.locator('#resetEmail').fill('member@example.test');
      await guest.evaluate(() => window.scrollTo(0,0));
      await inspect(guest, '02-password');
      await guest.locator('#backLogin').click();
      await guest.locator('#email').fill('');
      await guest.locator('#email').blur();

      await page.locator('[data-tab=shopping]').click();
      await inspect(page, '03-dashboard');
      await page.locator('#pending article').last().scrollIntoViewIfNeeded();
      await inspect(page, '04-shopping');
      const pendingMenu=page.getByRole('button',{name:localized('إجراءات حليب طازج','Actions for حليب طازج')});
      await pendingMenu.click();
      await inspect(page,'15-item-actions');
      await page.getByRole('button',{name:localized('تعديل الغرض'),exact:true}).click();
      await inspect(page,'16-edit-item');
      await page.locator('#backItemActions').click();
      await page.getByRole('button',{name:localized('تأجيل'),exact:true}).click();
      await page.locator('#postponeWhen').selectOption('custom');
      await inspect(page,'17-postponement');
      await page.locator('#backItemActions').click();
      await page.getByRole('button',{name:localized('إلغاء الغرض'),exact:true}).click();
      await inspect(page,'18-cancellation');
      await page.locator('#backItemActions').click();
      await page.getByRole('button',{name:localized('تسجيل الشراء والتكلفة'),exact:true}).click();
      await inspect(page,'19-spending');
      await page.locator('#closeItemActions').click();
      await page.locator('[data-list-view=postponed]').click();
      await inspect(page,'20-postponed-list');
      await page.locator('[data-list-view=cancelled]').click();
      await inspect(page,'21-cancelled-list');
      await page.locator('[data-list-view=pending]').click();
      await page.locator('[data-tab=catalog]').click();
      await inspect(page, '05-catalog');
      const scanner=page.getByRole('button',{name:writingDirection==='rtl'?'قراءة الباركود':'Scan barcode',exact:true});
      await expect(scanner).toBeVisible();
      const camera=await scanner.boundingBox();
      const input=await page.locator('#search').boundingBox();
      assert.ok(camera.width>=44 && camera.height>=44);
      assert.ok(writingDirection==='rtl' ? camera.x+camera.width<=input.x : input.x+input.width<=camera.x);

      await page.locator('#search').fill('شاي');
      await page.locator('#search').blur();
      const favoriteFilter = page.locator('#favoritesOnly');
      await favoriteFilter.focus();
      await favoriteFilter.press('Space');
      await expect(favoriteFilter).toBeChecked();
      await expect(page.locator('label.favorite-filter')).toHaveCSS('outline-style', 'solid');
      await favoriteFilter.blur();
      await expect(page.locator('#cards .product')).toHaveCount(1);
      await inspect(page, '06-search-favorites');
      await screenshot(page, root, '06-search-favorites-' + width);
      await page.evaluate(direction => { document.documentElement.dir = direction; }, writingDirection==='ltr'?'rtl':'ltr');
      try {
        const chip = page.locator('label.favorite-filter');
        await expect(chip.locator('svg')).toBeVisible();
        assert.ok((await chip.boundingBox()).height >= 44, 'Favorites chip touch target in LTR');
        await check(page, width, 'alternate-direction Favorites chip');
      } finally {
        await page.evaluate(direction => { document.documentElement.dir = direction; }, writingDirection);
      }
      await page.locator('#cards').getByRole('button', {name:localized('شاي','Tea'),exact:true}).click();
      await inspect(page, '07-quantity');
      await page.locator('#cancelQty').click();
      await page.locator('label.favorite-filter').click();
      await expect(favoriteFilter).not.toBeChecked();
      await page.locator('#search').fill('');
      await page.locator('#search').blur();
      await page.locator('#openCustom').click();
      await page.locator('#customName').fill('زعتر طازج');
      await inspect(page, '08-custom-product');
      await page.locator('#cancelCustom').click();

      await page.locator('[data-tab=history]').click();
      await page.locator('#showCompleted').click();
      await inspect(page, '09-completed');
      await page.locator('#loadArchive').click();
      await expect(page.locator('#archive article')).toHaveCount(2);
      await inspect(page, '10-purchase-history');
      await page.locator('#showActivity').click();
      await expect(page.locator('#activity article')).toHaveCount(1);
      await inspect(page,'22-activity');
      await page.locator('[data-tab=account]').click();
      await inspect(page, '11-account');
      await page.locator('#openHouseholdPicker').click();
      await expect(page.locator('#householdChoices').getByRole('link')).toHaveCount(1);
      await inspect(page,'23-household-picker');
      await page.locator('#closeHouseholdPicker').click();
      await expect(page.locator('#householdPicker')).toBeHidden();
      await page.locator('#openFamily').click();
      await expect(page.locator('#familyCreateInvite')).toBeVisible();
      await expect(page.locator('#familyStatus')).toBeEmpty();
      await expect(page.locator('#familyList .family-row')).toHaveCount(2);
      const readableNames=await page.locator('#familyList .family-row').evaluateAll(rows=>
        rows.every(row=>row.querySelector('.item-details').getBoundingClientRect().width>=row.getBoundingClientRect().width*.85));
      assert.ok(readableNames,'Household names and roles keep a full line');
      await inspect(page,'24-member-management');
      await screenshot(page,root,'24-member-management-'+width);
      await page.locator('#closeFamily').click();
      await expect(page.locator('#familyDialog')).toBeHidden();
      await page.locator('#openLogout').click();
      await inspect(page, '12-logout');
      await page.locator('#logoutDialog button[value=cancel]').first().click();
      process.stdout.write(engine + ' ' + theme + ' ' + width + 'px: ' + actual + ' screens passed\n');
    }
    await page.setViewportSize({width:393,height});
    await guest.setViewportSize({width:393,height});
    await guest.locator('#email').fill(member.email);
    await guest.locator('#password').fill('invalid-test-password');
    await guest.locator('#login button[type=submit]').click();
    await expect(guest.locator('#notice')).toContainText(localized('تعذر تسجيل الدخول','Couldn’t sign in'));
    await screenshot(guest, 'after-' + engine + '-' + theme, '14-sign-in-error');
    const safeArea = await page.evaluate(async () => {
      const root = document.documentElement;
      const font = await document.fonts.load('700 16px Tajawal', 'منزل 123');
      window.scrollTo({top:0,left:0,behavior:'instant'});
      root.style.setProperty('--safe-top','54px');
      root.style.setProperty('--safe-bottom','34px');
      const brand = document.querySelector('.brand').getBoundingClientRect();
      const dockButton = document.querySelector('.dock button').getBoundingClientRect();
      const result = { fontLoaded:font.length === 2 && font.every(face=>face.status==='loaded'),
        theme:getComputedStyle(root).colorScheme, topProtected:brand.top+window.scrollY>=54,
        bottomProtected:dockButton.bottom<=innerHeight-34 };
      root.style.removeProperty('--safe-top');
      root.style.removeProperty('--safe-bottom');
      return result;
    });
    assert.deepEqual(safeArea,{fontLoaded:true,theme,topProtected:true,bottomProtected:true});
    await page.locator('[data-tab=catalog]').click();
    await page.locator('#search').fill('عبارة لا تطابق أي غرض');
    await page.locator('#search').blur();
    await expect(page.locator('#cards')).toContainText(localized('لم نعثر على أغراض مطابقة'));
    await screenshot(page, 'after-' + engine + '-' + theme, '15-empty-results');
    await page.locator('#search').fill('');
    await page.locator('#search').blur();
    await page.locator('#categories').getByRole('button',{name:localized('الخضار والأعشاب'),exact:true}).click();
    await page.locator('#subcategory').selectOption('vegetables/fruiting');
    await expect(page.locator('#subcategory option:checked')).toHaveText(
      writingDirection==='ltr'?'Fruiting vegetables':'الخضار المثمرة');
    await page.locator('#search').fill('بندورة');
    await page.locator('#search').blur();
    await expect(page.locator('#cards')).toContainText(localized('طماطم','Tomato'));
    const photoCard=page.locator('#cards .product').filter({has:page.locator('[data-favorite=tomatoes]')});
    const tomatoPhoto=photoCard.locator('img.catalog-product-photo');
    await expect(tomatoPhoto).toBeVisible();
    assert.match(await tomatoPhoto.evaluate(img=>img.currentSrc),/photo-tomatoes-(120|240)-/);
    await screenshot(page,'after-'+engine+'-'+theme,'16-dialect-and-subcategory');
    await page.locator('#categories').getByRole('button',{name:localized('الكل'),exact:true}).click();
    await page.locator('#search').fill('Romaine lettuce');
    await page.locator('#search').blur();
    const fallbackCard=page.locator('#cards .product').filter({has:page.locator('[data-favorite=m3_romaine_lettuce]')});
    await expect(fallbackCard).toBeVisible();
    await fallbackCard.scrollIntoViewIfNeeded();
    await expect(fallbackCard.locator('img[src*="vegetables-"]')).toBeVisible({timeout:15000});
    await expect(fallbackCard.locator('.catalog-product-photo')).toHaveCount(0);

    await page.locator('#categories').getByRole('button',{name:localized('الكل'),exact:true}).click();
    await page.locator('#search').fill('');
    await page.locator('#search').blur();
    await page.locator('[data-catalog-view=frequent]').click();
    await expect(page.locator('#cards')).toContainText(localized('مرات الشراء: ٢','Purchases: 2'));
    await screenshot(page,'after-'+engine+'-'+theme,'17-frequent-purchases');
    await page.locator('[data-catalog-view=recent]').click();
    await expect(page.locator('#cards')).toContainText('أرز بسمتي');
    await screenshot(page,'after-'+engine+'-'+theme,'18-recent-purchases');
    await page.locator('[data-catalog-view=browse]').click();
    const timings = await page.locator('#search').evaluate(input=>{
      const words = ['طماطم','بندورة','fish','شاي','potato','ماء','معجون','rice','قهوة','حليب','baking','زيت','sponge','حليب إبل'];
      const samples = [];
      for(const value of words) {
        const start=performance.now();
        input.value=value;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        // Include the browser's synchronous layout work after each input.
        document.querySelector('#cards').getBoundingClientRect();
        samples.push(performance.now()-start);
      }
      input.value='';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      return samples.sort((a,b)=>a-b);
    });
    process.stdout.write(engine+' '+theme+' search+layout p95 '+timings[Math.ceil(timings.length*.95)-1].toFixed(1)+' ms\n');
    await page.locator('#openCustom').click();
    await page.locator('#customName').focus();
    await page.setViewportSize({width:393,height:475});
    await check(page, 393, 'compact keyboard viewport');
    assert.equal(await page.locator('#customDialog').evaluate(dialog=>getComputedStyle(dialog).animationName), 'none');
    await expect(page.locator('#customName')).toBeInViewport();
    await expect(page.locator('#customForm button[type=submit]')).toBeInViewport();
    await page.locator('#cancelCustom').click();
    await page.setViewportSize({width:393,height});
    await page.locator('[data-tab=shopping]').click();
    await expect(page.locator('#connection')).toHaveText(localized('متصل'));
    await context.setOffline(true);
    await expect(page.locator('#connection')).toContainText(localized('انقطع الاتصال'));
    await expect(page.locator('#pending button').first()).toBeDisabled();
    await screenshot(page, 'after-' + engine + '-' + theme, '13-offline');
    await context.setOffline(false);
    await expect(page.locator('#connection')).toHaveText(localized('متصل'));
  } finally {
    await context.close();
  }
}

async function beforeShots(browser, engine, theme, app, member) {
  const context = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor:1,
    viewport:{width:393,height}, colorScheme:theme, reducedMotion:'reduce' });
  const root = 'before-' + engine + '-' + theme;
  try {
    const page = await context.newPage();
    await page.goto(app);
    await screenshot(page, root, '01-sign-in');
    await page.locator('#email').fill('member@example.test');
    await screenshot(page, root, '02-password-inline');
    await signIn(page, member);
    await screenshot(page, root, '03-dashboard-shopping');
    await page.locator('[data-tab=catalog]').click();
    await screenshot(page, root, '05-catalog');
    await page.locator('#search').fill('شاي');
    await page.locator('#search').blur();
    await page.getByRole('button', {name:'المفضلة: شاي',exact:true}).click();
    await page.locator('#favoritesOnly').check();
    await expect(page.locator('#cards .product')).toHaveCount(1);
    for (const width of widths) {
      await page.setViewportSize({width,height});
      await screenshot(page, root, '06-search-favorites-' + width);
    }
    await page.setViewportSize({width:393,height});
    await page.locator('#cards').getByRole('button', {name:/شاي/}).first().click();
    await screenshot(page, root, '07-quantity');
    await page.locator('#cancelQty').click();
    if (await page.locator('#openCustom').count()) await page.locator('#openCustom').click();
    else await page.locator('#customForm').scrollIntoViewIfNeeded();
    await screenshot(page, root, '08-custom-product');
    if (await page.locator('#cancelCustom').count()) await page.locator('#cancelCustom').click();
    await page.locator('[data-tab=history]').click();
    await screenshot(page, root, '09-completed');
    await page.locator('#loadArchive').click();
    await expect(page.locator('#archive article')).toHaveCount(2);
    await screenshot(page, root, '10-purchase-history');
  } finally {
    await context.close();
  }
}

async function upgrade(browser, name) {
  const app = await serve(baseline);
  const context = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor:1 });
  try {
    const page = await context.newPage();
    await page.goto(app.url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    app.switchTo('.test-dist');
    await page.evaluate(async () => {
      const change = new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once:true }));
      await (await navigator.serviceWorker.getRegistration()).update();
      let timer;
      try {
        await Promise.race([change, new Promise((_,reject) => {
          timer = setTimeout(() => reject(new Error('Updated worker did not take control')), 15000);
        })]);
      } finally {
        clearTimeout(timer);
      }
    }).catch(error=>{
      if (!/context was destroyed|because of a navigation/i.test(error.message)) throw error;
    });
    await page.waitForFunction(async () => {
      const keys = (await caches.keys()).filter(name => name.startsWith('manzil-static-'));
      if (keys.length !== 1) return false;
      const app = await (await caches.open(keys[0])).match('./app.js');
      return (await app?.text())?.includes('catalog-thumbnail-image');
    });
    await page.reload();
    await expect(page.locator('#authShell')).toBeVisible();
    await expect(page.locator('#itemActions')).toHaveCount(1);
    await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', './manifest.webmanifest');
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#login')).toBeVisible();
    const loaded = await page.evaluate(async () => (await document.fonts.load('400 16px Tajawal', 'منزل 123')).filter(font => font.status === 'loaded').length === 2);
    assert.equal(loaded, true, 'Tajawal loads with the shell offline');
    process.stdout.write(name + ': prior worker upgraded in-place and new shell reloads offline\n');
  } finally {
    await context.close();
    await app.close();
  }
}

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run with local emulators only');
const env = await initializeTestEnvironment({ projectId:'demo-manzil', firestore:{rules:await readFile('firestore.rules','utf8')} });
const app = await serve('.test-dist');
try {
  await env.clearFirestore();
  const [member, partner] = await Promise.all([syntheticAccount(), syntheticAccount()]);
  const now = Timestamp.fromDate(new Date('2026-12-09T10:30:00Z'));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db,'households/home'), {memberUids:[member.uid,partner.uid],accessMode:'roster-required'});
    await setDoc(doc(db,'households/home/access/roster'),{
      schema:1,ownerUid:member.uid,lastChangedUid:member.uid,updatedAt:now,members:{
        [member.uid]:{name:'مالك الاختبار',role:'owner',invitationId:null},
        [partner.uid]:{name:'عضو الاختبار',role:'member',invitationId:null},
      },
    });
    const sample = [
      ['milk-fixture','حليب طازج','الألبان',2,'لتر','pending'],
      ['bread-fixture','خبز أسمر','المخبوزات',1,'ربطة','pending'],
      ['apples-fixture','تفاح أخضر','الفواكه',4,'حبة','pending'],
      ['olive-fixture','زيت زيتون','أساسيات المطبخ',1,'عبوة','pending'],
      ['rice-fixture','أرز بسمتي','أساسيات المطبخ',3,'كغ','completed'],
      ['lemon-fixture','ليمون','الفواكه',6,'حبة','completed'],
    ];
    await Promise.all(sample.map(([id,name,category,quantity,unit,status]) => setDoc(doc(db,'households/home/items',id), {
      name,category,quantity,unit,status,addedBy:member.uid,completedBy:status==='completed'?partner.uid:null,updatedAt:now,
    })));
    await Promise.all([
      setDoc(doc(db,'households/home/items/date-fixture'),{name:'تمر',category:'الفواكه',quantity:1,unit:'عبوة',status:'postponed',addedBy:member.uid,completedBy:null,updatedAt:now,postponement:{actorUid:member.uid,at:now,from:'pending',dueAt:null,reason:'للأسبوع القادم'}}),
      setDoc(doc(db,'households/home/items/soap-fixture'),{name:'صابون',category:'العناية الشخصية',quantity:2,unit:'حبة',status:'cancelled',addedBy:member.uid,completedBy:null,updatedAt:now,cancellation:{actorUid:member.uid,at:now,from:'pending',reason:'at_home',explanation:''}}),
      setDoc(doc(db,'households/home/activity/ABCDEFGHIJKLMNOPQRST'),{kind:'cancelled',at:now,actorUid:member.uid,itemId:'soap-fixture',itemName:'صابون',cancellation:{reason:'at_home',explanation:''}}),
      setDoc(doc(db,'households/home/items/rice-fixture/purchases/fixture'),{name:'أرز بسمتي',category:'أساسيات المطبخ',quantity:2,unit:'كغ',status:'completed',addedBy:member.uid,completedBy:member.uid,updatedAt:now}),
      setDoc(doc(db,'households/home/items/lemon-fixture/purchases/fixture'),{name:'ليمون',category:'الفواكه',quantity:8,unit:'حبة',status:'completed',addedBy:member.uid,completedBy:partner.uid,updatedAt:now}),
    ]);
  });
  for (const [name, engine] of [['chromium',chromium],['webkit',webkit]]) {
    const browser = await engine.launch(name === 'chromium' && process.env.MANZIL_CHROME ? {executablePath:process.env.MANZIL_CHROME} : {});
    try {
      if (baseline && report) {
        const old = await serve(baseline);
        try { for (const theme of ['light','dark']) await beforeShots(browser,name,theme,old.url,member); }
        finally { await old.close(); }
      }
      for (const theme of ['light','dark']) await matrix(browser,name,theme,app.url,member);
      if (baseline) await upgrade(browser,name);
    } finally { await browser.close(); }
  }
} finally {
  await app.close();
  await env.cleanup();
}
