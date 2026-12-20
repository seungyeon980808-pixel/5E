const assert = require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=(process.env.EXAM_URL || 'http://127.0.0.1:51819').replace(/\/$/,''),version='?v=1.7.0-four-session-integration';
const out=path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/screen-feedback-20261015');fs.mkdirSync(out,{recursive:true});
(async()=>{for(const [name,engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)){
 const browser=await engine.launch(),context=await browser.newContext({viewport:{width:1600,height:1050}}),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{const u=new URL(route.request().url());return ['http:','https:'].includes(u.protocol)&&!['127.0.0.1','localhost'].includes(u.hostname)?route.abort():route.continue();});
 await context.addInitScript(()=>{localStorage.setItem('5e.tutorial.bannerSeen','true');localStorage.setItem('5e.preview:5e.tutorial.bannerSeen','true');});
 try{
  await page.goto(base+'/?mode=pro&mobile=0&exam=0');await page.locator('#ai-image-install-open').waitFor();
  const skip=page.getByRole('button',{name:'건너뛰기',exact:true});if(await skip.isVisible())await skip.click();
  // Fresh, isolated graph. No user document is read or modified.
  await page.evaluate(async version=>{const{state}=await import('/js/state.js'+version);state.update(s=>{s.objects=[];s.groups=[];s.undoStack=[];s.redoStack=[];});(await import('/js/graph/graph-modal.js'+version)).openGraphModal();},version);
  const modal=page.locator('#graph-modal-overlay');await modal.locator('#gm-preview svg').waitFor();await page.evaluate(()=>document.fonts.ready);
  const nameX=()=>modal.locator('#gm-preview [data-axisname="x"]');
  await nameX().click();
  const input=modal.locator('.gm-inline-text');await input.waitFor();assert.equal(await input.inputValue(),'x');
  assert.equal(await modal.locator('#gm-tab-coord-btn').getAttribute('aria-selected'),'true');
  await input.fill('t_0');await input.press('Enter');assert.equal(await nameX().textContent(),'t0');
  await modal.locator('#gm-undo').click();assert.equal(await nameX().textContent(),'x');
  await modal.locator('#gm-redo').click();assert.equal(await nameX().textContent(),'t0');
  await nameX().click();await input.waitFor();assert.equal(await input.inputValue(),'t_0');
  const labelBox=await nameX().boundingBox(),editorBox=await input.boundingBox();assert(await nameX().evaluate(el=>getComputedStyle(el).visibility==='hidden') && editorBox.y<labelBox.y+labelBox.height && editorBox.y+editorBox.height>labelBox.y,'직접 편집 중 원래 라벨을 숨기고 그 자리에 입력 칸을 놓는다 '+JSON.stringify({name,labelBox,editorBox}));
  assert.equal(await input.evaluate(n=>n.selectionStart===n.selectionEnd),true,'opening does not force-select the whole source');
  await input.click({position:{x:14,y:16}});assert.equal(await input.count(),1,'placing a caret must keep the live editor');
  await input.evaluate(n=>n.setSelectionRange(n.value.length,n.value.length));await input.press('Backspace');await input.press('7');assert.equal(await input.inputValue(),'t_7');
  await input.evaluate(n=>n.setSelectionRange(0,1));await input.press('v');assert.equal(await input.inputValue(),'v_7','editing a selected substring remains possible');
  await input.press('Escape');assert.equal(await nameX().textContent(),'t0','Escape discards the inline draft');
  const before=await nameX().boundingBox();await page.mouse.move(before.x+before.width/2,before.y+before.height/2);await page.mouse.down();await page.mouse.move(before.x+before.width/2+40,before.y+before.height/2+28,{steps:6});await page.mouse.up();
  assert.equal(await input.count(),0,'drag must not open inline text');const moved=await nameX().boundingBox();assert(moved.x>before.x+20, JSON.stringify({name,before,moved,svg:await nameX().evaluate(n=>n.outerHTML)}));
  await modal.locator('#gm-undo').click();const undone=await nameX().boundingBox();assert(Math.abs(undone.x-before.x)<1);
  await modal.locator('#gm-redo').focus();await page.keyboard.press('Control+Shift+Z');const redone=await nameX().boundingBox();assert(Math.abs(redone.x-moved.x)<1);
  const imageBox=await modal.locator('#gm-preview').boundingBox(),undoBox=await modal.locator('#gm-undo').boundingBox(),applyBox=await modal.locator('#gm-confirm').boundingBox();assert(undoBox.y+undoBox.height<=imageBox.y);assert(undoBox.x<applyBox.x);
  await modal.locator('#gm-confirm').click();
  const objects=await page.evaluate(async version=>(await import('/js/state.js'+version)).state.get().objects,version);const plane=objects.find(o=>o.type==='coordplane');assert.equal(plane.labelX,'t_0');
  await page.evaluate(async({version,id})=>(await import('/js/graph/graph-modal.js'+version)).openGraphModal(id),{version,id:plane.id});
  await nameX().click();await input.waitFor();await input.fill('cancelled');await input.press('Enter');await modal.locator('#gm-cancel').click();
  assert.equal(await page.evaluate(async({version,id})=>(await import('/js/state.js'+version)).state.get().objects.find(o=>o.id===id).labelX,{version,id:plane.id}),'t_0');
  await page.evaluate(async({version,id})=>(await import('/js/graph/graph-modal.js'+version)).openGraphModal(id),{version,id:plane.id});
  await modal.locator('#gm-tab-func-btn').click();await modal.locator('#gm-add-series').click();
  await modal.locator('#gm-expr').fill('x');await modal.locator('#gm-expr').press('Tab');
  await modal.locator('#gm-endlabel').fill('A_0');await modal.locator('#gm-endlabel').press('Tab');
  await nameX().click();await input.waitFor();assert.equal(await input.inputValue(),'t_0');assert.equal(await modal.locator('#gm-tab-coord-btn').getAttribute('aria-selected'),'true','coordinate labels stay owned by Coordinates even from Functions');await input.press('Escape');
  await modal.locator('#gm-preview [data-end-label]').click();await input.waitFor();assert.equal(await input.inputValue(),'A_0');
  assert.equal(await modal.locator('#gm-tab-func-btn').getAttribute('aria-selected'),'true');await input.fill('A_1');await input.press('Enter');
  assert.equal(await modal.locator('#gm-endlabel').inputValue(),'A_1');
  await modal.locator('#gm-tab-annot-btn').click();await modal.locator('#gm-add-annotation').click();
  const graphBox=await modal.locator('#gm-preview > svg').boundingBox();await page.mouse.click(graphBox.x+graphBox.width*.35,graphBox.y+graphBox.height*.35);
  await modal.locator('#gm-add-annotation').click();
  const textHit=await modal.locator('#gm-preview [data-annotation-hit][data-graph-annotation]').boundingBox();await page.mouse.click(textHit.x+1,textHit.y+1);await input.waitFor();
  assert.equal(await modal.locator('#gm-tab-annot-btn').getAttribute('aria-selected'),'true');await input.fill('F_0');await input.press('Enter');
  assert.equal(await modal.locator('#gm-preview [data-graph-annotation]:not([data-annotation-hit])').textContent(),'F0');
  await modal.locator('#gm-tab-coord-btn').click();
  await modal.locator('#gm-adv-open').click();const rightAxis=modal.locator('#gm-y2-on');await rightAxis.evaluate(node=>{const detail=node.closest('details');if(detail)detail.open=true;});await rightAxis.check();
  await modal.locator('#gm-y2-showtick').check();
  await modal.locator('#gm-preview [data-y2-tick]').first().click();await input.waitFor();await input.fill('N_0');await input.press('Enter');
  assert.equal(await modal.locator('#gm-tab-coord-btn').getAttribute('aria-selected'),'true');assert.match(await modal.locator('#gm-y2-ticktext').inputValue(),/^N_0/);
  await page.screenshot({path:path.join(out,name+'-graph-editor.png')});
  await page.setViewportSize({width:740,height:900});await page.screenshot({path:path.join(out,name+'-graph-editor-narrow.png')});await page.setViewportSize({width:1600,height:1050});
  await modal.locator('#gm-cancel').click();
  await page.evaluate(async version=>{const{state}=await import('/js/state.js'+version);const{addPage}=await import('/js/pages.js'+version);addPage(state);state.update(s=>{s.pages[0].name='아주 긴 이름을 가진 첫 번째 문서 탭 제목';s.pages[1].name='짧음';});},version);
  // 1.8.0 개편(태그 7): 아래 페이지 탭 줄은 Lite 몫 — Pro는 머리줄 「페이지 ▾」. 긴 이름은 단추에서 말줄임, 목록에는 두 페이지가 다 있다.
  await page.locator('#page-menu-btn').click();await page.locator('#page-menu-list .page-menu-item').first().click();// 새 페이지가 지금 페이지가 되므로 긴 이름의 첫 페이지로
  const pageMenu=await page.evaluate(()=>{const n=document.querySelector('#page-menu-btn .page-menu-name'),b=document.getElementById('page-menu-btn').getBoundingClientRect();return {text:n.textContent,overflow:getComputedStyle(n).textOverflow,clipped:n.scrollWidth>n.clientWidth,width:b.width};});
  assert(pageMenu.text.startsWith('아주 긴 이름')&&pageMenu.overflow==='ellipsis'&&pageMenu.clipped&&pageMenu.width<=180,JSON.stringify(pageMenu));
  await page.locator('#page-menu-btn').click();assert.equal(await page.locator('#page-menu-list .page-menu-item').count(),2);await page.locator('#page-menu-btn').click();
  // 1.8.0 개편(태그 9): 「오브젝트 저장」 단추는 오브젝트 창 안으로, 「이미지 객체화」는 속성 칸 아래 단추 줄(가운데 맞춤 은은한 단추).
  assert.equal(await page.locator('#personal-object-save').count(),0);
  assert.equal(await page.locator('#image-objectify-open').evaluate(n=>!!n.closest('#image-props-actions')),true);
  // 1.8.0(A06): 버그 신고는 머리줄 「⋯」 공통 메뉴 한 자리(따로 단 아이콘은 뺐다).
  await page.locator('#app-more-btn').click();assert.equal(await page.locator('#app-more-list [data-common="bug"]').innerText(),'버그 신고');await page.keyboard.press('Escape');assert.equal(await page.locator('.bug-report-open').count(),0);
  // Help stays in the headings even with every image classified.
  await page.evaluate(async version=>{const{chooseWorkbenchAssignment}=await import('/js/library/workbench-assignment.js'+version);const c=document.createElement('canvas');c.width=100;c.height=70;window.__assignment=chooseWorkbenchAssignment({references:[{name:'그림',data:c.toDataURL()},{name:'그래프',data:c.toDataURL()}]});},version);
  const bench=page.locator('.workbench-assignment');await bench.waitFor();assert.equal(await bench.locator('.workbench-assignment-instructions').count(),0);assert.equal(await bench.locator('h3 button.workbench-assignment-help[title]').count(),3);// 11-14: 예비 작업대 머리에 「클립보드에서」 단추가 더해져 도움말 단추만 센다
  await bench.locator('[data-classify-reference="0"][data-conversion-kind="image"]').click();await bench.locator('[data-classify-reference="1"][data-conversion-kind="graph"]').click();
  const tops=await bench.locator('h3').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));assert(Math.max(...tops)-Math.min(...tops)<1);
  await page.screenshot({path:path.join(out,name+'-workbench.png')});await bench.locator('[data-action="cancel"]').first().click();
  await page.screenshot({path:path.join(out,name+'-canvas.png')});
  await page.locator('#ai-image-install-open').click();
  assert.equal(await page.locator('#ai-image-panel').getAttribute('data-ai-layout'),'side-by-side','blank tasks start in comparison mode');
  await page.evaluate(()=>Promise.all(document.querySelector('#ai-image-panel').getAnimations({subtree:true}).map(animation=>animation.finished)));
  await page.waitForFunction(()=>{const heads=[...document.querySelectorAll('#ai-image-panel .ai-pane-head')].map(node=>node.getBoundingClientRect());return heads.every(rect=>rect.height>0)&&Math.abs(heads[0].bottom-heads[1].bottom)<.1;});
  await page.screenshot({path:path.join(out,name+'-empty-aligned.png')});assert.deepEqual(errors,[]);
  console.log(name+': inline formula/ownership, drag undo/redo, Apply/Cancel, CS link, workbench help/alignment PASS');
 }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
