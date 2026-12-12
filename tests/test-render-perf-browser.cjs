// 12-02 안정화 2차 ⑥ 그리기 속도. 빨라지게 고친 곳이 보이는 결과를 바꾸지 않는지 본다(시간 측정은 검사출력의 전후 측정표).
//  1) 확대경을 숨기면 <use href="#scene">(장면 거울)를 떼고, 다시 보이면 붙인다. 보이는 동안 장면을 다시 그려도 거울은 그대로 붙어 있다.
//  2) 라벨 도구를 한 번 쓰고 선택 도구로 돌아온 뒤의 장면 사진이 쓰기 전과 한 픽셀도 다르지 않다.
//  3) 글자를 많이 고른 채 그려도 글자마다 getBBox를 한 번만 읽고, 선택 테두리 위치는 직접 잰 값과 같다.
//  4) 빈 갱신 한 번이 body 관찰자에게 남기는 캔버스 기록은 몇 개뿐이고(장면은 한 번에 갈아 끼움),
//     도구 단추·자르기 칸·클립보드 단추에 같은 값을 다시 쓴 기록은 없다. 장면 사진은 그대로다.
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const run = (page, fn, arg) => page.evaluate(([src, arg]) => (new Function('arg', `return (${src})(arg)`))(arg), [fn.toString(), arg]);

async function open(engine, origin) {
  const browser = await playwright[engine].launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const rt = h.runtime(page);
  const mod = name => new URL(`${rt.moduleBase}${name}${rt.moduleQuery}`, origin).href;
  return { browser, page, errors, mod };
}

async function seed(page, mod, texts) {
  // 처음 열 때의 화면 맞춤이 끝난 뒤에 배율을 정해야 앞뒤 사진이 같은 배율이다.
  await page.waitForTimeout(1200);
  await run(page, async ([m, vp, texts]) => {
    const { state } = await import(m);
    state.update(s => {
      s.objects = []; s.groups = []; s.selectedIds = []; s.activeTool = 'V';
      for (let i = 0; i < 60; i++) {
        const x = -42 + (i % 12) * 7, y = -28 + Math.floor(i / 12) * 9, id = 'o' + i;
        s.objects.push(i < texts ? { id, type: 'text', x, y, text: '가나' + i, fontSize: 2.5, layerId: 1 }
          : i % 3 ? { id, type: 'rect', x, y, w: 3, h: 2.5, strokeWidth: 0.3, layerId: 1 }
            : { id, type: 'labeler', p1: { x, y }, p2: { x: x + 3, y: y - 2 }, text: '라벨' + i, labelType: 'label', labelSize: 3, strokeWidth: 0.2, layerId: 1 });
      }
    });
    const v = await import(vp); v.fitArtboard(state); v.setZoomPercent(state, 90);
  }, [mod('state.js'), mod('viewport.js'), texts]);
  await page.waitForTimeout(300);
}
const setTool = (page, mod, tool) => run(page, async ([m, tool]) => (await import(m)).setActiveTool(tool), [mod('tools.js'), tool]);
const lens = page => page.evaluate(() => { const l = document.getElementById('labeler-magnifier'); return l ? { hidden: l.hidden, href: l.querySelector('use')?.getAttribute('href') ?? null } : null; });

for (const engine of ['chromium', 'webkit']) {
  test(`${engine}: 이동·확대 때 객체는 유지하고 클릭 범위와 편집 표시는 전체 그리기와 일치한다`, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod, 20);
        const result = await run(page, async ([m, vp]) => {
          const { state } = await import(m);
          const v = await import(vp);
          v.setCanvasLockMode('free', state);
          state.update(s => {
            s.grid.visible = true;
            s.artboardDisplay = 'checkerboard';
            s.guides = [{ id: 'ruler', axis: 'x', position: 7 }];
            s.objects.push({ id:'line', type:'line', p1:{x:-20, y:18}, p2:{x:20, y:18}, strokeWidth:.2, layerId:1 },
              { id:'outside', type:'image', x:22, y:14, w:14, h:8, blockedSrc:true, src:'', layerId:1 });
            s.selectedIds = ['o22'];
            // 세로가 배율을 결정하도록 캔버스와 다른 종횡비를 쓴다.
            s.viewBox.h *= 1.3;
          });
          const svg = document.getElementById('canvas'), scene = document.getElementById('scene');
          const body = () => [...scene.querySelectorAll(':scope > [data-id]:not([data-ui])')];
          const original = body(), grid = scene.querySelector('#grid-layer');
          const start = { ...state.get().viewBox }, r = svg.getBoundingClientRect();
          const wheel = (deltaY, flags) => svg.dispatchEvent(new WheelEvent('wheel', {
            deltaY, ...flags, clientX:r.left+r.width/2, clientY:r.top+r.height/2, bubbles:true, cancelable:true,
          }));
          wheel(24, {}); wheel(16, { shiftKey:true }); wheel(-75, { ctrlKey:true });
          const end = state.get().viewBox, scale = svg.getScreenCTM().a;
          const current = body();
          const kept = original.length === current.length && original.every((node, i) => current[i] === node);
          const width = node => +node.getAttribute('width') * scale;
          const checker = width(scene.querySelector('#artboard-display-checker'));
          const handle = width(scene.querySelector('#handles rect[fill="#ffffff"]'));
          const hits = [...scene.querySelectorAll('[data-ui="hit-twin"], [data-ui="hit-twin"] [pointer-events="stroke"]')];
          const hitError = Math.max(...hits.map(node => Math.abs(+node.getAttribute('stroke-width') * scale - 12)));
          const live = scene.innerHTML;
          const probe = v.worldToScreen(svg, end, 0, 18);
          const hit = dy => document.elementFromPoint(probe.x, probe.y + dy)?.dataset.id === 'line';
          const flags = { moved: start.x !== end.x && start.y !== end.y, zoomed: start.w !== end.w,
            kept, grid: grid.isConnected, count: original.length, checker, handle, hitError, inside:hit(5), outside:hit(7),
            blocked: !!scene.querySelector('[data-ui="blocked-image"]'), guide: !!scene.querySelector('[data-guide-id]') };
          state.update(() => {});
          flags.same = live === scene.innerHTML;
          // 동일 배열·객체를 직접 고치는 편집도 일반 갱신에서 반영한다.
          state.update(s => { s.objects[1].text = '바뀐 글자'; s.grid.visible = false; s.selectedIds = ['o1']; });
          v.zoomByStep(state, 1);
          const text = scene.querySelector('[data-id="o1"]');
          const frame = scene.querySelector('[data-selection-frame="single"]');
          flags.edited = text.textContent.includes('바뀐') && !scene.querySelector('#grid-layer');
          const box = text.getBBox();
          flags.aligned = ['x','y','width','height'].every(k => Math.abs(+frame.getAttribute(k) - box[k]) < .01);
          // 장면이 외부에서 비워지면 다음 이동 때 온전하게 복구한다.
          scene.replaceChildren();
          v.centerView(state);
          flags.rebuilt = body().length === original.length && !!scene.querySelector('[data-id="line"]');
          return flags;
        }, [mod('state.js'), mod('viewport.js')]);
        assert.ok(result.count >= 61);
        for (const key of ['kept','moved','zoomed','grid','inside','blocked','guide','same','edited','aligned','rebuilt']) {
          assert.ok(result[key], `${key} · ${JSON.stringify(result)}`);
        }
        assert.equal(result.outside, false);
        assert.ok(Math.abs(result.checker-16) < .01 && Math.abs(result.handle-8) < .01 && result.hitError < .01,
          `화면 배율을 적용한 칸·손잡이·클릭 폭 · ${JSON.stringify(result)}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`${engine}: 숨긴 확대경은 장면 거울을 떼고, 다시 보일 때 붙인다`, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod, 20);
        await page.mouse.move(5, 895);
        const canvas = page.locator('#canvas');
        // 떠 있는 도구 줄은 장면 밖의 별도 요소다. 사진을 찍는 동안만 감춰 가려진 그림까지 비교한다.
        const scene = () => canvas.screenshot({ style: '#image-dock { visibility: hidden !important; }' });
        const before = await scene();
        await setTool(page, mod, 'LABELER');
        for (let i = 0; i < 6; i++) { await page.mouse.move(600 + i * 7, 420 + i * 4); await page.waitForTimeout(30); }
        await page.waitForFunction(() => { const l = document.getElementById('labeler-magnifier'); return l && !l.hidden; });
        assert.deepEqual(await lens(page), { hidden: false, href: '#scene' }, '보이는 확대경은 장면 거울을 비춘다');
        // 보이는 동안 장면을 다시 그려도 거울은 다 그린 뒤 다시 붙어 있다.
        await run(page, async m => (await import(m)).state.update(() => {}), mod('state.js'));
        assert.deepEqual(await lens(page), { hidden: false, href: '#scene' }, '다시 그린 뒤에도 거울이 붙어 있다');
        await setTool(page, mod, 'V');
        await page.mouse.move(5, 895); await page.waitForTimeout(100);
        assert.deepEqual(await lens(page), { hidden: true, href: null }, '숨긴 확대경은 장면 거울을 떼어 둔다');
        await run(page, async m => (await import(m)).state.update(() => {}), mod('state.js'));
        assert.equal((await lens(page)).href, null, '숨긴 동안 다시 그려도 거울을 다시 붙이지 않는다');
        assert.ok((await scene()).equals(before), '라벨 도구를 쓰고 돌아온 장면이 쓰기 전과 같다');
        await setTool(page, mod, 'LABELER');
        for (let i = 0; i < 6; i++) { await page.mouse.move(640 + i * 7, 440 + i * 4); await page.waitForTimeout(30); }
        await page.waitForFunction(() => { const l = document.getElementById('labeler-magnifier'); return l && !l.hidden; });
        assert.equal((await lens(page)).href, '#scene', '다시 보이면 거울을 다시 붙인다');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`${engine}: 글자를 많이 고른 채 그려도 getBBox는 글자마다 한 번, 테두리 위치는 그대로`, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod, 40);
        const result = await run(page, async m => {
          const { state } = await import(m);
          state.update(s => { s.selectedIds = s.objects.filter(o => o.type === 'text').map(o => o.id); });
          const original = SVGGraphicsElement.prototype.getBBox; let calls = 0;
          SVGGraphicsElement.prototype.getBBox = function (...a) { calls++; return original.apply(this, a); };
          try { state.update(s => { s.objects[0].x += 0.5; }); } finally { SVGGraphicsElement.prototype.getBBox = original; }
          const scene = document.getElementById('scene');
          // 고른 글자의 점선 테두리(rect)가 직접 잰 글자 bbox와 같은 자리에 있는지 본다.
          const frames = [...scene.querySelectorAll('rect[stroke-dasharray]')].map(r => ['x', 'y', 'width', 'height'].map(k => +r.getAttribute(k)).join(','));
          let missing = 0;
          for (const o of state.get().objects.filter(o => o.type === 'text')) {
            const b = scene.querySelector(`[data-id="${o.id}"]`).getBBox();
            if (!frames.includes([b.x, b.y, b.width, b.height].join(','))) missing++;
          }
          return { calls, missing, texts: state.get().objects.filter(o => o.type === 'text').length };
        }, mod('state.js'));
        assert.equal(result.missing, 0, '모든 고른 글자에 직접 잰 bbox와 같은 테두리가 있다');
        assert.ok(result.calls <= result.texts, `getBBox ${result.calls}번(글자 ${result.texts}개) — 글자마다 한 번만`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`${engine}: 빈 갱신은 캔버스 기록 몇 개만 남기고, 같은 값을 다시 쓰지 않는다`, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod, 20);
        await page.mouse.move(5, 895);
        const canvas = page.locator('#canvas');
        const before = await canvas.screenshot();
        const counts = await run(page, async m => {
          const { state } = await import(m);
          const scene = document.getElementById('scene'), nodes = scene.childNodes.length;
          let canvasRecords = 0; const sameValue = [];
          const watched = '#delayed-cut-action, #cut-mode-tabs, #canvas-erase-options, [id^="tool-"][id$="-merged"], [id^="chooser-"], [data-clip-hbtn]';
          const observer = new MutationObserver(records => {
            for (const r of records) {
              const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
              if (el?.closest('svg#canvas')) canvasRecords++;
              else if (el?.closest(watched)) sameValue.push(`${r.type}:${el.id || el.className}:${r.attributeName || ''}`);
            }
          });
          observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
          for (let i = 0; i < 5; i++) { state.update(() => {}); await new Promise(r => requestAnimationFrame(r)); }
          await new Promise(r => setTimeout(r, 50));
          observer.disconnect();
          return { perUpdate: canvasRecords / 5, nodes, sameValue: [...new Set(sameValue)] };
        }, mod('state.js'));
        assert.ok(counts.nodes > 50, `장면 노드가 충분하다(${counts.nodes})`);
        assert.ok(counts.perUpdate <= 5, `빈 갱신 한 번의 캔버스 기록 ${counts.perUpdate}개(장면 노드 ${counts.nodes}개)`);
        assert.deepEqual(counts.sameValue, [], '도구 단추·자르기 칸·클립보드 단추에 같은 값을 다시 쓰지 않는다');
        assert.ok((await canvas.screenshot()).equals(before), '빈 갱신 뒤 장면 사진이 같다');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`${engine}: 배율 글자는 다음 프레임에 맞고, 같은 배율이면 다시 쓰지 않는다`, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod, 10);
        const result = await run(page, async ([m, vp]) => {
          const { state } = await import(m); const v = await import(vp);
          const readout = document.getElementById('zoom-readout');
          const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          let writes = 0;
          const observer = new MutationObserver(records => { writes += records.length; });
          observer.observe(readout, { childList: true, characterData: true, subtree: true });
          for (let i = 0; i < 3; i++) { state.update(() => {}); await frame(); }
          const idleWrites = writes;
          const svg = document.getElementById('canvas'), r = svg.getBoundingClientRect();
          for (let i = 0; i < 3; i++) svg.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, ctrlKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
          await frame();
          observer.disconnect();
          return { idleWrites, shown: readout.textContent, expected: `${v.zoomPercent(state)}%`, zoomWrites: writes - idleWrites };
        }, [mod('state.js'), mod('viewport.js')]);
        assert.equal(result.idleWrites, 0, '배율이 그대로인 갱신은 배율 글자를 다시 쓰지 않는다');
        assert.equal(result.shown, result.expected, '확대한 다음 프레임의 배율 글자가 실제 배율과 같다');
        assert.ok(result.zoomWrites >= 1 && result.zoomWrites <= 2, `휠 세 번은 한 프레임에 한 번만 쓴다(${result.zoomWrites})`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
