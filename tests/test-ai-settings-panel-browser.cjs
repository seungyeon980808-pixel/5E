// Fixed label source: 6e2c55012461859cdc8afb4d9596d3f08d5409b4; current-contract adaptations retain behavior oracles.
const { installLabelSourcePage } = require('./helpers/label-source-browser.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture: sourceFixture, snapshot, sends, finish } = require('./helpers/label-source-browser.cjs');
const root = process.env.EVIDENCE_DIR || path.resolve(__dirname,'../.omo/evidence/codex-continuation-20261010/label-current-contracts/ai-settings-panel');
const panel = '#ai-image-panel';
// 12-09: 결과 머리줄(배경·나누기)과 아래 실행 줄(라벨)에도 같은 열쇠 묶음이 생겨, 숨은 옛 설정 칸의 묶음을 먼저 고른다(출처만 실행 줄로 옮겨졌다).
const pair = (page,key) => page.locator(key==='kind'?`${panel} [data-ai-setting-key="kind"]`:`${panel} [data-ai-compact-settings] [data-ai-setting-key="${key}"]`).first();
// 11-11: 출처 줄은 자동 판단이 정하면 숨는다. 숨은 단추도 같은 설정 상태를 바꾸도록 클릭 이벤트를 보낸다.
// 11-11: 실행 단추는 대화 아래 독의 [data-ai-send](「변환하기」)이다. 옛 「코멘트 반영하기」(data-ai-comments-apply)는 숨겼고, 두 단추는 같은 실행 경로를 탄다.
// 12-09: 출처 단추 글자가 「교과서」→「교과서·사진」으로 바뀌었다(출처 줄은 아래 실행 줄 맨 앞으로 옮김, fd2ab060).
const pickKind = (page,name) => pair(page,'kind').getByRole('button',{name:name==='교과서'?'교과서·사진':name,exact:true,includeHidden:true}).dispatchEvent('click');
// 12-09: 12-06 시안 52·54로 오른쪽 위 설정 칸(data-ai-compact-settings)과 「저장된 그림 처리」 칸은 늘 숨는다.
// 라벨은 아래 실행 줄의 [없음 | 편집 라벨], 배경·나누기는 결과 머리줄 요약(누르면 펼침)에서 고른다. 숨은 설정 단추는 같은 select에 묶여 있어 상태 확인·dispatchEvent로만 쓴다.
const runLabels = page => page.locator(`${panel} [data-ai-run-row] [data-ai-setting-key="labels"]`);
async function fixture(context,count,evidence,options={}) {
  const beforeNavigate=options.beforeNavigate;
  return sourceFixture(context,count,evidence,{...options,beforeNavigate:async page=>{
    const supplied=new URL(process.env.RELEASE_URL||process.env.EXAM_URL),navigate=page.goto.bind(page);
    // The shared fixture chooses the canonical entry path from its origin.
    // Preserve the parent's query in this owned adapter without changing it.
    page.goto=(url,...args)=>{
      const entry=new URL(url);
      assert.equal(entry.origin,supplied.origin,'settings entry stays on the granted origin');
      assert.equal(entry.pathname,process.env.APP_ENTRY||'/preview/','settings entry uses the canonical requested path');
      entry.search=supplied.search;
      return navigate(entry.href,...args);
    };
    if(beforeNavigate)await beforeNavigate(page);
  }});
}
async function assertAdvancedHidden(page) {
  assert.equal(await page.locator(`${panel} .ai-advanced-settings > summary`).count(),1);
  assert.equal(await page.locator(`${panel} .ai-advanced-settings > summary:visible`).count(),0,'obsolete advanced summary stays hidden');
  assert.equal(await page.locator(`${panel} :is([data-ai-model], [data-ai-effort], [data-ai-speed]):not([data-ai-connection-dialog] *):visible`).count(),0,'legacy model/effort/speed controls outside the connection dialog stay hidden');
}
async function refreshModelCatalog(page) {
  await assertAdvancedHidden(page);
  // Reopening the actual workbench refreshes its connected provider catalog.
  // The retired connection dialog is not a user entry point.
  await page.evaluate(async () => {
    const desktop = window.fiveEDesktop, original = desktop.models;
    let received;
    const refreshed = new Promise(resolve => { received = resolve; });
    desktop.models = async (...args) => { const result = await original(...args); received(); return result; };
    try { await window.__task2Manager.open(); await refreshed; }
    finally { desktop.models = original; }
  });
  assert.equal(await page.locator(`${panel} [data-ai-connection-dialog]`).isVisible(), false);
}
async function assertModelChoices(page) {
  const model=page.locator(`${panel} [data-ai-model]`),value=await model.inputValue();
  const catalog=await model.locator('option').evaluateAll(options=>options.map(option=>({value:option.value,disabled:option.disabled})));
  // 11-11(506f30bf, 시안 v6): 「변환 모델」 줄은 화면에서 숨겼다. 숨은 단추 둘이 같은 설정 상태를 그대로 따르는지만 본다.
  assert.equal(await pair(page,'model').getByRole('button',{includeHidden:true}).count(),2,'exactly the two model choices');
  for(const [name,id] of [['Sol 6.1','gpt-6.1-sol'],['Luna 6','gpt-6-luna']]) {
    const button=pair(page,'model').getByRole('button',{name,exact:true,includeHidden:true});
    const available=catalog.some(option=>option.value===id&&!option.disabled);
    assert.equal(await button.isVisible(),false,`${name} model choice stays hidden in the v6 frame`);
    assert.equal(await button.isEnabled(),available,`${name} availability follows its exact provider ID`);
    assert.equal(await button.getAttribute('aria-pressed'),String(available&&value===id),`${name} pressed state follows the hidden backing value`);
  }
}
async function fresh(page) {
  await page.evaluate(async () => {
    window.fiveEDesktop.models = async () => ({data:[
      {model:'gpt-6.1-sol',displayName:'Sol 6.1',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:['medium'],serviceTiers:['priority']},
      {model:'gpt-6-luna',displayName:'Luna 6',defaultReasoningEffort:'medium',supportedReasoningEfforts:['medium'],serviceTiers:['priority']}
    ]});
    await window.__task2Manager.attachReference({src:window.__task2.original,name:'새 이미지'});
  });
  await refreshModelCatalog(page);
  const connection = page.locator(panel);
  await page.waitForFunction(() => document.querySelector('#ai-image-panel [data-ai-model]').value==='gpt-6.1-sol');
  assert.deepEqual(await connection.locator('[data-ai-model] option').evaluateAll(options=>options.map(option=>option.value)),['gpt-6.1-sol','gpt-6-luna'],'exact refreshed provider model IDs');
  assert.equal(await connection.locator('[data-ai-effort]').inputValue(),'medium');
  assert.equal(await connection.locator('[data-ai-speed]').inputValue(),'priority');
  await assertAdvancedHidden(page);
  await assertModelChoices(page);
}
async function active(page) { const rows=await snapshot(page);return rows.find(row=>row.attachments?.[0]?.name==='새 이미지'); }
function observeSettingsDiskWrites() {
  const listeners=new Set(),completed=[],failed=[];
  window.__settingsDiskWrites={listeners,completed,failed};
  const original=IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction=function(...args) {
    const transaction=original.apply(this,args);
    if(transaction.mode==='readwrite'&&Array.from(transaction.objectStoreNames).includes('tasks')) {
      const owner={database:this.name,stores:Array.from(transaction.objectStoreNames)};
      transaction.addEventListener('complete',()=>{completed.push(owner);for(const notify of listeners)notify();});
      for(const event of ['error','abort']) transaction.addEventListener(event,()=>{
        failed.push({...owner,event,error:transaction.error?.message||event});for(const notify of listeners)notify();
      });
    }
    return transaction;
  };
}
const persistedPolicyKeys=['model','effort','serviceTier','conversionKind','markPolicy','imageLabelWorkflow','preserveSourceLabels','preciseRestore','outputOptions','separationMode','singleBackgroundPolicy'];
const policies=row=>Object.fromEntries(persistedPolicyKeys.map(key=>[key,row[key]]));
async function waitForOwnerDisk(page,expected,evidence) {
  try {
    const receipt=await page.evaluate(({expected,keys})=>new Promise((resolve,reject)=>{
      const scope=/^(.+):task-\d+$/.exec(expected.id)?.[1]||'';
      const panelId=scope?`ai-image-panel-${scope}`:'ai-image-panel';
      const panel=document.getElementById(panelId);
      const selected=panel?.querySelector('.ai-task-tab.is-on');
      const databaseName=`5e.preview:5e-ai-image-tasks${scope?`-${scope}`:''}`;
      const signals=window.__settingsDiskWrites;
      const project=row=>Object.fromEntries(keys.map(key=>[key,row?.[key]]));
      const expectedPolicies=project(expected);
      let database,running=false,dirty=false,settled=false,lastDisk=null;
      const timeout=setTimeout(()=>finish(new Error('Exact owner IndexedDB policies did not commit before the deadline')),10000);
      function finish(error,value) {
        if(settled)return;settled=true;clearTimeout(timeout);signals.listeners.delete(check);database?.close();
        window.__settingsDiskWaitReceipt={databaseName,scope,taskId:expected.id,expectedPolicies,lastDisk,completed:signals.completed.filter(row=>row.database===databaseName),failed:signals.failed.filter(row=>row.database===databaseName),error:error?.message||null};
        if(error)reject(error);else resolve({...window.__settingsDiskWaitReceipt,task:value});
      }
      async function check() {
        if(settled||!database)return;
        if(running){dirty=true;return;}running=true;
        try {
          do {
            dirty=false;
            lastDisk=await new Promise((resolveRead,rejectRead)=>{
              const transaction=database.transaction('tasks','readonly'),request=transaction.objectStore('tasks').get('workspace');
              let value;request.addEventListener('success',()=>{value=request.result;});
              request.addEventListener('error',()=>rejectRead(request.error));
              transaction.addEventListener('complete',()=>resolveRead(value));
              transaction.addEventListener('error',()=>rejectRead(transaction.error));
              transaction.addEventListener('abort',()=>rejectRead(transaction.error||new Error('Owner disk read aborted')));
            });
            const task=lastDisk?.tabs?.find(row=>row.id===expected.id);
            if(lastDisk?.activeTaskTabId===expected.id&&JSON.stringify(project(task))===JSON.stringify(expectedPolicies)
              &&signals.completed.some(row=>row.database===databaseName)) {finish(null,task);return;}
          } while(dirty&&!settled);
        } catch(error){finish(error);}finally{running=false;}
      }
      if(!panel||panel.hidden||selected?.dataset.tabId!==expected.id||selected.dataset.aiWorkspaceLink!==(scope||'legacy')){finish(new Error('Persistence probe owner differs from the visible active task and workspace scope'));return;}
      // Observe transaction completion before opening/reading; never flush the
      // controller or replace its 350 ms debounce with a test-side write.
      signals.listeners.add(check);
      const request=indexedDB.open(databaseName);
      request.addEventListener('upgradeneeded',()=>{request.transaction.abort();finish(new Error('Owner database must already exist'));});
      request.addEventListener('error',()=>finish(request.error||new Error('Owner database open failed')));
      request.addEventListener('blocked',()=>finish(new Error('Owner database open blocked')));
      request.addEventListener('success',()=>{database=request.result;if(settled){database.close();return;}void check();});
    }),{expected,keys:persistedPolicyKeys});
    assert.deepEqual(policies(receipt.task),policies(expected),'actual committed owner policies equal every current model/mark/background field');
    fs.writeFileSync(path.join(evidence,'disk-before-reload.json'),JSON.stringify({expected,receipt},null,2));
    return receipt;
  } catch(error) {
    fs.writeFileSync(path.join(evidence,'disk-completion-failure.json'),JSON.stringify({expected,receipt:await page.evaluate(()=>window.__settingsDiskWaitReceipt||null),error:error.stack},null,2));
    throw error;
  }
}
function dir(id){const d=path.join(root,id);fs.mkdirSync(d,{recursive:true});return d;}
test('binary AI controls: fresh defaults, equal buttons, actual persisted policies and help lifecycle', {timeout:90000},async t => {
  const evidence=dir('defaults');const {page,errors}=await fixture(t,1,evidence,{beforeNavigate:page=>page.addInitScript(observeSettingsDiskWrites)});await fresh(page);
  assert.equal(await page.locator(`${panel} [data-ai-effort]:visible, ${panel} [data-ai-speed]:visible`).count(),0);
  assert.equal(await page.locator(`${panel} [data-ai-speed]`).inputValue(),'priority');
  assert.equal(await page.locator(`${panel} [data-ai-fixed-speed], ${panel} [data-ai-help-title="속도"]`).count(),0,'fixed speed has no redundant visible UI');
  // 12-09: 12-07 밤 사용자 결정(21870f1f)으로 라벨 복원 기본은 켜기 — 그래서 검수 고르기(라벨 켤 때만 고름)도 켜져 있다.
  const expected={model:'Sol 6.1',labels:'켜기',background:'끄기',objects:'끄기',arrows:'끄기',guides:'끄기'};
  assert.equal(await page.locator(`${panel} [data-ai-label-verification]`).inputValue(),'draft-first');
  assert.equal(await pair(page,'verification').getByRole('button',{name:'초안 먼저',exact:true,includeHidden:true}).isDisabled(),false);
  for(const [key,name] of Object.entries(expected)) {
    assert.equal(await pair(page,key).first().getByRole('button',{includeHidden:true}).count(),2,'buttons in '+key); // background·objects는 저장된 그림 설정(index.html:766)에도 같은 이름의 줄이 있어 첫 줄만 센다
    assert.equal(await pair(page,key).getByRole('button',{name,exact:true,includeHidden:true}).getAttribute('aria-pressed'),'true');
  }
  // 12-09: 설정 칸이 숨었으므로(시안 52) 같은 크기 단추 계약은 지금 보이는 아래 줄 라벨 고르기 [없음 | 편집 라벨]로 본다. 설정 칸의 도움말(?) 단추는 칸과 함께 숨었다.
  assert.equal(await page.locator(`${panel} [data-ai-compact-settings]`).isVisible(),false,'old settings box stays hidden (12-06 시안 52)');
  const sizes=await runLabels(page).locator('button').evaluateAll(buttons=>buttons.map(b=>({h:b.getBoundingClientRect().height,y:b.getBoundingClientRect().top})));
  assert.equal(sizes.length,2);assert.ok(sizes[0].h>0);assert.equal(new Set(sizes.map(s=>s.h)).size,1);assert.equal(new Set(sizes.map(s=>s.y)).size,1);
  assert.equal(await runLabels(page).getByRole('button',{name:'편집 라벨',exact:true}).getAttribute('aria-pressed'),'true','visible run-row label choice follows the default');
  assert.equal(await page.getByRole('button',{name:'보조선 제거 도움말',exact:true,includeHidden:true}).isVisible(),false,'guides row stays hidden in the v6 frame');
  assert.match(await page.getByRole('button',{name:'보조선 제거 도움말',exact:true,includeHidden:true}).getAttribute('data-ai-setting-help'),/실제 관·도선·윤곽선/);
  await page.screenshot({path:path.join(evidence,'help.png')});
  // 보이는 아래 줄 단추로 껐다 켜서 같은 작업 설정이 바뀌는지 본다.
  await runLabels(page).getByRole('button',{name:'없음',exact:true}).click();
  assert.equal((await active(page)).imageLabelWorkflow.labelResult,'remove');
  assert.equal(await pair(page,'verification').getByRole('button',{name:'초안 먼저',exact:true,includeHidden:true}).isDisabled(),true,'verification is locked while labels are off');
  await runLabels(page).getByRole('button',{name:'편집 라벨',exact:true}).click();
  await pair(page,'arrows').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).dispatchEvent('click');
  await pair(page,'guides').getByRole('button',{name:'끄기',exact:true,includeHidden:true}).dispatchEvent('click');
  await pair(page,'model').getByRole('button',{name:'Luna 6',exact:true,includeHidden:true}).dispatchEvent('click');
  assert.equal(await page.locator(`${panel} [data-ai-model]`).inputValue(),'gpt-6-luna');await assertModelChoices(page);
  const row=await active(page);assert.equal(row.imageLabelWorkflow.labelResult,'restore-editable');assert.equal(row.imageLabelWorkflow.scientificArrows,'remove');assert.equal(row.imageLabelWorkflow.auxiliaryMarks,'keep');assert.equal(row.model,'gpt-6-luna');
  // 12-09: 배경·나누기는 결과가 나온 뒤 결과 머리줄에서 고른다(시안 52·56). 결과 전 계약은 숨은 같은 단추에 클릭을 보내 확인한다.
  await pair(page,'background').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).dispatchEvent('click');
  await pair(page,'objects').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).dispatchEvent('click');
  assert.equal((await active(page)).separationMode,'auto');assert.equal(await pair(page,'background').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).getAttribute('aria-pressed'),'true');// 11-09 사용자 원칙: 객체 분리 중에도 배경 단추는 묶이지 않는다(누르면 분리도 「한 장」으로 같이 바뀜).
  // 11-11: 객체 분리를 켜면 배경 제거는 켜기로 잠긴다(끄기 불가). 끄면 이전 값으로 돌아가 다시 고칠 수 있다.
  assert.equal(await pair(page,'background').getByRole('button',{name:'끄기',exact:true,includeHidden:true}).isDisabled(),true);
  await pair(page,'objects').getByRole('button',{name:'끄기',exact:true,includeHidden:true}).dispatchEvent('click');assert.equal(await pair(page,'background').getByRole('button',{name:'끄기',exact:true,includeHidden:true}).isEnabled(),true);
  assert.equal((await active(page)).serviceTier,'priority');
  const persisted=await active(page);
  const disk=await waitForOwnerDisk(page,persisted,evidence);
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#ai-image-install-open').click();
  assert.equal(await page.locator(`${panel} [data-ai-speed]`).inputValue(),'priority');
  const reopened=await active(page);assert.deepEqual(reopened.imageLabelWorkflow,persisted.imageLabelWorkflow);assert.deepEqual(reopened.outputOptions,persisted.outputOptions);assert.equal(reopened.model,persisted.model);assert.equal(reopened.separationMode,persisted.separationMode);assert.equal(reopened.serviceTier,persisted.serviceTier);await assertAdvancedHidden(page);
  assert.deepEqual(policies(reopened),policies(disk.task),'all committed owner policies survive reopening');
  assert.equal((await sends(page)).length,0);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,row,persisted,disk,reopened,sizes,errors},null,2));
});
test('actual modern controller: policy payloads and exact RAW review/export/native insertion', {timeout:90000},async t => {
  const evidence=dir('request-and-background');const {page,errors}=await fixture(t,1,evidence);await fresh(page);
  // 11-09: 출처를 모르는 그림은 변환 전에 출처(교과서/기출)를 고른다.
  await pickKind(page,'교과서');
  await pair(page,'arrows').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).dispatchEvent('click');
  await pair(page,'guides').getByRole('button',{name:'끄기',exact:true,includeHidden:true}).dispatchEvent('click');
  await pair(page,'background').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).dispatchEvent('click');
  assert.equal((await active(page)).outputOptions.backgroundPolicy,'connected','live pre-generation background control reaches the actual task');
  // 12-09: 라벨 복원 기본이 켜기(21870f1f)라, 이 검사가 보던 「라벨 삭제」 변환은 아래 줄 「없음」으로 직접 고른다.
  await runLabels(page).getByRole('button',{name:'없음',exact:true}).click();
  await page.locator(`${panel} [data-ai-send]`).click();
  await page.waitForFunction(()=>window.__task2.sends.length>0);
  assert.equal(await pair(page,'labels').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).isDisabled(),true);
  await finish(page);
  const row=await active(page),c=row.generated.at(-1),requests=await sends(page);
  assert.ok(c);assert.equal(c.imageLabelWorkflow.labelResult,'remove');assert.equal(c.imageLabelWorkflow.scientificArrows,'remove');assert.equal(c.imageLabelWorkflow.auxiliaryMarks,'keep');
  assert.equal(requests.filter(r=>r.purpose==='image').length,1);assert.match(requests.find(r=>r.purpose==='image').text,/scientificArrows|科学|과학적/);
  const payloads=await page.evaluate(()=>window.__task2.sends.map(send=>send.payload));
  // 11-10: 그림 그리기는 고른 모델과 관계없이 첫 시도부터 Luna(medium).
  assert.equal(payloads.find(payload=>payload.purpose==='image').model,'gpt-6-luna');
  assert.ok(payloads.every(payload=>payload.effort==='medium'&&payload.serviceTier==='priority'),'hidden fixed controls reach every request');
  const beforeCalls=requests.length;
  assert.equal(await page.locator(panel).getAttribute('data-ai-box-edit'),'true');
  // 11-19 E10 다시 씀: 시안 v6(506f30bf)부터 결과를 보는 동안에도 그림 설정 → 대화 → 독 순서 그대로 설정이 보인다
  // (css: [data-ai-box-edit="true"] .ai-compact-settings { display:block !important }). 옛 「RAW 검토 중 설정 숨김」 대신, 보이는 설정이 변환 전에 고른 값을 그대로 가리키는지 본다.
  // 12-09: 12-06 시안 52·56부터 결과를 보는 동안 배경 값은 결과 머리줄 요약(「배경 흰색 지우기 · 나누기 한 장」)으로 보인다.
  assert.equal(await page.locator(`${panel} [data-ai-post-bar]`).isVisible(),true,'result header summary is visible while reviewing a result');
  assert.equal(await page.locator(`${panel} [data-ai-post-summary-background]`).innerText(),'흰색 지우기','visible background summary shows the pre-generation value');
  assert.equal(await pair(page,'background').getByRole('button',{name:'켜기',exact:true,includeHidden:true}).getAttribute('aria-pressed'),'true','backing background choice keeps the pre-generation value');
  assert.equal(await page.locator(`${panel} [data-ai-background-policy]`).inputValue(),'connected','hidden policy remains the selected pre-generation value');
  // 11-08 사용자 결정: 일반 그림 변환 결과도 고른 배경 처리(여기서는 변환 전에 고른 외부 배경 제거)를 따른다.
  // 저장된 AI 원본(RAW)은 바뀌지 않고, 미리보기·PNG 저장만 처리한 그림을 쓴다.
  await page.waitForFunction(raw=>{const image=document.querySelector('#ai-image-panel .ai-generated-card .ai-preview-stage img');return image?.complete&&image.naturalWidth&&image.src!==raw;},c.data);
  const reviewRaw=await page.locator(`${panel} .ai-generated-card .ai-preview-stage img`).getAttribute('src');
  assert.notEqual(reviewRaw,c.data,'selected background removal reaches the general result preview');
  const downloadReady=page.waitForEvent('download');
  await page.locator(`${panel} [data-ai-save-selected]`).click();
  const download=await downloadReady;
  assert.match(download.suggestedFilename(), /\.png$/);
  const exported={extension:'.png', dataUrl:'data:image/png;base64,'+fs.readFileSync(await download.path()).toString('base64')};
  const pixels=await page.evaluate(async src=>{
    const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Actual exported PNG did not decode'));img.src=src;});
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    return{width:canvas.width,height:canvas.height,outside:[...ctx.getImageData(0,0,1,1).data]};
  },exported.dataUrl);
  assert.equal(pixels.outside[3],0,'exported general result has the selected outside background removed');
  const proof=await page.evaluate(async id=>{
    const {requiresRawImageOutput,isHistoricalPngLocalResult}=await import('/js/ai-output-processing.js?v=1.7.0-four-session-integration');
    const candidate=(await window.__task2Manager.sharingSnapshot()).workspaces.flatMap(w=>w.tabs).flatMap(t=>t.generated).find(item=>item.id===id);
    return {requiresRaw:requiresRawImageOutput(candidate),local:isHistoricalPngLocalResult(candidate)};
  },c.id);
  assert.equal(proof.requiresRaw,false);assert.equal(proof.local,true);
  assert.equal((await sends(page)).length,beforeCalls);
  assert.deepEqual((await active(page)).generated.find(item=>item.id===c.id),c,'export must not mutate the stored AI original or its bindings');
  fs.writeFileSync(path.join(evidence,'processed-export.png'),Buffer.from(exported.dataUrl.split(',')[1],'base64'));
  await page.screenshot({path:path.join(evidence,'processed-review-export.png')});
  await page.locator(`${panel} [data-ai-insert-selected]`).click();await page.waitForFunction(()=>document.querySelector('#ai-image-panel').hidden);
  const inserted=await page.evaluate(async candidateId=>{const {state}=await import('/js/state.js?v=1.7.0-four-session-integration');return state.get().objects.filter(object=>object.aiCandidateId===candidateId);},c.id);
  const images=inserted.filter(object=>object.type==='image');assert.equal(images.length,1);assert.equal(images[0].aiTaskId,row.id);
  const rawProof={exported:'processed'};
  assert.equal((await sends(page)).length,beforeCalls,'export and native insertion add no provider calls');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,c,requests,payloads,reviewRaw,exported,pixels,rawProof,inserted,errors},null,2));
});

test('historical PNG controller: background export pixels and complete original preservation', {timeout:90000},async t => {
  const evidence=dir('historical-background-export');
  // This pre-existing fixture seeds an ordinary historical PNG before product
  // boot. No modern result is reclassified, stripped, or converted at runtime.
  const {page,errors}=await fixture(t,1,evidence,{selectedPartial:true});
  const row=(await snapshot(page)).find(row=>row.id==='task-0'),c=row.generated[0];
  assert.equal(c.id,'selected-0');assert.equal(c.kind,'generated');assert.equal(c.data,await page.evaluate(()=>window.__task2.original));
  const provenance=await page.evaluate(async id=>{
    const {isHistoricalPngLocalResult,requiresRawImageOutput}=await import('/js/ai-output-processing.js?v=1.7.0-four-session-integration');
    const candidate=(await window.__task2Manager.sharingSnapshot()).workspaces.flatMap(w=>w.tabs).flatMap(t=>t.generated).find(item=>item.id===id);
    return{historical:isHistoricalPngLocalResult(candidate),requiresRaw:requiresRawImageOutput(candidate),workflow:candidate.imageLabelWorkflow||null};
  },c.id);
  assert.equal(provenance.historical,true);assert.equal(provenance.requiresRaw,false);assert.equal(provenance.workflow,null);
  // 12-09: 「저장된 그림 처리」 칸은 시안 52로 숨었고, 같은 처리는 결과 머리줄 요약을 눌러 펼친 칸에서 고른다.
  await page.locator(`${panel} [data-ai-post-summary]`).click();
  const connected=page.locator(`${panel} [data-ai-post-pop] [data-ai-setting-key="background"] [data-ai-setting-value="connected"]:visible`);
  assert.equal(await connected.count(),1);assert.equal(await connected.isEnabled(),true);await connected.click();
  await page.waitForFunction(raw=>{const image=document.querySelector('#ai-image-panel .ai-generated-card .ai-preview-stage img');return image?.complete&&image.naturalWidth&&image.src!==raw;},c.data);
  assert.equal((await snapshot(page)).find(task=>task.id===row.id)?.outputOptions.backgroundPolicy,'connected');
  const reviewRaw=await page.locator(`${panel} .ai-generated-card .ai-preview-stage img`).getAttribute('src');
  const beforeCalls=(await sends(page)).length;assert.equal(beforeCalls,0);
  const downloadReady=page.waitForEvent('download');
  await page.locator(`${panel} [data-ai-save-selected]`).click();
  const download=await downloadReady;
  assert.match(download.suggestedFilename(), /\.png$/);
  const exported={extension:'.png', dataUrl:'data:image/png;base64,'+fs.readFileSync(await download.path()).toString('base64')};
  assert.equal(exported.extension,'.png');assert.notEqual(exported.dataUrl,c.data,'background export is a separate processed variant');
  const pixels=await page.evaluate(async src=>{
    const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Actual exported PNG did not decode'));img.src=src;});
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    return{width:canvas.width,height:canvas.height,outside:[...ctx.getImageData(0,0,1,1).data],inside:[...ctx.getImageData(250,150,1,1).data]};
  },exported.dataUrl);
  assert.equal(pixels.outside[3],0);assert.equal(pixels.inside[3],255);assert.equal((await sends(page)).length,beforeCalls);
  assert.deepEqual((await snapshot(page)).find(task=>task.id===row.id).generated.find(item=>item.id===c.id),c,'export must not mutate any RAW candidate field or verification binding');
  assert.equal(await page.locator(`${panel} .ai-generated-card .ai-preview-stage img`).getAttribute('src'),reviewRaw);
  fs.writeFileSync(path.join(evidence,'processed-export.png'),Buffer.from(exported.dataUrl.split(',')[1],'base64'));
  await page.screenshot({path:path.join(evidence,'processed.png')});
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,provenance,seed:'seedWorkspaces(selectedPartial:true) before product boot',c,exported,pixels,reviewRaw,providerCalls:beforeCalls,errors},null,2));
});

test('label restoration button uses Luna image generation and Luna joint verification, then inserts editable native labels', {timeout:90000},async t => {
  // 11-10: 관찰·검수 두 요청을 보내는 것은 예전 라벨 파이프라인 계약이므로 내부 플래그를 켠다(기본 경로는 글자 읽기 통로로 따로 읽음).
  const evidence=dir('editable-labels');const {page,errors}=await fixture(t,1,evidence,{beforeNavigate:p=>p.addInitScript(()=>{globalThis.__5eLegacyLabelPipeline=true;})});await fresh(page);
  await pickKind(page,'교과서');
  // 12-09: 라벨 복원은 아래 실행 줄 「편집 라벨」(기본 켜기, 21870f1f).
  await runLabels(page).getByRole('button',{name:'편집 라벨',exact:true}).click();
  assert.equal(await runLabels(page).getByRole('button',{name:'편집 라벨',exact:true}).getAttribute('aria-pressed'),'true');
  // 11-19 E10 다시 씀: 「라벨 검수」 줄은 c9d1da3f(11-10 검수 없음 기본)에서 숨겼다. 예전 파이프라인 플래그로 검수를 켜는 길은 내부에 남아 있어
  // 숨은 단추에 같은 클릭을 보낸다(다른 숨은 줄과 같은 방식). 줄이 숨어 있고 기본값이 「초안 먼저」인 것도 확인한다.
  assert.equal(await page.locator(`${panel} [data-ai-verification-row]`).isVisible(),false,'verification row hidden since c9d1da3f');
  assert.equal(await page.locator(`${panel} [data-ai-label-verification]`).inputValue(),'draft-first');
  await pair(page,'verification').getByRole('button',{name:'자동 검수',exact:true,includeHidden:true}).dispatchEvent('click');
  assert.equal(await page.locator(`${panel} [data-ai-label-verification]`).inputValue(),'full','hidden verification choice still drives the backing select');
  await page.locator(`${panel} [data-ai-send]`).click();await finish(page);
  const row=await active(page),c=row.generated.at(-1);
  assert.ok(c);assert.equal(c.imageLabelWorkflow.labelResult,'restore-editable');assert.equal(c.reviewState,'passed');assert.equal(c.labelPlan.labels[0].text,'전자');
  const models=await page.evaluate(()=>window.__task2.sends.map(s=>({purpose:s.payload.purpose,model:s.payload.model,effort:s.payload.effort,serviceTier:s.payload.serviceTier})));
  assert.ok(models.every(m=>m.serviceTier==='priority'));
  // 11-10: 편집 라벨 복원도 그림은 첫 시도부터 Luna(medium), 관찰·검수 두 요청은 유지.
  assert.equal(models.filter(m=>m.purpose==='image').length,1);assert.equal(models.find(m=>m.purpose==='image').model,'gpt-6-luna');assert.equal(models.find(m=>m.purpose==='image').effort,'medium');assert.equal(models.filter(m=>m.purpose!=='image').length,2);assert.ok(models.filter(m=>m.purpose!=='image').every(m=>m.model==='gpt-6-luna'&&m.effort==='medium'));
  await page.locator(`${panel} [data-ai-insert-selected]`).click();await page.waitForFunction(()=>document.querySelector('#ai-image-panel').hidden);
  const labels=await page.evaluate(async()=>{const {state}=await import('/js/state.js?v=1.7.0-four-session-integration');return state.get().objects.filter(o=>o.aiAutoLabel).map(o=>({type:o.type,text:o.text,leaderRoutes:o.leaderRoutes}));});
  assert.equal(labels.length,1);assert.equal(labels[0].text,'전자');assert.ok(labels[0].leaderRoutes?.length);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,models,labels,errors},null,2));
});

test('task rail selects every workspace idempotently and confirms full deletion without AI calls', {timeout:90000},async t => {
  const evidence=dir('task-rail');const {page,errors}=await fixture(t,3,evidence);
  await page.evaluate(async()=>window.__task2Manager.openIndependentReferences({references:[{dataUrl:window.__task2.original,name:'별도 작업대 원본'}],startGeneration:false}));
  assert.equal(await page.evaluate(async()=>(await window.__task2Manager.sharingSnapshot()).workspaces.length),2);
  const before=await snapshot(page),ids=before.map(row=>row.id),active=await page.locator(`${panel} .ai-task-tab.is-on`).getAttribute('data-tab-id');
  const selectAll=page.getByRole('button',{name:'전체 선택',exact:true});
  await selectAll.click();assert.equal(await page.locator(`${panel} [data-ai-selection-count]`).innerText(),'4개 선택');
  assert.equal(await page.locator(`${panel} [data-ai-batch-selected=true]`).count(),4);assert.equal(await selectAll.getAttribute('aria-pressed'),'true');
  await selectAll.click();assert.equal(await page.locator(`${panel} [data-ai-selection-count]`).innerText(),'4개 선택');assert.equal(await page.locator(`${panel} .ai-task-tab.is-on`).getAttribute('data-tab-id'),active);
  await page.screenshot({path:path.join(evidence,'selected-all.png')});
  const clear=page.locator('#ai-image-panel [data-ai-tab-clear]'); // index.html:532 — 글자가 「삭제」로 줄었다(title이 「선택한 작업만 삭제합니다」)
  await clear.click();
  const confirm=page.getByRole('dialog',{name:'작업 4개를 삭제할까요?',exact:true});assert.match(await confirm.innerText(),/원본 파일은 지우지 않습니다/);
  await confirm.getByRole('button',{name:'취소',exact:true}).click();assert.deepEqual((await snapshot(page)).map(row=>row.id),ids);
  await clear.click();await confirm.getByRole('button',{name:'삭제',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('#ai-image-panel .ai-task-tab[data-tab-id="task-0"]'));
  const after=await snapshot(page);assert.ok(after.every(row=>!ids.includes(row.id)));assert.equal((await sends(page)).length,0);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,beforeIds:ids,afterIds:after.map(row=>row.id),errors},null,2));
});

test('Sol 6.1 is disabled only when its exact provider ID is absent, with Luna still selectable', {timeout:90000},async t => {
  const evidence=dir('model-catalog');const {page,errors}=await fixture(t,1,evidence);await fresh(page);
  await page.evaluate(()=>{window.fiveEDesktop.models=async()=>({data:[{model:'gpt-6-sol',displayName:'Sol 6',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:['medium'],serviceTiers:['priority']},{model:'gpt-6-luna',displayName:'Luna 6',defaultReasoningEffort:'medium',supportedReasoningEfforts:['medium'],serviceTiers:['priority']}]});});
  await refreshModelCatalog(page);
  const sol=pair(page,'model').getByRole('button',{name:'Sol 6.1',exact:true,includeHidden:true}),luna=pair(page,'model').getByRole('button',{name:'Luna 6',exact:true,includeHidden:true});
  await page.waitForFunction(()=>document.querySelector('#ai-image-panel [data-ai-model-choice=sol]').disabled);
  assert.equal(await sol.isEnabled(),false);assert.equal(await luna.isEnabled(),true);await assertAdvancedHidden(page);await assertModelChoices(page);await luna.dispatchEvent('click');assert.equal(await luna.getAttribute('aria-pressed'),'true');await assertModelChoices(page);
  assert.equal(await page.locator(`${panel} [data-ai-model]`).inputValue(),'gpt-6-luna');assert.equal((await sends(page)).length,0);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({paidAiCalls:0,sol61Enabled:false,lunaEnabled:true,errors},null,2));
});
