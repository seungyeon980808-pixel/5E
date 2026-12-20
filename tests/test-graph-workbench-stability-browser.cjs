// Fixed graph source: b1846e849656076b1c0c5da2f82abffff3813eb1:tests/test-graph-workbench-stability-browser.cjs
const { openAiWorkflow } = require('./helpers/graph-entry.cjs');
// Fault injection through the real workbench UI; no provider requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('./helpers/graph-source-signals.cjs').loadPlaywright();
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/graph-reconstruction/linear.json')));
const output = process.env.EVIDENCE_DIR || path.join(__dirname, '../.omo/evidence/graph-workbench-stability');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
fs.mkdirSync(output, { recursive: true });
// 「AI 이미지」 입구는 그림을 만들어 넘긴 뒤 창을 비동기로 연다. 누른 뒤 창이 다 열릴 때까지 기다려야
// 다음 openAiWorkflow가 「닫혀 있음」으로 잘못 읽고 #graph-tool-open을 누르다가, 늦게 열린 이미지 창에 가로막히지 않는다(11-19 CI 214줄).
async function openImageEntry(page) {
  await page.locator('#ai-image-install-open').click();
  await page.waitForFunction(() => { const p = document.querySelector('#ai-image-panel'); return !!p && !p.hidden && !p.inert && p.getClientRects().length > 0; }, undefined, { timeout: 60000 });
}
async function setup(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  await context.addInitScript(({ fixture }) => {
    for (const key of ['5e.preview:5e.tutorial.bannerSeen', '5e.tutorial.bannerSeen']) localStorage.setItem(key, 'true');
    localStorage.setItem('5e.preview:5e.mode', 'pro');
    const listeners = new Set(), states = new Set();
    const mock = window.__stability = { requests: [], pending: [], hold: false, unavailable: false, error: null, interrupts: [] };
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 400, 300);
    ctx.strokeStyle = '#111'; ctx.beginPath(); ctx.moveTo(40, 20); ctx.lineTo(40, 260); ctx.lineTo(360, 260); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(40, 260); ctx.lineTo(360, 80); ctx.stroke(); mock.source = canvas.toDataURL('image/png');
    mock.release = index => {
      const item = mock.pending[index];
      const emit = event => listeners.forEach(fn => fn({ ...event, clientScope: item.request.clientScope }));
      if (item.error) emit({ method: 'turn/completed', params: { turn: { id: item.turnId, status: 'failed', error: { message: item.error } } } });
      else {
        emit({ method: 'item/completed', params: { turnId: item.turnId, item: { type: 'agentMessage', text: JSON.stringify(item.plan) } } });
        emit({ method: 'turn/completed', params: { turn: { id: item.turnId, status: 'completed' } } });
      }
    };
    mock.disconnect = () => states.forEach(fn => fn({ state: 'stopped', message: 'AI connection disconnected', clientScope: mock.requests.at(-1)?.clientScope }));
    window.fiveEDesktop = { web: true, status: async () => ({ login: { loggedIn: true }, server: true }), start: async () => ({ ok: true }), account: async () => ({}),
      models: async () => ({ data: [{ model: mock.unavailable ? 'other-model' : 'gpt-6.1-sol', supportedReasoningEfforts: ['medium'], serviceTiers: [], defaultReasoningEffort: 'medium' }] }),
      onEvent: fn => { listeners.add(fn); return () => listeners.delete(fn); }, onState: fn => { states.add(fn); return () => states.delete(fn); }, onLog: () => () => {},
      setAiTaskShortcutActive() {}, onAiCloseTaskShortcut: () => () => {},
      interrupt: async request => { mock.interrupts.push(request); return { ok: true }; },
      send: async request => {
        mock.requests.push(request);
        const source = JSON.parse(request.text.match(/바인딩을 정확히 복사하고[^\n]*: (\{[^\n]+\})/)[1]);
        const plan = structuredClone(fixture); plan.source = { ...source, plotBox: { x: 40, y: 20, w: 320, h: 240 } }; plan.axes.x.title = '시간';
        const index = mock.pending.length, turnId = 'stability-' + index;
        mock.pending.push({ request, plan, turnId, error: mock.error });
        if (!mock.hold) queueMicrotask(() => mock.release(index));
        return { turnId, threadId: 'thread-' + turnId };
      } };
  }, { fixture });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base + '?mode=pro', { waitUntil: 'networkidle' });
  await openImageEntry(page);
  await openAiWorkflow(page,'graph');
  await page.locator('#ai-image-panel[data-ai-workflow="graph"]').waitFor();
  const png = await page.evaluate(() => window.__stability.source.split(',')[1]);
  await page.locator('#ai-image-panel [data-ai-source-file]').setInputFiles({ name: 'stability.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.locator('#ai-image-panel [data-ai-attachment-list] img').first().waitFor({ state: 'attached' });
  return { context, page, errors };
}
const ui = '#ai-image-panel ';
const count = page => page.locator(ui + '.ai-previews .ai-image-card').count();
const idle = page => page.waitForGraphSignal(() => document.querySelector('#ai-image-panel').dataset.aiBusy !== 'true');
const complete = (page, n) => page.waitForGraphSignal(async n => {
  if (document.querySelectorAll('#ai-image-panel .ai-previews .ai-image-card').length !== n || document.querySelector('#ai-image-panel').dataset.aiBusy === 'true') return false;
  const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
  const saved = await new IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' }).get('workspace');
  const ownerId = document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId, task = saved?.tabs?.find(t => t.id === ownerId);
  return task?.generated?.length === n && task.generated.some(c => c.id === task.selectedCandidateId && c.graphResult);
}, n);
const tabs = page => page.evaluate(async () => (await (new (await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration')).IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' })).get('workspace'))?.tabs);
(async () => {
  const results = [];
  for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
    const requested = process.env.BROWSER_ENGINE || process.env.GRAPH_STABILITY_ENGINE;
    if (requested && requested !== name) continue;
    const browser = await engine.launch();
    let context;
    try {
      const session = await setup(browser);
      context = session.context;
      const { page, errors } = session;
      assert.equal(await page.locator(ui+'.ai-task-delete').count(),0,'Task delete X is removed');
      await page.evaluate(()=>{
        window.__copiedPng=null;
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{const png=await items[0].getType('image/png');window.__copiedPng={type:png.type,size:png.size,header:[...new Uint8Array(await png.arrayBuffer()).subarray(0,8)]};}}});
      });
      const source = await page.evaluate(()=>window.__stability.source);
      const menu=page.locator('.ai-task-context-menu');
      await page.locator(ui+'.ai-task-tab-select').first().click({button:'right'});
      await menu.getByRole('menuitem',{name:'클립보드 복사',exact:true}).click();
      await page.waitForGraphSignal(()=>window.__copiedPng?.size>0);
      assert.equal(await page.evaluate(()=>window.__copiedPng.type),'image/png');
      for (const kind of ['image','graph']) {
        await openAiWorkflow(page,'graph');
        await page.locator('#ai-image-panel[data-ai-workflow="graph"]').waitFor();
        await page.locator(ui+'.ai-task-tab-select').first().click({button:'right'});
        const sourceTaskId=await page.locator(ui+'.ai-task-tab').first().getAttribute('data-tab-id');
        // 552279a9: 하위 메뉴가 없어지고, 그래프 작업대에서는 「이미지 변환으로 보내기」(반대쪽) 단추 하나와 「현 작업대에 추가」(같은 쪽 복사)가 된다.
        await menu.getByRole('menuitem',{name:kind==='image'?'이미지 변환으로 보내기':'현 작업대에 추가',exact:true}).click();
        await page.locator(`#ai-image-panel[data-ai-workflow="${kind}"]`).waitFor();
        await page.waitForGraphSignal(({kind,sourceTaskId})=>document.querySelectorAll('#ai-image-panel .ai-task-tab:not(.ai-task-add)').length===(kind==='image'?1:2)
          && document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId!==sourceTaskId,{kind,sourceTaskId});
        // 10-16(83201a54) 결정: 보조선·지시선 기본값은 「유지」.
        if(kind==='image')assert.equal(await page.locator(ui+'[data-ai-mark-leaders]').inputValue(),'keep','a new image task defaults to keeping guidelines');
        try {
          await page.locator(ui+'.ai-task-tab.is-on .ai-task-tab-select').click({button:'right'});
        } catch (error) {
          await page.screenshot({path:path.join(output,name+'-'+kind+'-menu-failure.png')});
          fs.writeFileSync(path.join(output,name+'-'+kind+'-menu-failure.json'),JSON.stringify(await page.evaluate(()=>({
            panels:[...document.querySelectorAll('.modal-overlay[data-ai-workflow]')].map(panel=>({id:panel.id,hidden:panel.hidden,inert:panel.inert,data:panel.dataset,rows:[...panel.querySelectorAll('.ai-task-tab')].map(row=>({id:row.dataset.tabId,rect:row.getBoundingClientRect().toJSON(),button:[...row.querySelectorAll('button')].map(button=>({rect:button.getBoundingClientRect().toJSON(),style:['display','visibility','width','height','position','flex','content-visibility'].map(key=>[key,getComputedStyle(button).getPropertyValue(key)]),ancestors:[...function*(node){while(node){yield {tag:node.tagName,hidden:node.hidden,inert:node.inert,display:getComputedStyle(node).display,visibility:getComputedStyle(node).visibility};node=node.parentElement;}}(button)]}))}))})),
          })),null,2));
          throw error;
        }
        await menu.getByRole('menuitem',{name:'작업대에서 삭제',exact:true}).click();
        await page.getByRole('dialog',{name:/작업을 삭제할까요\?$/}).getByRole('button',{name:'삭제',exact:true}).click();
        await page.waitForGraphSignal(({kind,sourceTaskId})=>document.querySelectorAll('#ai-image-panel .ai-task-tab:not(.ai-task-add)').length===(kind==='image'?0:1)
          && (kind==='image' || document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId===sourceTaskId),{kind,sourceTaskId});
        // The DOM switches owners before the asynchronous workspace save.
        // Inspect the original owner by ID after its persisted state is ready.
        await page.waitForGraphSignal(async ({sourceTaskId,source})=>{
          const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
          const saved=await new IndexedDBOutputCacheBackend({databaseName:'5e-ai-image-tasks',storeName:'tasks'}).get('workspace');
          return saved?.tabs?.find(t=>t.id===sourceTaskId)?.attachments?.[0]?.data===source;
        },{sourceTaskId,source});
        assert.equal((await tabs(page)).find(t=>t.id===sourceTaskId).attachments[0].data,source,'Deleting the explicit copy retains the source owner');
      }
      await page.locator(ui+'.ai-task-tab-select').first().click({button:'right'});
      const duplicatedSourceId=await page.locator(ui+'.ai-task-tab').first().getAttribute('data-tab-id');
      await menu.getByRole('menuitem',{name:'현 작업대에 추가',exact:true}).click();
      await page.waitForGraphSignal(sourceId=>document.querySelectorAll('#ai-image-panel .ai-task-tab:not(.ai-task-add)').length===2
        && document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId!==sourceId,duplicatedSourceId);
      await page.locator(ui+'.ai-task-tab.is-on .ai-task-tab-select').click({button:'right'});
      await menu.getByRole('menuitem',{name:'작업대에서 삭제',exact:true}).click();
      await page.getByRole('dialog',{name:/작업을 삭제할까요\?$/}).getByRole('button',{name:'삭제',exact:true}).click();
      await page.waitForGraphSignal(sourceId=>document.querySelectorAll('#ai-image-panel .ai-task-tab:not(.ai-task-add)').length===1
        && document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId===sourceId,duplicatedSourceId);
      await page.evaluate(() => { window.__stability.hold = true; });
      await page.observeGraphSignal(() => window.__stability.requests.length === 1, undefined, undefined, async () => { await page.locator(ui + '[data-ai-send]').dblclick(); });
      await openAiWorkflow(page,'image');
      await page.locator('#ai-image-panel[data-ai-workflow="image"]').waitFor();
      assert.equal(await page.locator('.modal-overlay[data-ai-workflow="graph"][data-ai-busy="true"]').count(),1,'Original graph continues in its own controller');
      assert.equal(await page.locator(ui + '.ai-task-tab:not(.ai-task-add)').count(),0,'Image workflow excludes the graph source');
      await page.evaluate(() => window.__stability.release(0));
      await page.waitForGraphSignal(() => document.querySelector('.modal-overlay[data-ai-workflow="graph"]')?.dataset.aiBusy==='false');
      await openAiWorkflow(page,'graph');
      await page.locator('#ai-image-panel[data-ai-workflow="graph"]').waitFor();await complete(page, 1);
      assert.equal(await page.locator(ui+'[data-ai-comments-apply]:not([data-ai-send])').isVisible(),false,'graph restore uses one action');
      assert.deepEqual(await page.locator(ui+'.ai-output-actions > button:not([hidden])').allTextContents(),
        ['저장','클립보드','편집기로 가져오기','캔버스','exam/hwp'],'The approved output actions are retained for graph results (1.7.3 시안 3장: 이름만 바뀜, 「편집기로 가져오기」는 화면에서 맨 끝 칸)');
      assert.equal(await page.locator(ui+'[data-ai-save-selected]').isVisible(),true,'The common graph output action saves a PNG');
      // 결과를 직접 확인한 뒤 읽음 표시까지 저장된 상태를 기준으로 삼는다.
      // 화면에서만 알림이 사라진 시점에는 IndexedDB에 이전 값이 남아 있을 수 있다.
      const owner = await page.locator(ui + '.ai-task-tab.is-on').getAttribute('data-tab-id');
      await page.locator(ui + '.ai-task-tab.is-on .ai-task-tab-select').click();
      await page.waitForGraphSignal(async id => {
        const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
        const saved = await new IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' }).get('workspace');
        const task = saved?.tabs?.find(t => t.id === id);
        return task?.selectedCandidateId && task.resultAttention?.lastReadyCandidateId === task.selectedCandidateId
          && task.resultAttention.pendingCandidateId === null;
      }, owner);
      const beforePng = await tabs(page), requestsBeforePng = await page.evaluate(() => __stability.requests.length);
      fs.writeFileSync(path.join(output,name+'-png-action.json'), JSON.stringify({
        saveDisabled:await page.locator(ui+'[data-ai-save-selected]').isDisabled(),
        copyDisabled:await page.locator(ui+'[data-ai-copy-selected]').isDisabled(),
        candidateSaveHandlers:await page.locator(ui+'.is-ai-active-candidate [data-ai-save-candidate]').count(),
        selectedHasNativeGraph:beforePng.some(tab=>tab.generated?.some(item=>item.id===tab.selectedCandidateId&&item.graphResult&&item.sceneResult)),
      },null,2));
      assert.equal(await page.locator(ui+'[data-ai-save-selected]').isEnabled(),true,'A valid native graph must allow PNG export');
      assert.equal(await page.locator(ui+'[data-ai-copy-selected]').isEnabled(),true,'A valid native graph must allow image copy');
      const [pngDownload] = await Promise.all([page.waitForEvent('download'), page.locator(ui+'[data-ai-save-selected]').click()]);
      assert.match(pngDownload.suggestedFilename(), /\.png$/);
      const pngPath = path.join(output, name+'-selected-graph.png'); await pngDownload.saveAs(pngPath);
      assert.deepEqual([...fs.readFileSync(pngPath).subarray(0,8)],[137,80,78,71,13,10,26,10],'The actual download is a PNG, not renamed SVG bytes');
      const selectedGraph = beforePng.flatMap(tab => tab.generated || []).find(item => item.id === beforePng.find(tab => tab.generated?.some(item => item.id === tab.selectedCandidateId && item.graphResult))?.selectedCandidateId);
      const pixels = await page.evaluate(async ({ png, svg }) => {
        const raster = async src => {
          const img = new Image(); img.src = src; await img.decode();
          const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d'); ctx.drawImage(img,0,0);
          return { width:canvas.width, height:canvas.height, bytes:ctx.getImageData(0,0,canvas.width,canvas.height).data };
        };
        const [output, preview] = await Promise.all([raster(png),raster(svg)]);
        let differences = 0, ink = 0;
        for (let i = 0; i < output.bytes.length; i++) if (output.bytes[i] !== preview.bytes[i]) differences++;
        for (let i = 0; i < output.bytes.length; i += 4) if (output.bytes[i+3] && output.bytes[i]+output.bytes[i+1]+output.bytes[i+2] < 600) ink++;
        return { width:output.width, height:output.height, previewWidth:preview.width, previewHeight:preview.height, differences, ink };
      }, { png:'data:image/png;base64,'+fs.readFileSync(pngPath).toString('base64'),svg:selectedGraph.data });
      fs.writeFileSync(path.join(output,name+'-png-pixels.json'),JSON.stringify(pixels,null,2));
      assert.equal(pixels.width,pixels.previewWidth); assert.equal(pixels.height,pixels.previewHeight);
      assert.equal(pixels.differences,0,'Exported PNG pixels preserve the displayed native graph'); assert.ok(pixels.ink>10,'The output contains the graph, not a blank bitmap');
      assert.deepEqual(await tabs(page),beforePng,'Raster export preserves the editable graph, original and prior candidates');
      assert.equal(await page.evaluate(() => __stability.requests.length),requestsBeforePng,'PNG export does not request another model conversion');
      await page.evaluate(() => { __copiedPng = null; });
      await page.locator(ui+'[data-ai-copy-selected]').click();
      await page.waitForGraphSignal(() => __copiedPng?.size>0);
      assert.equal(await page.evaluate(() => __copiedPng.type),'image/png');
      assert.deepEqual(await page.evaluate(() => __copiedPng.header),[137,80,78,71,13,10,26,10],'The isolated clipboard writer receives actual PNG bytes');
      assert.deepEqual(await tabs(page),beforePng); assert.equal(await page.evaluate(() => __stability.requests.length),requestsBeforePng);
      assert.equal(await page.locator(ui+'[data-ai-selected-output-note]').count(),1);
      assert.equal(await page.locator(ui+'[data-ai-selected-output-note]').isVisible(),false,'restoration diagnostics are shown on request');
      const moreOutputs = page.locator(ui+'.ai-output-more');
      if (!await moreOutputs.evaluate(el => el.open)) await moreOutputs.locator('summary').click();
      await page.locator(ui+'[data-ai-output-details]').click();
      await page.getByRole('dialog',{name:'그래프 복원 상세',exact:true}).getByRole('button',{name:'닫기',exact:true}).click();
      assert.equal(await page.locator(ui+'[data-ai-insert-selected]').textContent(),'편집기로 가져오기');
      assert.equal(await page.locator(ui+'.ai-annotation-toolbar [data-ai-comment-visibility]').count(),1,'comment visibility is adjacent to its creation tools');
      for (const kind of ['image','graph','image','graph']) {
        // 11-07: 이미지↔그래프는 같은 창 안 탭이 아니라 각자의 입구(「AI 이미지」 / 「그래프」)로 오간다.
        await openAiWorkflow(page,kind);
        await page.locator(`#ai-image-panel[data-ai-workflow="${kind}"]`).waitFor();
        assert.equal(await page.locator(ui+'.ai-task-tab:not(.ai-task-add)').count(),kind==='image'?0:1,'Navigation preserves separated task lists');
      }
      const baseline = (await tabs(page)).flatMap(t => t.generated || []).find(g => g.graphResult);
      await page.evaluate(() => { window.__stability.hold = false; window.__stability.error = '429 Too Many Requests'; });
      await page.locator(ui + '[data-ai-send]').click(); await idle(page);
      assert.match(await page.locator(ui + '[data-ai-status]').textContent(), /한도/);
      assert.equal(await count(page), 1); assert.equal(await page.evaluate(() => window.__stability.requests.length), 2);
      assert.deepEqual((await tabs(page)).flatMap(t => t.generated || []).find(g => g.id === baseline.id)?.graphResult, baseline.graphResult);
      await page.evaluate(() => { window.__stability.error = null; window.__stability.hold = true; });
      await page.observeGraphSignal(() => window.__stability.requests.length === 3, undefined, undefined, async () => { await page.locator(ui + '[data-ai-send]').click(); });
      await page.evaluate(() => window.__stability.disconnect()); await idle(page);
      assert.match(await page.locator(ui + '[data-ai-status]').textContent(), /연결/);
      await page.evaluate(() => window.__stability.release(2));
      assert.equal(await count(page), 1);
      await page.reload({ waitUntil: 'networkidle' }); await openImageEntry(page);
      await openAiWorkflow(page,'graph'); await complete(page, 1);
      assert.equal(await page.evaluate(() => window.__stability.requests.length), 0);
      const beforeEditTask = (await tabs(page)).find(t => t.generated?.some(c => c.id === baseline.id));
      assert.equal(beforeEditTask.generated.length, 1);
      // 12-09: 12-05 시안 45로 그래프의 아래 「편집기로 가져오기」는 숨고(css/ai-create.css) 결과 칸 머리줄 「그래프 편집」이 같은 일을 한다.
      await openAiWorkflow(page,'graph');await page.locator(ui + '[data-ai-graph-edit-entry]').click();
      // 11-07 G9: 「편집기로 가져오기」로 연 편집기는 「캔버스로 내보내기」·「한글에 넣기」를 그대로 쓴다(한글 칸이 있을 때만 「한글에 넣기」).
      assert.equal(await page.locator('#gm-send-exam').evaluate(el=>el.hidden),!(await page.locator('#rhwp-exam-workspace').count()),'The exam action follows the shared editor rule');
      assert.equal((await page.locator('#gm-confirm').textContent()).trim(),'캔버스로 내보내기');
      await page.locator('#gm-labelx').fill('보존된 편집');
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        const original = document.fonts.load.bind(document.fonts);
        let started;
        window.__fontGate = { calls: 0, releases: [], release() { return Promise.all(this.releases.splice(0).map(release => release())); }, started: new Promise(resolve => { started = resolve; }) };
        // The candidate renderer loads the normal and italic faces in parallel (workbench-result.js); every held load must be released, not only the last.
        document.fonts.load = (...args) => { window.__fontGate.calls++; started(); return new Promise(resolve => { window.__fontGate.releases.push(() => original(...args).then(resolve)); }); };
      });
      await page.locator('#gm-confirm').click();
      await page.evaluate(() => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Graph preview font loading did not start')), 30000);
        window.__fontGate.started.then(() => { clearTimeout(timer); resolve(); });
      }));
      const oldTask = await page.locator(ui + '.ai-task-tab.is-on').getAttribute('data-tab-id');
      await page.observeGraphSignal(old => {
        const panel=document.querySelector('#ai-image-panel');
        const active=panel?.querySelector('.ai-task-tab.is-on');
        // A temporarily detached panel is not a completed owner switch.
        return active && active.dataset.tabId!==old && panel.dataset.aiWorkflow==='graph';
      }, oldTask, undefined, async () => { await openAiWorkflow(page,'graph'); await page.locator(ui + '[data-ai-task-add]').click(); });
      await page.waitForGraphSignal(async old => {
        const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
        const saved = (await new IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' }).get('workspace'));
        const task = saved?.tabs.find(t => t.id === old), selected = task?.generated?.find(c => c.id === task.selectedCandidateId);
        return task?.generated?.length === 2 && selected?.graphResult?.objects.find(o => o.type === 'coordplane')?.labelX === '보존된 편집';
      }, oldTask);
      const pendingTask = (await tabs(page)).find(t => t.id === oldTask);
      const editedId = pendingTask.selectedCandidateId;
      assert.notEqual(editedId, baseline.id);
      assert.deepEqual(pendingTask.generated[0], beforeEditTask.generated[0], 'The original candidate remains unchanged while the new version renders');
      assert.equal(pendingTask.generated.find(c => c.id === editedId).graphEdit.parentCandidateId, baseline.id);
      try { await page.observeGraphSignal(async ({ownerId, candidateId}) => {
        const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
        const data = (await new IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' }).get('workspace'))?.tabs.find(t => t.id === ownerId)?.generated?.find(c => c.id === candidateId)?.data;
        if(!data?.startsWith('data:image/svg+xml;base64,'))return false;
        const svg=new DOMParser().parseFromString(new TextDecoder().decode(Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0))),'image/svg+xml');
        // Typography splits Korean words across native text nodes; 1.7.1(2e9b611d) 띄어쓰기는 글자 노드가 아니라 가로 간격으로 그린다.
        return !svg.querySelector('parsererror')&&[...svg.querySelectorAll('text')].map(node=>node.textContent).join('').replace(/\s+/g,'').includes('보존된편집');
      }, {ownerId: oldTask, candidateId: editedId}, undefined, async () => { await page.evaluate(() => window.__fontGate.release()); });
      } catch (error) {
        const saved = await tabs(page), candidate = saved.find(t => t.id === oldTask)?.generated?.find(c => c.id === editedId);
        const diagnostic = await page.evaluate(() => ({status:document.querySelector('#ai-image-panel [data-ai-status]')?.textContent,activeOwnerId:document.querySelector('#ai-image-panel .ai-task-tab.is-on')?.dataset.tabId,fontCalls:window.__fontGate.calls}));
        fs.writeFileSync(path.join(output,name+'-owner-render-failure.json'),JSON.stringify({error:error.stack,ownerId:oldTask,candidateId:editedId,diagnostic,tasks:saved,errors},null,2));
        if(candidate?.data?.startsWith('data:image/svg+xml;base64,'))fs.writeFileSync(path.join(output,name+'-owner-render-failure.svg'),Buffer.from(candidate.data.split(',')[1],'base64'));
        await page.screenshot({path:path.join(output,name+'-owner-render-failure.png')});
        throw error;
      }
      assert.equal(await count(page), 0, 'Inactive owner render cannot add a result to the new task.');
      // 11-07 G9: 내보내기로 캔버스에 들어간 그래프는 이 검사 대상이 아니다 — 새로고침 복구 안내가 끼어들지 않게 비운다.
      await page.evaluate(async () => (await import('/js/state.js?v=1.7.0-four-session-integration')).state.update(s => { s.objects = []; s.groups = []; s.selectedIds = []; s.undoStack = []; s.redoStack = []; }));
      await page.reload({ waitUntil: 'networkidle' });
      await openAiWorkflow(page,'graph');
      await page.locator(ui + `[data-tab-id="${oldTask}"] .ai-task-tab-select`).click(); await complete(page, 2);
      const recoveredTask = (await tabs(page)).find(t => t.id === oldTask);
      assert.equal(recoveredTask.selectedCandidateId, editedId);
      assert.deepEqual(recoveredTask.generated[0], beforeEditTask.generated[0]);
      assert.notEqual(recoveredTask.generated.find(c=>c.id===editedId).data,beforeEditTask.generated[0].data,'The edited version has new rendered pixels after the font gate and owner switch');
      assert.equal(recoveredTask.generated.find(c => c.id === editedId).graphResult.objects.find(o => o.type === 'coordplane').labelX, '보존된 편집');
      await page.locator(ui + '[data-ai-graph-edit-entry]').click();
      await page.locator('#graph-modal-overlay').waitFor({state:'visible'});await page.locator('#gm-confirm').click();
      await page.locator('#graph-modal-overlay').waitFor({state:'hidden'});
      const objects = await page.evaluate(async () => (await import('/js/state.js?v=1.7.0-four-session-integration')).state.get().objects);
      assert.equal(objects.find(o => o.type === 'coordplane').labelX, '보존된 편집'); assert(!objects.some(o => o.type === 'image'));
      await page.evaluate(async () => (await import('/js/state.js?v=1.7.0-four-session-integration')).state.update(s => { s.selectedIds = []; }));
      await openAiWorkflow(page,'graph');
      await page.locator('#ai-image-panel').waitFor({state:'visible'});
      await page.locator(ui + `[data-tab-id="${oldTask}"] .ai-task-tab-select`).click(); await complete(page, 2);
      const graphTaskCount=await page.locator(ui+'.ai-task-tab:not(.ai-task-add)').count();
      await page.locator(ui+'.ai-task-tab.is-on .ai-task-tab-select').click({button:'right'});
      // 11-11(552279a9): 하위 메뉴 없이 반대쪽 작업으로 바로 보낸다 — 그래프 작업에서는 「이미지 변환으로 보내기」 하나.
      await menu.getByRole('menuitem',{name:'이미지 변환으로 보내기',exact:true}).click();
      await page.locator('#ai-image-panel[data-ai-workflow="image"]').waitFor();
      // 11-11 작업대 나눔 뒤 이미지 작업대에는 앞 단계에서 생긴 이미지 작업이 남아 있을 수 있다 — 보낸 것이 새로 켜진 작업인지와 개수로 본다.
      await page.waitForGraphSignal(()=>document.querySelector('#ai-image-panel .ai-task-tab.is-on:not(.ai-task-add)'));
      const imageTaskCount=await page.locator(ui+'.ai-task-tab:not(.ai-task-add)').count();
      assert.ok(imageTaskCount>=1,'the sent task opens in the image workbench');
      // 12-09: 작업이 하나면 「전체 선택 · 삭제」 줄이 숨는다(12-06 시안 50①) — 그때는 켜진 작업에서 Delete 키로 지운다.
      if (imageTaskCount > 1) {
        await page.locator(ui+'[data-ai-tab-select-all]').click();
        assert.equal(await page.locator(ui+'.ai-task-tab.is-batch-selected').count(),imageTaskCount,'select all is scoped to image tasks');
        await page.locator(ui+'[data-ai-tab-clear]').click();
      } else {
        await page.locator(ui+'.ai-task-tab.is-on .ai-task-tab-select').focus();
        await page.keyboard.press('Delete');
      }
      await page.getByRole('dialog',{name:/삭제할까요\?$/}).getByRole('button',{name:/^(멈추고 )?삭제$/}).click();
      await page.waitForGraphSignal(()=>document.querySelectorAll('#ai-image-panel .ai-task-tab:not(.ai-task-add)').length===0);
      await openAiWorkflow(page,'graph');
      await page.locator('#ai-image-panel[data-ai-workflow="graph"]').waitFor();
      assert.equal(await page.locator(ui+'.ai-task-tab:not(.ai-task-add)').count(),graphTaskCount,'clearing image tasks preserves graph tasks');
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(output, name + '-stability.png') });
      results.push({ engine: name, duplicateSubmit: 'pass', runningModeChange: 'background retained', repeatedNavigationNoDuplicates:'pass',contextMenuCopySendDelete:'pass', rateLimitPreservesPrior: 'pass', disconnectLateResponse: 'blocked', reloadNoResend: 'pass', pendingEditOwnerAndReload: 'pass', modelCalls: 0 });
    } catch(error){if(context){const p=context.pages()[0];await p.screenshot({path:path.join(output,name+'-round2-failure.png')});fs.writeFileSync(path.join(output,name+'-round2-failure.json'),JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('.modal-overlay[data-ai-workflow]')].map(p=>({id:p.id,hidden:p.hidden,workflow:p.dataset.aiWorkflow,inert:p.inert,style:p.getAttribute('style'),rect:p.getBoundingClientRect().toJSON(),inner:p.querySelector('.modal-ai')?.getAttribute('style'),rows:[...p.querySelectorAll('.ai-task-tab')].map(r=>({id:r.dataset.tabId,style:getComputedStyle(r).display,rect:r.getBoundingClientRect().toJSON()}))}))),null,2));}throw error;} finally { await context?.close(); await browser.close(); }
  }
  assert.ok(results.length, '검사를 실행한 브라우저가 없습니다.');
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(results, null, 2)); console.log(JSON.stringify(results));
})().catch(error => { console.error(error); process.exitCode = 1; });
