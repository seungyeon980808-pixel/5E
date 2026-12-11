const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve(__dirname,'..');
process.env.APP_ENTRY='/'; // This approval changes the canonical product, not the older preview copy.
const {installAiMain,fixtureContext}=require('./helpers/canonical-fixture-adapter.cjs');
const {startServer,stopServer}=require('./run-browser-tests.cjs');
const fixtureSource=fs.readFileSync(path.join(root,'tests/test-ai-workbench-integration-browser.cjs'),'utf8');
const seedStart=fixtureSource.indexOf('function seedRequestWorkspaces('),seedEnd=fixtureSource.indexOf('\nasync function requestBrowserFixture(');
assert.ok(seedStart>=0 && seedEnd>seedStart,'Use the established transport fixture, retaining its generation/review protocol');
const seed=fixtureSource.slice(seedStart,seedEnd);
const evidenceRoot=process.env.EVIDENCE_DIR || path.join(root,'_work/feedback/parts/button-design-correction');

async function assertOriginalAppearance(page, selector) {
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.allSettled(document.getAnimations().filter(a=>a.playState==='running' && a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished));
  });
  // Capture both styles synchronously: inspector rendering can replace eye nodes
  // between locator resolution and evaluation, yielding detached-node empty styles.
  const {actual,original}=await page.evaluate(selector=>{
    const sheet=document.querySelector('link[href*="button-design.css"]').sheet;
    const read=()=>[...document.querySelectorAll(selector)].map(el=>{
      const s=getComputedStyle(el);
      return Object.fromEntries(['backgroundColor','borderTopWidth','borderTopColor','borderRadius','boxShadow','width','height','padding','color'].map(key=>[key,s[key]]));
    });
    const actual=read();sheet.disabled=true;
    try {return {actual,original:read()};} finally {sheet.disabled=false;}
  },selector);
  assert.ok(actual.length,selector);
  assert.deepEqual(actual,original,`Effects must preserve existing appearance: ${selector}`);
  return actual;
}

async function readStateStyle(page, selector) {
  return page.locator(selector).evaluate(el=>{
    const s=getComputedStyle(el);
    return {background:s.backgroundColor,border:s.borderTopColor,color:s.color};
  });
}

// 칸 접기·펴기는 패널이 움직이는 동안(is-panel-moving) 단추가 머리줄↔가장자리 줄로 자리를 옮긴다.
// 느린 CI에서 움직임이 끝나기 전에 누르면 옮겨 가는 단추를 빗맞혀 aria-expanded가 안 바뀐 채 30초를 기다렸다(11-19 CI 152줄).
// 누르기 전에 패널이 그 상태로 다 멈추고 단추 자리가 두 프레임 그대로인지 기다린다.
async function drawerSettled(page,side,expanded) {
  await page.waitForFunction(({side,expanded})=>{
    const panel=document.getElementById('panel-'+side),button=document.getElementById('drawer-'+side+'-toggle');
    if(!panel||!button||panel.classList.contains('is-panel-moving')||panel.hidden===expanded)return false;
    if(button.getAnimations({subtree:false}).some(a=>a.playState==='running'))return false;
    return new Promise(resolve=>{const a=button.getBoundingClientRect();requestAnimationFrame(()=>requestAnimationFrame(()=>{const b=button.getBoundingClientRect();resolve(a.x===b.x&&a.y===b.y&&b.width>0);}));});
  },{side,expanded});
}

async function assertWorkflowState(page,id,open,selected) {
  await page.waitForFunction(({id,open})=>document.getElementById(id)?.dataset.workflowOpen===String(open),{id,open});
  // 「그래프」는 AI 창으로 열려 aria-expanded를 달지 않는다 — 편집기 열림은 data-workflow-open으로 본다.
  if(id!=='exam-send' && id!=='graph-tool-open')assert.equal(await page.locator('#'+id).getAttribute('aria-expanded'),String(open));
  if(open)assert.deepEqual(await readStateStyle(page,'#'+id),selected,`${id} uses the same active state as the toolbar`);
}

for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) test(`canonical button design and unread conversion lifecycle in ${engine.name()}`,{timeout:90000},async t=>{
  const evidence=path.join(evidenceRoot,engine.name());fs.mkdirSync(evidence,{recursive:true});
  let server,origin=process.env.RELEASE_URL;
  if(!origin){server=startServer();origin=await server.ready;}
  const browser=await engine.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1512,height:982}});
  await context.tracing.start({screenshots:true,snapshots:true});
  const page=await context.newPage(),errors=[];
  // Button QA uses fixed library metadata instead of a live CORS-dependent gateway.
  const library=JSON.parse(fs.readFileSync(path.join(root,'assets/pdf-library/catalog-bootstrap.json'))).payload;
  await context.route('https://5e-exam-pdf.5e-desktop.workers.dev/v1/**', route => route.abort()); /* 11-05: 빠른 주소(static-mirror)는 막아 가짜 게이트웨이로 넘어가게 */ await context.route('https://5e-google-drive-gateway.5e-desktop.workers.dev/**',route=>{
    const name=new URL(route.request().url()).pathname.split('/').at(-1);
    const body=name==='pack.json'?library.pack:name==='checksums.json'?library.checksums:name===library.pack.paths.catalog?library.catalog:null;
    return route.fulfill(body ? {contentType:'application/json',body:JSON.stringify(body)} : {status:503,contentType:'application/json',body:'{"error":"fixture unavailable"}'});
  });
  page.on('pageerror',error=>errors.push(error.message));
  t.after(async()=>{await context.tracing.stop({path:path.join(evidence,'trace.zip')});await browser.close();if(server)await stopServer(server.child);});
  const {runtimeInit}=fixtureContext(root);
  if(process.env.ATTENTION_DIAGNOSTIC==='1') {
    const attentionSource=fs.readFileSync(path.join(root,'js/ai-result-attention.js'),'utf8');
    await page.route('**/js/ai-result-attention.js*',route=>route.fulfill({contentType:'text/javascript',body:attentionSource.replace('  tab.resultAttention = { ...tab.resultAttention, pendingCandidateId: null };', '  (window.__attentionActions ||= []).push({id:candidateId,stack:new Error().stack});\n  tab.resultAttention = { ...tab.resultAttention, pendingCandidateId: null };')}));
  }
  await page.addInitScript(()=>localStorage.setItem('5e.preview:5e.image.chrome', JSON.stringify({ layers: true })));// 1.8.0 D02: 레이어 칸 기본 끔 — 눈 단추 모양을 보려고 켠다
  await page.addInitScript({content:seed+`\nseedRequestWorkspaces(2,true,false,'pro',false,false,false,${JSON.stringify({runtime:runtimeInit})});`});
  await installAiMain(page,root,{},evidence);
  await page.goto(new URL('/?mode=pro&mobile=0&exam=0',origin).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__task2Manager && document.getElementById('graph-tool-open')?.classList.contains('ui-core-action'));
  await page.evaluate(()=>window.__task2Manager.sharingSnapshot());
  const welcome=page.locator('.tut-welcome-overlay .tut-banner-no');if(await welcome.isVisible())await welcome.click();
  const core=['exam-library-open','ai-image-install-open','graph-tool-open']; // 10-21: 아래 막대 「한글에 넣기」(exam-send)는 없앴다
  await page.evaluate(()=>document.fonts.ready);
  const layout=await page.evaluate(ids=>ids.map(id=>{
    const el=document.getElementById(id),rect=el.getBoundingClientRect(),style=getComputedStyle(el);
    return {id,inHub:!!el.closest('.image-workflow-hub'),height:rect.height,radius:style.borderRadius,border:style.borderTopWidth,animation:getComputedStyle(el,'::before').animationName};
  }),core);
  // 그라파이트 규격(css/design-tokens.css): 기능 줄 버튼 28px·테두리 없음·장식 회전 없음. 곡률은 12-11 B안(C03) --ds-radius 8.
  assert.ok(layout.every(x=>x.inHub && x.height===28 && x.radius==='8px' && x.border==='0px' && x.animation==='none'),JSON.stringify(layout));
  const idle=await page.locator('.image-workflow-hub .ui-core-action').evaluateAll(els=>els.map(el=>{
    const s=getComputedStyle(el),icon=getComputedStyle(el.querySelector('svg'));
    return {background:s.backgroundColor,border:s.borderTopColor,color:s.color,padding:s.padding,weight:s.fontWeight,gap:s.gap,iconWidth:icon.width,iconHeight:icon.height};
  }));
  assert.equal(idle.length,3); // 10-21: 아래 막대 「한글에 넣기」를 없애 핵심 단추는 셋
  assert.ok(idle.every(s=>JSON.stringify(s)===JSON.stringify(idle[0])),JSON.stringify(idle));
  assert.equal(await page.locator('.image-workflow-divider').count(),0);
  assert.equal(idle[0].background,'rgba(0, 0, 0, 0)');
  const toolbar=await page.locator('#settings-menu-btn,#file-menu-btn,#sharing-btn,#auto-snap-btn,#grid-btn,#center-view-btn').evaluateAll(els=>els.map(el=>{
    const s=getComputedStyle(el),icon=getComputedStyle(el.querySelector('svg'));
    return {id:el.id,width:s.width,height:s.height,radius:s.borderRadius,padding:s.padding,iconWidth:icon.width,iconHeight:icon.height};
  }));
  assert.equal(toolbar.length,6);
  // 그라파이트 규격: 위쪽 막대 버튼 32px·모서리 6px·아이콘 20px, 버튼 사이 2px(10-24 시안 8 확정: 막대 48 · 단추 28→32 · 아이콘 18→20).
  assert.ok(toolbar.every(s=>s.width==='32px' && s.height==='32px' && s.radius==='8px' && s.padding==='0px' && s.iconWidth==='20px' && s.iconHeight==='20px'),JSON.stringify(toolbar));
  assert.equal(await page.locator('.canvas-view-controls').evaluate(el=>getComputedStyle(el).gap),'2px');
  const tools=await assertOriginalAppearance(page,'.tool-btn');
  const eyes=await assertOriginalAppearance(page,'.insp-layer-eye');
  assert.ok(eyes.every(x=>x.width==='22px' && x.height==='22px' && x.borderTopWidth==='0px' && x.backgroundColor==='rgba(0, 0, 0, 0)'),JSON.stringify(eyes));
  assert.equal(await page.locator('#panel-right').evaluate(el=>getComputedStyle(el).width),'240px');// 1.8.0 C04: 속성 칸 224→240
  await page.evaluate(()=>{
    window.__clickMotions=[];
    document.addEventListener('click',event=>{
      const el=event.target.closest?.('.ui-core-action');if(!el)return;
      const animation=el.getAnimations().find(a=>a.effect?.getKeyframes().some(frame=>frame.scale==='1.03'));
      if(animation)window.__clickMotions.push({id:el.id,duration:animation.effect.getTiming().duration,scales:animation.effect.getKeyframes().map(frame=>frame.scale)});
    },true);
  });
  assert.equal(await page.locator('#auto-snap-btn svg').count(),1);
  assert.equal((await page.locator('#auto-snap-btn').textContent()).trim(),'');
  const neutral=await readStateStyle(page,'#settings-menu-btn');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'),'false');
  const darkStyle=await readStateStyle(page,'#theme-toggle');
  assert.equal(darkStyle.border,neutral.border);assert.equal(darkStyle.background,neutral.background);
  // 11-04(15a825be): 새 화면은 「좌표 고정」으로 시작한다. 이 검사는 꺼진(자유) 단추 모양부터 보므로 먼저 자유로 돌린다.
  assert.equal(await page.locator('#center-view-btn').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#center-view-btn').getAttribute('data-mode'),'coordinate');
  await page.locator('#center-view-btn').click();await page.locator('[data-canvas-lock-mode="free"]').click();
  assert.equal(await page.locator('#center-view-btn').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('#center-view-btn').getAttribute('data-mode'),'free');
  assert.equal(await page.locator('#auto-snap-btn').getAttribute('aria-pressed'),'false');
  assert.deepEqual(await readStateStyle(page,'#center-view-btn'),neutral);
  assert.deepEqual(await readStateStyle(page,'#auto-snap-btn'),neutral);
  // 11-04(15a825be): 칸 접기 단추는 맨 위 단추줄이 아니라 칸 머리줄에 있어 머리줄 아이콘처럼 한 단계 옅다(--ds-ink-3).
  for(const side of ['left','right'])assert.deepEqual(await readStateStyle(page,'#drawer-'+side+'-toggle'),{background:'rgba(0, 0, 0, 0)',border:'rgb(125, 133, 144)',color:'rgb(125, 133, 144)'});
  await page.screenshot({path:path.join(evidence,'main-defaults.png')});
  await page.locator('#center-view-btn').click();await page.locator('[data-canvas-lock-mode="coordinate"]').click();
  await page.locator('#auto-snap-btn').click();
  const selected=await readStateStyle(page,'#center-view-btn');
  assert.notEqual(selected.border,neutral.border);
  assert.deepEqual(await readStateStyle(page,'#auto-snap-btn'),selected);
  const drawerNeutral={background:'rgba(0, 0, 0, 0)',border:'rgb(125, 133, 144)',color:'rgb(125, 133, 144)'};// 칸 머리줄 아이콘(11-04)
  for(const side of ['left','right']) {
    const selector='#drawer-'+side+'-toggle';
    assert.deepEqual(await readStateStyle(page,selector),drawerNeutral);
    assert.equal(await page.locator(selector+' svg').evaluate(el=>getComputedStyle(el).color),drawerNeutral.color,'Open panel uses the panel-head default');
    await drawerSettled(page,side,true);
    await page.locator(selector).click();
    await page.waitForFunction(side=>document.querySelector('#drawer-'+side+'-toggle')?.getAttribute('aria-expanded')==='false',side);
    await page.mouse.move(1000,400);
    // 그라파이트: 접힌 패널 버튼은 면 대신 아이콘의 채운 칸이 사라지는 것으로 구별한다.
    // 11-04: 접히면 단추가 칸 머리줄을 떠나 가장자리에 남으므로 아이콘만 또렷하게(--ds-ink) — 면·테두리는 여전히 없다.
    assert.deepEqual(await readStateStyle(page,selector),{background:'rgba(0, 0, 0, 0)',border:'rgba(0, 0, 0, 0)',color:'rgb(230, 237, 243)'});
    assert.equal(await page.locator(selector+' .ds-fillcol').evaluate(el=>getComputedStyle(el).opacity),'0');
    await drawerSettled(page,side,false);
    await page.locator(selector).click();
    await page.waitForFunction(side=>document.querySelector('#drawer-'+side+'-toggle')?.getAttribute('aria-expanded')==='true',side);
    await page.mouse.move(1000,400);
    assert.deepEqual(await readStateStyle(page,selector),drawerNeutral);
  }
  await page.locator('#auto-snap-btn').click();assert.equal(await page.locator('#auto-snap-btn').getAttribute('aria-pressed'),'false');
  await page.mouse.move(1000,400);
  assert.deepEqual(await readStateStyle(page,'#auto-snap-btn'),await readStateStyle(page,'#settings-menu-btn'));
  await page.locator('#grid-btn').click();assert.equal(await page.locator('#grid-btn').getAttribute('aria-pressed'),'true');
  assert.deepEqual(await readStateStyle(page,'#grid-btn'),selected);await page.locator('#grid-btn').click();
  await page.locator('#center-view-btn').click();await page.locator('[data-canvas-lock-mode="free"]').click();
  await page.mouse.move(1000,400);
  assert.deepEqual(await readStateStyle(page,'#center-view-btn'),await readStateStyle(page,'#settings-menu-btn'));
  assert.equal(await page.locator('#auto-snap-btn svg').count(),1);
  await page.mouse.move(1000,400);await page.screenshot({path:path.join(evidence,'main-idle.png')});
  // 10-21: 아래 막대 「한글에 넣기」(#exam-send)는 없앴다 — 한글 문서는 맨 위 이름 줄 「hwp」로만 열고, 그림 넣기는 5E_hwp 안 「그림 화면에서 넣기」로.
  assert.equal(await page.locator('#exam-send').count(),0);
  assert.equal(await page.locator('#exam-document-menu').count(),0);
  // 11-04: 프로그램 전환은 로고 「5E_image ▾」 목록(app-switch-menu.js)으로 — 예전 글자 줄은 숨는다.
  assert.ok(await page.locator('.app-menu [data-app-switch="hwp"]').count()>=1);
  // 11-14: 「그래프」 단추는 메뉴 없이 AI 창을 연다(ONE_ENTRY) — 직접 만들기는 명령 팔레트·F와 같은 5e:graph-entry로 연다.
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('5e:graph-entry',{detail:{kind:'direct'}})));await page.locator('#graph-modal-overlay').waitFor({state:'visible'});
  await assertWorkflowState(page,'graph-tool-open',true,selected);
  await assertOriginalAppearance(page,'#graph-modal-overlay button');
  await page.locator('#gm-variant-sel button[data-variant="cross"]').click();await page.mouse.move(400,400);
  assert.equal(await page.locator('#gm-variant-sel button.on').getAttribute('data-variant'),'cross');
  // 선택 표시는 테두리 색 또는 은은한 버튼의 면·가는 선(outline)으로 구분된다.
  const graphSelection=await page.locator('#gm-variant-sel button').evaluateAll(els=>els.map(el=>{const s=getComputedStyle(el);return {selected:el.classList.contains('on'),look:[s.backgroundColor,s.borderTopColor,s.outlineStyle,s.outlineColor].join('|')};}));
  assert.notEqual(graphSelection.find(x=>x.selected).look,graphSelection.find(x=>!x.selected).look,'Selected graph tools remain distinguishable under the shared skin');
  await page.screenshot({path:path.join(evidence,'graph.png')});await page.keyboard.press('Escape');
  await assertWorkflowState(page,'graph-tool-open',false,selected);
  await page.locator('#exam-library-open').click();await page.locator('[data-unilib-close]').waitFor({state:'visible'});
  await assertWorkflowState(page,'exam-library-open',true,selected);
  await assertOriginalAppearance(page,'[data-unilib-close]');
  const libraryMotion=await page.evaluate(()=>window.__clickMotions.find(x=>x.id==='exam-library-open'));
  // 그라파이트(Pro): 누를 때 커지는 장식 효과가 없다.
  assert.equal(libraryMotion,undefined);
  await page.screenshot({path:path.join(evidence,'library.png')});await page.keyboard.press('Escape');
  await assertWorkflowState(page,'exam-library-open',false,selected);
  // 이미지 변환 화면의 주 실행 버튼은 아래쪽 실행 줄의 버튼이다(준비 영역의 [data-ai-send]는 그래프 복원에서만 보인다).
  // 이 버튼은 [data-ai-send]의 동작을 그대로 부른다(js/ai-panel.js).
  const runButton='#ai-image-panel [data-ai-send][data-ai-comments-apply]'; // 11-11: 실행 단추가 [data-ai-send]와 함께 갖는다(예전 「코멘트 반영하기」 단추도 같은 표시라 구분).
  await page.locator('#ai-image-install-open').click();await page.locator(runButton).waitFor({state:'visible'});
  assert.equal(await page.locator('#ai-image-panel').getAttribute('data-ai-workflow'),'image');
  assert.equal(await page.locator('#ai-image-panel .ai-preparation > [data-ai-send]').isVisible(),false,'image workflow shows one primary action');
  await assertWorkflowState(page,'ai-image-install-open',true,selected);
  await assertOriginalAppearance(page,'#ai-image-panel button');
  await page.screenshot({path:path.join(evidence,'ai-preparation.png')});
  // 11-10: 라벨 삭제(기본) 성공은 「확인 필요」 없이 끝난다(quietCompletion). 이 시안은 확인 필요 단추 상태를 보므로,
  // 라벨을 켜서 읽기 통로(이 검사에는 없음)가 실패해 확인이 필요한 결과가 되게 한다.
  const labelSetting=page.locator('#ai-image-panel [data-ai-setting-key=labels]');
  const sourceTreatment=page.locator('#ai-image-panel .ai-source-treatment');
  if(!await sourceTreatment.evaluate(el=>el.open).catch(()=>true) && await sourceTreatment.locator('summary').isVisible()) await sourceTreatment.locator('summary').click(); // 11월: 접힌 「원본 처리 방식」 머리줄이 숨는 화면도 있다.
  // 12-09: 오른쪽 위 설정 칸이 없어지고(12-06 시안 52·54) 라벨은 아래 실행 줄의 「편집 라벨」 단추로 켠다(같은 restore-editable 값).
  await page.locator('#ai-image-panel [data-ai-run-row] [data-ai-setting-key=labels] [data-ai-setting-value="restore-editable"]').click();
  await page.locator(runButton).click();
  await page.waitForFunction(()=>window.__task2.generationSends.length===1);
  await page.evaluate(()=>{window.__task2.emitGeneration(0,'image');window.__task2.emitGeneration(0,'done');});
  await page.waitForFunction(()=>document.querySelector('#ai-image-panel')?.dataset.aiBusy==='false' && document.querySelector('#ai-image-panel')?.dataset.aiResultCount==='1');
  const before=await page.evaluate(async()=>({tabs:(await window.__task2Manager.sharingSnapshot()).workspaces[0].tabs,sends:window.__task2.sends.length}));
  const attention=await page.evaluate(()=>({actions:window.__attentionActions,entry:document.getElementById('ai-image-install-open').outerHTML,panels:[...document.querySelectorAll('[data-ai-result-count]')].map(el=>({id:el.id,count:el.dataset.aiResultCount})),rows:[...document.querySelectorAll('.ai-task-tab-select')].map(el=>({label:el.getAttribute('aria-label'),attention:el.dataset.resultAttention}))}));
  fs.writeFileSync(path.join(evidence,'notification-observation.json'),JSON.stringify({before,attention},null,2));
  assert.equal(await page.locator('#ai-image-install-open').getAttribute('data-result-attention'),'true');
  assert.equal(await page.locator('[data-tab-id="task-0"] .ai-task-tab-select').getAttribute('data-result-attention'),'true');
  // 그라파이트: 확인 필요 표시는 깜빡이지 않는 고정 테두리로 남는다.
  const pulseStyle=await page.locator('[data-tab-id="task-0"] .ai-task-tab-select').evaluate(el=>{const s=getComputedStyle(el,'::before');return {animation:s.animationName,opacity:Number(s.opacity),border:s.borderTopWidth};});
  assert.equal(pulseStyle.animation,'none');
  assert.ok(pulseStyle.opacity>.95 && pulseStyle.border!=='0px',JSON.stringify(pulseStyle));
  const pulse=[pulseStyle.opacity,pulseStyle.opacity];
  await page.screenshot({path:path.join(evidence,'conversion-needs-review.png')});
  await page.locator('#ai-image-panel [data-ai-close]').click();
  await page.locator('#ai-image-install-open').hover();
  const unread=await page.locator('#ai-image-install-open').evaluate(el=>{const s=getComputedStyle(el,'::before');return {animation:s.animationName,opacity:Number(s.opacity)};});
  assert.ok(unread.animation==='none' && unread.opacity>.95,'Unread mark stays visible without motion on hover: '+JSON.stringify(unread));
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#ai-image-install-open').evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Reload while unread: the saved result and notification must recover together.
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__task2Manager);
  await page.evaluate(()=>window.__task2Manager.sharingSnapshot());
  await page.waitForFunction(()=>document.querySelector('#ai-image-install-open')?.dataset.resultAttention==='true');
  await page.locator('#ai-image-install-open').click();
  await page.waitForFunction(()=>document.querySelector('#ai-image-install-open')?.dataset.resultAttention==='false');
  const after=await page.evaluate(async()=>({tabs:(await window.__task2Manager.sharingSnapshot()).workspaces[0].tabs,sends:window.__task2.sends.length}));
  for(const tab of before.tabs){const other=after.tabs.find(x=>x.id===tab.id);assert.deepEqual(other.generated,tab.generated);assert.deepEqual(other.attachments,tab.attachments);assert.equal(other.workState,tab.workState);}
  assert.equal(after.sends,0,'Viewing recovered results sends no provider request');
  await page.screenshot({path:path.join(evidence,'ai-reviewed.png')});
  await page.locator('#ai-image-panel [data-ai-close]').click();
  await page.locator('#ai-image-panel').waitFor({state:'hidden'});
  await assertWorkflowState(page,'ai-image-install-open',false,selected);
  // 12-09: 테마 버튼은 이제 순환하지 않고 「화면 모양」 드롭다운을 연다(12-05 a05531a0) — 메뉴에서 그라파이트 → 화이트 → 다크네이비를 고른다.
  const pickMode=async mode=>{if(await page.locator('.appearance-menu').isHidden())await page.locator('#theme-toggle').click();await page.locator(`.appearance-menu [data-mode="${mode}"]`).click();await page.keyboard.press('Escape');};
  await pickMode('graphite');
  assert.equal(await page.locator('html').getAttribute('data-palette'),'graphite');
  assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'),'false');
  await pickMode('white');
  assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'),'true');
  await page.waitForFunction(()=>{
    const style=getComputedStyle(document.getElementById('graph-tool-open'));
    return document.documentElement.dataset.theme==='light' && style.backgroundColor==='rgba(0, 0, 0, 0)';
  });
  await assertOriginalAppearance(page,'.tool-btn');
  await assertOriginalAppearance(page,'.insp-layer-eye');
  await page.screenshot({path:path.join(evidence,'main-light.png')});
  await pickMode('navy');
  assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('html').getAttribute('data-palette'),'classic');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark' && getComputedStyle(document.getElementById('graph-tool-open')).backgroundColor==='rgba(0, 0, 0, 0)');
  await page.setViewportSize({width:320,height:780});
  const narrowGaps=await page.evaluate(()=>({toolbar:getComputedStyle(document.querySelector('.toolbar-document')).gap,view:getComputedStyle(document.querySelector('.canvas-view-controls')).gap}));
  assert.equal(narrowGaps.view,narrowGaps.toolbar,'The narrow toolbar retains the same spacing across both groups');
  await page.screenshot({path:path.join(evidence,'main-320.png')});
  const mobile=await page.evaluate(ids=>ids.map(id=>{const r=document.getElementById(id).getBoundingClientRect();return{id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};}),core);
  assert.ok(mobile.every(r=>r.width>0 && r.left>=0 && r.right<=320 && r.bottom<=780),JSON.stringify(mobile));
  const touch=await browser.newContext({viewport:{width:320,height:780},hasTouch:true});
  const touchPage=await touch.newPage();
  await touchPage.addInitScript(()=>localStorage.setItem('5e.preview:5e.image.chrome', JSON.stringify({ layers: true })));// 1.8.0 D02: 레이어 칸 기본 끔 — 눈 단추 모양을 보려고 켠다
  await touchPage.addInitScript({content:seed+`\nseedRequestWorkspaces(2,false,false,'pro',false,false,false,${JSON.stringify({runtime:runtimeInit})});`});
  await installAiMain(touchPage,root,{},path.join(evidence,'touch'));
  await touchPage.goto(new URL('/?mode=pro&mobile=0&exam=0',origin).href,{waitUntil:'domcontentloaded'});
  await touchPage.waitForFunction(()=>document.getElementById('graph-tool-open')?.classList.contains('ui-core-action'));
  const touchWelcome=touchPage.locator('.tut-welcome-overlay .tut-banner-no');if(await touchWelcome.isVisible())await touchWelcome.click();
  const coarse=await touchPage.evaluate(ids=>ids.map(id=>({id,height:document.getElementById(id).getBoundingClientRect().height})),core);
  assert.ok(coarse.every(x=>x.height===27),JSON.stringify(coarse));
  await touchPage.screenshot({path:path.join(evidence,'main-touch-320.png')});await touch.close();
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'receipt.json'),JSON.stringify({engine:engine.name(),layout,idle,toolbar,selected,tools,eyes,libraryMotion,mobile,narrowGaps,coarse,pulse,workflowStateLifecycle:true,panelStateLifecycle:true,unreadPersisted:true,acknowledgmentPreservesResults:true,providerCalls:0,fixtureTransportOnly:true,errors},null,2));
});
