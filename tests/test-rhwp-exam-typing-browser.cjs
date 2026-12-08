const assert = require('node:assert/strict');
const { webkit,chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const {instrument,attach} = require('./profile-rhwp-exam-typing.cjs');

h.withServer(async origin => {
  for (const [name,engine] of Object.entries({webkit,chromium})) {
    const browser = await engine.launch({headless:true});
    try {
      const context = await browser.newContext({viewport:{width:1440,height:950}});
      const page = await context.newPage();
      await instrument(page);await page.clock.install();
      await h.navigate(page,origin+'/?mode=pro&mobile=0&exam=1',{waitUntil:'domcontentloaded'});await h.ready(page);
      await h.action(page,'demo');await h.idle(page);await attach(page);
      await page.clock.pauseAt(new Date(Date.now()+1000));
      await page.evaluate(() => {
        const p=window.__rhwpPerf;p.reset();p.active=true;
        const view=document.querySelector('#exam-studio iframe').contentWindow;
        const d=view.rhwpStudio.plugins.deps,area=d.getInputHandler().textarea;
        area.focus();area.dispatchEvent(new view.CompositionEvent('compositionstart',{bubbles:true}));
        area.value='하';area.dispatchEvent(new view.InputEvent('input',{data:'하',inputType:'insertCompositionText',isComposing:true,bubbles:true}));
        for(let i=0;i<40;i++) {
          d.eventBus.emit('document-changed');
          area.dispatchEvent(new view.KeyboardEvent('keyup',{key:'Process',keyCode:229,isComposing:true,bubbles:true}));
        }
      });
      await page.clock.runFor(1200);
      const during=await page.evaluate(()=>window.__rhwpPerf.metrics);
      for(const key of ['5E.list','5E.links','5E.save'])
        assert.equal(during[key]?.calls || 0,0,name+': no '+key+' during a long composition, including the 900ms autosave deadline');
      await page.evaluate(() => {
        const view=document.querySelector('#exam-studio iframe').contentWindow;
        view.rhwpStudio.plugins.deps.getInputHandler().textarea.dispatchEvent(new view.CompositionEvent('compositionend',{bubbles:true,data:'하'}));
      });
      // 12-09: 37d2649b부터 구조 변경 뒤 그림 정리는 450ms 디바운스(예전 160ms)라 그만큼 넘게 돌린다.
      await page.clock.runFor(500);
      const ended=await page.evaluate(()=>window.__rhwpPerf.metrics);
      assert.equal(ended['5E.links']?.calls,1,name+': repeated requests coalesce into one link check after composition');
      assert.ok(ended['5E.list']?.calls>0,name+': picture list resumes after composition');
      assert.equal(ended['5E.save']?.calls || 0,0,name+': autosave retains its input-idle deadline');
      await page.evaluate(() => {
        const p=window.__rhwpPerf;p.reset();
        const view=document.querySelector('#exam-studio iframe').contentWindow,area=view.rhwpStudio.plugins.deps.getInputHandler().textarea;
        for(let i=0;i<40;i++)area.dispatchEvent(new view.KeyboardEvent('keyup',{key:'ArrowLeft',bubbles:true}));
      });
      await page.clock.runFor(32);
      const navigation=await page.evaluate(()=>window.__rhwpPerf.metrics);
      // 12-09: 37d2649b부터 키 입력(keyup)마다 그림 목록을 다시 그리지 않는다(그림 선택 변경 이벤트로만) — 방향키 40번에 목록 새로 그림 0번.
      assert.equal(navigation['5E.list']?.calls || 0,0,name+': caret navigation does not refresh the picture list');
      assert.equal(navigation['WASM.getPageControlLayout']?.calls || 0,0,name+': unchanged navigation reuses the picture inventory');
      // 12-09: 37d2649b부터 자동 저장 대기가 1.8초(그림 10장 이상이면 10초, 예전 0.9·3.5초)라 그만큼 돌린다.
      await page.clock.runFor(10000);
      await h.waitForState(page,()=>document.querySelector('#exam-status').textContent.includes('자동 저장 완료'));
      assert.ok(await page.evaluate(()=>window.__rhwpPerf.metrics['5E.save']?.calls>0),name+': autosave resumes');
      assert.equal(await page.locator('#exam-status').getAttribute('data-error'),'false');
      await page.evaluate(() => {
        const p=window.__rhwpPerf;p.reset();
        const view=document.querySelector('#exam-studio iframe').contentWindow,area=view.rhwpStudio.plugins.deps.getInputHandler().textarea;
        area.dispatchEvent(new view.CompositionEvent('compositionstart',{bubbles:true}));
        area.value='ㅎ';area.dispatchEvent(new view.InputEvent('input',{data:'ㅎ',inputType:'insertCompositionText',isComposing:true,bubbles:true}));
        area.value='';area.dispatchEvent(new view.InputEvent('input',{data:'',inputType:'insertCompositionText',isComposing:true,bubbles:true}));
        area.dispatchEvent(new view.CompositionEvent('compositionend',{data:'',bubbles:true}));
      });
      await page.clock.runFor(300);
      // 12-09: 37d2649b부터 글자만 바뀐 조합(구조 변경 없음)은 그림 정리를 바로 돌리지 않고 자동 저장 때 한 번 한다.
      assert.equal((await page.evaluate(()=>window.__rhwpPerf.metrics))['5E.links']?.calls || 0,0,name+': text-only composition defers the link check');
      await page.clock.runFor(10000);
      const canceled=await page.evaluate(()=>window.__rhwpPerf.metrics);
      assert.equal(canceled['5E.links']?.calls,1,name+': empty/canceled composition resumes maintenance at autosave');
      assert.equal(canceled['5E.list']?.composingCalls || 0,0,name+': cancellation never scans during composition');
      await context.close();console.log(name+': composition deferral, coalescing, cached navigation and resumed autosave passed');
    } finally {await browser.close();}
  }
}).catch(error=>{console.error(error);process.exitCode=1;});
