// 5E_hwp 파일 ▸ 「선택 그림 PNG 저장」: 5E에서 만들지 않은 그림(한글 파일에서 온 그림·붙여 넣은 그림)을 골라도
// 「먼저 선택해주세요」라며 저장하지 않던 문제(F093). 고른 그림을 PNG로 내려받고, 시험지에 놓인 실제 크기(pHYs)를 적는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const fixture = fs.readFileSync(path.resolve(__dirname, 'fixtures/rights-clear-smoke.png'));

// 그림을 시험지 맨 앞에 넣는다. 18000 HWPUNIT = 2.5인치 폭.
async function insertForeign(page, bytes, ext, pxW, pxH) {
  await page.evaluate(({ bytes, ext, pxW, pxH }) => {
    const d = document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps, w = d.wasm, input = d.getInputHandler();
    input.executeOperation({ kind: 'snapshot', operationType: 'foreign-picture-fixture', operation: () => {
      const r = w.insertPicture(0, 0, 0, '', new Uint8Array(bytes), 18000, 12000, pxW, pxH, ext, '외부 그림', null, null);
      w.setPictureProperties(0, r.paraIdx, r.controlIdx, { treatAsChar: true });
      return { sectionIndex: 0, paragraphIndex: r.paraIdx, charOffset: 0 };
    } }); d.eventBus.emit('document-changed');
  }, { bytes: [...bytes], ext, pxW, pxH });
  await page.locator('.exam-figure[data-connection="unlinked"]').first().waitFor();
}

function pngInfo(buffer) {
  const b = new Uint8Array(buffer);
  assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG로 저장');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let dpi = null, phys = 0;
  for (let p = 8; p + 12 <= b.length;) {
    const len = dv.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (type === 'pHYs') { phys++; dpi = dv.getUint32(p + 8) * 0.0254; }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return { width: dv.getUint32(16), height: dv.getUint32(20), dpi, phys };
}

async function saveSelected(page) {
  const pos = await h.point(page, 'image');
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(400);
  const waiting = page.waitForEvent('download', { timeout: 15000 });
  await h.action(page, 'export-png');
  const download = await waiting;
  await h.idle(page);
  assert.equal(await page.locator('#exam-status').getAttribute('data-error'), 'false', await page.locator('#exam-status').textContent());
  assert.match(download.suggestedFilename(), /\.png$/);
  return pngInfo(fs.readFileSync(await download.path()));
}

async function scenario(origin, engine) {
  const browser = await engine.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=1', origin).href);
    await h.ready(page);
    // 자동 열기는 본체 초기화 뒤에 끝날 수 있다. 실제 편집기가 입력을 받을 때까지 기다린다.
    await page.locator('#rhwp-exam-workspace[aria-busy="false"] #exam-studio iframe').waitFor({ state:'visible', timeout:60000 });
    await insertForeign(page, fixture, 'png', 1005, 399);
    const png = await saveSelected(page);
    assert.equal(png.width, 1005); assert.equal(png.height, 399);
    assert.equal(png.phys, 1, 'pHYs는 하나');
    assert.ok(Math.abs(png.dpi - 1005 / 2.5) < 1, `시험지 위 크기(2.5인치 폭)대로 dpi: ${png.dpi}`);

    // 한글 파일에 흔한 JPEG 그림도 PNG로 바꿔 저장한다.
    await h.action(page, 'new'); await h.idle(page);
    const jpeg = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(300, 200), g = canvas.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 200); g.fillStyle = '#c33'; g.fillRect(40, 40, 120, 80);
      return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer())];
    });
    await insertForeign(page, Buffer.from(jpeg), 'jpg', 300, 200);
    const fromJpeg = await saveSelected(page);
    assert.equal(fromJpeg.width, 300); assert.equal(fromJpeg.height, 200);
    assert.ok(Math.abs(fromJpeg.dpi - 300 / 2.5) < 1, `JPEG도 시험지 위 크기대로 dpi: ${fromJpeg.dpi}`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit]) await scenario(origin, engine);
  console.log('rhwp exam foreign picture PNG save passed');
}))().catch(error => { console.error(error); process.exitCode = 1; });
