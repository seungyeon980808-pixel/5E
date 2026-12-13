// 11-14(시안 clipboard-hub-1114 v4) → 1.7.3(시안4 1~2장): 5E 클립보드 흐름 — 머리줄 단추·⌥V로 여는 띠, ⌘C·⌘X·⌘V, 크게 보기, 넣기(캔버스·문항 카드·5E_hwp 커서 자리), Esc.
// 검사 브라우저는 맥 클립보드에 쓰지 않는다(navigator.clipboard.write를 흉내 — noOSWrite).
const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const h=require('./helpers/rhwp-exam.cjs');
const MOD=process.platform==='darwin'?'Meta':'Control';
const noOSWrite=page=>page.addInitScript(()=>{const c=navigator.clipboard;if(c)c.write=async items=>{for(const it of items)for(const t of it.types)await it.getType(t);};});
test('5E clipboard: copy/cut/paste, open, big view, insert into image·exam card·hwp',{timeout:600000},async t=>{
  const {questionFromShape}=await import('../assets/exampool/sheet/templates.js');
  const q=questionFromShape({form:'single',struct:'two'},'1');q.ask='다음 그림에 대한 설명으로 옳은 것은?';q.choices.forEach((c,k)=>c.text=`선지 ${k+1}`);
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));await noOSWrite(page);
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    // waitForFunction은 async 조건의 Promise를 참으로 보고 바로 끝난다(11-29) — 저장소를 읽는 조건은 직접 되풀이해 기다린다.
    const until=async f=>{for(let i=0;i<300;i++){if(await page.evaluate(f))return;await page.waitForTimeout(50);}throw new Error('clipboard store wait timed out');};
    const list=f=>(f||page).evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return (await m.clipList()).map(i=>({name:i.name,kind:i.kind,source:i.source,moving:i.moving,objects:!!i.objects}));});
    const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=180;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,300,180);x.strokeStyle='#123';x.lineWidth=5;x.strokeRect(20,20,260,140);return c.toDataURL('image/png');});
    // 옛 서랍 단추는 없고 「작업 도구 › 클립보드」가 있다.
    assert.equal(await page.locator('#drawer-btn').count(),0,'top bar drawer button removed');
    // 1.8.0 개편(태그 5·8·9): Pro image는 왼쪽 도구 칸(「작업 도구」 칸 포함)과 머리줄 클립보드 「9+」 단추를 뺐다 — 클립보드는 옆줄·⌥V, 담기는 속성 칸 아래 「클립보드에 담기」.
    assert.equal(await page.locator('#advanced-section').count(),0);
    assert.equal(await page.locator('#clipboard-open').count(),0,'왼쪽 작업 도구에는 클립보드 줄이 없다(⌥V로 연다)');
    assert.equal(await page.locator('#image-clip-put').isVisible(),true,'속성 칸 아래 「클립보드에 담기」');
    // 옛 서랍에 담긴 것(출처 없음)도 그대로 보인다 — 같은 저장소.
    await page.evaluate(async src=>{const d=await new Promise(r=>{const q=indexedDB.open('fivee-drawer',1);q.onupgradeneeded=()=>q.result.createObjectStore('items',{keyPath:'id'});q.onsuccess=()=>r(q.result);});
      await new Promise(r=>{const t=d.transaction('items','readwrite');t.objectStore('items').put({id:'old1',src,name:'옛 서랍 그림',w:300,h:180,at:Date.now()-60000});t.oncomplete=r;});},png);
    assert.deepEqual((await list()).map(i=>[i.name,i.source]),[['옛 서랍 그림','옛 서랍']]);
    // ⌘C: 사각형을 그리고 복사하면 객체 원본과 함께 들어간다. ⌘X는 옮기는 중, ⌘V로 붙이면 빠진다.
    await page.evaluate(()=>document.querySelector('#tool-list [data-tool="RECT"]').click());/* 도구 줄이 대신 누르는 진짜 단추 */await page.mouse.move(600,350);await page.mouse.down();await page.mouse.move(760,470,{steps:6});await page.mouse.up();
    await page.evaluate(()=>document.querySelector('#tool-list [data-tool="V"]').click());await page.mouse.click(600,350);
    await page.keyboard.press(MOD+'+KeyC');await until(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return (await m.clipList()).length===2;});
    { const all=await list(); assert.deepEqual(all.find(i=>i.source==='5E_image'),{name:'사각형',kind:'obj',source:'5E_image',moving:false,objects:true},JSON.stringify(all)); }
    await page.keyboard.press(MOD+'+KeyX');await until(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return (await m.clipList()).some(i=>i.moving);});
    await page.keyboard.press(MOD+'+KeyV');await until(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return !(await m.clipList()).some(i=>i.moving);});
    // 1.7.3: ⌥V. ⇧⌘V는 없앴다. 1.8.0 개편(태그 8): 머리줄 클립보드 단추(개수 배지)는 뺐다.
    assert.equal(await page.locator('.app-shell-header [data-clip-hbtn]').count(),0);
    await page.mouse.click(900,600);await page.keyboard.press(MOD+'+Shift+KeyV');await page.waitForTimeout(300);assert.equal(await page.locator('.cbs.show').count(),0,'⇧⌘V no longer opens');
    // 글 입력칸에 커서가 있어도 ⌥V로 열린다(11-14: AI 그래프 창은 열자마자 입력칸에 커서가 있어 안 열렸다). ⌥V 한 번 더 = 닫기.
    await page.evaluate(()=>{const i=document.createElement('input');i.id='clip-probe';i.style.cssText='position:fixed;left:300px;top:300px;z-index:5';document.body.append(i);i.focus();});
    await page.keyboard.press('Alt+KeyV');await page.waitForSelector('.cbs.show');assert.equal(await page.inputValue('#clip-probe'),'','⌥V does not type');
    // 12-01: ⌥V 한 번 = 띠, 한 번 더 = 크게 보기, 한 번 더 = 닫기.
    await page.keyboard.press('Alt+KeyV');await page.waitForSelector('.cbs.show.big');
    await page.keyboard.press('Alt+KeyV');await page.waitForFunction(()=>!document.querySelector('.cbs').classList.contains('show'));
    await page.evaluate(()=>document.getElementById('clip-probe').remove());
    // 옆줄 「clipboard」(하네스 옆줄과 같은 5e:clipboard-toggle) → 띠 → 「크게」 = 크게 보기(누르면 하나, ⌘누르면 더하기, ⌘A 모두) → Esc = 닫기. 1.8.0 개편: 머리줄 단추는 뺐다.
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('5e:clipboard-toggle',{detail:{open:true}})));await page.waitForSelector('.cbs.show');
    assert.equal(await page.locator('.cbs.show .cbs-card[aria-selected="true"]').count(),0,'opens with nothing selected');
    await page.click('[data-cbs="big"]');await page.waitForSelector('.cbs.show.big');
    await page.locator('.cbs-card').nth(0).click();await page.locator('.cbs-card').nth(1).click({modifiers:[MOD]});
    assert.equal(await page.locator('.cbs-card[aria-selected="true"]').count(),2);assert.match(await page.locator('.cbs-cnt').textContent(),/^2개 선택/);
    await page.locator('.cbs-card').nth(0).click();assert.equal(await page.locator('.cbs-card[aria-selected="true"]').count(),1);
    await page.keyboard.press(MOD+'+KeyA');assert.equal(await page.locator('.cbs-card[aria-selected="true"]').count(),2);
    // 선택 도구의 복사와 오른쪽 AI 칸은 서로 독립적이다.
    assert.equal(await page.locator('[data-cbs="send"],[data-cbs="ai"]').count(),0);
    assert.ok(await page.locator('.cbs-bar [data-cbs="copy"]').isEnabled());
    await page.locator('[data-lane="image"] [data-lane-add]').click();assert.equal(await page.locator('[data-lane="image"] .th span').count(),2);
    assert.match(await page.locator('[data-lane="image"] [data-lane-go]').textContent(),/AI 이미지로 시작 · 2장/);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.cbs').classList.contains('show'));
    // 넣기(캔버스): 선택 후 「캔버스에 넣기」
    await page.keyboard.press('Alt+KeyV');await page.waitForSelector('.cbs.show');const card=page.locator('.cbs-card[aria-label="옛 서랍 그림"]');
    await card.click();assert.equal((await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim(),'캔버스에 넣기');
    const images=()=>page.evaluate(()=>document.querySelectorAll('#canvas image').length);const n0=await images();
    await page.locator('[data-cbs="put"]').click();await page.waitForFunction(n=>document.querySelectorAll('#canvas image').length>n,n0);
    // 더블클릭으로도 넣는다. 1.7.3(11-30 사용자): 넣어도 띠는 열려 있다 — 이어서 두 번 누르고, ↩로도 넣는다.
    await page.waitForTimeout(300);assert.ok(await page.evaluate(()=>document.querySelector('.cbs').classList.contains('show')),'넣은 뒤에도 띠가 열려 있다');
    const n1=await images();await card.locator('.cbs-im').dblclick();await page.waitForFunction(n=>document.querySelectorAll('#canvas image').length>n,n1);
    await page.waitForTimeout(300);assert.ok(await page.evaluate(()=>document.querySelector('.cbs').classList.contains('show')),'두 번 눌러 넣은 뒤에도 띠가 열려 있다');
    const n2=await images();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');await page.waitForFunction(n=>document.querySelectorAll('#canvas image').length>n,n2);
    // 5E_exam: 클립보드(옆줄·⌥V로 여는 띠), 문항 카드 자료 칸에 넣기
    // 띠가 열린 채 다른 프로그램으로 가면 띠는 닫힌다(앞 화면에 넣지 않게).
    await page.locator('.app-switch-image [data-app-switch="exam"]').evaluate(b=>b.click());await page.waitForFunction(()=>!document.querySelector('.cbs').classList.contains('show'));const sheet=await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
    await sheet.waitForSelector('.pool-nav [data-pool="drafting"]');await sheet.waitForFunction(()=>document.querySelector('#status').textContent!=='준비 중');
    await sheet.setInputFiles('#excel-file',{name:'clip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'5e-question-sheet-v2',questions:[q],documents:[],exams:[]}))});
    await sheet.waitForSelector('#import-dialog[open]');await sheet.click('#apply-import');await sheet.waitForTimeout(1200);
    await sheet.evaluate(()=>document.querySelector('.pool-nav [data-pool="drafting"]').click());await sheet.locator('[data-open-card]').first().click();await sheet.waitForSelector('#card-view [data-pane="card"]');
    // 12-11 개편: exam 목록 줄의 클립보드 단추는 뺐다 — 옆줄 「clipboard」·⌥V(설정 키)로 연다.
    assert.equal(await sheet.locator('.pool-nav [data-nav="drawer"]').count(),0,'exam 목록 줄에 클립보드 단추가 없다');
    const figs=()=>sheet.evaluate(()=>document.querySelectorAll('#card-view .cv-tile img').length);const f0=await figs();
    // 5E_exam의 「클립보드」는 위 문서의 띠를 연다(띠는 하나). 넣는 말은 「이 문항에 넣기」.
    await sheet.evaluate(()=>window.fiveEClipboard.toggle());await page.waitForSelector('.cbs.show');
    const ecard=page.locator('.cbs-card[aria-label="옛 서랍 그림"]');await ecard.click();assert.equal((await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim(),'이 문항에 넣기');
    await page.locator('[data-cbs="put"]').click();await sheet.waitForFunction(n=>document.querySelectorAll('#card-view .cv-tile img').length>n,f0);
    // 1.7.2(81563d21): 상태 줄은 동작 안내를 2.5초 붙들어, 앞서 연 가져오기 창 안내(「불러올 내용을 확인하세요…」)가 잠깐 남을 수 있다.
    // 넣기가 「확인하세요」 안내를 새로 띄우지 않는지는 붙들기가 끝난 뒤(최대 4초) 본다.
    await sheet.waitForFunction(()=>!/확인하세요/.test(document.querySelector('#status').textContent),null,{timeout:4000});
    // 1.7.3(11-30 사용자): 넣어도 띠는 열려 있다(11-14 지적 7 「저절로 닫힘」을 바꿈). ✕로 닫는다.
    assert.ok(await page.evaluate(()=>document.querySelector('.cbs').classList.contains('show')),'문항에 넣은 뒤에도 띠가 열려 있다');
    await page.click('[data-cbs="close"]');await page.waitForFunction(()=>!document.querySelector('.cbs')?.classList.contains('show'));
    // ⌥V는 5E_exam 안(iframe)에서 눌러도 띠를 연다.
    await sheet.locator('body').press('Alt+KeyV');await page.waitForSelector('.cbs.show');await page.click('[data-cbs="close"]');
    // 5E_hwp: 「내용 넣기 › 클립보드」, 한글에 넣기
    await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b=>b.click());
    await page.waitForFunction(()=>window.fiveEClipHostHwp?.ready?.(),null,{timeout:120000});
    const svgLen=()=>page.evaluate(()=>window.fiveEHwpPalette.native.bridge().wasm.borrowDocumentHandle().renderPageSvg(0).length);const s0=await svgLen();
    await page.evaluate(()=>window.fiveEClipboard.toggle());/* 12-11 개편: hwp 안 클립보드 단추는 뺌 — 옆줄·⌥V가 같은 일 */await page.waitForSelector('.cbs.show');
    const hcard=page.locator('.cbs-card[aria-label="옛 서랍 그림"]');await hcard.click();assert.equal((await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim(),'한글에 넣기');
    await page.locator('[data-cbs="put"]').click();await page.waitForFunction(n=>window.fiveEHwpPalette.native.bridge().wasm.borrowDocumentHandle().renderPageSvg(0).length>n+500,s0);
    assert.deepEqual(errors,[]);
  });
});

// 11-14 사용자: 「이미지 변환에도 끌어서 들어가져야」 — 그림을 받는 창마다 클립보드 「넣기」가 그 창으로 가고, 클립보드 항목을 끌어 놓을 수 있어야 한다.
test('5E clipboard: every image-accepting window takes insert and drag (AI image, objectify, hwp)',{timeout:600000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));await noOSWrite(page);
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=300;c.height=200;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,300,200);x.strokeRect(20,20,260,160);return c.toDataURL('image/png');});
    const id=await page.evaluate(async src=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return (await m.clipAdd({src,name:'시험 그림',w:300,h:200,source:'라이브러리'})).id;},png);
    const dropOn=(frame,selector,pt)=>frame.evaluate(({selector,id,pt})=>{const el=selector?document.querySelector(selector):document.elementFromPoint(pt.x,pt.y);const r=el.getBoundingClientRect();
      const dt=new DataTransfer();dt.setData('application/x-5e-drawer',id);const o={bubbles:true,cancelable:true,composed:true,clientX:pt?pt.x:r.left+r.width/2,clientY:pt?pt.y:r.top+r.height/2,dataTransfer:dt};
      const over=new DragEvent('dragover',o);el.dispatchEvent(over);el.dispatchEvent(new DragEvent('drop',o));return over.defaultPrevented;},{selector,id,pt});
    const label=async()=>{await page.evaluate(()=>window.fiveEClipboard.open());await page.locator('.cbs-card').first().click();const v=(await page.locator('[data-cbs="put"]').textContent()).replace('↩','').trim();await page.evaluate(()=>window.fiveEClipboard.close());return v;};
    // AI 이미지: 넣기 = AI 작업에 넣기, 끌어 놓기도 원본
    await page.click('#ai-image-install-open');await page.waitForSelector('#ai-image-panel:not([hidden])');
    assert.equal(await label(),'AI 작업에 넣기');
    // 12-09: 12-07 시안(남은시안 4번) — 클립보드 카드는 창 아무 데나가 아니라 원본 칸(.ai-original-pane)·작업 목록에만 놓는다.
    assert.equal(await dropOn(page.mainFrame(),'#ai-image-panel .ai-original-pane'),true);
    await page.waitForFunction(()=>/클립보드 그림을 원본으로/.test(document.querySelector('[data-ai-status]')?.textContent||''));
    await page.evaluate(()=>{const x=document.getElementById('ai-image-panel');x.querySelector('[data-ai-close], .ai-close, [aria-label="닫기"]')?.click();});await page.waitForFunction(()=>document.getElementById('ai-image-panel').hidden);
    // 이미지 객체화: 넣기 = 객체화 창에 넣기, 끌어 놓으면 원본이 읽힌다
    await page.evaluate(()=>document.getElementById('image-objectify-open').click());await page.waitForFunction(()=>window.fiveEObjectifyClip?.open());
    assert.equal(await label(),'객체화 창에 넣기');assert.equal(await dropOn(page.mainFrame(),'#objectify-stage'),true);
    await page.waitForFunction(()=>!document.getElementById('objectify-tools').hidden);
    // 창을 열어 둔 채 다른 프로그램으로 가도 그쪽 자리로 넣는다(5E_image일 때만 객체화 창이 받는다).

    // 5E_hwp: 넣기 = 한글에 넣기, 문서로 끌어 놓으면 그림이 들어간다
    await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b=>b.click());await page.waitForFunction(()=>window.fiveEClipHostHwp?.ready?.(),null,{timeout:120000});
    assert.equal(await label(),'한글에 넣기');
    const len=()=>page.evaluate(()=>window.fiveEHwpPalette.native.bridge().wasm.borrowDocumentHandle().renderPageSvg(0).length);const l0=await len();
    const editor=page.frames().find(f=>f!==page.mainFrame()&&/rhwp|studio/i.test(f.url()));assert.ok(editor,'hwp editor frame');
    assert.equal(await dropOn(editor,null,{x:400,y:300}),true);await page.waitForFunction(n=>window.fiveEHwpPalette.native.bridge().wasm.borrowDocumentHandle().renderPageSvg(0).length>n+300,l0);
    assert.deepEqual(errors,[]);
  });
});

// 11-29: 목록은 작은 그림으로(원본은 넣기용으로 그대로), 주소로만 온 라이브러리 그림도 넣기, 조용하던 복사 실패를 알리기.
test('5E clipboard: thumbnails, URL-only library images, copy failures are reported',{timeout:600000},async t=>{
  await h.withServer(async origin=>{
    const browser=await chromium.launch();t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));await noOSWrite(page);
    await h.navigate(page,origin+'/?mode=pro&mobile=0');await h.ready(page);
    const until=async(f,a)=>{for(let i=0;i<300;i++){if(await page.evaluate(f,a))return;await page.waitForTimeout(50);}throw new Error('wait timed out');};
    // 큰 옛 항목(작은 그림 없음): 서랍을 열면 작은 그림을 한 번 만들어 두고, 목록·크게 보기는 그것을, 원본 src는 그대로.
    const big=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1600;c.height=900;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,1600,900);x.strokeStyle='#123';x.lineWidth=12;x.strokeRect(40,40,1520,820);return c.toDataURL('image/png');});
    await page.evaluate(async src=>{const d=await new Promise(r=>{const q=indexedDB.open('fivee-drawer',1);q.onupgradeneeded=()=>q.result.createObjectStore('items',{keyPath:'id'});q.onsuccess=()=>r(q.result);});
      await new Promise(r=>{const t=d.transaction('items','readwrite');t.objectStore('items').put({id:'oldbig',src,name:'큰 옛 그림',w:1600,h:900,at:Date.now()-60000});t.oncomplete=r;});},big);
    await page.evaluate(()=>window.fiveEClipboard.open());
    await until(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');return typeof (await m.clipGet('oldbig')).thumb==='string';});
    const saved=await page.evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const it=await m.clipGet('oldbig');return {src:it.src.length,thumb:it.thumb.length};});
    assert.ok(saved.thumb>0&&saved.thumb<saved.src,JSON.stringify(saved));assert.equal(saved.src,big.length,'원본은 그대로');
    await until(()=>/^data:image\//.test(document.querySelector('.cbs-card[data-clp-id="oldbig"] img')?.getAttribute('src')||'')&&document.querySelector('.cbs-card[data-clp-id="oldbig"] img').getAttribute('src').length<200000&&document.querySelector('.cbs-card[data-clp-id="oldbig"] img').naturalWidth<=480&&document.querySelector('.cbs-card[data-clp-id="oldbig"] img').naturalWidth>0); // 12-09: 아직 안 읽힌 그림(0)에서 멈추지 않게
    assert.equal(await page.locator('.cbs-card[data-clp-id="oldbig"] img').evaluate(i=>i.naturalWidth),480);
    await page.evaluate(()=>{window.fiveEClipboard.close();window.fiveEClipboard.openBig();});
    await until(()=>document.querySelector('.cbs.big .cbs-card[data-clp-id="oldbig"] img')?.naturalWidth===480);
    await page.keyboard.press('Escape');
    // 주소로만 온 라이브러리 그림: 받아서 그림 자료로 넣는다. 다른 사이트 그림은 분명한 말로 실패.
    const added=await page.evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');const it=await m.drawerAdd({src:'assets/apple-touch-icon.png',name:'주소 그림'});return {src:it.src.slice(0,22),thumb:typeof it.thumb};});
    assert.deepEqual(added,{src:'data:image/png;base64,',thumb:'string'});
    const blocked=await page.evaluate(async()=>{const m=await import('/js/drawer.js?v=1.7.0-four-session-integration');try{await m.drawerAdd({src:'http://127.0.0.1:9/nowhere.png'});return 'added';}catch(e){return e.message;}});
    assert.match(blocked,/다른 사이트의 그림이라 가져오지 못했습니다/);
    // 캔버스 ⌘C 경로: 그림을 만들지 못하면 머리줄 단추 아래 알림으로 알린다.
    await page.evaluate(async()=>{const m=await import('/js/editor-clipboard.js?v=1.7.0-four-session-integration');m.copyObjectsToClip([{id:'bad',type:'rect',x:NaN,y:NaN,w:NaN,h:NaN}],{objects:[],viewBox:{x:0,y:0,w:100,h:100}});});
    await page.waitForFunction(()=>/그림으로는 복사하지 못했습니다|복사하지 못했습니다/.test(document.querySelector('.cbs-toast')?.textContent||''));
    // 5E_hwp: 그림 복사에서 그림 쓰기가 실패하면 상태 줄로 알린다(rhwp는 「[그림]」 글자만 남김).
    await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b=>b.click());await page.waitForFunction(()=>window.fiveEClipHostHwp?.ready?.(),null,{timeout:120000});
    const editor=page.frames().find(f=>f!==page.mainFrame()&&/rhwp|studio/i.test(f.url()));assert.ok(editor,'hwp editor frame');
    assert.equal(await editor.evaluate(()=>!!navigator.clipboard?.write?.fiveEPictureWatch),true,'편집기 클립보드 쓰기를 지켜본다');
    await page.evaluate(()=>window.fiveEHwpPalette.native.bridge().pictureCopyWatch.start());
    // 그림 항목이 아니라 거절되는 쓰기 — 맥 클립보드는 건드리지 않는다.
    await editor.evaluate(()=>navigator.clipboard.write([{types:['image/png']}]).catch(()=>{}));
    await page.waitForFunction(()=>/그림을 이미지로 복사하지 못해/.test(document.querySelector('#exam-status')?.textContent||''));
    assert.deepEqual(errors,[]);
  });
});
