// 1.7.3 갈래 ④ 저장·복구·보안: 아트보드 크기 바꾼 뒤 ⌘Z(F008), 같은 그림 한 번만 저장(F027),
// 빈 5E_hwp 초안 저장 건너뛰기(F056), 바깥 그림 빗금 표시·알림, 복구 창 하나로·이어서 하기 목록.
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
const stateOf = page => page.evaluate(async V => {
  const { state } = await import('/js/state.js' + V);
  const s = state.get();
  return { artboard: { ...s.artboard }, objects: s.objects.map(o => ({ id: o.id, x: o.x })), undo: s.undoStack.length };
}, V);

for (const engineName of engines) test(`${engineName}: 아트보드 크기를 바꾼 바로 뒤 ⌘Z가 그 앞의 다른 편집을 되돌리지 않는다(F008)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await page.evaluate(async V => {
    const { state } = await import('/js/state.js' + V);
    state.update(s => { s.objects.push({ id: 'R1', type: 'rect', x: 50, y: 0, w: 5, h: 5, layerId: 1 }); });
    // 한 칸 옮기기(실행 취소에 남는 편집)
    state.update(s => { s.undoStack.push(JSON.parse(JSON.stringify(s.objects))); s.redoStack = []; s.objects[0].x = 50.5; });
  }, V);
  const before = await stateOf(page);
  assert.equal(before.objects[0].x, 50.5);
  await page.locator('.insp-ab-preset', { hasText: '60×40' }).first().click();
  assert.deepEqual((await stateOf(page)).artboard, { w: 60, h: 40 });
  await page.evaluate(async V => { const { undo } = await import('/js/transform.js' + V); const { state } = await import('/js/state.js' + V); undo(state); }, V);
  const after = await stateOf(page);
  assert.deepEqual(after.artboard, { w: 60, h: 40 }, '아트보드 크기는 실행 취소에 들지 않는다');
  assert.equal(after.objects[0].x, 50.5, '그 앞의 편집(옮기기)은 그대로 남는다');
  // 한 번 더 ⌘Z면 그 앞의 편집이 되돌아간다.
  await page.evaluate(async V => { const { undo } = await import('/js/transform.js' + V); const { state } = await import('/js/state.js' + V); undo(state); }, V);
  const again = await stateOf(page);
  assert.equal(again.objects[0].x, 50);
  assert.deepEqual(again.artboard, { w: 60, h: 40 });
});

// F056: 5E_hwp를 빈 문서로 한 번 열었다 닫은 뒤에는 5E_image 변경마다 시험지 초안(그림 전체 복제·zip)을 다시 쓰지 않는다.
const examDraftStamp = page => page.evaluate(() => new Promise(resolve => {
  const request = indexedDB.open('5e-rhwp-exam', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('drafts');
  request.onsuccess = () => {
    const db = request.result, read = db.transaction('drafts').objectStore('drafts').getAll(IDBKeyRange.bound('meta:', 'meta:￿'));
    read.onsuccess = () => { db.close(); resolve(Math.max(0, ...read.result.map(row => row.updatedAt || 0))); };
    read.onerror = () => { db.close(); resolve(-1); };
  };
  request.onerror = () => resolve(-1);
}));
for (const engineName of engines) test(`${engineName}: 빈 5E_hwp를 한 번 열어 본 뒤 그림을 고쳐도 시험지 초안 저장이 돌지 않는다(F056)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0`); await h.ready(page);
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects.push({ id: 'P1', type: 'rect', x: 0, y: 0, w: 5, h: 5, layerId: 1 }); }); }, V);
  await page.evaluate(() => document.querySelector('.app-switch-image [data-app-switch="hwp"]').click());
  await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]', { state: 'attached', timeout: 90000 }); await h.idle(page);
  // 열어 둔 동안 화면 쪽 상태가 한 번이라도 바뀌면(보기 이동 등) 「5E_hwp를 쓴 것」으로 쳐졌다.
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.viewBox = { ...s.viewBox, x: s.viewBox.x + 1 }; }); }, V);
  await page.waitForTimeout(3000);
  await h.action(page, 'close'); await page.waitForTimeout(10000);
  const settled = await examDraftStamp(page);
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects.find(o => o.id === 'P1').x += 1; }); }, V);
  await page.waitForTimeout(11000);
  assert.equal(await examDraftStamp(page), settled, '그림만 바뀌었고 시험지는 빈 문서 그대로라 초안을 다시 쓰지 않는다');
});

// F027: 같은 그림(바이트가 같은 data URL)은 자동 저장에 한 번만 담는다. 되살리면 그림이 그대로 돌아오고, 옛 저장본도 읽힌다.
const dataBytes = page => page.evaluate(async () => {
  const sum = (dbName, stores) => new Promise(resolve => {
    const request = indexedDB.open(dbName);
    request.onsuccess = () => {
      const db = request.result, names = stores.filter(n => db.objectStoreNames.contains(n));
      if (!names.length) { db.close(); return resolve(0); }
      let total = 0;
      const tx = db.transaction(names);
      const walk = v => { if (typeof v === 'string') { if (v.startsWith('data:')) total += v.length; } else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k]); };
      for (const n of names) { const r = tx.objectStore(n).getAll(); r.onsuccess = () => walk(r.result); }
      tx.oncomplete = () => { db.close(); resolve(total); };
    };
    request.onerror = () => resolve(0);
  });
  return (await sum('5e-preview-autosave', ['snapshots', 'checkpoints'])) + (await sum('5e-preview-autosave-assets', ['assets']));
});
const snapshotCount = page => page.evaluate(() => new Promise(resolve => {
  const request = indexedDB.open('5e-preview-autosave');
  request.onsuccess = () => { const db = request.result; if (!db.objectStoreNames.contains('snapshots')) { db.close(); return resolve(0); } const r = db.transaction('snapshots').objectStore('snapshots').count(); r.onsuccess = () => { db.close(); resolve(r.result); }; };
  request.onerror = () => resolve(0);
}));
const noiseImage = page => page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 600; c.height = 400;
  const g = c.getContext('2d'), d = g.createImageData(600, 400); let r = 7;
  for (let i = 0; i < d.data.length; i += 4) { r = (r * 1103515245 + 12345) & 0x7fffffff; d.data[i] = r & 255; d.data[i + 1] = (r >> 8) & 255; d.data[i + 2] = (r >> 16) & 255; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return c.toDataURL('image/png');
});
const imageSrc = page => page.evaluate(async V => { const { state } = await import('/js/state.js' + V); return state.get().objects.find(o => o.id === 'IMG')?.src || null; }, V);
const waitUntil = async (fn, what, ms = 30000) => { const until = Date.now() + ms; while (Date.now() < until) { if (await fn()) return; await new Promise(r => setTimeout(r, 250)); } throw new Error(what); };

for (const engineName of engines) test(`${engineName}: 같은 그림은 자동 저장에 한 번만 담고, 되살리면 그대로 돌아온다(F027)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const src = await noiseImage(page);
  await page.evaluate(async ([V, src]) => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects.push({ id: 'IMG', type: 'image', src, x: -20, y: -15, w: 40, h: 30, layerId: 1, mode: 'edit', exportable: true }); }); }, [V, src]);
  for (let i = 1; i <= 5; i++) {
    const before = await snapshotCount(page);
    await page.evaluate(async ([V, i]) => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects.find(o => o.id === 'IMG').x = -20 + i; }); }, [V, i]);
    await waitUntil(async () => (await snapshotCount(page)) > before, `자동 저장 ${i}번째가 쓰이지 않았습니다.`);
  }
  const stored = await dataBytes(page);
  assert.ok(stored < src.length * 1.5, `그림 ${src.length}자를 저장 ${await snapshotCount(page)}줄에 걸쳐 한 번만 담는다: ${stored}`);
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0&start=1`);
  await page.waitForSelector('[data-ss-item]', { state: 'visible', timeout: 90000 });
  await page.locator('[data-ss-item]').first().click();
  await waitUntil(async () => (await imageSrc(page)) !== null, '되살린 그림이 없습니다.');
  assert.equal(await imageSrc(page), src, '되살린 그림이 바이트 그대로');
});

for (const engineName of engines) test(`${engineName}: 그림을 통째로 담은 옛 자동 저장본도 그대로 되살린다(F027 호환)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const src = await noiseImage(page);
  await page.evaluate(([src]) => new Promise((resolve, reject) => {
    const request = indexedDB.open('5e-preview-autosave', 1);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('snapshots', 'readwrite'), store = tx.objectStore('snapshots');
      store.clear();
      const ts = Date.now() + 60000;
      store.add({ id: [ts, 'old-session', 1], ts, data: { version: '0.17', activePageId: 'p1', pages: [{ id: 'p1', name: '옛 저장본', objects: [{ id: 'IMG', type: 'image', src, x: 0, y: 0, w: 40, h: 30, layerId: 1 }] }] } });
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
  }), [src]);
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0&start=1`);
  await page.waitForSelector('[data-ss-item]', { state: 'visible', timeout: 90000 });
  await page.locator('[data-ss-item]', { hasText: '옛 저장본' }).first().click();
  await waitUntil(async () => (await imageSrc(page)) !== null, '옛 저장본 그림이 없습니다.');
  assert.equal(await imageSrc(page), src);
});
