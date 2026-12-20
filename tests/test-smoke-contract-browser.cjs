const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');

const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
// 10-22(e704e45e)부터 「좌우·상하·슬라이더 비교」는 「비교 ▾」 메뉴 안에 있다 — 메뉴를 열고 누른다.
const clickCompare = async (scope, selector = '[data-ai-compare]') => { const menu = scope.locator('.ai-compare-menu').first(); if (await menu.count() && !await menu.evaluate(d => d.open)) await menu.locator('summary').click(); await scope.locator(selector).first().click(); };
const { openLibrary, openClipboard } = require('./helpers/workspace-shortcuts.cjs');
const root = path.resolve(__dirname, '..');
const evidenceDir = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/smoke-contract-browser');
const fixture = path.join(root, 'tests/fixtures/rights-clear-smoke.png');
const generatedFixtureDataUrl = `data:image/png;base64,${fs.readFileSync(fixture).toString('base64')}`;

function traceLibrary(step, detail = {}) {
  fs.appendFileSync(path.join(evidenceDir, 'library-trace.ndjson'), `${JSON.stringify({ step, at: new Date().toISOString(), ...detail })}\n`);
}

async function transferCurrentLibraryReference(page, panel, mode, errors) {
  traceLibrary('open-current-library');
  if (mode === 'lite') await page.locator('.lite-ai-source-actions').getByRole('button', { name: '라이브러리', exact: true }).click();
  else {
    await panel.locator('[data-ai-close]').click();
    await page.locator('#ai-image-panel').waitFor({ state: 'hidden' });
    await openLibrary(page);
  }
  await page.locator('[data-unilib-close]').waitFor({ state: 'visible' });
  await waitForAnimations(page, '[data-unilib-close]');
  await page.locator('[data-unilib-type="pdf"]').click();
  const result = page.locator('[data-result-id][data-result-kind="pdf"]').first();
  await result.waitFor({ state: 'visible', timeout: 45_000 });
  traceLibrary('current-result-visible');
  await result.click();
  traceLibrary('current-result-selected');
  await page.locator('[data-unilib-adjust]').click();
  traceLibrary('crop-open-requested');
  await page.locator('[data-unilib-crop]').waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const bounds = document.querySelector('[data-unilib-crop-canvas]')?.getBoundingClientRect();
    return Boolean(bounds && bounds.width > 20 && bounds.height > 20);
  }, undefined, { timeout: 20_000 });
  // 크롭 화면은 PDF 쪽 그림이 준비된 뒤에야(cropReady) 끌기를 받는다. 준비 전 끌기는 무시되어 「추가」가 안 켜졌다.
  await page.waitForFunction(() => { const i = document.querySelector('[data-unilib-crop-image]'); const p = document.querySelector('[data-unilib-crop-load-paper]'); return i && i.complete && i.naturalWidth > 0 && !i.hidden && (!p || p.hidden); }, undefined, { timeout: 20_000 });
  // 빠른 미리보기에서 원본으로 바뀌면 자르기 좌표도 다시 계산된다.
  // 원본이 준비된 뒤에 좌표를 재고, 원본을 못 읽은 경우 복사 단계와 구분한다.
  const quality = page.locator('[data-unilib-crop-quality]');
  await page.locator('[data-unilib-crop-quality]:not([data-state="loading"])').waitFor({ state: 'attached' });
  assert.equal(await quality.getAttribute('data-state'), null, '자르기에 쓸 고해상도 원본을 읽어야 한다');
  traceLibrary('current-original-ready', { mode, engine: page.context().browser().browserType().name() });
  const cropBox = await page.locator('[data-unilib-crop-canvas]').boundingBox();
  const stageBox = await page.locator('[data-unilib-crop-stage]').boundingBox();
  assert.ok(cropBox, 'current unified-library crop canvas is visible');
  assert.ok(stageBox, 'current unified-library crop stage is visible');
  const visibleCrop = {
    x: Math.max(cropBox.x, stageBox.x) + 8,
    y: Math.max(cropBox.y, stageBox.y) + 8,
    width: Math.min(cropBox.x + cropBox.width, stageBox.x + stageBox.width) - Math.max(cropBox.x, stageBox.x) - 16,
    height: Math.min(cropBox.y + cropBox.height, stageBox.y + stageBox.height) - Math.max(cropBox.y, stageBox.y) - 16,
  };
  assert.ok(visibleCrop.width > 20 && visibleCrop.height > 20, 'a visible current crop surface is available');
  // 원본의 왼쪽 여백도 포함한다. 글자를 가로질러 자르면 빈 테두리가 빠져 그림 판 폭이 달라진다.
  await page.mouse.move(visibleCrop.x + visibleCrop.width * 0.03, visibleCrop.y + visibleCrop.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(visibleCrop.x + visibleCrop.width * 0.45, visibleCrop.y + visibleCrop.height * 0.45, { steps: 5 });
  await page.mouse.up();
  // 12-01 시안 23(자르기 통일): 「추가」·「클립보드에 넣기」 줄이 없어졌다 — 영역 아래 막대의 「복사」가 그 영역 하나를 바로 5E 클립보드에 넣는다.
  const copyButton = page.locator('[data-unilib-crop] .crop-region.has-region .crop-region-bar:not([hidden]) [data-crop-action="copy"]');
  await copyButton.waitFor({ timeout: 15_000 });
  traceLibrary('current-crop-saved');
  await page.screenshot({ path: path.join(evidenceDir, `${page.context().browser().browserType().name()}-${mode}-library-crop.png`), fullPage: true });
  // 1.7.3(786814d3·88b67b99): 작업대(크롭 모음 → 작업 나누기 창)가 없어졌다. 자른 그림은 5E 클립보드에 들어가고,
  // AI로는 클립보드에서 보낸다 — Pro: ⌥V → 크게 보기 → 오른쪽 「AI 이미지」 칸 → 시작 / Lite(AI 창 위에서 연 라이브러리): ⌥V → 「AI 작업에 넣기」.
  await copyButton.click();
  traceLibrary('current-crop-copy-clicked');
  // 넣은 뒤 창은 열린 채 영역만 지워진다 — 확인한 뒤 ✕로 닫는다.
  try {
    await page.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
  } catch (error) {
    traceLibrary('current-crop-copy-failed', await page.evaluate(() => ({
      ...window.__smokeLibrarySnapshot(), status: document.querySelector('[data-unilib-status]')?.textContent,
    })));
    throw error;
  }
  assert.deepEqual(await page.evaluate(() => window.__smokeCopies), [[137,80,78,71,13,10,26,10]], '자른 PNG 한 장을 복사한다');
  if (!await page.locator('[data-unilib-crop]').isVisible()) throw new Error('클립보드에 넣어도 자르기 창은 열려 있어야 한다');
  await page.locator('[data-unilib-crop-cancel]').click(); await page.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
  traceLibrary('current-crop-added-to-clipboard');
  await page.locator('[data-unilib-close]').click();
  await page.locator('[data-unilib-close]').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !document.querySelector('.unified-library-overlay:not([hidden])'));
  const clip = page.locator('.cbs.show');
  const card = clip.locator('.cbs-card').first();
  let transferPath;
  try {
    if (mode === 'lite') {
      transferPath = 'clipboard-put';
      await openClipboard(page);
      await card.waitFor({ state: 'visible' });
      await card.click();
      const put = page.locator('[data-cbs="put"]');
      assert.equal((await put.textContent()).replace('↩', '').trim(), 'AI 작업에 넣기', 'the clipboard opened over the AI window puts into the AI task');
      await put.click();
    } else {
      transferPath = 'clipboard-lane';
      await openClipboard(page);
      await clip.locator('[data-cbs="big"]').click();
      await page.locator('.cbs.show.big').waitFor();
      await card.click();
      const lane = clip.locator('[data-lane="image"]');
      await lane.locator('[data-lane-add]:not([disabled])').click();
      await lane.locator('[data-lane-go]').click();
      await page.locator('#ai-image-panel').waitFor({ state: 'visible' });
    }
    await panel.locator('[data-ai-reference-id]').first().waitFor({ state: 'attached', timeout: 15_000 });
  } finally {
    fs.writeFileSync(path.join(evidenceDir, `${page.context().browser().browserType().name()}-${mode}-pre-transfer-diagnostic.json`), JSON.stringify({ errors, transferPath,
      ...(await page.evaluate(() => ({
        library: window.__smokeLibrarySnapshot?.() || null,
        status: document.querySelector('[data-unilib-status]')?.textContent,
        clipboard: document.querySelector('.cbs')?.className,
        clipboardCards: document.querySelectorAll('.cbs .cbs-card').length,
        panels: [...document.querySelectorAll('#ai-image-panel,[id^="ai-workspace-"]')].map(node => ({id:node.id,hidden:node.hidden,referenceCount:node.querySelectorAll('[data-ai-reference-id]').length})),
      }))),
    }, null, 2));
  }
  if (await clip.count()) { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.cbs.show')); }
  const referenceDiagnostic = await page.evaluate(() => ({
    panels: [...document.querySelectorAll('#ai-image-panel,[id^="ai-workspace-"]')].map(node => ({id:node.id,hidden:node.hidden,workflow:node.dataset.aiWorkflow})),
    references: [...document.querySelectorAll('[data-ai-reference-id]')].map(node => ({id:node.dataset.aiReferenceId,html:node.outerHTML.slice(0,2400),visible:Boolean(node.getClientRects().length),style:getComputedStyle(node).display})),
    status: document.querySelector('[data-unilib-status]')?.textContent,
  }));
  fs.writeFileSync(path.join(evidenceDir, `${page.context().browser().browserType().name()}-${mode}-transfer-diagnostic.json`), JSON.stringify({ transferPath, ...referenceDiagnostic }, null, 2));
  await panel.locator('[data-ai-reference-id]').first().waitFor({ state: 'visible' });
  await page.locator('[data-unilib-close]').waitFor({ state: 'hidden' });
  traceLibrary('current-reference-visible');
}

function startServer() {
  const contentTypes = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mjs': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const target = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!target.startsWith(`${root}${path.sep}`)) return response.writeHead(403).end();
    fs.stat(target, (statError, stat) => {
      const file = !statError && stat.isDirectory() ? path.join(target, 'index.html') : target;
      fs.readFile(file, (error, bytes) => {
        if (error) return response.writeHead(404).end();
        response.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' });
        response.end(bytes);
      });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function installDesktopStub(context) {
  const transport = { sends: [], stages: [], delivered: new Set(), endpoints: [] };
  const sourceObservation = { version: 4, observationVersion: 1, leaderObservationVersion: 1, observationContractRevision: '1.4.0', removalOnlyItems: [], reviewRequired: false,
    geometryLock: { version: 1, objects: [{ id: 'fixture-structure', sourceRef: 1, role: 'scientific-object', description: 'Controlled smoke source observation; not provider quality evidence', bounds: { x: .2, y: .2, w: .6, h: .6 }, relations: [] }] },
    labels: [], removalRegions: [], protectedRegions: [], preservedMarks: [], uncertainties: [] };
  const reviewIds = ['object-counts','inside-outside','liquid-occupancy','connections','composition-state','black-fill-meaning','presentation','request-scope','kice-flat-style','flat-gray-regions','raster-label-removal','editable-label-coverage','leader-relations','label-overlay-alignment','label-typography','leader-overlay'];
  const reviewReport = { verdict: 'pass', checks: reviewIds.map(id => ({ id, label: id, status: 'pass', detail: 'Controlled smoke transport; not provider quality evidence' })), issues: [] };
  await context.addInitScript(() => {
    // 운영체제 클립보드 쓰기만 격리한다. 5E 내부 저장과 작업대 전송은 실제 경로를 거친다.
    window.__smokeCopies = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async write(items) {
        for (const item of items) {
          const png = await item.getType('image/png');
          window.__smokeCopies.push([...new Uint8Array(await png.slice(0, 8).arrayBuffer())]);
        }
      },
    } });
    localStorage.setItem('5e.tutorial.bannerSeen', 'true');
    localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
    localStorage.setItem('5e.preview:5e.desktopHandoff.v1', JSON.stringify({ dismissed: true, remindUntil: 0, installStarted: false }));
    sessionStorage.setItem('5e:web-ai-session', 'f'.repeat(64));
  });
  await context.route('**/api/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop();
    const request = route.request().postDataJSON();
    transport.endpoints.push(endpoint);
    let response = {};
    if (endpoint === 'bridge-status') response = { login: { loggedIn: true }, server: true };
    else if (endpoint === 'bridge-models') response = { data: [{
      model: 'gpt-6.1-sol', displayName: 'Controlled smoke fixture', supportedReasoningEfforts: ['medium', 'high'],
      defaultReasoningEffort: 'medium', serviceTiers: ['priority'], defaultServiceTier: 'priority',
    }, {model:'gpt-6-luna',displayName:'Controlled observer',supportedReasoningEfforts:['medium'],defaultReasoningEffort:'medium',serviceTiers:['priority']}] };
    else if (endpoint === 'bridge-account') response = { account: { name: 'Local fixture' }, limits: {} };
    else if (endpoint === 'bridge-send') {
      transport.sends.push(request);
      const text = String(request.text || '');
      const stage = request.purpose === 'image' ? 'image-generation'
        : text.includes('입력 원본 라벨 관찰') ? 'source-observation'
        : text.includes('검수') || text.includes('FINAL_NATIVE_OVERLAY') ? 'full-review' : null;
      assert.ok(stage, 'Every controlled bridge request must have a recognized current workflow stage');
      transport.stages.push(stage);
      response = { turnId: `smoke-turn-${transport.sends.length}`, renderThreadId: `smoke-render-${transport.sends.length}` };
    } else if (endpoint === 'bridge-events') {
      const index = transport.sends.length;
      const events = [];
      if (index && !transport.delivered.has(index)) {
        transport.delivered.add(index);
        const clientScope = transport.sends.at(-1).clientScope || '';
        const stage = transport.stages[index - 1];
        const item = stage === 'image-generation' ? { type: 'imageGeneration', imageDataUrl: generatedFixtureDataUrl }
          : { type: 'agentMessage', phase: 'final_answer', text: JSON.stringify(stage === 'source-observation' ? sourceObservation : reviewReport) };
        events.push(
          { clientScope, method: 'item/completed', params: { turnId: `smoke-turn-${index}`, item } },
          { clientScope, method: 'turn/completed', params: { turn: { id: `smoke-turn-${index}`, status: 'completed' } } },
        );
      }
      response = { cursor: transport.delivered.size, events };
    } else if (endpoint === 'bridge-interrupt') response = { ok: true };
    await route.fulfill({ json: response });
  });
  return transport;
}

async function waitForAnimations(page, selector) {
  await page.locator(selector).evaluate(async (element) => {
    const finite = element.getAnimations().filter((animation) => {
      const timing = animation.effect?.getTiming?.();
      return timing?.iterations !== Infinity;
    });
    await Promise.all(finite.map((animation) => animation.finished.catch(() => {})));
  });
}

async function contract(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('#ai-image-panel:not([hidden])');
    const requirements = [
      ['workspace-tab-list', panel?.querySelector('[data-ai-tab-list]')],
      ['workspace-add-control', panel?.querySelector('[data-ai-task-add]')],
      ['workspace-file-source', panel?.querySelector('[data-ai-source-file]')],
      ['workspace-send-control', panel?.querySelector('[data-ai-send]')],
      ['workspace-close-control', panel?.querySelector('[data-ai-close]')],
    ];
    const missing = requirements.filter(([, node]) => !node).map(([name]) => name);
    return { exitCode: missing.length ? 1 : 0, missing };
  });
}

async function waitForTaskRevision(page, taskId, candidateId, referenceId) {
  await page.waitForFunction(({ taskId, candidateId, referenceId }) => {
    const panel = document.querySelector('#ai-image-panel:not([hidden])');
    const task = panel?.querySelector('[data-ai-tab-list] .ai-task-tab.is-on');
    return task?.dataset.tabId === taskId &&
      task.querySelector('.ai-task-tab-select')?.getAttribute('aria-pressed') === 'true' &&
      panel.querySelector('[data-ai-candidate-option][aria-selected="true"]')?.dataset.aiCandidateOption === candidateId &&
      panel.querySelector('.ai-generated-card')?.dataset.aiCandidateId === candidateId &&
      panel.querySelector('[data-ai-reference-id]')?.dataset.aiReferenceId === referenceId;
  }, { taskId, candidateId, referenceId });
}

test('TPK-005: current library and task workspace smoke contract has real controls and rejects missing controls', async (context) => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const server = await startServer();
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.writeFileSync(path.join(evidenceDir, 'server-cleanup.json'), JSON.stringify({ serverClosed: !server.listening }));
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const report = { invocation: 'node --test tests/test-smoke-contract-browser.cjs', engines: [], errors: [] };

  const engines = process.env.SMOKE_ENGINES === 'chromium' ? [chromium] : process.env.SMOKE_ENGINES === 'webkit' ? [webkit] : [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE);
  const modes = process.env.SMOKE_MODES === 'lite' ? ['lite'] : process.env.SMOKE_MODES === 'pro' ? ['pro'] : ['pro', 'lite'];
  for (const engine of engines) {
    const browser = await engine.launch({ headless: true });
    context.after(async () => {
      await browser.close();
      fs.writeFileSync(path.join(evidenceDir, `${engine.name()}-cleanup.json`), JSON.stringify({ browserClosed: !browser.isConnected() }));
    });
    for (const mode of modes) {
      const browserContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const transport = await installDesktopStub(browserContext);
      const page = await browserContext.newPage();
      await page.addInitScript(() => { globalThis.__5eLegacyLabelPipeline = true; }); // 11-10(c9d1da3f): 원본 관찰·전체 검수 단계는 예전 라벨 파이프라인 계약 — 내부 시험용 플래그
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const suffix = `?mode=${mode}`;
      await page.route('**/js/unified-library-ui.js*', route => {
        const original = fs.readFileSync(path.join(root, 'js/unified-library-ui.js'), 'utf8');
        const anchor = 'const acceptedAssets = new Map();';
        assert.equal(original.split(anchor).length - 1, 1, 'Exactly one actual accepted-assets observation boundary');
        const observed = anchor + ` window.__smokeLibrarySnapshot = () => ({
          accepted: [...acceptedAssets].map(([id, entry]) => ({id,kind:entry.result?.kind,materialized:!!entry.materialized,dataPrefix:String(entry.materialized?.dataUrl || entry.materialized?.src || '').slice(0,64)})),
          actionBusy, actionRevision, selectedId, overlayHidden:overlay.hidden,
          cropActionBusy, cropReady, quality:cropSession?.quality, copies:window.__smokeCopies.length,
        });`;
        return route.fulfill({contentType:'text/javascript',body:original.replace(anchor, observed)});
      });
      await page.goto(`${origin}/${suffix}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((expectedMode) => document.documentElement.dataset.mode === expectedMode, mode);
      const dismiss = page.locator('.tut-welcome-overlay .tut-banner-no');
      if (await dismiss.isVisible()) await dismiss.click();

      if (await page.locator('#ai-image-panel').isHidden()) await page.locator('#ai-image-install-open').click();
      await page.locator('#ai-image-panel').waitFor({ state: 'visible' });
      const panel = page.locator('#ai-image-panel:visible');
      let libraryAction = null;
      await panel.locator('[data-ai-tab-list] .ai-task-tab:not(.ai-task-add) .ai-task-tab-select').waitFor({ state: 'visible' });
      await panel.locator('[data-ai-task-add]').waitFor({ state: 'visible' });
      await transferCurrentLibraryReference(page, panel, mode, errors);
      libraryAction = await page.evaluate(() => ({
        results: document.querySelectorAll('[data-result-id]').length,
        selected: document.querySelector('[data-result-id][aria-selected="true"]')?.dataset.resultId || null,
        references: document.querySelectorAll('#ai-image-panel [data-ai-reference-id]').length,
        tasks: document.querySelectorAll('#ai-image-panel [data-ai-tab-list] .ai-task-tab:not(.ai-task-add)').length,
      }));
      await page.locator('[data-unilib-close]').waitFor({ state: 'hidden' });

      if (await page.locator('#ai-image-panel').isHidden()) await page.locator('#ai-image-install-open').click();
      await page.locator('#ai-image-panel').waitFor({ state: 'visible' });
      await waitForAnimations(page, '#ai-image-panel');
      const initial = await contract(page);
      assert.deepEqual(initial, { exitCode: 0, missing: [] });
      const oldChecks = await page.evaluate(() => ({
        legacyLibraryCards: Boolean(document.querySelector('.examlib-card, .partslib-card')),
        legacyLibraryTransferReady: Boolean(document.querySelector('.examlib-card, .partslib-card')) &&
          Boolean(document.querySelector('#examlib-ai, #partslib-ai')),
        retiredTaskAdd: Boolean(document.querySelector('[data-ai-tab-new]')),
        retiredBatch: Boolean(document.querySelector('[data-ai-batch], [data-ai-batch-panel]')),
      }));
      assert.deepEqual(oldChecks, { legacyLibraryCards: false, legacyLibraryTransferReady: false, retiredTaskAdd: false, retiredBatch: false });

      const original = await panel.locator('[data-ai-tab-list] .ai-task-tab.is-on').getAttribute('data-tab-id');
      assert.ok(original, 'current library task id exists');
      await panel.locator('[data-ai-reference-id]').first().waitFor({ state: 'attached' });
      const expectedReferences = await panel.locator('[data-ai-reference-id]').count();
      assert.equal(expectedReferences, 1, 'the current source transfer creates one reference in its task');
      assert.equal(await panel.locator('.ai-reference-section[open]').count(), 1, 'references are expanded after current transfer');
      // 506f30bf(v6): 출처·라벨 단추는 늘 보이는 줄에 있고 출처 줄은 자동 판단 때 숨는다 → 숨은 단추도 같은 상태를 바꾸도록 click 이벤트를 보낸다.
      await panel.locator('[data-ai-setting-key="kind"] [data-ai-setting-value="general"]').first().dispatchEvent('click');
      // 12-09: 아래 실행 줄에 라벨 「없음」 단추가 하나 더 생겼다(12-06 시안 52·54) — 둘 다 같은 숨은 select를 바꾸므로 첫 것을 누른다.
      await panel.locator('[data-ai-setting-key="labels"] [data-ai-setting-value="remove"]').first().dispatchEvent('click');
      traceLibrary('fixture-send-click', { mode });
      // 이미지 작업에서는 준비 칸의 보내기 단추를 숨기고(10-16 83201a54) 「변환하기」([data-ai-send][data-ai-comments-apply])가 같은 보내기를 부른다.
      const send = panel.locator('[data-ai-send]');
      await (await send.isVisible() ? send : panel.locator('[data-ai-send][data-ai-comments-apply]')).click();
      await page.waitForFunction(() => document.querySelectorAll('#ai-image-panel .ai-generated-card').length === 1, undefined, { timeout: 15_000 });
      // First candidate registration precedes the actual review and busy-state settlement.
      // Observe the real completion before hit-testing or editing its visible surface.
      await page.evaluate(() => new Promise((resolve, reject) => {
        const panel = document.querySelector('#ai-image-panel'); let timer;
        const finish = () => {
          if (panel.dataset.aiBusy !== 'false') return;
          observer.disconnect(); clearTimeout(timer); resolve();
        };
        const observer = new MutationObserver(finish);
        observer.observe(panel, { attributes: true, attributeFilter: ['data-ai-busy'] });
        timer = setTimeout(() => { observer.disconnect(); reject(new Error('Actual smoke workflow completion deadline')); }, 15000);
        finish();
      }));
      assert.deepEqual(transport.stages, ['source-observation', 'image-generation', 'full-review'],
        'Area editing begins only after the actual complete modern workflow');
      const expectedResults = 1;
      traceLibrary('fixture-send-observed', { mode, sends: transport.sends.length, events: transport.delivered.size });
      const generatedImage = panel.locator('.ai-generated-card .ai-preview-stage img').first();
      await generatedImage.waitFor({ state: 'visible', timeout: 15_000 });
      if (mode === 'pro') await clickCompare(panel, '[data-ai-layout-mode="side-by-side"]');
      await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiLayout === 'side-by-side');
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const geometry = await (await page.waitForFunction(() => {
        const panel = document.querySelector('#ai-image-panel:not([hidden])');
        const source = panel?.querySelector('.ai-original-pane .ai-reference-card img');
        const result = panel?.querySelector('.ai-result-pane .ai-generated-card .ai-preview-stage img');
        const stage = result?.closest('.ai-preview-stage');
        const visibleImage = (node) => { const rect = node?.getBoundingClientRect(); return Boolean(node?.naturalWidth && rect && rect.width > 0 && rect.height > 0); };
        const stageRect = stage?.getBoundingClientRect();
        if (!visibleImage(source) || !visibleImage(result) || !stageRect || stageRect.width <= 0 || stageRect.height <= 0) return null;
        const resultBox = result.getBoundingClientRect();
        const points = [[.25, .25], [.65, .60]].map(([x, y]) => ({ x: resultBox.left + resultBox.width * x, y: resultBox.top + resultBox.height * y }));
        const target = (point) => { const node = document.elementFromPoint(point.x, point.y); return { tag: node?.tagName || null, className: node?.className || null,
          inResultImage: node === result, inResultStage: node === stage || stage.contains(node) }; };
        return { resultBox: resultBox.toJSON(), stageBox: stage.getBoundingClientRect().toJSON(), sourceBox: source.getBoundingClientRect().toJSON(),
          layout: panel.dataset.aiLayout, scroll: { panel: panel.scrollTop, stage: stage.scrollTop, stageLeft: stage.scrollLeft }, points, targets: points.map(target) };
      }, undefined, { timeout: 10_000 })).jsonValue();
      assert.ok(geometry.targets.every((target) => target.inResultImage || target.inResultStage),
        `current area-comment drag must hit the rendered result surface: ${JSON.stringify(geometry)}`);
      traceLibrary('area-comment-geometry', { mode, ...geometry });
      await panel.locator('[data-ai-comment-tool="area"]').click();
      await page.mouse.move(geometry.points[0].x, geometry.points[0].y);
      await page.mouse.down();
      await page.mouse.move(geometry.points[1].x, geometry.points[1].y, { steps: 6 });
      await page.mouse.up();
      await panel.locator('[data-ai-comment-row]').waitFor({ state: 'visible', timeout: 2_000 });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.waitForFunction(() => {
        return Array.from(document.querySelectorAll('#ai-image-panel .ai-result-pane .ai-comment-region'))
          .some((region) => { const bounds = region.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; });
      }, undefined, { timeout: 2_000 });
      const normalizedRegion = async () => {
        // 11-27 코멘트 번호 단추: 영역 테두리는 번호를 눌러 내용이 펼쳐져 있을 때만 보인다. 닫혀 있으면(확대 단추를 누른 뒤 등) 번호를 눌러 다시 편다.
        const shown = () => page.evaluate(() => Array.from(document.querySelectorAll('#ai-image-panel .ai-result-pane .ai-comment-region'))
          .some((region) => { const bounds = region.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; }));
        // 12-09: 확대 직후 자리 다시 잡기가 늦게 끝나면서 막 다시 편 말풍선을 닫는 일이 있어(WebKit, 가끔) — 닫혔으면 몇 번 다시 편다.
        for (let attempt = 0; attempt < 4 && !await shown(); attempt += 1) {
          const marker = panel.locator('.ai-result-pane [data-ai-comment-marker]').first(); await marker.focus(); await marker.press('Enter');
          await page.waitForFunction(() => Array.from(document.querySelectorAll('#ai-image-panel .ai-result-pane .ai-comment-region'))
            .some((region) => { const bounds = region.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; }), undefined, { timeout: 500 }).catch(() => {});
        }
        await page.waitForFunction(() => Array.from(document.querySelectorAll('#ai-image-panel .ai-result-pane .ai-comment-region'))
          .some((region) => { const bounds = region.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; }), undefined, { timeout: 2_000 });
        const [regionBox, imageBox] = await Promise.all([
          page.evaluate(() => {
            const region = Array.from(document.querySelectorAll('#ai-image-panel .ai-result-pane .ai-comment-region'))
              .find((node) => { const bounds = node.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0; });
            return region?.getBoundingClientRect().toJSON() || null;
          }),
          generatedImage.boundingBox(),
        ]);
        assert.ok(regionBox && imageBox?.width && imageBox.height,
          `current comment region and generated image have rendered geometry: ${JSON.stringify({ regionBox, imageBox })}`);
        return { x: (regionBox.x - imageBox.x) / imageBox.width, y: (regionBox.y - imageBox.y) / imageBox.height,
          w: regionBox.width / imageBox.width, h: regionBox.height / imageBox.height };
      };
      const beforeZoom = await normalizedRegion();
      if (mode === 'pro') {
        await panel.locator('[data-ai-zoom-action="in"]').click();
        const afterZoom = await normalizedRegion();
        assert.ok(['x', 'y', 'w', 'h'].every((key) => Math.abs(beforeZoom[key] - afterZoom[key]) < 0.002),
          'current comment region keeps normalized geometry through zoom');
      } else {
        const liteZoom = await panel.locator('.ai-pane-zoom').evaluate((container) => ({
          display: getComputedStyle(container).display,
          width: container.getBoundingClientRect().width,
          height: container.getBoundingClientRect().height,
        }));
        assert.deepEqual(liteZoom, { display: 'none', width: 0, height: 0 },
          'Lite intentionally hides the shared zoom-control container while retaining public area comments');
        traceLibrary('lite-zoom-hidden', liteZoom);
      }
      const comparison = await page.evaluate(() => {
        const panel = document.querySelector('#ai-image-panel:not([hidden])');
        const visible = (selector) => { const rect = panel?.querySelector(selector)?.getBoundingClientRect(); return Boolean(rect && rect.width > 0 && rect.height > 0); };
        return { layout: panel?.dataset.aiLayout, sourceVisible: visible('.ai-original-pane .ai-reference-card'),
          resultVisible: visible('.ai-result-pane .ai-generated-card'),
          // 슬라이더 비교는 「비교 ▾」 메뉴 안(e704e45e): 메뉴가 보이고 단추가 숨김 상태가 아니면 쓸 수 있다.
          compareVisible: visible('.ai-compare-menu > summary') && panel.querySelector('[data-ai-compare]')?.hidden === false };
      });
      traceLibrary('comparison-controls', { engine: engine.name(), mode, ...comparison });
      await page.screenshot({ path: path.join(evidenceDir, `${engine.name()}-${mode}-comparison-controls.png`), fullPage: true });
      assert.deepEqual(comparison, { layout: 'side-by-side', sourceVisible: true, resultVisible: true, compareVisible: true });
      const referenceId = await panel.locator('[data-ai-reference-id]').first().getAttribute('data-ai-reference-id');
      const selectedRevisionId = await panel.locator('[data-ai-candidate-option][aria-selected="true"]').getAttribute('data-ai-candidate-option');
      const originalSource = await panel.locator('.ai-original-pane .ai-reference-card img').first().getAttribute('src');
      assert.ok(referenceId && selectedRevisionId && originalSource, 'comparison has an identified original and selected revision');
      assert.equal(await panel.locator('.ai-generated-card').getAttribute('data-ai-candidate-id'), selectedRevisionId,
        'the rendered result is the selected revision');
      const readRawPersistence = () => page.evaluate(async ({ taskId, candidateId }) => {
        const databases = await indexedDB.databases();
        const results = [];
        for (const { name } of databases.filter(entry => entry.name.includes('5e-ai-image-tasks'))) {
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
          });
          try {
            // 같은 읽기 트랜잭션에서 작업과 참조한 그림을 확인한다. 화면 복원 코드와 독립적으로 해시를 대조한다.
            const data = await new Promise((resolve, reject) => {
              const tx = db.transaction('tasks', 'readonly');
              const tasks = tx.objectStore('tasks');
              const request = tasks.get('workspace');
              tx.onabort = () => reject(tx.error);
              request.onsuccess = () => {
                const snapshot = request.result;
                const candidate = snapshot?.tabs?.find(tab => tab.id === taskId)?.generated?.find(item => item.id === candidateId);
                const value = candidate?.data;
                if (!value?.key) return resolve({ url: value });
                if (!snapshot.workspaceImageRefsV1?.includes(value)) return reject(Error('그림 참조가 목록에 없습니다.'));
                const image = tasks.get(value.key);
                image.onsuccess = () => resolve({ url: image.result?.data, key: value.key });
              };
            });
            if (data.key) {
              if (!data.url) throw Error('저장된 그림 원본이 없습니다.');
              const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.url));
              const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
              if (data.key !== 'workspace-image:' + hash) throw Error('저장된 그림 원본이 참조와 다릅니다.');
            }
            results.push({ name, data: data.url });
          } finally { db.close(); }
        }
        return results;
      }, { taskId: original, candidateId: selectedRevisionId });
      const selectedDisplaySource = await generatedImage.getAttribute('src');
      // 11-10(58240dda): 새 기본 생성 경로는 생성 PNG를 무채색으로 바꾸고(js/ai-image-label-run.js:491) 원본 판에 맞춘 뒤(같은 파일 fitCandidateToSource) 저장한다.
      // 그래서 기준은 「fixture 바이트」가 아니라 「저장된 실행 결과」 — Pro는 그것을 더 가공하지 않고 보여 준다.
      const storedGenerated = async () => { for (let attempt = 0; attempt < 50; attempt++) { const found = (await readRawPersistence()).find(result => result.data); if (found) return found.data; await new Promise(resolve => setTimeout(resolve, 100)); } return null; };
      const stored = await storedGenerated();
      assert.ok(stored && stored.startsWith('data:image/png;base64,'), 'the run result PNG is persisted independently from Lite display processing');
      if (mode === 'pro') {
        assert.equal(selectedDisplaySource, stored, 'Pro displays the stored run result without further processing');
      } else {
        const display = await generatedImage.evaluate(image => {
          const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let ink = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] === 0) continue;
            if (pixels[i] < 255) ink++;
          }
          return { width: canvas.width, height: canvas.height, ink };
        });
        // 간단 모드의 화면 처리로 저장된 결과의 해상도가 줄어들면 안 된다.
        const png = Buffer.from(stored.split(',')[1], 'base64');
        assert.deepEqual([display.width, display.height], [png.readUInt32BE(16), png.readUInt32BE(20)], '화면과 저장한 PNG의 픽셀 크기가 같아야 한다');
        const sourceSize = await panel.locator('.ai-original-pane .ai-reference-card img').first().evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight }));
        // 12-01 자르기 통일 뒤: 판 폭은 자른 영역 안 먹 자리에 따라 달라진다(옛 자르기 430×445 → 1005, 새 영역 599×360 → 1121).
        // 그래서 정확한 폭 대신 「생성 해상도(1005)보다 줄이지 않는다」만 본다.
        assert.ok(display.width >= 1005, `generated resolution is not reduced (${display.width})`);
        assert.ok(Math.abs(display.width / display.height - sourceSize.width / sourceSize.height) < 0.01, `Lite display keeps the source frame ratio (${display.width}x${display.height} vs ${sourceSize.width}x${sourceSize.height})`);
        assert.ok(display.ink > 100, 'the rendered diagram remains visible');
      }
      traceLibrary('raw-persistence', { mode, engine: engine.name(), bytes: stored.length });
      // 무채색 여부는 단언하지 않는다: 흑백 변환이 실패하면 앞 결과를 그대로 쓰는 것이 제품 규칙이다(js/ai-grayscale-png.js grayscaleGeneratedPng).
      await clickCompare(panel);
      const comparisonDialog = panel.locator('.ai-inline-comparison .ai-comparison');
      await comparisonDialog.waitFor({ state: 'visible' });
      await page.waitForFunction(() => ['left', 'right'].every((side) => {
        const image = document.querySelector(`.ai-comparison-${side} image`);
        return image?.getAttribute('href') && Number(image.getAttribute('width')) > 0 && Number(image.getAttribute('height')) > 0;
      }));
      assert.equal(await comparisonDialog.getByLabel('왼쪽 비교 버전', { exact: true }).inputValue(), referenceId,
        'comparison defaults its left side to the original reference');
      assert.equal(await comparisonDialog.getByLabel('오른쪽 비교 버전', { exact: true }).inputValue(), selectedRevisionId,
        'comparison defaults its right side to the selected revision');
      assert.equal(await comparisonDialog.locator('.ai-comparison-left image').getAttribute('href'), originalSource,
        'the comparison left side displays the original image content');
      assert.equal(await comparisonDialog.locator('.ai-comparison-right image').getAttribute('href'), selectedDisplaySource,
        'the comparison right side displays the selected generated content');
      await page.screenshot({ path: path.join(evidenceDir, `${engine.name()}-${mode}-comparison.png`), fullPage: true });
      await clickCompare(panel);
      await comparisonDialog.waitFor({ state: 'detached' });
      const tasksBeforeFileAdd = await panel.locator('[data-ai-tab-list] .ai-task-tab:not(.ai-task-add)').count();
      await panel.locator('[data-ai-source-file]').setInputFiles(fixture);
      await page.waitForFunction(({ oldId, tasksBefore }) => {
        const activePanel = document.querySelector('#ai-image-panel:not([hidden])');
        return activePanel?.querySelectorAll('[data-ai-tab-list] .ai-task-tab:not(.ai-task-add)').length === tasksBefore + 1 &&
          activePanel.querySelector('[data-ai-tab-list] .ai-task-tab.is-on')?.dataset.tabId !== oldId;
      }, { oldId: original, tasksBefore: tasksBeforeFileAdd });
      assert.equal(await panel.locator('[data-ai-reference-id]').count(), expectedReferences,
        'a second file starts an isolated task instead of appending to the library reference task');
      assert.equal(await panel.locator('.ai-generated-card').count(), 0,
        'the isolated file task does not inherit the prior generated result');
      await panel.locator(`[data-tab-id="${original}"] .ai-task-tab-select`).click();
      await waitForTaskRevision(page, original, selectedRevisionId, referenceId);
      assert.equal(await panel.locator('.ai-generated-card').count(), expectedResults,
        'returning to the original task restores its generated result');

      await page.screenshot({ path: path.join(evidenceDir, `${engine.name()}-${mode}-workspace.png`), fullPage: true });
      await panel.locator('[data-ai-close]').click();
      await page.locator('#ai-image-panel').waitFor({ state: 'hidden' });
      if (await page.locator('#ai-image-panel').isHidden()) await page.locator('#ai-image-install-open').click();
      await page.locator('#ai-image-panel').waitFor({ state: 'visible' });
      await waitForTaskRevision(page, original, selectedRevisionId, referenceId);
      assert.equal(await panel.locator('[data-ai-reference-id]').count(), expectedReferences,
        'reopened workspace restores its own reference count');
      assert.equal(await panel.locator('.ai-generated-card').count(), expectedResults,
        'reopened workspace restores its own generated result');

      const mutation = await page.evaluate(() => {
        const panel = document.querySelector('#ai-image-panel:not([hidden])');
        panel?.querySelectorAll('[data-ai-source-file]').forEach((node) => node.remove());
        const missing = [['workspace-file-source', panel?.querySelector('[data-ai-source-file]')]]
          .filter(([, node]) => !node).map(([name]) => name);
        return { exitCode: missing.length ? 1 : 0, missing };
      });
      assert.deepEqual(mutation, { exitCode: 1, missing: ['workspace-file-source'] });
      const counts = { bridgeSends: transport.sends.length, bridgeEventBatches: transport.delivered.size, generationSends: transport.stages.filter(stage => stage === 'image-generation').length, stages: transport.stages, endpoints: transport.endpoints };
      assert.equal(counts.generationSends, 1, 'The deterministic local UI bridge receives exactly one image generation');
      assert.equal(counts.bridgeSends, 3, 'The current conversion also observes its source and reviews its output');
      assert.equal(counts.bridgeEventBatches, 3, 'Every actual correlated observer, image and review response is accounted for');
      assert.deepEqual(counts.stages, ['source-observation', 'image-generation', 'full-review']);
      assert.deepEqual(errors, []);
      report.engines.push({ engine: engine.name(), mode, approvedAssertions: true, oldChecks, libraryAction, comparison,
        comparisonDialog: { referenceId, selectedRevisionId, originalContentMatches: true, generatedContentMatches: true }, mutation, counts, errors });
      await browserContext.close();
    }
  }
  fs.writeFileSync(path.join(evidenceDir, 'smoke-contract-browser.json'), `${JSON.stringify(report, null, 2)}\n`);
});
