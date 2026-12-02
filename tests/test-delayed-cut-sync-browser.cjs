// 12-02 밤샘 검진 ① 지연 자르기 정리. 지연 자르기(⌘E)의 자를 선은 문서 내용이 아니다.
//  1) 내보내기(SVG·내용에 맞춤)·저장(serialize)에 들어가지 않는다.
//  2) 「자를 곳」 목록은 늘 문서의 지연 자르기 선과 같다 — 실행 취소·다시 실행·삭제·「모두 취소」·확정 뒤 되돌리기·파일 열기.
//  3) 다른 레이어가 활성이어도 자를 선의 본체(검은 선)는 화면에 보이지 않는다.
//  4) 숨긴 레이어·밑그림 잠금(imageSelectionLocked) 그림은 직선 자르기·지연 자르기로 자르지 않는다.
//  5) Tab(모양 바꾸기)·⌘↩(확정)은 덮은 창 안, 오른쪽 칸의 다른 단추에서는 가로채지 않는다.
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const EMPTY = '자를 곳을 상자·직선·곡선으로 여러 개 그려 두고, 확정을 누르면 한꺼번에 잘립니다';

async function open(engine, origin) {
  const browser = await playwright[engine].launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const rt = h.runtime(page);
  const mod = name => new URL(`${rt.moduleBase}${name}${rt.moduleQuery}`, origin).href;
  return { browser, page, errors, mod };
}
const run = (page, fn, arg) => page.evaluate(([src, arg]) => (new Function('arg', `return (${src})(arg)`))(arg), [fn.toString(), arg]);
const objects = (page, mod) => run(page, async m => (await import(m)).state.get().objects.map(o => ({ id: o.id, delayedCut: !!o.delayedCut, layerId: o.layerId })), mod('state.js'));
async function scene(page, mod, objs, extra = {}) {
  await run(page, async ([m, objs, extra]) => (await import(m)).state.update(s => {
    s.objects = objs; s.selectedIds = []; s.groups = []; s.artboard = { w: 100, h: 70 }; s.undoStack = []; s.redoStack = [];
    s.activeTool = 'V'; s.viewBox = { x: -10, y: -10, w: 110, h: 75 };
    s.layers = [1, 2, 3].map(id => ({ id, name: `레이어 ${id}`, visible: true })); s.activeLayerId = 1;
    Object.assign(s, extra);
  }), [mod('state.js'), objs, extra]);
}
async function screen(page, pts) {
  return page.evaluate(ps => { const m = document.querySelector('#canvas').getScreenCTM(); return ps.map(p => { const q = new DOMPoint(p.x, p.y).matrixTransform(m); return { x: q.x, y: q.y }; }); }, pts);
}
async function clickAt(page, pt) { const [s] = await screen(page, [pt]); await page.mouse.click(s.x, s.y); }
async function drag(page, a, b) {
  const [s, e] = await screen(page, [a, b]);
  await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(e.x, e.y, { steps: 8 }); await page.mouse.up();
}
const status = page => page.locator('#delayed-cut-action .delayed-cut-action-status').textContent();
const label = page => page.locator('#delayed-cut-action .delayed-cut-confirm-label').textContent();
const rect = (id, x, layerId = 1, more = {}) => ({ id, type: 'rect', x, y: 0, w: 20, h: 20, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, layerId, order: 0, ...more });
async function armDelayed(page, shape) {
  await page.locator('#canvas').focus();
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator(`#cut-mode-tabs [data-cut-mode=${shape}]`).click();
}
async function delayedLine(page, a, b) { await clickAt(page, a); await clickAt(page, b); }

for (const engine of ['chromium', 'webkit']) {
  test(`지연 자르기 선은 문서 밖이고 자를 곳 목록과 늘 맞는다 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        // 1) 내보내기·저장에서 빠진다.
        await scene(page, mod, [rect('r1', 0)]);
        const before = await run(page, async m => { const x = await import(m.exp), { state } = await import(m.st); return x.getContentBounds(state.get()); }, { exp: mod('svg-export.js'), st: mod('state.js') });
        await armDelayed(page, 'box');
        await drag(page, { x: 5, y: -8 }, { x: 15, y: 30 });
        const guide = (await objects(page, mod)).find(o => o.delayedCut);
        assert.ok(guide, '지연 자르기 선이 생겼다');
        const exported = await run(page, async m => {
          const x = await import(m.exp), io = await import(m.io), { state } = await import(m.st);
          const svg = x.buildExportSvg(state.get());
          return { ids: [...svg.querySelectorAll('[data-id]')].map(n => n.getAttribute('data-id')), bounds: x.getContentBounds(state.get()),
            saved: io.serialize(state.get()).pages.flatMap(p => p.objects).map(o => ({ id: o.id, delayedCut: !!o.delayedCut })) };
        }, { exp: mod('svg-export.js'), io: mod('project-io.js'), st: mod('state.js') });
        assert.ok(!exported.ids.includes(guide.id), `내보낸 SVG에 자를 선이 없다 ${JSON.stringify(exported.ids)}`);
        assert.deepEqual(exported.bounds, before, '내용에 맞춤 범위가 자를 선 때문에 늘지 않는다');
        assert.deepEqual(exported.saved, [{ id: 'r1', delayedCut: false }], '저장 파일에 자를 선이 없다');

        // 2) 실행 취소·다시 실행 → 목록이 따라간다.
        assert.equal(await status(page), '자를 곳 1개');
        await page.locator('#undo-btn').click();
        assert.equal((await objects(page, mod)).some(o => o.delayedCut), false);
        assert.equal(await status(page), EMPTY, '되돌리면 유령 「자를 곳 1개」가 남지 않는다');
        assert.equal(await page.locator('#delayed-cut-action .delayed-cut-confirm').isDisabled(), true);
        await page.locator('#redo-btn').click();
        assert.equal(await status(page), '자를 곳 1개', '다시 실행하면 자를 곳이 돌아온다');
        assert.equal(await label(page), '자르기 확정 (1)');

        // 확정 → 되돌리기: 되살아난 선은 다시 자를 곳이다(보이지 않는 고아 선이 아니다).
        await page.locator('#canvas').focus();
        await page.keyboard.press('ControlOrMeta+Enter');
        assert.equal((await objects(page, mod)).some(o => o.delayedCut), false, '확정하면 선이 사라진다');
        assert.equal(await status(page), EMPTY);
        await page.locator('#undo-btn').click();
        assert.equal(await status(page), '자를 곳 1개', '확정을 되돌리면 자를 곳이 돌아온다');
        assert.equal(await page.locator('#delayed-cut-action .delayed-cut-confirm').isEnabled(), true);

        // 「모두 취소」도 되돌릴 수 있는 한 단계다.
        const undoBefore = await run(page, async m => (await import(m)).state.get().undoStack.length, mod('state.js'));
        await page.locator('#delayed-cut-action .delayed-cut-cancel').click();
        assert.equal((await objects(page, mod)).some(o => o.delayedCut), false);
        assert.equal(await run(page, async m => (await import(m)).state.get().undoStack.length, mod('state.js')), undoBefore + 1, '모두 취소가 실행 취소 기록에 남는다');
        await page.locator('#undo-btn').click();
        assert.equal(await status(page), '자를 곳 1개', '모두 취소를 되돌리면 자를 곳이 그대로 돌아온다');

        // 선택 도구에서 선을 지우면 패널도 사라진다.
        await run(page, async m => (await import(m)).state.update(s => { s.activeTool = 'V'; s.selectedIds = s.objects.filter(o => o.delayedCut).map(o => o.id); }), mod('state.js'));
        await page.locator('#canvas').focus();
        await page.keyboard.press('Delete');
        assert.equal((await objects(page, mod)).some(o => o.delayedCut), false);
        assert.equal(await page.locator('#delayed-cut-action').isHidden(), true, '선을 지우면 「자르기 확정」 칸이 남지 않는다');

        // 옛 파일·자동 저장에 남은 자를 선은 열면 자를 곳으로 돌아온다.
        await run(page, async m => {
          const io = await import(m.io), { state } = await import(m.st);
          const data = io.serialize(state.get());
          data.pages[0].objects = [{ id: 'r9', type: 'rect', x: 0, y: 0, w: 20, h: 20, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, layerId: 1, order: 0 },
            { id: 'old-guide', type: 'line', p1: { x: 10, y: -8 }, p2: { x: 10, y: 30 }, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, delayedCut: true, layerId: 1, order: 1 }];
          io.applyLoaded(state, data);
        }, { io: mod('project-io.js'), st: mod('state.js') });
        assert.equal(await status(page), '자를 곳 1개', '연 파일의 자를 선도 자를 곳 목록에 들어간다');

        // 3) 다른 레이어가 활성이어도 자를 선 본체는 보이지 않는다.
        await run(page, async m => (await import(m)).state.update(s => { s.activeLayerId = 2; }), mod('state.js'));
        const opacities = await page.evaluate(() => [...document.querySelectorAll('#canvas [data-id="old-guide"][opacity]')].map(n => n.getAttribute('opacity')));
        assert.ok(opacities.length && opacities.every(v => v === '0'), `다른 레이어에서도 투명 ${JSON.stringify(opacities)}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`숨긴 레이어·밑그림 잠금 그림은 자르지 않는다 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        const objs = [rect('a', 0), rect('hidden', 0, 2),
          { id: 'ref', type: 'image', src: PNG1, x: 0, y: 30, w: 20, h: 20, rotation: 0, layerId: 1, order: 2, imageSelectionLocked: true }];
        const layers = [{ id: 1, name: '레이어 1', visible: true }, { id: 2, name: '레이어 2', visible: false }, { id: 3, name: '레이어 3', visible: true }];
        // 직선 자르기
        await scene(page, mod, objs, { layers });
        await page.locator('#canvas').focus(); await page.keyboard.press('e');
        await page.locator('#cut-mode-tabs [data-cut-mode=line]').click();
        await clickAt(page, { x: 10, y: -5 }); await clickAt(page, { x: 10, y: 55 });
        let ids = (await objects(page, mod)).map(o => o.id);
        assert.ok(!ids.includes('a'), '보이는 사각형은 잘렸다');
        assert.ok(ids.includes('hidden') && ids.includes('ref'), `숨긴 것·밑그림은 그대로 ${JSON.stringify(ids)}`);
        // 지연 자르기
        await scene(page, mod, objs, { layers });
        await armDelayed(page, 'line');
        await delayedLine(page, { x: 10, y: -5 }, { x: 10, y: 55 });
        await page.keyboard.press('ControlOrMeta+Enter');
        ids = (await objects(page, mod)).map(o => o.id);
        assert.ok(!ids.includes('a'), '보이는 사각형은 잘렸다(지연)');
        assert.ok(ids.includes('hidden') && ids.includes('ref'), `숨긴 것·밑그림은 그대로(지연) ${JSON.stringify(ids)}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`Tab·⌘↩는 덮은 창과 다른 칸 단추에서 가로채지 않는다 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await scene(page, mod, [rect('r1', 0)]);
        await armDelayed(page, 'line');
        await delayedLine(page, { x: 10, y: -5 }, { x: 10, y: 30 });
        const mode = () => page.locator('#cut-mode-tabs [data-cut-mode].is-active').getAttribute('data-cut-mode');
        // 캔버스에서는 Tab이 모양을 바꾼다.
        await page.locator('#canvas').focus();
        await page.keyboard.press('Tab');
        assert.equal(await mode(), 'freehand', '캔버스 초점에서는 Tab = 모양 바꾸기');
        // 덮은 창 안 단추: Tab은 초점을 옮기고 모양은 그대로, ⌘↩는 뒤의 자르기를 확정하지 않는다.
        await page.evaluate(() => {
          const o = document.createElement('div'); o.className = 'modal-overlay'; o.id = 'test-overlay';
          o.innerHTML = '<button id="m1">하나</button><button id="m2">둘</button>'; document.body.append(o);
        });
        await page.locator('#m1').focus();
        await page.keyboard.press('Tab');
        assert.equal(await mode(), 'freehand', '창 안 Tab은 모양을 바꾸지 않는다');
        // (WebKit은 Tab이 단추를 건너뛰므로 「다음 단추」 대신 「초점이 떠났다」로 본다.)
        assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'm1', '창 안 Tab은 초점을 옮긴다');
        await page.keyboard.press('ControlOrMeta+Enter');
        assert.equal((await objects(page, mod)).some(o => o.id === 'r1'), true, '창 뒤에서 자르기가 확정되지 않는다');
        await page.evaluate(() => document.getElementById('test-overlay').remove());
        // 오른쪽 칸의 다른 단추: Tab은 초점을 옮긴다.
        const focused = await page.evaluate(() => {
          const b = [...document.querySelectorAll('#panel-right button')].find(n => !n.closest('#cut-mode-tabs,#delayed-cut-action') && n.offsetParent && !n.disabled);
          if (!b) return null; b.dataset.testFocus = '1'; b.focus(); return document.activeElement === b;
        });
        assert.equal(focused, true, '오른쪽 칸에 초점을 둘 단추가 있다');
        await page.keyboard.press('Tab');
        assert.equal(await mode(), 'freehand', '오른쪽 칸 단추에서 Tab은 모양을 바꾸지 않는다');
        assert.equal(await page.evaluate(() => document.activeElement?.dataset?.testFocus), undefined, '초점이 다음으로 옮겨 간다');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
