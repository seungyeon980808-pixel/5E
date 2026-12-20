const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  for (const engine of ['chromium','webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[engine].launch();
    try {
      const page = await browser.newPage({viewport:{width:1512,height:949}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(9000);
      const base=process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
      await page.goto(base+(base.includes('?')?'&':'?')+'harness=1',{waitUntil:'networkidle',timeout:45000});
      const f=page.frameLocator('#harness-workspace iframe');
      const menu=f.locator('#profileMenu');
      assert.equal(await f.locator('#homeAsk').innerText(),'반자동 모드');
      await f.locator('#homeAsk').click();
      assert.deepEqual(await f.locator('#homeAskMenu .flowRow b').allTextContents(),['자동','반자동','수동']);
      await f.locator('#homeAskMenu .flowRow[data-flow=ask]').click();
      assert.equal(await f.locator('#homeMic').isVisible(),true);
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('5e:open-settings',{detail:{page:'chat'}})));
      for(const [tab,id] of [['exam','pref-exam-count'],['hwp','pref-hwp-fonts'],['connect','pref-gemini-status']]){
        await page.locator('.ag-nav [data-tab="'+tab+'"]').click();
        await page.locator('#'+id).waitFor();
      }
      assert.equal(await page.locator('.ai-brand').count(),5);
      await page.locator('.ai-brand-tab[data-brand=gemini]').click();
      await page.locator('.ai-brand[data-brand=gemini] [data-method=api]').click();
      await page.locator('#pref-gemini-key').waitFor();
      await page.locator('.ag-nav [data-tab=chat]').click();
      await page.locator('#pref-hx-perm').selectOption('manual');
      await page.locator('[data-hx-ref="5e.harness.voice"]').click();
      await page.locator('#hx-folders').click();
      await f.locator('.folderDialog').waitFor();
      assert.equal(await f.locator('#homeMic').isVisible(),false);
      await f.locator('.folderDialog [data-task=close]').click();
      // 입력창에서 따로 고른 진행 방식은 이번 대화에만 유지한다.
      assert.equal(await f.locator('#homeAsk').innerText(),'반자동 모드');
      await page.reload({waitUntil:'networkidle'});
      await page.evaluate(()=>{
        window.fiveEDesktop={models:async()=>({data:['gpt-6.2-sol','gpt-6.3-astra','anthropic/claude-opus-5-5'].map(model=>({model}))}),status:async()=>({login:{loggedIn:true}}),send:async()=>{}};
        window.dispatchEvent(new Event('5e:ai-provider-changed'));
      });


      await f.locator('#homeAsk[data-flow=manual]').waitFor();
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('5e:open-settings',{detail:{page:'chat'}})));
      await page.locator('#pref-hx-perm').selectOption('ask');
      await page.locator('[data-hx-ref="5e.harness.voice"]').click();
      await page.keyboard.press('Escape');
      await f.locator('#homeMic').waitFor();
      await f.locator('#homeAsk[data-flow=ask]').waitFor();
      const click=action=>menu.locator('[data-action="'+action+'"]').click();
      async function choose(field,v,service){
        await field.locator('..').locator('button').click();
        if(service)await menu.locator('.catalog [data-service="'+service+'"]').click();
        await menu.locator('.catalog [data-pick="'+v+'"]').click();
      }
      const pick=(j,r,v)=>{
        const field=menu.locator('[data-col="'+j+'"][data-row="'+r+'"]');
        return j===2?field.selectOption(String(v)):choose(field,v,v?'codex':null);
      };

      await f.locator('#homeModel').click();
      await menu.locator('[data-action="mode3"]').click({position:{x:28,y:75}});
      const shaft=()=>menu.locator('.plane svg g').getAttribute('transform');
      const shallow=await shaft();
      assert.match(await menu.locator('.effort .current').innerText(),/^보통/);
      const modelsBefore=await menu.locator('.metric b').allTextContents();
      await menu.locator('[data-action="mode3"]').click({position:{x:102,y:15}});
      assert.match(await menu.locator('.effort .current').innerText(),/^심층/);
      assert.notEqual(await shaft(),shallow);
      assert.deepEqual(await menu.locator('.metric b').allTextContents(),modelsBefore);
      const originalTheme=await menu.evaluate(()=>document.documentElement.dataset.theme);
      for(const theme of ['light','dark']){
        await menu.evaluate((_,theme)=>document.documentElement.dataset.theme=theme,theme);
        const tones=new Set();
        for(let n=0;n<4;n++){
          await click('label'+n);
          for(const level of [0,1]){
            await click('effort'+level);
            const state=await menu.evaluate(el=>{
              const q=s=>el.shadowRoot.querySelector(s),b=document.querySelector('#homeModel');
              const plane=q('.plane').getBoundingClientRect(),card=q('.about').getBoundingClientRect();
              return {gradient:getComputedStyle(q('.plane'),'::before').backgroundImage,
                colors:[getComputedStyle(q('.plane svg')).stroke,getComputedStyle(q('.plane svg')).fill,
                  getComputedStyle(b).color,getComputedStyle(b.firstChild,'::after').color,getComputedStyle(b.lastChild).color],
                gap:Math.max(Math.abs(plane.top-card.top),Math.abs(plane.bottom-card.bottom))};
            });
            assert.match(state.gradient,/radial-gradient/);
            assert.equal(new Set(state.colors).size,1,JSON.stringify(state.colors));
            assert.equal(state.gap,0);
            tones.add(state.colors[0]);
          }
        }
        assert.equal(tones.size,8);
      }
      await menu.evaluate((_,theme)=>document.documentElement.dataset.theme=theme,originalTheme);
      const hues=new Set();
      for(let n=0;n<4;n++){
        await click('mode'+n);
        const m=await menu.evaluate(el=>{
          const box=s=>el.shadowRoot.querySelector(s).getBoundingClientRect();
          const plane=box('.plane'),info=box('.about');
          const buttons=[...el.shadowRoot.querySelectorAll('.plane button')].map(b=>b.getBoundingClientRect());
          return {tint:getComputedStyle(el.shadowRoot.querySelector('.about')).backgroundImage,
            gap:Math.max(Math.abs(plane.y-info.y),Math.abs(plane.bottom-info.bottom),Math.abs(buttons[0].y-buttons[1].y),Math.abs(buttons[0].x-buttons[2].x),Math.abs(buttons[2].y-buttons[3].y))};
        });
        assert.equal(m.gap,0);hues.add(m.tint);
      }
      assert.equal(hues.size,4);
      const bounds=await menu.locator('.plane').boundingBox();
      await page.mouse.move(bounds.x+198,bounds.y+35);
      await page.mouse.down();
      await page.mouse.move(bounds.x+66,bounds.y+123,{steps:8});
      await page.mouse.up();
      assert.equal(await menu.locator('.about h3').innerText(),'일상 대화');
      await click('tab2');await click('mode3');
      const pop=await menu.boundingBox(),trigger=await f.locator('#homeModel').boundingBox();
      assert.ok(pop.y+pop.height<=trigger.y || pop.y>=trigger.y+trigger.height);
      await menu.locator('.model-field button').first().click();
      assert.ok(await menu.locator('.catalog [data-service="gemini"].off').count());
      await menu.locator('.catalog [data-service="codex"]').click();
      assert.equal(await menu.locator('.catalog article [data-pick="10"]').count(),1);
      await page.keyboard.press('Escape');
      await click('recommend');
      await menu.locator('[data-solver="0"]').locator('..').locator('button').click();
      assert.equal(await menu.locator('.catalog [data-service="claude"]').count(),1);
      await page.keyboard.press('Escape');
      await choose(menu.locator('[data-solver="0"]'),11,'codex');
      assert.equal(await menu.locator('[data-solver="1"]').inputValue(),'10');
      assert.equal(await menu.locator('[data-col="0"][data-row="0"]').inputValue(),'10');
      await click('tab2');await click('mode2');
      await menu.locator('summary').click();
      assert.equal(await menu.locator('[data-col="0"] option[value="1"]').count(),0);
      await pick(0,0,12);await pick(0,1,11);await pick(0,2,10);await pick(1,0,4);await pick(1,1,0);await pick(2,1,2);await click('start1');
      assert.equal(await menu.locator('#motion').count(),0);
      await menu.locator('#tone').selectOption({index:2});
      assert.equal(await menu.evaluate(el=>Math.max(...[...el.shadowRoot.querySelectorAll('.rank:not(.first)')].map(r=>Math.abs(r.children[1].getBoundingClientRect().top-r.children[2].getBoundingClientRect().top)))),0);
      await page.reload({waitUntil:'networkidle'});
      await page.evaluate(()=>{
        window.fiveEDesktop={models:async()=>({data:['gpt-6.2-sol','gpt-6.3-astra','anthropic/claude-opus-5-5'].map(model=>({model}))}),status:async()=>({login:{loggedIn:true}}),send:async()=>{}};
        window.dispatchEvent(new Event('5e:ai-provider-changed'));
      });
      await f.locator('#homeModel').click();await click('mode2');
      assert.deepEqual(await menu.locator('.metric b').allTextContents(),['anthropic/claude-opus-5-5','GPT Image']);
      await click('effort0');
      assert.equal(await menu.locator('.effort .current').innerText(),'보통 · 보통');
      assert.deepEqual(await menu.locator('.metric b').allTextContents(),['anthropic/claude-opus-5-5','GPT Image']);
      await click('effort1');
      await click('tab2');assert.equal(await menu.locator('#motion').count(),0);
      await click('tab0');await click('mode1');
      assert.equal(await menu.locator('.effort [data-action=effort1]').innerText(),'심층 · 높음');
      await click('mode2');await click('effort1');await f.locator('#homeAsk').click();await f.locator('#homeAskMenu .flowRow[data-flow=manual]').click();
      await page.evaluate(()=>{
        let listener;
        window.seenModels=[];
        window.fiveEDesktop={};

        window.fiveEDesktop={models:async()=>({data:['gpt-6.2-sol','gpt-6.3-astra','anthropic/claude-opus-5-5'].map(model=>({model}))}),send:async()=>{},account:async()=>({limits:{primary:{usedPercent:96}}}),status:async()=>({login:{loggedIn:true}}),harnessAgent:{
          onEvent(cb){listener=cb;return ()=>{}},
          async call(p){
            if(p.action!=='start')return {ok:true};
            window.lastProfileRequest=p;
            window.seenModels.push(p.model);
            setTimeout(()=>{
              const emit=e=>listener({...e,conversation:p.conversation});
              if(p.text==='중단 검사'){
                emit({kind:'done',status:'interrupted',error:'429'});
                return;
              }
              if(p.text==='도구 호출 검사'){
                emit({kind:'tool',tool:'read_exam',callId:'read-test',arguments:{}});
                emit({kind:'done',status:'failed',error:'429 quota'});
                return;
              }
              if(p.model==='anthropic/claude-opus-5-5')return emit({kind:'done',status:'failed',error:'429 quota'});
              emit({kind:'delta',text:'완료\n[선택 근거]\n성취기준에 맞춰 소재를 골랐습니다.'});
              emit({kind:'done',status:'completed'});
            },20);
            return {turnId:'demo',threadId:'demo',toolsKey:'demo'};
          }
        }};
      });
      await page.route('**/q/*.json',async r=>{
        const id=r.request().url().split('/').pop().split('.')[0];
        await r.fulfill({json:{id,question:{blocks:[{kind:'table',cells:[['시간','속도']]}],choices:[],ask:'비교용 자료'}}});
      });
      // 12-14 수동 출제: 말한 과목(물리학Ⅰ)은 묻지 않고 그 과목의 단원부터 묻는다 → 단원 → 성취기준 → 그 성취기준의 기출 → 남은 조건 → 설계 확인.
      const text='물리학Ⅰ 운동량 보존 문항 하나 만들어 줘';
      await f.locator('#homeIn').fill(text);await f.locator('#homeSend').click();
      const d=f.locator('.hx-choice');
      assert.match(await d.locator('h3').innerText(),/물리학Ⅰ의 어느 단원/);
      assert.match(await d.locator('.stepCard button').first().innerText(),/검색 순위 1위 · 역학과 에너지/);
      await d.getByText('취소',{exact:true}).click();
      assert.equal(await f.locator('#input').inputValue(),text);
      assert.match(await f.locator('#workModel .hx-pair').innerText(),/claude-opus-5-5 · GPT Image/);
      await f.locator('#bPlus').click();
      await f.locator('#bAt').waitFor();
      await page.keyboard.press('Escape');
      for(const width of [644,460,360]){
        const gap=await f.locator('.composer .box').evaluate((box,w)=>{
          box.style.width=w+'px';
          const centers=['bPlus','workAsk','workModel','workMic','bSend'].map(id=>{
            const r=document.getElementById(id).getBoundingClientRect();
            return r.y+r.height/2;
          });
          box.style.width='';
          return Math.max(...centers)-Math.min(...centers);
        },width);
        assert.ok(gap<0.1,'입력줄 정렬 '+gap);
      }
      assert.equal(await page.evaluate(()=>!!window.lastProfileRequest),false);
      await f.locator('#bSend').click();await d.locator('.stepCard button').first().click();
      await d.locator('h3',{hasText:'성취기준'}).waitFor();
      assert.ok((await d.locator('.stepCard button').allInnerTexts()).every(s=>/12물리Ⅰ01-/.test(s)),'고른 단원의 성취기준만');
      await d.locator('.stepCard button').first().click();
      await d.locator('.stepPicture').first().waitFor();
      assert.equal(await d.locator('.stepPicture').count(),3);
      assert.ok((await d.locator('.stepCard button').allInnerTexts()).every(s=>/물리학Ⅰ/.test(s)),'같은 과목 기출만');
      const first=await d.locator('.stepCard button').allInnerTexts();
      await d.getByText('다른 세 문항',{exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe').contentDocument.querySelectorAll('.stepPicture').length===3);
      assert.ok((await d.locator('.stepCard button').allInnerTexts()).every(s=>!first.includes(s)));
      await d.locator('.stepPicture table').first().waitFor();
      await d.locator('.stepCard button').first().click();
      for(const label of ['실생활 사례','서술형','원인과 결과의 혼동','보통','3점']){
        await d.getByRole('button',{name:label,exact:true}).click();
      }
      // 설계 확인: 배점을 다시 고른 뒤 확인 화면으로 돌아와 출제
      await d.locator('h3',{hasText:'이 조건으로 출제할까요?'}).waitFor();
      await d.getByRole('button',{name:/^배점 다시 고르기 · 지금: 3점/}).click();
      await d.getByRole('button',{name:'4점',exact:true}).click();
      await d.locator('h3',{hasText:'이 조건으로 출제할까요?'}).waitFor();
      assert.ok(await d.getByRole('button',{name:/^배점 다시 고르기 · 지금: 4점/}).count());
      await d.getByRole('button',{name:'이대로 출제',exact:true}).click();
      await page.waitForFunction(()=>window.lastProfileRequest?.model==='gpt-6.3-astra');
      assert.deepEqual(await page.evaluate(()=>window.seenModels),['anthropic/claude-opus-5-5','gpt-6.3-astra']);
      const request=await page.evaluate(()=>window.lastProfileRequest);
      assert.equal(request.model,'gpt-6.3-astra');assert.equal(request.effort,'high');
      assert.equal(request.text,text);assert.match(request.context,/성취기준.*\[/);
      assert.match(request.context,/기출 문항.*p1_/);assert.match(request.context,/오개념 · 원인과 결과의 혼동/);assert.match(request.instructions,/선택 모드/);
      assert.match(request.context,/과목 · 물리학Ⅰ \(선생님이 말한 조건\)/);assert.match(request.context,/배점 · 4점/);assert.match(request.context,/standardRef는 kr-2015:\[12물리Ⅰ01-/);
      await f.locator('#workModel').click();await click('tab3');
      await menu.getByText(/한도 임박/).first().waitFor();
      assert.match(await menu.locator('.quota').innerText(),/4% 남음/);
      assert.equal(await menu.locator('.usageLine').nth(3).locator('b').first().innerText(),'1');
      assert.equal(await menu.locator('[data-action="tab1"]').count(),0);
      await click('tab2');await pick(0,0,10);
      await f.locator('#workAsk').click();await f.locator('#workAskMenu [data-flow=direct]').click();
      assert.equal(await f.locator('#workAsk').innerText(),'자동 모드');
      await f.locator('#input').fill('수정 방향을 알려 줘');
      await f.locator('#bSend').click();
      await page.waitForFunction(()=>window.lastProfileRequest?.model==='gpt-6.2-sol');
      await f.locator('.hx-rationale summary').click();
      assert.match(await f.locator('.hx-rationale').innerText(),/소재를 골랐습니다/);
      assert.equal(await d.count(),0);
      assert.equal(await f.locator('#work').evaluate(()=>window.__harness.permission),'direct');
      assert.ok(await f.locator('#scroll').evaluate(async sc=>{
        const thread=document.getElementById('thread');
        thread.style.minHeight='2500px';sc.scrollTop=sc.scrollHeight;
        sc.dispatchEvent(new WheelEvent('wheel',{deltaY:24}));
        const moved=async sign=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const y=parseFloat(thread.style.translate.split(' ')[1]);
          await new Promise(r=>setTimeout(r,750));
          return y*sign>0&&!thread.style.translate;
        };
        if(!await moved(-1))return false;
        sc.scrollTop=sc.scrollHeight;
        sc.dispatchEvent(new WheelEvent('wheel',{deltaY:-30}));
        if(!await moved(-1))return false;
        sc.scrollTop=0;
        sc.dispatchEvent(new WheelEvent('wheel',{deltaY:-32}));
        return moved(1);
      }));
      // 첨부 파일은 대화 엔진으로 한 번만 전달한다. 실계정 없이 이미지 바이트와 대화 기록을 대조한다.
      assert.equal(await f.locator('#work').evaluate(el=>el.classList.contains('panel-off')),true);
      const imageId=await page.evaluate(async()=>{
        const c=document.createElement('canvas');c.width=c.height=20;
        const g=c.getContext('2d');g.fillStyle='red';g.fillRect(0,0,20,20);
        const {clipAdd}=await import('/js/drawer.js?v=1.7.0-four-session-integration');
        return (await clipAdd({src:c.toDataURL(),name:'전송 검사',w:20,h:20})).id;
      });
      await f.locator('#bClip').click();
      assert.equal(await page.locator('.cbs:visible .cbs-brand').first().innerText(),'clipboard');
      await page.locator('.cbs-card[data-clp-id="'+imageId+'"]').first().click();
      assert.match(await page.locator('.cbs-bar [data-cbs="put"]').textContent(),/대화에 첨부/);
      await page.locator('.cbs-card[data-clp-id="'+imageId+'"]').first().dblclick();
      await f.locator('#aiMeta').filter({hasText:'그림 1장'}).waitFor({state:'attached'});
      await f.locator('#input').evaluate(async(field,id)=>{
        const clip=new DataTransfer();clip.setData('application/x-5e-drawer',id);
        document.querySelector('#thread').dispatchEvent(new DragEvent('drop',{dataTransfer:clip,bubbles:true,cancelable:true}));
        const c=document.createElement('canvas');c.width=c.height=20;
        const blob=await new Promise(resolve=>c.toBlob(resolve));
        for(const type of ['paste','drop']){
          const dt=new DataTransfer();dt.items.add(new File([blob],'test.png',{type:'image/png'}));
          const e=type==='paste'?new Event('paste',{bubbles:true,cancelable:true}):new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true});
          if(type==='paste')Object.defineProperty(e,'clipboardData',{value:dt});
          field.dispatchEvent(e);
        }
        localStorage.setItem('5e.harness.sendKey','mod');
      },imageId);
      await f.locator('#aiMeta').filter({hasText:'그림 4장'}).waitFor({state:'attached'});
      await f.locator('#input').fill('');
      await f.locator('#input').press('Enter');
      assert.equal(await f.locator('#input').inputValue(),'\n');
      await f.locator('#input').press('Control+Enter');
      await page.waitForFunction(()=>window.lastProfileRequest?.images?.length===4);
      await page.waitForFunction(()=>!document.querySelector('#harness-workspace iframe').contentWindow.__harness.busy);
      const sent=await page.evaluate(()=>window.lastProfileRequest.images);
      assert.deepEqual(await f.locator('#work').evaluate(()=>window.__harness.work.chat.filter(m=>m.role==='me').at(-1).attachments.map(a=>a.data)),sent);
      assert.ok(sent.every(d=>d.startsWith('data:image/png;base64,')));
      await f.locator('#input').evaluate(()=>localStorage.setItem('5e.harness.sendKey','enter'));
      await f.locator('#input').fill('다음 대화');
      await f.locator('#input').press('Enter');
      await page.waitForFunction(()=>window.lastProfileRequest?.text==='다음 대화');
      assert.deepEqual(await page.evaluate(()=>window.lastProfileRequest.images),[]);
      await page.waitForFunction(()=>!document.querySelector('#harness-workspace iframe').contentWindow.__harness.busy);
      // 이미지 열만 전환한다. 그림과 대화 요청은 모두 로컬 대역으로 처리한다.
      await page.evaluate(()=>{
        window.mockPictureCalls=0;
        window.fiveEDesktop.models=async()=>({data:['gpt-6.3-astra','gpt-6.2-sol','anthropic/claude-opus-5-5'].map(model=>({model,id:model,serviceTiers:[],defaultServiceTier:null,defaultReasoningEffort:'medium',supportedReasoningEfforts:['low','medium','high','xhigh'].map(reasoningEffort=>({reasoningEffort}))}))});
        window.fiveEDesktop.onEvent=()=>()=>{};
        window.fiveEDesktop.send=async()=>{throw Error('429 quota')};
        window.fiveEFigureEngines={image:async()=>{
          window.mockPictureCalls++;
          const canvas=document.createElement('canvas');
          return {data:canvas.toDataURL(),width:canvas.width,height:canvas.height};
        }};
      });
      await f.locator('#work').evaluate(async()=>{
        const h=window.__harness;
        h.work.ui.mode='img';
        await h.send('수평면의 두 물체');
        h.work.ui.mode='q';
      });
      assert.equal(await page.evaluate(()=>window.mockPictureCalls),1);
      assert.equal(await f.locator('#thread img.himg').count(),1);
      await f.locator('#workModel').click();await click('tab3');
      assert.equal(await menu.locator('.usageLine').nth(3).locator('b').nth(1).innerText(),'1');
      await page.keyboard.press('Escape');
      // 서로 다른 두 풀이 요청에 실제로 지정한 순위가 쓰이는지와 실패 시 3순위를 확인한다.
      await page.evaluate(()=>{
        const listeners=new Set();
        window.solveCalls=[];
        Object.assign(window.fiveEDesktop,{
          models:async()=>({data:['gpt-6.3-astra','gpt-6.2-sol','anthropic/claude-opus-5-5'].map(model=>({model,id:model,serviceTiers:[],defaultServiceTier:null,defaultReasoningEffort:'medium',supportedReasoningEfforts:['low','medium','high','xhigh'].map(reasoningEffort=>({reasoningEffort}))}))}),
          onEvent:cb=>{listeners.add(cb);return ()=>listeners.delete(cb)},
          send:async({model,effort,clientScope,conversationId})=>{
            window.solveCalls.push({model,effort,conversationId});
            if(model==='gpt-6.3-astra'&&!window.disagree)throw Error('429 quota');
            const turnId='solve-'+model;
            const emit=(method,params)=>listeners.forEach(cb=>cb({clientScope,method,params:{turnId,...params}}));
            setTimeout(()=>{
              const answer=window.disagree?(model==='gpt-6.3-astra'?4:3):1;
              const proof=[1,2,3,4,5].map(n=>({truth:n===answer,why:n+'번 조건 대조'}));
              emit('item/completed',{item:{type:'agentMessage',text:JSON.stringify({answer,proof,note:'풀이 결과'})}});
              emit('turn/completed',{turn:{id:turnId,status:'completed'}});
            },10);
            return {turnId};
          }
        });
      });
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;
        h.X.addQuestion(h.work);
        const q=h.work.questions.at(-1);
        q.ask='검사용 문항';q.answer=0;q.blocks=[];q.choices.forEach((c,i)=>c.text='조건 '+(i+1));
        h.bumpVersion('검사');
      });
      await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe').contentWindow.__harness.work.checks.length>0);
      const calls=await page.evaluate(()=>window.solveCalls);
      assert.deepEqual(calls.map(c=>c.model),['gpt-6.3-astra','gpt-6.2-sol','anthropic/claude-opus-5-5']);
      assert.ok(calls.every(c=>c.effort==='xhigh'&&c.conversationId===null));
      assert.equal(await f.locator('#work').evaluate(()=>window.__harness.work.checks.at(-1).verdict),'pass');
      assert.deepEqual(await f.locator('#work').evaluate(()=>{
        const w=window.__harness.work,check=w.checks.at(-1);
        return [check.failedModels,w.questions.at(-1).authoring.evidence.filter(e=>e.solveCheck===check.id).length];
      }),[['gpt-6.3-astra'],6]);
      // ④와 ③이 갈리면 세 번째 모델을 부르되, 두 모델의 ③ 표만으로 확정하지 않는다.
      await page.evaluate(()=>{window.disagree=true;window.solveCalls=[];});
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;h.X.addQuestion(h.work);
        const q=h.work.questions.at(-1);
        q.ask='절벽과 선반에서 옳은 보기를 고르시오.';q.answer=2;q.blocks=[];q.choices.forEach((c,i)=>c.text='조건 '+(i+1));
        h.bumpVersion('불일치 재검증');
      });
      await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe').contentWindow.__harness.work.checks.length>1);
      assert.deepEqual(await page.evaluate(()=>window.solveCalls.map(c=>c.model)),['gpt-6.3-astra','gpt-6.2-sol','anthropic/claude-opus-5-5']);
      assert.equal(await f.locator('#work').evaluate(()=>window.__harness.work.checks.at(-1).verdict),'doubt');
      assert.deepEqual(await f.locator('#work').evaluate(()=>window.__harness.work.checks.at(-1).arbitration),{requested:true,resolved:false});
      await page.evaluate(()=>{window.disagree=false;});
      await f.locator('#workModel').click();await click('tab0');await click('mode2');
      await click('tab2');await menu.locator('summary').click();await pick(0,0,11);await pick(0,1,10);
      await page.keyboard.press('Escape');
      for(const text of ['도구 호출 검사','중단 검사']){
        const before=await page.evaluate(()=>window.seenModels.length);
        await f.locator('#work').evaluate((_,t)=>window.__harness.send(t),text);
        const after=await page.evaluate(()=>window.seenModels.length);
        assert.equal(after,before+1,text+' 재전송 방지');
      }
      // 문항 지목과 질문 답변은 작성 중인 초안과 첨부를 전송하지 않는다.
      await f.locator('#input').fill('@');
      await f.locator('#questionMentions .on button').first().waitFor();
      await f.locator('#input').press('Enter');
      assert.match(await f.locator('#input').inputValue(),/^@1번 /);
      await f.locator('#input').fill('내 초안');
      await page.evaluate(()=>document.dispatchEvent(new CustomEvent('5e:quote-questions',{detail:{items:[
        {title:'인용 문항',source:'검사용 자료',text:'원문',data:document.createElement('canvas').toDataURL()}
      ]}})));
      await f.locator('#atts img').first().waitFor();
      const draft=await f.locator('#input').inputValue();
      assert.match(draft,/내 초안.*인용 문항.*검사용 자료.*원문/s);
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;
        h.work.chat.push({role:'ai',text:'질문입니다.',asks:[{ask:'어떤 소재?',options:['충돌','낙하'],why:'범위 확인',ref:'[근거:9과14-03]'},{ask:'추가 조건?'}]});
        h.render();
      });
      // 12-14: 질문은 입력창 위가 아니라 답 바로 아래(대화 안)에 붙는다.
      assert.equal(await f.locator('#promptBox').isVisible(),false);
      const prompt=f.locator('#thread .msg.a').last().locator('.hx-ask');
      assert.match(await prompt.innerText(),/질문 1 \/ 2/);
      await prompt.locator('.hx-ask-why summary').click();
      assert.match(await prompt.innerText(),/범위 확인/);
      const source=prompt.locator('.cite');
      // 마지막 질문을 끝까지 내린 뒤 링크를 가리킨다. 펼친 직후엔 39px 아래로 더 스크롤된다.
      await source.evaluate(el=>{
        const sc=el.closest('#scroll');
        sc.scrollTo({top:sc.scrollHeight,behavior:'instant'});
      });
      // 스트리밍 도중 링크가 이동하면 새 위치로 포인터를 따라 옮긴다.
      // 팝업 성공 여부로 재시도하지 않고 실제 hover가 유지된 경우만 검증한다.
      for(let i=0;i<4;i++){
        await source.hover();
        await source.evaluate(()=>document.querySelector('#scroll').dispatchEvent(new Event('scroll')));
        const held=await source.evaluate(async el=>{
          const start=performance.now();
          while(performance.now()-start<250){
            await new Promise(resolve=>requestAnimationFrame(resolve));
            if(!el.isConnected||!el.matches(':hover'))return false;
          }
          return true;
        });
        if(held)break;
        assert.ok(i<3,'근거 링크 위에 포인터가 머물지 않음');
      }
      await f.locator('#citePop').waitFor();
      await source.evaluate(()=>document.querySelector('#scroll').dispatchEvent(new Event('scroll')));
      assert.equal(await f.locator('#citePop').isVisible(),true);
      await page.mouse.move(5,5);
      await f.locator('#citePop').waitFor({state:'hidden'});
      await prompt.getByText('충돌',{exact:true}).click();
      // 그림을 붙인 초안이 있으면 입력창 글은 질문 답이 아니므로, 둘째 질문은 건너뛴다(초안·첨부는 그대로).
      await f.locator('#thread .hx-ask [data-ask-skip]').click();
      await page.waitForFunction(()=>window.lastProfileRequest?.text.includes('충돌'));
      assert.match(await page.evaluate(()=>window.lastProfileRequest.text),/어떤 소재\? — 충돌/);
      await page.waitForFunction(()=>!document.querySelector('#harness-workspace iframe').contentWindow.__harness.busy);
      assert.equal(await f.locator('#input').inputValue(),draft);
      assert.equal(await f.locator('#atts img').count(),1);
      await f.locator('#atts button').last().click();
      await f.locator('#input').fill('');
      // 저장한 역할별 모델을 실제 전송 요청에서 대조한다.
      const restore=await page.evaluate(()=>{
        const key='5e.harness.profiles.v1',old=localStorage.getItem(key);
        localStorage.setItem(key,JSON.stringify({...JSON.parse(old),roles:{
          analysis:'gpt-6.2-sol',design:'gpt-6.3-astra',draft:'gpt-6.2-sol',correction:'gpt-6.3-astra'}}));
        return old;
      });
      await f.locator('#work').evaluate(()=>window.__harness.setPermission('ask'));
      for(const [text,model] of [['기출 분석해 줘','gpt-6.2-sol'],['아이디어를 구상해 줘','gpt-6.3-astra'],['문항을 만들어 줘','gpt-6.2-sol'],['발문을 교정해 줘','gpt-6.3-astra']]){
        await f.locator('#work').evaluate((_,text)=>window.__harness.send(text),text);
        assert.deepEqual(await page.evaluate(()=>[window.lastProfileRequest.text,window.lastProfileRequest.model]),[text,model]);
      }
      await page.evaluate(old=>localStorage.setItem('5e.harness.profiles.v1',old),restore);
      await f.locator('#referenceFiles').setInputFiles(['자료','기출'].map(n=>({name:n+'.txt',mimeType:'text/plain',buffer:Buffer.from(n+' 본문')})));
      const detail=f.locator('#conversationPanel');
      await detail.getByText('근거로 쓰기').click();
      assert.equal(await f.locator('#referenceChips button').count(),1);
      await f.locator('#referenceChips button').click();
      assert.equal(await f.locator('#referenceChips button').count(),0);
      await f.locator('#referenceTabs button[aria-label]').last().click();
      await detail.getByText('자료 본문').waitFor();
      await f.locator('#conversationInfo').click();
      await detail.getByText('작업 결과').waitFor();
      await f.locator('#conversationInfo').click();
      await f.locator('#bSide').click();
      await page.mouse.move(700,300);
      await page.waitForTimeout(300);
      assert.equal(await f.locator('.srow .mark').evaluate(el=>getComputedStyle(el).opacity),'1');
      await f.locator('#bSide').click();
      await f.locator('#bMe').click();
      await f.locator('#miSettings').click();
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;
        for(let i=0;i<12;i++)h.work.chat.push({role:'me',text:'새 대화 '+i+' 물리학'.repeat(100)});
        h.render();
      });
      await page.locator('.ag-nav [data-tab=chat]').click();
      assert.ok(await f.locator('#chatMap button').count()>=3);
      await page.locator('#pref-chat-scrub').click();
      await f.locator('#chatMap button').first().waitFor({state:'detached'});
      await page.locator('#pref-chat-scrub').click();
      await page.locator('#pref-chat-compress-now').click();
      await f.locator('#thread .compact-note').waitFor({state:'attached'});
      assert.ok(await f.locator('#thread .msg.u').count()>=12);
      for(const name of ['chat','exam','about'])await page.locator('.ag-nav [data-tab="'+name+'"]').click();
      await page.locator('#pref-update-check').click();
      assert.match(await page.locator('#pref-update-status').innerText(),/설치판/);
      await page.locator('#pref-close').click();
      await f.locator('[data-go="new"]').first().click();
      await f.locator('#homePane').waitFor();
      await f.locator('#homeIn').evaluate(()=>localStorage.setItem('5e.harness.sendKey','mod'));
      await f.locator('#homeIn').fill('미전송');
      await f.locator('#homeIn').press('Enter');
      assert.equal(await f.locator('#homeIn').inputValue(),'미전송\n');
      await f.locator('#homePane').click();
      await f.locator('#rp').waitFor();
      assert.equal(await f.locator('#input').inputValue(),'미전송\n');
      await f.locator('#bPane').click();
      await f.locator('#work.panel-off').waitFor();
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;
        h.work.plan.push({id:'check',unit:'운동',standards:[]});h.render();
      });
      assert.equal(await f.locator('#work.panel-off').count(),1);
      await f.locator('[data-go="new"]').first().click();
      await f.locator('#homeIn').fill('대화만 시작');
      await f.locator('#homeIn').press('Control+Enter');
      await f.locator('#work.panel-off').waitFor();
      await page.waitForFunction(()=>!document.querySelector('#harness-workspace iframe').contentWindow.__harness.busy);
      await f.locator('#work').evaluate(()=>{
        const h=window.__harness;
        h.work.plan.push({id:'check',unit:'운동',standards:[]});h.render();
      });
      await f.locator('#rp').waitFor();
      assert.deepEqual(errors,[]);
      console.log('프로필 정렬·저장·선택·순위 검사 통과',engine);
    } finally { await browser.close() }
  }
})().catch(e=>{console.error(e);process.exitCode=1});
