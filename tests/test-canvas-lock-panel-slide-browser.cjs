// 12-03: 캔버스 보기 잠금(기준 좌표 고정·현재 위치 고정)에서 패널을 접고 펴면
//  1) 도화지(기준점)가 새 캔버스 가운데로 한 번에 튀지 않고 translate 애니메이션으로 미끄러지고
//  2) 그 뒤 확대·축소해도 기준점이 옛 가운데로 되돌아가지 않아야 한다(잠근 화면 자리를 픽셀로 두던 버그).
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const previewUrl = process.env.PREVIEW_URL || 'http://127.0.0.1:8841/index.html';
const tolerance = 0.75;

async function dismissWelcome(page) {
  await page.keyboard.press('Escape').catch(() => {});
  const skip = page.getByRole('button', { name: '건너뛰기', exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

const measure = page => page.evaluate(() => {
  const svg = document.querySelector('#canvas'), r = svg.getBoundingClientRect(), m = svg.getScreenCTM();
  return { originX: m.e, originY: m.f, scale: m.a, midX: r.left + r.width / 2, midY: r.top + r.height / 2 };
});

async function assertCentered(page, label) {
  await page.waitForFunction(t => {
    const svg = document.querySelector('#canvas'), r = svg.getBoundingClientRect(), m = svg.getScreenCTM();
    return getComputedStyle(svg).translate === 'none'
      && Math.abs(m.e - (r.left + r.width / 2)) < t && Math.abs(m.f - (r.top + r.height / 2)) < t;
  }, tolerance, { timeout: 3000 }).catch(() => {});
  const v = await measure(page);
  assert.ok(Math.abs(v.originX - v.midX) < tolerance, `${label}: 기준점 x ${v.originX} vs 가운데 ${v.midX}`);
  assert.ok(Math.abs(v.originY - v.midY) < tolerance, `${label}: 기준점 y ${v.originY} vs 가운데 ${v.midY}`);
  return v;
}

async function zoom(page, deltaY) {
  const box = await page.locator('#canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, deltaY);
  await page.keyboard.up('Control');
  await page.waitForTimeout(120);
}

// 패널 단추를 누르고 그 뒤 몇 틀 동안 캔버스 translate를 모은다 — 중간 값이 있으면 미끄러진 것.
async function toggleAndWatch(page, action) {
  await page.evaluate(() => {
    const svg = document.querySelector('#canvas');
    window.__slide = [];
    const t0 = performance.now();
    const tick = () => {
      if (performance.now() - t0 > 450) return;
      window.__slide.push(getComputedStyle(svg).translate);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await action();
  await page.waitForTimeout(500);
  return page.evaluate(() => window.__slide.filter(v => v !== 'none'));
}

async function setLockMode(page, mode) {
  await page.click('#center-view-btn');
  await page.click(`[data-canvas-lock-mode="${mode}"]`);
  await page.waitForTimeout(100);
}

(async () => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      const page = await context.newPage();
      await page.addInitScript(() => { localStorage.clear(); sessionStorage.clear(); });
      const separator = previewUrl.includes('?') ? '&' : '?';
      await page.goto(`${previewUrl}${separator}mode=pro`, { waitUntil: 'networkidle' });
      await dismissWelcome(page);
      await page.waitForTimeout(300);
      const name = engine.name();
      assert.equal(await page.locator('#center-view-btn').getAttribute('data-mode'), 'coordinate');
      const start = await assertCentered(page, `${name} 처음`);

      // 오른쪽 패널 접기: 미끄러지고, 배율은 그대로, 새 가운데.
      const slide = await toggleAndWatch(page, () => page.locator('#drawer-right-toggle').click());
      assert.ok(slide.length >= 2, `${name} 오른쪽 접기: 캔버스가 미끄러지지 않음(${JSON.stringify(slide)})`);
      const collapsed = await assertCentered(page, `${name} 오른쪽 접은 뒤`);
      assert.ok(collapsed.midX - start.midX > 20, `${name} 캔버스 가운데가 옮겨져야 함`);
      assert.ok(Math.abs(collapsed.scale - start.scale) < 1e-3, `${name} 배율 유지`);

      // 확대·축소 뒤에도 새 가운데.
      await zoom(page, -150);
      const zoomed = await assertCentered(page, `${name} 접은 뒤 확대`);
      assert.ok(zoomed.scale > collapsed.scale * 1.05, `${name} 확대가 되어야 함`);
      await zoom(page, 200);
      await assertCentered(page, `${name} 접은 뒤 축소`);

      // 다시 펴기·왼쪽 접기도 같다.
      assert.ok((await toggleAndWatch(page, () => page.locator('#drawer-right-toggle').click())).length >= 2, `${name} 오른쪽 펴기 미끄러짐`);
      await assertCentered(page, `${name} 오른쪽 편 뒤`);
      assert.ok((await toggleAndWatch(page, () => page.locator('#drawer-left-toggle').click())).length >= 2, `${name} 왼쪽 접기 미끄러짐`);
      await assertCentered(page, `${name} 왼쪽 접은 뒤`);
      await zoom(page, -120);
      await assertCentered(page, `${name} 왼쪽 접은 뒤 확대`);
      await page.locator('#drawer-left-toggle').click();
      await page.waitForTimeout(450);

      // 창 크기 바꾸기 뒤 확대.
      await page.setViewportSize({ width: 1200, height: 800 });
      await page.waitForTimeout(450);
      await assertCentered(page, `${name} 창 줄인 뒤`);
      await zoom(page, -120);
      await assertCentered(page, `${name} 창 줄이고 확대`);
      await page.setViewportSize({ width: 1400, height: 900 });
      await page.waitForTimeout(450);

      // 현재 위치 고정도 잠근 점이 같은 비율 자리(가운데)를 지킨다.
      await setLockMode(page, 'current');
      const cur0 = await measure(page);
      const locked = await page.evaluate(() => {
        const vb = document.querySelector('#canvas').viewBox.baseVal; return [vb.x + vb.width / 2, vb.y + vb.height / 2];
      });
      await page.locator('#drawer-right-toggle').click();
      await page.waitForTimeout(500);
      await zoom(page, -120);
      const cur1 = await page.evaluate(([wx, wy]) => {
        const svg = document.querySelector('#canvas'), r = svg.getBoundingClientRect();
        const p = svg.createSVGPoint(); p.x = wx; p.y = wy;
        const s = p.matrixTransform(svg.getScreenCTM());
        return { x: s.x, midX: r.left + r.width / 2, y: s.y, midY: r.top + r.height / 2 };
      }, locked);
      assert.ok(Math.abs(cur1.x - cur1.midX) < tolerance && Math.abs(cur1.y - cur1.midY) < tolerance,
        `${name} 현재 위치 고정: 접고 확대한 뒤 잠근 점이 가운데(${JSON.stringify(cur1)}, 처음 ${cur0.midX})`);
      await page.locator('#drawer-right-toggle').click();
      await page.waitForTimeout(450);

      // 자유 이동은 그대로: 휠로 움직인다.
      await setLockMode(page, 'free');
      const freeBefore = await measure(page);
      await page.locator('#canvas').hover();
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(120);
      assert.ok(Math.abs((await measure(page)).originY - freeBefore.originY) > 1, `${name} 자유 이동은 휠로 움직임`);

      await context.close();
      console.log(`${name}: 패널 접기·펴기 미끄러짐, 접은 뒤 확대·축소, 왼쪽 패널, 창 크기, 현재 위치 고정 통과`);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
