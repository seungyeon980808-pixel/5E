const { openClipboard } = require('./workspace-shortcuts.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const {entryConfiguration,mainModuleUrl,runtimeConfiguration,assertLoadedRuntime}=require('./four-session-entry.cjs');

function installAnonymousBridge({ connected = false } = {}) {
  localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
  const saved = sessionStorage.getItem('login-resume-fixture:connected');
  let loggedIn = saved === null ? connected : saved === 'true';
  const calls = { login: 0, cancel: 0, send: 0, status: 0 };
  const status = async () => { calls.status += 1; return { login: { loggedIn }, server: loggedIn }; };
  const listeners = new Set();
  const bridge = {
    web: true, status, start: async () => ({ ok: loggedIn }), stop: async () => ({ ok: true }),
    models: async () => ({ data: [{ model: 'gpt-6.1-sol', displayName: 'Sol 6.1', isDefault: true,
      defaultReasoningEffort: 'high', supportedReasoningEfforts: ['medium', 'high'], serviceTiers: ['priority'] }] }),
    account: async () => ({ rateLimits: {} }), login: async () => window.dispatchEvent(new Event('5e:web-login-request')),
    send: async () => { calls.send += 1; throw new Error('This regression must never submit a paid AI request'); },
    interrupt: async () => ({ ok: true }), onEvent: listener => { listeners.add(listener); return () => listeners.delete(listener); },
    onState: () => () => {}, onLog: () => () => {}, setAiTaskShortcutActive() {}, onAiCloseTaskShortcut: () => () => {},
  };
  window.fiveEDesktop = bridge;
  window.fiveEWebAI = bridge;
  window.fiveEWebLogin = () => {
    calls.login += 1;
    window.dispatchEvent(new CustomEvent('5e:web-login-progress', { detail: { state: 'ready', userCode: 'QA-CODE' } }));
  };
  window.fiveEWebContinueLogin = () => window.dispatchEvent(new CustomEvent('5e:web-login-progress', { detail: { state: 'authenticating' } }));
  window.fiveEWebCancelLogin = () => { calls.cancel += 1; };
  window.loginResumeFixture = {
    calls,
    connect(value = true) {
      loggedIn = value;
      sessionStorage.setItem('login-resume-fixture:connected', String(value));
      window.dispatchEvent(new Event('5e:web-ai-status'));
    },
    duplicateStatus() { window.dispatchEvent(new Event('5e:web-ai-status')); },
  };
}

async function waitForDom(page,predicate,arg) {
  return page.evaluate(({source,arg})=>new Promise((resolve,reject)=>{
    const predicate=(0,eval)('('+source+')');
    const observer=new MutationObserver(check);
    const timer=setTimeout(()=>{cleanup();reject(new Error('Expected login/library state did not arrive'));},10000);
    function cleanup(){clearTimeout(timer);observer.disconnect();document.removeEventListener('load',check,true);window.removeEventListener('qa:login-app-ready',check);}
    function check(){if(predicate(arg)){cleanup();resolve();}}
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
    document.addEventListener('load',check,true);window.addEventListener('qa:login-app-ready',check);check();
  }),{source:predicate.toString(),arg});
}
async function installApp(page,preview,options={}) {
  await page.addInitScript(installAnonymousBridge,options);
  const config=entryConfiguration(),entryUrl=new URL(config.entry,preview).href;
  const html=fs.readFileSync(path.join(root,config.entry==='/'?'index.html':'preview/index.html'),'utf8');
  const source=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
  const runtime=runtimeConfiguration(config,entryUrl,mainModuleUrl(html,entryUrl),source),loaded=[];
  page.on('response',response=>loaded.push(response.url()));
  await page.route(runtime.mainUrl,route=>route.fulfill({contentType:'text/javascript',body:source+'\nwindow.loginResumeApp = { state, aiPanel, webLogin, openAiWithReference, openIndependentAiReferences }; window.dispatchEvent(new Event("qa:login-app-ready"));\n'}));
  await page.goto(entryUrl+'?mode=pro',{waitUntil:'domcontentloaded'});
  await waitForDom(page,()=>Boolean(window.loginResumeApp));
  assertLoadedRuntime(runtime,loaded);
}

async function openCropLibrary(page) {
  await page.evaluate(async () => {
    const { createUnifiedLibraryUi } = await import('/js/unified-library-ui.js?v=1.7.0-four-session-integration');
    const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 800;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 600, 800);
    for (let row = 0; row < 8; row++) {
      ctx.fillStyle = row % 2 ? '#d90e38' : '#1665aa'; ctx.fillRect(50, 40 + row * 90, 490, 50);
      ctx.fillStyle = 'black'; ctx.font = '28px sans-serif'; ctx.fillText(`원본 ${row + 1}`, 100, 75 + row * 90);
    }
    const dataUrl = canvas.toDataURL('image/png');
    window.loginResumeOriginal = dataUrl;
    const file = {
      id: 'resume-book', kind: 'pdf', title: '로그인 복귀 검증', pageCount: 1, documentId: 'resume-book', sourceId: 'source',
      provenance: { provider: 'pdf', documentId: 'resume-book', pageNumber: 1 },
      getPageGeometry: () => ({ width: 600, height: 800 }),
      loadPreview: async () => ({ dataUrl, provenance: { provider: 'pdf', documentId: 'resume-book', pageNumber: 1 },
        result: { id: 'resume-page', kind: 'page', provenance: { provider: 'pdf', documentId: 'resume-book', pageNumber: 1 } } }),
    };
    const provider = { revision: 'login-resume-test', getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }),
      search: () => [], listPdfFiles: () => [file], materialize: async (result, options = {}) => {
        const source = options.representation === 'manual' ? result.variants?.manual?.source : result.provenance;
        const rect = options.original ? null : source?.rect;
        if (!rect) return file.loadPreview();
        const [x, y, w, h] = rect;
        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, Math.round(w * canvas.width)); cropped.height = Math.max(1, Math.round(h * canvas.height));
        cropped.getContext('2d').drawImage(canvas, x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height, 0, 0, cropped.width, cropped.height);
        return { dataUrl: cropped.toDataURL('image/png'), provenance: { ...result.provenance, ...source } };
      } };
    window.loginResumeSent = [];
    window.loginResumeLibrary = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {},
      openIndependentReferences: options => {
        const { isCurrent, ...snapshot } = options;
        window.loginResumeSent.push(structuredClone(snapshot));
        return window.loginResumeApp.openIndependentAiReferences(options);
      } });
    await window.loginResumeLibrary.open();
  });
  const library = page.locator('.unified-library-overlay').last();
  await library.locator('[data-unilib-type="pdf"]').click();
  await library.locator('[data-result-id="resume-book:page:1"]').click();
  await library.locator('[data-unilib-adjust]').click();
  await library.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
  return library;
}

// 1.7.3(786814d3 시안 4, 88b67b99 클립보드 A안): 「자르기 → 작업대 → AI」가 「자르기 → 클립보드 → AI」로 바뀌었다.
// 자르기 창의 「클립보드에 넣기」가 자른 그림을 5E 클립보드에 넣고, 클립보드 크게 보기 오른쪽 「AI 이미지 · AI 그래프」 칸에서
// 함께/따로를 정해 시작하면 AI 창이 열린다(main.js onAi → aiPanel.open). 이 길은 AI 창을 여는 데 로그인을 묻지 않는다.
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
async function cropReferences(page, library, count = 1) {
  const before = (await clipItems(page)).length;
  const image = await library.locator('[data-unilib-crop-image]').boundingBox();
  const stage = await library.locator('[data-unilib-crop-stage]').boundingBox();
  const visible = { left: Math.max(image.x, stage.x + 3), top: Math.max(image.y, stage.y + 3),
    right: Math.min(image.x + image.width, stage.x + stage.width - 3), bottom: Math.min(image.y + image.height, stage.y + stage.height - 3) };
  // 12-01 시안 23(자르기 통일): 「모음」이 없어졌다 — 영역을 끌고 막대의 「복사」를 누르면 그 영역 하나가 바로 클립보드에 들어간다(창은 열린 채).
  // 클립보드는 나중에 넣은 것이 앞이므로, 위쪽 영역이 앞에 오게 아래 영역부터 넣는다.
  for (let index = count - 1; index >= 0; index--) {
    const x = visible.left + (visible.right - visible.left) * .12;
    const y = visible.top + (visible.bottom - visible.top) * (.08 + index * .28);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + (visible.right - visible.left) * .65, y + (visible.bottom - visible.top) * .2, { steps: 6 });
    await page.mouse.up();
    const had = (await clipItems(page)).length;
    await library.locator('[data-unilib-crop] .crop-region-btn[data-crop-action="copy"]').click();
    for (let i = 0; i < 50 && (await clipItems(page)).length <= had; i++) await page.waitForTimeout(100);
    await library.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
  }
  if(!await library.locator('[data-unilib-crop]').isVisible())throw new Error('클립보드에 넣은 뒤 자르기 창이 닫혔습니다');
  await library.locator('[data-unilib-crop-cancel]').click();
  await library.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
  let items = await clipItems(page);
  for (let i = 0; i < 50 && items.length < before + count; i++) { await page.waitForTimeout(100); items = await clipItems(page); }
  assert.equal(items.length, before + count, 'every crop reaches the 5E clipboard');
  return items.slice(0, count);
}

// 5E 클립보드 항목(앞이 크게 보기의 첫 카드). 앱이 쓰는 같은 모듈 주소로 읽는다.
async function clipItems(page) {
  return page.evaluate(async () => (await import('/js/drawer.js?v=1.7.0-four-session-integration')).clipList()
    .then(list => list.map(({ id, src, name, source }) => ({ id, src, name, source }))));
}

// 클립보드를 열어(라이브러리가 떠 있으면 라이브러리 머리줄의 같은 단추) 크게 보기 → 앞의 count장 고르기 → AI 칸에 넣기 → 함께/따로 → 시작.
// overLibrary=false면 먼저 라이브러리를 닫고 머리줄 클립보드로 연다. 라이브러리 위에서 AI 칸을 시작하면 AI 창이 라이브러리 아래에 열리는
// 결함(1.7.3, 라이브러리가 닫히지 않음)이 있어, 그 결함을 보는 시나리오만 overLibrary=true로 라이브러리 위에서 시작한다.
async function clipboardToAi(page, { count = 1, kind = 'image', placement = 'separate', start = true, overLibrary = false } = {}) {
  const strip = page.locator('.cbs.show');
  const library = page.locator('.unified-library-overlay:not([hidden])');
  if (!overLibrary && !await strip.count() && await library.count()) {
    await library.last().locator('[data-unilib-close]').click();
    await page.waitForFunction(() => !document.querySelector('.unified-library-overlay:not([hidden])'));
  }
  if (!await strip.count()) {
    const mirror = page.locator('.unified-library-overlay:not([hidden]) .unilib-global-mirror:has(.clip-hbtn-n)').last();
    if (await mirror.isVisible()) await mirror.click();
    else await openClipboard(page);
    await strip.waitFor();
  }
  if (!await page.locator('.cbs.show.big').count()) await strip.locator('[data-cbs="big"]').click();
  const cards = strip.locator('.cbs-card');
  await cards.first().click();
  for (let i = 1; i < count; i++) await cards.nth(i).click({ modifiers: [MOD] });
  assert.equal(await strip.locator('.cbs-card[aria-selected="true"]').count(), count);
  // 12-10 밤샘(N-08): AI 칸은 카드를 고른 뒤에 펴진다.
  await page.locator('.cbs.show.big .cbs-lanes:not([hidden])').waitFor();
  const lane = strip.locator(`[data-lane="${kind}"]`);
  await lane.locator('[data-lane-add]').click();
  assert.equal(await lane.locator('.th span').count(), count);
  if (count > 1) await lane.locator(`[data-lane-place="${placement}"]`).click();
  if (start) await lane.locator('[data-lane-go]').click();
}

// 클립보드 그림이 들어간 AI 작업(탭)들. 클립보드 길은 한 작업 공간 안에 「함께」면 탭 하나, 「따로」면 탭 여러 개를 만든다.
async function importedTabs(page, datas) {
  return page.evaluate(async datas => {
    const snapshot = await window.loginResumeApp.aiPanel.sharingSnapshot();
    return snapshot.workspaces.flatMap(workspace => workspace.tabs)
      .filter(tab => tab.attachments?.some(item => !datas || datas.includes(item.data)))
      .map(tab => ({ kind: tab.conversionKind, attachments: tab.attachments.map(item => ({ name: item.name, data: item.data })) }));
  }, datas || null);
}

// 저장소에는 작은 그림은 원문으로, 큰 그림은 원문 해시를 담은 참조로 들어간다.
// 해당 조각을 가진 작업 저장에만 실패를 주고 다른 작업의 쓰기는 그대로 둔다.
async function failCropWrites(page, datas) {
  const { createHash } = require('node:crypto');
  const keys = datas.map(data => 'workspace-image:' + createHash('sha256').update(data).digest('hex'));
  await page.evaluate(({ datas, keys }) => {
    const original = IDBObjectStore.prototype.put;
    const fault = window.loginResumeStorageFault = {
      writes: 0,
      restore() { IDBObjectStore.prototype.put = original; },
    };
    window.__cross?.disposers?.push(fault.restore);
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === 'tasks' && value?.key === 'workspace' && value.tabs?.some(tab =>
        tab.attachments?.some(({data}) => datas.includes(data) || keys.includes(data?.key)))) {
        fault.writes++;
        throw new DOMException('잘라낸 그림 저장 실패 재현', 'QuotaExceededError');
      }
      return original.call(this, value, ...args);
    };
  }, { datas, keys });
}

async function beginMotionSamples(page) {
  await page.evaluate(() => {
    const samples = []; window.loginResumeMotion = { samples, active: true };
    const frame = () => {
      if (!window.loginResumeMotion.active) return;
      const shown = selector => [...document.querySelectorAll(selector)].some(el => {
        const style = getComputedStyle(el), box = el.getBoundingClientRect();
        return !el.hidden && !el.closest('[hidden]') && style.display !== 'none' && style.visibility !== 'hidden'
          && Number(style.opacity) > .01 && box.width > 0 && box.height > 0;
      });
      samples.push({ time: performance.now(), library: shown('.unified-library-overlay'),
        login: shown('.web-login-dialog[open]'), ai: shown('.modal-overlay:has([data-ai-tabs])'), clip: shown('.cbs.show') });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function stopMotionSamples(page) {
  return page.evaluate(() => { window.loginResumeMotion.active = false; return window.loginResumeMotion.samples; });
}

module.exports = { failCropWrites, waitForDom, installApp, openCropLibrary, cropReferences, clipItems, clipboardToAi, importedTabs, beginMotionSamples, stopMotionSamples };
