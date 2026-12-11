// 문항이 많이 쌓여도(150개, 그림 포함) 문항 카드 입력이 버벅이지 않는다: 키 입력 → 화면 반영 p95 100ms 이하, 글자 유실 없음.
// 예전에는 한 글자마다 전체 문항 검사 두 번(그림 data URL 정규식)·전체 데이터 복사·완성 문항 직렬화를 해서 p50 170ms였다.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
const {timingCheck}=require('./helpers/performance-reference.cjs');
require('./helpers/exam-library-images.cjs').skipSuiteWithoutExamImages(['b1_2007_11_05.png']);
const png='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../assets/exam-library/images/b1_2007_11_05.png')).toString('base64');
const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return Math.round(s[Math.min(s.length-1,Math.floor(s.length*p))]);};
for(const [name,engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)) test(`${name}: card typing stays responsive with 150 questions`,async t=>{
 const {questionFromShape}=await import('../assets/exampool/sheet/templates.js');
 const questions=[];for(let i=0;i<150;i++){const q=questionFromShape({form:['combo','single','pair','talk','essay'][i%5],struct:['two','big','small','experiment'][i%4]},String(i+1));
  q.ask='발문 '+i;if(i%3===0)q.workflow='complete';q.blocks.filter(b=>b.kind==='figure').forEach(b=>b.figure={name:'f.png',data:png,width:600,height:300});questions.push(q);}
 await h.withServer(async origin=>{
  const browser=await engine.launch();t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
  await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
  await page.locator('.app-switch-image [data-app-switch="exam"]').evaluate(b=>b.click());const sheet=await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
  await sheet.waitForSelector('.side [data-pool="drafting"]');await sheet.waitForFunction(()=>document.querySelector('#status').textContent!=='준비 중');
  await sheet.setInputFiles('#excel-file',{name:'many.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'5e-question-sheet-v2',questions,documents:[]}))});
  await sheet.waitForSelector('#import-dialog[open]');await sheet.check('input[name="import-mode"][value="update"]');await sheet.click('#apply-import');// 같은 ID로 들여온다
  // 완성 문항 하나를 고른다(고치면 검토 중으로 돌아가는 계산도 함께 지난다). 11-15: 카드 위 번호 탭은 없어져, 목록에 보이는 완성 문항(i%3===0)의 카드를 바로 연다.
  const completeIds=questions.filter(q=>q.workflow==='complete').map(q=>q.id);
  await sheet.evaluate(()=>{if(document.querySelector('.shell-body.nav-off'))document.querySelector('#toggle-nav')?.click();});await sheet.evaluate(()=>document.querySelector('.side [data-pool="done"]')?.click()); // 완성 문항은 「완료」 목록에 있다
  await sheet.waitForFunction(ids=>[...document.querySelectorAll('[data-open-card]')].some(el=>ids.includes(el.dataset.openCard)&&el.getClientRects().length),completeIds);
  const openedId=await sheet.evaluate(ids=>{const n=[...document.querySelectorAll('[data-open-card]')].find(el=>ids.includes(el.dataset.openCard)&&el.getClientRects().length);if(!n)return null;const id=n.dataset.openCard;n.click();return id;},completeIds);
  assert.ok(openedId,'a complete question card is listed');const target=questions.find(q=>q.id===openedId);
  await sheet.waitForSelector('#card-view:not([hidden]) #cv-ask + .eq-ce');await sheet.waitForFunction(v=>document.querySelector('#cv-ask')?.value===v,target.ask);await sheet.waitForFunction(()=>document.querySelector('#native-editor')?.dataset.ready==='true',null,{timeout:90000});await sheet.waitForTimeout(1000);
  await sheet.evaluate(()=>{window.__lat=[];document.addEventListener('beforeinput',e=>{const t0=e.timeStamp;requestAnimationFrame(()=>requestAnimationFrame(()=>window.__lat.push(performance.now()-t0)));},true);});
  const typed=' 이어서 입력하는 문장입니다 가나다라마바사';
  await sheet.click('#cv-ask + .eq-ce');await page.keyboard.press('End');await page.keyboard.type(typed,{delay:30});await sheet.waitForTimeout(1500);
  assert.equal(await sheet.locator('#cv-ask').inputValue(),target.ask+typed,'every typed character lands in the card');
  assert.equal(await sheet.evaluate(()=>document.querySelector('#card-view [data-cvstage][aria-pressed="true"]')?.dataset.cvstage),'review','editing a complete question demotes it');
  const lat=await sheet.evaluate(()=>window.__lat);assert.ok(lat.length>=typed.length,'every keystroke was measured');
  timingCheck(pct(lat,.95)<=100,`${name}: card typing p95 ${pct(lat,.95)}ms (p50 ${pct(lat,.5)}ms) with 150 questions`);
  console.log(`${name}: card typing with 150 questions p50 ${pct(lat,.5)}ms p95 ${pct(lat,.95)}ms max ${pct(lat,1)}ms`);
  // 카드 화면에서 전체 다시 그리기(단계 단추)를 해도 숨은 엑셀식 시트(150문항 줄)는 다시 그리지 않는다 — 시트를 열 때 그린다.
  await sheet.evaluate(()=>{window.__rowsWrites=0;const rows=document.querySelector('#rows'),d=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');Object.defineProperty(rows,'innerHTML',{set(v){window.__rowsWrites++;d.set.call(this,v);},get(){return d.get.call(this);}});});
  const stageMs=[];for(const k of ['draft','review','complete','review']){stageMs.push(await sheet.evaluate(k=>new Promise(r=>{const t0=performance.now();document.querySelector(`#card-view [data-cvstage="${k}"]`).click();requestAnimationFrame(()=>requestAnimationFrame(()=>r(performance.now()-t0)));}),k));}
  assert.equal(await sheet.evaluate(()=>window.__rowsWrites),0,'full card renders leave the hidden sheet rows alone');
  timingCheck(pct(stageMs,1)<=100,`${name}: stage button full render ${pct(stageMs,1)}ms with 150 questions`);
  console.log(`${name}: stage button full render max ${pct(stageMs,1)}ms`);
  // 되돌리기 기록(최대 10벌)은 구조만 복사하고 그림 문자열은 함께 쓴다: 칸을 바꿔 가며 고쳐도 힙이 크게 늘지 않는다(예전 +185MB).
  if(name==='chromium'){const cdp=await page.context().newCDPSession(page);const heap=async()=>{await cdp.send('HeapProfiler.collectGarbage');await cdp.send('HeapProfiler.collectGarbage');return (await cdp.send('Runtime.getHeapUsage')).usedSize/1048576;};
    // 출제의도는 아래 「문항 정보」 단추를 눌러야 보인다(10-27 카드 정리).
    if(!await sheet.locator('#cv-intent').isVisible())await sheet.click('#card-view [data-cvmore="intent"]');
    const before=await heap();for(let i=0;i<12;i++){{const sel=['#cv-ask','#cv-intent','#cv-passage'][i%3];if(await sheet.locator(sel).isVisible())await sheet.click(sel);else await sheet.click(sel+' + .eq-ce');/* 수식 칸은 글자 칸을 숨기고 옆 .eq-ce로 입력 */}await page.keyboard.type('가',{delay:10});}await sheet.waitForTimeout(800);
    const grown=(await heap())-before;console.log(`${name}: heap after 12 field edits +${grown.toFixed(1)}MB`);assert.ok(grown<60,`undo history keeps heap growth small (${grown.toFixed(1)}MB)`);}
  assert.deepEqual(errors,[]);
 });
});
