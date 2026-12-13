// 12-03(사용자 「띠로 되어 있는 경우에도 여러 개 넣기가 가능해야 한다」): 클립보드 띠에서도 여러 장을 넣는다.
// 띠에서 한 장 이상 고르면 크게 보기와 같은 아래 줄(「N개 선택」·넣기)이 보이고, 넣기·Enter·더블클릭·끌어 놓기가 고른 것 모두를 넣는다.
// AI 창이 열려 있으면 크게 보기와 같은 길(작업대 하나에 모두 · 12-07부터 묻지 않고 가로로).
const { openClipboard } = require('./helpers/workspace-shortcuts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
const MOD=process.platform==='darwin'?'Meta':'Control';
const noOSWrite=page=>page.addInitScript(()=>{localStorage.setItem('5e.ai.multiPlace','2');const c=navigator.clipboard;if(c)c.write=async items=>{for(const it of items)for(const t of it.types)await it.getType(t);};});
test('5E clipboard strip: select several and insert them all (bar, Enter, dblclick, drag, AI batch)',{timeout:600000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));await noOSWrite(page);
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    await page.evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');for(let i=0;i<10;i++){const c=document.createElement('canvas');c.width=120;c.height=80;const g=c.getContext('2d');g.fillStyle='rgb('+i*24+',100,120)';g.fillRect(0,0,120,80);await m.clipAdd({src:c.toDataURL('image/png'),name:'띠 시험 '+i,w:120,h:80,source:'라이브러리'});}});
    const images=()=>page.evaluate(()=>document.querySelectorAll('#canvas image').length);
    const grew=async(n,by)=>{await page.waitForFunction(([n,by])=>document.querySelectorAll('#canvas image').length>=n+by,[n,by]);await page.waitForTimeout(300);assert.equal(await images(),n+by);};
    const barShown=()=>page.evaluate(()=>!document.querySelector('.cbs-reveal').inert);
    const pick2=async()=>{await page.locator('.cbs-card').nth(0).click();await page.locator('.cbs-card').nth(1).click({modifiers:[MOD]});};

    await openClipboard(page);
    assert.equal(await page.locator('.cbs.big').count(),0,'띠 보기');
    await page.locator('.cbs-card').nth(9).waitFor();
    // 열림과 선택 줄의 높이 전환이 모두 끝난 뒤에 비교한다.
    const settled=()=>page.locator('.cbs').evaluate(async el=>{await new Promise(requestAnimationFrame);await Promise.all(el.getAnimations().map(a=>a.finished));});
    await settled();
    const h0=await page.evaluate(()=>document.querySelector('.cbs').getBoundingClientRect().height);
    assert.equal(await barShown(),false,'아무것도 안 고르면 아래 줄 없음');
    await page.waitForTimeout(320);
    const frames=await page.evaluate(async()=>{
      const tray=document.querySelector('.cbs'), body=tray.querySelector('.cbs-body'), card=body.querySelectorAll('.cbs-card')[2];
      body.scrollLeft=210;
      const samples=[];
      for(const button of [card,tray.querySelector('[data-cbs="clear"]')]){
        button.click();
        const start=performance.now(), rows=[];
        do {
          await new Promise(requestAnimationFrame);
          rows.push([tray.offsetHeight,card.getBoundingClientRect().top,body.scrollLeft]);
        } while(performance.now()-start<300);
        samples.push(rows);
      }
      body.scrollLeft=0;
      return samples;
    });
    for(const rows of frames){
      assert.ok(rows.some(([h])=>h>h0+1&&h<h0+47),JSON.stringify(rows));
      assert.ok(rows.every(([,y,x])=>x===210&&y===rows[0][1]),JSON.stringify(rows));
    }
    assert.equal(frames[0].at(-1)[0]-frames[1].at(-1)[0],48);
    await page.locator('.cbs-card').nth(0).click();assert.equal(await barShown(),true,'한 장부터 선택 도구 표시');
    await page.waitForTimeout(270);
    await page.locator('.cbs-card').nth(1).click({modifiers:[MOD]});
    assert.equal(await barShown(),true,'2장 고르면 아래 줄');assert.match(await page.locator('.cbs-cnt').textContent(),/^2개 선택/);
    // 아래 줄은 띠 안(카드 아래)에 있고 카드를 덮지 않는다.
    await settled();
    const geo=await page.evaluate(()=>{const s=document.querySelector('.cbs').getBoundingClientRect(),b=document.querySelector('.cbs-bar').getBoundingClientRect(),c=document.querySelector('.cbs-card').getBoundingClientRect();return {in:b.top>=s.top&&b.bottom<=s.bottom,below:b.top>=c.bottom,h:s.height};});
    assert.ok(geo.in&&geo.below,JSON.stringify(geo));assert.ok(geo.h-h0<=48,`띠가 아래 줄만큼만 늘어남: ${h0}→${geo.h}`);
    assert.equal((await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim(),'캔버스에 넣기');

    // 1) 아래 줄 넣기 → 2장. 띠는 열려 있다.
    let n=await images();await page.locator('[data-cbs="put"]').click();await grew(n,2);
    assert.equal(await page.locator('.cbs.show').count(),1,'띠는 넣어도 열려 있다');
    // 2) Enter는 묶음 전체, 다른 카드 선택 후 넣기는 한 장.
    await pick2();n=await images();
    await page.keyboard.press('Enter');await grew(n,2);
    await pick2();n=await images();
    await page.locator('.cbs-card').nth(2).click();await page.locator('[data-cbs="put"]').click();await grew(n,1);
    // 3) 묶음 안 카드 더블클릭 → 2장.
    await pick2();n=await images();await page.locator('.cbs-card').nth(0).locator('.cbs-im').dblclick();await grew(n,2);
    assert.equal(await page.locator('.cbs-card[aria-selected="true"]').count(),2,'더블클릭해도 묶음이 그대로');
    // 4) 끌어 놓기: 묶음 안 카드를 끌면 고른 id가 모두 실린다 → 캔버스에 2장.
    await pick2();
    const drag=sel=>page.evaluate(sel=>{const card=document.querySelectorAll('.cbs-card')[0],dt=new DataTransfer();card.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      const el=document.querySelector(sel),r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,composed:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,dataTransfer:dt};
      el.dispatchEvent(new DragEvent('dragover',o));el.dispatchEvent(new DragEvent('drop',o));card.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return JSON.parse(dt.getData('application/x-5e-drawer-ids')||'[]').length;},sel);
    n=await images();assert.equal(await drag('#canvas'),2,'고른 2장의 id');await grew(n,2);

    // 5) AI 창이 열려 있으면 넣기 = 작업대 하나에 모두(12-07 시안 8번: 묻지 않음).
    await page.evaluate(()=>window.fiveEClipboard.close());
    await page.click('#ai-image-install-open');await page.waitForSelector('#ai-image-panel:not([hidden])');
    const cards=()=>page.evaluate(()=>document.querySelectorAll('#ai-image-panel:not([hidden]) [data-ai-attachment-list] .ai-reference-card').length);
    await page.keyboard.press('Alt+KeyV');await page.waitForSelector('.cbs.show');assert.equal(await page.locator('.cbs.big').count(),0);
    await pick2();assert.equal(await barShown(),true);
    assert.equal((await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim(),'AI 작업에 넣기');
    await page.locator('[data-cbs="put"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('#ai-image-panel:not([hidden]) [data-ai-attachment-list] .ai-reference-card').length===2);
    assert.equal(await page.locator('[data-ai-multi-place]').count(),0,'묻는 창 없음');
    // 끄는 동안 띠는 한 줄로 접히고 놓을 칸에 점선 표시(12-07 시안 4번) — 원본 칸에 놓으면 새 작업대 하나에 모두.
    if(!(await page.locator('.cbs.show').count())){await page.keyboard.press('Alt+KeyV');await page.waitForSelector('.cbs.show');}
    await pick2();
    const state=await page.evaluate(async()=>{const card=document.querySelectorAll('.cbs-card')[0],dt=new DataTransfer();card.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      await new Promise(r=>setTimeout(r,50));const during={hidden:document.querySelector('.cbs').classList.contains('is-drag-hidden'),flag:document.documentElement.classList.contains('five-clip-dragging')};
      const el=document.querySelector('#ai-image-panel:not([hidden]) .ai-original-pane'),r=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,composed:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,dataTransfer:dt};
      el.dispatchEvent(new DragEvent('dragover',o));const hot=el.classList.contains('is-clip-drop-over');el.dispatchEvent(new DragEvent('drop',o));card.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
      return {...during,hot,afterFlag:document.documentElement.classList.contains('five-clip-dragging'),afterHidden:document.querySelector('.cbs').classList.contains('is-drag-hidden')};});
    // 12-08: AI 창에서는 끄는 동안 띠를 통째로 숨긴다(접기 아님).
    assert.deepEqual(state,{hidden:true,flag:true,hot:true,afterFlag:false,afterHidden:false});
    await page.waitForFunction(()=>document.querySelectorAll('#ai-image-panel:not([hidden]) [data-ai-attachment-list] .ai-reference-card').length===2&&document.querySelectorAll('#ai-image-panel:not([hidden]) .ai-composition-item').length===2);
    assert.deepEqual(errors,[]);
  });
});
