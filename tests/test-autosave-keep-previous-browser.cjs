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
// waitForFunction에 async 함수를 주면 약속(참) 자체로 바로 통과하므로 직접 돈다(test-171-desktop-b3-browser.cjs와 같은 까닭).
const objectsInclude = async (page, id) => {
  const until = Date.now() + 30000;
  while (Date.now() < until) { if ((await objectIds(page)).includes(id)) return; await page.waitForTimeout(200); }
  throw new Error(`그림에 ${id}가 들어오지 않았습니다.`);
};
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
  await objectsInclude(page, 'YESTERDAY');
  assert.deepEqual(await objectIds(page), ['YESTERDAY']);
});

for (const engineName of engines) test(`${engineName}: 복구 창에서 「나중에」를 고르고 새로 그려도 이전 작업을 복구할 수 있다(F163)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  const url = `${origin}/?mode=pro&mobile=0&exam=0`;
  await h.navigate(page, url); await h.ready(page);
  await addRect(page, 'OLD'); await savedWith(page, 'OLD');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '나중에 (목록에 남김)', exact: true }).click();
  await h.ready(page);
  await addRect(page, 'NEW'); await savedWith(page, 'NEW');
  await page.reload({ waitUntil: 'domcontentloaded' });
  // 다음에 켤 때 이전 작업(OLD)을 복구 창에서 골라 되살릴 수 있어야 한다.
  const restore = page.locator('.recovery-checkpoint-dialog [data-act="restore"]');
  await restore.waitFor({ timeout: 60000 });
  // 맨 위는 마지막 자동 저장(NEW), 그 아래가 「나중에」로 남긴 OLD.
  await page.locator('.recovery-checkpoint-dialog .recovery-checkpoint-row', { hasText: '나중에로 미룬 작업' }).locator('input').check();
  await restore.click();
  await objectsInclude(page, 'OLD');
  assert.deepEqual(await objectIds(page), ['OLD']);
});

// F164: 그림 작업 중 시험지(.5e exam)를 열면 확인 문구(「지금 작업은 먼저 자동 저장한 뒤 바꿉니다」)대로 지금 그림을 복구 기록에 남긴다.
for (const engineName of engines) test(`${engineName}: 그림 작업 중 시험지를 열어도 지금 그림이 복구 기록에 남는다(F164)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await addRect(page, 'MYWORK'); await savedWith(page, 'MYWORK');
  const examBytes = await page.evaluate(async V => {
    const { buildExamProject } = await import('/js/rhwp-exam-project.js' + V);
    const doc = new Uint8Array(await (await fetch('/assets/exampool/forms/middle-a4.hwpx')).arrayBuffer());
    const drawing = { version: '0.17', activePageId: 'xp', pages: [{ id: 'xp', name: '시험지 그림', objects: [{ id: 'EXAMFIG', type: 'ellipse', x: 0, y: 0, w: 5, h: 5 }] }] };
    const blob = buildExamProject({ projectId: 'keep-previous-exam', name: '검사 시험지', documentBytes: doc, figures: [], workspace: { drawing } });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, V);
  await page.setInputFiles('#project-source-file', { name: 'exam.5e', mimeType: 'application/zip', buffer: Buffer.from(examBytes) });
  await page.getByRole('button', { name: '열기', exact: true }).click();
  const until = Date.now() + 60000;
  while (Date.now() < until && (await objectIds(page)).includes('MYWORK')) await page.waitForTimeout(250);
  assert.equal((await objectIds(page)).includes('MYWORK'), false, '시험지가 열렸다');
  const kept = await storedIds(page, 'checkpoints');
  assert.ok(kept.some(ids => ids.includes('MYWORK')), `시험지를 열기 전 그림이 복구 기록에 남는다: ${JSON.stringify(kept)}`);
});

// F165: 고친 직후(자동 저장 2.5초 전) 새로 고치거나 탭을 닫아도 마지막 편집이 자동 저장에 남는다.
for (const engineName of engines) test(`${engineName}: 고친 직후 탭을 닫거나 새로 고쳐도 마지막 편집이 자동 저장에 남는다(F165)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName);
  const url = `${origin}/?mode=pro&mobile=0&exam=0`;
  let page = await context.newPage();
  const restored = async ids => {
    await page.getByRole('button', { name: '이어서 하기', exact: true }).click();
    const until = Date.now() + 30000;
    while (Date.now() < until && (await objectIds(page)).length < ids.length) await page.waitForTimeout(200);
    return objectIds(page);
  };
  await h.navigate(page, url); await h.ready(page);
  // 자동 저장이 켜진 뒤(한 번 쓰인 것으로 확인)에 고친다.
  await addRect(page, 'WARM'); await savedWith(page, 'WARM');
  await addRect(page, 'CLOSE-200');
  await page.waitForTimeout(200);
  await page.close({ runBeforeUnload: true });
  page = await context.newPage();
  await page.goto(`${origin}/robots.txt`).catch(() => {});
  assert.ok((await storedIds(page)).some(ids => ids.includes('CLOSE-200')), '탭을 닫기 0.2초 전 편집이 남는다');
  await h.navigate(page, url);
  assert.deepEqual(await restored(['WARM', 'CLOSE-200']), ['WARM', 'CLOSE-200']);
  await addRect(page, 'RELOAD-200');
  await page.waitForTimeout(200);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.deepEqual(await restored(['WARM', 'CLOSE-200', 'RELOAD-200']), ['WARM', 'CLOSE-200', 'RELOAD-200'], '새로 고치기 0.2초 전 편집도 복구된다');
});

// F167: 설치판은 창을 닫을 때 묻지 않는다 — 대신 닫기 직전에 주 프로그램이 부르는 fiveEFlushAutosave()가 기다리지 않고 바로 자동 저장을 쓴다.
for (const engineName of engines) test(`${engineName}: 창 닫기 직전 자동 저장 비우기는 2.5초를 기다리지 않고 바로 쓴다(F167)`, { timeout: 240000 }, async t => {
  const context = await open(t, engineName), page = await context.newPage();
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  await addRect(page, 'WARM'); await savedWith(page, 'WARM');
  await addRect(page, 'BEFORE-CLOSE');
  const flushed = await page.evaluate(async () => {
    if (typeof window.fiveEFlushAutosave !== 'function') return 'missing';
    const started = performance.now(); await window.fiveEFlushAutosave(); return performance.now() - started;
  });
  assert.notEqual(flushed, 'missing', '닫기 직전 자동 저장 비우기가 있다');
  assert.ok(flushed < 2000, `기다리지 않고 바로 쓴다: ${flushed}ms`);
  assert.ok((await storedIds(page)).some(ids => ids.includes('BEFORE-CLOSE')), '비운 뒤 마지막 편집이 자동 저장에 있다');
});

// F166: 같은 브라우저에서 탭 두 개로 번갈아 그려도 두 작업이 모두 「이어서 하기」에 남는다(한 저장소를 나눠 써 한쪽이 밀려나던 문제).
for (const engineName of engines) test(`${engineName}: 탭 두 개에서 번갈아 그려도 두 탭의 작업이 모두 「이어서 하기」에 남는다(F166)`, { timeout: 300000 }, async t => {
  const context = await open(t, engineName);
  const url = `${origin}/?mode=pro&mobile=0&exam=0`;
  const A = await context.newPage(); await h.navigate(A, url); await h.ready(A);
  const B = await context.newPage(); await h.navigate(B, url); await h.ready(B);
  // 한 탭의 자동 저장(8개)이 넘치도록 번갈아 6번씩 고친다.
  for (let i = 1; i <= 6; i++) {
    await addRect(A, `A${i}`, 'A 탭 작업'); await savedWith(A, `A${i}`);
    await addRect(B, `B${i}`, 'B 탭 작업'); await savedWith(B, `B${i}`);
  }
  await A.close({ runBeforeUnload: true }); await B.close({ runBeforeUnload: true });
  const page = await context.newPage();
  await h.navigate(page, `${url}&start=1`);
  const rows = await startRows(page);
  assert.ok(rows.includes('B 탭 작업'), `마지막에 저장한 탭 작업: ${rows}`);
  assert.ok(rows.includes('A 탭 작업'), `다른 탭 작업도 목록에 남는다: ${rows}`);
  await page.locator('[data-ss-item]', { hasText: 'A 탭 작업' }).click();
  await objectsInclude(page, 'A6');
  assert.deepEqual(await objectIds(page), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
});

for (const engine of engines) test(engine + ' 그림 포함 복구와 누락된 그림의 원본 보호', async t => {
 const p = await (await open(t, engine)).newPage();
 await p.route('**/storage-test', r => r.fulfill({ contentType:'text/html', body:'<body></body>' }));
 await p.goto(origin + '/storage-test');
 const result = await p.evaluate(async () => {
 const {initAutosave,createRecoveryCheckpoint,restoreRecoveryCheckpoint}=await import('/js/autosave.js');
 const {createStore}=await import('/js/store.js');
 const img='data:image/png;base64,'+'a'.repeat(21000);
 const layers=[1,2,3].map(id=>({id,name:'레이어 '+id,visible:true}));
 const page={name:'first',id:'a',objects:[{id:'i',type:'image',layerId:1,x:2,y:3,w:20,h:10,src:img,opacity:1}],guides:[],layers,artboard:{w:160,h:80}};
 const st=createStore({...page,pages:[page],activePageId:'a',groups:[],undoStack:[],redoStack:[],selectedIds:[],selectedGuideId:null,activeLayerId:1});
 await initAutosave(st);
 const cp=await createRecoveryCheckpoint(st);
 const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
 const db=await req(indexedDB.open('5e-preview-autosave'));
 const latest=async()=> (await req(db.transaction('snapshots').objectStore('snapshots').getAll())).at(-1);
 st.update(s=>{s.objects[0].x=77});
 if(!await window.fiveEFlushAutosave()||(await latest()).data.pages[0].objects[0].x!==77)throw Error('flush');
 await restoreRecoveryCheckpoint(st,cp);
 if(st.get().objects[0].src!==img||st.get().objects[0].x!==2)throw Error('restore');
 const assets=await req(indexedDB.open('5e-preview-autosave-assets'));
 await req(assets.transaction('assets','readwrite').objectStore('assets').clear());
 st.update(s=>{s.objects[0].x=55});
 let failed=false;
 try{await restoreRecoveryCheckpoint(st,cp)}catch{failed=true}
 return {flush:true,restored:true,missingProtected:failed&&st.get().objects[0].x===55};

 });
 assert.equal(result.missingProtected, true);
});
