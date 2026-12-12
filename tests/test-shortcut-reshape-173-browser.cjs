// 1.7.3 시안 28 「단축키 다시 정하기」: 셋·넷 키 11개 빼기(⌘K로), 옛 ⇧⌘L·⇧⌘I 빼고 ⇧⌘G는 묶음 풀기,
// ⌘Space 가운데 고정 키 빼기, ⌥, 톱니 키 빼기(⌘, 하나로), 더하기: ⌘D 복제 · ⌘G/⇧⌘G 묶기·풀기 · ⌘]/⌘[ 한 겹 위로·아래로 · ⌘\ 속성 칸.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');

const snap = page => page.evaluate(async () => {
  const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
  const { state } = await import(stateUrl); const s = state.get();
  return { ids: s.objects.map(o => o.id), groups: s.objects.map(o => o.groupId || ''), selected: [...s.selectedIds], undo: s.undoStack.length,
    xs: s.objects.map(o => Math.round(o.x ?? 0)) };
});
// 뺀 키: 단추를 누른 것으로 치지 않아야 한다(단추·메뉴는 그대로 있다).
const REMOVED = [
  // 1.8.0 개편(태그 8): 격자 간격 ▲▼(.gm-step-btns)는 머리줄 격자 상자와 함께 빠져 설정 창 「격자 간격」 칸으로 — 뺀 키 ⌥⌘'는 아래에서 간격이 그대로인지로 본다.
  ['#sharing-btn', { code: 'KeyS', key: 's', alt: true, shift: true }],
  ['#drawer-left-toggle', { code: 'BracketLeft', key: '[', meta: true, alt: true }],
  ['#drawer-right-toggle', { code: 'BracketRight', key: ']', meta: true, alt: true }],
  ['#exam-library-open', { code: 'KeyL', key: 'l', meta: true, shift: true }],
  ['#ai-image-install-open', { code: 'KeyI', key: 'i', meta: true, shift: true }],
  ['#graph-tool-open', { code: 'KeyG', key: 'g', meta: true, shift: true }],
];
// 1.8.0 개편(태그 8): 기준 좌표 단추(#center-view-btn)는 머리줄에서 빠지고 설정 › image › 캔버스 「중앙 고정」 스위치로 — ⌘Space는 그 스위치도 바꾸지 않아야 한다.

async function drawRects(page, n = 3) {
  const box = await page.locator('#canvas').boundingBox();
  for (const [dx, dy] of [[-260, -160], [-40, -160], [180, -160]].slice(0, n)) {
    await page.keyboard.press('KeyS');
    const x = box.x + box.width / 2 + dx, y = box.y + box.height / 2 + dy;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 120, y + 90, { steps: 4 }); await page.mouse.up();
  }
  await page.keyboard.press('KeyV');
}

async function run(engineName, engine, origin) {
  const app = await flow.openApp(engine, origin, { ai: false });
  const { page } = app;
  const bad = [];
  try {
    // 1) 뺀 키
    for (const [selector, k] of REMOVED) {
      await page.locator('#canvas').focus();
      const hit = await page.evaluate(({ selector, k }) => {
        const el = document.querySelector(selector); if (!el) return 'missing';
        let count = 0;
        const stop = e => { count++; e.stopImmediatePropagation(); e.preventDefault(); };
        el.addEventListener('click', stop, true);
        const init = { key: k.key, code: k.code, metaKey: !!k.meta, altKey: !!k.alt, shiftKey: !!k.shift, bubbles: true, cancelable: true };
        const target = document.activeElement || document.body;
        target.dispatchEvent(new KeyboardEvent('keydown', init));
        target.dispatchEvent(new KeyboardEvent('keyup', init));// Space를 누른 채로 남지 않게(끌기가 화면 옮기기로 바뀜)
        el.removeEventListener('click', stop, true);
        return count;
      }, { selector, k });
      if (hit === 'missing') bad.push(`${selector}: 단추가 없어짐(단추는 그대로 있어야 함)`);
      else if (hit) bad.push(`${selector}: 뺀 키가 아직 동작함`);
    }
    if (await page.locator('#graph-modal-overlay:not([hidden])').count()) bad.push('⇧⌘G가 AI 그래프 창을 엶');
    {
      await page.locator('#canvas').focus();
      const before = await page.evaluate(() => window.fiveEImageView?.centerOn());
      await page.evaluate(() => { const init = { key: ' ', code: 'Space', metaKey: true, bubbles: true, cancelable: true }; const t = document.activeElement || document.body; t.dispatchEvent(new KeyboardEvent('keydown', init)); t.dispatchEvent(new KeyboardEvent('keyup', init)); });
      if (await page.evaluate(() => window.fiveEImageView?.centerOn()) !== before) bad.push('⌘Space가 아직 중앙 고정을 바꿈');
      const gridInterval = () => page.evaluate(async () => { const u = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n)); return (await import(u)).state.get().grid.interval; });
      const g0 = await gridInterval();
      await page.keyboard.press("Meta+Alt+Quote"); await page.keyboard.press("Meta+Alt+Shift+Quote");
      if (await gridInterval() !== g0) bad.push("뺀 키 ⌥⌘'가 아직 격자 간격을 바꿈");
    }

    // 2) ⌘G 묶기 · ⇧⌘G 풀기
    await drawRects(page);
    await page.locator('#canvas').focus();
    await page.keyboard.press('Meta+KeyA');
    await page.keyboard.press('Meta+KeyG');
    let s = await snap(page);
    if (!(s.groups.every(g => g) && new Set(s.groups).size === 1)) bad.push(`⌘G 묶기 안 됨 ${JSON.stringify(s.groups)}`);
    await page.keyboard.press('Meta+Shift+KeyG');
    s = await snap(page);
    if (s.groups.some(g => g)) bad.push(`⇧⌘G 풀기 안 됨 ${JSON.stringify(s.groups)}`);
    if (await page.locator('#graph-modal-overlay:not([hidden])').count()) bad.push('⇧⌘G(고른 것 있음)가 AI 그래프 창을 엶');
    // 12-03 사용자: 맨 G · ⇧G는 묶지 않는다(⌘G로 통일)
    await page.keyboard.press('KeyG'); s = await snap(page);
    if (s.groups.some(g => g)) bad.push('맨 G가 아직 묶음');

    // 3) ⌘] 한 겹 위로 · ⌘[ 한 겹 아래로 (첫 도형 하나 고름)
    const first = (await snap(page)).ids[0];
    await page.evaluate(async id => {
      const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
      const { state } = await import(stateUrl); state.update(x => { x.selectedIds = [id]; x.activeTool = 'V'; });
    }, first);
    await page.keyboard.press('Meta+BracketRight');
    s = await snap(page);
    if (s.ids.indexOf(first) !== 1) bad.push(`⌘] 한 겹 위로 안 됨 (자리 ${s.ids.indexOf(first)})`);
    await page.keyboard.press('Meta+BracketLeft');
    s = await snap(page);
    if (s.ids.indexOf(first) !== 0) bad.push(`⌘[ 한 겹 아래로 안 됨 (자리 ${s.ids.indexOf(first)})`);
    // 회전 도구를 쥐고 있어도 ⌘]는 겹침 순서(PageUp은 회전에 씀)
    await page.keyboard.press('KeyR');
    await page.keyboard.press('Meta+BracketRight');
    s = await snap(page);
    if (s.ids.indexOf(first) !== 1) bad.push('회전 도구에서 ⌘]가 겹침 순서를 안 바꿈');
    await page.keyboard.press('KeyV');

    // 4) ⌘D 복제 — 고른 것을 조금 옆에 하나 더, 새로 생긴 것이 골라짐, 되돌리기 한 번
    const before = await snap(page);
    await page.keyboard.press('Meta+KeyD');
    s = await snap(page);
    if (s.ids.length !== before.ids.length + 1) bad.push(`⌘D 복제 안 됨 (${before.ids.length}→${s.ids.length})`);
    else {
      if (s.selected.length !== 1 || before.ids.includes(s.selected[0])) bad.push('⌘D 뒤 새 복제본이 골라져야 함');
      if (s.undo !== before.undo + 1) bad.push('⌘D 되돌리기 한 번');
      const src = before.xs[before.ids.indexOf(first)], dup = s.xs[s.ids.indexOf(s.selected[0])];
      if (!(dup > src)) bad.push(`⌘D 복제본이 옆으로 비켜야 함 (${src}→${dup})`);
    }

    // 5) ⌘\ 속성 칸 · 옛 ⇧⌘\는 동작하지 않음
    const collapsed = () => page.evaluate(() => { const a = document.querySelector('.app'); return [a.dataset.leftCollapsed, a.dataset.rightCollapsed].join(','); });
    const c0 = await collapsed();
    await page.locator('#canvas').focus();
    await page.keyboard.press('Meta+Backslash'); await page.waitForTimeout(400);
    const c1 = await collapsed();
    // 1.8.0 개편(태그 5·9): Pro image는 왼쪽 도구 칸 없이 아래 떠 있는 도구 줄 — ⌘\가 접는 칸은 속성 칸 하나.
    if (c1 !== 'false,true') bad.push(`⌘\\ 속성 칸 접기 안 됨 (${c0}→${c1})`);
    await page.keyboard.press('Meta+Shift+Backslash'); await page.waitForTimeout(400);
    assert.equal(await collapsed(), c1, '예전 ⇧⌘\\는 현재 칸을 바꾸지 않는다');
    await page.keyboard.press('Meta+Backslash');
    await page.waitForFunction(() => document.querySelector('.app').dataset.rightCollapsed === 'false');
    const c2 = await collapsed();
    if (c2 !== 'false,false') bad.push(`⌘\\ 펴기 안 됨 (${c1}→${c2})`);

    assert.deepEqual(bad, [], `${engineName}: ${bad.join(' / ')}`);
    assert.deepEqual(app.errors, [], `${engineName}: 페이지 오류`);
    console.log(`PASS ${engineName} shortcut reshape 173`);
  } finally {
    await app.browser.close();
  }
}

(async () => {
  await withServer(async origin => {
    for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
      if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== name) continue;
      await run(name, engine, origin);
    }
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
