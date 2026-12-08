// Fixed graph source: b1846e849656076b1c0c5da2f82abffff3813eb1:tests/test-graph-workbench-browser.cjs
const { openAiWorkflow } = require('./helpers/graph-entry.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('./helpers/graph-source-signals.cjs').loadPlaywright();
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/graph-reconstruction/linear.json')));
fixture.series[0].endpoints = [{index: 1, kind: 'closed', fillLevel: 220, markerSize: 1.2}];
fixture.series[0].lineStyle = 'dashed'; fixture.series[0].dashLength = 1.5; fixture.series[0].dashGap = 0.5;
const output = process.env.EVIDENCE_DIR || path.join(__dirname, '../.omo/evidence/graph-workbench');
fs.mkdirSync(output, { recursive: true });

async function setup(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
  await context.addInitScript(({ fixture }) => {
    localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
    localStorage.setItem('5e.tutorial.bannerSeen', 'true');
    localStorage.setItem('5e.preview:5e.mode', 'pro');
    window.showSaveFilePicker = undefined; window.showDirectoryPicker = undefined;
    const listeners = new Set();
    const mock = window.__graphWorkbench = { requests: [], pending: [], hold: false, unavailable: false, interrupts: 0 };
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 400, 300);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(40, 20); ctx.lineTo(40, 260); ctx.lineTo(360, 260); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(40, 260); ctx.lineTo(120, 140); ctx.lineTo(360, 80); ctx.stroke();
    mock.source = canvas.toDataURL('image/png');
    mock.release = index => {
      const item = mock.pending[index];
      const send = event => listeners.forEach(fn => fn({ ...event, clientScope: item.request.clientScope }));
      send({ method: 'item/completed', params: { turnId: item.turnId, item: { type: 'agentMessage', text: JSON.stringify(item.plan) } } });
      send({ method: 'turn/completed', params: { turn: { id: item.turnId, status: 'completed' } } });
    };
    window.fiveEDesktop = {
      web: true,
      status: async () => ({ login: { loggedIn: true }, server: true }), start: async () => ({ ok: true }), account: async () => ({ rateLimits: {} }),
      models: async () => ({ data: [{ model: mock.unavailable ? 'another-model' : 'gpt-6.1-sol', displayName: 'Test provider', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: ['medium'], serviceTiers: [] }] }),
      onEvent: fn => { listeners.add(fn); return () => listeners.delete(fn); }, onState: () => () => {}, onLog: () => () => {},
      setAiTaskShortcutActive() {}, onAiCloseTaskShortcut: () => () => {},
      interrupt: async () => { mock.interrupts++; return { ok: true, acknowledged: true }; },
      send: async request => {
        mock.requests.push(request);
        const match = request.text.match(/바인딩을 정확히 복사하고[^\n]*: (\{[^\n]+\})/);
        if (!match) throw new Error('Graph request must bind the original source.');
        const source = JSON.parse(match[1]);
        const plan = structuredClone(fixture);
        plan.source = { ...source, plotBox: { x: 40, y: 20, w: 320, h: 240 } };
        plan.axes.x.title = request.attachments.length === 2 ? '편집한 시간' : '시간'; plan.axes.y.title = '속도';
        const turnId = 'graph-test-' + mock.pending.length;
        const index = mock.pending.push({ request, plan, turnId }) - 1;
        if (!mock.hold) queueMicrotask(() => mock.release(index));
        return { turnId, threadId: 'thread-' + turnId };
      },
    };
  }, { fixture });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(String(error)); console.error('pageerror', String(error)); });
  await page.goto(base + '?mode=pro', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('#graph-reconstruction-open').count(), 0, 'Graph restoration uses the shared AI conversion tabs.');
  await page.locator('#ai-image-install-open').click();
  await openAiWorkflow(page,'graph');
  await page.locator('#ai-image-panel [data-ai-workflow="graph"][aria-pressed="true"]').waitFor();
  return { context, page, errors };
}

async function upload(page, name = 'physics-graph.png') {
  const data = await page.evaluate(() => window.__graphWorkbench.source.split(',')[1]);
  await page.locator('#ai-image-panel [data-ai-source-file]').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await page.locator('#ai-image-panel [data-ai-attachment-list] img').first().waitFor({ state: 'attached' });
}
async function result(page, count = 1) {
  try { await page.waitForGraphSignal(count => document.querySelectorAll('#ai-image-panel .ai-previews .ai-image-card').length === count, count, { timeout: 15000 }); } catch (e) { console.error(await page.locator('#ai-image-panel [data-ai-status]').textContent()); await page.screenshot({path:path.join(output,'failure.png')}); throw e; }
  await page.waitForGraphSignal(() => document.querySelector('#ai-image-panel')?.dataset.aiBusy !== 'true');
  await page.waitForGraphSignal(async count => {
    const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
    const panel = document.querySelector('#ai-image-panel');
    const rows = panel?.querySelectorAll('.ai-task-tab.is-on');
    if (rows?.length !== 1) return false;
    const { tabId: ownerId, aiWorkspaceLink: scope } = rows[0].dataset;
    const selectedOwner = JSON.parse(localStorage.getItem('5e.aiActiveTask.v1') || 'null');
    if (!ownerId || !scope || selectedOwner?.taskId !== ownerId || selectedOwner.scope !== (scope === 'legacy' ? '' : scope)) return false;
    const databaseName = scope === 'legacy' ? '5e-ai-image-tasks' : '5e-ai-image-tasks-' + scope;
    const saved = await new IndexedDBOutputCacheBackend({ databaseName, storeName: 'tasks' }).get('workspace');
    const task = saved?.tabs?.find(t => t.id === ownerId);
    return saved?.activeTaskTabId === ownerId && task?.generated?.length === count
      && task.selectedCandidateId === panel.dataset.aiSelectedCandidateId
      && task.generated.some(c => c.id === task.selectedCandidateId && c.graphResult);
  }, count);
}
async function objects(page) {
  return page.evaluate(async () => structuredClone((await import('/js/state.js?v=1.7.0-four-session-integration')).state.get().objects));
}
async function storedTabs(page) {
  return page.evaluate(async () => {
    const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
    const rows = document.querySelectorAll('#ai-image-panel .ai-task-tab.is-on');
    if (rows.length !== 1) throw new Error('Expected exactly one active task owner');
    const { tabId: ownerId, aiWorkspaceLink: scope } = rows[0].dataset;
    const selectedOwner = JSON.parse(localStorage.getItem('5e.aiActiveTask.v1') || 'null');
    if (!ownerId || !scope || selectedOwner?.taskId !== ownerId || selectedOwner.scope !== (scope === 'legacy' ? '' : scope)) throw new Error('Visible task owner and persisted active workspace must agree');
    const databaseName = scope === 'legacy' ? '5e-ai-image-tasks' : '5e-ai-image-tasks-' + scope;
    const saved = await new IndexedDBOutputCacheBackend({ databaseName, storeName: 'tasks' }).get('workspace');
    if (saved?.activeTaskTabId !== ownerId || !saved.tabs.some(task => task.id === ownerId)) throw new Error('Active owner must exist in its exact workspace record');
    return saved.tabs;
  });
}

(async () => {
  const summary = [];
  for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await engine.launch({ headless: true });
    try {
      const { context, page, errors } = await setup(browser);
      await upload(page);
      await page.locator('#ai-image-panel .ai-compare-menu summary').click();
      await page.locator('#ai-image-panel [data-ai-layout-mode="side-by-side"]').click();
      await page.locator('#ai-image-panel .ai-original-pane [title="이미지 제거"]').click();
      // 11-11: 맥 기본 확인창 대신 5E 확인창(showConfirm, ui-dialogs.js) — 「빼기」를 누른다.
      await page.getByRole('alertdialog', { name: '이미지 빼기', exact: true }).getByRole('button', { name: '빼기', exact: true }).click();
      await page.waitForGraphSignal(() => document.querySelector('#ai-image-panel')?.dataset.aiStage === 'empty');
      const emptyPanes = await page.locator('#ai-image-panel').evaluate(panel => {
        const bounds = selector => { const b=panel.querySelector(selector).getBoundingClientRect(); return {top:b.top,bottom:b.bottom,height:b.height}; };
        return {source:bounds('.ai-original-pane .ai-reference-list'),result:bounds('.ai-result-pane .ai-previews'),heads:[...panel.querySelectorAll('.ai-pane-head')].map(n=>n.getBoundingClientRect().height)};
      });
      assert.ok(Math.abs(emptyPanes.source.top-emptyPanes.result.top)<=1,'empty viewports begin at the same height');
      assert.ok(Math.abs(emptyPanes.source.bottom-emptyPanes.result.bottom)<=1,'empty viewports have equal height');
      assert.ok(Math.abs(emptyPanes.heads[0]-emptyPanes.heads[1])<=1,'empty source/result headers reserve equal space');
      await page.screenshot({path:path.join(output,name+'-empty-aligned.png'),animations:'disabled'});
      await upload(page);
      const guards = await page.evaluate(async plan => {
        const {buildWorkbenchGraph, validateWorkbenchGraph} = await import('/js/graph/workbench-result.js?v=1.7.0-four-session-integration');
        const result = buildWorkbenchGraph(plan, plan.source);
        const invalid = [ {...result, schema:'unknown'}, {...result, objects:[null]}, {...result, source:{...result.source, hash:'wrong-source'}} ];
        return invalid.map(value=>{try{validateWorkbenchGraph(value);return false;}catch(error){return error instanceof Error && !(error instanceof TypeError);}});
      }, fixture);
      assert.deepEqual(guards, [true,true,true]);
      assert(await page.locator('#ai-image-panel [data-ai-model]').isHidden());
      // 11-11 AI 창 개편: 요청 칸([data-ai-input])은 숨고, 보이는 대화 칸 글이 실행 직전에 요청으로 옮겨진다(js/ai-panel.js composeRequestFromChat).
      await page.locator('#ai-image-panel [data-ai-chat-input]').fill('B의 점선을 더 굵게');
      await page.locator('#ai-image-panel [data-ai-send]').click();
      await result(page);
      assert.equal((await objects(page)).length, 0, 'Reconstruction must not insert into the page yet.');
      const rendering = await page.evaluate(async plan => {
        const {buildNativeGraph}=await import('/js/graph/native-graph.js?v=1.7.0-four-session-integration');
        const {renderFuncgraph}=await import('/js/render/coordplane.js?v=1.7.0-four-session-integration');
        const r=buildNativeGraph(plan), obj=r.objects.find(o=>o.type==='funcgraph');
        const cap=o=>renderFuncgraph(o).querySelector('path')?.getAttribute('stroke-linecap');
        const gray=renderFuncgraph(obj).querySelector('[data-graph-endpoint]')?.getAttribute('fill');
        const mixed=renderFuncgraph({...obj,markerShape:'circle'});const dotsCount=mixed.querySelectorAll('circle').length;const radius=mixed.querySelector('[data-graph-endpoint]').getAttribute('r');
        return {gray,dotsCount,pointCount:obj.points.length,radius,dashed:cap(obj),ordinary:cap({...obj,reconstruction:null}),dots:cap({...obj,dashPattern:[0,1]}),odd:cap({...obj,dashPattern:[1,1,0]})};
      },fixture);
      assert.equal(rendering.dotsCount,rendering.pointCount,'Individual override must not duplicate the global point');assert.equal(Number(rendering.radius),1.2);assert.equal(rendering.gray,'#dcdcdc');assert.equal(rendering.dashed,'butt');assert.equal(rendering.ordinary,'round');assert.equal(rendering.dots,'round');assert.equal(rendering.odd,'round');
      const request = await page.evaluate(() => window.__graphWorkbench.requests[0]);
      assert.equal(request.model, 'gpt-6.1-sol'); assert.equal(request.effort, 'medium');
      assert.equal(request.purpose, 'scene'); assert.match(request.text, /B의 점선을 더 굵게/);
      await page.locator('#ai-image-panel .ai-compare-menu summary').click();
      await page.locator('#ai-image-panel [data-ai-compare]').click();
      await page.locator('#ai-image-panel [role="slider"]').waitFor();
      const slider = page.locator('#ai-image-panel [role="slider"]');
      const box = await slider.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2); await page.mouse.up();
      assert.notEqual(await slider.getAttribute('aria-valuenow'), '50', 'Dragging must move the shared wipe boundary.');
      await page.screenshot({ path: path.join(output, name + '-comparison.png') });
      await page.locator('#ai-image-panel .ai-compare-menu summary').click();
      await page.locator('#ai-image-panel [data-ai-layout-mode="side-by-side"]').click();
      assert.equal(await slider.isVisible(), false, 'Choosing a comparison layout closes the wipe view.');
      const originalTask = (await storedTabs(page)).find(t => t.generated?.some(c => c.graphResult));
      assert.equal(originalTask.generated.length, 1);
      const originalCandidate = originalTask.generated[0];
      // 11-07 G9: 결과 위 「그래프 세부 편집」 대신 아래 「편집기로 가져오기」 — 누르거나 결과를 두 번 누르면 AI 창을 닫고 그래프 편집기가 열린다.
      assert.equal(await page.locator('#ai-image-panel [data-ai-graph-edit]:visible').count(),0,'no badge above the graph result');
      assert.equal((await page.locator('#ai-image-panel [data-ai-insert-selected]').textContent()).trim(),'편집기로 가져오기');
      await page.locator('#ai-image-panel .ai-previews img').first().dblclick();
      // 결과 그림 두 번 누르기 = 「편집기로 가져오기」.
      await page.locator('#graph-modal-overlay').waitFor({state:'visible'});
      await page.locator('#ai-image-panel').waitFor({state:'hidden'});
      await page.locator('#gm-cancel').click();
      await page.locator('#graph-modal-overlay').waitFor({state:'hidden'});
      // 12-09: 12-05 시안 45로 그래프의 아래 「편집기로 가져오기」는 숨고(css/ai-create.css) 결과 칸 머리줄 「그래프 편집」이 같은 일을 한다.
      await openAiWorkflow(page,'graph');await page.locator('#ai-image-panel [data-ai-graph-edit-entry]').click();
      const toolbar=await page.locator('.gm-preview-toolbar').evaluate(node=>{
        const selectors=['select[data-trace-view]','[data-trace-import]','[data-trace-zoom-toggle]','#gm-send-exam','#gm-confirm'];
        return selectors.map(selector=>{const element=node.querySelector(selector),b=element.getBoundingClientRect();return {selector,top:b.top,bottom:b.bottom,left:b.left,right:b.right};}).filter(b=>b.right>b.left);
      });
      fs.writeFileSync(path.join(output,name+'-toolbar.json'),JSON.stringify(toolbar,null,2));
      // 11-07 G3: 위쪽 줄에 AI 입구 두 개가 더해져 내보내기 단추는 둘째 줄(시안 h-empty). 줄마다 겹치지 않는다.
      const rows=[toolbar.filter(b=>!['#gm-send-exam','#gm-confirm'].includes(b.selector)),toolbar.filter(b=>['#gm-send-exam','#gm-confirm'].includes(b.selector))].filter(r=>r.length);
      for(const row of rows){assert.ok(Math.max(...row.map(b=>b.top))-Math.min(...row.map(b=>b.top))<=4,'graph controls of one group share one row');assert.ok(row.every((b,index)=>index===0 || b.left>=row[index-1].right),'toolbar controls do not overlap');}
      await page.screenshot({path:path.join(output,name+'-compact-editor.png')});
      await page.locator('#gm-labelx').fill('취소할 제목');
      await page.locator('#gm-cancel').click();
      assert.equal((await objects(page)).length, 0);
      await openAiWorkflow(page,'graph');await page.locator('#ai-image-panel [data-ai-graph-edit-entry]').click();
      await page.locator('#gm-labelx').fill('편집한 시간');
      await page.locator('#gm-tab-func-btn').click();await page.locator('#gm-chips [data-series-index="0"]').click();
      await page.locator('#gm-point-detail summary').click();
      assert.equal(await page.locator('#gm-endpoints').inputValue(),'2:채움:220:1.2');
      await page.locator('#gm-endpoints').fill('2:채움:128:0.8');await page.locator('#gm-endpoints').dispatchEvent('change');
      await page.observeGraphSignal(() => document.querySelector('#ai-image-panel [data-ai-status]')?.textContent.includes('편집을 적용'), undefined, undefined, async () => { await page.locator('#gm-confirm').click(); });
      await page.waitForGraphSignal(async taskId => {
        const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
        const tabs = (await new IndexedDBOutputCacheBackend({ databaseName: '5e-ai-image-tasks', storeName: 'tasks' }).get('workspace'))?.tabs;
        const task = tabs?.find(t => t.id === taskId), selected = task?.generated?.find(c => c.id === task.selectedCandidateId);
        return task?.generated?.length === 2 && selected?.graphResult?.objects?.find(o => o.type === 'coordplane')?.labelX === '편집한 시간';
      }, originalTask.id);
      await result(page, 2);
      const editedTask = (await storedTabs(page)).find(t => t.id === originalTask.id);
      const editedCandidate = editedTask.generated.find(c => c.id === editedTask.selectedCandidateId);
      assert.deepEqual(editedTask.generated[0], originalCandidate, 'Edit preserves the entire original candidate, including pixels and review logs');
      assert.notEqual(editedCandidate.id, originalCandidate.id);
      assert.equal(editedCandidate.graphEdit.parentCandidateId, originalCandidate.id);
      await page.screenshot({ path: path.join(output, name + '-edited.png') });
      const storedMarker = await page.evaluate(async({taskId, candidateId})=>{
        const {IndexedDBOutputCacheBackend}=await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
        const tabs=(await new IndexedDBOutputCacheBackend({databaseName:'5e-ai-image-tasks',storeName:'tasks'}).get('workspace'))?.tabs;
        return tabs?.find(t=>t.id===taskId)?.generated?.find(c=>c.id===candidateId)?.graphResult?.objects?.find(o=>o.type==='funcgraph')?.endpointMarkers;
      }, {taskId: originalTask.id, candidateId: editedCandidate.id});
      assert.deepEqual(storedMarker,[{index:1,kind:'closed',fillLevel:128,markerSize:0.8}]);
      // 「캔버스로 내보내기」로 넣은 수정본은 지우고, AI 창으로 돌아가 이어서 요청한다.
      await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); state.update(s => { s.objects = []; s.groups = []; s.selectedIds = []; s.undoStack = []; s.redoStack = []; }); });
      await openAiWorkflow(page,'graph');
      await page.locator('#ai-image-panel [data-ai-send]').click();
      await result(page, 3);
      const revisedTask = (await storedTabs(page)).find(t => t.id === originalTask.id);
      assert.deepEqual(revisedTask.generated.slice(0, 2), editedTask.generated, 'Provider revision preserves both prior independent versions');
      const revised = await page.evaluate(() => window.__graphWorkbench.requests[1]);
      assert.equal(revised.attachments.length, 2, 'Revision receives both the original and current edited graph.');
      assert.match(revised.attachments[1].data, /^data:image\/png;base64,/);
      assert.notEqual(revised.attachments[0].data, revised.attachments[1].data);
      assert.match(revised.text, /사용자가 편집한 현재 그래프/);
      // 묶음 ZIP 내보내기는 2026-10-16(83201a54)에 없어졌다. 지금은 아래 버튼 줄의 저장 버튼이 선택한 결과를 PNG로 내려받는다.
      let download;
      try {
        [download] = await Promise.all([page.waitForEvent('download'), page.locator('#ai-image-panel [data-ai-save-selected]').click()]);
      } catch (error) {
        const diagnostic = await page.evaluate(() => ({status:document.querySelector('#ai-image-panel [data-ai-status]')?.textContent,busy:document.querySelector('#ai-image-panel')?.dataset.aiBusy,saveDisabled:document.querySelector('#ai-image-panel [data-ai-save-selected]')?.disabled}));
        fs.writeFileSync(path.join(output, name + '-save-failure.json'), JSON.stringify({error:error.stack,diagnostic,tasks:await storedTabs(page),errors},null,2));
        await page.screenshot({path:path.join(output,name+'-save-failure.png')});
        throw error;
      }
      assert.match(download.suggestedFilename(), /\.png$/);
      const selectedPng=path.join(output,name+'-selected-graph.png');await download.saveAs(selectedPng);
      assert.equal(fs.readFileSync(selectedPng).subarray(1,4).toString('latin1'),'PNG','Selected graph saves as a real PNG');
      await page.reload({ waitUntil: 'networkidle' }); await require('./helpers/rhwp-exam.cjs').declineRecovery(page); /* 12-02 F165: 새로 고치기 직전 편집이 자동 저장에 남아 켤 때 그림 복구를 묻는다 — 빈 캔버스로 넘긴다 */
      await page.locator('#ai-image-install-open').click();
      await openAiWorkflow(page,'graph');
      await result(page, 3);
      const recoveredTask = (await storedTabs(page)).find(t => t.id === originalTask.id);
      assert.deepEqual(recoveredTask.generated, revisedTask.generated);
      assert.equal(recoveredTask.selectedCandidateId, revisedTask.selectedCandidateId);
      assert.equal(await page.evaluate(() => window.__graphWorkbench.requests.length), 0, 'Recovered results must not resend.');
      await page.locator('#ai-image-panel [data-ai-graph-edit-entry]').click();
      await page.locator('#ai-image-panel').waitFor({state:'hidden'});
      await page.locator('#graph-modal-overlay').waitFor({state:'visible'});
      assert.equal((await page.locator('#gm-confirm').textContent()).trim(),'캔버스로 내보내기');
      await page.locator('#gm-confirm').click();
      await page.waitForGraphSignal(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); return state.get().objects.some(o => o.type === 'coordplane'); });
      const inserted = await objects(page);
      assert(inserted.some(o => o.type === 'coordplane' && o.labelX === '편집한 시간'));
      assert(inserted.some(o => o.type === 'funcgraph'));
      assert(inserted.some(o=>o.type==='funcgraph' && o.endpointMarkers?.some(e=>e.fillLevel===220)));
      assert(!inserted.some(o => o.type === 'image'), 'Insertion must contain native editable objects.');
      await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); const { undo } = await import('/js/transform.js?v=1.7.0-four-session-integration'); undo(state); });
      assert.equal((await objects(page)).length, 0);
      await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); const { redo } = await import('/js/transform.js?v=1.7.0-four-session-integration'); redo(state); });
      assert.equal((await objects(page)).length, inserted.length);
      await page.locator('#file-menu-btn').click(); await page.locator('#project-save').click();
      const projectDownload = page.waitForEvent('download');
      const explicit = page.locator('#project-save-download');
      if (await explicit.isVisible().catch(()=>false)) await explicit.click(); else await page.getByRole('button', {name:'저장',exact:true}).click();
      const projectPath = path.join(output, name + '-editable-graph.5e');
      await (await projectDownload).saveAs(projectPath);
      await page.reload({waitUntil:'networkidle'}); await require('./helpers/rhwp-exam.cjs').declineRecovery(page);
      await page.locator('#file-menu-btn').click();
      const chooser = page.waitForEvent('filechooser'); await page.locator('#project-open').click();
      await (await chooser).setFiles(projectPath); await page.observeGraphSignal(async()=> (await import('/js/state.js?v=1.7.0-four-session-integration')).state.get().objects.some(o=>o.type==='funcgraph'), undefined, undefined, async () => { await page.getByRole('button', {name:'열기',exact:true}).click(); });
      const reopened = await objects(page);
      assert.equal(reopened.find(o=>o.type==='coordplane').labelX, '편집한 시간');
      assert.deepEqual(reopened.find(o=>o.type==='funcgraph').mathPoints, inserted.find(o=>o.type==='funcgraph').mathPoints);
      assert(!reopened.some(o=>o.type==='image'));
      assert.deepEqual(errors, []);
      summary.push({ engine: name, basic: 'passed', wipe: 'passed', draftCancel: 'passed', edit: 'passed', recovery: 'passed', svg: 'passed', nativeInsert: 'passed', undoRedo: 'passed', projectSaveReopen: 'passed' });
      await context.close();

      const cancelled = await setup(browser);
      await upload(cancelled.page);
      await cancelled.page.screenshot({path:path.join(output,name+'-cancel-start.png')});
      await cancelled.page.evaluate(() => { window.__graphWorkbench.hold = true; });
      await cancelled.page.observeGraphSignal(() => window.__graphWorkbench.requests.length === 1, undefined, undefined, async () => { await cancelled.page.locator('#ai-image-panel [data-ai-send]').click(); });
      await cancelled.page.observeGraphSignal(() => document.querySelector('#ai-image-panel').dataset.aiBusy !== 'true', undefined, undefined, async () => { await cancelled.page.locator('#ai-image-panel [data-ai-interrupt]').click(); });
      await cancelled.page.observeGraphSignal(() => window.__graphWorkbench.interrupts === 1, undefined, undefined, async () => { await cancelled.page.evaluate(() => window.__graphWorkbench.release(0)); });
      assert.equal(await cancelled.page.locator('#ai-image-panel .ai-previews .ai-image-card').count(), 0);
      await cancelled.page.evaluate(() => { window.__graphWorkbench.unavailable = true; window.__graphWorkbench.hold = false; });
      await cancelled.page.observeGraphSignal(() => document.querySelector('#ai-image-panel [data-ai-status]').dataset.kind === 'error', undefined, undefined, async () => { await cancelled.page.locator('#ai-image-panel [data-ai-send]').click(); });
      assert.equal(await cancelled.page.evaluate(() => window.__graphWorkbench.requests.length), 1, 'Missing fixed model must never fall back.');
      await cancelled.page.evaluate(() => { window.__graphWorkbench.unavailable = false; });
      await cancelled.page.locator('#ai-image-panel [data-ai-send]').click();
      await result(cancelled.page);
      await openAiWorkflow(cancelled.page,'image');
      await cancelled.page.waitForGraphSignal(() => document.querySelector('#ai-image-panel')?.dataset.aiWorkflow === 'image');
      assert.equal(await cancelled.page.locator('#ai-image-panel .ai-previews .ai-image-card').count(), 0, 'Switching workflows keeps the old result in its own task.');
      assert.equal(await cancelled.page.locator('#ai-image-panel [data-ai-connection-dialog]').isVisible(),false, 'Connection metadata stays outside the restored workbench layout.');
      // 시안 v6(506f30bf): 오른쪽 탭 줄은 숨고 대화 칸이 늘 열려 있다. 모델 고르기 줄도 숨김(Sol 기본) — 값과 눌림 상태만 본다.
      const imageModel=cancelled.page.locator('#ai-image-panel [data-ai-model-choice="sol"]');
      assert.equal(await imageModel.isEnabled(),true);
      assert.equal(await imageModel.getAttribute('aria-pressed'),'true');assert.equal(await cancelled.page.locator('#ai-image-panel [data-ai-model]').inputValue(),'gpt-6.1-sol');
      assert.equal(await cancelled.page.locator('#ai-image-panel [data-ai-workflow="image"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await cancelled.page.locator('#ai-image-panel .ai-task-tab-select').count(), 0, 'Empty workflow has no synthetic tasks.');
      await openAiWorkflow(cancelled.page,'graph');
      await cancelled.page.waitForGraphSignal(() => document.querySelector('#ai-image-panel')?.dataset.aiWorkflow === 'graph');
      await result(cancelled.page);
      assert.equal(await cancelled.page.locator('#ai-image-panel .ai-task-tab-select').count(), 1, 'Returning restores the original graph owner.');
      assert.deepEqual(cancelled.errors, []);
      summary.push({ engine: name, cancellation: 'passed', lateResult: 'blocked', unavailableModel: 'blocked without fallback', retry: 'passed', workflowIsolation: 'passed' });
      await cancelled.context.close();

      const batch = await setup(browser);
      const encoded = await batch.page.evaluate(() => window.__graphWorkbench.source.split(',')[1]);
      await batch.page.observeGraphSignal(() => document.querySelectorAll('#ai-image-panel .ai-task-tab-select').length === 2, undefined, undefined, async () => { await batch.page.locator('#ai-image-panel [data-ai-source-file]').setInputFiles([
        { name: 'physics-one.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') },
        { name: 'physics-two.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') },
      ]); });
      // 12-09: 12-08(657d492c)부터 두 장째는 숨은 새 작업대로 나뉘고, 숨은 작업대는 모델 목록을 동시 변환 직전에 읽는다 — 보이는 창만 기다리고, 아래 batchRequests가 두 요청 모두 sol인지 본다.
      await batch.page.waitForGraphSignal(() => [...document.querySelectorAll('#ai-image-panel [data-ai-model]')].every(select => select.value === 'gpt-6.1-sol'));
      await batch.page.locator('#ai-image-panel .ai-task-tab-select').first().click();
      await batch.page.locator('#ai-image-panel .ai-task-tab-select').nth(1).click({ modifiers: ['Meta'] });
      try { await batch.page.observeGraphSignal(() => window.__graphWorkbench.requests.length === 2, undefined, undefined, async () => { await batch.page.locator('#ai-image-panel [data-ai-send]').click(); });
      } catch (error) {
        const diagnostic=await batch.page.evaluate(()=>({requests:window.__graphWorkbench.requests,selectionCount:document.querySelector('#ai-image-panel [data-ai-selection-count]')?.textContent,queue:document.querySelector('#ai-image-panel [data-ai-workspace-batch]')?.textContent,status:document.querySelector('#ai-image-panel [data-ai-status]')?.textContent,rows:[...document.querySelectorAll('#ai-image-panel .ai-task-tab')].map(row=>({dataset:{...row.dataset},text:row.textContent})),models:[...document.querySelectorAll('[data-ai-model]')].map(select=>({value:select.value,disabled:select.disabled}))}));
        fs.writeFileSync(path.join(output,name+'-batch-failure.json'),JSON.stringify({error:error.stack,diagnostic,tasks:await storedTabs(batch.page),errors:batch.errors},null,2));
        await batch.page.screenshot({path:path.join(output,name+'-batch-failure.png')});throw error;
      }
      await batch.page.waitForGraphSignal(() => [...document.querySelectorAll('#ai-image-panel .ai-task-tab')].filter(row=>row.dataset.workState === 'completed').length === 2);
      const batchRequests = await batch.page.evaluate(() => window.__graphWorkbench.requests);
      assert(batchRequests.every(r => r.model === 'gpt-6.1-sol' && r.effort === 'medium' && r.purpose === 'scene'));
      assert.notEqual(batchRequests[0].clientScope, batchRequests[1].clientScope);
      for (let index = 0; index < 2; index++) {
        await batch.page.locator('#ai-image-panel .ai-task-tab-select').nth(index).click();
        await result(batch.page);
        assert(await batch.page.locator('#ai-image-panel [data-ai-insert-selected]').isEnabled());
      }
      await batch.page.screenshot({ path: path.join(output, name + '-batch.png') });
      assert.deepEqual(batch.errors, []);
      summary.push({ engine: name, batchTwoTasks: 'passed', scopedOwnership: 'passed' });
      await batch.context.close();
      const inputFlows = await setup(browser);
      await inputFlows.page.observeGraphSignal(() => document.querySelectorAll('#ai-image-panel .ai-task-tab-select').length === 1 && document.querySelector('#ai-image-panel .ai-task-tab-title')?.textContent.includes('drop-physics'), undefined, undefined, async () => { await inputFlows.page.evaluate(async () => {
        const binary = atob(window.__graphWorkbench.source.split(',')[1]);
        const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
        const data = new DataTransfer(); data.items.add(new File([bytes], 'drop-physics.png', {type:'image/png'}));
        document.querySelector('#ai-image-panel').dispatchEvent(new DragEvent('drop', {bubbles:true,cancelable:true,dataTransfer:data}));
      }); });
      await inputFlows.page.observeGraphSignal(() => document.querySelectorAll('#ai-image-panel .ai-task-tab-select').length === 2, undefined, undefined, async () => { await inputFlows.page.evaluate(() => {
        const binary = atob(window.__graphWorkbench.source.split(',')[1]);
        const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
        window.fiveEAiPasteTargetOverride = () => true; // 1.7.3: 실제로는 원본이 빈 칸 위에서만 받는다 — 여기서는 붙인 그림이 작업이 되는지만 본다
        const data = new DataTransfer(); data.items.add(new File([bytes], 'paste-physics.png', {type:'image/png'}));
        document.querySelector('#ai-image-panel').dispatchEvent(new ClipboardEvent('paste', {bubbles:true,cancelable:true,clipboardData:data}));
      }); });
      assert.equal(await inputFlows.page.locator('#ai-image-panel [data-ai-workflow="graph"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await inputFlows.page.evaluate(() => window.__graphWorkbench.requests.length), 0);
      assert.deepEqual(inputFlows.errors, []);
      summary.push({engine:name, fileInput:'passed', dropInput:'passed', clipboardInput:'passed', noAutomaticSend:'passed'});
      await inputFlows.context.close();
    } finally { await browser.close(); }
  }
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
