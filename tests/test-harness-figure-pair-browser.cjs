const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const plan = require('./fixtures/ai-graph-native/force-time-17.json');

(async () => {
  for (const engine of ['chromium', 'webkit'].filter(x => !process.env.BROWSER_ENGINE || process.env.BROWSER_ENGINE === x)) {
    const browser = await playwright[engine].launch();
    try {
      const page = await browser.newPage({viewport:{width:1512,height:949}});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(9000);
      const url = new URL(process.env.PREVIEW_URL || 'http://127.0.0.1:62759/');
      url.searchParams.set('harness','1');
      await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
      await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.work, null, {timeout:30000});
      const f = page.frameLocator('#harness-workspace iframe');
      const work = f.locator('#work');
      await page.evaluate(() => {
        window.edited = [];
        window.addEventListener('message', event => {
          if (event.data?.action !== 'figure-edit-graph') return;
          event.stopImmediatePropagation();
          const {graph,channel,requestId} = event.data;
          window.edited.push(graph.id);
          event.source.postMessage({channel,requestId,action:'figure-ready',cancelled:true}, location.origin);
        },true);
      });
      await work.evaluate(() => {
        const h = window.__harness;
        h.X.addQuestion(h.work);
        const q = h.work.questions.at(-1);
        q.ask = '그림 (가)와 (나)를 비교하시오.';
        q.blocks = ['(가)','(나)'].map((label,i) => {
          const canvas=document.createElement('canvas');
          canvas.width=600; canvas.height=i?540:200;
          return {kind:'figure',id:'b'+i,label,layout:'세로',figure:{data:canvas.toDataURL()}};
        });
        q.figureSpecs=[{kind:'figure',slot:'(가)',by:'agent',description:'이전 요청'},{kind:'graph',blockId:'b1',editable:true,done:true,description:'거리'}];
        q.authoring={...q.authoring, figures:[{blockId:'b1',graph:{id:'graph1'}}]};
        h.showView('work'); h.render();
      });
      const loading = await work.evaluate(async () => {
        const { createPaperView } = await import('./view/paper.js');
        const { syncLoading } = await import('./inline-review.js');
        const q = structuredClone(window.__harness.work.questions.at(-1));
        q.figureSpecs = [{ blockId:'b0', pending:true }];
        const state = { session:{splitIntroAndAsk:()=>null, figurePair:window.__harness.X.figurePair, drawingQ:new Set([q.id])} };
        const box = document.createElement('div');
        box.className = 'kq';
        box.style.width = '320px';
        box.innerHTML = createPaperView({state,E:String}).paperHtml(q);
        document.body.append(box);
        try {
          syncLoading();
          const pair = box.querySelector('.fig-pair');
          const bar = pair.querySelector('.ai-loading-stages');
          const compact = getComputedStyle(pair.querySelector('.ai-loading-meta')).display;
          const inside = bar.scrollWidth <= bar.clientWidth;
          const cells = pair.querySelectorAll(':scope > :is(img,.ir-loading)').length;
          box.style.width = '820px';
          return [cells, inside, compact, getComputedStyle(pair.querySelector('.ai-loading-meta')).display !== 'none'];
        } finally { box.remove(); syncLoading(); }
      });
      assert.deepEqual(loading, [2, true, 'none', true]);
      for (const tab of ['review','sheet']) {
        await f.locator('#seg [data-tab="'+tab+'"]').click();
        const pair=f.locator('#t-'+tab+' .fig-pair');
        await pair.waitFor();
        if(tab==='sheet'){
          await f.locator('.csat-page .csat-col .fig-pair').waitFor();
          assert.equal(await f.locator('.csat-page .csat-col').count(),2);
          assert.equal(await f.locator('.csat-head em').innerText(),'제4교시');
        }
        if(tab==='review'){
          assert.equal(await f.locator('#t-review [data-draw]').count(),0);
          await pair.locator('img').last().click();
          await f.locator('.ir-box').getByText('근거',{exact:true}).click();
          await f.locator('#evpop').waitFor({state:'visible'});
          await f.locator('#evpop .x').click();
          await pair.locator('img').last().dblclick();
          await page.waitForFunction(()=>window.edited.length===1);
          await page.waitForTimeout(400);
          assert.equal(await f.locator('#evpop').isVisible(),false);
          assert.deepEqual(await page.evaluate(()=>window.edited),['graph1']);
          await page.evaluate(()=>{window.edited=[];});
        }
        assert.deepEqual(await pair.locator('.fig-caption').allTextContents(),['(가)','(나)']);
        for (const width of [1512,1050]) {
          await page.setViewportSize({width,height:949});
          const metrics=await pair.evaluate(async el=>{
            await Promise.all([...el.querySelectorAll('img')].map(i=>i.decode()));
            const [a,b,c,d]=[...el.children].map(x=>x.getBoundingClientRect());
            return [a.width-b.width,a.y+a.height/2-b.y-b.height/2,c.top-d.top,b.left-a.right-10*(Number(el.closest(".csat-page")?.style.zoom)||1),el.scrollWidth-el.clientWidth];
          });
          assert(metrics.every(v=>Math.abs(v)<0.1),JSON.stringify(metrics));
        }
      }
      await f.locator('#t-sheet .fig-pair img').last().dblclick();
      await page.waitForFunction(()=>window.edited.length>0);
      assert.deepEqual(await page.evaluate(()=>window.edited),['graph1']);
      await work.evaluate(()=>{
        const h=window.__harness;
        h.work.questions.at(-1).blocks[1].figure=null; h.render();
      });
      assert.equal(await f.locator('#t-sheet .fig-pair [data-figslot]').count(),1);
      await work.evaluate(()=>{
        const h=window.__harness;
        h.work.questions.at(-1).blocks.splice(1,0,{kind:'text',text:'중간 설명',id:'intro'}); h.render();
      });
      assert.equal(await f.locator('#t-sheet .fig-pair').count(),0);
      assert.equal(await f.locator('#t-sheet img.fig').count(),1);
      const shape=await page.evaluate(async plan=>{
        const {graphPictureToNative}=await import('/js/ai-engines.js');
        plan.yTicks.push({value:660,label:'660'});
        const result=await graphPictureToNative(plan,{paired:true});
        const plane=result.graph.objects.find(o=>o.type==='coordplane');
        const offset=value=>plane.tickOffY[plane.explicitTicksY.findIndex(t=>t.value===value)].dy;
        return [plane.h/plane.w, result.data.startsWith('data:image/png'),offset(600)>0,offset(660)<0,offset(800)];
      },plan);
      assert.deepEqual(shape,[1,true,true,true,0]);
      assert.deepEqual(errors,[]);
      console.log(engine,'두 그림 정렬·편집·빈칸·본문 순서·그래프 변환 통과');
    } finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
