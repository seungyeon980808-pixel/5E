const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, snapshot} = require('./fixtures/ai-image-label-workflow.cjs');

for (const engine of ['chromium', 'webkit'].filter(n => !process.env.BROWSER_ENGINE || process.env.BROWSER_ENGINE === n)) test(`${engine}: preview AI edits preserve same-origin stable settings and task metadata`, {timeout:90000}, async t => {
  process.env.TASK2_ENGINE = engine;
  const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/preview-storage', engine);
  fs.mkdirSync(evidence, {recursive:true});
  const {page, errors} = await fixture(t,1,evidence,{selectedPartial:true,beforeNavigate:async page => {
    await page.route(url => url.pathname === '/preview/', route => route.fulfill({
      contentType:'text/html',body:fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),
    }));
    await page.addInitScript(() => {
      // Exercise unchanged source modules at the public channel's actual path.
      // The transport and image are synthetic; no user storage is accessed.
      history.replaceState(null, '', '/preview/?mode=pro&mobile=0');
      window.__stableStorage = {
        '5e.aiModel':'gpt-6-sol', '5e.aiEffort':'medium', '5e.aiSpeed':'',
        '5e.aiActiveTask.v1':JSON.stringify({scope:'stable',taskId:'stable-task'}),
        '5e.aiConversationId':'stable-conversation',
        '5e.aiConversationMessages':JSON.stringify([{role:'user',text:'stable-only-message'}]),
        '5e.unified-library.search-pane-open.v1':'false',
        '5e.unified-library.preview-pane-open.v1':'false',
        '5e.library.previewCollapsed':'1',
      };
      for (const [key,value] of Object.entries(window.__stableStorage)) localStorage.setItem(key,value);
      sessionStorage.setItem('5e.aiModelExplicit','gpt-6-sol');
    });
  }});
  const panel=page.locator('#ai-image-panel');
  await panel.locator('[data-ai-model]').evaluate(select => {
    select.value='gpt-6-luna';
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(() => document.querySelector('#ai-image-panel [data-ai-model]').value === 'gpt-6-luna');
  const tabs = await snapshot(page);
  assert.equal(tabs.length,1);
  const result = await page.evaluate(() => ({
    stable:Object.fromEntries(Object.keys(window.__stableStorage).map(key=>[key,localStorage.getItem(key)])),
    expected:window.__stableStorage,
    stableSession:sessionStorage.getItem('5e.aiModelExplicit'),
    previewModel:localStorage.getItem('5e.preview:5e.aiModel'),
    previewSession:sessionStorage.getItem('5e.preview:5e.aiModelExplicit'),
    previewSelection:JSON.parse(localStorage.getItem('5e.preview:5e.aiActiveTask.v1') || 'null'),
    sends:window.__task2.sends.length,
  }));
  fs.writeFileSync(path.join(evidence,'settings.json'),JSON.stringify(result,null,2));
  assert.deepEqual(result.stable,result.expected,'preview edits never overwrite stable values');
  assert.equal(result.stableSession,'gpt-6-sol');
  assert.equal(result.previewModel,'gpt-6-luna');
  assert.equal(result.previewSession,'gpt-6-luna');
  assert.equal(result.previewSelection.taskId,'task-0');
  assert.equal(result.sends,0);
  const library=await page.evaluate(async () => {
    const {createUnifiedLibraryUi}=await import('/js/unified-library-ui.js?v=1.7.0-four-session-integration');
    const ui=createUnifiedLibraryUi({getProvider:()=>null});
    // 1.8.0에서는 미리보기 접기 상태를 새 키에 저장한다. 정식판의 접힌 상태와 분리되어야 한다.
    const previewState = () => ({
      expanded:ui.element.querySelector('.unilib').classList.contains('preview-open'),
      stored:localStorage.getItem('5e.preview:5e.library.previewCollapsed'),
      stable:localStorage.getItem('5e.library.previewCollapsed'),
    });
    const preview = [previewState()];
    ui.element.querySelector('.unilib-preview-heading [data-unilib-preview-toggle]').click();
    preview.push(previewState());
    ui.element.querySelector('.unilib-preview-reopen').click();
    preview.push(previewState());
    return {
      preview,
      foldersExpanded:ui.element.querySelector('[data-unilib-folders-open]').getAttribute('aria-expanded'),
      stableFolders:localStorage.getItem('5e.unified-library.search-pane-open.v1'),
      stablePreview:localStorage.getItem('5e.unified-library.preview-pane-open.v1'),
      // 1.8.0 개편(태그 41): 찾기 칸 접기는 하네스 옆줄(⌘B)을 따라가고 더는 저장하지 않는다 — 단추를 눌러도 어느 키에도 쓰지 않는다.
      previewFolders:(()=>{const b=ui.element.querySelector('[data-unilib-folders-open]');b.click();b.click();return localStorage.getItem('5e.preview:5e.unified-library.search-pane-open.v1');})(),
      stableFoldersAfterToggle:localStorage.getItem('5e.unified-library.search-pane-open.v1'),
      previewPreview:localStorage.getItem('5e.preview:5e.unified-library.preview-pane-open.v1'),
    };
  });
  assert.deepEqual(library,{
    preview:[
      {expanded:true,stored:null,stable:'1'},
      {expanded:false,stored:'1',stable:'1'},
      {expanded:true,stored:'0',stable:'1'},
    ],
    foldersExpanded:'true',stableFolders:'false',stablePreview:'false',
    previewFolders:null,stableFoldersAfterToggle:'false',previewPreview:null,
  });
  fs.writeFileSync(path.join(evidence,'library-settings.json'),JSON.stringify(library,null,2));
  await page.evaluate(() => window.__task2Manager.checkpointForClose());
  // 기존 한 덩어리 기록을 열고, 그림 교체 도중 실패·재시도·손상을 실제 저장소에서 확인한다.
  const split = await page.evaluate(async () => {
    const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
    const options = { databaseName: 'test-task-images', storeName: 'tasks' };
    let backend = new IndexedDBOutputCacheBackend(options);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    function picture(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 512; i += 4) ctx.clearRect(i, i, 3, 3);
      return canvas.toDataURL();
    }
    const first = picture('blue'), second = picture('red');
    const entry = (data, note) => ({ key:'workspace', tabs:[{ generated:[{data}], note }, { attachments:[{data}] }] });
    const raw = () => backend.request('readonly', store => store.getAll());
    const before = entry(first, '처음');
    await backend.request('readwrite', store => store.put(before));
    const legacy = await backend.get('workspace');
    await backend.put(legacy);
    const records = await raw();
    const original = records.find(row => row.data);
    const stored = records.find(row => row.key === 'workspace');
    const saved = [];
    const put = IDBObjectStore.prototype.put;
    let abort = false, failed = false;
    IDBObjectStore.prototype.put = function(value, ...args) {
      const request = put.call(this, value, ...args);
      if (this.transaction.db.name === '5e.preview:' + options.databaseName) {
        saved.push(value.key);
        if (abort && value.key === 'workspace') this.transaction.abort();
      }
      return request;
    };
    try {
      await backend.put(entry(first, '메모'));
      abort = true;
      try { await backend.put(entry(second, '교체')); } catch { failed = true; }
    } finally { IDBObjectStore.prototype.put = put; }
    (await backend.open()).close();
    backend = new IndexedDBOutputCacheBackend(options);
    let opens = 0;
    backend.indexedDB = { open(...args) {
      if (++opens === 1) throw new DOMException('일시적 연결 실패', 'UnknownError');
      return indexedDB.open(...args);
    } };
    const restored = await backend.get('workspace');
    const other = new IndexedDBOutputCacheBackend(options);
    await other.get('workspace');
    const intact = opens === 2 && restored.tabs[0].note === '메모' && restored.tabs[0].generated[0].data === first
      && restored.tabs[1].attachments[0].data === first && (await raw()).length === 2;
    await backend.put(entry(second, '교체'));
    let conflict = false;
    try { await other.put(entry(first, '다른 창')); } catch { conflict = true; }
    (await other.open()).close();
    const all = await backend.getAll();
    const replacement = (await raw()).find(row => row.data);
    const replaced = all.length === 1 && all[0].tabs[1].attachments[0].data === second
      && (await raw()).length === 2 && replacement.key !== original.key;
    await backend.request('readwrite', store => store.delete(replacement.key));
    let missing = false, blocked = false;
    try { await backend.get('workspace'); } catch { missing = true; }
    try { await backend.put({ key:'workspace', tabs:[] }); } catch { blocked = true; }
    const protectedNote = (await raw()).find(row => row.key === 'workspace').tabs[0].note;
    await backend.request('readwrite', store => store.put(replacement));
    const recovered = (await backend.get('workspace')).tabs[0].generated[0].data === second;
    await backend.delete('workspace');
    const empty = !(await raw()).length;
    (await backend.open()).close();
    return {
      migrated: records.length === 2 && legacy.tabs[0].generated[0].data === first && original.data === first
        && !JSON.stringify(stored).includes(first),
      saved: saved.map(key => key === 'workspace' ? '기록' : '그림'), failed, intact, replaced, conflict, missing,
      blocked, protectedNote, recovered, empty,
    };
  });
  assert.deepEqual(split, { migrated:true, saved:['기록','그림','기록'], failed:true, intact:true, replaced:true,
    conflict:true, missing:true, blocked:true, protectedNote:'교체', recovered:true, empty:true });
  fs.writeFileSync(path.join(evidence, '그림분리.json'), JSON.stringify(split, null, 2));
  // 첫 쓰기만 막아 두고 가상 작업 30개에 대한 연속 저장과 실제 트랜잭션 중단을 재현한다.
  const dbName = 'test-queued-task-writes';
  const saves = await page.evaluate(async databaseName => {
    const { createTaskPersistence } = await import('/js/ai-task-workspaces.js?v=1.7.0-four-session-integration');
    const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
    const backend = new IndexedDBOutputCacheBackend({ databaseName, storeName:'tasks' });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const data = canvas.toDataURL();
    const current = { key:'workspace', tabs:Array.from({length:30}, (_, i) => ({
      id:String(i), generated:[{id:'그림' + i, data}], comments:[]
    })) };
    const writes = [];
    let release, entered, callback, abortNext = false, warnings = 0;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const save = createTaskPersistence({
      store:{async put(value) {
        if (!writes.length) { entered(); await gate; }
        if (abortNext) {
          abortNext = false;
          await backend.request('readwrite', store => {
            const request = store.put(value);
            store.transaction.abort();
            return request;
          });
        } else await backend.put(value);
        writes.push(value.tabs[0].comments[0]);
      }},
      capture() {}, snapshot:() => current, warn() { warnings++; },
      setTimer(fn) { callback = fn; return 0; }, clearTimer() { callback = null; },
    });
    const change = n => { current.tabs[0].comments[0] = n; save.schedule(); callback(); };
    change(1);
    await started;
    for (let i = 2; i <= 20; i++) change(i);
    release();
    await save.settled();
    abortNext = true;
    change(21);
    await save.settled();
    const previous = (await backend.get('workspace')).tabs[0].comments[0];
    await save.flush();
    save.dispose();
    (await backend.open()).close();
    return { writes, previous, warnings, data };
  }, dbName);
  assert.deepEqual(saves.writes, [1, 20, 21]);
  assert.equal(saves.previous, 20);
  assert.equal(saves.warnings, 1);
  await page.reload({waitUntil:'domcontentloaded'});
  const persisted = await page.evaluate(async databaseName => {
    const { IndexedDBOutputCacheBackend } = await import('/js/ai-output-cache-store.js?v=1.7.0-four-session-integration');
    const backend = new IndexedDBOutputCacheBackend({ databaseName, storeName:'tasks' });
    const result = await backend.get('workspace');
    (await backend.open()).close();
    return result;
  }, dbName);
  assert.equal(persisted.tabs.length, 30);
  assert.deepEqual(persisted.tabs[0].comments, [21]);
  for (const [i, tab] of persisted.tabs.entries()) {
    assert.equal(tab.generated[0].id, '그림' + i);
    assert.equal(tab.generated[0].data, saves.data);
  }
  await page.locator('#ai-image-install-open').click();
  await page.waitForFunction(() => document.querySelector('#ai-image-panel [data-ai-model]').value === 'gpt-6-luna').catch(async error => {
    const diagnostic=await page.evaluate(async () => ({path:location.pathname,model:document.querySelector('#ai-image-panel [data-ai-model]').value,session:sessionStorage.getItem('5e.preview:5e.aiModelExplicit'),stored:localStorage.getItem('5e.preview:5e.aiModel'),snapshot:await window.__task2Manager.sharingSnapshot()}));
    fs.writeFileSync(path.join(evidence,'reload-failure.json'),JSON.stringify(diagnostic,null,2));throw error;
  });
  const restored=await snapshot(page);
  assert.equal(restored[0].attachments[0].data,tabs[0].attachments[0].data);
  assert.deepEqual(restored[0].generated,tabs[0].generated);
  assert.deepEqual(errors,[]);
});
