// 12-14 개편안(출제 대화): 답 아래 질문 상자 · 원래 입력창으로 답하기 · 이전 질문 고치기 · 칸 진행 막대 ·
// 단일 문항 작업 상자(접기·걸린 시간) · 같은 검색 줄이기 · 늦어짐 안내와 멈추기/다시 시도 · 답에 질문을 붙여 맥락 유지.
const assert=require('node:assert/strict');
const playwright=require(process.env.PLAYWRIGHT_MODULE||process.cwd()+'/node_modules/playwright');
(async()=>{for(const engine of ['chromium','webkit'].filter(k=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)){
  const browser=await playwright[engine].launch();
  try{
    const page=await browser.newPage({viewport:{width:1440,height:950}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(9000);
    await page.goto(new URL('assets/harness/index.html',process.env.PREVIEW_URL||'http://127.0.0.1:62759/').href);
    await page.waitForFunction(()=>window.__harness?.work&&window.__hxChatFlow);

    // ── 작업 상자 제목: 단일 문항도 작업 상자, 일에 맞춘 제목 ──
    assert.deepEqual(await page.evaluate(()=>[
      window.__hxChatFlow.planTitle('광전 효과 문항 하나 만들어 줘','q'),
      window.__hxChatFlow.planTitle('10문항 시험지 만들어 줘','exam'),
      window.__hxChatFlow.planTitle('수업 흐름 잡아 줘','lesson'),
    ]),['문항 설계','시험지 작업','수업 구상']);
    // ── 맥락 유지: 질문이 하나여도 답에 질문을 붙인다 ──
    assert.equal(await page.evaluate(()=>window.__hxChatFlow.reply([{ask:'어떤 단원?'}],{0:'전자기장'})),'어떤 단원? — 전자기장');

    await page.evaluate(()=>{const h=window.__harness;h.showView('work');h.render();window.__hxStallMs=600;
      const a=window.__hxChatFlow.stepAct({plan:'문항 설계',retry:true,onStop:()=>{window.__stopped=(window.__stopped||0)+1;}});window.__act=a;
      const k1={query:'운동량'},k2={query:'충격량'},k3={code:'p1'};
      a.begin(k1,'교육과정 찾는 중');a.end(k1,'교육과정 찾음',300);
      a.begin(k2,'교육과정 찾는 중');a.end(k2,'교육과정 찾음',300);
      a.begin(k3,'평가원 기출 찾는 중');a.end(k3,'평가원 기출 3개 찾음',300);
      a.begin('r1','현재 문항 읽는 중');a.end('r1','현재 문항 읽음',200);
      a.begin('r2','현재 문항 읽는 중');a.end('r2','현재 문항 읽음',200);});
    const box=page.locator('#thread .hx-live .hx-workbox');
    assert.match(await box.locator('.hx-wb-title').innerText(),/문항 설계 중/);
    const lines=await box.locator('.hx-stl .tx').allInnerTexts();
    assert.deepEqual(lines,['교육과정 확인 · 2번','기출 검색','현재 문항 읽음 · 2번','생각하는 중…']);
    // 접기·펴기
    await box.locator('.hx-wb-head').click();assert.equal(await box.locator('.hx-stlist').isVisible(),false);
    await box.locator('.hx-wb-head').click();assert.equal(await box.locator('.hx-stlist').isVisible(),true);
    // 늦어짐 안내 → 다시 시도는 멈추고 retry 표시
    await box.locator('.hx-stall').waitFor();
    assert.match(await box.locator('.hx-stall').innerText(),/응답이 늦어지고 있어요/);
    await box.locator('[data-stall-retry]').click();
    assert.deepEqual(await page.evaluate(()=>[window.__stopped,window.__act.retry,window.__act.stopping]),[1,true,true]);
    assert.match(await box.locator('.hx-stall').innerText(),/다시 시도하는 중/);
    await page.evaluate(()=>{window.__act.done({stopped:true});window.__harness.render();});
    assert.equal(await page.locator('#thread .hx-live').count(),0);

    // ── 답 아래 질문 상자 ──
    await page.evaluate(()=>{const h=window.__harness;
      h.work.chat.push({role:'ai',text:'조건을 여쭤볼게요.',asks:[{ask:'어떤 소재?',options:['충돌','낙하'],why:'범위 확인'},{ask:'추가 조건?'},{ask:'난이도?',options:['쉽게','어렵게']}]});
      h.render();});
    assert.equal(await page.locator('#promptBox').isVisible(),false);
    const ask=page.locator('#thread .msg.a').last().locator('.hx-ask');
    assert.match(await ask.locator('.hx-ask-head').innerText(),/질문 1 \/ 3/);
    assert.equal(await ask.locator('.hx-ask-bar i').count(),3);
    assert.match(await page.locator('#input').getAttribute('placeholder'),/질문 1 \/ 3에 직접 답하기/);
    // 질문 상자가 입력창을 가리지 않는다(대화 스크롤 안에 있다).
    assert.equal(await ask.evaluate(el=>!!el.closest('#scroll')),true);
    await ask.getByText('충돌',{exact:true}).click();
    assert.match(await ask.locator('.hx-ask-head').innerText(),/질문 2 \/ 3/);
    assert.equal(await ask.locator('.hx-ask-bar i.on').count(),1);
    // 이전 질문 고치기: 고른 답이 표시되고 「다음」으로 그대로 넘어간다
    await ask.locator('[data-ask-prev]').click();
    assert.equal(await ask.locator('.hx-ask-opt[aria-pressed=true]').innerText(),'충돌');
    await ask.locator('[data-ask-next]').click();
    assert.match(await ask.locator('.hx-ask-head').innerText(),/질문 2 \/ 3/);
    // 원래 입력창으로 직접 답하기 — 새 말을 따로 보내지 않는다
    const before=await page.evaluate(()=>window.__harness.work.chat.length);
    await page.locator('#input').fill('마찰 없음');await page.locator('#bSend').click();
    assert.match(await ask.locator('.hx-ask-head').innerText(),/질문 3 \/ 3/);
    assert.equal(await page.locator('#input').inputValue(),'');
    assert.equal(await page.evaluate(()=>window.__harness.work.chat.length),before);
    // 지난 답은 눌러 고칠 수 있게 요약으로 남는다
    assert.equal(await page.locator('#thread .msg.a').last().locator('.hx-ask-done').count(),2);
    await ask.getByText('어렵게',{exact:true}).click();
    // 한 번만 보낸다: 세 답이 질문과 함께 한 말로
    await page.waitForFunction(()=>window.__harness.work.chat.some(m=>m.role==='me'&&m.text.includes('난이도? — 어렵게')));
    const mine=await page.evaluate(()=>window.__harness.work.chat.filter(m=>m.role==='me').map(m=>m.text));
    assert.equal(mine.filter(t=>t.includes('어떤 소재? — 충돌')).length,1);
    assert.match(mine.at(-1),/어떤 소재\? — 충돌\n추가 조건\? — 마찰 없음\n난이도\? — 어렵게/);
    assert.deepEqual(errors,[]);
    console.log(engine+' 통과');
  }finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exit(1);});
