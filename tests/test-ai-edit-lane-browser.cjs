// 1.7.3 AI 결과 직접 편집(갈래 ai-edit).
//  F037) 지우개가 따로 옮기던 조각을 바탕에 합치지 않는다 — 문지른 곳만 지운다(바탕이든 조각이든).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, verifiedPlan } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-edit-lane');
fs.mkdirSync(evidence, { recursive: true });

const pieces = page => page.locator(`${P} img[data-ai-piece]`).count();
const shape = page => page.locator(`${P} [data-ai-cut-shape][aria-pressed="true"]`).getAttribute('data-ai-cut-shape');
async function until(page, read, want, label) {
  for (let i = 0; i < 80; i++) { if (await read() === want) return; await page.waitForTimeout(100); }
  assert.equal(await read(), want, label);
}
async function stage(page) {
  const b = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
  return (px, py) => ({ x: b.x + b.width * px / 512, y: b.y + b.height * py / 384 });   // 그림 화소 → 화면
}
async function open(t, options = {}) {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true, ...options });
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  return { page, errors };
}
// 상자 잘라내기로 왼쪽 위 모서리(테두리 일부)를 조각 하나로.
async function cutPiece(page) {
  const at = await stage(page);
  await page.mouse.move(at(256, 192).x, at(256, 192).y);
  await page.keyboard.press('e');
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  await page.mouse.move(at(15, 25).x, at(15, 25).y); await page.mouse.down();
  await page.mouse.move(at(150, 150).x, at(150, 150).y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await until(page, () => pieces(page), 1, '잘라낸 조각');
  return at;
}
async function rub(page, at, from, to) {
  await page.mouse.move(at(...from).x, at(...from).y); await page.mouse.down();
  await page.mouse.move(at(...to).x, at(...to).y, { steps: 10 }); await page.mouse.up();
}
const pieceAlpha = (page, points) => page.evaluate(async ({ P, points }) => {
  const img = document.querySelector(`${P} img[data-ai-piece]`); if (!img) return null;
  await img.decode().catch(() => {});
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const x0 = 15, y0 = 25; // cutPiece 상자 왼쪽 위
  return points.map(([x, y]) => g.getImageData(x - x0, y - y0, 1, 1).data[3]);
}, { P, points });

test('F037) 지우개는 조각을 바탕에 합치지 않고 문지른 곳만 지운다', { timeout: 150000 }, async t => {
  const { page, errors } = await open(t);
  const at = await cutPiece(page);
  // 조각에서 먼 곳(오른쪽 아래 테두리)을 지운다 → 조각은 그대로 조각
  await page.keyboard.press('Shift+E');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiLocalEraseActive === 'true', P);
  await rub(page, at, [440, 320], [460, 340]);
  await page.waitForFunction(P => !document.querySelector(P)?.dataset.aiEraseBusy, P).catch(() => {});
  await page.waitForTimeout(1200);
  assert.equal(await pieces(page), 1, '조각과 먼 곳을 지워도 조각은 따로 남는다(바탕에 합치지 않음)');
  await page.screenshot({ path: path.join(evidence, 'f037-after-erase-far.png') });
  // 조각 위(왼쪽 테두리 선 x=40, y=60~140)를 가로질러 문지른다 → 조각의 그 자리만 비고 조각은 남는다
  await rub(page, at, [30, 100], [55, 100]);
  await page.waitForTimeout(1200);
  assert.equal(await pieces(page), 1, '조각 위를 지워도 조각은 조각으로 남는다');
  const [rubbed, kept] = await pieceAlpha(page, [[40, 100], [40, 60]]);
  assert.equal(rubbed, 0, '조각의 문지른 자리는 비었다');
  assert.ok(kept > 0, '조각의 나머지 선은 그대로');
  assert.deepEqual(errors, []);
});

//  F035) 지연 자르기 선을 남긴 채 「수정 저장」 → 「자를 곳 n개가 남아 있어요」 · 버리고 저장 / 자르고 저장(기본).
async function markAndLeave(page, at) {
  // 저장할 편집(초안)을 하나 만든다: 먼 곳을 지우개로 한 번
  await page.keyboard.press('Shift+E');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiLocalEraseActive === 'true', P);
  await rub(page, at, [440, 320], [460, 340]);
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiEditDraft === 'true', P);
  await page.mouse.move(at(256, 192).x, at(256, 192).y);
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  await rub(page, at, [15, 25], [150, 150]);
  await until(page, () => page.locator(`${P} .ai-cut-path.is-mark`).count(), 1, '지연 자르기 선 하나');
  await page.keyboard.press('v');
  await page.waitForFunction(P => !document.querySelector(P)?.dataset.aiCropActive, P);
  await page.evaluate(P => { window.__maxPieces = 0; new MutationObserver(() => { window.__maxPieces = Math.max(window.__maxPieces, document.querySelectorAll(`${P} img[data-ai-piece]`).length); }).observe(document.querySelector(P), { childList: true, subtree: true }); }, P);
}
for (const [choice, label] of [['cut', '자르고 저장'], ['discard', '버리고 저장']]) {
  test(`F035) 남은 자를 곳을 묻고 「${label}」`, { timeout: 150000 }, async t => {
    const { page, errors } = await open(t);
    const at = await stage(page);
    await markAndLeave(page, at);
    await page.keyboard.press('ControlOrMeta+s');
    const dialog = page.locator('.cd-dialog');
    await dialog.waitFor();
    assert.equal((await dialog.locator('.cd-title').textContent()).trim(), '자를 곳 1개가 남아 있어요');
    assert.deepEqual(await dialog.locator('.cd-btn').allTextContents(), ['취소', '버리고 저장', '자르고 저장']);
    assert.equal(await dialog.locator('.cd-btn.is-preselected').textContent(), '자르고 저장', '기본(가선택)은 자르고 저장');
    if (choice === 'cut') await page.screenshot({ path: path.join(evidence, 'f035-dialog.png') });
    // Esc = 취소 → 저장 안 함, 선 그대로
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(P => document.querySelector(P).dataset.aiEditDraft, P), 'true', '취소하면 저장하지 않는다');
    assert.equal(await page.locator(P).isVisible(), true, 'Esc는 확인 창만 닫는다');
    await page.locator(`${P} [data-ai-edit-save]`).click();
    await dialog.waitFor();
    await page.waitForTimeout(200);
    if (choice === 'cut') await page.keyboard.press('Enter'); else await dialog.locator('.cd-btn', { hasText: '버리고 저장' }).click();
    await page.waitForFunction(P => document.querySelector(P)?.dataset.aiEditDraft === 'false', P, { timeout: 15000 });
    const max = await page.evaluate(() => window.__maxPieces);
    if (choice === 'cut') assert.ok(max >= 1, '자르고 저장: 선으로 자른 뒤 저장했다');
    else assert.equal(max, 0, '버리고 저장: 자르지 않고 저장했다');
    assert.deepEqual(errors, []);
  });
}

//  우선순위 8번 B) 글자 라벨만 고르면 복사 단추가 「글자 복사」 — 글자로 복사, 클립보드 띠에는 안 넣음. 지시선이 섞이면 그대로 「클립보드에 복사」.
const seedPlan = plan => async page => {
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
function textPlan() {
  const plan = { ...structuredClone(verifiedPlan), frozen: true, status: 'review' };
  const leader = plan.labels[0];
  leader.anchor = { ...leader.leaderRoutes[0].target };
  const text = structuredClone(leader);
  Object.assign(text, { id: 'text-label', text: 'F = ma', mode: 'text', leaderPresence: 'absent', position: { x: 120 / 512, y: 120 / 384 },
    anchor: { x: 120 / 512, y: 120 / 384 }, typography: { role: 'text', bounds: { x: 100 / 512, y: 110 / 384, w: 50 / 512, h: 17 / 384 } } });
  delete text.leaderRoutes;
  plan.labels.push(text);
  return plan;
}
test('8번) 글자 라벨만 고르면 「글자 복사」 — 글자로, 띠에는 안 넣음', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, beforeNavigate: seedPlan(textPlan()),
    browserContextOptions: { permissions: ['clipboard-read', 'clipboard-write'] } });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(P => document.querySelectorAll(P + ' .ai-label-edit-overlay [data-ai-label-id]').length >= 2, P);
  await page.waitForTimeout(600);
  const copy = panel.locator('[data-ai-copy-selected]');
  assert.equal((await copy.textContent()).trim(), '클립보드에 복사', '아무것도 안 고르면 원래 이름');
  await page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id="text-label"] .ai-label-edit-hit`).click();
  await until(page, async () => (await copy.textContent()).trim(), '글자 복사', '글자 라벨만 고르면 「글자 복사」');
  await page.screenshot({ path: path.join(evidence, 'text-copy-button.png') });
  const before = await page.evaluate(async () => (await (await import(new URL('js/drawer.js', document.baseURI).href)).clipList()).length).catch(() => null);
  await copy.click();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'F = ma', '글자로 복사');
  const after = await page.evaluate(async () => (await (await import(new URL('js/drawer.js', document.baseURI).href)).clipList()).length).catch(() => null);
  assert.notEqual(before, null); assert.equal(after, before, '클립보드 띠에는 넣지 않는다');
  // ⌘C도 같다
  await page.evaluate(() => navigator.clipboard.writeText('-'));
  await page.keyboard.press('ControlOrMeta+c');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'F = ma', '⌘C도 글자로 복사');
  // 지시선 라벨(도형)도 함께 고르면 원래대로
  await page.keyboard.press('ControlOrMeta+a');
  await until(page, async () => (await copy.textContent()).trim(), '클립보드에 복사', '지시선이 섞이면 「클립보드에 복사」(그림으로 띠에)');
  assert.deepEqual(errors, []);
});

//  우선순위 4) AI 결과 가운데 그림이 브라우저 선택(파란 반투명 칠)으로 덮이지 않는다 — 두 번 누르기·끌기·⌘A·Shift+누르기.
//  그림 쪽 ⌘A = 조각 전체 고르기(조각 없으면 아무 일 없음). 입력 칸 글자 선택은 그대로.
const imageSelected = page => page.evaluate(P => {
  const sel = document.getSelection(), panel = document.querySelector(P);
  const imgs = [...panel.querySelectorAll('img, canvas')].filter(n => n.getBoundingClientRect().width > 60);
  return { hit: imgs.filter(n => sel.rangeCount && sel.containsNode(n, true)).map(n => n.localName + '.' + (n.getAttribute('class') || '')).slice(0, 4), text: String(sel).trim().slice(0, 40) };
}, P);
test('4) AI 결과 그림이 파랗게 선택되지 않고, 그림 쪽 ⌘A는 조각 전체 고르기', { timeout: 150000 }, async t => {
  const { page, errors } = await open(t);
  const at = await stage(page);
  const clear = () => page.evaluate(() => document.getSelection().removeAllRanges());
  await page.mouse.dblclick(at(256, 192).x, at(256, 192).y);
  assert.deepEqual((await imageSelected(page)).hit, [], '두 번 누르기');
  await page.mouse.click(at(256, 192).x, at(256, 192).y, { clickCount: 3 });
  assert.deepEqual((await imageSelected(page)).hit, [], '세 번 누르기');
  await clear();
  // 그림 위 머리글(「수정본 · …」 글자)에서 그림 가운데로 끈다 — 글자 선택이 그림까지 번지면 그림이 파랗게 칠해진다.
  const head = await page.locator(`${P} .ai-pane-metadata`).last().boundingBox();
  const from = { x: head.x + 4, y: head.y + head.height / 2 };
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(at(500, 380).x, at(500, 380).y, { steps: 10 }); await page.mouse.up();
  assert.deepEqual((await imageSelected(page)).hit, [], '끌기');
  await clear();
  await page.mouse.click(at(256, 192).x, at(256, 192).y);
  await page.keyboard.press('ControlOrMeta+a');
  await page.waitForTimeout(200);
  const all = await imageSelected(page);
  assert.deepEqual(all.hit, [], `⌘A ${JSON.stringify(all)}`);
  await clear();
  await page.mouse.click(at(100, 100).x, at(100, 100).y);
  await page.mouse.click(at(400, 300).x, at(400, 300).y, { modifiers: ['Shift'] });
  assert.deepEqual((await imageSelected(page)).hit, [], 'Shift+누르기');
  // 그림 쪽 ⌘A = 조각 전체 고르기
  await cutPiece(page);
  await page.keyboard.press('v');
  await page.mouse.click(at(300, 200).x, at(300, 200).y);
  await page.keyboard.press('ControlOrMeta+a');
  await until(page, () => page.locator(`${P} .ai-cut-piece-selected`).count(), 1, '⌘A로 조각을 모두 골랐다');
  // 입력 칸 글자 선택은 그대로
  const input = page.locator(`${P} textarea:visible, ${P} input[type=text]:visible`).first();
  if (await input.count()) {
    await input.fill('글자 선택 확인'); await input.focus(); await page.keyboard.press('ControlOrMeta+a');
    assert.equal(await input.evaluate(n => n.selectionEnd - n.selectionStart), '글자 선택 확인'.length, '입력 칸 ⌘A는 글자 전체 선택');
  }
  assert.deepEqual(errors, []);
});

//  F038) AI 결과 편집 창의 Esc = 한 겹씩: 그리던 것 취소 → 선택 해제 → 선택 도구 → 창 닫기.
//  고른 것·저장 안 한 편집이 있으면 한 번에 창이 닫히지 않는다.
test('F038) AI 직접 편집의 Esc는 한 겹씩 벗긴다', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, beforeNavigate: seedPlan(textPlan()) });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(P => document.querySelectorAll(P + ' .ai-label-edit-overlay [data-ai-label-id]').length >= 2, P);
  await page.waitForTimeout(600);
  const open = () => panel.isVisible();
  const at = await cutPiece(page);   // 조각 하나 · 저장 안 한 편집
  // 지우개: 문지르는 중 Esc = 그 획만 버림 → 한 번 더 = 지우개 끔
  await page.keyboard.press('Shift+E');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiLocalEraseActive === 'true', P);
  await page.mouse.move(at(440, 300).x, at(440, 300).y); await page.mouse.down();
  await page.mouse.move(at(470, 330).x, at(470, 330).y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await page.evaluate(P => document.querySelector(P).dataset.aiLocalEraseActive, P), 'true', '① 문지르던 획만 버리고 지우개는 그대로');
  assert.equal(await page.locator(`${P} .ai-local-erase-overlay`).count(), 0, '획은 버려졌다');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(P => document.querySelector(P).dataset.aiLocalEraseActive, P), 'false', '③ 지우개를 끈다');
  assert.equal(await open(), true, '창은 그대로');
  // 텍스트 도구 → Esc = 선택 도구
  await page.keyboard.press('v');
  await page.keyboard.press('t');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiLabelTool === 'text', P);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(P => document.querySelector(P).dataset.aiLabelTool, P), 'select', '③ 텍스트 도구 → 선택 도구');
  assert.equal(await open(), true, '창은 그대로');
  // 라벨을 고르고(그림을 누른 뒤 초점이 본문) Esc = 선택 해제
  await page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id="text-label"] .ai-label-edit-hit`).click();
  await until(page, () => page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id].is-selected`).count(), 1, '라벨 골라짐');
  await page.keyboard.press('Escape');
  await until(page, () => page.locator(`${P} .ai-label-edit-overlay [data-ai-label-id].is-selected`).count(), 0, '② 라벨 선택 해제');
  assert.equal(await open(), true, '고른 것이 있으면 창이 닫히지 않는다');
  // 조각을 고르고 Esc = 선택 해제
  const pb = await page.locator(`${P} img[data-ai-piece]`).first().boundingBox();
  await page.mouse.click(pb.x + pb.width * 0.5, pb.y + 3);
  await until(page, () => page.locator(`${P} .ai-cut-piece-selected`).count(), 1, '조각 골라짐');
  await page.keyboard.press('Escape');
  await until(page, () => page.locator(`${P} .ai-cut-piece-selected`).count(), 0, '② 조각 선택 해제');
  assert.equal(await open(), true, '창은 그대로');
  // 저장 안 한 편집이 있으면 한 번에 닫지 않는다 → 한 번 더 누르면 닫는다
  await page.keyboard.press('Escape');
  assert.equal(await open(), true, '④ 저장 안 한 편집: 첫 Esc는 알림만');
  assert.match(await panel.locator('[data-ai-status]').first().textContent(), /저장하지 않은 편집/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(P => document.querySelector(P)?.hidden, P);
  assert.deepEqual(errors, []);
});

//  우선순위 20번) 클립보드에서 여러 장을 레퍼런스·이미지 변환에 넣으면 작업대 하나에 모두 + 배치 묻는 창.
test('20번) 클립보드 여러 장 → 작업대 하나 + 「그림 N장을 어떻게 놓을까요?」', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const tasks = () => page.locator(`${P} .ai-task-tab:not(.ai-task-add)`).count();
  const before = await tasks();
  const send = () => page.evaluate(async () => {
    const make = color => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 60, 40); return c.toDataURL('image/png'); };
    window.__added = window.fiveEAiAddSources([{ id: 'a', src: make('#c33'), name: '빨강' }, { id: 'b', src: make('#33c'), name: '파랑' }, { id: 'c', src: make('#3c3'), name: '초록' }]);
  });
  await send();
  const dialog = page.locator('[data-ai-multi-place] .cd-dialog');
  await dialog.waitFor();
  assert.equal((await dialog.locator('.cd-title').textContent()).trim(), '그림 3장을 어떻게 놓을까요?');
  assert.deepEqual((await dialog.locator('.ai-mp-choice').allTextContents()).map(s => s.trim()), ['한 작업대에 함께', '장마다 따로', '가로 한 줄', '격자', '세로 한 줄']);// 12-03 B3: 함께/따로 줄이 맨 위
  assert.match(await dialog.locator('.ai-mp-remember').textContent(), /다음에도 이렇게 \(묻지 않기\)/);
  assert.deepEqual(await dialog.locator('.cd-btn').allTextContents(), ['취소', '넣기']);
  await page.screenshot({ path: path.join(evidence, 'multi-place-dialog.png') });
  // 취소(Esc) → 아무것도 넣지 않음
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.__added), 0, '취소하면 0장');
  assert.equal(await tasks(), before, '취소하면 작업대 그대로');
  // 격자 + 다음에도 이렇게 → 넣기
  await send();
  await dialog.waitFor();
  await dialog.locator('.ai-mp-choice', { hasText: '격자' }).click();
  await dialog.locator('[data-ai-mp-remember]').check();
  await dialog.locator('.cd-btn', { hasText: '넣기' }).click();
  assert.equal(await page.evaluate(() => window.__added), 3);
  await until(page, tasks, before + 1, '작업대 하나만 더 생긴다');
  await until(page, () => page.locator(`${P} [data-ai-attachment-list] .ai-reference-card`).count(), 3, '그 작업대에 세 장 모두');
  assert.equal(await page.locator(`${P} [data-ai-composition-select]`).inputValue(), 'auto', '격자 배치');
  // 기억했으므로 다음에는 묻지 않는다
  await send();
  await page.waitForTimeout(300);
  assert.equal(await dialog.count(), 0, '다음에도 이렇게: 묻지 않는다');
  assert.equal(await page.evaluate(() => window.__added), 3);
  assert.deepEqual(errors, []);
});

//  낮음 F177) 선으로 가르기·지우기에서 작은 점(12화소 미만)이 조용히 사라지지 않는다.
//  낮음 F178) 조각을 그림 밖으로 끌어도 그림 안에 머문다(저장 때 말없이 잘리지 않게).
test('F177·F178) 작은 점은 남고, 조각은 그림 밖으로 나가지 않는다', { timeout: 150000 }, async t => {
  const { page, errors } = await open(t);
  const r = await page.evaluate(async () => {
    const q = new URL(document.querySelector('script[type=module][src*="main.js"]')?.src || location.href).search;
    const m = await import(new URL(`js/ai-image-pieces-core.js${q}`, document.baseURI).href);
    const make = (fn, w = 300, h = 100) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; fn(g); return c.toDataURL('image/png'); };
    const px = async (src, x, y) => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return [...g.getImageData(x, y, 1, 1).data]; };
    // 큰 덩어리 둘 + 위 가운데 3×3 점. N자 선이 점만 든 칸을 따로 가른다.
    const src = make(g => { g.fillRect(10, 40, 60, 20); g.fillRect(230, 40, 60, 20); g.fillRect(119, 19, 3, 3); });
    const N = [{ x: 100, y: -2 }, { x: 100, y: 102 }, { x: 200, y: -2 }, { x: 200, y: 102 }];
    const s1 = await m.splitAlongPath(src, [], N, 2);
    const out = { split: s1.split, dotBase: await px(await m.flattenPieces(s1.base, s1.pieces), 120, 20) };
    // 조각을 가를 때도: 바탕은 비우고, 같은 그림을 조각 하나로 두고 가른다.
    const blank = make(() => {});
    const s2 = await m.splitAlongPath(blank, [{ id: 'p', x: 0, y: 0, w: 300, h: 100, data: make(g => { g.fillRect(10, 40, 60, 20); g.fillRect(230, 40, 60, 20); g.fillRect(119, 19, 3, 3); }) }], N, 2);
    out.dotPiece = await px(await m.flattenPieces(s2.base, s2.pieces), 120, 20);
    // 지우기로 조각을 거의 다 비워 2×2만 남아도 조각은 남는다.
    const piece = { id: 'q', x: 0, y: 0, w: 40, h: 40, data: make(g => g.fillRect(0, 0, 40, 40), 40, 40) };
    const e = await m.eraseRegion(blank, [piece], [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 38 }, { x: 38, y: 38 }, { x: 38, y: 40 }, { x: 0, y: 40 }]);
    out.erasedPieces = e.pieces.length;
    out.remain = await px(await m.flattenPieces(e.base, e.pieces), 39, 39);
    return out;
  });
  assert.ok(r.split >= 1, '갈렸다');
  assert.deepEqual(r.dotBase.slice(0, 3), [0, 0, 0], `바탕을 가를 때 작은 점이 남는다 ${JSON.stringify(r)}`);
  assert.deepEqual(r.dotPiece.slice(0, 3), [0, 0, 0], `조각을 가를 때 작은 점이 남는다 ${JSON.stringify(r)}`);
  assert.equal(r.erasedPieces, 1, '2×2만 남아도 조각은 남는다');
  assert.deepEqual(r.remain.slice(0, 3), [0, 0, 0], '남은 잉크 그대로');
  // F178: 조각을 그림 왼쪽 밖으로 멀리 끈다 → 조각은 그림 안(왼쪽 끝)에 머문다
  const at = await cutPiece(page);
  await page.keyboard.press('v');
  const pb = await page.locator(`${P} img[data-ai-piece]`).first().boundingBox();
  await page.mouse.move(pb.x + pb.width * 0.5, pb.y + 3); await page.mouse.down();
  await page.mouse.move(at(-300, 60).x, at(-300, 60).y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(600);
  const left = await page.locator(`${P} img[data-ai-piece]`).first().evaluate(n => parseFloat(n.style.left));
  assert.ok(left >= 0, `조각이 그림 안에 머문다(left ${left}%)`);
  assert.deepEqual(errors, []);
});

//  낮음 F065) 작업대 확대·이동(geometry-change)마다 코멘트 전체를 동기로 다시 그리지 않는다 — 한 프레임에 한 번.
test('F065) 확대 휠마다 코멘트 전체를 동기로 다시 그리지 않는다', { timeout: 120000 }, async t => {
  const { page, errors } = await open(t);
  const reads = await page.evaluate(P => {
    const panel = document.querySelector(P), proto = Element.prototype, orig = proto.getBoundingClientRect;
    let n = 0; proto.getBoundingClientRect = function () { n++; return orig.call(this); };
    try { for (let i = 0; i < 10; i++) panel.dispatchEvent(new CustomEvent('5e:ai-workbench-geometry-change')); }
    finally { proto.getBoundingClientRect = orig; }
    return n;
  }, P);
  // 고치기 전 60회(코멘트 render 40 + 결과 자리 기억 20). 코멘트 render는 다음 프레임에 한 번만.
  assert.ok(reads <= 25, `10번 알림 동안 동기 레이아웃 읽기 ${reads}회`);
  assert.deepEqual(errors, []);
});
