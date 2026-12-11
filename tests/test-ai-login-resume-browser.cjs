const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium, webkit } = require('playwright');
const { waitForDom, installApp, openCropLibrary, cropReferences, clipItems, clipboardToAi, importedTabs, beginMotionSamples, stopMotionSamples } = require('./helpers/ai-login-resume-fixture.cjs');
const root = path.resolve(__dirname, '..');
const evidence = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/ai-login-resume-20261009');
fs.mkdirSync(evidence, { recursive: true });
let preview = process.env.RELEASE_URL || process.env.PREVIEW_URL, server;

test.before(async () => {
  if (preview) return;
  server = spawn(process.execPath, ['scripts/preview-local-server.cjs'], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
  preview = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Preview server did not start')), 10000);
    server.once('error', reject);
    server.once('exit', code => { clearTimeout(timer); reject(new Error(`Preview exited: ${code}`)); });
    server.stdout.on('data', chunk => {
      const match = String(chunk).match(/Local preview: (http:\/\/127\.0\.0\.1:\d+\/preview\/)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
});
test.after(async () => {
  if(!server || server.exitCode!==null || server.signalCode!==null)return;
  const closed=once(server,'close',{signal:AbortSignal.timeout(5000)});
  server.kill('SIGTERM');
  await closed;
});

// 1.7.3(786814d3·88b67b99): 라이브러리 자르기 → 작업대 → AI(로그인 대기 → 이어 하기)가 자르기 → 5E 클립보드 → AI 칸 → AI 창으로 바뀌었다.
// 클립보드 길은 AI 창을 여는 데 로그인을 묻지 않는다(main.js onAi → aiPanel.open, ai-login-handoff를 거치지 않음). 로그인은 생성을 시작할 때 AI 창이 묻는다.
// 그래서 이 검사는 같은 뜻을 새 길에서 지킨다: 자른 그림이 바이트·이름·순서·묶음 그대로 AI 작업이 되고, 로그인 전후·취소·새로고침·저장 실패가 끼어도
// 잃거나 두 번 들어가지 않으며, 로그인 완료나 상태 알림이 생성 요청을 보내거나 닫은 작업 창을 다시 열지 않는다.
// 클립보드는 PDF 출처(provenance)를 AI 작업까지 넘기지 않으므로(onAi가 dataUrl·name만 넘김) 출처 비교는 뺐다.
function assertPreserved(actual, wanted, grouping) {
  assert.deepEqual(actual.map(tab => tab.attachments), grouping.map(indices => indices.map(index => ({ name: wanted[index].name, data: wanted[index].src }))),
    'real cropped PNG bytes, name, group and order survive the clipboard handoff exactly once');
}
async function assertDistinctCrops(page, clipped, count) {
  assert.equal(clipped.length, count);
  const original = await page.evaluate(() => loginResumeOriginal);
  assert.equal(clipped.every(item => item.src !== original && /^data:image\/png;base64,/.test(item.src)), true, 'the clipboard holds cropped pixels rather than the full PDF page');
  assert.equal(new Set(clipped.map(item => item.src)).size, count, 'different crop regions carry distinguishable PNGs');
}
const aiOverlay = page => page.locator('.modal-overlay:not([hidden])').filter({ has: page.locator('[data-ai-tabs]') });

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  if (process.env.LOGIN_RESUME_ENGINE && process.env.LOGIN_RESUME_ENGINE !== engineName) continue;
  test(`library image login handoff in ${engineName}`, { timeout: 240000 }, async t => {
    const browser = await engine.launch({ headless: true });
    t.after(() => browser.close());
    const scenario = async (name, run, options = {}) => {
      if (process.env.LOGIN_RESUME_CASE && !name.includes(process.env.LOGIN_RESUME_CASE)) return;
      await t.test(name, { timeout: 45000 }, async st => {
        const directory = path.join(evidence, engineName, name.replace(/[^a-z0-9]+/gi, '-')); fs.mkdirSync(directory, { recursive: true });
        const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: options.reducedMotion || 'no-preference' });
        await context.tracing.start({ screenshots: true, snapshots: true });
        const page = await context.newPage(); page.setDefaultTimeout(7000);
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        st.after(async () => {
          if (!page.isClosed()) {
            await page.screenshot({ path: path.join(directory, 'final.png') });
            const handoff = await page.evaluate(async () => {
              const id = sessionStorage.getItem('5e.aiLoginIntent.v1');
              const { idbGet } = await import('/js/idb-store.js?v=1.7.0-four-session-integration');
              const intent = id ? await idbGet('ai-login-intent:' + id) : null;
              return { pendingId: id, state: intent?.state, receipt: intent?.receipt,
                libraryStatus: [...document.querySelectorAll('[data-unilib-status]')].map(el => el.textContent),
                loginOpen: document.querySelector('.web-login-dialog')?.open,
                loginPhase: document.querySelector('.web-login-dialog')?.dataset.phase,
                calls: window.loginResumeFixture?.calls };
            });
            fs.writeFileSync(path.join(directory, 'diagnostic.json'), JSON.stringify({ errors, handoff, content: await page.locator('body').innerText() }, null, 2));
          }
          await context.tracing.stop({ path: path.join(directory, 'trace.zip') });
          await context.close();
        });
        await installApp(page, preview, { connected: options.connected });
        await run(page, directory);
        assert.deepEqual(errors, [], 'real preview app and auth callbacks have no runtime errors');
        assert.equal(await page.evaluate(() => loginResumeFixture.calls.send), 0, 'login completion does not generate or send an AI request');
      });
    };

    await scenario('anonymous two crops resume together once', async (page, directory) => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library, 2);
      await assertDistinctCrops(page, clipped, 2);
      await clipboardToAi(page, { count: 2, placement: 'together', start: false, overLibrary: true });
      await beginMotionSamples(page); await page.locator('.cbs.show [data-lane="image"] [data-lane-go]').click();
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      assert.equal(await page.locator('.web-login-dialog').isVisible(), false, 'the clipboard AI lane opens the workbench without a login gate');
      await page.waitForTimeout(800);
      assert.equal(await library.isVisible(), false, 'the library closes once the workbench opens (otherwise the AI window opens hidden under the library)');
      const datas = clipped.map(item => item.src);
      const snapshot = await importedTabs(page, datas); assertPreserved(snapshot, clipped, [[0, 1]]);
      await waitForDom(page,() => [...document.querySelectorAll('#ai-image-panel .ai-preview-stage > img, #ai-image-panel .ai-original-pane img')].some(image => image.naturalWidth > 0));
      await page.screenshot({ path: path.join(directory, 'prepared-workbench.png') });
      // 작업이 들어간 뒤 로그인해도 같은 작업이 그대로 이어지고(한 번만), 로그인 완료가 생성 요청을 보내지 않는다.
      // AI 창이 생성 전에 로그인을 물을 때 쓰는 요청(ai-panel.js 5e:web-login-request)으로 로그인 창을 연다.
      await page.evaluate(() => window.dispatchEvent(new Event('5e:web-login-request')));
      const dialog = page.locator('.web-login-dialog'); await dialog.waitFor({ state: 'visible' });
      await dialog.locator('[data-login-start]').click();
      const began = Date.now(); await page.evaluate(() => loginResumeFixture.connect());
      await dialog.waitFor({ state: 'hidden', timeout: 2000 });
      assert.ok(Date.now() - began < 2000, 'no fixed three-second completion countdown');
      assert.equal(await aiOverlay(page).count() > 0, true, 'login keeps the prepared workbench open');
      assert.deepEqual(await importedTabs(page, datas), snapshot, 'login completion neither drops nor re-imports the clipboard crops');
      await page.evaluate(() => { for (let i = 0; i < 5; i++) loginResumeFixture.duplicateStatus(); });
      assert.deepEqual(await importedTabs(page, datas), snapshot, 'duplicate status callbacks import exactly once');
      const samples = await stopMotionSamples(page);
      fs.writeFileSync(path.join(directory, 'motion.json'), JSON.stringify(samples, null, 2));
      assert.ok(samples.length > 2, 'samples include visible transition frames');
      assert.equal(samples.some(frame => !frame.library && !frame.login && !frame.ai && !frame.clip), false, 'no bare main screen frame during library → clipboard → AI → login');
      await page.locator('#ai-image-panel [data-ai-close]').click();
      await aiOverlay(page).waitFor({ state: 'hidden' });
      await page.evaluate(() => { for (let i = 0; i < 5; i++) loginResumeFixture.duplicateStatus(); });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await aiOverlay(page).count(), 0, 'late status cannot reopen a manually closed workspace');
    });

    await scenario('cancel keeps crops and retry reuses draft', async page => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library, 1);
      // 취소 = AI 칸에 넣고 시작하지 않은 채 클립보드를 닫기.
      await clipboardToAi(page, { count: 1, start: false, overLibrary: true });
      await page.locator('.cbs.show [data-cbs="close"]').click();
      await page.waitForFunction(() => !document.querySelector('.cbs')?.classList.contains('show'));
      assert.equal(await library.isVisible(), true, 'cancel returns to selected library context');
      await page.evaluate(() => loginResumeFixture.connect());
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await aiOverlay(page).count(), 0, 'stale authentication success cannot reveal a canceled conversion');
      const datas = clipped.map(item => item.src);
      assert.deepEqual(await importedTabs(page, datas), [], 'a canceled lane imports nothing');
      assert.deepEqual((await clipItems(page)).slice(0, 1).map(item => item.src), datas, 'the canceled crop stays in the 5E clipboard');
      await clipboardToAi(page, { count: 1 });
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      assertPreserved(await importedTabs(page, datas), clipped, [[0]]);
    });

    await scenario('R06 connected account badge opens live connection information', async (page, directory) => {
      // 1.8.0(A13): 머리줄 배지는 뺐다 — 공통 메뉴 「AI 연결」과 같은 길(window.fiveEAccount).
      await page.waitForFunction(()=>window.fiveEAccount?.status?.().state==='connected');
      await page.evaluate(()=>window.fiveEAccount.open());
      const dialog = page.locator('.web-login-dialog'); await dialog.waitFor({state:'visible'});
      assert.equal(await dialog.locator('h2').textContent(),'연결 정보');
      await waitForDom(page,()=>document.querySelector('[data-main-connection-summary]')?.textContent.includes('로그인 계정'));
      assert.equal(await dialog.locator('[data-ai-account]').count(),0,'copied account fields do not duplicate AI controller selectors');
      assert.equal(await page.locator('#ai-image-panel').isVisible(),false);
      await dialog.screenshot({path:path.join(directory,'main-connection.png')});
      await dialog.locator('.web-login-close').click(); await dialog.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>loginResumeFixture.calls.login),0);
    }, { connected: true });

    await scenario('connected transfer retains separate order', async (page, directory) => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library, 2);
      await assertDistinctCrops(page, clipped, 2);
      await clipboardToAi(page, { count: 2, placement: 'separate', start: false, overLibrary: true });
      await beginMotionSamples(page); await page.locator('.cbs.show [data-lane="image"] [data-lane-go]').click();
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      assert.equal(await page.locator('.web-login-dialog').isVisible(), false);
      await page.waitForTimeout(800);
      assert.equal(await library.isVisible(), false, 'the library closes once the workbench opens (otherwise the AI window opens hidden under the library)');
      assertPreserved(await importedTabs(page, clipped.map(item => item.src)), clipped, [[0], [1]]);
      const samples = await stopMotionSamples(page); fs.writeFileSync(path.join(directory, 'motion.json'), JSON.stringify(samples, null, 2));
      assert.equal(samples.some(frame => !frame.library && !frame.login && !frame.ai && !frame.clip), false, 'direct transition keeps context visible until the workbench is ready');
    }, { connected: true });

    await scenario('generic account login does not open AI', async page => {
      await page.evaluate(()=>window.fiveEAccount.open());
      const dialog = page.locator('.web-login-dialog'); await dialog.locator('[data-login-start]').click();
      await page.evaluate(() => loginResumeFixture.connect());
      await dialog.waitFor({ state: 'hidden', timeout: 2000 });
      assert.deepEqual(await importedTabs(page), []);
      assert.equal(await aiOverlay(page).count(), 0);
    });

    await scenario('pending cropped draft resumes after reload', async page => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library, 2);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForDom(page,() => Boolean(window.loginResumeApp && window.fiveEClipboard));
      assert.deepEqual((await clipItems(page)).slice(0, 2).map(item => ({ name: item.name, src: item.src })), clipped.map(item => ({ name: item.name, src: item.src })), 'the 5E clipboard keeps both crops through reload');
      await clipboardToAi(page, { count: 2, placement: 'together' });
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      assertPreserved(await importedTabs(page, clipped.map(item => item.src)), clipped, [[0, 1]]);
    });

    await scenario('reduced motion resume preserves image', async (page, directory) => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library);
      // 라이브러리를 닫고 클립보드를 여는 것은 사용자 단계다 — 클립보드 「AI 이미지로 시작」부터 AI 창까지 맨 화면이 비치지 않는지 본다.
      await clipboardToAi(page, { count: 1, start: false });
      await beginMotionSamples(page); await page.locator('.cbs.show [data-lane="image"] [data-lane-go]').click();
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      assertPreserved(await importedTabs(page, clipped.map(item => item.src)), clipped, [[0]]);
      const samples = await stopMotionSamples(page); fs.writeFileSync(path.join(directory, 'motion.json'), JSON.stringify(samples, null, 2));
      assert.equal(samples.some(frame => !frame.library && !frame.login && !frame.ai && !frame.clip), false, 'reduced-motion path also avoids a bare main-screen flash');
      assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
    }, { reducedMotion: 'reduce' });

    await scenario('partial hidden staging failure preserves all crops', async page => {
      const library = await openCropLibrary(page); const clipped = await cropReferences(page, library, 2);
      const datas = clipped.map(item => item.src);
      await page.evaluate(datas => {
        const nativePut = IDBObjectStore.prototype.put, crops = new Set(datas);
        window.loginResumeStorageFault = { enabled: true, writes: 0, nativePut };
        IDBObjectStore.prototype.put = function (value, ...args) {
          if (window.loginResumeStorageFault.enabled && this.name === 'tasks' && value?.key === 'workspace'
            && value.tabs?.some(tab => tab.attachments?.some(item => crops.has(item.data)))) {
            window.loginResumeStorageFault.writes += 1;
            throw new DOMException('Synthetic storage quota failure for the staged crops', 'QuotaExceededError');
          }
          return nativePut.call(this, value, ...args);
        };
      }, datas);
      await clipboardToAi(page, { count: 2, placement: 'separate' });
      await aiOverlay(page).first().waitFor({ state: 'visible' });
      await waitForDom(page,() => window.loginResumeStorageFault.writes > 0 && [...document.querySelectorAll('#ai-image-panel .ai-msg.error')].some(n => n.textContent.includes('작업 임시저장 실패')));
      assert.equal(await page.locator('.web-login-dialog').isVisible(), false, 'a storage failure does not start authentication');
      assert.deepEqual((await clipItems(page)).slice(0, 2).map(item => item.src), datas, 'both library crops remain in the 5E clipboard after a failed durable write');
      await page.evaluate(() => { loginResumeStorageFault.enabled = false; IDBObjectStore.prototype.put = loginResumeStorageFault.nativePut; });
      await page.evaluate(() => loginResumeApp.aiPanel.checkpointForClose());
      assertPreserved(await importedTabs(page, datas), clipped, [[0], [1]]);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForDom(page,() => Boolean(window.loginResumeApp));
      assertPreserved(await importedTabs(page, datas), clipped, [[0], [1]]);
    });

    await scenario('close and reopen interrupt the same window motion', async page => {
      const library = await openCropLibrary(page); await cropReferences(page, library);
      await clipboardToAi(page, { count: 1 }); await aiOverlay(page).first().waitFor({ state: 'visible' });
      const before = await importedTabs(page);
      const closing=waitForDom(page,() => document.querySelector('#ai-image-panel')?.dataset.modalMotionState === 'closing');
      await page.locator('#ai-image-panel [data-ai-close]').click();
      await closing;
      await page.evaluate(() => loginResumeApp.aiPanel.open());
      await waitForDom(page,() => document.querySelector('#ai-image-panel')?.dataset.modalMotionState === 'open');
      assert.equal(await page.locator('#ai-image-panel').isVisible(), true);
      assert.equal(await page.locator('#ai-image-panel').evaluate(el => el.inert), false);
      assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'canvas', 'an interrupted close must not run a stale canvas-focus callback');
      assert.deepEqual(await importedTabs(page), before, 'interrupting a close creates no new source or task');
    }, { connected: true });
  });
}
