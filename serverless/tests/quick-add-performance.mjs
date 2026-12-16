
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, devices, expect, webkit } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocsFromServer, limit, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';

const projectId = 'demo-manzil';
const assetDirectory = resolve(process.env.MANZIL_BENCH_ASSETS ?? '.test-dist');
const baselineRows = Number(process.env.MANZIL_BENCH_SEED_ROWS ?? 160);
const sampleCount = Number(process.env.MANZIL_BENCH_SAMPLES ?? 24);
const rpcDelayMs = Number(process.env.MANZIL_BENCH_RPC_DELAY_MS ?? 0);
const browserFilter = process.env.MANZIL_BENCH_ENGINE;
const firebaseAddress = new URL('http://' + (process.env.FIRESTORE_EMULATOR_HOST ?? 'missing'));

assert.equal(firebaseAddress.hostname, '127.0.0.1', 'The test requires the loopback Firestore emulator');
assert.equal(firebaseAddress.port, '8080', 'The emulator build expects Firestore port 8080');
assert.ok(Number.isInteger(baselineRows) && baselineRows >= 0 && baselineRows <= 420);
assert.ok(Number.isInteger(sampleCount) && sampleCount > 0 && sampleCount <= 24);
assert.ok(Number.isInteger(rpcDelayMs) && rpcDelayMs >= 0 && rpcDelayMs <= 1000);

const catalog = JSON.parse(await readFile(resolve(assetDirectory, 'catalog-v3.json'), 'utf8'));
assert.equal(catalog.items.length, 1855, 'Use the complete working catalog for comparisons');

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.webp': 'image/webp',
};
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!/^(?:[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9._-]+$/.test(name) || name.includes('..')) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(resolve(assetDirectory, name));
    response.writeHead(200, { 'Content-Type': mime[extname(name)] ?? 'application/octet-stream' }).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;

async function makeAccount() {
  const email = randomUUID() + '@example.test';
  const password = randomUUID();
  const answer = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-manzil-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
  });
  assert.equal(answer.ok, true, 'The Auth emulator must create a synthetic test account');
  return { email, password, uid: (await answer.json()).localId };
}

async function seedFixture(database, accounts) {
  const batch = writeBatch(database);
  batch.set(doc(database, 'households/home'), { memberUids: accounts.map(account => account.uid) });
  const statuses = ['pending', 'completed', 'postponed', 'cancelled'];
  for (let index = 0; index < baselineRows; index++) {
    const status = statuses[index % statuses.length];
    batch.set(doc(database, 'households/home/items', 'benchmark-fixture-' + index), {
      name: 'غرض تجريبي ' + index, category: catalog.categories[index % catalog.categories.length].nameAr,
      quantity: 1, unit: 'حبة', status, priority: index % 3 ? 'normal' : 'urgent', notes: '',
      addedBy: accounts[index % accounts.length].uid,
      completedBy: status === 'completed' ? accounts[0].uid : null, updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

function percentiles(samples) {
  const sorted = samples.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  const value = p => sorted.length ? Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(2)) : null;
  return { n: sorted.length, p50: value(0.5), p95: value(0.95), p99: value(0.99) };
}

async function signIn(page, account) {
  await page.goto(base);
  await page.locator('#email').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.locator('#login button[type=submit]').click();
  await expect(page.locator('#connection')).toContainText('متصل');
  await page.locator('[data-tab=catalog]').click();
  await expect(page.locator('#cards .product')).toHaveCount(28);
}

async function searchTimes(page) {
  return page.locator('#search').evaluate(input => {
    const terms = ['طماطم', 'بندورة', 'fish', 'شاي', 'potato', 'ماء', 'معجون', 'rice', 'قهوة', 'حليب', 'زيت'];
    const numbers = [];
    for (let iteration = 0; iteration < 3; iteration++) {
      for (const term of terms) {
        const started = performance.now();
        input.value = term;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#cards').getBoundingClientRect();
        numbers.push(performance.now() - started);
      }
    }
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return numbers;
  });
}

async function tapAndMeasure(page, label) {
  return page.evaluate(async label => {
    const findControl = () => [...document.querySelectorAll('#cards button[aria-label]')]
      .find(button => button.getAttribute('aria-label') === 'إضافة سريعة: ' + label);
    const control = findControl();
    if (!control || control.disabled) throw Error('Quick Add unavailable for: ' + label);
    let started, wallClock;
    let feedback = null, projection = null;
    control.addEventListener('click', () => {
      started = performance.now();
      wallClock = Date.now();
    }, { capture: true, once: true });

    function inspect() {
      const elapsed = performance.now() - started;
      const current = findControl();
      const banner = [...document.querySelectorAll('#addStatus [data-add-state]')]
        .some(row => row.querySelector('strong')?.textContent === label);
      if (feedback === null && (banner || current?.disabled || current?.getAttribute('aria-busy') === 'true' ||
          current?.closest('.product')?.matches('[data-add-state="saving"], [data-add-state="waiting"]'))) {
        feedback = elapsed;
      }
      const optimistic = [...document.querySelectorAll('#pendingAdds [data-pending-add], #pending [data-add-state], #pending [data-pending-add], #pending [aria-busy=true]')]
        .find(row => (row.querySelector('strong')?.textContent ?? row.textContent).includes(label) &&
          (row.getAttribute('data-pending-add') === 'true' || row.getAttribute('aria-busy') === 'true' ||
            ['saving', 'waiting', 'retry', 'syncing'].includes(row.getAttribute('data-add-state'))));
      if (projection === null && optimistic) projection = elapsed;
    }

    control.click();
    inspect();
    const synchronousMs = performance.now() - started;
    await new Promise(resolve => requestAnimationFrame(() => {
      inspect();
      resolve();
    }));
    return { wallClock, feedback, projection, synchronousMs, frameMs: performance.now() - started };
  }, label);
}

async function snapshotClock(database) {
  const firstSeen = new Map();
  const watchers = new Map();
  let ready, unavailable;
  const initialized = new Promise((resolve, reject) => { ready = resolve; unavailable = reject; });
  const initialTimer = setTimeout(() => unavailable(Error('The authoritative fixture listener never reached the emulator')), 15000);
  const stop = onSnapshot(collection(database, 'households/home/items'), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache) return;
    for (const change of snapshot.docChanges()) {
      if (change.type !== 'added' || change.doc.id.startsWith('benchmark-fixture-')) continue;
      const timestamp = Date.now();
      firstSeen.set(change.doc.id, timestamp);
      watchers.get(change.doc.id)?.(timestamp);
    }
    ready();
  }, unavailable);
  try {
    await initialized;
  } catch (error) {
    stop();
    throw error;
  } finally {
    clearTimeout(initialTimer);
  }
  return {
    stop,
    async wait(id) {
      if (firstSeen.has(id)) return firstSeen.get(id);
      let timer;
      try {
        return await new Promise((resolve, reject) => {
          watchers.set(id, resolve);
          timer = setTimeout(() => reject(Error('No authoritative server confirmation for ' + id)), 10000);
        });
      } finally {
        clearTimeout(timer);
        watchers.delete(id);
      }
    },
  };
}

async function benchmark(engineName, engine, database, accounts) {
  const browser = await engine.launch(engineName === 'Chromium' && process.env.MANZIL_CHROME
    ? { executablePath: process.env.MANZIL_CHROME } : {});
  let clock;
  let delayedRequests = 0;
  let ensureOverlap = false;
  try {
    clock = await snapshotClock(database);
    const [first, second] = await Promise.all(accounts.map(() =>
      browser.newContext({ ...devices['iPhone 13'], viewport: { width: 393, height: 852 } })));
    const contexts = [first, second];
    function unaryFirestore(address) {
      return address.hostname === '127.0.0.1' && address.port === '8080' &&
        /(?:documents:|Firestore\/)(?:batchGet|commit|BatchGetDocuments|Commit)$/i.test(address.pathname);
    }
    async function delayUnary(route) {
      if (rpcDelayMs && !ensureOverlap) delayedRequests++;
      await delay(ensureOverlap ? Math.max(100, rpcDelayMs) : rpcDelayMs);
      await route.continue();
    }
    for (const context of contexts) {
      await context.route(address => address.protocol.startsWith('http') && address.hostname !== '127.0.0.1',
        route => route.abort());
      // Unmatched loopback traffic remains native, including the streaming SDK listener.
      if (rpcDelayMs) await context.route(unaryFirestore, delayUnary);
    }
    const [page, observer] = await Promise.all([first.newPage(), second.newPage()]);
    await Promise.all([signIn(page, accounts[0]), signIn(observer, accounts[1])]);
    const search = await searchTimes(page);
    process.stderr.write(engineName + ' fixture ready; quick-add samples starting\n');
    const samples = [];
    for (const item of catalog.items.slice(0, sampleCount)) {
      const local = await tapAndMeasure(page, item.nameAr);
      const confirmed = await clock.wait(item.key);
      let visibleBadgeMs = null;
      try {
        const badge = await page.waitForFunction(label => {
          const card = [...document.querySelectorAll('#cards .product')].find(row =>
            row.querySelector('.product-main')?.getAttribute('aria-label') === label);
          return card?.querySelector('.already-listed') ? Date.now() : false;
        }, item.nameAr, { timeout: 2500, polling: 'raf' });
        visibleBadgeMs = Math.max(0, await badge.jsonValue() - local.wallClock);
      } catch (error) {
        if(error.name!=='TimeoutError')throw error;
      }
      samples.push({ ...local, visibleBadgeMs, confirmedMs: Math.max(0, confirmed - local.wallClock) });
    }
    // Hold unary RPCs only for this separate reliability exercise.
    ensureOverlap = true;
    if (!rpcDelayMs) for (const context of contexts) await context.route(unaryFirestore, delayUnary);
    const raced = catalog.items[24];
    const racedButton = 'إضافة سريعة: ' + raced.nameAr;
    const raceControls = [page, observer].map(tab => tab.getByRole('button', { name: racedButton, exact: true }));
    await Promise.all(raceControls.map(control => expect(control).toBeEnabled()));
    await Promise.all(raceControls.map(control => control.evaluate(button => {
      if (button.disabled) throw Error('Race tap arrived after the control was disabled');
      button.click();
    })));
    await clock.wait(raced.key);

    const [extraFirst, extraSecond] = catalog.items.slice(25, 27);
    await page.evaluate(names => {
      for (const name of names) {
        const button = [...document.querySelectorAll('#cards button[aria-label]')]
          .find(control => control.getAttribute('aria-label') === 'إضافة سريعة: ' + name);
        if (!button) throw Error('Expected rapid-add control');
        button.click();
        button.click();
      }
    }, [extraFirst.nameAr, extraSecond.nameAr]);
    await Promise.all([clock.wait(extraFirst.key), clock.wait(extraSecond.key)]);
    const history = collection(database, 'households/home/activity');
    for (const item of [raced, extraFirst, extraSecond]) {
      const additions = await getDocsFromServer(query(history, where('itemId', '==', item.key), limit(20)));
      assert.equal(additions.docs.filter(entry => entry.data().kind === 'added').length, 1,
        'Concurrent or repeated taps should create one add event');
    }

    return {
      engine: engineName,
      engineVersion: browser.version(),
      seedRows: baselineRows,
      foreground: 'catalog at 393 × 852, full warm generic catalog',
      network: rpcDelayMs ? `Loopback emulators with ${rpcDelayMs} ms delay before each observed unary Firestore fetch` : 'Loopback Auth and Firestore emulators without injected latency',
      delayedRequests,
      searchSynchronousIncludingLayoutMs: percentiles(search),
      clickFeedbackMs: percentiles(samples.map(sample => sample.feedback)),
      optimisticRowMs: percentiles(samples.map(sample => sample.projection)),
      clickHandlerMs: percentiles(samples.map(sample => sample.synchronousMs)),
      nextFrameMs: percentiles(samples.map(sample => sample.frameMs)),
      authoritativeListenerVisibilityMs: percentiles(samples.map(sample => sample.confirmedMs)),
      initiatingCatalogBadgeMs: percentiles(samples.map(sample => sample.visibleBadgeMs)),
      badgesMissingAfter2500Ms: samples.filter(sample => sample.visibleBadgeMs === null).length,
      raceAndRapidTapEachHaveOneAddEvent: true,
      samples: samples.map(({wallClock,...sample})=>sample),
    };
  } finally {
    clock?.stop();
    await browser.close();
  }
}

const env = await initializeTestEnvironment({ projectId, firestore: { rules: await readFile('firestore.rules', 'utf8') } });
try {
  const accounts = await Promise.all([makeAccount(), makeAccount()]);
  const results = [];
  for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
    if (browserFilter && browserFilter !== name) continue;
    try {
      await env.clearFirestore();
      let result;
      await env.withSecurityRulesDisabled(async context => {
        const database = context.firestore();
        await seedFixture(database, accounts);
        result = await benchmark(name, engine, database, accounts);
      });
      assert.ok(result, 'Benchmark metrics must be captured');
      results.push(result);
      process.stderr.write(name + ' performance samples and reliability checks completed\n');
    } catch (error) {
      results.push({ engine: name, error: String(error.message).slice(0, 500) });
      process.exitCode = 1;
      process.stderr.write(name + ' ' + error.stack + '\n');
    }
  }
  assert.ok(results.length, 'Choose Chromium or WebKit');
  console.log(JSON.stringify({ applicationsUnderTest: process.env.MANZIL_BENCH_LABEL ?? 'local candidate', results }, null, 2));
} finally {
  await env.cleanup();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
