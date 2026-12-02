// 1.7.3(11-29 결정): 베타 배지는 라벨 복원에서 떼고 앱 바꾸기 메뉴의 exam·hwp에만 붙인다. image에는 없다.
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
test('베타 배지: 앱 메뉴 exam·hwp에만, 라벨 복원에는 없다',{timeout:300000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const chip=key=>page.locator(`.app-menu [data-app-switch="${key}"] .app-beta-chip`).count();
    assert.equal(await chip('image'),0,'image에는 베타가 없다');
    assert.ok(await chip('exam')>=1,'exam에 베타');
    assert.ok(await chip('hwp')>=1,'hwp에 베타');
    assert.equal((await page.locator('.app-menu [data-app-switch="exam"] .app-beta-chip').first().textContent()).trim(),'베타');
    assert.equal(await page.locator('.ai-beta-badge').count(),0,'라벨 복원 옆 베타 배지는 없다');
    assert.deepEqual(errors,[]);
  });
});
