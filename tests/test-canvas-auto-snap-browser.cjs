const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
async function fixture(t, engine) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, {'Content-Type': ({'.mjs':'text/javascript','.wasm':'application/wasm','.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'})[path.extname(file)] || 'application/octet-stream'}); res.end(err ? '' : data); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await pw[engine].launch({headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  page.on('pageerror',e=>console.error(e.message));
  page.setDefaultTimeout(10000);
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  await page.addInitScript(() => { localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=pro&mobile=0&exam=0`, {waitUntil:'networkidle'});
  await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]',{state:'attached'});
  return page;
}
async function seed(page, objects) {
  await page.evaluate(async objects => {
    const {state} = await import('/js/state.js?v=1.7.0-four-session-integration');
    window.__snapState = state;
    state.update(s => { s.objects=objects; s.selectedIds=['moving']; s.activeTool='V'; s.undoStack=[]; s.redoStack=[]; });
  }, objects);
}
async function drag(page, from, to, shift=false) {
  const [a,b] = await page.evaluate(points => {
    const svg=document.querySelector('#canvas');
    return points.map(p=> { const point=svg.createSVGPoint(); point.x=p.x; point.y=p.y; const q=point.matrixTransform(svg.getScreenCTM()); return {x:q.x,y:q.y}; });
  }, [from,to]);
  await page.mouse.move(a.x,a.y); await page.mouse.down();
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(b.x,b.y,{steps:8}); await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  return page.evaluate(() => structuredClone(window.__snapState.get().objects));
}
for (const engine of ['chromium','webkit']) {
  test(`${engine}: coordinate locking is the default and free movement remains optional`, async t => {
    const page=await fixture(t,engine);
    await seed(page,[]);
    const snapshot=()=>page.evaluate(()=>structuredClone(window.__snapState.get().viewBox));
    const pan=async()=>{await page.locator('#canvas').hover();await page.mouse.wheel(0,120);};
    // 11-04(사용자 요청 「기준 좌표 고정」): 기본은 좌표 고정. 1.8.0 개편(태그 8): 머리줄 단추 대신 설정 › image › 캔버스 「중앙 고정」 스위치(js/image-view-toggles.js).
    const center=()=>page.evaluate(()=>window.fiveEImageView.centerOn());
    const setCenter=on=>page.evaluate(on=>window.fiveEImageView.setCenter(on),on);
    assert.equal(await center(),true);
    const locked=await snapshot();await pan();
    // Wait for the next frame after the native wheel, then inspect the projection.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.deepEqual(await snapshot(),locked);
    await setCenter(false);
    await pan();await page.waitForFunction(y=>window.__snapState.get().viewBox.y!==y,locked.y);
    await setCenter(true);
    assert.equal(await center(),true);
    await page.reload({waitUntil:'networkidle'});await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]',{state:'attached'});
    assert.equal(await center(),true);
  });
  test(`${engine}: automatic alignment can be disabled without changing artwork, survives reload and supports undo`, async t => {
    const page=await fixture(t,engine);
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'false');
    await page.keyboard.press(process.platform==='darwin'?'Meta+Shift+Semicolon':'Control+Shift+Semicolon');
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'true');
    await page.reload({waitUntil:'networkidle'});await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]',{state:'attached'});
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'true');
    const objects=[{id:'moving',type:'rect',x:-20,y:-10,w:10,h:10,layerId:1,strokeWidth:.2,fill:'#ff0000'}, {id:'fixed',type:'rect',x:15,y:15,w:10,h:10,layerId:1,strokeWidth:.2,fill:'#0000ff'}];
    await seed(page, objects);
    let moved=await drag(page,{x:-15,y:-5},{x:19,y:-5});
    assert.ok(Math.abs(moved[0].x-15)<.05,JSON.stringify(moved[0]));
    assert.deepEqual(moved[1],objects[1]);
    await page.evaluate(async()=>{ const {undo}=await import('/js/transform.js?v=1.7.0-four-session-integration'); undo(window.__snapState); });
    assert.deepEqual(await page.evaluate(()=>window.__snapState.get().objects),objects);
    await page.keyboard.press(process.platform==='darwin'?'Meta+Shift+Semicolon':'Control+Shift+Semicolon');
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'false');
    assert.deepEqual(await page.evaluate(()=>window.__snapState.get().objects),objects);
    moved=await drag(page,{x:-15,y:-5},{x:19,y:-5});
    // 스냅 끔: 붙지 않고 끈 만큼(약 14) — 1.8.0 개편으로 캔버스 칸 폭이 바뀌어 화면 점 반올림 차이(±0.2)가 생겨 허용 폭을 넓힘(붙으면 15).
    assert.ok(Math.abs(moved[0].x-14)<.3,JSON.stringify(moved[0]));
    await page.reload({waitUntil:'networkidle'});await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]',{state:'attached'});
    await require('./helpers/rhwp-exam.cjs').declineRecovery(page); /* 12-02 F165: 새로 고치기 직전 편집이 자동 저장에 남아 켤 때 그림 복구를 묻는다 — 빈 캔버스로 넘긴다 */
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'false');
    await page.keyboard.press(process.platform==='darwin'?'Meta+Shift+Semicolon':'Control+Shift+Semicolon');assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'true');
  });
  test(`${engine}: Shift endpoint snapping remains explicit while automatic alignment is off`, async t => {
    const page=await fixture(t,engine);
    assert.equal(String(await page.evaluate(()=>window.fiveEImageView.snapOn())),'false');
    const objects=[{id:'moving',type:'line',p1:{x:-20,y:-10},p2:{x:-10,y:-10},layerId:1,strokeWidth:.2}, {id:'fixed',type:'line',p1:{x:15,y:15},p2:{x:25,y:15},layerId:1,strokeWidth:.2}];
    await seed(page,objects);
    const moved=await drag(page,{x:-15,y:-10},{x:19,y:15},true);
    assert.ok(Math.abs(moved[0].p1.x-15)<.05,JSON.stringify(moved[0]));
    assert.ok(Math.abs(moved[0].p1.y-15)<.05,JSON.stringify(moved[0]));
    assert.deepEqual(moved[1],objects[1]);
  });
}
