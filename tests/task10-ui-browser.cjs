const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:18810/';
const evidenceDir = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/task10');
fs.mkdirSync(evidenceDir, { recursive: true });

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function pageData(id, name, objects, guides) {
  return {
    id, name, meta: { number: '', points: '' }, objects, guides,
    artboard: { w: 90, h: 60 },
    layers: [1, 2, 3].map(layerId => ({ id: layerId, name: `레이어 ${layerId}`, visible: true })),
  };
}

const imageSource = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLQkwAAAABJRU5ErkJggg==';
const projectA = {
  pages: [
    pageData('A1', '복구할 도면 A', [
      { id: 'line-a', type: 'line', layerId: 1, p1: { x: 1, y: 2 }, p2: { x: 30, y: 20 } },
      { id: 'image-a', type: 'image', layerId: 1, x: 4, y: 6, w: 12, h: 8, src: imageSource, opacity: 1 },
    ], [{ id: 'guide-a', axis: 'x', position: 7 }]),
    pageData('A2', '복구할 도면 A 2쪽', [
      { id: 'line-a2', type: 'line', layerId: 1, p1: { x: 2, y: 3 }, p2: { x: 18, y: 24 } },
    ], [{ id: 'guide-a2', axis: 'y', position: 11 }]),
  ],
  activePageId: 'A1',
};

async function waitFrames(page, count) {
  await page.evaluate(frameCount => new Promise(resolve => {
    let remaining = frameCount;
    const next = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }), count);
}

async function resetDatabases(page) {
  await page.evaluate(async () => {
    for (const name of ['5e-preview-autosave', '5e-autosave']) {
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("DB 초기화 차단 · " + name));
      });
    }
  });
}

async function setProject(page, project) {
  await page.evaluate(async payload => {
    const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
    const active = payload.pages.find(candidate => candidate.id === payload.activePageId);
    state.update(current => {
      current.pages = structuredClone(payload.pages);
      current.activePageId = payload.activePageId;
      current.objects = structuredClone(active.objects);
      current.guides = structuredClone(active.guides);
      current.layers = structuredClone(active.layers);
      current.artboard = structuredClone(active.artboard);
      current.activeLayerId = 1;
      current.selectedIds = [];
      current.selectedGuideId = null;
      current.undoStack = [];
      current.redoStack = [];
    });
  }, project);
}

async function projectSnapshot(page) {
  return page.evaluate(async () => {
    const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
    const { serialize } = await import('/js/project-io.js?v=1.7.0-four-session-integration');
    const data = serialize(state.get());
    return { pages: data.pages, activePageId: data.activePageId };
  });
}

async function dismissTutorial(page) {
  const skip = page.getByRole('button', { name: '건너뛰기', exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function run() {
  const report = {
    passed: false,
    base,
    browser: null,
    diagnostics: [],
    accessibility: {},
    recovery: {},
    focus: {},
    mobile: {},
    teardown: {},
  };
  const browser = await (process.env.FOCUS_BROWSER === 'webkit' ? webkit : chromium).launch({ headless: false });
  report.browser = browser.version();
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
      locale: 'ko-KR',
    });
    context.on('page', candidate => {
      candidate.on('pageerror', error => report.diagnostics.push({ kind: 'pageerror', message: error.message }));
      candidate.on('console', message => {
        if (message.type() === 'error') report.diagnostics.push({ kind: 'console', message: message.text() });
      });
    });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(base).origin || url.protocol === 'data:' || url.protocol === 'blob:') {
        return route.continue();
      }
      report.diagnostics.push({ kind: 'blocked-network', origin: url.origin, path: url.pathname });
      return route.abort('blockedbyclient');
    });
    await context.addInitScript(() => {
      try {
        localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
        localStorage.setItem('5e.tutorial.bannerSeen', 'true');
      } catch {}
    });
    const page = await context.newPage();
    // 앱이 연결을 열기 전 같은 출처의 빈 페이지에서 초기화한다.
    const blank = new URL('/test-db-reset', base).href;
    await page.route(blank, route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto(blank);
    await resetDatabases(page);
    await page.goto(`${base}?mode=pro&mobile=0`);
    await dismissTutorial(page);
    await setProject(page, projectA);

    await page.evaluate(() => { void window.fiveEModeSwitch(); });
    const modeDialog = page.locator('.mode-switch-dialog [role="alertdialog"]');
    await modeDialog.waitFor();
    report.accessibility.modeDialog = await modeDialog.ariaSnapshot();
    assert.match(report.accessibility.modeDialog, /^- alertdialog "Lite로 바꿀까요\?":/);
    assert.match(report.accessibility.modeDialog, /지금 작업을 그대로 이어 쓰거나/);
    assert.equal(await modeDialog.getAttribute('aria-labelledby') !== null, true);
    assert.equal(await modeDialog.getAttribute('aria-describedby') !== null, true);
    // 1.7.3 공용 확인 창: 가선택된 「유지하고 전환」에 처음 초점이 있다(Enter로 바로 눌림).
    assert.equal(await modeDialog.locator('button:focus').textContent(), '유지하고 전환');
    await page.waitForTimeout(200); // 열린 직후 150ms 안의 Enter·Space는 공용 확인 창이 무시한다.
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), '취소');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('html').getAttribute('data-mode'), 'pro');
    await page.evaluate(() => { void window.fiveEModeSwitch(); });
    await modeDialog.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('html').getAttribute('data-mode'), 'pro');

    const beforeFailure = await projectSnapshot(page);
    await page.evaluate(() => {
      window.__task10Open = indexedDB.open.bind(indexedDB);
      indexedDB.open = () => { throw new Error('forced checkpoint failure'); };
    });
    await page.evaluate(() => { void window.fiveEModeSwitch(); });
    await page.getByRole('button', { name: '새 작업으로 전환', exact: true }).click();
    await page.getByText('모드 전환 실패', { exact: true }).waitFor();
    assert.deepEqual(await projectSnapshot(page), beforeFailure);
    assert.equal(await page.locator('html').getAttribute('data-mode'), 'pro');
    await page.getByRole('button', { name: '확인', exact: true }).click();
    await page.evaluate(() => {
      indexedDB.open = window.__task10Open;
      delete window.__task10Open;
    });
    report.recovery.failureRefusedSwitch = true;

    await page.evaluate(() => { void window.fiveEModeSwitch(); });
    await page.getByRole('button', { name: '새 작업으로 전환', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'lite');
    await page.waitForFunction(() => !document.documentElement.classList.contains('mode-transition'));
    const projectB = {
      pages: [pageData('B1', '새 도면 B', [
        { id: 'line-b', type: 'line', layerId: 1, p1: { x: 1, y: 1 }, p2: { x: 8, y: 8 } },
      ], [])],
      activePageId: 'B1',
    };
    await setProject(page, projectB);
    for (let save = 1; save <= 9; save += 1) {
      await page.evaluate(value => {
        window.dispatchEvent(new Event('keydown'));
        return import('/js/state.js?v=1.7.0-four-session-integration').then(({ state }) => {
          state.update(current => { current.objects[0].p1.x = value; });
          window.dispatchEvent(new Event('pagehide'));
        });
      }, save);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(300);
    await page.reload();

    const recoveryDialog = page.locator('.recovery-checkpoint-dialog [role="dialog"]');
    await recoveryDialog.waitFor();
    report.accessibility.recoveryDialog = await recoveryDialog.ariaSnapshot();
    assert.match(report.accessibility.recoveryDialog, /이어서 할 작업 고르기/);
    assert.match(report.accessibility.recoveryDialog, /복구할 도면 A/);
    assert.match(report.accessibility.recoveryDialog, /2쪽/);
    assert.equal(await recoveryDialog.locator('input:checked').count(), 1);
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(evidenceDir, 'recovery-dialog.png') });
    await recoveryDialog.locator('.recovery-checkpoint-row', { hasText: '복구할 도면 A' }).locator('input').check();
    await page.getByRole('button', { name: '이어서 하기', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.recovery-checkpoint-dialog'));
    await page.waitForTimeout(350);
    assert.equal(await page.getByText('작업 복구', { exact: true }).count(), 0);
    const restored = await projectSnapshot(page);
    assert.equal(restored.pages.length, 2);
    assert.equal(restored.pages[0].name, '복구할 도면 A');
    assert.equal(restored.pages[0].objects.some(object => object.id === 'image-a'), true);
    assert.equal(restored.pages[0].guides.some(guide => guide.id === 'guide-a'), true);
    assert.equal(restored.pages[1].objects.some(object => object.id === 'line-a2'), true);
    report.recovery.restored = clone(restored);

    const liteCanvas = page.locator('#canvas');
    const liteCanvasBox = await liteCanvas.boundingBox();
    await page.mouse.click(liteCanvasBox.x + liteCanvasBox.width / 2, liteCanvasBox.y + liteCanvasBox.height / 2);
    await page.keyboard.press('ArrowRight');
    assert.equal(await liteCanvas.evaluate(element => getComputedStyle(element).outlineStyle), 'none',
      'Lite canvas must not gain a viewport frame after pointer editing');
    await page.screenshot({ path: path.join(evidenceDir, 'lite-canvas-pointer-no-frame.png') });

    await page.evaluate(() => { void window.fiveEModeSwitch(); });
    const keepDialog = page.locator('.mode-switch-dialog [role="alertdialog"]');
    await keepDialog.waitFor();
    const keepSnapshot = await keepDialog.ariaSnapshot();
    assert.match(keepSnapshot, /^- alertdialog "Pro로 바꿀까요\?":/);
    const keepButton = page.getByRole('button', { name: '유지하고 전환', exact: true });
    await page.keyboard.press('Tab');
    await keepButton.focus();
    assert.equal(await keepButton.evaluate(element => element.matches(':focus-visible')), true);
    // 1.7.3 공용 확인 창: 초점·가선택은 외곽선 대신 돌지 않는 얇은 고리(box-shadow) 하나로 보인다.
    assert.match(await keepButton.evaluate(element => getComputedStyle(element).boxShadow), /rgb\(111, 140, 181\)/,
      'keyboard focus must remain visible before pointer input');
    await page.waitForTimeout(350);
    const keepBox = await keepButton.boundingBox();
    await page.mouse.move(keepBox.x + keepBox.width / 2, keepBox.y + keepBox.height / 2);
    await page.mouse.down();
    assert.deepEqual(await keepButton.evaluate(element => ({
      outline: getComputedStyle(element).outlineStyle,
      shadow: getComputedStyle(element).boxShadow,
    })).then(v => ({ outline: v.outline, ring: /0px 0px 0px 2px, rgb\(111, 140, 181\) 0px 0px 0px 3px$/.test(v.shadow) })), { outline: 'none', ring: true },
    'pointer pressing keeps only the one static preselection ring (no outline)');
    await page.screenshot({ path: path.join(evidenceDir, 'modal-pointer-no-ring.png') });
    await page.mouse.up();
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'pro');
    await page.waitForFunction(() => !document.documentElement.classList.contains('mode-transition'));
    assert.deepEqual(await projectSnapshot(page), restored);
    report.accessibility.keepDialog = keepSnapshot;

    const canvas = page.locator('#canvas');
    const initialOutline = await canvas.evaluate(element => getComputedStyle(element).outlineStyle);
    assert.equal(initialOutline, 'none');
    await page.locator('#file-menu-btn').focus();
    let tabCount = 0;
    while (tabCount < 50 && await page.evaluate(() => document.activeElement?.id) !== 'canvas') {
      await page.keyboard.press('Tab');
      tabCount += 1;
    }
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'canvas');
    const keyboardOutline = await canvas.evaluate(element => {
      const style = getComputedStyle(element);
      return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor };
    });
    assert.equal(keyboardOutline.style, 'solid');
    assert.equal(keyboardOutline.width, '1px'); // 10-28 출제 지적 3: 키보드 초점은 은은한 1px 선 하나(css/focus-calm.css)
    await page.screenshot({ path: path.join(evidenceDir, 'canvas-keyboard-focus.png') });
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const pointerOutline = await canvas.evaluate(element => ({
      style: getComputedStyle(element).outlineStyle,
      pointerClass: element.classList.contains('pointer-focused'),
    }));
    assert.equal(pointerOutline.pointerClass, true);
    assert.equal(pointerOutline.style, 'none');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await canvas.evaluate(element => ({
      focused: document.activeElement === element,
      pointerClass: element.classList.contains('pointer-focused'),
      outline: getComputedStyle(element).outlineStyle,
    })), { focused: true, pointerClass: true, outline: 'none' },
    'using a canvas shortcut after pointer focus must not draw a viewport frame');
    await page.screenshot({ path: path.join(evidenceDir, 'canvas-pointer-no-frame.png') });
    report.focus = { initialOutline, tabCount, keyboardOutline, pointerOutline };
    await context.close();

    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      hasTouch: true,
      isMobile: true,
    });
    await mobileContext.addInitScript(() => {
      try {
        localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
        localStorage.setItem('5e.tutorial.bannerSeen', 'true');
      } catch {}
      const original = window.requestAnimationFrame.bind(window);
      window.__task10RefreshFrames = 0;
      window.requestAnimationFrame = callback => original(time => {
        if (callback?.name === 'refreshZoomReadout') window.__task10RefreshFrames += 1;
        callback(time);
      });
    });
    const mobile = await mobileContext.newPage();
    await mobile.goto(`${base}?mobile=1`);
    await waitFrames(mobile, 120);
    const hidden = await mobile.evaluate(() => ({
      width: document.getElementById('canvas').getBoundingClientRect().width,
      refreshFrames: window.__task10RefreshFrames,
    }));
    assert.equal(hidden.width, 0);
    assert.equal(hidden.refreshFrames, 0);
    await mobile.screenshot({ path: path.join(evidenceDir, 'mobile-hidden-390x844.png') });
    await mobile.evaluate(() => {
      const readout = document.getElementById('zoom-readout');
      window.__task10ZoomMutations = 0;
      new MutationObserver(() => { window.__task10ZoomMutations += 1; })
        .observe(readout, { childList: true, characterData: true, subtree: true });
      document.documentElement.classList.remove('mobile-image-mode');
      document.getElementById('ai-image-panel').hidden = true;
    });
    await mobile.waitForFunction(() => document.getElementById('canvas').getBoundingClientRect().width > 0);
    await mobile.waitForFunction(() => document.getElementById('zoom-readout').textContent !== '0%');
    await waitFrames(mobile, 20);
    const reveal = await mobile.evaluate(() => ({
      width: document.getElementById('canvas').getBoundingClientRect().width,
      zoom: document.getElementById('zoom-readout').textContent,
      mutations: window.__task10ZoomMutations,
    }));
    await waitFrames(mobile, 20);
    assert.equal(await mobile.evaluate(() => window.__task10ZoomMutations), reveal.mutations);
    await mobile.setViewportSize({ width: 420, height: 844 });
    await mobile.waitForFunction(previous => window.__task10ZoomMutations > previous, reveal.mutations);
    const resized = await mobile.evaluate(() => ({
      width: document.getElementById('canvas').getBoundingClientRect().width,
      zoom: document.getElementById('zoom-readout').textContent,
      mutations: window.__task10ZoomMutations,
    }));
    report.mobile = { hidden, reveal, resized };
    await mobile.screenshot({ path: path.join(evidenceDir, 'mobile-revealed-resized.png') });
    await mobileContext.close();

    assert.deepEqual(report.diagnostics.filter(item => item.kind === 'pageerror'), []);
    report.passed = true;
  } finally {
    await browser.close();
    report.teardown = { browserClosed: true, serverOwnedByHarness: false, profile: 'ephemeral Playwright contexts closed' };
    fs.writeFileSync(path.join(evidenceDir, 'browser-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(JSON.stringify(report, null, 2));
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
