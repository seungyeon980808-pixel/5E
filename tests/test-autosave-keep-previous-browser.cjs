// 12-02 밤샘 안정화(작업 손실): 그림 자동 저장·「이어서 하기」에서 이전 작업이 사라지지 않는지 본다.
// F163: 「새 그림 만들기」·복구 창 「나중에」를 고른 뒤 조금만 그려도 이전 작업이 다시는 안 나오던 문제.
const test = require('node:test');
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const V = '?v=1.7.0-four-session-integration';
const engines = ['chromium', 'webkit'].filter(name => !process.env.BROWSER_ENGINE || name === process.env.BROWSER_ENGINE);

let origin = null, release = null;
test.before(async () => {
  const ready = new Promise(resolve => {
    const done = h.withServer(value => { origin = value; resolve(); return new Promise(stop => { release = stop; }); });
    done.catch(error => { origin = error; resolve(); });
  });
  await ready;
  if (origin instanceof Error) throw origin;
});
test.after(() => release?.());

async function open(t, engineName) {
  const browser = await playwright[engineName].launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  t.after(async () => { await context.close().catch(() => {}); await browser.close(); });
  return context;
}
const addRect = (page, id, pageName) => page.evaluate(async ([V, id, pageName]) => {
  const { state } = await import('/js/state.js' + V);
  state.update(s => {
    if (pageName) s.pages.find(p => p.id === s.activePageId).name = pageName;
    s.objects.push({ id, type: 'rect', x: 0, y: 0, w: 5, h: 5 });
  });
}, [V, id, pageName]);
const objectIds = page => page.evaluate(async V => { const { state } = await import('/js/state.js' + V); return state.get().objects.map(o => o.id); }, V);
// 자동 저장(2.5초 뒤 한 번)이 그 물체를 담아 IndexedDB에 쓸 때까지 기다린다.
const storedIds = (page, store = 'snapshots') => page.evaluate(store => new Promise(resolve => {
  const request = indexedDB.open('5e-preview-autosave', 1);
  request.onsuccess = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(store)) { db.close(); return resolve([]); }
    const read = db.transaction(store).objectStore(store).getAll();
    read.onsuccess = () => { db.close(); resolve(read.result.map(row => (row.data?.pages || []).flatMap(p => (p.objects || []).map(o => o.id)))); };
    read.onerror = () => { db.close(); resolve([]); };
  };
  request.onerror = () => resolve([]);
}), store);
const savedWith = async (page, id) => {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    if ((await storedIds(page)).some(ids => ids.includes(id))) return;
    await page.waitForTimeout(250);
  }
  throw new Error(`자동 저장에 ${id}가 쓰이지 않았습니다.`);
};
const startRows = async page => {
  await page.waitForSelector('[data-ss-new="image"]', { state: 'visible', timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('[data-ss-item], .ss-empty'), null, { timeout: 30000 });
  return page.$$eval('[data-ss-item] .ss-nm', nodes => nodes.map(node => node.textContent.trim()));
};

for (const engineName of engines) test(`${engineName}: 시작 창 「새 그림 만들기」로 새로 그려도 이전 작업이 「이어서 하기」에 남는다(F163)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  const url = `${origin}/?mode=pro&mobile=0&exam=0&start=1`;
  await h.navigate(page, url);
  await startRows(page);
  await page.click('[data-ss-new="image"]');
  await addRect(page, 'YESTERDAY', '어제 작업'); await savedWith(page, 'YESTERDAY');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.deepEqual(await startRows(page), ['어제 작업']);
  await page.click('[data-ss-new="image"]');
  await addRect(page, 'TODAY', '오늘 작업'); await savedWith(page, 'TODAY');
  await page.reload({ waitUntil: 'domcontentloaded' });
  const rows = await startRows(page);
  assert.ok(rows.includes('오늘 작업'), `오늘 작업이 목록에 있다: ${rows}`);
  assert.ok(rows.includes('어제 작업'), `어제 작업도 목록에 남는다: ${rows}`);
  await page.locator('[data-ss-item]', { hasText: '어제 작업' }).click();
  await page.waitForFunction(async V => { const { state } = await import('/js/state.js' + V); return state.get().objects.some(o => o.id === 'YESTERDAY'); }, V);
  assert.deepEqual(await objectIds(page), ['YESTERDAY']);
});

for (const engineName of engines) test(`${engineName}: 복구 창에서 「나중에」를 고르고 새로 그려도 이전 작업을 복구할 수 있다(F163)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  const url = `${origin}/?mode=pro&mobile=0&exam=0`;
  await h.navigate(page, url); await h.ready(page);
  await addRect(page, 'OLD'); await savedWith(page, 'OLD');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '나중에', exact: true }).click();
  await h.ready(page);
  await addRect(page, 'NEW'); await savedWith(page, 'NEW');
  await page.reload({ waitUntil: 'domcontentloaded' });
  // 다음에 켤 때 이전 작업(OLD)을 복구 창에서 골라 되살릴 수 있어야 한다.
  const restore = page.locator('.recovery-checkpoint-dialog [data-act="restore"]');
  await restore.waitFor({ timeout: 60000 });
  await page.locator('.recovery-checkpoint-dialog [data-recovery-checkpoint]').first().check();
  await restore.click();
  await page.waitForFunction(async V => { const { state } = await import('/js/state.js' + V); return state.get().objects.some(o => o.id === 'OLD'); }, V, { timeout: 30000 });
  assert.deepEqual(await objectIds(page), ['OLD']);
});
