// 12-14(시안 5E-개편비교.html 「한글과 캔버스」): 도구 줄 「⋯」 나누기 + 캔버스 글자 가로/세로 정렬 · 회전과 따로 노는 세로쓰기.
//  · 사진 가져오기 단추와 「정렬 ▾」 메뉴가 따로 있고, 정렬 단축키(W 등)·사진 단축키 표시는 그대로.
//  · 가로 정렬·세로 정렬을 바꿔도 글자 묶음이 제자리에 있고 여러 줄이 맞춰진다. 세로쓰기는 회전과 따로(회전 그대로).
//  · 저장 → 불러오기 · SVG 출력에 그대로 남는다. 아무것도 안 고르고 바꾸면 새 글자 기본값.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const V = '?v=1.7.0-four-session-integration';

async function scenario(engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1512, height: 945 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    await page.evaluate(() => localStorage.removeItem('5e.text.layoutDefaults'));

    // 1) 「⋯」이 없고 사진 · 정렬 ▾ · 가로쓰기 ▾ · 가로 정렬 ▾ · 세로 정렬 ▾가 줄 안에 보인다
    const dock = await page.evaluate(() => ({
      more: !!document.getElementById('image-dock-more'),
      visible: ['image-dock-photo', 'image-dock-arrange', 'image-dock-writing', 'image-dock-halign', 'image-dock-valign']
        .filter(id => document.getElementById(id)?.getClientRects().length),
      photoTitle: document.getElementById('image-dock-photo').title,
    }));
    assert.equal(dock.more, false);
    assert.equal(dock.visible.length, 5, JSON.stringify(dock));
    assert.match(dock.photoTitle, /사진 가져오기 \(.*O\)/, '사진 단축키 표시 유지');
    // 사진 단추는 진짜 「사진 가져오기」 메뉴 항목을 누른다
    const photoClicked = await page.evaluate(() => new Promise(resolve => {
      const real = document.querySelector('.file-submenu-item[data-mode="single-page"]');
      real.addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); resolve(true); }, { capture: true, once: true });
      document.getElementById('image-dock-photo').click();
      setTimeout(() => resolve(false), 500);
    }));
    assert.equal(photoClicked, true);
    // 정렬 ▾: 물체 정렬 여섯 줄, 단축키 칸이 채워져 있다(사진 가져오기는 이 메뉴에 없다)
    await page.locator('#image-dock-arrange').click();
    const rows = await page.locator('.dock-menu .dock-mi').evaluateAll(list => list.map(b => [b.querySelector('.dock-mi-t').textContent, b.querySelector('.dock-mi-k').textContent]));
    assert.equal(rows.length, 6, JSON.stringify(rows));
    assert.ok(rows.every(([, k]) => k), JSON.stringify(rows));
    assert.ok(!rows.some(([t]) => /사진/.test(t)));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dock-menu').isHidden(), true);

    // 2) 글자 하나를 놓고 고른다(두 줄, 회전 30°)
    await page.evaluate(async v => {
      const { state } = await import('/js/state.js' + v);
      state.update(s => {
        s.objects.push({ id: 'tl_a', type: 'text', x: 60, y: 40, fontSize: 5, text: '가나다\n라', rotation: 30, layerId: s.activeLayerId, order: s.objects.length, locked: false });
        s.selectedIds = ['tl_a'];
      });
    }, V);
    const box = () => page.evaluate(() => {
      const el = document.querySelector('#scene [data-id="tl_a"]');
      const r = el.getBoundingClientRect();
      return { anchor: el.getAttribute('text-anchor'), x: r.left, y: r.top, w: r.width, h: r.height, tspans: el.querySelectorAll('tspan').length, xs: [...el.querySelectorAll(':scope > tspan')].map(t => t.getAttribute('x')) };
    });
    const obj = () => page.evaluate(async v => structuredClone((await import('/js/state.js' + v)).state.get().objects.find(o => o.id === 'tl_a')), V);
    const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
    const pick = async (btn, value) => {
      await page.locator(`#${btn}`).click();
      await page.locator(`.dock-menu .dock-mi[data-text-layout="${value}"]`).click();
    };

    // WebKit에서 도킹 메뉴를 닫은 직후 작업대가 아직 이동하는 동안의 좌표를 기준으로 잡지 않는다.
    await page.evaluate(async()=>{
      await document.fonts.ready;
      const el=document.querySelector('#scene [data-id="tl_a"]');
      let stable=0,prev=el.getBoundingClientRect();
      for(let i=0;i<90&&stable<5;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const next=el.getBoundingClientRect();
        stable=Math.abs(next.y-prev.y)+Math.abs(next.x-prev.x)<0.01?stable+1:0;
        prev=next;
      }
    });
    const b0 = await box();
    assert.equal(b0.anchor, 'start');
    assert.match(await page.locator('#image-dock-halign').getAttribute('aria-label'), /가로 정렬 왼쪽 — 고른 글자 1개/);

    // 가로 정렬 가운데: 앵커 middle, 화면 묶음은 제자리(1px), 실행 취소 한 칸
    const undoBefore = await page.evaluate(async v => (await import('/js/state.js' + v)).state.get().undoStack.length, V);
    await pick('image-dock-halign', 'center');
    const b1 = await box();
    assert.equal(b1.anchor, 'middle');
    near(b1.x, b0.x, 1.5, '가운데 정렬 뒤 왼쪽'); near(b1.y, b0.y, 1.5, '가운데 정렬 뒤 위');
    assert.equal((await obj()).textAlign, 'center');
    assert.equal(await page.evaluate(async v => (await import('/js/state.js' + v)).state.get().undoStack.length, V), undoBefore + 1);
    // 메뉴를 다시 열면 지금 값에 표시
    await page.locator('#image-dock-halign').click();
    assert.equal(await page.locator('.dock-menu .dock-mi.is-active').getAttribute('data-text-layout'), 'center');
    await page.keyboard.press('Escape');

    // 세로 정렬 아래: 제자리, 필드 저장
    await pick('image-dock-valign', 'bottom');
    const b2 = await box();
    near(b2.x, b0.x, 1.5, '아래 정렬 뒤 왼쪽'); near(b2.y, b0.y, 1.5, '아래 정렬 뒤 위');
    assert.equal((await obj()).textVAlign, 'bottom');

    // 세로쓰기: 회전은 그대로(30°), 글자가 한 기둥으로 쌓이고(4자) 모든 tspan x가 같다
    await pick('image-dock-writing', 'vertical');
    const o3 = await obj(); const b3 = await box();
    assert.equal(o3.textOrient, 'vertical'); assert.equal(o3.rotation, 30);
    assert.equal(b3.tspans, 4); assert.equal(new Set(b3.xs).size, 1);
    assert.match(await page.locator('#image-dock-writing').getAttribute('aria-label'), /^세로쓰기/);
    // 실행 취소로 가로쓰기로 돌아온다
    await page.evaluate(async () => { document.activeElement?.blur?.(); });
    await page.keyboard.press('ControlOrMeta+KeyZ');
    assert.equal((await obj()).textOrient, undefined);
    await pick('image-dock-writing', 'vertical');

    // 3) 저장 → 불러오기 → 같은 필드 · 같은 그림, SVG 출력에도 그대로
    const restored = await page.evaluate(async v => {
      const io = await import('/js/project-io.js' + v);
      const { state } = await import('/js/state.js' + v);
      const before = structuredClone(state.get().objects.find(o => o.id === 'tl_a'));
      const data = JSON.parse(JSON.stringify(io.serialize(state.get())));
      // 저장 파일에 모르는 값이 섞여 와도 다듬어진다
      data.pages[0].objects.push({ id: 'tl_bad', type: 'text', x: 5, y: 5, fontSize: 4, text: 'x', textAlign: 'diagonal', textVAlign: 'top', rotation: 0, layerId: before.layerId, order: 99, locked: false });
      io.applyLoaded(state, data);
      const after = state.get().objects.find(o => o.id === 'tl_a');
      const bad = state.get().objects.find(o => o.id === 'tl_bad');
      const { buildExportSvg } = await import('/js/svg-export.js' + v);
      const svg = buildExportSvg(state.get());
      const text = svg.querySelector?.('[data-id="tl_a"]') || new DOMParser().parseFromString(typeof svg === 'string' ? svg : new XMLSerializer().serializeToString(svg), 'image/svg+xml').querySelector('[data-id="tl_a"]');
      return {
        fields: ['x', 'y', 'rotation', 'textOrient', 'textAlign', 'textVAlign'].map(k => [before[k], after[k]]),
        bad: ['textAlign', 'textVAlign'].map(k => bad[k]),
        exported: text ? { anchor: text.getAttribute('text-anchor'), tspans: text.querySelectorAll('tspan').length, transform: text.getAttribute('transform') } : null,
      };
    }, V);
    for (const [a, b] of restored.fields) assert.deepEqual(b, a);
    assert.deepEqual(restored.bad, [undefined, undefined]);
    assert.ok(restored.exported, 'SVG 출력에 글자');
    assert.equal(restored.exported.anchor, 'middle');
    assert.equal(restored.exported.tspans, 4);
    assert.match(restored.exported.transform || '', /rotate\(30/);

    // 4) 아무것도 안 고르고 바꾸면 새 글자 기본값(다음 T 글자부터)
    await page.evaluate(async v => { (await import('/js/state.js' + v)).state.update(s => { s.selectedIds = []; }); }, V);
    await pick('image-dock-halign', 'right');
    assert.match(await page.locator('#image-dock-halign').getAttribute('aria-label'), /오른쪽 — 새 글자 기본/);
    const defaults = await page.evaluate(async () => {
      const m = await import('/js/text-layout.js?v=1.8.0-1214-text-layout');
      return m.newTextLayoutFields();
    });
    assert.deepEqual(defaults, { textAlign: 'right' });
    await page.evaluate(() => localStorage.removeItem('5e.text.layoutDefaults'));

    // 5) 정렬 단축키는 그대로: 두 글자 골라 W → 정렬 칸이 일한다(실행 취소 한 칸 늘어남)
    await page.evaluate(async v => {
      const { state } = await import('/js/state.js' + v);
      state.update(s => {
        s.objects.push({ id: 'tl_b', type: 'text', x: 120, y: 90, fontSize: 5, text: 'B', rotation: 0, layerId: s.activeLayerId, order: s.objects.length, locked: false });
        s.selectedIds = ['tl_a', 'tl_b'];
      });
    }, V);
    const u0 = await page.evaluate(async v => (await import('/js/state.js' + v)).state.get().undoStack.length, V);
    await page.locator('#canvas').focus();
    await page.keyboard.press('KeyW');
    await page.waitForTimeout(100);
    const u1 = await page.evaluate(async v => (await import('/js/state.js' + v)).state.get().undoStack.length, V);
    assert.ok(u1 > u0, `W 정렬 단축키 동작 ${u0}→${u1}`);

    assert.deepEqual(errors, []);
    console.log(engine.name() + ': dock photo/arrange split, text align + vertical writing, save/restore/export passed');
  } finally { await browser.close(); }
}
(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) await scenario(engine, origin);
}))().catch(error => { console.error(error); process.exitCode = 1; });
