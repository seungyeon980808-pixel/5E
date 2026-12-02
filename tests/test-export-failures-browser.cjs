// 내보내기 실패·덮어쓰기 묶음(밤샘 1차 ③): 메뉴로 연 내보내기 창의 파일 이름, 저장 폴더 덮어쓰기,
// 일괄 내보내기 PNG 해상도(pHYs)와 건너뛴 페이지 알림, 큰 그림 PNG 실패 알림, 창 「클립보드에 복사」 크기 상한.
// 저장 폴더는 브라우저 안 폴더(OPFS)로 연결해 실제 디스크를 건드리지 않는다(Chromium: showDirectoryPicker가 있는 엔진).
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const RECT = { id: 'r', type: 'rect', x: -20, y: -10, w: 40, h: 20, strokeWidth: 0.5, layerId: 1 };

async function openApp(browser, origin, { clipboard = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  if (clipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.dismiss());
  await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
  await h.ready(page);
  const rt = h.runtime(page);
  const mod = name => new URL(`${name}${rt.moduleQuery}`, rt.mainUrl).href;
  return { context, page, errors, stateUrl: rt.stateUrl, mod };
}

// 저장 폴더를 OPFS 폴더로 연결하고 저장 위치 묻기 창은 없앤다.
async function connectDir(page, mod, dirName) {
  await page.evaluate(async ({ idbUrl, dirName }) => {
    window.showSaveFilePicker = undefined;
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry(dirName, { recursive: true }); } catch { }
    const dir = await root.getDirectoryHandle(dirName, { create: true });
    const { idbSet } = await import(idbUrl);
    await idbSet('export-dir-handle', dir);
  }, { idbUrl: mod('idb-store.js'), dirName });
}

// 폴더 안 파일: [이름, 크기, pHYs dpi(없으면 null)]
async function listDir(page, dirName) {
  return page.evaluate(async dirName => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(dirName);
    const out = [];
    for await (const [name, handle] of dir.entries()) {
      const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
      let dpi = null;
      for (let p = 8; p + 12 <= bytes.length;) {
        const dv = new DataView(bytes.buffer, p);
        const len = dv.getUint32(0), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
        if (type === 'pHYs') { dpi = Math.round(dv.getUint32(8) * 0.0254); break; }
        if (type === 'IEND') break;
        p += 12 + len;
      }
      out.push([name, bytes.length, dpi]);
    }
    return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }, dirName);
}

async function setDrawing(page, stateUrl, artboard, objects = [RECT]) {
  await page.evaluate(async ({ stateUrl, artboard, objects }) => {
    const { state } = await import(stateUrl);
    state.update(s => { s.objects = objects; s.artboard = artboard; });
  }, { stateUrl, artboard, objects });
}

async function openDialogFromMenu(page) {
  await page.click('#file-menu-btn');
  await page.click('#image-export');
  await page.waitForSelector('#export-overlay:not([hidden])');
  await page.waitForTimeout(300);
}

async function errorToast(page) {
  return page.evaluate(() => {
    const t = document.querySelector('.cbs-toast.show.err');
    return t ? t.textContent.replace(/\s+/g, ' ').trim() : null;
  });
}

async function menuOpenRefreshesName(browser, origin) {
  const { context, page, errors, mod } = await openApp(browser, origin);
  try {
    await openDialogFromMenu(page);
    await page.fill('#export-filename', '앞서 친 이름');
    await page.click('#export-cancel');
    await page.evaluate(async url => { (await import(url)).saveExportDpi(300); }, mod('export-dpi.js'));
    await openDialogFromMenu(page);
    const name = await page.inputValue('#export-filename');
    assert.match(name, /^\d{8}_\d{4}/, `F086: 메뉴로 다시 연 창은 기본 이름(시각)으로 시작해야 한다: ${name}`);
    const dpi = await page.evaluate(() => document.querySelector('#export-dpi .seg-btn.is-active')?.dataset.dpi);
    assert.equal(dpi, '300', 'F086: 메뉴로 다시 연 창은 저장해 둔 해상도를 따른다');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function dirExportKeepsEarlierFile(browser, origin) {
  const { context, page, errors, stateUrl, mod } = await openApp(browser, origin);
  try {
    await connectDir(page, mod, 'export-overwrite');
    await setDrawing(page, stateUrl, { w: 90, h: 60 });
    const exportOnce = async () => {
      await page.keyboard.press('Alt+p');
      await page.waitForSelector('#export-overlay:not([hidden])');
      await page.waitForTimeout(300);
      await page.fill('#export-filename', '같은이름');
      await page.click('#export-confirm');
    };
    // 폴더에 n개가 생길 때까지(쓰기는 창을 닫은 뒤에도 이어진다).
    const waitFiles = async n => {
      for (let i = 0; i < 100; i++) { const files = await listDir(page, 'export-overwrite'); if (files.length >= n) return files; await page.waitForTimeout(200); }
      return listDir(page, 'export-overwrite');
    };
    await exportOnce();
    const first = await waitFiles(1);
    await setDrawing(page, stateUrl, { w: 90, h: 60 }, [{ ...RECT, id: 'e', type: 'ellipse', w: 60, h: 40, strokeWidth: 2, fillLevel: 60 }]);
    await exportOnce();
    await waitFiles(2);
    await page.waitForTimeout(1000);
    const files = await listDir(page, 'export-overwrite');
    assert.deepEqual(files.map(f => f[0]), ['같은이름.png', '같은이름_2.png'], `F140: 같은 이름이면 앞 파일을 덮지 않고 번호를 붙인다: ${JSON.stringify(files)}`);
    assert.equal(files[0][1], first[0][1], 'F140: 앞서 내보낸 파일은 그대로');
    assert.ok(files.every(f => f[2] === 600), `단일 내보내기 PNG에는 600dpi pHYs: ${JSON.stringify(files)}`);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function runBatch(page, stateUrl, mod, pages, dpi) {
  await page.evaluate(async ({ stateUrl, batchUrl, pages, dpi }) => {
    const { state } = await import(stateUrl);
    const layers = [{ id: 1, name: '레이어 1', visible: true }];
    const list = pages.map((ab, i) => ({ id: 'pg' + (i + 1), name: '페이지 ' + (i + 1), meta: { number: '', points: '' },
      objects: [{ id: 'r' + i, type: 'rect', x: -10, y: -10, w: 20, h: 20, strokeWidth: 0.5, layerId: 1 }], guides: [], layers, artboard: ab }));
    state.update(s => { s.pages = list; s.activePageId = 'pg1'; s.objects = list[0].objects; s.guides = []; s.layers = layers; s.artboard = list[0].artboard; });
    const { openBatchExport } = await import(batchUrl);
    void openBatchExport({ state, dpi, options: { includeReferenceImages: true }, baseName: '검사' });
  }, { stateUrl, batchUrl: mod('export-batch.js'), pages, dpi });
  await page.waitForSelector('#batch-export-overlay:not([hidden])');
  await page.waitForFunction(() => !document.querySelector('#batch-confirm').disabled);
  await page.click('#batch-confirm');
  const alert = page.locator('.modal, dialog, [role=dialog], [role=alertdialog]').filter({ hasText: /일괄 내보내기/ }).filter({ hasText: /(내보냈|저장했|오류|못했)/ });
  await alert.first().waitFor({ state: 'visible', timeout: 120000 });
  return (await alert.first().textContent()).replace(/\s+/g, ' ').trim();
}

async function batchPngHasDpi(browser, origin) {
  const { context, page, errors, stateUrl, mod } = await openApp(browser, origin);
  try {
    await connectDir(page, mod, 'export-batch');
    await runBatch(page, stateUrl, mod, [{ w: 90, h: 60 }, { w: 90, h: 60 }], 300);
    const files = await listDir(page, 'export-batch');
    assert.equal(files.length, 2, JSON.stringify(files));
    assert.ok(files.every(f => f[2] === 300), `F091: 일괄 내보내기 PNG에도 고른 해상도(300dpi) pHYs가 들어 있어야 한다: ${JSON.stringify(files)}`);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function batchReportsSkippedPage(browser, origin) {
  const { context, page, errors, stateUrl, mod } = await openApp(browser, origin);
  try {
    await connectDir(page, mod, 'export-batch-skip');
    // 2쪽은 300dpi에서 35433×23622 화소 — 캔버스 한도(한 변 32767)를 넘어 PNG를 만들 수 없다.
    const text = await runBatch(page, stateUrl, mod, [{ w: 90, h: 60 }, { w: 3000, h: 2000 }, { w: 90, h: 60 }], 300);
    const files = await listDir(page, 'export-batch-skip');
    assert.deepEqual(files.map(f => f[0]), ['검사_p1.png', '검사_p3.png']);
    assert.doesNotMatch(text, /3개 페이지/, `F138: 못 만든 페이지까지 세지 않는다: ${text}`);
    assert.match(text, /2개 페이지/, text);
    assert.match(text, /페이지 2/, `F138: 건너뛴 페이지 이름을 알린다: ${text}`);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function hugePngExportTellsUser(browser, origin) {
  const { context, page, errors, stateUrl, mod } = await openApp(browser, origin);
  try {
    await connectDir(page, mod, 'export-huge');
    await setDrawing(page, stateUrl, { w: 3000, h: 2000 });
    await page.keyboard.press('Alt+p');
    await page.waitForSelector('#export-overlay:not([hidden])');
    await page.waitForTimeout(300);
    await page.click('#export-confirm');
    await page.waitForFunction(() => !!document.querySelector('.cbs-toast.show.err'), null, { timeout: 60000 }).catch(() => {});
    const toast = await errorToast(page);
    assert.ok(toast, 'F137: PNG를 만들지 못하면 알림이 떠야 한다');
    assert.match(toast, /너무 커서/, toast);
    assert.doesNotMatch(toast, /[A-Za-z]{4,}/, `알림은 한국어: ${toast}`);
    assert.deepEqual(await listDir(page, 'export-huge'), []);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

async function dialogCopyRespectsClipLimit(browser, origin) {
  const { context, page, errors, stateUrl } = await openApp(browser, origin, { clipboard: true });
  try {
    await setDrawing(page, stateUrl, { w: 800, h: 800 });
    await page.keyboard.press('Alt+p');
    await page.waitForSelector('#export-overlay:not([hidden])');
    await page.waitForTimeout(800);
    await page.click('#export-copy');
    await page.waitForFunction(() => !!document.querySelector('.cbs-toast.show'), null, { timeout: 60000 });
    const toast = await page.evaluate(() => {
      const t = document.querySelector('.cbs-toast.show');
      return { err: t.classList.contains('err'), text: t.textContent.replace(/\s+/g, ' ').trim() };
    });
    assert.equal(toast.err, false, `F141: 800×800mm도 24MP 안으로 줄여 복사된다: ${toast.text}`);
    const clip = await page.evaluate(async () => {
      for (const item of await navigator.clipboard.read()) if (item.types.includes('image/png')) {
        const bitmap = await createImageBitmap(await item.getType('image/png'));
        return { w: bitmap.width, h: bitmap.height };
      }
      return null;
    });
    assert.ok(clip && clip.w * clip.h <= 24e6 * 1.001, `F141: 클립보드 그림은 24MP 이하: ${JSON.stringify(clip)}`);
    assert.ok(clip.w > 4000, `F141: 상한까지는 크게: ${JSON.stringify(clip)}`);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

(async () => h.withServer(async origin => {
  const browser = await chromium.launch({ headless: true });
  try {
    const failed = [];
    for (const check of [menuOpenRefreshesName, dirExportKeepsEarlierFile, batchPngHasDpi, batchReportsSkippedPage, hugePngExportTellsUser, dialogCopyRespectsClipLimit]) {
      try { await check(browser, origin); console.log(`ok ${check.name}`); }
      catch (error) { failed.push(check.name); console.error(`FAIL ${check.name}:`, error.message); }
    }
    assert.deepEqual(failed, [], '실패한 검사');
  } finally { await browser.close(); }
  console.log('export failures browser passed');
}))().catch(error => { console.error(error); process.exitCode = 1; });
