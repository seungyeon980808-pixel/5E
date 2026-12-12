const test=require('node:test');const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const h=require('./helpers/rhwp-exam.cjs');
for(const [name,engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE))for(const key of ['Enter','Space'])test(`${name}: ${key} confirms crop, document choice and placement once`,async t=>{
 await h.withServer(async origin=>{
  const browser=await engine.launch();t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:1440,height:950},reducedMotion:'reduce'});
  await page.addInitScript(()=>{localStorage.setItem('5e.tutorial.bannerSeen','true');localStorage.setItem('5e.preview:5e.tutorial.bannerSeen','true');});
  await h.navigate(page,origin+'/?mode=pro&mobile=0&exam=0');await h.ready(page);
  await page.evaluate(async()=>{const {state}=await import('/js/state.js?v=1.7.0-four-session-integration');state.update(s=>{s.objects=[{id:'confirm-line',type:'line',p1:{x:-15,y:-10},p2:{x:15,y:10},layerId:1,order:0,rotation:0,strokeWidth:.3,strokeLevel:0,lineMode:'solid',arrowHead:'none'}];s.selectedIds=[];});});
  await h.sendCanvas(page);await page.locator('.capture-overlay').waitFor();
  await page.keyboard.press(key);assert.equal(await page.locator('.capture-overlay').isVisible(),true,'an empty crop cannot be confirmed');
  const box=await page.locator('#canvas').boundingBox();await page.mouse.move(box.x+box.width*.35,box.y+box.height*.35);await page.mouse.down();await page.mouse.move(box.x+box.width*.65,box.y+box.height*.65);await page.mouse.up();
  await page.locator('.capture-overlay .crop-region-size').click();const size=page.locator('.capture-size-input').first();await size.focus();await page.keyboard.press('Space');assert.equal(await page.locator('.capture-overlay').isVisible(),true,'Space edits the dimension input');await size.fill('30');await size.blur();
  await page.locator('.capture-overlay').dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true});assert.equal(await page.locator('.capture-overlay').isVisible(),true);
  await page.keyboard.down(key);await page.locator('[data-dialog-purpose="hwp"]').waitFor();
  await page.locator('[data-dialog-purpose="hwp"] [role="alertdialog"]').dispatchEvent('keydown',{key:key==='Space'?' ':key,code:key,repeat:true});assert.equal(await page.locator('[data-dialog-purpose="hwp"]').isVisible(),true,'held confirmation does not accept the next surface');
  await page.keyboard.up(key);await page.waitForTimeout(250);/* 확인 창은 뜬 뒤 150ms 동안 Enter·Space를 받지 않는다(confirm-dialog.js) */await page.keyboard.press(key);await page.locator('.exam-placement:not([hidden])').waitFor();await h.idle(page);
  // 글자 크기 표시는 입력란이 아니다. 문항 번호 입력란에서 공백을 실제로 입력한다.
  await page.locator('.exam-work-seg [data-exam-ltab="item"]').click();
  await page.locator('.exam-ribbon [data-el-more]').click();
  await page.locator('.exam-morelist button',{hasText:'고른 문항만 새 파일로'}).click();
  const field=page.locator('[data-exam-pick]');
  await field.fill('2,');await field.press('Space');assert.equal(await field.inputValue(),'2, ');
  assert.equal((await h.pictures(page)).length,0);
  await page.locator('.exam-ribbon [data-ei-pane="text"]').click();
  await page.evaluate(()=>document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.getInputHandler().focus());
  await page.keyboard.press(key);assert.equal((await h.pictures(page)).length,0,'placement requires a selected target');
  const point=await h.point(page);await page.mouse.click(point.x,point.y);await page.locator('[data-exam-action="confirm-placement"]:not(:disabled)').waitFor();
  await page.evaluate(()=>document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.getInputHandler().focus());
  await page.keyboard.down(key);await h.waitForState(page,()=>document.querySelector('.exam-placement').hidden);await h.idle(page);assert.equal((await h.pictures(page)).length,1);
  const text=await page.evaluate(()=>JSON.stringify((()=>{const w=document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.wasm;return [w.getParagraphCount(0),w.getParagraphLength(0,0)];})()));
  await page.evaluate(({key})=>{const i=document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.getInputHandler();i.textarea.dispatchEvent(new KeyboardEvent('keydown',{key:key==='Space'?' ':key,code:key,repeat:true,bubbles:true,cancelable:true}));},{key});
  assert.equal(await page.evaluate(()=>JSON.stringify((()=>{const w=document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.wasm;return [w.getParagraphCount(0),w.getParagraphLength(0,0)];})())),text,'a held key does not add a space or paragraph after confirmation');
  await page.keyboard.up(key);assert.equal(await page.locator('#exam-status').getAttribute('data-error'),'false');
 });
});
