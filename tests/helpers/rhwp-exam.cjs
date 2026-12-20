const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { entryConfiguration, mainModuleUrl, runtimeConfiguration, assertLoadedRuntime } = require('./four-session-entry.cjs');
const localPages=new WeakSet();
const runtimes=new WeakMap();
const resources=new WeakMap();

async function waitForState(page,predicate,arg,{timeout=60000}={}) {
  return page.evaluate(({source,arg,timeout,stateUrl})=>new Promise((resolve,reject)=>{
    const condition=(0,eval)('('+source+')'),cleanups=[],documents=new WeakSet(),buses=new WeakSet();
    let ended=false,checking=false,changed=false;
    const timer=setTimeout(()=>finish(new Error('RHWP state transition deadline')),timeout);
    function finish(error){if(ended)return;ended=true;clearTimeout(timer);for(const cleanup of cleanups)cleanup();error?reject(error):resolve();}
    function connect(doc){
      if(!doc?.documentElement||documents.has(doc))return;
      documents.add(doc);
      const observer=new MutationObserver(()=>{frames(doc);check();});
      observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
      cleanups.push(()=>observer.disconnect());
      doc.addEventListener('load',loaded,true);cleanups.push(()=>doc.removeEventListener('load',loaded,true));
      frames(doc);
    }
    function loaded(event){if(event.target?.tagName==='IFRAME')connect(event.target.contentDocument);check();}
    function frames(doc){
      for(const frame of doc.querySelectorAll('iframe')){
        connect(frame.contentDocument);
        const bus=frame.contentWindow?.rhwpStudio?.plugins?.deps?.eventBus;
        if(bus&&!buses.has(bus)){
          buses.add(bus);
          for(const name of ['document-changed','document-mutated','document-layout-refreshed','zoom-raster-ready','zoom-changed','picture-object-selection-changed']){
            const off=bus.on(name,check);
            cleanups.push(()=>typeof off==='function'?off():bus.off?.(name,check));
          }
        }
      }
    }
    async function check(){
      if(ended)return;
      if(checking){changed=true;return;}
      checking=true;
      try{if(await condition(arg))finish();}
      catch(error){finish(error);}
      finally{checking=false;if(changed&&!ended){changed=false;void check();}}
    }
    connect(document);
    const transaction=IDBDatabase.prototype.transaction;
    function trackedTransaction(...args){
      const result=transaction.apply(this,args);
      if(result.mode==='readwrite')result.addEventListener('complete',check,{once:true});
      return result;
    }
    IDBDatabase.prototype.transaction=trackedTransaction;
    cleanups.push(()=>{if(IDBDatabase.prototype.transaction===trackedTransaction)IDBDatabase.prototype.transaction=transaction;});
    if(stateUrl)void import(stateUrl).then(({state})=>{
      if(!ended){cleanups.push(state.subscribe(check));void check();}
    },finish);
    void check();
  }),{source:predicate.toString(),arg,timeout,stateUrl:runtimes.get(page)?.stateUrl});
}

const welcomeSeeded=new WeakSet();
async function navigate(page,url,options={}) {
  // 다른 검사들처럼 첫 방문 튜토리얼 환영 창을 본 것으로 둔다. 바쁠 때 환영 창이 ready 뒤 늦게 떠 단추를 가리는 흔들림을 막는다.
  if(!welcomeSeeded.has(page)){welcomeSeeded.add(page);await page.addInitScript(()=>{for(const prefix of ['','5e.preview:'])try{localStorage.setItem(prefix+'5e.tutorial.bannerSeen','true');/* 12-01: 5E_hwp는 처음이 간단 모드 — 전체 칸을 쓰는 검사는 「전체」로 시작(간단 검사는 스스로 켠다) */if(localStorage.getItem(prefix+'5e.hwp.simpleMode')===null)localStorage.setItem(prefix+'5e.hwp.simpleMode','0');}catch{}});}
  const entry=new URL(url), root=path.resolve(__dirname,'../..');
  const config=entryConfiguration({...process.env,APP_ENTRY:entry.pathname});
  const html=fs.readFileSync(path.join(root,entry.pathname==='/'?'index.html':'preview/index.html'),'utf8');
  const main=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
  runtimes.set(page,runtimeConfiguration(config,entry.href,mainModuleUrl(html,entry.href),main));
  const loaded=[];resources.set(page,loaded);
  page.on('response',response=>loaded.push(response.url()));
  if(!localPages.has(page)){
    localPages.add(page);
    // Remote UI fonts are unrelated to document geometry and can leave load
    // pending. Keep these local regressions deterministic; preserve mock routes.
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      return ['http:','https:'].includes(u.protocol)&&!['127.0.0.1','localhost'].includes(u.hostname)?route.abort():route.fallback();
    });
  }
  return page.goto(url,{waitUntil:'domcontentloaded',...options});
}

// The suite runner supplies RELEASE_URL; standalone runs use the same server on
// an ephemeral port so concurrently running workers never share a document.
async function withServer(run, { isolated = false } = {}) {
  const configured = !isolated && (process.env.EXAM_URL || process.env.RELEASE_URL);
  if (configured) return run(new URL(configured).origin);
  const root = path.resolve(__dirname, '../..');
  const child = spawn(process.execPath, ['scripts/preview-local-server.cjs'], {
    cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const origin = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => finish(new Error('RHWP preview server did not start')), 10000);
      const finish = (error, value) => {
        clearTimeout(timer);
        child.off('error', failed); child.off('exit', exited); child.stdout.off('data', read);
        error ? reject(error) : resolve(value);
      };
      const failed = error => finish(error);
      const exited = code => finish(new Error(`RHWP preview server exited with ${code}`));
      const read = chunk => {
        output += chunk.toString();
        const match = output.match(/Local preview: (http:\/\/127\.0\.0\.1:\d+)\/preview\//);
        if (match) finish(null, match[1]);
      };
      child.once('error', failed); child.once('exit', exited); child.stdout.on('data', read);
    });
    const response = await fetch(new URL('/', origin));
    assert.equal(response.status, 200, 'local preview responds before browser navigation');
    return await run(origin);
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      await new Promise(resolve => {
        const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        child.kill('SIGTERM');
      });
    }
  }
}
// 구형 캔버스 호환성은 별도 그래프 편집기에서 검사한다.
async function legacyCanvas(page,selectedId) {
  await module.exports.waitDirect(page);
  // 복원한 작업을 다시 열면 신규 작업 이벤트가 없다. 누른 문서 객체에서 읽은 ID로 대조한다.
  const observed=await page.evaluate(()=>window.__testDirectFigureId);
  if(observed && selectedId)assert.equal(observed,selectedId);
  const id=observed || selectedId;
  if(!id)throw Error('직접 편집 대상이 없습니다');
  await page.locator('#ai-image-panel [data-ai-hwp-cancel]').click();
  await page.evaluate(figureId=>window.dispatchEvent(new CustomEvent('5e:hwp-open-graph',{detail:{figureId}})),id);
  await page.locator('[data-inline-action="original"]').click();
}

async function ready(page) {
  await page.evaluate(()=>window.addEventListener('5e:ai-open-reference',e=>{
    if(e.detail?.directEdit)window.__testDirectFigureId=e.detail.hwpTarget?.figureId;
  }));
  // 10-21: 그림 화면 아래 막대 「한글에 넣기」(#exam-send)를 없앴다. 조판 창이 만들어지면 준비된 것.
  await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]',{state:'attached',timeout:60000});
  const skip=page.getByRole('button',{name:'건너뛰기',exact:true});if(await skip.isVisible())await skip.click();
  if(await page.locator('#rhwp-exam-workspace').isVisible())await idle(page);
  // 12-02 안정화 2차: 자동 저장 준비(F166 작업별 키·Web Locks 조회)가 조판 창보다 늦게 끝나면, 그 뒤 rAF의 fitDefault가
  // 검사가 막 맞춘 viewBox를 덮어쓴다(webkit에서 클릭 자리가 어긋남). 자동 저장 준비가 끝나고 두 프레임 지난 뒤 넘긴다.
  await page.waitForFunction(()=>typeof window.fiveEFlushAutosave==='function',null,{timeout:15000}).catch(()=>{});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))).catch(()=>{});
  assertLoadedRuntime(runtimes.get(page),resources.get(page));
}
// 11-29: 새로 고친 뒤 자동 저장 복구가 끝날 때까지 기다린다(js/autosave.js의 html[data-autosave-recovery]).
// 복구 창이 뜨면 사용자처럼 「복구」를 누른다 — 느린 컴퓨터에서 창이 늦게 떠 다음 단추를 가리던 흔들림(test-ai-engines-connect).
async function settleRecovery(page) {
  await page.waitForFunction(() => ['asking', 'done'].includes(document.documentElement.dataset.autosaveRecovery), null, { timeout: 60000 });
  if (await page.evaluate(() => document.documentElement.dataset.autosaveRecovery) !== 'asking') return 'none';
  const restore = page.locator('body > .modal-overlay').getByRole('button', { name: /^(복구|선택한 작업 복구)$/ }).first();
  await restore.click();
  await page.waitForFunction(() => document.documentElement.dataset.autosaveRecovery === 'done', null, { timeout: 30000 });
  return 'restored';
}
// 새 창의 조판 초기화가 끝난 뒤에만 저장본을 불러올 수 있다.
async function openExamProject(page, file) {
  await page.locator('#rhwp-exam-workspace[aria-busy="false"] #exam-studio iframe').waitFor({state:'visible',timeout:60000});
  await page.locator('#exam-project-file').setInputFiles(file);
  await idle(page);
  const status = page.locator('#exam-status');
  assert.notEqual(await status.getAttribute('data-error'), 'true', await status.textContent());
}

async function idle(page) {
  await waitForState(page,()=>document.querySelector('#rhwp-exam-workspace')?.getAttribute('aria-busy')==='false');
}
async function action(page,name,selectedId) {
  // 11-06: 그림 「수정」 메뉴(현재 페이지에서 수정·편집기에서 수정)를 없앴다. 「수정」 = 떠오르는 편집 창, 5E_image 원본 편집은 창 안 「5E_image에서 자세히」.
  if (name === 'edit') {
    // 11-06 사용자: 「수정」(연필·두 번 누르기)은 5E_image와 똑같은 편집 화면을 한글 위에 뜨는 창으로 연다(body.exam-editing.exam-float-edit).
    // 그래프로 복원된 그림만 그 자리 편집기 + 그래프 창이 열린다 — 그래프 창을 닫고 「5E_image에서 자세히」로 같은 편집 화면을 연다.
    if (await page.evaluate(() => document.body.classList.contains('exam-editing'))) return;
    await page.evaluate(()=>{delete window.__testDirectFigureId;});
    await page.locator('[data-picture-modify]').click();
    // 1.7.3(시안 3의 10장): 「고치기」 = AI 창 「직접 편집」(그래프 그림만 예전 그 자리 편집기). 5E_image 편집은 그 화면의 「5E_image에서 자세히 ↗」.
    await page.waitForFunction(() => document.body.classList.contains('exam-editing') || !document.querySelector('#exam-inline-editor')?.hidden || !!document.querySelector('#graph-modal-overlay')?.getClientRects().length
      || document.querySelector('#ai-image-panel:not([hidden])')?.dataset.aiHwpDirect === 'true', null, {timeout:30000});
    const graph = page.locator('#graph-modal-overlay');
    await page.waitForTimeout(50);
    if (await graph.isVisible()) { await page.locator('#gm-cancel').click(); await graph.waitFor({state:'hidden'}); }
    if (await page.locator('#exam-inline-editor').isVisible()) await page.locator('#exam-inline-editor [data-inline-action="original"]').click();
    else if (await page.evaluate(() => document.querySelector('#ai-image-panel:not([hidden])')?.dataset.aiHwpDirect === 'true')) {
      await legacyCanvas(page,selectedId);
    }
    return;
  }
  const button = page.locator(`[data-exam-action="${name}"]`);
  if (!await button.isVisible()) {
    const menu = await button.evaluate(element => element.closest('.exam-menu')?.querySelector('[data-exam-menu]')?.dataset.examMenu);
    if (menu) await page.locator(`[data-exam-menu="${menu}"]`).click();
    else if(['edit','labels'].includes(name))await page.locator('[data-picture-modify]').click();
  }
  await button.click();
  // 12-11 개편: 이름 칸을 뺐다 — 「제목 없음」 문서를 저장·내보내면 이름을 묻는다. 검사는 「시험지」로 답한다(이름이 있으면 묻지 않음).
  if (['save','export-hwpx','export-hwp'].includes(name)) {
    const ask = page.locator('.modal-input:visible').last();
    if (await ask.waitFor({ timeout: 1500 }).then(() => true, () => false)) { await ask.fill('시험지'); await ask.press('Enter'); }
  }
  if (name === 'close') {
    await idle(page);
    assert.equal(await page.locator('#exam-status').getAttribute('data-error'),'false',await page.locator('#exam-status').textContent());
    await page.locator('#rhwp-exam-workspace').waitFor({state:'hidden'});
  }
}
// 「지금 그림 영역을 한글에 넣기」. 예전 아래 막대 단추를 누르던 자리 — 지금은 5E_hwp 「그림 화면에서 넣기」와 같은 요청을 보낸다.
// 단추가 바쁜 동안 눌리지 않던 것처럼, 조판 창이 한가해질 때까지 기다린 뒤 보낸다.
async function sendCanvas(page) {
  await waitForState(page,()=>document.querySelector('#rhwp-exam-workspace')?.getAttribute('aria-busy')!=='true');
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('5e:exam-send-canvas')));
}
async function crop(page,button=null) {
  if(button)await page.locator(button).click();else await sendCanvas(page);
  await page.locator('.capture-overlay').waitFor();
  if(await page.locator('#capture-confirm').isVisible()){await page.locator('#capture-confirm').click();return;}
  const box=await page.locator('#canvas').boundingBox();
  await page.mouse.move(box.x+box.width*.35,box.y+box.height*.35);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.65,box.y+box.height*.65);await page.mouse.up();
  assert.match(await page.locator('#capture-confirm').textContent(),/넣기/);
  await page.locator('#capture-confirm').click();
}
async function point(page,which='body',index=0) {
  // Native replacement paints after the host busy flag; hit-test the new frame.
  await waitForState(page,() => {
    const frame=document.querySelector('#exam-studio iframe');
    return frame && [...frame.contentDocument.querySelectorAll('#scroll-content canvas')].some(canvas=>canvas.width>100&&canvas.getBoundingClientRect().width>100);
  });
  return page.evaluate(({which,index})=>{
    const frame=document.querySelector('#exam-studio iframe'),deps=frame.contentWindow.rhwpStudio.plugins.deps;
    const canvas=[...frame.contentDocument.querySelectorAll('#scroll-content canvas')].find(canvas=>canvas.width>100&&canvas.getBoundingClientRect().width>100);
    const root=frame.getBoundingClientRect(),rect=canvas.getBoundingClientRect(),scale=rect.width/deps.wasm.getPageInfo(0).width;
    if(which==='body')return{x:root.x+rect.x+110,y:root.y+rect.y+95};
    const control=deps.wasm.getPageControlLayout(0).controls.filter(c=>c.type===which)[index];
    if(!control)throw new Error('No '+which+' '+index);
    return{x:root.x+rect.x+(control.x+control.w*.4)*scale,y:root.y+rect.y+(control.y+control.h*.4)*scale};
  },{which,index});
}
async function place(page,which='body') {
  await page.locator('.exam-placement:not([hidden])').waitFor();await idle(page);
  const position=await point(page,which);await page.mouse.click(position.x,position.y);
  await page.locator('[data-exam-action="confirm-placement"]:not(:disabled)').waitFor();
  await page.locator('[data-exam-action="confirm-placement"]').click();await idle(page);
  assert.equal(await page.locator('#exam-status').getAttribute('data-error'),'false',await page.locator('#exam-status').textContent());
}
async function pictures(page) {
  return page.evaluate(async moduleUrl=>{
    const frame=document.querySelector('#exam-studio iframe'),wasm=frame.contentWindow.rhwpStudio.plugins.deps.wasm;
    const {readEditablePng}=await import(moduleUrl);
    return wasm.getPageControlLayout(0).controls.filter(c=>c.type==='image').map(control=>{
      const props=control.cellPath?wasm.getCellPicturePropertiesByPath(control.secIdx,control.paraIdx,control.cellPath,control.controlIdx):wasm.getPictureProperties(control.secIdx,control.paraIdx,control.controlIdx);
      const bytes=wasm.getControlImageData(control.secIdx,control.paraIdx,control.controlIdx,JSON.stringify(control.cellPath||[]));
      return{control,props,figure:readEditablePng(bytes)};
    });
  },runtimes.get(page).moduleBase+'editable-png.js'+runtimes.get(page).moduleQuery);
}
async function doubleClick(page,index=0) {
  const position=await point(page,'image',index);await page.mouse.dblclick(position.x,position.y);
}
// 1.7.3(5725d464 그림 고치기 통일): 두 번 누르기는 5E 객체(라벨·길이 표시 등)가 든 그림이면 곧바로 한글 위 5E 편집기,
// 보통 그림이면 AI 「직접 편집」 화면 → 「5E_image에서 자세히 ↗」. 어느 쪽이든 5E 편집기가 떠 있을 때까지 연다.
async function openFloatEditor(page,timeout=30000) {
  const floatOpen=()=>document.body.classList.contains('exam-float-edit')&&!!document.querySelector('#exam-edit-bar:not([hidden])')?.getClientRects().length;
  await page.waitForFunction(()=>(document.body.classList.contains('exam-float-edit')&&!!document.querySelector('#exam-edit-bar:not([hidden])')?.getClientRects().length)
    ||document.querySelector('#ai-image-panel:not([hidden])')?.dataset.aiHwpDirect==='true',null,{timeout});
  if (!await page.evaluate(floatOpen)) await legacyCanvas(page);
  await page.waitForFunction(floatOpen,null,{timeout});await idle(page);
}
let originalEditDiagnosticSequence=0;
// Observation only: retain the original point, real click, menu action and timeout.
async function originalEditState(page,index,position) {
  return page.evaluate(async ({index,position,moduleUrl})=>{
    const frame=document.querySelector('#exam-studio iframe'),deps=frame?.contentWindow?.rhwpStudio?.plugins?.deps;
    const rect=element=>{if(!element)return null;const r=element.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};};
    const element=el=>el?{tag:el.tagName,id:el.id,className:el.getAttribute('class'),role:el.getAttribute('role'),hidden:el.hidden,
      display:el.ownerDocument.defaultView.getComputedStyle(el).display,visibility:el.ownerDocument.defaultView.getComputedStyle(el).visibility,
      text:el.textContent?.slice(0,160),rect:rect(el)}:null;
    const input=deps?.getInputHandler(),control=deps?.wasm.getPageControlLayout(0).controls.filter(c=>c.type==='image')[index];
    const ref=control?{sec:control.secIdx,ppi:control.paraIdx,ci:control.controlIdx,type:'image',pageIndex:0,
      ...(control.cellPath?.length?{cellPath:control.cellPath}:{}),...(control.headerFooter?{headerFooter:control.headerFooter}:{})}:null;
    const snapshot={at:performance.now(),url:location.href,bodyClass:document.body.className,
      workspace:element(document.querySelector('#rhwp-exam-workspace')),busy:document.querySelector('#rhwp-exam-workspace')?.getAttribute('aria-busy'),
      editBar:element(document.querySelector('#exam-edit-bar')),inline:element(document.querySelector('#exam-inline-editor')),
      placement:element(document.querySelector('.exam-placement')),status:document.querySelector('#exam-status')?.textContent,
      region:element(document.querySelector('#exam-picture-controls')),heading:element(document.querySelector('#exam-picture-controls .exam-region-heading')),
      modify:element(document.querySelector('[data-picture-modify]')),selected:input?.cursor.getSelectedPictureRef(),control,ref,position,
      frame:rect(frame),canvases:[...(frame?.contentDocument.querySelectorAll('#scroll-content canvas')||[])].map(canvas=>({
        className:canvas.className,width:canvas.width,height:canvas.height,rect:rect(canvas),top:canvas.style.top,
        renderedZoom:canvas.dataset.rhwpRenderedZoom})),zoom:input?.viewportManager.getZoom(),animating:input?.viewportManager.isZoomAnimating(),
      scroll:input?{x:input.viewportManager.getScrollX(),y:input.viewportManager.getScrollY()}:null};
    try{
      const {RhwpExamBridge}=await import(moduleUrl);
      // Own input prevents this observational adapter from installing resize hooks.
      const bridge=Object.assign(Object.create(RhwpExamBridge.prototype),{editor:{element:frame},deps,revision:0});
      Object.defineProperty(bridge,'input',{value:input});
      snapshot.geometry=ref?bridge.figureGeometry(ref):null;snapshot.viewport=ref?bridge.figureViewport(ref):null;
      snapshot.pictureId=ref?bridge.figureId(ref):null;
      if(position){
        snapshot.topmost=element(document.elementFromPoint(position.x,position.y));
        const root=frame.getBoundingClientRect(),x=(position.x-root.x)*frame.offsetWidth/root.width-frame.clientLeft,
          y=(position.y-root.y)*frame.offsetHeight/root.height-frame.clientTop;
        snapshot.frameTopmost=element(frame.contentDocument.elementFromPoint(x,y));
        const nativePoint=input.pagePointFromClientPoint(x,y);snapshot.nativePoint=nativePoint;
        snapshot.nativeHit=nativePoint?input.findPictureAtClick(nativePoint.pageIdx,nativePoint.pageX,nativePoint.pageY):null;
      }
    }catch(error){snapshot.observationError={name:error.name,message:error.message};}
    return snapshot;
  },{index,position,moduleUrl:new URL(runtimes.get(page).moduleBase+'rhwp-exam-bridge.js'+runtimes.get(page).moduleQuery,page.url()).href});
}
async function originalEdit(page,index=0) {
  await idle(page);
  const position=await point(page,'image',index),observations=[];
  const capture=async phase=>{try{observations.push({phase,state:await originalEditState(page,index,position)});}catch(error){observations.push({phase,observationError:error.message});}};
  // Read the expected physical target without importing an adapter or hit-testing
  // before the click. The original point and actual mouse click are unchanged.
  const expected=await page.evaluate(index=>{
    const deps=document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps;
    const control=deps.wasm.getPageControlLayout(0).controls.filter(control=>control.type==='image')[index];
    if(!control)throw new Error('Expected physical picture target is absent');
    return {sec:control.secIdx,ppi:control.paraIdx,ci:control.controlIdx,type:'image',
      cellPath:control.cellPath || [],headerFooter:control.headerFooter || null};
  },index);
  try{
    await page.mouse.click(position.x,position.y);
    await waitForState(page,expected=>{
      const frame=document.querySelector('#exam-studio iframe'),deps=frame?.contentWindow?.rhwpStudio?.plugins?.deps;
      const selected=deps?.getInputHandler()?.cursor.getSelectedPictureRef();
      const key=ref=>ref?JSON.stringify([ref.sec,ref.ppi,ref.ci,(ref.cellPath || []).map(step=>[
        step.controlIndex ?? step.controlIdx,step.cellIndex ?? step.cellIdx,step.cellParaIndex ?? step.cellParaIdx,
      ]),ref.headerFooter || null]):null;
      if(selected?.type!=='image'||key(selected)!==key(expected))return false;
      const button=document.querySelector('#exam-picture-controls [data-picture-modify]');
      if(!button||button.disabled||!button.getClientRects().length)return false;
      for(let node=button;node;node=node.parentElement){const css=getComputedStyle(node);
        if(node.hidden||css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse')return false;}
      return true;
    },expected);
    await capture('actual-picture-owner-and-controls-settled');
    await action(page,'edit',observations.at(-1)?.state?.pictureId);
    // AI로 만든 그림은 AI 작업대가 열리고, 그동안 편집 막대(문서에 반영·돌아가기)는 숨는다(2026-10-16 c07dc737).
    // AI 창을 닫으면 막대가 보인다. 그 밖의 그림은 막대가 바로 보여야 한다.
    try{await page.locator('#exam-edit-bar').waitFor({state:'visible',timeout:15000});}
    catch(error){
      const ai=await page.evaluate(()=>document.body.classList.contains('exam-editing')&&!!document.querySelector('#ai-image-panel:not([hidden])')?.getClientRects().length);
      if(!ai)throw error;
    }
    await capture('original-edit-completed');
    if(process.env.EVIDENCE_DIR){
      const target=path.resolve(process.env.EVIDENCE_DIR),stem='original-edit-success-'+Date.now()+'-'+(++originalEditDiagnosticSequence);
      fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,stem+'.json'),JSON.stringify({index,expected,position,observations},null,2));
    }
  }catch(error){
    // WebKit이 응답하지 않아도 진단 수집이 원래 실패의 보고를 막지 않도록 한다.
    let diagnosticTimer;
    try {
      await Promise.race([
        capture('original-failure'),
        new Promise(resolve => { diagnosticTimer=setTimeout(()=>{
          observations.push({phase:'original-failure',observationError:'diagnostic timeout'});
          resolve();
        },5000); })
      ]);
    } catch (diagnosticError) {
      observations.push({phase:'original-failure',observationError:diagnosticError.message});
    } finally { clearTimeout(diagnosticTimer); }
    if(process.env.EVIDENCE_DIR){
      const target=path.resolve(process.env.EVIDENCE_DIR),stem='original-edit-failure-'+Date.now()+'-'+(++originalEditDiagnosticSequence);
      try{fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,stem+'.json'),JSON.stringify({index,originalError:{name:error.name,message:error.message,stack:error.stack},observations},null,2));await page.screenshot({path:path.join(target,stem+'.png'),timeout:5000});}
      catch(evidenceError){console.error('Original-edit diagnostic capture failed: '+evidenceError.message);}
    }
    throw error;
  }
}
async function drawing(page,stateUrl) {return page.evaluate(async url=>{const {state}=await import(url);const s=state.get();return{activePageId:s.activePageId,objects:JSON.parse(JSON.stringify(s.objects)),pages:JSON.parse(JSON.stringify(s.pages)),undo:s.undoStack.length,viewBox:s.viewBox};},stateUrl);}
module.exports={legacyCanvas,navigate,ready,settleRecovery,idle,openExamProject,action,crop,sendCanvas,point,place,pictures,doubleClick,openFloatEditor,originalEdit,drawing,withServer,waitForState,runtime:page=>runtimes.get(page)};

module.exports.recrop=async function(page){await module.exports.idle(page);assert.equal(await page.locator('.capture-overlay').count(),0,'Apply uses the continuously editable export region');assert.equal(await page.locator('#exam-status').getAttribute('data-error'),'false',await page.locator('#exam-status').textContent());};
module.exports.openFile=async function(page,action,file){
 const waiting=page.waitForEvent('filechooser');await module.exports.action(page,action);
 const picker=await waiting;await module.exports.idle(page);
 await picker.setFiles(file);await module.exports.idle(page);
};
module.exports.nativeOpen=async function(page,file){await module.exports.openFile(page,'open-hwp',file);};
// 12-02 F165: 고친 직후 새로 고쳐도 그 편집이 자동 저장에 남아(떠나기 직전 바로 쓰기), 다시 켤 때 그림 복구를 묻는다.
// 복구를 보는 검사가 아니면 예전처럼 빈 캔버스로 넘긴다(「나중에」 — 그림은 복구 기록에 남는다 / 1.7.3 「이어서 할 작업 고르기」 창은 「나중에 (목록에 남김)」).
// 창이 뜨지 않으면 quietMs 동안 기다린 뒤 그냥 돌아온다.
module.exports.declineRecovery=async function(page,{quietMs=3000,timeout=30000}={}){
 const later=page.getByRole('button',{name:'나중에',exact:true}),skip=page.locator('.recovery-checkpoint-dialog [data-act="cancel"]');
 const start=Date.now();let lastSeen=start,answered=false;
 while(Date.now()-start<timeout&&Date.now()-lastSeen<quietMs){
  if(await skip.isVisible().catch(()=>false)){await skip.click().catch(()=>{});lastSeen=Date.now();continue;}
  if(await later.isVisible().catch(()=>false)){await later.click().catch(()=>{});answered=true;lastSeen=Date.now();continue;}
  await page.waitForTimeout(150);
 }
 return answered;
};

// Seed a caption in the full source editor, then publish through its real Apply
// action. The document's simple editor only changes existing captions.
module.exports.seedSourceLabel=async function(page,text='기존 라벨'){
 await module.exports.originalEdit(page);await page.locator('#exam-edit-bar').waitFor();
 await page.evaluate(async({stateUrl,text})=>{
  const {state,DEFAULT_TEXT_FONT}=await import(stateUrl);
  state.update(s=>{const page=s.pages.find(p=>p.id===s.activePageId),b=page.meta.examRender.bounds,p={x:b.x+b.w*.5,y:b.y+b.h*.35};s.objects.push({id:'source-caption-fixture',type:'labeler',p1:{...p},p2:{...p},text,labelType:'label',fontFamily:DEFAULT_TEXT_FONT,labelSize:3,strokeWidth:.2,strokeLevel:0,layerId:s.layers[0].id,order:s.objects.length,locked:false,positionLocked:false});});
 },{stateUrl:runtimes.get(page).stateUrl,text});
 await page.locator('[data-source-apply]').click();await module.exports.idle(page);
};
// 시험지 만들기 ② 문항 고르기(10-24): 지금 열린 시험지에 내 문항을 「담기」로 넣고 ③ 배치 · 점검으로 간다.
// ids가 없으면 보관함 내 문항 카드 앞에서 count개.
module.exports.pickIntoExam=async function(sheet,ids,count=1){
  // 「새 시험지」 창(10-24 시안 17)이 떠 있으면 기본값 그대로 「만들기」 → 바로 문항 고르기.
  if(await sheet.locator('.ef-new [data-new-make]').count()){await sheet.click('.ef-new [data-new-make]');await sheet.waitForSelector('#examd-view:not([hidden]) .ep-s2');}
  await sheet.click('#examd-view [data-ef-step="2"]');await sheet.waitForSelector('.ep-card[data-ep-key^="q:"]');
  if(!ids)ids=(await sheet.locator('.ep-card[data-ep-key^="q:"]:not(.in)').evaluateAll((n,c)=>n.slice(0,c).map(x=>x.dataset.epKey.slice(2)),count));
  for(const id of ids){const card=sheet.locator(`.ep-card[data-ep-key="q:${id}"]`);await card.scrollIntoViewIfNeeded();await card.hover();await card.locator('[data-ep-take]').click();
    await sheet.waitForFunction(id=>document.querySelector(`.ep-card[data-ep-key="q:${id}"]`)?.classList.contains('in'),id);}
  await sheet.click('.ef-foot [data-ef-step="3"]');await sheet.waitForSelector('#examd-view .ex-s3');
};

// 12-03 시안 38: 두 번 누르기·「고치기」는 언제나 수정(직접 편집) 화면 하나로 간다. 그래프 편집·그림 편집·AI로 바꾸기는 그 화면 아래에서 고른다.
module.exports.waitDirect=async function(page,timeout=30000){await page.waitForFunction(()=>document.querySelector('#ai-image-panel:not([hidden])')?.dataset.aiHwpDirect==='true'&&!!document.querySelector('#ai-image-panel .ai-hwp-direct-row:not([hidden])'),null,{timeout});};
module.exports.openGraphEditor=async function(page,index=0){await doubleClick(page,index);await module.exports.waitDirect(page);await page.locator('#ai-image-panel [data-ai-hwp-graph-edit]').click();await page.locator('#exam-inline-editor:not([hidden])').waitFor();};
// 수정 화면에서 AI 이미지로/AI 그래프로 넘기기: 줄에 보이면(보통 그림의 「그래프로 다시 그리기」) 그것을, 아니면 「⋯」 안의 것을 누른다.
module.exports.directTo=async function(page,to){await module.exports.waitDirect(page);const shown=page.locator(`#ai-image-panel .ai-hwp-direct-row > [data-ai-hwp-to="${to}"]:not([hidden])`);if(await shown.count()&&await shown.first().isVisible()){await shown.first().click();return;}await page.locator('#ai-image-panel [data-ai-hwp-more]').click();await page.locator(`#ai-image-panel .ai-hwp-direct-menu [data-ai-hwp-to="${to}"]`).click();};
// 12-11 개편: 조판 팔레트는 띠 「넣기」 탭의 「팔레트」 단추로 여는 떠 있는 칸 안에 있다.
module.exports.openPalette=async function(page){if(await page.locator('#exam-palette').isVisible())return;await page.locator('.exam-ribbon [data-ei-pane="insert"]').click();await page.locator('.exam-ribbon [data-er-float="palette"]').click();await page.locator('#exam-palette').waitFor();};
// 12-11 개편: 띠의 단추를 누른다 — 탭이 숨었으면 그 탭을, 펼치는 큰 단추(정렬·줄 간격 등) 안이면 그것을 먼저 연다.
module.exports.ribbonClick=async function(page,selector){const el=page.locator(`.exam-ribbon ${selector}`).first();const where=await el.evaluate(n=>({pane:n.closest('[data-ei-panel]')?.dataset.eiPanel,drop:n.closest('.er-menu')?.dataset.erMenu}));
  if(where.pane&&!(await page.locator(`.exam-ribbon [data-ei-panel="${where.pane}"]`).isVisible()))await page.locator(`.exam-ribbon [data-ei-pane="${where.pane}"]`).click();
  if(where.drop&&!(await page.locator(`.exam-ribbon [data-er-menu="${where.drop}"]`).isVisible()))await page.locator(`.exam-ribbon [data-er-drop="${where.drop}"]`).click();
  await el.click();};
