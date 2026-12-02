// 12-02 안정화 2차 ⑧(AI 결과 편집 속도): 라벨은 그림과 따로 된 층이다.
// F061 그림만 바뀐 합성은 라벨 층을 다시 재지 않는다(결과는 처음부터 만든 것과 같다).
// F062 라벨 끌기는 끄는 라벨 묶음만 바꿔 끼운다(놓은 뒤 전체 그리기와 같은 SVG).
// F063 판이 늘어난 채 끌어도 판 목록을 다시 만들지 않는다.
// F064 아무도 안 읽는 --ai-pending-width/height를 패널에 쓰지 않는다.
// F066 그 자리 고치기에서 한 글자마다 라벨 층 전체를 다시 만들지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const playwright = require(process.env.PLAYWRIGHT_MODULE || path.join(root, 'node_modules/playwright'));
const { fixtureContext, installAiMain } = require('./helpers/canonical-fixture-adapter.cjs');
const W = 1200, H = 900, N = 48;

function seedSource({ labels, leaderEvery = 3 }) {
  const lifecycle = fs.readFileSync(path.join(root, 'tests/test-ai-workspace-lifecycle-browser.cjs'), 'utf8');
  const start = lifecycle.indexOf('function seedRequestWorkspaces(');
  let seed = lifecycle.slice(start, lifecycle.indexOf('\nasync function requestBrowserFixture(', start));
  const sizeLine = 'canvas.width = 512; canvas.height = 384;', fillLine = "draw.fillStyle = '#fff'; draw.fillRect(0, 0, 512, 384);", tabsLine = 'window.__task5Expected = structuredClone(tabs);';
  for (const seam of [sizeLine, fillLine, tabsLine]) assert.equal(seed.split(seam).length - 1, 1, `seed seam: ${seam}`);
  seed = seed.replace(sizeLine, `canvas.width = ${W}; canvas.height = ${H};`)
    .replace(fillLine, `draw.fillStyle = '#fff'; draw.fillRect(0, 0, ${W}, ${H}); { let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647); draw.lineWidth = 2; for (let i = 0; i < 300; i++) { draw.strokeStyle = 'rgb(' + (rnd() * 200 | 0) + ',' + (rnd() * 200 | 0) + ',' + (rnd() * 200 | 0) + ')'; draw.beginPath(); draw.moveTo(rnd() * ${W}, rnd() * ${H}); draw.lineTo(rnd() * ${W}, rnd() * ${H}); draw.stroke(); } }`)
    .replace(tabsLine, `
    const L = [];
    for (let i = 0; i < ${labels}; i++) { const c = i % 12, row = Math.floor(i / 12); const x = .12 + c * .065, y = .15 + row * .18; const leader = i % ${leaderEvery} === 0;
      L.push({ id: 'L' + i, text: i % 4 === 0 ? 'CO_2' : 'A' + i, mode: leader ? 'leader' : 'text', scope: 'general', contentMode: i % 4 === 0 ? 'formula' : 'plain', position: { x, y }, anchor: leader ? { x: x + .02, y: y + .03 } : { x, y }, typography: { role: 'text', bounds: { x: x - .015, y: y - .01, w: .03, h: .02 } } }); }
    for (const tab of tabs) { tab.conversionKind = 'image'; tab.generated[0].reviewState = 'scoped-applied'; tab.generated[0].labelPlan = { version: 4, frozen: true, reviewRequired: false, uncertainties: [], labels: L }; }
    ${tabsLine}`);
  return `${seed}\nseedRequestWorkspaces(1);`;
}

async function open(t) {
  const { startServer, stopServer } = fixtureContext(root);
  const server = startServer(), origin = await server.ready;
  const browser = await playwright[process.env.PERF_ENGINE || 'chromium'].launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  t.after(async () => { await context.close(); await browser.close(); await stopServer(server.child); });
  const page = await context.newPage(); page.setDefaultTimeout(60_000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript({ content: seedSource({ labels: N }) });
  await installAiMain(page, root, { manager: '__mgr', state: '__st' });
  await page.goto(origin + '/?mode=pro&mobile=0&exam=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__mgr);
  const welcome = page.locator('.tut-welcome-overlay .tut-banner-no'); if (await welcome.isVisible().catch(() => false)) await welcome.click();
  await page.locator('#ai-image-install-open').click();
  await page.waitForFunction(w => { const img = document.querySelector('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img'); return img?.complete && img.naturalWidth === w; }, W);
  return { page, errors };
}
const raf2 = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function enterManual(page) {
  const manual = page.locator('#ai-image-panel [data-result-mode="manual"]');
  if (await manual.isVisible().catch(() => false) && await manual.getAttribute('aria-pressed') !== 'true') await manual.click();
  await page.waitForFunction(n => document.querySelectorAll('#ai-image-panel .ai-label-edit-overlay [data-ai-label-id]').length === n, N);
  await page.waitForFunction(() => !document.querySelector('#ai-image-panel [data-label-add]')?.disabled);
  await raf2(page);
}
// 라벨 층(.ai-label-edit-overlay) 아래로 새로 붙는 요소 수를 센다.
const countAdded = page => page.evaluate(() => {
  const svg = document.querySelector('#ai-image-panel .ai-label-edit-overlay');
  window.__added = 0; window.__addedObserver?.disconnect();
  window.__addedObserver = new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) window.__added += 1 + n.querySelectorAll('*').length; });
  window.__addedObserver.observe(svg, { childList: true, subtree: true });
});
const added = page => page.evaluate(() => window.__added);
const overlayHtml = page => page.evaluate(() => document.querySelector('#ai-image-panel .ai-label-edit-overlay').innerHTML);
const labelBox = (page, id) => page.locator(`#ai-image-panel .ai-label-edit-overlay [data-ai-label-id="${id}"] .ai-label-edit-hit`).boundingBox();

test('F061: 그림만 바뀐 합성은 라벨 층을 다시 재지 않고 처음부터 만든 결과와 같다', { timeout: 180_000 }, async t => {
  const { page, errors } = await open(t);
  const result = await page.evaluate(async ({ W, H }) => {
    const mod = await import(new URL('ai-label-composite.js?v=1.7.0-four-session-integration', new URL(window.__runtime.base, location.href)).href);
    const img = document.querySelector('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img');
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const draw = canvas.getContext('2d');
    const base = new Image(); base.src = img.src; await base.decode(); draw.drawImage(base, 0, 0);
    const A = canvas.toDataURL('image/png');
    draw.fillStyle = '#fff'; draw.fillRect(100, 100, 400, 300); draw.fillStyle = '#c33'; draw.fillRect(700, 80, 120, 120);
    const B = canvas.toDataURL('image/png');
    const plan = window.__task5Expected[0].generated[0].labelPlan, artboard = { w: 297, h: 210 };
    const summary = r => JSON.stringify({ png: r.attachment.data, report: r.report, objects: r.objects, bindings: r.bindings });
    const coldB = summary(await mod.createEditableLabelComposite({ plan, candidateDataUrl: B, artboard }));
    const coldA = summary(await mod.createEditableLabelComposite({ plan, candidateDataUrl: A, artboard }));
    const serialize = XMLSerializer.prototype.serializeToString; let serialized = 0;
    XMLSerializer.prototype.serializeToString = function (...args) { serialized += 1; return serialize.apply(this, args); };
    try {
      const warmB = summary(await mod.createEditableLabelComposite({ plan, candidateDataUrl: B, artboard }));
      const warmA = summary(await mod.createEditableLabelComposite({ plan, candidateDataUrl: A, artboard }));
      // 계획이 바뀌면(라벨 하나 옮김) 다시 잰다.
      const moved = structuredClone(plan); moved.labels[1].position.x += .01;
      const before = serialized; await mod.createEditableLabelComposite({ plan: moved, candidateDataUrl: A, artboard });
      return { sameB: warmB === coldB, sameA: warmA === coldA, differs: coldA !== coldB, warmSerialized: before, movedSerialized: serialized - before };
    } finally { XMLSerializer.prototype.serializeToString = serialize; }
  }, { W, H });
  assert.equal(result.differs, true, '바탕이 다르면 결과도 다르다');
  assert.equal(result.sameB, true, '다시 쓴 라벨 층 결과가 처음부터 만든 것과 같다(B)');
  assert.equal(result.sameA, true, '다시 쓴 라벨 층 결과가 처음부터 만든 것과 같다(A)');
  assert.equal(result.warmSerialized, 0, '그림만 바뀐 합성은 라벨을 다시 재지 않는다');
  assert.ok(result.movedSerialized > N, '라벨 계획이 바뀌면 다시 잰다');
  assert.deepEqual(errors, []);
});

test('F062: 라벨 끌기는 끄는 묶음만 바꾸고, 놓은 뒤 전체 그리기와 같다', { timeout: 180_000 }, async t => {
  const { page, errors } = await open(t);
  await enterManual(page);
  // 그림 안에서 끌기: 프레임마다 새로 붙는 요소는 끄는 라벨 묶음 하나 몫이다.
  {
    const b = await labelBox(page, 'L5'); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await raf2(page);
    await countAdded(page);
    for (let i = 1; i <= 20; i++) { await page.mouse.move(x + i * 2, y + i); await raf2(page); }
    const perFrame = await added(page) / 20, during = await overlayHtml(page);
    await page.evaluate(() => { window.__keptGroup = document.querySelector('#ai-image-panel .ai-label-edit-overlay [data-ai-label-id="L40"]'); });
    await page.mouse.up(); await page.waitForTimeout(300); await raf2(page);
    assert.equal(await page.evaluate(() => window.__keptGroup.isConnected), false, '놓은 뒤에는 전체를 다시 그린다');
    assert.ok(perFrame < 20, `끄는 프레임마다 라벨 층 전체를 다시 만들지 않는다(프레임당 ${perFrame})`);
    assert.equal(await overlayHtml(page), during, '끄는 동안 그린 SVG가 놓은 뒤 전체 그리기와 같다');
  }
  assert.deepEqual(errors, []);
});

test('F063: 판이 늘어난 채 끌어도 판 목록을 다시 만들지 않는다', { timeout: 180_000 }, async t => {
  const { page, errors } = await open(t);
  await enterManual(page);
  // 그림 밖으로 끌어 판을 늘린 채 끌기: 판 목록(#ai-version-list)은 그대로다.
  {
    const b = await labelBox(page, 'L0'); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    const img = await page.locator('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img').boundingBox();
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(img.x - 30, y, { steps: 4 }); await raf2(page);
    assert.equal(await page.locator('.ai-label-paper-chip').count(), 1, '판 크기 표가 보인다');
    await page.evaluate(() => { window.__versionNodes = 0; new MutationObserver(list => { for (const m of list) window.__versionNodes += m.addedNodes.length; }).observe(document.querySelector('#ai-version-list'), { childList: true, subtree: true }); });
    for (let i = 1; i <= 10; i++) { await page.mouse.move(img.x - 30 - i * 3, y + i); await raf2(page); }
    assert.equal(await page.evaluate(() => window.__versionNodes), 0, '판 크기 표가 바뀌어도 판 목록을 다시 만들지 않는다');
    await page.mouse.up(); await raf2(page);
  }
  assert.deepEqual(errors, []);
});

test('F064: 확대해도 아무도 안 읽는 --ai-pending-width/height를 패널에 쓰지 않는다', { timeout: 120_000 }, async t => {
  const { page, errors } = await open(t);
  await enterManual(page);
  const img = await page.locator('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img').boundingBox();
  await page.mouse.move(img.x + img.width / 2, img.y + img.height / 2);
  await page.keyboard.down('Control');
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -30);
  await page.keyboard.up('Control'); await raf2(page);
  const written = await page.evaluate(() => {
    const panel = document.querySelector('#ai-image-panel');
    return [panel.style.getPropertyValue('--ai-pending-width'), panel.style.getPropertyValue('--ai-pending-height')];
  });
  assert.deepEqual(written, ['', '']);
  assert.deepEqual(errors, []);
});

test('F066: 그 자리 고치기는 한 글자마다 라벨 층 전체를 다시 만들지 않는다', { timeout: 120_000 }, async t => {
  const { page, errors } = await open(t);
  await enterManual(page);
  const b = await labelBox(page, 'L13');
  await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForSelector('#ai-image-panel .ai-label-inplace');
  await page.keyboard.press('End');
  // 첫 글자는 그려진 모습 고정(preserveLabelPresentation)으로 모든 라벨 객체가 바뀌므로 전체를 다시 그린다 — 그 뒤부터 센다.
  await page.keyboard.type('w'); await raf2(page);
  await countAdded(page);
  for (const ch of 'xyz') { await page.keyboard.type(ch); await raf2(page); }
  const perKey = await added(page) / 3;
  assert.ok(perKey < 20, `한 글자마다 라벨 층 전체를 다시 만들지 않는다(글자당 ${perKey})`);
  assert.match(await page.locator('#ai-image-panel .ai-label-edit-overlay [data-ai-label-id="L13"]').textContent(), /wxyz/);
  await page.keyboard.press('Enter'); await raf2(page);
  assert.deepEqual(errors, []);
});
