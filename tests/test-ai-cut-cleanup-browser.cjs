// 12-02 안정화 2차 ⑩ 자르기 정리(AI 결과 직접 편집).
//  B) 꺾은선 모양: Tab 상자 → 직선 → 꺾은선 → 자유곡선. 누를 때마다 꼭짓점, 첫 점을 다시 누르면 안쪽이 조각, ↩로 끝내면 그 선을 따라 가른다.
//     지연 자르기 꺾은선은 꼭짓점 손잡이로 그 점만 옮긴다.
//  F032) 라벨을 고른 뒤 조각을 누르면 라벨 선택이 풀리고, ⌫는 조각을 지운다(라벨은 그대로).
//  F176) 투명하게 지운 자리는 자르기(잘라내기·선으로 가르기) 뒤에도 투명이다. 흰 바탕 그림은 예전처럼 흰색.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, verifiedPlan } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-cut-cleanup');
fs.mkdirSync(evidence, { recursive: true });

const pieces = page => page.locator(`${P} img[data-ai-piece]`).count();
const marks = page => page.locator(`${P} .ai-cut-path.is-mark`).count();
const shape = page => page.locator(`${P} [data-ai-cut-shape][aria-pressed="true"]`).getAttribute('data-ai-cut-shape');
async function until(page, read, want, label) {
  for (let i = 0; i < 80; i++) { if (await read() === want) return; await page.waitForTimeout(100); }
  assert.equal(await read(), want, label);
}
async function stage(page) {
  const b = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
  return (px, py) => ({ x: b.x + b.width * px / 512, y: b.y + b.height * py / 384 });   // 그림 화소 → 화면
}
const click = (page, p) => page.mouse.click(p.x, p.y);

test('B) AI 자르기·지연 자르기의 꺾은선 모양', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  const names = await panel.locator('.ai-crop-options [data-ai-cut-shape]').evaluateAll(bs => bs.map(b => [b.dataset.aiCutShape, b.textContent]));
  assert.deepEqual(names, [['box', '상자'], ['line', '직선'], ['polyline', '꺾은선'], ['free', '자유곡선']], '모양 4칸');
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  const order = [];
  for (let i = 0; i < 4; i++) { order.push(await shape(page)); await page.keyboard.press('Tab'); }
  assert.deepEqual(order, ['box', 'line', 'polyline', 'free'], 'Tab 순서');

  const at = await stage(page);
  await panel.locator('.ai-crop-options [data-ai-cut-shape="polyline"]').click();
  // 닫힌 꺾은선(왼쪽 위 모서리를 둘러쌈) → 안쪽이 조각
  for (const q of [[20, 30], [150, 30], [150, 150], [20, 150], [20, 30]]) await click(page, at(...q));
  await until(page, () => pieces(page), 1, '첫 점을 다시 누르면 안쪽이 조각이 된다');
  // 열린 꺾은선: 세 점 + ⌫로 마지막 점 빼기 + 점 하나 더 + ↩ → 그 선을 따라 가른다
  for (const q of [[300, 3], [300, 200], [400, 300]]) await click(page, at(...q));
  await page.keyboard.press('Backspace');
  await click(page, at(310, 381));
  await page.keyboard.press('Enter');
  await until(page, () => pieces(page), 3, '↩로 끝내면 꺾은선을 따라 바탕이 두 조각으로 나뉜다');

  // 지연 자르기: 꺾은선 선을 남기고, 꼭짓점 손잡이는 그 점만 옮긴다
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  for (let i = 0; i < 4 && await shape(page) !== 'polyline'; i++) await page.keyboard.press('Tab');
  assert.equal(await shape(page), 'polyline');
  for (const q of [[200, 3], [220, 190]]) await click(page, at(...q));
  await page.mouse.dblclick(at(240, 381).x, at(240, 381).y);
  await until(page, () => marks(page), 1, '두 번 누르기로 끝내면 자르기 선이 남는다');
  const d0 = await page.locator(`${P} .ai-cut-path.is-mark`).getAttribute('d');
  const handle = page.locator(`${P} [data-cut-handle="v1"]`);
  assert.equal(await page.locator(`${P} [data-cut-handle^="v"]`).count(), 3, '꼭짓점마다 손잡이');
  const hb = await handle.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
  await page.mouse.move(at(260, 190).x, at(260, 190).y, { steps: 6 }); await page.mouse.up();
  const d1 = await page.locator(`${P} .ai-cut-path.is-mark`).getAttribute('d');
  const pts = d => d.match(/-?[\d.]+/g).map(Number);
  const [a, b] = [pts(d0), pts(d1)];
  assert.deepEqual([a[0], a[1], a[4], a[5]].map(Math.round), [b[0], b[1], b[4], b[5]].map(Math.round), '다른 꼭짓점은 제자리');
  assert.ok(Math.abs(b[2] - 260) < 4 && Math.abs(b[3] - 190) < 4, `끈 꼭짓점만 옮겨졌다 ${d1}`);
  await page.keyboard.press('ControlOrMeta+Enter');
  await until(page, () => marks(page), 0, '확정하면 선이 사라진다');
  assert.ok(await pieces(page) > 3, '꺾은선 자르기 선으로 잘렸다');
  assert.deepEqual(errors, []);
});

// 라벨이 있는 결과(probe4와 같은 준비): 라벨 계획을 심어 둔다.
const seed = plan => async page => {
  await page.addInitScript(plan => {
    window.__seedReady = window.__seedReady.then(() => new Promise((resolve, reject) => {
      const r = indexedDB.open('5e.preview:5e-ai-image-tasks', 1);
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction('tasks', 'readwrite'), store = tx.objectStore('tasks'), read = store.get('workspace');
        read.onsuccess = () => { const record = read.result, item = record.tabs[0].generated[0]; item.data = window.__task2.modified; item.labelPlan = plan; record.tabs[0].labelPreviewIncluded = { [item.id]: true }; store.put(record); };
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      r.onerror = () => reject(r.error);
    }));
  }, plan);
};

test('F032) 라벨을 고른 뒤 조각을 누르면 라벨 선택이 풀리고 ⌫는 조각을 지운다', { timeout: 150000 }, async t => {
  const plan = { ...structuredClone(verifiedPlan), frozen: true, status: 'review' };
  plan.labels[0].anchor = { ...plan.labels[0].leaderRoutes[0].target };
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, beforeNavigate: seed(plan) });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(P => document.querySelector(P + ' .ai-label-edit-overlay [data-ai-label-id]'), P);
  await page.waitForTimeout(600);
  const labels = () => page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id]`).count();
  const labelSelected = () => page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id].is-selected`).count();
  const labelCount = await labels();
  // 상자 잘라내기로 조각 하나
  const at = await stage(page);
  await page.mouse.move(at(256, 192).x, at(256, 192).y);
  await page.keyboard.press('e');
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  await page.mouse.move(at(15, 25).x, at(15, 25).y); await page.mouse.down();
  await page.mouse.move(at(150, 150).x, at(150, 150).y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await until(page, () => pieces(page), 1, '잘라낸 조각');
  // 라벨을 누른다(골라짐) → 조각을 누른다
  await page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id] .ai-label-edit-hit`).first().click();
  await until(page, labelSelected, 1, '라벨이 골라졌다');
  const pb = await page.locator(`${P} img[data-ai-piece]`).first().boundingBox();
  await page.mouse.click(pb.x + pb.width * 0.5, pb.y + 3);
  await until(page, () => page.locator(`${P} .ai-cut-piece-selected`).count(), 1, '조각이 골라졌다');
  await until(page, labelSelected, 0, '조각을 고르면 라벨 선택이 풀린다(한 번에 한 층만)');
  await page.keyboard.press('Delete');
  await until(page, () => pieces(page), 0, '⌫는 마지막에 고른 조각을 지운다');
  assert.equal(await labels(), labelCount, '라벨은 그대로');
  // 반대로: 조각을 고른 뒤 라벨을 누르면 조각 선택이 풀린다(이미 되던 것 — 계속 되는지)
  assert.deepEqual(errors, []);
});

test('F176) 투명하게 지운 자리는 자르기 뒤에도 투명이다', { timeout: 120000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const r = await page.evaluate(async () => {
    const src = [...document.querySelectorAll('script[type=module]')].map(s => s.src).find(Boolean) || location.href;
    const q = new URL(document.querySelector('script[type=module][src*="main.js"]')?.src || src).search;
    const m = await import(new URL(`js/ai-image-pieces-core.js${q}`, document.baseURI).href);
    const make = (fn, w = 200, h = 100) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); return c.toDataURL('image/png'); };
    const px = async (src, pts) => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return pts.map(p => [...g.getImageData(p.x, p.y, 1, 1).data]); };
    const line = g => { g.fillStyle = '#000'; g.fillRect(10, 48, 180, 4); };
    const clear = make(line), white = make(g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 100); line(g); });
    const box = [{ x: 20, y: 30 }, { x: 60, y: 30 }, { x: 60, y: 70 }, { x: 20, y: 70 }];
    const out = {};
    out.clearHole = (await px((await m.cutOutRegion(clear, [], box)).base, [{ x: 40, y: 50 }, { x: 40, y: 35 }, { x: 5, y: 5 }]));
    const s1 = await m.splitAlongPath(clear, [], [{ x: 100, y: -2 }, { x: 100, y: 102 }], 2);
    out.clearSplit = { split: s1.split, base: await px(s1.base, [{ x: 5, y: 5 }, { x: 50, y: 50 }]) };
    out.whiteHole = (await px((await m.cutOutRegion(white, [], box)).base, [{ x: 40, y: 50 }, { x: 5, y: 5 }]));
    const s2 = await m.splitAlongPath(white, [], [{ x: 100, y: -2 }, { x: 100, y: 102 }], 2);
    out.whiteSplit = { split: s2.split, base: await px(s2.base, [{ x: 5, y: 5 }, { x: 50, y: 50 }]) };
    // 다시 합친 모습은 원래 그림과 같다(선 화소는 조각으로, 바탕은 투명 그대로)
    out.clearFlat = await px(await m.flattenPieces(s1.base, s1.pieces), [{ x: 50, y: 50 }, { x: 5, y: 5 }]);
    return out;
  });
  assert.equal(r.clearHole[0][3], 0, `투명 바탕: 잘라낸 자리(선이 있던 곳)는 투명 ${JSON.stringify(r.clearHole)}`);
  assert.equal(r.clearHole[1][3], 0, '투명 바탕: 잘라낸 자리의 빈 곳도 투명(흰 네모가 생기지 않는다)');
  assert.equal(r.clearHole[2][3], 0, '바깥 투명 그대로');
  assert.equal(r.clearSplit.split, 1);
  assert.deepEqual(r.clearSplit.base, [[0, 0, 0, 0], [0, 0, 0, 0]], `가르기 뒤에도 바탕은 투명 ${JSON.stringify(r.clearSplit)}`);
  assert.deepEqual(r.whiteHole, [[255, 255, 255, 255], [255, 255, 255, 255]], '흰 바탕 그림은 예전처럼 흰색으로 비운다');
  assert.deepEqual(r.whiteSplit.base, [[255, 255, 255, 255], [255, 255, 255, 255]], '흰 바탕 가르기도 흰색');
  assert.equal(r.clearFlat[0][3], 255, '합치면 선은 그대로'); assert.equal(r.clearFlat[1][3], 0, '합쳐도 투명은 투명');
  assert.deepEqual(errors, []);
});
