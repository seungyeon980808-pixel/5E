// 12-09 야간: 끄는 동안 정렬 안내선 대상(다른 물체 상자)을 끌기 한 번에 한 번만 재도록 바꾼 뒤에도
// 왼쪽 모서리가 가까우면 붙고(안내선 보임), 놓으면 안내선이 사라지는지 본다. 다른 물체가 많아도 같다.
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const v = '?v=1.7.0-four-session-integration';
(async () => {
  for (const name of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[name].launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => { localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); });
      await page.goto(process.env.PREVIEW_URL || 'http://127.0.0.1:62759/', { waitUntil: 'networkidle' });
      await page.evaluate(async (v) => {
        const { state } = await import('/js/state.js' + v);
        const rect = (id, x, y) => ({ id, type: 'rect', x, y, w: 20, h: 20, rotation: 0, strokeLevel: 0, strokeWidth: 0.8, fillLevel: 40, layerId: state.get().activeLayerId ?? 1, order: 0 });
        state.update(s => {
          s.objects = [rect('target', -60, -10), rect('mover', -20, -10)];
          for (let i = 0; i < 60; i++) s.objects.push(rect('far' + i, -400 - (i % 10) * 30, 300 + Math.floor(i / 10) * 30));
          s.groups = []; s.selectedIds = ['mover']; s.autoSnap = true;
        });
      }, v);
      await page.waitForTimeout(300);
      const box = id => page.evaluate(id => { const r = document.querySelector(`#canvas [data-id="${id}"]`).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, id);
      const t = await box('target'), m = await box('mover');
      if (process.env.DEBUG_SMART) console.log(name, 'hit', await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.closest('[data-id]')?.getAttribute('data-id') || e.tagName + '#' + e.id + '.' + e.className); }, [m.x + m.w / 2, m.y + m.h / 2]));
      const pxPerMm = t.w / 20;
      // mover의 왼쪽 모서리(x=-20)를 target 오른쪽 모서리(x=-40)에서 약 1mm 오른쪽(x=-39)까지 끈다(붙는 거리 안).
      const sx = m.x + m.w / 2, sy = m.y + m.h / 2;
      const ex = sx - (-20 - -39) * pxPerMm, ey = sy;
      await page.mouse.move(sx, sy); await page.mouse.down();
      for (let i = 1; i <= 12; i++) { await page.mouse.move(sx + (ex - sx) * i / 12, sy + (ey - sy) * i / 12); await page.waitForTimeout(16); }
      const guidesWhileDragging = await page.evaluate(() => document.querySelectorAll('#smart-guides *').length);
      if (process.env.DEBUG_SMART) console.log(name, JSON.stringify({ t, m, pxPerMm, guidesWhileDragging, mid: await page.evaluate(async (v) => { const { state } = await import('/js/state.js' + v); return state.get().objects.find(o => o.id === 'mover'); }, v) }));
      await page.mouse.up(); await page.waitForTimeout(200);
      const moved = await page.evaluate(async (v) => { const { state } = await import('/js/state.js' + v); return state.get().objects.find(o => o.id === 'mover'); }, v);
      const guidesAfter = await page.evaluate(() => document.querySelectorAll('#smart-guides *').length);
      assert.ok(guidesWhileDragging > 0, `${name}: 끄는 동안 정렬 안내선이 보인다`);
      assert.ok(Math.abs(moved.x - -40) < 0.01, `${name}: target 오른쪽 모서리에 붙는다 (x=${moved.x})`);
      assert.ok(Math.abs(moved.y - -10) < 0.01, `${name}: 세로는 그대로 (y=${moved.y})`);
      assert.equal(guidesAfter, 0, `${name}: 놓으면 안내선이 사라진다`);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS smart guide drag ${name}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
