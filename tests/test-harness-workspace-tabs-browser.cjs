const assert = require('node:assert/strict');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
// 외부 자료 없이도 두 쪽 이동과 영역 좌표를 검사한다.
function pdfFixture(){
  const page='<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> /Contents 5 0 R >>';
  const content='2 w 50 150 200 100 re S\n';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',page,page,
    `<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let data='%PDF-1.4\n',index='xref\n0 6\n0000000000 65535 f \n';
  for(const [i,obj] of objects.entries()){
    index+=String(data.length).padStart(10,'0')+' 00000 n \n';
    data+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  }
  const buffer=Buffer.from(data+index+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+data.length+'\n%%EOF\n');
  return {name:'sample.pdf',mimeType:'application/pdf',buffer};
}
async function test(engine){
  const browser=await pw[engine].launch();
  const page=await browser.newPage({viewport:{width:1360,height:810}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack);});
  page.setDefaultTimeout(7500);
  const url=new URL(process.env.PREVIEW_URL||'http://127.0.0.1:62759/');
  url.searchParams.set('harness','1');
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
  const f=page.frameLocator('#harness-workspace iframe'),el=s=>f.locator(s),click=s=>el(s).click();
  const w=el('#work'),info=()=>w.evaluate(()=>{const q=window.__harness.work.questions[0];return {
    ask:q.ask,choices:q.choices.map(c=>c.text),answer:q.answer,count:q.blocks.filter(b=>b.figure).length,
    graph:!!q.authoring?.figures?.[0]?.graph,labels:q.authoring?.figures?.[0]?.imageEdit?.labelPlan?.labels.map(l=>l.text),
  };});
  const open=async k=>{await click('[data-more][title="오른쪽에 열기"]');await click('.wt-menu [data-wt-open='+k+']');};
  const tab=k=>click('.wt-list [data-wt-open='+k+']');
  const shot=async name=>{if(process.env.TABS_OUTPUT)await page.screenshot({path:process.env.TABS_OUTPUT+'/'+engine+'-'+name+'.png'});};
  try{
      // AI를 호출하지 않고 전송 직전 자료 경계와 참조 해제를 확인한다.
      await page.addInitScript(()=>{
        if(window.parent!==window)return;
        window.requests=[];window.contexts=[];
        window.addEventListener('message',e=>{
          const {action,scope,attachments,payload,requestId,channel}=e.data||{};
          const reply=msg=>e.source.postMessage({channel,requestId,...msg},location.origin);
          if(action==='ready'){
            e.stopImmediatePropagation();
            reply({action:'theme',theme:'light',providerLabel:'Codex',connected:{codex:true,image:true,defaults:['codex','codex']}});
          }
          if(action==='turn'&&scope==='reference'){
            e.stopImmediatePropagation();window.requests.push(attachments);
            reply({action:'turn-ready',result:{text:'선택 영역 전사 결과'}});
          }
          if(action==='agent'&&payload.action==='start'){
            e.stopImmediatePropagation();window.contexts.push(payload.context);
            reply({action:'agent-ready',result:{turnId:'test'}});
            for(const kind of ['delta','done'])reply({action:'agent-event',event:{conversation:payload.conversation,kind,text:'확인했습니다.',status:'completed'}});
          }
        },true);
      });
    await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
    await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.work,null,{timeout:30000});
    await click('#homePlus');await click('#homeMore [data-wt-start]');
    await click('.wt-menu [data-wt-open=card]');await click('[data-add]');
    const composer=el('#input');
    for(const term of ['p1_270601','#자기장']){
      await composer.fill(term);
      await el('#past-ref-0').waitFor();
      await composer.press('Enter');
      assert.match(await composer.inputValue(),/^[pcbe][12]_\d{6} $/);
      await composer.fill('');
    }
    const ask=el('.wt-fields [aria-label="발문"]');
    await ask.fill('물체에 한 일은?');
    await el('.wt-fields [aria-label="정답 번호"]').fill('4');
    await click('[data-write]');
    assert.equal((await info()).answer,3);
    assert.equal((await info()).ask,'물체에 한 일은?');
    {
      const card=process.env.TABS_CARD||{name:'card.5e',mimeType:'application/octet-stream',
        buffer:Buffer.from(await w.evaluate(async()=>{
          const {buildExamsetFile}=await import('./model/file.js');
          return Array.from(await buildExamsetFile(window.__harness.work));
        }))};
      await el('[data-kind=card] input[type=file]').setInputFiles(card);
      await f.getByRole('button',{name:'시험지에 추가',exact:true}).waitFor();
      assert.equal(await w.evaluate(()=>window.__harness.work.questions.length),1);
      await click('[data-write]');
      assert.equal(await w.evaluate(()=>window.__harness.work.questions.length),2);
      await el('[data-kind=card] select').selectOption('q0');
    }
    {
      await open('pdf');
      await el('[data-kind=pdf] input[type=file]').setInputFiles(process.env.TABS_PDF||pdfFixture());
      const canvas=el('.wt-page canvas');await canvas.waitFor();
      await w.evaluate(()=>window.__harness.send('다음 쪽으로'));
      assert.match(await el('output').first().textContent(),/^2/);
      await click('[data-prev]');
      await f.getByText('1 / 2',{exact:true}).first().waitFor();
      const r=await canvas.boundingBox();
      await page.mouse.move(r.x+r.width*.1,r.y+r.height*.34);await page.mouse.down();
      await page.mouse.move(r.x+r.width*.9,r.y+r.height*.68,{steps:7});await page.mouse.up();
      await shot('참고');
      await w.evaluate(()=>window.__harness.send('현재 쪽 핵심 보기'));
      await click('#wt-context');
      await w.evaluate(()=>window.__harness.send('참조 없이 대화'));
      const ref=await page.evaluate(()=>({n:requests.length,images:requests[0]?.length,contexts}));
      assert.equal(ref.n,1);assert.equal(ref.images,1);
      assert.match(ref.contexts[0],/선택 영역 전사 결과/);assert.doesNotMatch(ref.contexts[1],/선택 영역 전사 결과/);
      await click('#wt-context');
      await w.evaluate(()=>window.__harness.send('선택한 그림을 1번에 넣어 줘'));
      await el('.wt-preview img').waitFor();
      assert.equal((await info()).count,0);
      assert.ok(await el('.wt-preview img').evaluate(img=>img.src===parent.requests[0][0].data));
      await click('.wt-preview [data-accept]');
      assert.equal((await info()).count,1);
      await shot('반영');await click('[data-write]');await ask.fill('다시 고친 발문');await click('[data-write]');
      await click('[data-wt-undo]');assert.equal((await info()).ask,'다시 고친 발문');assert.equal((await info()).count,0);
      await tab('pdf');await click('[data-place]');
      await click('[data-cancel]');assert.equal((await info()).count,0);
      await click('[data-place]');
      await w.evaluate(()=>window.__harness.work.questions[0].blocks.push({id:'late',kind:'figure',label:'늦게 추가한 그림'}));
      await click('.wt-preview [data-accept]');
      assert.equal((await info()).count,0);
      assert.match(await el('#thread').innerText(),/반영하지 않았습니다/);
      await tab('card');
    }
    await click('[data-image]');
    const png=await w.evaluate(()=>{
      const c=document.createElement('canvas');c.width=540;c.height=240;const g=c.getContext('2d');
      g.fillStyle='white';g.fillRect(0,0,540,240);g.strokeRect(200,42,140,120);return c.toDataURL().split(',')[1];
    });
    await el('[data-kind=image] input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await click('[data-new=text]');await el('[data-caption]').fill('B');
    await click('[data-new=leader]');await click('[data-new=dim]');
    await el('[data-kind=image] [data-apply]:enabled').waitFor();await shot('라벨');
    await click('[data-kind=image] [data-apply]');
    assert.deepEqual((await info()).labels,['B','A','1 m']);
    assert.deepEqual(await w.evaluate(async()=>{
      const {buildExamsetFile,parseExamsetFile}=await import('./model/file.js');
      const saved=await parseExamsetFile(await buildExamsetFile(window.__harness.work));
      const a=saved.questions[0].authoring.figures[0].imageEdit;
      return [a.data.startsWith('data:image/png'),a.labelPlan.labels[1].mode,!!a.labelPlan.labels[2].dimension];
    }),[true,'leader',true]);
    assert.deepEqual(await w.evaluate(async()=>{
      const {editableClipObjects,clipImageEdit}=await import('../../js/editable-label-clip.js');
      const {clipAdd,clipGet}=await import('../../js/drawer.js?v=1.7.0-four-session-integration');
      const q=window.__harness.work.questions[0], link=q.authoring.figures[0];
      const src=q.blocks.find(b=>b.id===link.blockId).figure.data;
      const objects=editableClipObjects(link.imageEdit,600,300);
      const added=await clipAdd({src,objects,name:'문항 그림'});
      const restored=clipImageEdit(await clipGet(added.id||added));
      return [restored.data===link.imageEdit.data,objects[0].w/objects[0].h,
        restored.labelPlan.labels.map(l=>l.text),clipImageEdit({src})];
    }),[true,2,['B','A','1 m'],null]);
    await el('.wt-paper img.fig').dblclick();
    const editor=f.frameLocator('.wt-figure-frame');
    await editor.locator('.ai-label-edit-hit').first().click({timeout:5000});
    assert.equal(await editor.locator('#captionText').inputValue(),'B');
    await editor.locator('#captionText').fill('C');await editor.locator('#captionText').blur();
    await editor.locator('#compare').click();await editor.locator('#compTools').waitFor();await shot('간이편집');
    for(const mode of ['wipe','mix'])await editor.locator('[data-c='+mode+']').click();
    await editor.locator('#revision').click();await editor.locator('#apply').click();
    await el('.wt-paper').waitFor();
    assert.equal((await info()).labels[0],'C');
    await click('[data-wt-undo]');assert.equal((await info()).labels[0],'B');
    await click('[data-graph]');await el('[data-points]').fill('0, 0\n4, 8');await click('[data-plot]');
    await el('[data-kind=graph] .wt-picture img').waitFor();await shot('그래프');
    await click('[data-kind=graph] [data-apply]');assert.ok((await info()).graph);
    await click('[data-wt-undo]');assert.equal((await info()).labels[0],'B');
    await open('web');await el('[aria-label="웹 주소"]').fill('https://example.invalid/');
    await click('[data-kind=web] form button:last-child');
    await el('.wt-frame textarea').fill('인용한 문장');
    await click('[data-quote]');await click('[data-accept]');
    assert.match(await el('.wt-paper').innerText(),/인용한 문장/);
    await click('[data-wt-undo]');assert.doesNotMatch(await el('.wt-paper').innerText(),/인용한 문장/);
    await tab('exam');assert.ok(await el('#seg').isVisible());
    // 분리 라벨 클립을 실제 그림 칸에 넣고 .5e로 다시 열어도 재편집할 수 있다.
    await click('#seg [data-tab="review"]');
    await w.evaluate(async()=>{
      const {editableClipObjects}=await import('../../js/editable-label-clip.js');
      const {clipAdd}=await import('../../js/drawer.js?v=1.7.0-four-session-integration');
      const q=window.__harness.work.questions[0],link=q.authoring.figures[0];
      const imageEdit=structuredClone(link.imageEdit);imageEdit.labelPlan.labels[0].text='클립 원본 A';
      const added=await clipAdd({src:q.blocks.find(b=>b.id===link.blockId).figure.data,
        objects:editableClipObjects(imageEdit,540,240),name:'분리 라벨 그림'});
      const img=document.querySelector('#t-review img.fig');
      const dt=new DataTransfer();dt.setData('application/x-5e-drawer',added.id);
      img.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
    });
    await page.waitForFunction(()=>{
      const h=document.querySelector('#harness-workspace iframe').contentWindow.__harness;
      return h.work.questions[0].authoring.figures[0]?.imageEdit?.labelPlan.labels[0].text==='클립 원본 A';
    });
    assert.ok(await w.evaluate(()=>{const q=window.__harness.work.questions[0];return q.locks.some(l=>l.key==='block:'+q.authoring.figures[0].blockId);}));
    await w.evaluate(async()=>{
      const h=window.__harness,{buildExamsetFile}=await import('./model/file.js');
      await h.openFile(new File([await buildExamsetFile(h.work)],'labels.5e'));
    });
    await open('card');await el('.wt-paper img.fig').dblclick();
    await editor.locator('.ai-label-edit-hit').first().click({timeout:5000});
    assert.equal(await editor.locator('#captionText').inputValue(),'클립 원본 A');
    await editor.locator('#captionText').fill('저장 후 수정 B');
    await editor.locator('#captionText').blur();
    await editor.locator('#apply').click();
    await el('.wt-paper').waitFor();
    assert.equal((await info()).labels[0],'저장 후 수정 B');
    await tab('exam');
    // 혼합 객체를 잘라 붙여도 문항에 담지 못한 원본은 클립보드에서 지우지 않는다.
    assert.equal(await w.evaluate(async root=>{
      const {clipAdd,clipGet}=await import('../../js/drawer.js?v=1.7.0-four-session-integration');
      const q=window.__harness.work.questions[0], b=q.blocks.find(b=>b.figure);
      const src=b.figure.data, objects=[{type:'image',src,id:'base'},{type:'text',text:'A',id:'label'}];
      const added=await clipAdd({src,objects,moving:true,name:'혼합 그림'});
      const id=added.id||added, slot=document.createElement('div');
      slot.dataset.figslot=q.id+'|'+b.id;root.append(slot);
      slot.dispatchEvent(Object.assign(new Event('drop',{bubbles:true,cancelable:true}),{dataTransfer:{getData:()=>id}}));
      for(let i=0;i<100&&b.figure.name!=='혼합 그림.png';i++)await new Promise(r=>setTimeout(r,20));
      slot.remove();
      if(b.figure.name!=='혼합 그림.png')throw Error('그림 교체 실패');
      return (await clipGet(id))?.objects?.length;
    }),2);
    assert.deepEqual(errors,[]);console.log(engine,'오른쪽 탭 왕복 통과');
  }catch(e){await shot('오류');throw e;}finally{await browser.close();}
}
(async()=>{for(const engine of process.env.BROWSER_ENGINE?[process.env.BROWSER_ENGINE]:['chromium','webkit'])await test(engine);})().catch(e=>{console.error(e);process.exitCode=1;});
