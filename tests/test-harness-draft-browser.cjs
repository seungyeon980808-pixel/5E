// 문항 작성 전후의 경계만 시험한다. 실제 모델의 내용 평가는 별도로 수행한다.
const assert=require('node:assert/strict');
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright');
async function check(engine){
  const browser=await pw[engine].launch();
  try{
    const page=await browser.newPage();
    const url=new URL(process.env.PREVIEW_URL||'http://127.0.0.1:62759/');
    url.searchParams.set('harness','1');
    await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort());
    await page.addInitScript(()=>{
      if(window!==top)return;
      window.sent=[];
      addEventListener('message',e=>{
        const {action,channel,requestId,packet}=e.data||{};
        if(channel!=='5e-harness'||!['author','turn','evidence','figure'].includes(action))return;
        e.stopImmediatePropagation();
        const reply=p=>e.source.postMessage({action:action+'-ready',channel,requestId,...p},location.origin);
        if(action!=='author')return reply({error:'검사용 연결'});
        const no=Number(packet.question.number),kind=packet.kind;
        window.sent.push({no,kind,text:packet.text});
        const draft={passage:'질량이 2 kg인 물체에 4 N의 알짜힘이 작용한다.',ask:'가속도의 크기는?',
          choices:['1','2','3','4','5'].map(n=>n+' m/s²'),answer:2,points:9,explanation:'4 N을 2 kg으로 나누면 2 m/s²이므로 정답은 ②이다.'};
        if(no===1)draft.explanation='정답은 ④이다.';
        if(no===2)draft.passage='표는 물체의 운동 조건이다.\n질량(kg) | 알짜힘(N)\n2 | 4';
        if(no===3)draft.choices[4]=draft.choices[1];
        if(no===4)draft.explanation='계산하면 정답은 ③이다.';
        if(no===5)e.source.__harness.work.plan.find(r=>r.no===no).twist='교사가 변경한 의도';
        let proposal=kind==='draft'?{draft}:no===4?{changes:[{path:'explanation',value:'알짜힘을 질량으로 나누면 정답은 ②이다.'}]}:null;
        if(no===7&&kind==='chat')proposal={changes:[{path:'ask',value:'일부 교정'},{path:'block',id:'없는 칸',value:'실패'}]};
        const figures=no===8?[{slot:'그림',kind:'image',description:kind==='draft'?'힘과 가속도':'힘만 표시'}]:[];
        reply({result:{response:{reply:'초안',proposal,figures}}});
      },true);
    });
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.work);
    const result=await page.frameLocator('#harness-workspace iframe').locator('#work').evaluate(async()=>{
      const h=window.__harness,w=h.work,X=h.X;
      const {buildExamsetFile,parseExamsetFile}=await import('./model/file.js');
      const {currentEvidence,contentKey,scopeKey}=await import('./model/quality.js');
      X.setMeta(w,'subject','물리학');X.setMeta(w,'range','뉴턴의 운동 법칙');
      X.setPlanRows(w,[1,2,3,4,5,6,7,8,9,10].map(no=>({no,unit:'등가속도 운동',points:[7,8].includes(no)?3:2,form:'single',twist:[2,9].includes(no)?'표로 조건 제시':'',
        ...([2,10].includes(no)?{physicsBrief:'그림 대신 표만 사용해. '+(no===2?'질량과 알짜힘을 제시해 줘.':'속도와 시간을 비교해 줘.')}:{ }),
        standards:no===4?['kr-2022:[12물리02-06]']:['[12물리01-02]'],standardRefs:no===4?[]:['kr-2022:[12물리01-02]'],figure:no===6?'code':no===8?'new':'none'})));
      h.showView('work');h.render();
      await Promise.all([h.draftAll(),h.draftAll()]);
      const saved=await parseExamsetFile(await buildExamsetFile(w));
      const q=w.questions[0];
      w.checks.push({qid:q.id,version:'v0.1',scope:scopeKey(w,q),contentHash:contentKey(q),verdict:'pass',
        runs:['A','B'].map(model=>({model,answer:q.answer+1,physics:'미확인',note:'검토'}))});
      document.querySelector('#seg [data-tab="review"]').click();
      h.render();
      const warning=document.querySelector('#t-review')?.textContent;
      document.querySelector('#seg [data-tab="sheet"]').click();
      h.render();
      const pin=!!document.querySelector('.pin[title*="물리 검토 필요"]');
      return {warning,pin,sent:parent.sent,filled:saved.plan.filter(r=>r.qid).map(r=>r.no),
        questions:X.orderedQuestions(saved).map(q=>({no:q.number,points:q.points,blocks:q.blocks.map(b=>b.kind),
          explanation:q.explanation,parts:q.explanationParts.map(p=>p.text),standard:q.standardCode,
          specs:q.figureSpecs,refs:currentEvidence(q).map(e=>e.source.ref)}))};
    });
    assert.match(result.warning,/물리 검토 필요/);
    assert.equal(result.pin,true);
    assert.deepEqual(result.filled,[2,4,8],JSON.stringify(result.questions));
    const [table,polished,visual]=result.questions;
    assert.equal(visual.specs[0].description,'힘만 표시');
    assert.ok(result.sent.some(r=>r.no===8&&r.kind==='chat'&&r.text.includes('힘과 가속도')));
    assert.equal(result.sent.filter(r=>r.no===2&&r.kind==='chat').length,0);
    assert.ok(table.blocks.includes('table'));
    assert.equal(table.points,2);
    assert.equal(table.standard,'[12물리01-02]');
    assert.ok(table.refs.includes('kr-2022:[12물리01-02]'));
    assert.match(polished.explanation,/②/);
    assert.doesNotMatch(polished.parts.join(''),/③/);
    assert.match(polished.parts.join(''),/②/);
    const drafts=n=>result.sent.filter(r=>r.no===n&&r.kind==='draft');
    assert.match(drafts(2)[0].text,/그림 대신 표만 사용해. 질량과 알짜힘/);
    assert.match(drafts(10)[1].text,/요청한 표/);
    assert.match(drafts(4)[0].text,/에너지와 신호 전달 기술/);
    assert.ok(polished.refs.includes('kr-2022:[12물리02-06]'));
    assert.equal(drafts(2).length,1);assert.equal(drafts(5).length,1);
    assert.match(drafts(2)[0].text,/뉴턴 운동 법칙으로 등가속도 운동을 설명/);
    assert.doesNotMatch(drafts(2)[0].text,/그림 칸 명세/);
    assert.equal(drafts(7).length,2);assert.match(drafts(7)[1].text,/교정 오류/);
    assert.equal(drafts(9).length,2);assert.match(drafts(9)[1].text,/자료표가 없음/);
    assert.equal(drafts(1).length,2);assert.match(drafts(1)[1].text,/이전 초안의 오류/);
    console.log(engine,'설계표·작성·교정·근거·저장·중복 방지 통과');
  }finally{await browser.close();}
}
(async()=>{for(const engine of process.env.BROWSER_ENGINE?[process.env.BROWSER_ENGINE]:['chromium','webkit'])await check(engine);})().catch(e=>{console.error(e);process.exitCode=1;});
