const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.TASK9_ROOT || path.join(__dirname, '..'));
const { fixtureContext, installAiMain } = require(path.join(root, 'tests/helpers/canonical-fixture-adapter.cjs'));
const { runtime, inspectEntry } = fixtureContext(root);
const evidenceRoot = path.resolve(process.env.TASK9_EVIDENCE || process.env.EVIDENCE_DIR || path.join(root, '.omo/evidence/ai-workbench-polish-0928/task9-polish/browser'));
const { installCropFixture, pointerOnImage, captureCropEvidence, releaseCropFixture, libraryMagnifier: cropLibraryMagnifier } = require(path.join(root, 'tests/helpers/crop-loading-fixture.cjs'));
const { identity, loadForHostedCi, timingCheck } = require('./helpers/performance-reference.cjs');
const physicalReference = loadForHostedCi(root);
const active = '#ai-image-panel';
const canonicalRuntime = runtime.moduleBase === '/js/';
const visibleCommentSelector = canonicalRuntime
  ? '.is-ai-active-candidate [data-ai-comment-marker]'
  : '.ai-workbench-comment';
const taskButton = index => `${active} [data-tab-id="task-${index}"] .ai-task-tab-select`;
const write = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2));
// Reuse the existing IDB/desktop fixture without importing its node:test registrations.
const lifecycleFixture = fs.readFileSync(path.join(root, 'tests/test-ai-workspace-lifecycle-browser.cjs'), 'utf8');
const seedStart = lifecycleFixture.indexOf('function seedRequestWorkspaces(');
const seedEnd = lifecycleFixture.indexOf('\nasync function requestBrowserFixture(', seedStart);
assert.ok(seedStart >= 0 && seedEnd > seedStart, 'populated lifecycle fixture must be available');
const seed = lifecycleFixture.slice(seedStart, seedEnd);
// 1.7.1: 옛 preview/ 사본은 지웠으므로 실제 js·css(canonicalSources)만 지킨다.
const legacySourceFiles = ['tests/test-ai-workspace-lifecycle-browser.cjs', 'tests/helpers/crop-loading-fixture.cjs', 'tests/test-ai-workbench-polish-browser.cjs', 'tests/helpers/performance-reference.cjs', 'package-lock.json'];
const canonicalSources = ['js', 'css'].flatMap(dir => fs.readdirSync(path.join(root, dir), { recursive: true }).filter(file => /\.(?:js|mjs|css)$/.test(file)).map(file => `${dir}/${file}`));
const sourceFiles = [...new Set([...legacySourceFiles, ...canonicalSources, 'index.html', 'tests/helpers/canonical-fixture-adapter.cjs', 'tests/helpers/four-session-entry.cjs', 'tests/fixtures/candidate-union.cjs', 'tests/run-browser-tests.cjs'])].sort();
const hashes = () => Object.fromEntries(sourceFiles.map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));

async function fixture(t, engine, name, count = null) {
  const evidence = path.join(evidenceRoot, engine, name); fs.mkdirSync(evidence, { recursive: true });
  const sourceBefore = hashes();
  const errors = [];
  const server = http.createServer((request, response) => {
    let file = path.resolve(root, `.${new URL(request.url, 'http://localhost').pathname}`);
    if (file.endsWith('/preview') || request.url.split('?')[0].endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
    fs.readFile(file, (error, body) => { response.writeHead(error ? 404 : 200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); response.end(error ? 'missing' : body); });
  });
  let browser, context, page, tracing = false;
  const resources = { engine, pid: process.pid, serverPort: null, browserStarted: false, contextStarted: false, serverClosed: false, browserClosed: false, contextClosed: false };
  t.after(async () => {
    try {
      if (page && !page.isClosed()) {
        write(evidence, 'crop-events.json', await captureCropEvidence(page));
        await releaseCropFixture(page);
        await page.screenshot({ path: path.join(evidence, 'final.png') });
      }
      if (tracing) {
        let deadline;
        try {
          await Promise.race([context.tracing.stop({ path: path.join(evidence, 'trace.zip') }), new Promise((resolve, reject) => { deadline = setTimeout(() => reject(new Error('Trace save exceeded 10 seconds; closing owned browser')), 10000); })]);
        } finally { clearTimeout(deadline); }
      }
    } finally {
      try { if (context) { await context.close(); resources.contextClosed = true; } }
      finally {
        try { if (browser) { await browser.close(); resources.browserClosed = !browser.isConnected(); } }
        finally { if (server.listening) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } resources.serverClosed = !server.listening; write(evidence, 'cleanup.json', resources); }
      }
    }
    write(evidence, 'source-integrity.json', { before: sourceBefore, after: hashes(), unchanged: JSON.stringify(sourceBefore) === JSON.stringify(hashes()) });
    assert.deepEqual(hashes(), sourceBefore, 'frozen product and reused fixtures must not change during scenario');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); resources.serverPort = server.address().port;
  write(evidence, 'resources.json', resources);
  const headless = process.env.TASK9_HEADED !== '1';
  browser = await playwright[engine].launch({ headless }); resources.browserStarted = true;
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'light', reducedMotion: 'no-preference' }); resources.contextStarted = true;
  write(evidence, 'resources.json', resources);
  await context.tracing.start({ screenshots: true, snapshots: true }); tracing = true;
  page = await context.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  const origin = `http://127.0.0.1:${resources.serverPort}`;
  // 로컬 무창 회귀 검사는 미커밋 코드의 실제 시간을 잰다. 이 기록은 정식 성능 기준으로 사용할 수 없다.
  const dirtyStatus = execFileSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' });
  const localDiagnostic = headless && !process.env.CI && process.env.GITHUB_ACTIONS !== 'true' && !!dirtyStatus;
  const performanceIdentity = localDiagnostic ? null : identity(root);
  write(evidence, 'environment.json', { node: process.version, executable: process.execPath, engine, browserVersion: browser.version(), headless, measuredOutsideGitHubActions: process.env.GITHUB_ACTIONS !== 'true', performanceIdentity, localDiagnostic, platform: os.platform(), release: os.release(), arch: os.arch(), cpu: os.cpus()[0]?.model, cpuCount: os.cpus().length, totalMemory: os.totalmem(), loadAverage: os.loadavg(), viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), dirtyStatus, sourceHashes: sourceBefore, service: 'deterministic desktop fixture; no authenticated provider request', measurement: 'trusted pointer click event through decoded selected target plus two animation frames; automation actionability time excluded' });
  if (count !== null) {
    await page.addInitScript({ content: `${seed}\nseedRequestWorkspaces(${count}); localStorage.setItem('5e.preview:5e.mode','pro'); localStorage.setItem('5e.preview:theme','light'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen','true'); window.fiveEDesktop.captureSources=async()=>[{name:'검증 캡처',data:window.__task2.original}];` });
    await page.addInitScript(() => {
      let actual;
      window.__task2ManagerReady = new Promise(resolve => {
        Object.defineProperty(window, '__task2Manager', { configurable: true, get: () => actual, set(value) { actual = value; resolve(value); } });
      });
    });
    await installAiMain(page, root, { seedReady: true, manager: '__task2Manager', state: '__integrationState' }, evidence);
    const entry = await inspectEntry(page, origin, runtime);
    write(evidence, 'entry-runtime.json', entry);
    await page.evaluate(async () => {
      let deadline;
      try {
        const manager = await Promise.race([window.__task2ManagerReady, new Promise((_resolve, reject) => { deadline = setTimeout(() => reject(new Error('Actual canonical manager initialization deadline exceeded')), 10000); })]);
        await manager.sharingSnapshot();
      } finally { clearTimeout(deadline); }
    });
    const welcome = page.locator('.tut-welcome-overlay .tut-banner-no'); if (await welcome.isVisible()) await welcome.click();
    await page.click('#ai-image-install-open');
    await selected(page, 0);
  }
  return { page, evidence, errors, origin,
    async pauseTracing() {
      await context.tracing.stop({ path: path.join(evidence, 'before-performance-trace.zip') });
      tracing = false;
    },
    async resumeTracing() {
      await context.tracing.start({ screenshots: true, snapshots: true });
      tracing = true;
    },
  };
}
async function selected(page, index) {
  // Comment markers are hidden by default and each task keeps its own marker visibility (83201a54 / ai-image-comments.js restoreViewState):
  // once this task is the selected one with its image decoded, press the real 「코멘트」 toggle while it still reports hidden.
  await page.waitForFunction(({ index, selector, canonical }) => {
    const panel = document.querySelector('#ai-image-panel');
    if (panel?.dataset.aiSelectedCandidateId !== `candidate-${index}` || ![...panel.querySelectorAll('.ai-generated-card img')].some(img => img.complete && img.naturalWidth === 512)) return false;
    if (canonical && panel.dataset.aiCommentsVisible === 'false') panel.querySelector('[data-ai-comment-visibility]')?.click();
    return [...panel.querySelectorAll(selector)].some(row => row.getBoundingClientRect().height > 0);
  }, { index, selector: visibleCommentSelector, canonical: canonicalRuntime });
}
async function select(page, index) { await page.click(taskButton(index)); await selected(page, index); }
async function content(page, count) {
  const snapshot = await page.evaluate(async selector => {
    const tabs = (await window.__task2Manager.sharingSnapshot()).workspaces.flatMap(w => w.tabs);
    const panel = document.querySelector('#ai-image-panel');
    return { tabs: tabs.map(tab => ({ id: tab.id, originals: tab.attachments.length, revisions: tab.generated.length, comments: tab.generated.reduce((n, item) => n + item.comments.length, 0), originalUnchanged: tab.attachments[0].data === window.__task2.original })), rows: panel.querySelectorAll('.ai-task-tab-select').length, navigationCopiesInDocument: document.querySelectorAll('[data-ai-tab-list] > [data-ai-workspace-link]').length, selected: panel.dataset.aiSelectedCandidateId, decoded: [...panel.querySelectorAll('.ai-image-card img')].filter(img => img.complete && img.naturalWidth === 512).length, visibleComments: [...panel.querySelectorAll(selector)].filter(el => el.getBoundingClientRect().height > 0).length };
  }, visibleCommentSelector);
  assert.equal(snapshot.tabs.length, count); assert.equal(snapshot.rows, count);
  if (canonicalRuntime) assert.equal(snapshot.navigationCopiesInDocument, count, 'Only the visible workspace contributes navigation copies to the document');
  assert.ok(snapshot.tabs.every(tab => tab.originals === 1 && tab.revisions === 1 && tab.comments === 1 && tab.originalUnchanged));
  assert.ok(snapshot.decoded >= 2); assert.ok(snapshot.visibleComments >= 1, 'selected populated task must display its comment');
  return snapshot;
}

for (const engine of ['chromium', 'webkit']) for (const count of [1, 10, 30]) {
  test(`${engine}: populated ${count} tasks retain visible content and cached click-to-paint performance across visual modes`, { timeout: 180000 }, async t => {
    const { page, evidence, errors, pauseTracing, resumeTracing } = await fixture(t, engine, `tasks-${count}`, count);
    // Given: every fixture task has an original, revision and area comment; warm every task through the real controls.
    const before = await content(page, count);
    if (canonicalRuntime) {
      const marker = page.locator(`${active} ${visibleCommentSelector}`).first();
      await marker.focus(); await marker.press('Enter');
      const popup = page.locator(`${active} [data-ai-comment-popover]`);
      await popup.waitFor({ state: 'visible' });
      assert.ok((await popup.locator('[data-ai-inline-editor]').inputValue()).length > 0, 'The visible marker opens the stored comment editor');
      await popup.locator('.ai-comment-popover-close').click();
    }
    const cold = [];
    for (let index = 0; index < count; index++) { const start = performance.now(); await select(page, index); cold.push(performance.now() - start); }
    await page.screenshot({ path: path.join(evidence, 'populated-last.png') });
    write(evidence, 'last-task-content.json', await content(page, count));
    await select(page, 0);
    if (canonicalRuntime && count > 1) {
      await checkTaskNavigation(page, count, 0, evidence);
      assert.equal(await page.locator('[id^="ai-workspace-"]').count(), 0);
      assert.equal(await page.evaluate(async () => (await __task2Manager.sharingSnapshot()).workspaces.length), 1);
    }
    const screenshots = [];
    const capture = async name => { const file = path.join(evidence, `${name}.png`); await page.screenshot({ path: file }); screenshots.push({ file, content: await content(page, count) }); };
    await capture('populated-light');
    // DOM snapshots and screenshot capture are diagnostic work, not application
    // click-to-paint latency. Preserve traces on either side of the benchmark.
    await pauseTracing();
    await page.bringToFront();
    await page.locator(active).evaluate(async node => { await document.fonts.ready; await Promise.all(node.getAnimations().map(animation => animation.finished)); });
    await page.evaluate(selector => {
      window.__polish = { samples: [], gaps: [], stop: false, last: performance.now(), started: performance.now() };
      window.__task2.longTasks = [];
      const tick = time => { if (window.__polish.stop) return; window.__polish.gaps.push(time - window.__polish.last); window.__polish.last = time; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      document.addEventListener('click', event => {
        const button = event.target.closest('#ai-image-panel .ai-task-tab-select'); if (!button || !event.isTrusted) return;
        const id = button.closest('[data-tab-id]').dataset.tabId;
        const start = performance.now();
        const inspect = () => {
          const panel = document.querySelector('#ai-image-panel');
          if (panel?.dataset.aiSelectedCandidateId !== id.replace('task-', 'candidate-') || ![...panel.querySelectorAll('.ai-generated-card img')].some(img => img.complete && img.naturalWidth === 512) || ![...panel.querySelectorAll(selector)].some(row => row.getBoundingClientRect().height > 0)) {
            if (performance.now() - start < 1000) requestAnimationFrame(inspect); else window.__polish.samples.push({ id, ms: performance.now() - start, ready: false }); return;
          }
          requestAnimationFrame(() => window.__polish.samples.push({ id, ms: performance.now() - start, ready: true }));
        }; requestAnimationFrame(inspect);
      }, true);
    }, visibleCommentSelector);
    // When: trusted cached selection clicks repeatedly cycle across the populated task set.
    for (let sample = 0; sample < 20; sample++) {
      const index = count === 1 ? 0 : (sample * 7 + 1) % count;
      await page.click(taskButton(index));
      await page.waitForFunction(n => window.__polish.samples.length >= n, sample + 1);
    }
    const perf = await page.evaluate(() => { window.__polish.stop = true; return { ...window.__polish, longTaskSupported: window.__task2.longTaskSupported, longTasks: window.__task2.longTasks.filter(entry => entry.start >= window.__polish.started), dpr: devicePixelRatio }; });
    await resumeTracing();
    const times = perf.samples.map(row => row.ms).sort((a, b) => a - b);
    const report = { count, engine, coldSelectionIncludingAutomationMs: cold, ...perf, minimumMs: times[0], medianMs: times[10], p95Ms: times[18], maximumMs: times.at(-1), over100ms: times.filter(ms => ms >= 100).length, longTasksOver50ms: perf.longTasks.filter(row => row.duration > 50), rafGapsOver50ms: perf.gaps.filter(ms => ms > 50), webkitLimitation: engine === 'webkit' ? 'Long Tasks API unavailable: RAF gaps are rendering-stall observations, not proof of main-thread task duration.' : null };
    write(evidence, 'performance.json', report);
    // Then: exact selected decoded content reaches the rendered surface within the stated target for every sample.
    assert.equal(perf.samples.length, 20); assert.ok(perf.samples.every(row => row.ready));
    if (physicalReference) {
      write(evidence, 'timing-acceptance.json', { source: 'physical-reference', sourceCommit: physicalReference.sourceCommit, identity: physicalReference.identity, scenario: `${engine}/tasks-${count}`, hostedVmTiming: report, reference: physicalReference.scenarios.find(row => row.engine === engine && row.name === `tasks-${count}`).performance });
      console.log(`${engine}/${count}: functional assertions remain live; hosted VM timing is diagnostic; verified physical Retina reference enforces every sample <100ms and no >50ms long tasks.`);
    } else {
      const diagnostic = !!process.env.CI;
      timingCheck(report.over100ms === 0, engine + '/' + count + ' 선택 100ms 이상 ' + report.over100ms + '건', diagnostic);
      if (perf.longTaskSupported) timingCheck(report.longTasksOver50ms.length === 0,
        engine + '/' + count + ' 긴 작업 50ms 초과 ' + report.longTasksOver50ms.length + '건', diagnostic);
    }
    await select(page, 0);
    // 12-09: 1.7.3(12-05) 화면 색 단추는 드롭다운(모드·선명도) — 단추를 열고 「다크네이비」를 고른다.
    await page.click(`${active} [data-ai-close]`); await page.evaluate(async () => (await import('/js/color-mode.js?v=1.7.0-four-session-integration')).setColorMode('navy')); await page.click('#ai-image-install-open');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
    await capture('populated-dark-reduced');
    if (canonicalRuntime) await page.locator(`${active} .ai-compare-menu summary`).click();
    await page.click(`${active} [data-ai-compare]`);
    await page.waitForFunction(() => [...document.querySelectorAll('.ai-comparison-pane image')].length === 2 && [...document.querySelectorAll('.ai-comparison-pane image')].every(img => img.hasAttribute('href')));
    assert.equal(await page.getByLabel('왼쪽 비교 버전', { exact: true }).inputValue(), 'source-0');
    assert.equal(await page.getByLabel('오른쪽 비교 버전', { exact: true }).inputValue(), 'candidate-0');
    const views = () => page.locator('.ai-comparison-pane svg').evaluateAll(nodes => nodes.map(node => node.getAttribute('viewBox')));
    const fitViews = await views();
    await page.getByRole('button', { name: '비교 확대', exact: true }).click();
    await page.getByRole('button', { name: '비교 확대', exact: true }).click();
    await page.locator('.ai-comparison-stage').focus(); await page.keyboard.press('ArrowRight');
    const zoomViews = await views(); assert.equal(zoomViews[0], zoomViews[1]); assert.notEqual(zoomViews[0], fitViews[0]);
    await page.getByRole('slider').focus(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await page.getByRole('slider').getAttribute('aria-valuenow'), '10');
    await page.screenshot({ path: path.join(evidence, 'compare-dark-retina-zoompan.png') });
    if (canonicalRuntime) await page.locator(`${active} .ai-compare-menu summary`).click();
    await page.click(`${active} [data-ai-compare]`);
    assert.equal(await page.locator(`${active} [data-ai-capture]`).count(), 0, 'retired capture entry is absent');
    write(evidence, 'visual-content.json', { before, screenshots, comparison: { fitViews, zoomViews, left: 'source-0', right: 'candidate-0' }, errors, sends: await page.evaluate(() => window.__task2.sends.length) });
    if (canonicalRuntime && count === 30) {
      // 초기 자료를 다시 만드는 경우를 잡기 위해 창을 옮기기 직전 서로 다른 입력을 남긴다.
      await select(page, 0);
      const chat = page.locator('#ai-image-panel [data-ai-chat-input]');
      await chat.fill('첫 작업의 입력');
      await select(page, 1);
      assert.equal(await chat.inputValue(), '');
      await chat.fill('둘째 작업의 입력');
      await select(page, 0);
      assert.equal(await chat.inputValue(), '첫 작업의 입력');
      const snapshot = () => page.evaluate(async () => {
        const manager = await window.__task2ManagerReady;
        const { workspaces } = await manager.sharingSnapshot();
        const tasks = workspaces.flatMap(workspace => workspace.tabs.map(({id, input, chatDraft, attachments, generated}) => ({
          id, input, chatDraft, originals: attachments.map(item => item.data),
          results: generated.map(({id, data, comments}) => ({id, data, comments})),
        }))).sort((a, b) => a.id.localeCompare(b.id));
        return { owners: workspaces.filter(workspace => workspace.tabs.length).length, tasks };
      });
      // 종료 저장을 따로 요청하지 않고, 입력 직후 작업을 전환한 상태에서 새로고침한다.
      const saved = await snapshot();
      assert.equal(saved.owners, 1);
      assert.equal(new Set(saved.tasks.map(item => item.id)).size, count);
      assert.equal(saved.tasks.find(item => item.id === 'task-1').chatDraft, '둘째 작업의 입력');
      assert.ok(saved.tasks.find(item => item.id === 'task-1').input.endsWith('둘째 작업의 입력'));
      assert.equal(saved.tasks.length, count);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const reopened = await snapshot();
      assert.deepEqual(reopened, saved, '다시 연 각 작업의 원본·수정본·코멘트가 저장 전과 같다');
      await page.click('#ai-image-install-open');
      assert.equal(await chat.inputValue(), '첫 작업의 입력');
      await select(page, 1);
      assert.equal(await chat.inputValue(), '둘째 작업의 입력');
      await select(page, count - 1);
      write(evidence, 'reopened.json', { owners: reopened.owners, selected: (await content(page, count)).selected });
    }
    assert.deepEqual(errors, []); assert.equal(await page.evaluate(() => window.__task2.sends.length), 0);
  });
}

for (const engine of ['chromium', 'webkit']) test(`${engine}: dark reduced-motion crop preserves target geometry through slow decode, retry and reopen`, { timeout: 90000 }, async t => {
  const { page, evidence, errors, origin, pauseTracing, resumeTracing } = await fixture(t, engine, 'loading');
  process.env.PREVIEW_URL = origin;
  const ui = await installCropFixture(page, { root, evidence, held: ['original-2', 'thumbnail-2', 'continuous-2'] });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const load = ui.locator('[data-unilib-crop-load-state]');
  const image = ui.locator('[data-unilib-crop-image]');
  // 12-01 시안 23: 라이브러리 자르기 확대경은 영역 막대 끝 단추(helpers/crop-loading-fixture.cjs libraryMagnifier).
  const libraryMagnifier = cropLibraryMagnifier(page, ui);
  assert.equal(await libraryMagnifier.isChecked(), false, 'library crop magnifier starts off');
  await libraryMagnifier.check();
  await pointerOnImage(page, ui);
  await page.locator('#library-crop-magnifier').waitFor({ state: 'visible' });
  await ui.locator('[data-unilib-crop-zoom-in]').click();
  await pointerOnImage(page, ui, .9);
  await ui.locator('[data-unilib-crop-canvas]').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await page.screenshot({ path: path.join(evidence, 'dark-zoom-edge-lens.png') });
  await page.evaluate(() => { window.cropActionAfter = window.cropFixtureLog.length; for (const key of ['original-2', 'thumbnail-2', 'continuous-2']) if (window.cropGates[key]?.released !== false) throw new Error(`Missing pre-armed gate ${key}`); });
  await pauseTracing();
  await ui.locator('[data-unilib-crop-page-next]').click(); await load.waitFor({ state: 'visible' });
  await ui.locator('.unilib-crop-load-paper').waitFor({ state: 'visible' });
  const transition = await ui.locator('[data-unilib-crop-canvas]').evaluate(async node => {
    const start = performance.now(); const animations = node.getAnimations();
    const timings = animations.map(animation => ({ keyframes: animation.effect.getKeyframes(), timing: animation.effect.getTiming() }));
    await Promise.all(animations.map(animation => animation.finished));
    return { timings, settledMs: performance.now() - start };
  });
  await resumeTracing();
  write(evidence, 'loading-transition.json', transition);
  assert.ok(transition.timings.every(item => item.timing.duration <= 1), 'reduced motion must not animate loading geometry for more than 1ms');
  if (physicalReference) write(evidence, 'timing-acceptance.json', { source: 'physical-reference', sourceCommit: physicalReference.sourceCommit, scenario: `${engine}/loading`, hostedVmTiming: transition, reference: physicalReference.scenarios.find(row => row.engine === engine && row.name === 'loading').transition });
  else timingCheck(transition.settledMs < 100, engine + ' 로딩 전환 ' + transition.settledMs + 'ms (기준 100ms 미만)', !!process.env.CI);
  const skeleton = await ui.locator('.unilib-crop-load-paper').boundingBox();
  write(evidence, 'loading-geometry-diagnostic.json', { skeleton, diagnostic: await ui.evaluate(el => [...el.querySelectorAll('[data-unilib-crop-stage], [data-unilib-crop-load-state], .unilib-crop-load-paper, [data-unilib-crop-image], [data-unilib-crop-canvas]')].map(node => ({className: node.className, rect:node.getBoundingClientRect().toJSON(), style:node.getAttribute('style'), computed:{height:getComputedStyle(node).height,minHeight:getComputedStyle(node).minHeight,maxHeight:getComputedStyle(node).maxHeight,aspectRatio:getComputedStyle(node).aspectRatio}, hidden:node.hidden}))) });
  assert.ok(Math.abs(skeleton.width / skeleton.height - 2) < .01); assert.equal(await image.isVisible(), false);
  await ui.locator('[data-unilib-crop-canvas]').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await page.screenshot({ path: path.join(evidence, 'slow-neutral-landscape.png') });
  // 12-09: 838b735c — 흐린 썸네일이 먼저 오면 덮개 미리보기(.unilib-crop-load-preview) 없이 그 쪽으로 자르기 칸이 준비되고,
  // 원본은 「고해상도 원본 준비 중…」 동안 같은 자리에서 갈아 끼운다(tests/test-ai-crop-loading-browser.cjs와 같은 흐름).
  await page.evaluate(() => { window.holdCrop('decode-2'); window.cropGates['thumbnail-2'].release(); });
  await page.evaluate(async () => { await window.waitCropEvent({ phase: 'editor-decode-start', number: 2, kind: 'preview' }, window.cropActionAfter); await window.waitCropEvent({ phase: 'decode-held', number: 2 }, window.cropActionAfter); });
  assert.equal(await load.isVisible(), true);
  await ui.locator('[data-unilib-crop-canvas]').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await page.screenshot({ path: path.join(evidence, 'decode-pending-target-only.png') });
  await page.evaluate(() => window.cropGates['decode-2'].release()); await load.waitFor({ state: 'hidden' });
  assert.equal(await ui.locator('.unilib-crop-load-preview').isVisible(), false);
  await page.evaluate(() => window.cropGates['original-2'].release());
  await ui.locator('[data-unilib-crop-quality]').waitFor({ state: 'hidden' });
  assert.equal(await image.evaluate(img => img.naturalWidth), 800);
  await page.evaluate(() => window.cropGates['continuous-2'].release());
  await page.evaluate(() => { window.cropBrokenPage = 3; });
  await ui.locator('[data-unilib-crop-page-next]').click();
  await ui.locator('[data-unilib-crop-load-state][data-state="error"]').waitFor();
  await ui.locator('[data-unilib-crop-canvas]').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await page.screenshot({ path: path.join(evidence, 'decode-failed.png') });
  await page.evaluate(() => { window.cropBrokenPage = null; }); await ui.locator('[data-unilib-crop-retry]').click(); await load.waitFor({ state: 'hidden' });
  assert.equal(await image.evaluate(img => img.naturalWidth), 700);
  await page.evaluate(() => { window.cropActionAfter = window.cropFixtureLog.length; for (const key of ['original-2', 'thumbnail-2', 'continuous-2']) window.holdCrop(key); });
  await ui.locator('[data-unilib-crop-page-prev]').click(); await load.waitFor({ state: 'visible' });
  const canceledOperations = await page.evaluate(() => window.cropFixtureLog.filter(row => row.phase === 'editor-start' && row.number === 2 && row.sequence > window.cropActionAfter).map(row => row.sequence));
  assert.ok(canceledOperations.length > 0, 'The canceled page has an actual started editor operation');
  await ui.locator('[data-unilib-crop-cancel]').click(); await ui.locator('[data-result-id="geometry-book:page:1"]').click(); await ui.locator('[data-unilib-adjust]').click(); await load.waitFor({ state: 'hidden' });
  await page.evaluate(async operations => { for (const key of ['original-2', 'thumbnail-2', 'continuous-2']) window.cropGates[key].release(); await Promise.all(operations.flatMap(operation => ['editor-settled', 'editor-original-settled', 'editor-fast-settled'].map(phase => window.waitCropEvent({ phase, operation })))); }, canceledOperations);
  write(evidence, 'loading-gate-events.json', await captureCropEvidence(page));
  assert.equal(await image.evaluate(img => img.naturalWidth), 600);
  const pointer = await pointerOnImage(page, ui);
  await page.touchscreen.tap(pointer.point.x, pointer.point.y); await page.locator('#library-crop-magnifier').waitFor({ state: 'hidden' });
  await ui.locator('[data-unilib-crop-canvas]').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  await page.screenshot({ path: path.join(evidence, 'reopened-original-touch.png') });
  await ui.locator('[data-unilib-crop-cancel]').click(); await page.evaluate(() => window.cropFixture.close());
  assert.deepEqual(errors, []);
  write(evidence, 'results.json', { skeleton, slowTargetRatio: 2, decodedWidth: 800, retryWidth: 700, reopenedWidth: 600, touchHidesLens: true, dark: true, reducedMotion: true, errors });
});

async function checkTaskNavigation(page, count, expectedClosed, evidence) {
  await page.evaluate(() => {
    window.__initialTaskRows = new Set(document.querySelectorAll('#ai-image-panel [data-ai-workspace-link]'));
    window.__closedWorkspaceMutations = [];
    const panels = [...document.querySelectorAll('[id^="ai-workspace-"], #ai-image-panel')]
      .filter(node => node.hidden && node.inert);
    window.__closedWorkspaceCount = panels.length;
    window.__closedWorkspaceObserver = new MutationObserver(records => {
      window.__closedWorkspaceMutations.push(...records.map(row => ({ id: row.target.id, attribute: row.attributeName })));
    });
    for (const node of panels) {
      window.__closedWorkspaceObserver.observe(node, { attributes: true,
        attributeFilter: ['id', 'hidden', 'inert', 'style', 'aria-hidden', 'data-modal-motion-state', 'data-ai-local-erase-active'] });
      // 작업을 바꿔도 다른 작업대의 닫힌 비교창과 꺼진 지우개는 다시 설정하지 않는다.
      const comparison = node.querySelector('.ai-inline-comparison[hidden]');
      if (!comparison) throw Error('닫힌 작업대의 비교창을 찾지 못했습니다.');
      window.__closedWorkspaceObserver.observe(comparison, { attributes: true, attributeFilter: ['hidden'] });
    }
  });
  await select(page, 1);
  await page.waitForFunction(count => {
    const images = [...document.querySelectorAll('#ai-image-panel .ai-task-tab-thumb')];
    return images.length === count && images.every(img => img.complete && img.naturalWidth > 0);
  }, count);
  const closed = await page.evaluate(() => {
    window.__closedWorkspaceObserver.disconnect();
    const rows = [...document.querySelectorAll('#ai-image-panel [data-ai-workspace-link]')];
    return { count: window.__closedWorkspaceCount, mutations: window.__closedWorkspaceMutations,
      reused: rows.filter(row => window.__initialTaskRows.has(row)).length,
      widths: rows.map(row => row.querySelector('.ai-task-tab-thumb').naturalWidth) };
  });
  assert.equal(closed.reused, count, '작업을 바꿔도 같은 목록 행을 옮겨 쓴다');
  assert.ok(closed.widths.every(width => width > 0 && width <= 96), '목록에는 축소본만 표시한다');
  assert.equal(closed.count, expectedClosed, '별도 작업창만 보존하고 단순 선택으로 창을 늘리지 않는다');
  assert.deepEqual(closed.mutations, [], 'Task switching does not restyle already closed workspaces');
  write(evidence, 'closed-workspace-mutations.json', closed);
  await select(page, 0);
}

// 같은 창에 속한 탭과, 각자 실행·저장을 맡은 독립 창을 모두 확인한다.
if (canonicalRuntime) for (const engine of ['chromium', 'webkit']) {
  test(`${engine}: 다른 창을 건드리지 않고 같은 창의 탭을 전환한다`, {timeout:90000}, async t => {
    const { page, evidence, errors } = await fixture(t, engine, 'independent-tasks', 2);
    await page.evaluate(async () => {
      const references = Array.from({length:8}, (_,i) => ({name:'독립 그림 '+i, dataUrl:__task2.original}));
      await __task2Manager.openIndependentReferences({references, startGeneration:false, reveal:true});
    });
    await select(page, 0);
    await checkTaskNavigation(page, 10, 8, evidence);
    assert.deepEqual(errors, []);
  });
}
