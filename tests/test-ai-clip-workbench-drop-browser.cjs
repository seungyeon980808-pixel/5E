// 12-03(사용자 시험): 클립보드 그림 여러 장을 AI 창에 넣는 길.
//  B1 왼쪽 작업대 목록에 끌어 놓으면 묻지 않고 한 장에 작업대 하나씩(놓을 자리 표시 포함).
//  B3 작업대 창이 둘 이상이어도 「넣기」(window.fiveEAiAddSource)는 지금 보이는 창에 들어간다.
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
const panel='#ai-image-panel:not([hidden])';
const rows=`${panel} [data-ai-tab-list] .ai-task-tab[data-tab-id]`;
const engines=Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE);
for(const [name,engine] of engines) test(`AI 창: 클립보드 그림을 작업대 목록에 놓기·보이는 창에 넣기·장마다 따로 (${name})`,{timeout:600000},async t=>{
  await h.withServer(async origin=>{
    const browser=await engine.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{localStorage.setItem('5e.tutorial.bannerSeen','true');localStorage.setItem('5e.ai.multiPlace','2');}); // 12-08: 여러 장 배치 묻는 창은 test-ai-edit-lane 20번이 본다
    await h.navigate(page,origin+'/?mode=pro&mobile=0&exam=0');
    // 색이 다른 그림 6장(뒤의 것이 앞에 온다 — id는 넣은 차례대로 돌려받는다).
    const ids=await page.evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration'),out=[];
      for(let i=0;i<6;i++){const c=document.createElement('canvas');c.width=120;c.height=80;const g=c.getContext('2d');g.fillStyle=`hsl(${i*55},70%,50%)`;g.fillRect(0,0,120,80);
        const it=await m.clipAdd({src:c.toDataURL('image/png'),name:'작업대 시험 '+i,w:120,h:80,source:'라이브러리'});out.push(it?.id||it);}
      return out;});
    assert.equal(ids.filter(x=>typeof x==='string').length,6,JSON.stringify(ids));
    const expectedSources=await page.evaluate(async ids=>{
      const drawer=await import('/js/drawer.js?v=1.7.0-four-session-integration');
      return Promise.all(ids.map(async id=>(await drawer.clipGet(id)).src));
    },ids.slice(0,3));
    await page.click('#ai-image-install-open');await page.waitForSelector(panel);
    // 그림이 든 작업대 수(빈 작업대는 첫 그림이 채운다 — 줄 수가 아니라 그림 든 줄을 센다).
    const filled=sel=>[...document.querySelectorAll(sel)].filter(row=>row.aiThumbnailKey).length;
    const count=()=>page.evaluate(filled,rows);
    const waitRows=n=>h.waitForState(page,([sel,n])=>[...document.querySelectorAll(sel)].filter(row=>row.aiThumbnailKey).length===n,[rows,n],{timeout:30000}).catch(async error=>{
      console.error('작업대 상태',n,await page.evaluate(sel=>({rows:document.querySelectorAll(sel).length,filled:[...document.querySelectorAll(sel)].filter(row=>row.aiThumbnailKey).length,status:[...document.querySelectorAll('[data-ai-status]')].map(s=>s.textContent),panels:[...document.querySelectorAll('.ai-image-panel,[id^=ai-workspace-],#ai-image-panel')].map(p=>p.id+':'+p.hidden)}),rows),errors);throw error;});

    // B1) 목록에 2장 끌어 놓기 → 배치 창 없이 작업대 2개. 끌어 오는 동안 목록에 놓을 자리 표시.
    const dropOnList=list=>page.evaluate(([sel,list])=>{const dt=new DataTransfer();dt.setData('application/x-5e-drawer',list[0]);dt.setData('application/x-5e-drawer-ids',JSON.stringify(list));
      const el=document.querySelector(sel),r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,composed:true,clientX:r.left+r.width/2,clientY:r.top+20,dataTransfer:dt};
      el.dispatchEvent(new DragEvent('dragover',o));const marked=el.classList.contains('is-clip-drop-over');el.dispatchEvent(new DragEvent('drop',o));
      return {marked,after:el.classList.contains('is-clip-drop-over')};},[`${panel} [data-ai-tabs]`,list]);
    const before=await count();
    const mark=await dropOnList([ids[0],ids[1]]);
    assert.deepEqual(mark,{marked:true,after:false},'끌어 오는 동안만 목록 테두리 표시');
    // 목록이 채워지면 바로 한 장 더 놓는다. 분리가 끝나기를 미리 기다리지 않는다.
    await waitRows(before+2);
    assert.equal(await page.locator('.ai-mp').count(),0,'목록에 놓으면 묻지 않는다');
    await dropOnList([ids[2]]);
    await h.waitForState(page,([sel,n])=>{
      const ready=[...document.querySelectorAll(sel)].filter(row=>row.aiThumbnailKey);
      const owners=ready.map(row=>row.dataset.aiWorkspaceLink);
      return ready.length===n && owners.every(Boolean) && new Set(owners).size===n && ready.at(-1).classList.contains('is-on');
    },[rows,before+3],{timeout:30000});
    const order=await page.evaluate(([sel,sources])=>[...document.querySelectorAll(sel)]
      .filter(r=>r.aiThumbnailKey).slice(-3).map(r=>sources.indexOf(r.aiThumbnailKey)),[rows,expectedSources]);
    assert.deepEqual(order,[0,1,2],'세 작업대가 클립보드에 넣은 그림 순서와 일치');
    await page.waitForFunction(src=>[...document.querySelectorAll('#ai-image-panel .is-ai-active-source .ai-preview-stage > img')]
      .some(img=>img.naturalWidth>0 && img.src===src),expectedSources[2]);

    // B3-1) 작업대 창을 하나 더 열고(＋ 이미지 추가) 그림을 넣은 뒤 처음 창으로 돌아가면, 넣기는 보이는(처음) 창으로.
    //   전에는 전역 넣기가 마지막에 만든 창을 가리켜 숨은 창에 들어갔다.
    // (다른 창의 「지금 작업이 아닌」 줄을 누르면 그 작업을 새 창으로 떼어 낸다 — 지금 작업 줄을 눌러 창만 바꾼다.)
    const firstRow=await page.evaluate(sel=>{document.querySelector('#ai-image-panel').dataset.testFirst='1';const on=document.querySelector(`${sel}.is-on`);return `[data-ai-workspace-link="${on.dataset.aiWorkspaceLink}"][data-tab-id="${on.dataset.tabId}"]`;},rows);
    const addOne=id=>page.evaluate(async id=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const it=await m.clipGet(id);await window.fiveEAiAddSource(it);return it.src;},id);
    const shows=(src,which)=>h.waitForState(page,([src,which])=>{const p=document.querySelector('#ai-image-panel');return !!p&&!p.hidden&&(which==='first')===(p.dataset.testFirst==='1')&&[...p.querySelectorAll('.is-ai-active-source .ai-preview-stage > img')].some(img=>img.getAttribute('src')===src);},[src,which],{timeout:30000});
    await page.locator(`${panel} [data-ai-task-add]`).click();
    await h.waitForState(page,()=>!document.querySelector('#ai-image-panel')?.dataset.testFirst,null,{timeout:30000});
    await shows(await addOne(ids[4]),'second');
    await page.locator(`${rows}${firstRow} .ai-task-tab-select`).click();
    await h.waitForState(page,()=>document.querySelector('#ai-image-panel:not([hidden])')?.dataset.testFirst==='1',null,{timeout:30000});
    await shows(await addOne(ids[3]),'first');

    // B3-2) 여러 장 넣기(띠의 「넣기」와 같은 길) → 묻지 않고 작업대 하나에 모두(12-07 시안 8번).
    const addMany=list=>page.evaluate(async list=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const items=await Promise.all(list.map(id=>m.clipGet(id)));return window.fiveEAiAddSources(items);},list);
    let n=await count();
    assert.equal(await addMany([ids[4],ids[5]]),2);await waitRows(n+1);
    assert.equal(await page.locator('[data-ai-multi-place]').count(),0,'묻는 창 없음');
    await h.waitForState(page,p=>document.querySelectorAll(`${p} [data-ai-attachment-list] .ai-reference-card`).length===2,panel,{timeout:30000});
    // B4) 12-07 시안 4번: 원본 칸에 놓으면 새 작업대 하나에 모두, 수정본 칸에는 놓을 수 없다.
    const dropOn=(sel,list)=>page.evaluate(([sel,list])=>{const dt=new DataTransfer();dt.setData('application/x-5e-drawer',list[0]);dt.setData('application/x-5e-drawer-ids',JSON.stringify(list));
      const el=document.querySelector(sel),r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,composed:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,dataTransfer:dt};
      const over=new DragEvent('dragover',o);el.dispatchEvent(over);const accepted=over.defaultPrevented;el.dispatchEvent(new DragEvent('drop',o));return accepted;},[sel,list]);
    n=await count();
    assert.equal(await dropOn(`${panel} .ai-result-pane`,[ids[0],ids[1]]),false,'수정본 칸은 받지 않는다');
    await page.waitForTimeout(600);assert.equal(await count(),n,'수정본 칸에 놓으면 아무 일 없음');
    assert.equal(await dropOn(`${panel} .ai-original-pane`,[ids[0],ids[1],ids[2]]),true,'원본 칸은 받는다');
    await waitRows(n+1);
    await h.waitForState(page,p=>document.querySelectorAll(`${p} [data-ai-attachment-list] .ai-reference-card`).length===3,panel,{timeout:30000});
    assert.equal(await page.locator('[data-ai-multi-place]').count(),0);
    assert.deepEqual(errors,[]);
  });
});
