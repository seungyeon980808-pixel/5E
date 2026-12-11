// 1.7.3(사용자 11-29 「편집 가능한 그림을 넣었는데 고칠 수가 없다 · 동작을 통일」):
// ① 5E 객체가 든 클립보드 항목을 5E_hwp 「한글에 넣기」로 넣으면 원본째 들어가고, 「고치기」는 한글 위 5E 편집기로 열린다.
// ② 5E_exam 문항 카드에 넣어도 원본째(칸 그림이 5E 원본을 품음) — 칸 「고치기」는 5E 편집기로.
// ③ 5E_exam 칸의 보통 그림 「고치기」는 5E_hwp처럼 AI 직접 편집(「문항 카드에 넣기」로 돌아옴).
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
test('editable clipboard items stay editable in 5E_hwp and 5E_exam; 고치기 routes the same way',{timeout:600000},async t=>{
  const {questionFromShape}=await import('../assets/exampool/sheet/templates.js');
  const q=questionFromShape({form:'single',struct:'two'},'1');q.ask='다음 그림에 대한 설명으로 옳은 것은?';q.choices.forEach((c,k)=>c.text=`선지 ${k+1}`);
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{const c=navigator.clipboard;if(c)c.write=async items=>{for(const it of items)for(const t of it.types)await it.getType(t);};});
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=180;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,300,180);x.strokeRect(20,20,260,140);return c.toDataURL('image/png');});
    const objects=[{id:'o-img',type:'image',src:png,x:-30,y:-18,w:60,h:36,rotation:0,layerId:1,order:0},{id:'o-txt',type:'text',text:'무선장치',x:-10,y:-25,fontSize:4,rotation:0,layerId:1,order:1}];
    const item=await page.evaluate(async({png,objects})=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');await m.clipRemoveMany((await m.clipList()).map(i=>i.id));
      return m.clipAdd({src:png,name:'편집 그림',w:300,h:180,source:'5E_image',kind:'obj',objects});},{png,objects});
    assert.equal(item.kind,'obj');

    // ① 5E_hwp
    await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b=>b.click());
    await page.waitForFunction(()=>window.fiveEClipHostHwp?.ready?.(),null,{timeout:120000});
    await page.evaluate(async id=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const it=(await m.clipList()).find(x=>x.id===id);await window.fiveEClipHostHwp.insert(it);},item.id);
    await h.idle(page);
    const kinds=(await h.pictures(page)).at(-1)?.figure?.source?.pages?.[0]?.objects?.map(o=>o.type)||[];
    assert.ok(kinds.includes('text'),`한글에 원본째: ${kinds}`);console.log('hwp kinds',kinds.join(','));
    const pics=await h.pictures(page);const pt=await h.point(page,'image',pics.length-1);await page.mouse.click(pt.x,pt.y);await h.idle(page);
    await page.locator('#exam-picture-controls [data-picture-modify]').click();
    // 12-03 시안 38: 5E 원본이 든 그림도 고치기는 수정 화면으로 — 거기서 「그림 편집」(AI 이미지로 바꾸기는 「⋯」 안)을 누르면 5E 편집기.
    await h.waitDirect(page);
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#ai-image-panel .ai-hwp-direct-row > button')].filter(b=>b.getClientRects().length).map(b=>b.textContent.trim())),['그림 편집'],'5E 그림은 「그림 편집」 하나');
    await page.locator('#ai-image-panel [data-ai-hwp-original]').click();
    await page.waitForFunction(()=>document.body.classList.contains('exam-editing'),null,{timeout:30000});
    await page.waitForFunction(()=>document.querySelector('#ai-image-panel')?.hidden!==false,null,{timeout:10000});// 그림 편집으로 넘어가면 수정 화면은 닫힌다console.log('hwp 고치기 → 수정 → 그림 편집 → 5E 편집기');

    // ②③ 5E_exam 문항 카드
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);await h.declineRecovery(page);
    await page.locator('.app-switch-image [data-app-switch="exam"]').evaluate(b=>b.click());const sheet=await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
    await sheet.waitForSelector('.pool-nav [data-pool="drafting"]');await sheet.waitForFunction(()=>document.querySelector('#status').textContent!=='준비 중');
    await sheet.setInputFiles('#excel-file',{name:'clip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'5e-question-sheet-v2',questions:[q],documents:[],exams:[]}))});
    await sheet.waitForSelector('#import-dialog[open]');await sheet.click('#apply-import');await sheet.waitForTimeout(1200);
    await sheet.evaluate(()=>document.querySelector('.pool-nav [data-pool="drafting"]').click());await sheet.locator('[data-open-card]').first().click();await sheet.waitForSelector('#card-view [data-pane="card"]');
    const put=async name=>{if(!await page.evaluate(()=>document.querySelector('.cbs')?.classList.contains('show')))await sheet.evaluate(()=>window.fiveEClipboard.toggle());await page.waitForSelector('.cbs.show');const card=page.locator(`.cbs-card[aria-label="${name}"]`);await card.hover();await card.locator('[data-cbs-put]').click();await page.waitForTimeout(2500);await page.click('[data-cbs="close"]');};// 1.7.3(11-30): 넣어도 띠가 열려 있으므로 다 넣었으면 닫는다
    await put('편집 그림');
    const tiles=()=>sheet.locator('#card-view .cv-tile[data-cvtile] .pic img');
    assert.ok(await tiles().count()>=1,'카드에 들어감');
    await tiles().first().dblclick();await page.waitForTimeout(3000);
    const after=await page.evaluate(async()=>{const {state}=await import('/js/state.js?v=1.7.0-four-session-integration');return {cls:document.body.className,ai:document.querySelector('#ai-image-panel')?.hidden===false,sheet:document.getElementById('exampool-sheet-workspace')?.hidden,objs:state.get().objects.map(o=>o.type),btns:[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&/반영|돌아가기/.test(b.textContent)).map(b=>b.textContent.trim()).slice(0,4)};});
    console.log('exam editable 고치기',JSON.stringify(after));
    assert.equal(after.ai,false,'5E 객체 그림은 AI 직접 편집으로 가지 않는다');
    assert.deepEqual(after.objs,['image','text'],'5E 편집기에 객체 그대로');assert.ok(after.btns.includes('5E_exam에 반영'));
    await page.locator('button:visible',{hasText:'돌아가기'}).first().click();await page.waitForFunction(()=>document.getElementById('exampool-sheet-workspace')?.hidden===false,null,{timeout:20000});
    // ③ 보통 그림
    await page.evaluate(async png=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const c=document.createElement('canvas');c.width=200;c.height=120;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,200,120);x.fillStyle='#000';x.fillRect(40,40,60,30);
      await m.clipAdd({src:c.toDataURL('image/png'),name:'보통 그림',w:200,h:120,source:'밖에서'});},png);
    await put('보통 그림');
    const n=await tiles().count();await tiles().nth(n-1).dblclick();
    await page.waitForFunction(()=>{const p=document.querySelector('#ai-image-panel');return p&&p.hidden===false&&p.dataset.aiHwpDirect==='true';},null,{timeout:30000});
    const send=(await page.locator('#ai-image-panel [data-ai-exam-send]').textContent()).trim();
    assert.match(send,/^문항 카드에 넣기/,send);
    assert.equal(await page.locator('#ai-image-panel [data-ai-hwp-original]').isVisible(),false,'카드에서 연 직접 편집에는 5E_image에서 자세히 없음');
    console.log('exam plain 고치기 → 직접 편집,',send);
    assert.deepEqual(errors,[]);
  });
});
