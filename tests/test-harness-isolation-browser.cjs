// 별도 출처의 가상 시험지와 가짜 본창만 사용한다. 실제 AI·사용자 자료에 접근하지 않는다.
const { waitForCondition } = require('./helpers/wait-for-condition.cjs');
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function check(name) {
  const browser = await playwright[name].launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const origin = new URL(process.env.PREVIEW_URL || 'http://127.0.0.1:62759/').origin;
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url === origin + '/isolation') return route.fulfill({ contentType: 'text/html', body: '<iframe width="1250" height="690"></iframe>' });
      return new URL(url).origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin + '/isolation');
    await page.evaluate(async () => {
      const X = await import('/assets/harness/model/examset.js');
      const frame = document.querySelector('iframe');
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('5e-harness', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const tx = db.transaction('files', 'readwrite'), store = tx.objectStore('files');
      const list = Array.from({ length: 30 }, (_, i) => {
        const id = 'p' + i, w = X.newExamset({ title: id });
        w.projectId = id;
        w.chat.push({ role: 'me', text: id });
        w.ui = { permission: 'direct', agentThread: { threadId: id }, 'agentThread:chat': { threadId: id } };
        X.addQuestion(w);
        w.questions[0].ask = '처음 발문';
        store.put(w, 'work:' + id);
        return { id, title: id, stage: 'design', at: new Date().toISOString() };
      });
      store.put(list, 'list');
      store.put('p0', 'last');
      await new Promise(resolve => { tx.oncomplete = resolve; });
      window.get = key => new Promise(resolve => {
        const r = db.transaction('files').objectStore('files').get(key);
        r.onsuccess = () => resolve(r.result);
      });
      window.starts = [];
      window.replies = [];
      const emit = msg => frame.contentWindow.postMessage({ channel: '5e-harness', ...msg }, location.origin);
      window.eventFor = (i, event) => emit({ action: 'agent-event',
        event: { conversation: starts[i].conversation, turnId: 't' + i, ...event } });
      window.finish = i => {
        eventFor(i, {kind:'delta', text:'응답' + i});
        eventFor(i, {kind:'done', status:'completed', ms:10});
      };
      addEventListener('message', ({data}) => {
        if (data?.action === 'ready') emit({action:'theme',theme:'light',providerLabel:'Codex',connected:{codex:true,image:true,defaults:['codex','codex']}});
        if (data?.action !== 'agent') return;
        const {requestId, payload} = data;
        if (payload.action === 'start') starts.push(payload);
        if (payload.action === 'tool-reply') replies.push(payload);
        emit({action:'agent-ready', requestId, result:{
          turnId:'t' + (starts.length - 1), threadId:payload.conversation, toolsKey:'test'
        }});
      });
      frame.src = '/assets/harness/index.html';
    });
    await page.waitForFunction(() => document.querySelector('iframe').contentWindow.__harness?.work);
    const f = page.frames()[1];
    // 복제 중 목록 쓰기만 실패시켜 실제 IndexedDB가 원본과 목록을 함께 되돌리는지 확인한다.
    const rollback = await f.evaluate(async () => {
      const {createProjectStore} = await import('/assets/harness/project-store.js');
      const repo = createProjectStore({note() {}});
      const prototype = IDBObjectStore.prototype, put = prototype.put;
      let key, message;
      prototype.put = function(value, name) {
        if (this.name === 'files' && String(name).startsWith('work:') && value.meta?.title === 'p28 사본') key = name;
        if (key && name === 'list' && value.some(row => 'work:' + row.id === key)) throw Error('목록 쓰기 중단');
        return put.apply(this, arguments);
      };
      try { await repo.duplicate('p28'); }
      catch (error) { message = error.message; }
      finally { prototype.put = put; }
      return {message, tried:!!key, orphan:!!(key && await repo.get(key)), listed:(await repo.get('list')).length};
    });
    assert.deepEqual(rollback, {message:'목록 쓰기 중단',tried:true,orphan:false,listed:30});
    const select = async id => {
      await f.evaluate(id => document.querySelector('[data-open="' + id + '"]').click(), id);
      await f.waitForFunction(id => __harness.work.projectId === id, id);
    };
    const get = key => page.evaluate(key => get(key), key);
    const start = async (i,text) => {
      await f.evaluate(text => { void __harness.send(text); },text);
      await page.waitForFunction(i => starts.length > i,i);
    };
    const tool = async (i, tool, args) => {
      const count = await page.evaluate(([i,tool,args]) => {
        eventFor(i, {kind:'tool', tool, arguments:args, callId:'c'+i});
        return replies.length;
      },[i,tool,args]);
      await page.waitForFunction(n => replies.length > n, count);
      return page.evaluate(() => replies.at(-1));
    };
    const issues = [];
    const expect = (ok, msg) => { if (!ok) issues.push(msg); };
    await f.evaluate(async () => {
      const el = document.createElement('span');
      el.dataset.cell = __harness.work.questions[0].id + '|ask';
      document.body.append(el);
      await __harness.startEdit(el);
      el.querySelector('.eq-ce').textContent = '고친 발문';
      await __harness.finishEdit();
      document.querySelector('[data-open="p1"]').click();
    });
    await f.waitForFunction(() => __harness.work.projectId === 'p1');
    assert.equal((await get('work:p0')).questions[0].ask,'고친 발문');
    await select('p0');
    expect(await f.evaluate(() => __harness.work.questions[0].ask === '고친 발문'), '빠른 전환에서 발문 누락');

    await select('p1');
    await start(0, '시험지 정보 확인');
    await select('p2');
    const read = await tool(0, 'read_exam', {});
    assert.equal(read.result.title, 'p1', '도구가 요청을 시작한 시험지를 읽는다');
    await tool(0, 'set_info', {values:{subject:'물리학'},by:'ai'});
    await page.evaluate(() => finish(0));
    await f.waitForFunction(() => !__harness.busy);
    expect(await f.evaluate(() => !__harness.work.chat.some(m => m.text === '응답0')), '늦은 응답이 다른 화면에 표시됨');
    await select('p1');
    await f.waitForFunction(() => !__harness.busy);
    expect(await f.evaluate(() => __harness.work.chat.at(-1).text === '응답0'), '답변이 원래 대화에 없음');
    await select('p2');
    expect(await f.evaluate(() => !__harness.work.chat.some(m => m.text === '응답0')), '답변 혼입');
    assert.equal((await get('work:p1')).meta.subject.value,'물리학');
    assert.equal((await get('work:p1')).chat.at(-1).text,'응답0');
    assert.equal((await get('work:p2')).meta.subject.value,null);

    await start(1,'자료 확인');
    await page.evaluate(() => finish(1));
    await f.waitForFunction(() => !__harness.busy);
    await f.evaluate(() => {
      const file = new File(['교과서'], '가.txt');
      Object.defineProperty(file, 'webkitRelativePath', { value:'자료/가.txt' });
      file.text = () => new Promise(resolve => { window.releaseFile = () => resolve('자료 본문'); });
      const input = document.querySelector('#fFolder');
      Object.defineProperty(input, 'files', {value:[file]});
      window.reading = input.onchange();
    });
    await select('p3');
    await f.evaluate(() => { releaseFile(); return reading; });
    expect((await get('folder:p2'))?.[0]?.pages[0] === '자료 본문' && !(await get('folder:p3')), '폴더 색인 혼입');
    await select('p2');
    await start(2,'자료 다시 확인');
    expect(await page.evaluate(() => starts[2].tools.some(t => t.name === 'find_material')), '폴더 검색 도구 누락');
    const hit = await tool(2,'find_material',{query:'자료 본문'});
    assert.equal(hit.result.results[0].quote,'자료 본문');
    await page.evaluate(() => finish(2));
    await f.waitForFunction(() => !__harness.busy);

    await select('p4');
    await start(3, '1번 발문을 고쳐 줘');
    const change = await tool(3, 'change_question', { no:1,summary:'발문 변경',
      changes:[{path:'ask',before:'처음 발문',value:'다음 중 옳은 것은?'}] });
    assert.ok(change.result.applied, JSON.stringify(change.result));
    await page.evaluate(() => finish(3));
    await f.waitForFunction(() => !__harness.busy);
    expect(await f.evaluate(() => {
      const h = __harness, w = h.work;
      const id = h.X.addComment(w,{qid:w.questions[0].id,text:'교사 의견'});
      const undone = h.undoAgentTurn(w.chat.at(-1).undo.id);
      return undone && w.questions[0].ask === '처음 발문' && w.comments.some(c => c.id === id);
    }), '되돌리기에서 교사 코멘트 삭제');

    await f.evaluate(() => {
      document.querySelector('[data-xid="p29"] .xmore').click();
      document.querySelector('#sideMenu [data-sm="dup"]').click();
    });
    await f.waitForFunction(() => document.querySelector('#toast').textContent.includes('복제했어요'));
    const copy = (await get('list')).find(r => r.title === 'p29 사본');
    expect(!!copy,'30번째 복제본이 목록에서 누락');
    assert.ok((await get('list')).some(r => r.id === 'p29'), '복제 후 원본도 목록에 유지');
    const saved = await get('work:' + copy.id);
    expect(!Object.keys(saved.ui).some(k => k.startsWith('agentThread')), '원본 AI 식별자 복사');
    assert.equal((await get('work:p29')).ui.agentThread.threadId, 'p29');

    await select('p4');
    await f.evaluate(() => {
      document.querySelector('[data-xid="p4"] .xmore').click();
      document.querySelector('#sideMenu [data-sm="rename"]').click();
      const field = document.querySelector('.xren');
      field.value = '새 이름';
      field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      document.querySelector('[data-go="new"]').click();
    });
    await f.waitForFunction(() => __harness.work.projectId !== 'p4');
    await waitForCondition(page, async () => (await get('work:p4')).meta.title === '새 이름');
    assert.ok((await get('work:p4')).comments.some(c => c.text === '교사 의견'));
    // 대기 중인 말은 다른 시험지로 전환한 뒤에도 처음 시험지의 문항으로 간다.
    await select('p5');
    await f.evaluate(() => {
      localStorage.setItem('5e.harness.busyInput','queue');
      __harness.openSub(__harness.work.questions[0].id);
    });
    await start(4, '첫 문항 질문');
    await f.evaluate(() => __harness.send('같은 문항 다음 질문'));
    await select('p6');
    await f.evaluate(() => { document.querySelector('#input').value='다른 대화의 초안'; });
    await page.evaluate(() => finish(4));
    await page.waitForFunction(() => starts.length === 6);
    assert.deepEqual(await page.evaluate(() => [starts[5].conversation,starts[5].text]),['exam:p5','같은 문항 다음 질문']);
    await page.evaluate(() => finish(5));
    await waitForCondition(page, async () => (await get('work:p5')).sessions.some(s => s.thread?.at(-1)?.text === '응답5'));
    assert.equal(await f.locator('#input').inputValue(),'다른 대화의 초안');
    assert.equal(await f.evaluate(() => __harness.work.projectId),'p6');

    // 파일 읽기가 끝나기 전에 고른 대화가 최종 선택이어야 한다.
    await f.evaluate(async () => {
      const {buildExamsetFile} = await import('/assets/harness/model/file.js');
      const bytes = await buildExamsetFile(__harness.X.newExamset({title:'뒤늦은 파일'}));
      window.opening = __harness.openFile({name:'가상.5e',arrayBuffer:()=>new Promise(resolve=>{
        window.releaseOpen=()=>resolve(bytes);
      })});
    });
    await select('p7');
    await f.evaluate(() => { releaseOpen(); return opening; });
    assert.equal(await f.evaluate(() => __harness.work.projectId),'p7');
    // 첫 자동 저장만 실패시킨다. 삭제 → 되돌리기 → 새로 열기 뒤 디스크의 값까지 확인한다.
    await f.evaluate(()=>{
      const proto=IDBObjectStore.prototype, put=proto.put;
      proto.put=function(value,key){
        if(this.name==='files' && key==='work:p7' && value.meta.title==='복구할 이름'){
          proto.put=put;
          window.__saveFailed=true;
          throw new DOMException('가상 저장 실패','QuotaExceededError');
        }
        return put.apply(this,arguments);
      };
    });
    const more=f.locator('[data-xid="p7"] .xmore');
    await f.locator('[data-open="p7"]').hover();
    await more.click();
    await f.locator('#sideMenu [data-sm="rename"]').click();
    await f.locator('.xren').fill('복구할 이름');
    await f.locator('.xren').press('Enter');
    await f.locator('[data-open="p7"]').filter({hasText:'복구할 이름'}).hover();
    await more.click();
    const del=f.locator('#sideMenu [data-sm="del"]');
    await del.click();
    await del.click();
    await f.locator('#toast .tact').waitFor();
    assert.equal(await f.evaluate(()=>window.__saveFailed),true);
    assert.ok(!(await get('list')).some(row=>row.id==='p7'));
    assert.notEqual(await get('last'),'p7');
    await f.locator('#toast .tact').click();
    await f.locator('[data-open="p7"]').filter({hasText:'복구할 이름'}).waitFor();
    assert.equal((await get('work:p7')).meta.title,'복구할 이름');
    assert.ok(!(await get('trash')).some(item=>item.row.id==='p7'));
    await f.goto(origin+'/assets/harness/index.html',{waitUntil:'domcontentloaded'});
    await f.waitForFunction(()=>window.__harness?.work);
    await f.locator('[data-open="p7"]').click();
    await f.waitForFunction(()=>window.__harness?.work?.projectId==='p7');
    assert.equal(await f.evaluate(()=>__harness.work.meta.title),'복구할 이름');
    assert.equal(await f.evaluate(()=>__harness.work.questions[0].ask),'처음 발문');
    // 같은 저장소를 연 두 번째 창에서 발문을 고친 다음 첫 창에서 이름만 변경한다.
    await page.evaluate(() => {
      const peer = document.createElement('iframe');
      peer.name = 'peer';
      peer.src = '/assets/harness/index.html';
      document.body.append(peer);
    });
    await page.waitForFunction(() => frames.peer?.__harness?.work?.projectId === 'p7');
    const peer = page.frame({name:'peer'});
    await peer.evaluate(async () => {
      const el = document.createElement('span');
      el.dataset.cell = __harness.work.questions[0].id + '|ask';
      document.body.append(el);
      await __harness.startEdit(el);
      el.querySelector('.eq-ce').textContent = '두 번째 창의 발문';
      await __harness.finishEdit();
    });
    await waitForCondition(page, async () => (await get('work:p7')).questions[0].ask === '두 번째 창의 발문');
    for (const title of ['현재 대화 새 이름', '다른 대화 새 이름']) {
      if (title === '다른 대화 새 이름') await select('p6');
      await f.locator('[data-open="p7"]').hover();
      await more.click();
      await f.locator('#sideMenu [data-sm="rename"]').click();
      await f.locator('.xren').fill(title);
      await f.locator('.xren').press('Enter');
      await waitForCondition(page, async title => (await get('work:p7')).meta.title === title, title);
      assert.equal((await get('work:p7')).questions[0].ask, '두 번째 창의 발문');
    }
    await select('p7');
    assert.equal(await f.evaluate(() => __harness.work.questions[0].ask), '두 번째 창의 발문');
    // 다른 창에서 잠근 발문은 먼저 보호하고, 잠금을 푼 뒤 같은 코멘트의 제안 하나만 승인한다.
    await f.evaluate(() => {
      const h=__harness,w=h.work,X=h.X,q=w.questions[0];
      X.commitVersion(w,{summary:'수정 전'});
      const cid=X.addComment(w,{qid:q.id,text:'발문과 배점'});
      const add=(path,value)=>X.addProposal(w,{qid:q.id,comments:[cid],summary:path,changes:[{path,value}]});
      window.testEdit={cid,old:q.ask,points:q.points,pid:add('ask','승인한 발문'),other:add('points',9),label:w.head};
      document.querySelector('#seg [data-tab="sheet"]').click();h.render();
      document.querySelector('[data-acc="'+testEdit.pid+'"]').click();
    });
    assert.deepEqual(await f.evaluate(()=>{
      const w=__harness.work;
      return [w.questions[0].ask===testEdit.old,w.proposals.find(p=>p.id===testEdit.pid).state];
    }),[true,'current']);
    await f.evaluate(()=>{
      const h=__harness;
      h.X.unlockCell(h.work.questions[0],'ask');h.render();
      document.querySelector('[data-acc="'+testEdit.pid+'"]').click();
    });
    await f.waitForFunction(()=>!__harness.busy);
    assert.deepEqual(await f.evaluate(()=>{
      const w=__harness.work,t=testEdit;
      return [w.questions[0].ask,w.questions[0].points===t.points,w.proposals.find(p=>p.id===t.other).state,
        w.comments.find(c=>c.id===t.cid).status,w.pendingApplied.proposals.length];
    }),['승인한 발문',true,'current','talk',1]);
    await f.evaluate(()=>{
      document.querySelector('#verBtn').click();
      document.querySelector('[data-restore="'+testEdit.label+'"]').click();
    });
    assert.deepEqual(await f.evaluate(()=>{
      const w=__harness.work;
      return [w.questions[0].ask===testEdit.old,w.pendingEdits.length,w.pendingApplied,w.proposals.find(p=>p.id===testEdit.pid).state];
    }),[true,0,null,'current']);
    // 보내지 않은 입력은 문항을 옮겼다가 돌아와도 자기 칸에만 남는다.
    assert.deepEqual(await f.evaluate(()=>{
      const h=__harness,input=document.querySelector('#input'),qid=h.work.questions[0].id;
      h.closeSub();input.value='시험지 초안';h.openSub(qid);
      const first=input.value;input.value='문항 초안';h.closeSub();
      const main=input.value;h.openSub(qid);const question=input.value;
      input.value='';h.closeSub();input.value='';
      return [first,main,question];
    }),['','시험지 초안','문항 초안']);
    // 대기열의 첫 대상이 삭제되어도 그 뒤의 시험지 질문은 한 번만 보낸다.
    const count=await page.evaluate(()=>starts.length);
    await f.evaluate(()=>{localStorage.setItem('5e.harness.busyInput','queue');__harness.closeSub();__harness.setPermission('ask');});
    await start(count,'시험지 확인');
    const mode=await f.evaluate(async()=>{
      const h=__harness,w=h.work;
      h.setPermission('manual');
      const id=w.questions[0].id;
      h.openSub(id);await h.send('삭제할 문항 질문');h.closeSub();
      await h.send('다음 시험지 질문');
      w.questions=[];w.items=[];
      return w.ui.askSteps;
    });
    assert.equal(mode,false);
    await page.evaluate(i=>finish(i),count);
    await page.waitForFunction(i=>starts.length>=i+2,count);
    assert.deepEqual(await page.evaluate(i=>starts.slice(i).map(x=>x.text),count),['시험지 확인','다음 시험지 질문']);
    await page.evaluate(i=>finish(i+1),count);
    await f.waitForFunction(()=>!__harness.busy);
    assert.equal(await f.evaluate(()=>{__harness.setPermission('manual');return __harness.work.ui.askSteps;}),true);
    assert.deepEqual([...errors, ...issues], []);
    console.log('PASS', name, '하네스 대화별 저장·도구·근거·되돌리기·복제');
  } finally { await browser.close(); }
}

(async () => {
  for (const name of ['chromium','webkit'].filter(n => !process.env.BROWSER_ENGINE || process.env.BROWSER_ENGINE === n)) await check(name);
})().catch(e => { console.error(e); process.exitCode = 1; });
