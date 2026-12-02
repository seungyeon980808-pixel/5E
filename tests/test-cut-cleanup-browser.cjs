// 12-02 안정화 2차 ⑩ 자르기 정리(캔버스 5E_image).
//  A) 채운 사각형을 지연 자르기 두 선으로 4조각 → 안쪽 자른 자리에 테두리(stroke)가 없다. 다시 맞대 놓으면 흰 틈이 없다.
//     저장·열기·SVG 내보내기에도 자른 변 표시가 남는다(복사는 객체 JSON 그대로라 같이 간다).
//  B) 꺾은선 모양: 상자 → 직선 → 꺾은선 → 자유곡선(Tab·오른쪽 탭 4칸). 누를 때마다 꼭짓점, ↩·두 번 누르기로 끝,
//     ⌫ 마지막 점 빼기, 첫 점을 다시 누르면 안쪽 떼어 내기. 지연 자르기도 같은 모양이고 꼭짓점 손잡이로 고친다.
//  C) 지연 자르기 선의 끝 손잡이 = 그 끝만 옮긴다(반대 끝 고정). 가운데를 끌면 통째로. 상자 모서리는 반대 모서리 고정.
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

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
const getObjects = (page, mod) => run(page, async m => JSON.parse(JSON.stringify((await import(m)).state.get().objects)), mod('state.js'));
async function scene(page, mod, objs, extra = {}) {
  await run(page, async ([m, objs, extra]) => (await import(m)).state.update(s => {
    s.objects = objs; s.selectedIds = []; s.groups = []; s.artboard = { w: 100, h: 70 }; s.undoStack = []; s.redoStack = [];
    s.activeTool = 'V'; s.viewBox = { x: -10, y: -10, w: 110, h: 75 };
    s.layers = [{ id: 1, name: '레이어 1', visible: true }]; s.activeLayerId = 1;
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
async function armDelayed(page, shape) {
  await page.locator('#canvas').focus();
  await page.keyboard.press('ControlOrMeta+e');
  await page.locator(`#cut-mode-tabs [data-cut-mode=${shape}]`).click();
}
const filledRect = { id: 'r1', type: 'rect', x: 0, y: 0, w: 40, h: 40, rotation: 0, strokeLevel: 0, strokeWidth: 0.8, fillLevel: 40, layerId: 1, order: 0 };

// 자른 조각의 그려진 모습: 테두리 경로가 지나가는 선분들(월드 좌표).
const strokedSegments = page => page.evaluate(() => {
  const out = [];
  for (const g of document.querySelectorAll('#canvas [data-id^="obj_"]')) {
    for (const el of g.querySelectorAll('[data-cut-border], polygon[stroke]:not([stroke="none"])')) {
      if (el.tagName === 'polygon') {
        const p = el.getAttribute('points').trim().split(/\s+/).map(s => s.split(',').map(Number));
        p.forEach((a, i) => out.push([a, p[(i + 1) % p.length]]));
        continue;
      }
      const parts = el.getAttribute('d').match(/[ML][^ML]+/g) || [];
      let prev = null;
      for (const part of parts) { const xy = part.slice(1).trim().split(/[\s,]+/).map(Number); if (part[0] === 'L' && prev) out.push([prev, xy]); prev = xy; }
    }
  }
  return out;
});

for (const engine of ['chromium', 'webkit']) {
  test(`A) 채운 사각형을 지연 자르기 두 선으로 4조각 — 안쪽 자른 자리에 테두리가 없다 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await scene(page, mod, [filledRect]);
        await armDelayed(page, 'line');
        await clickAt(page, { x: 20, y: -6 }); await clickAt(page, { x: 20, y: 46 });
        await clickAt(page, { x: -6, y: 20 }); await clickAt(page, { x: 46, y: 20 });
        await page.keyboard.press('ControlOrMeta+Enter');
        const pieces = (await getObjects(page, mod)).filter(o => !o.delayedCut);
        assert.equal(pieces.length, 4, '4조각');
        const segs = await strokedSegments(page);
        assert.ok(segs.length >= 8, `바깥 테두리는 그대로 그어진다 ${segs.length}`);
        const inner = segs.filter(([a, b]) => (Math.abs(a[0] - 20) < 1e-6 && Math.abs(b[0] - 20) < 1e-6) || (Math.abs(a[1] - 20) < 1e-6 && Math.abs(b[1] - 20) < 1e-6));
        assert.deepEqual(inner, [], '안쪽 자른 자리(x=20, y=20)에는 테두리가 없다');

        // 맞닿은 자리에 흰 틈이 없다: 자른 선 위 화소가 채움 색과 같다.
        await run(page, async m => (await import(m)).state.update(s => { s.selectedIds = []; s.activeTool = 'V'; }), mod('state.js'));
        const [c] = await screen(page, [{ x: 20, y: 10 }]);
        const [f] = await screen(page, [{ x: 10, y: 10 }]);
        const shot = await page.screenshot({ clip: { x: Math.round(c.x) - 3, y: Math.round(c.y) - 1, width: 7, height: 2 } });
        const ref = await page.screenshot({ clip: { x: Math.round(f.x) - 3, y: Math.round(f.y) - 1, width: 7, height: 2 } });
        const { PNG } = require('pngjs');
        const lum = buf => { const p = PNG.sync.read(buf); let max = 0; for (let i = 0; i < p.data.length; i += 4) max = Math.max(max, (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3); return max; };
        assert.ok(lum(shot) <= lum(ref) + 6, `자른 자리가 채움보다 밝지 않다(흰 틈 없음) ${lum(shot)} vs ${lum(ref)}`);

        // 저장·열기 뒤에도 자른 변 표시가 남는다.
        const reopened = await run(page, async m => {
          const io = await import(m.io), { state } = await import(m.st);
          const data = JSON.parse(JSON.stringify(io.serialize(state.get())));
          io.applyLoaded(state, data);
          return state.get().objects.map(o => o.cutEdges || null);
        }, { io: mod('project-io.js'), st: mod('state.js') });
        assert.ok(reopened.every(e => Array.isArray(e) && e.length === 2), `열어도 자른 변 표시 ${JSON.stringify(reopened)}`);
        // 내보내기 SVG도 같은 규칙.
        const exported = await run(page, async m => {
          const x = await import(m.exp), { state } = await import(m.st);
          const svg = x.buildExportSvg(state.get());
          return { borders: svg.querySelectorAll('[data-cut-border]').length, strokedPolys: [...svg.querySelectorAll('polygon')].filter(p => p.getAttribute('stroke') && p.getAttribute('stroke') !== 'none').length };
        }, { exp: mod('svg-export.js'), st: mod('state.js') });
        assert.equal(exported.borders, 4); assert.equal(exported.strokedPolys, 0, '내보낸 SVG에도 테두리 붙은 다각형이 없다');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}

for (const engine of ['chromium', 'webkit']) {
  test(`C) 지연 자르기 선의 끝 손잡이는 그 끝만 옮긴다 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await scene(page, mod, [filledRect]);
        await armDelayed(page, 'line');
        await clickAt(page, { x: 20, y: -6 }); await clickAt(page, { x: 20, y: 46 });
        const guide = () => getObjects(page, mod).then(list => list.find(o => o.delayedCut));
        // 끝 손잡이(아래 끝)를 오른쪽으로 → 위 끝은 그대로(돌리기·늘이기)
        const g0 = await guide();
        await drag(page, g0.p2, { x: 34, y: 50 });
        let g = await guide();
        assert.deepEqual(g.p1, g0.p1, `반대 끝은 제자리 ${JSON.stringify(g.p1)}`);
        assert.ok(Math.abs(g.p2.x - 34) < 0.6 && Math.abs(g.p2.y - 50) < 0.6, `끈 끝만 옮겨졌다 ${JSON.stringify(g.p2)}`);
        // 가운데를 끌면 통째로 옮겨진다
        const mid = { x: (g.p1.x + g.p2.x) / 2, y: (g.p1.y + g.p2.y) / 2 };
        await drag(page, mid, { x: mid.x - 5, y: mid.y });
        const g2 = await guide();
        assert.ok(Math.abs(g2.p1.x - (g.p1.x - 5)) < 0.6 && Math.abs(g2.p2.x - (g.p2.x - 5)) < 0.6, `통째 이동 ${JSON.stringify([g2.p1, g2.p2])}`);
        // 위 끝 손잡이도 그 끝만
        await drag(page, g2.p1, { x: g2.p1.x, y: g2.p1.y - 3 });
        const g3 = await guide();
        assert.ok(Math.abs(g3.p2.x - g2.p2.x) < 1e-6 && Math.abs(g3.p2.y - g2.p2.y) < 1e-6, '아래 끝은 그대로');

        // 상자: 모서리 손잡이는 반대 모서리를 고정하고 늘인다
        await scene(page, mod, [filledRect]);
        await armDelayed(page, 'box');
        await drag(page, { x: 5, y: 5 }, { x: 15, y: 15 });
        await drag(page, { x: 15, y: 15 }, { x: 25, y: 22 });
        const box = await guide();
        const xs = box.points.map(p => p.x), ys = box.points.map(p => p.y);
        assert.ok(Math.abs(Math.min(...xs) - 5) < 0.6 && Math.abs(Math.min(...ys) - 5) < 0.6, `반대 모서리 고정 ${JSON.stringify(box.points)}`);
        assert.ok(Math.abs(Math.max(...xs) - 25) < 0.6 && Math.abs(Math.max(...ys) - 22) < 0.6, `끈 모서리만 늘어났다 ${JSON.stringify(box.points)}`);
        assert.equal(box.points.length, 5, '상자 모양 그대로');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}

const bboxOf = pts => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
for (const engine of ['chromium', 'webkit']) {
  test(`B) 자르기·지연 자르기의 꺾은선 모양 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await scene(page, mod, [filledRect]);
        await page.locator('#canvas').focus(); await page.keyboard.press('e');
        const tabs = await page.locator('#cut-mode-tabs [data-cut-mode]').evaluateAll(bs => bs.map(b => [b.dataset.cutMode, b.textContent]));
        assert.deepEqual(tabs, [['box', '상자'], ['line', '직선'], ['polyline', '꺾은선'], ['freehand', '자유곡선']], '모양 탭 4칸');
        const activeTab = () => page.locator('#cut-mode-tabs [data-cut-mode].is-active').getAttribute('data-cut-mode');
        for (let i = 0; i < 4 && await activeTab() !== 'box'; i++) { await page.locator('#canvas').focus(); await page.keyboard.press('Tab'); }
        const order = [];
        for (let i = 0; i < 4; i++) { order.push(await activeTab()); await page.locator('#canvas').focus(); await page.keyboard.press('Tab'); }
        assert.deepEqual(order, ['box', 'line', 'polyline', 'freehand'], 'Tab 순서');
        assert.equal(await activeTab(), 'box', '한 바퀴 돌아 상자');

        // 열린 꺾은선: ⌫로 마지막 점을 빼고 ↩로 끝 → 그 선을 따라 둘로
        await page.locator('#cut-mode-tabs [data-cut-mode=polyline]').click();
        await clickAt(page, { x: 20, y: -6 }); await clickAt(page, { x: 20, y: 20 }); await clickAt(page, { x: 30, y: 50 });
        await page.keyboard.press('Backspace');
        assert.equal((await getObjects(page, mod)).length, 1, '⌫는 고른 것을 지우지 않는다');
        await clickAt(page, { x: 46, y: 20 });
        await page.keyboard.press('Enter');
        let objs = await getObjects(page, mod);
        assert.equal(objs.length, 2, `꺾은선을 따라 두 조각 ${JSON.stringify(objs.map(o => o.points))}`);
        assert.ok(objs.every(o => o.cutEdges?.length === 2), '자른 변(꺾인 두 변) 표시');
        const small = objs.map(o => bboxOf(o.points)).find(b => b.x0 > 19);
        assert.ok(small && Math.abs(small.y1 - 20) < 0.6, `↩ 전에 뺀 점(30,50)은 쓰지 않았다 ${JSON.stringify(objs.map(o => bboxOf(o.points)))}`);

        // 두 번 누르기로 끝
        await scene(page, mod, [filledRect], { activeTool: 'CROP' });
        await clickAt(page, { x: 20, y: -6 }); await clickAt(page, { x: 20, y: 20 });
        const [d] = await screen(page, [{ x: 46, y: 20 }]);
        await page.mouse.dblclick(d.x, d.y);
        assert.equal((await getObjects(page, mod)).length, 2, '두 번 누르기로 끝내고 자른다');

        // 닫힌 꺾은선: 첫 점을 다시 누르면 안쪽을 떼어 낸다(떼어 낸 조각이 골라진다)
        await scene(page, mod, [filledRect], { activeTool: 'CROP' });
        for (const q of [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }, { x: 10, y: 10 }]) await clickAt(page, q);
        objs = await getObjects(page, mod);
        assert.ok(objs.length > 2, `안쪽과 바깥 조각들 ${objs.length}`);
        const sel = await run(page, async m => (await import(m)).state.get().selectedIds, mod('state.js'));
        assert.equal(sel.length, 1, '떼어 낸 안쪽 조각 하나가 골라진다');
        const inner = bboxOf(objs.find(o => o.id === sel[0]).points);
        for (const [k, v] of Object.entries({ x0: 10, y0: 10, x1: 30, y1: 30 })) assert.ok(Math.abs(inner[k] - v) < 0.6, `안쪽 조각 ${JSON.stringify(inner)}`);
        assert.equal(objs.find(o => o.id === sel[0]).cutEdges.length, 4);

        // 지연 자르기 꺾은선: 열린 선은 꼭짓점 손잡이로 그 점만, 닫힌 선은 확정하면 안쪽을 떼어 낸다
        await scene(page, mod, [filledRect]);
        await armDelayed(page, 'polyline');
        await clickAt(page, { x: 20, y: -6 }); await clickAt(page, { x: 20, y: 20 });
        const [e1] = await screen(page, [{ x: 46, y: 20 }]);
        await page.mouse.dblclick(e1.x, e1.y);
        let guide = (await getObjects(page, mod)).find(o => o.delayedCut);
        assert.ok(guide && guide.type === 'polyline' && guide.points.length === 3 && !guide.closed, `열린 꺾은선 자를 선 ${JSON.stringify(guide)}`);
        const before = guide.points;
        await drag(page, before[1], { x: 26, y: 24 });
        guide = (await getObjects(page, mod)).find(o => o.delayedCut);
        assert.deepEqual([guide.points[0], guide.points[2]], [before[0], before[2]], '다른 꼭짓점은 제자리');
        assert.ok(Math.abs(guide.points[1].x - 26) < 0.6 && Math.abs(guide.points[1].y - 24) < 0.6, `끈 꼭짓점만 ${JSON.stringify(guide.points)}`);
        await run(page, async m => (await import(m)).state.update(s => { s.objects = s.objects.filter(o => !o.delayedCut); s.selectedIds = []; }), mod('state.js'));
        for (const q of [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }, { x: 10, y: 10 }]) await clickAt(page, q);
        guide = (await getObjects(page, mod)).find(o => o.delayedCut);
        assert.ok(guide && guide.closed === true && guide.points.length === 4, `닫힌 꺾은선 자를 선 ${JSON.stringify(guide)}`);
        assert.equal(await page.locator('#delayed-cut-action .delayed-cut-confirm-label').textContent(), '자르기 확정 (1)');
        await page.keyboard.press('ControlOrMeta+Enter');
        objs = await getObjects(page, mod);
        assert.ok(objs.length > 2 && !objs.some(o => o.delayedCut), '확정하면 안쪽을 떼어 낸다');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
