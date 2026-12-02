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

// 시안 30 1절: 「이어서 하기」 — 복구 창은 한 번(자동 저장이 맨 위), 기록 종류 이름, 최근 20개·30일 보관, 시작 창 「모두 보기」.
const DAY = 864e5;
const seedRecovery = (page, { latest = true, checkpoints = [] } = {}) => page.evaluate(([latest, checkpoints]) => new Promise((resolve, reject) => {
  const doc = (name, id) => ({ version: '0.17', activePageId: 'p1', pages: [{ id: 'p1', name, objects: [{ id, type: 'rect', x: 0, y: 0, w: 5, h: 5 }] }] });
  const request = indexedDB.open('5e-preview-autosave', 1);
  request.onsuccess = () => {
    const db = request.result, tx = db.transaction(['snapshots', 'checkpoints'], 'readwrite');
    const snaps = tx.objectStore('snapshots'), cps = tx.objectStore('checkpoints');
    snaps.clear(); cps.clear();
    const now = Date.now();
    if (latest) snaps.add({ id: [now - 3 * 60e3, 'seed-session', 1], ts: now - 3 * 60e3, data: doc('열의 이동 실험', 'LATEST') });
    for (const c of checkpoints) cps.add({ ts: now - c.ago, reason: c.reason, label: c.label, pageCount: 1, ...(c.pinned ? { pinned: true } : {}), data: doc(c.label, c.id || c.label) });
    tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
  };
  request.onerror = () => reject(request.error);
}), [latest, checkpoints]);
const checkpointLabels = page => page.evaluate(() => new Promise(resolve => {
  const request = indexedDB.open('5e-preview-autosave', 1);
  request.onsuccess = () => { const db = request.result, r = db.transaction('checkpoints').objectStore('checkpoints').getAll(); r.onsuccess = () => { db.close(); resolve(r.result.map(row => row.label)); }; };
}));
const SEVEN = [
  { reason: 'deferred', label: '세포 분열 그림', ago: 40 * 60e3 },
  { reason: 'other-tab', label: '렌즈 굴절 도식', ago: 2 * 3600e3 },
  { reason: 'open-exam', label: '전기 회로', ago: 3 * 3600e3 },
  { reason: 'mode-switch', label: '물의 상태 변화', ago: 1.2 * DAY },
  { reason: 'fresh-start', label: '지층 단면', ago: 3 * DAY },
  { reason: 'other-restored', label: '빛의 합성', ago: 4 * DAY },
];

for (const engineName of engines) test(`${engineName}: 켤 때 복구 창이 한 번만 뜨고 자동 저장이 맨 위에 있다(시안 30 1절)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await seedRecovery(page, { checkpoints: SEVEN.slice(0, 3) });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const dialog = page.locator('.recovery-checkpoint-dialog [role="dialog"]');
  await dialog.waitFor({ timeout: 60000 });
  assert.equal((await dialog.locator('.modal-title').textContent()).trim(), '이어서 할 작업 고르기');
  assert.match(await dialog.textContent(), /자동 저장된 작업과 보관해 둔 작업입니다\. 골라서 이어서 하세요\./);
  assert.match(await dialog.textContent(), /최근 20개를 30일 동안 보관합니다\. 더 오래된 것은 저절로 지워집니다\./);
  const rows = await dialog.locator('.recovery-checkpoint-row').evaluateAll(rows => rows.map(r => r.textContent.replace(/\s+/g, ' ').trim()));
  assert.equal(rows.length, 4);
  assert.match(rows[0], /^열의 이동 실험 자동 저장 · 1쪽 · 3분 전$/);
  assert.match(rows[1], /^세포 분열 그림 나중에로 미룬 작업 · 1쪽 · 40분 전$/);
  assert.match(rows[2], /^렌즈 굴절 도식 다른 탭에서 하던 작업 · 1쪽 · (오늘|어제) \d\d:\d\d$/);
  assert.match(rows[3], /^전기 회로 시험지를 열기 전 그림 · 1쪽 /);
  assert.equal(await dialog.locator('.recovery-kind-auto').count(), 1, '자동 저장 이름은 파란 글');
  assert.ok(await dialog.locator('[data-recovery-checkpoint]').first().isChecked(), '자동 저장이 처음 골라져 있다');
  const buttons = await dialog.locator('.modal-actions button').allTextContents();
  assert.deepEqual(buttons.map(s => s.trim()), ['나중에 (목록에 남김)', '이어서 하기']);
  await dialog.getByRole('button', { name: '나중에 (목록에 남김)' }).click();
  await page.waitForTimeout(2500);
  assert.equal(await page.locator('.cd-overlay, .recovery-checkpoint-dialog').count(), 0, '두 번째 창이 뜨지 않는다');
  assert.ok((await checkpointLabels(page)).includes('열의 이동 실험'), '「나중에」를 고른 자동 저장은 목록에 남는다');
});

for (const engineName of engines) test(`${engineName}: 복구 창에서 자동 저장 줄을 골라 이어서 하면 그 작업이 열린다(시안 30 1절)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await seedRecovery(page, { checkpoints: SEVEN.slice(0, 1) });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const dialog = page.locator('.recovery-checkpoint-dialog [role="dialog"]');
  await dialog.waitFor({ timeout: 60000 });
  await dialog.getByRole('button', { name: '이어서 하기' }).click();
  await waitUntil(async () => (await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); return state.get().objects.map(o => o.id).join(','); }, V)) === 'LATEST', '자동 저장이 열리지 않았습니다.');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.cd-overlay, .recovery-checkpoint-dialog').count(), 0);
});

for (const engineName of engines) test(`${engineName}: 시작 창 「이어서 하기」는 종류·시각 한 줄, 5개 넘으면 「모두 보기」로 그 자리에서 펼친다(시안 30 1절)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await seedRecovery(page, { checkpoints: SEVEN });
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0&start=1`);
  await page.waitForSelector('.ss-win.is-ready [data-ss-item]', { state: 'visible', timeout: 90000 });
  await page.waitForTimeout(900); // 고르기 칸이 들어오는 0.9초
  const visible = () => page.locator('[data-ss-item]').evaluateAll(items => items.filter(i => i.getClientRects().length).map(i => i.querySelector('.ss-meta').textContent.trim()));
  const metas = await visible();
  assert.equal(metas.length, 5);
  assert.equal(metas[0], '자동 저장 · 3분 전');
  assert.equal(metas[1], '나중에로 미룬 작업 · 40분 전');
  assert.match(metas[4], /^다른 모드로 가기 전 · (어제 \d\d:\d\d|\d+월 \d+일)$/);
  assert.equal(await page.locator('[data-ss-item] .ss-meta .ss-kind-auto').count(), 1, '자동 저장 이름은 파란 글');
  assert.match(await page.locator('[data-ss-item]').first().getAttribute('title'), /1쪽/, '쪽 수는 마우스를 올리면 보인다');
  const more = page.locator('[data-ss-more]');
  assert.equal((await more.textContent()).trim(), '보관된 작업 모두 보기 · 2개 더 →');
  assert.match(await page.locator('.ss-note').textContent(), /최근 20개를 30일 동안 보관/);
  await more.click();
  assert.equal((await visible()).length, 7);
  assert.equal(await more.isVisible(), false);
  const scrolls = await page.locator('[data-ss-recent]').evaluate(el => ({ overflow: getComputedStyle(el).overflowY }));
  assert.equal(scrolls.overflow, 'auto', '펼친 목록은 칸 안에서 굴린다');
});

for (const engineName of engines) test(`${engineName}: 「이어서 하기」 기록은 최근 20개를 30일 동안 둔다(고정한 것은 남김)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const many = Array.from({ length: 24 }, (_, i) => ({ reason: 'deferred', label: `기록 ${i + 1}`, ago: (i + 1) * 3600e3 }));
  many.push({ reason: 'deferred', label: '아주 옛 기록', ago: 40 * DAY });
  many.push({ reason: 'deferred', label: '고정한 옛 기록', ago: 45 * DAY, pinned: true });
  await seedRecovery(page, { latest: false, checkpoints: many });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await h.declineRecovery(page);
  const labels = await checkpointLabels(page);
  assert.ok(!labels.includes('아주 옛 기록'), '30일이 지난 기록은 지운다');
  assert.ok(labels.includes('고정한 옛 기록'), '고정한 기록은 남긴다');
  assert.ok(labels.includes('기록 1') && labels.includes('기록 19'), `최근 것은 남긴다: ${labels}`);
  assert.ok(!labels.includes('기록 21'), `20개를 넘는 오래된 것은 지운다: ${labels}`);
  assert.equal(labels.filter(l => l !== '고정한 옛 기록').length, 20);
});

// 시안 30 2절(안 B): 보안 때문에 바깥 그림을 불러오지 않았으면 빗금 칸 + 「바깥 그림 · 불러오지 않음」 꼬리표 + 알림 한 번.
// 빗금은 편집 화면에만(내보내기 SVG에는 없음), 객체를 지우면 표시도 없어진다. 뺀 수가 0이면 알림이 없다.
const blockedMarks = page => page.locator('#scene [data-ui="blocked-image"]');
for (const engineName of engines) test(`${engineName}: 바깥 그림을 불러오지 않았으면 빗금 칸과 꼬리표를 보이고 한 번 알린다(시안 30 2절)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const json = await page.evaluate(async V => {
    const { serialize } = await import('/js/project-io.js' + V);
    const { state } = await import('/js/state.js' + V);
    const data = serialize(state.get());
    data.pages[0].objects = [
      { id: 'OK', type: 'rect', x: -40, y: -25, w: 10, h: 10, layerId: 1 },
      { id: 'EXT1', type: 'image', src: 'https://example.invalid/a.png', x: 0, y: -25, w: 30, h: 20, layerId: 1 },
      { id: 'EXT2', type: 'image', src: '//example.invalid/b.png', x: -20, y: 5, w: 30, h: 20, layerId: 1 },
    ];
    return JSON.stringify(data);
  }, V);
  await page.setInputFiles('#project-source-file', { name: '바깥그림.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  const confirm = page.locator('.cd-overlay').getByRole('button', { name: /열기|바꾸기|확인/ }).last();
  if (await confirm.waitFor({ timeout: 3000 }).then(() => true, () => false)) await confirm.click();
  await waitUntil(async () => (await blockedMarks(page).count()) === 2, '빗금 칸 두 개가 보이지 않습니다.');
  assert.match(await blockedMarks(page).first().textContent(), /바깥 그림 · 불러오지 않음/);
  const toast = page.locator('.cbs-toast');
  await waitUntil(async () => /바깥 그림 2개를 불러오지 않았습니다/.test(await toast.textContent()), '알림이 뜨지 않았습니다.');
  assert.match(await toast.textContent(), /보안을 위해 · 빗금 칸에 다른 그림을 넣어 바꾸세요/);
  const exported = await page.evaluate(async V => {
    const { buildExportSvg } = await import('/js/svg-export.js' + V);
    const { state } = await import('/js/state.js' + V);
    const svg = buildExportSvg(state.get());
    return typeof svg === 'string' ? svg : new XMLSerializer().serializeToString(svg.svg || svg);
  }, V);
  assert.doesNotMatch(exported, /바깥 그림|blocked-image/, '내보내기에는 빗금·꼬리표가 없다');
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects = s.objects.filter(o => o.id !== 'EXT1'); }); }, V);
  await waitUntil(async () => (await blockedMarks(page).count()) === 1, '지운 객체의 빗금이 남아 있습니다.');
});

for (const engineName of engines) test(`${engineName}: 뺀 바깥 그림이 없으면(0개) 알림이 없다(시안 30 2절)`, { timeout: 120000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const shown = await page.evaluate(async V => {
    const { blankOutsideImageSources } = await import('/js/image-src-policy.js' + V);
    blankOutsideImageSources([{ id: 'a', type: 'image', src: 'data:image/png;base64,AAAA' }, { id: 'b', type: 'image', src: '' }]);
    await new Promise(r => setTimeout(r, 400));
    return document.querySelector('.cbs-toast')?.classList.contains('show') && /바깥 그림/.test(document.querySelector('.cbs-toast').textContent);
  }, V);
  assert.ok(!shown);
});

// F139: 일괄 내보내기 중 Esc를 누르면 창만 닫히고 남은 페이지를 끝까지 내보냈다 — 다음 페이지 전에 멈춘다.
test('chromium: 일괄 내보내기 중 Esc를 누르면 남은 페이지를 내보내지 않는다(F139)', { timeout: 240000 }, async t => {
  const context = await open(t, 'chromium'), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const dirName = 'batch-esc';
  await page.evaluate(async ([V, dirName]) => {
    window.showSaveFilePicker = undefined;
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry(dirName, { recursive: true }); } catch { }
    const dir = await root.getDirectoryHandle(dirName, { create: true });
    const { idbSet } = await import('/js/idb-store.js' + V);
    await idbSet('export-dir-handle', dir);
    const { state } = await import('/js/state.js' + V);
    const layers = [{ id: 1, name: '레이어 1', visible: true }];
    const list = Array.from({ length: 6 }, (_, i) => ({ id: 'pg' + (i + 1), name: '페이지 ' + (i + 1), meta: { number: '', points: '' },
      objects: [{ id: 'r' + i, type: 'rect', x: -10, y: -10, w: 20, h: 20, strokeWidth: 0.5, layerId: 1 }], guides: [], layers, artboard: { w: 210, h: 297 } }));
    state.update(s => { s.pages = list; s.activePageId = 'pg1'; s.objects = list[0].objects; s.guides = []; s.layers = layers; s.artboard = list[0].artboard; });
    const { openBatchExport } = await import('/js/export-batch.js' + V);
    void openBatchExport({ state, dpi: 600, options: { includeReferenceImages: true }, baseName: '검사' });
  }, [V, dirName]);
  await page.waitForSelector('#batch-export-overlay:not([hidden])');
  await page.waitForFunction(() => !document.querySelector('#batch-confirm').disabled);
  const count = () => page.evaluate(async dirName => { const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(dirName); let n = 0; for await (const _ of dir.keys()) if (!_.endsWith('.crswap')) n++; return n; }, dirName);
  await page.click('#batch-confirm');
  await waitUntil(async () => (await count()) >= 1, '첫 페이지가 내보내지지 않았습니다.', 60000);
  await page.keyboard.press('Escape');
  const atEsc = await count();
  await page.waitForTimeout(8000);
  const after = await count();
  assert.ok(after <= atEsc + 1, `Esc 뒤로는 하던 한 장까지만: Esc 때 ${atEsc}개 → ${after}개`);
  assert.ok(after < 6, `남은 페이지를 끝까지 내보내지 않는다: ${after}개`);
  assert.equal(await page.locator('#batch-export-overlay').isHidden(), true);
  assert.equal(await page.locator('[role=dialog], [role=alertdialog]').filter({ hasText: /페이지를 내보냈습니다|폴더에 저장했습니다/ }).count(), 0, '다 끝났다는 알림이 뜨지 않는다');
});

// F143: 내보내기 글꼴(Latin Modern Roman 정자체) 받기가 한 번 끊기면 그 세션 내내 글꼴 없이 내보냈다 — 다음 내보내기에서 다시 받는다.
for (const engineName of engines) test(`${engineName}: 내보내기 글꼴 받기가 한 번 끊겨도 다음 내보내기에서 다시 받는다(F143)`, { timeout: 120000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  let aborted = 0;
  await page.route('**/fonts/lmroman10-regular.woff2*', route => { if (aborted++ === 0) return route.abort(); return route.continue(); });
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const css = () => page.evaluate(async V => { const { ensureEmbeddedFonts } = await import('/js/svg-export.js' + V); return ensureEmbeddedFonts(); }, V);
  const regular = text => /font-family:"Latin Modern Roman";font-style:normal/.test(text);
  // 앱을 열 때 미리 받기가 끊겼다(aborted). 내보낼 때 다시 받아 정자체가 들어가야 한다.
  const first = await css();
  assert.ok(aborted >= 1, '미리 받기가 한 번 끊겼다');
  assert.equal(regular(first) || regular(await css()), true, '다음 내보내기에서 다시 받아 정자체가 들어간다');
});

// F169: 모두 지운 뒤 새로 고치면 지운 그림이 복구로 다시 나왔다(빈 도면은 자동 저장하지 않아 마지막 「있던」 상태가 남음).
for (const engineName of engines) test(`${engineName}: 모두 지운 뒤 새로 고치면 지운 그림이 복구로 다시 나오지 않는다(F169)`, { timeout: 180000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects.push({ id: 'GONE', type: 'rect', x: 0, y: 0, w: 5, h: 5, layerId: 1 }); }); }, V);
  await waitUntil(async () => (await snapshotCount(page)) > 0, '자동 저장이 쓰이지 않았습니다.');
  await page.evaluate(async V => { const { state } = await import('/js/state.js' + V); state.update(s => { s.objects = []; }); }, V);
  await waitUntil(async () => (await snapshotCount(page)) === 0, '모두 지운 뒤에도 지운 그림이 자동 저장에 남아 있습니다.', 15000);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await h.ready(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.recovery-checkpoint-dialog, .cd-overlay').count(), 0, '지운 그림을 복구하자고 묻지 않는다');
});
