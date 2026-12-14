// 복사 호출 계약·짧은 얇은선 찰칵·독립 이동 4조합·#clip-motion-settings 토글·숫자 중앙 정렬 회귀 검사.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const evidence = path.join(process.env.EVIDENCE_DIR || '.omo/evidence', 'clipboard-copy-motion');
fs.mkdirSync(evidence, { recursive: true });
const results = [];

async function copy(page, options = {}) {
  return page.evaluate(async (options) => {
    const { copyToClipboard } = await import('/js/clip-copy.js?v=1.7.0-four-session-integration');
    const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 160;
    const ctx = canvas.getContext('2d'); ctx.strokeRect(30, 30, 140, 90);
    ctx.fillText(`copy ${options.index || 0}`, 40, 65);
    window.fiveEDesktop = { writeClipboardImage: async () => ({ ok: !options.fail }) };
    const result = await copyToClipboard({ canvas, from: 'AI 이미지', name: '복사 검사',
      sourceRect: options.noRect ? null : { left: 500, top: 300, width: 240, height: 160 },
      addToClip: options.addToClip !== false });
    return { ok: result.ok, osCopied: result.osCopied, item: !!result.item };
  }, options);
}

async function measureBadges(page) {
  return page.evaluate(() => {
    const frame = document.querySelector('#harness-workspace iframe');
    const badges = [frame.contentDocument.querySelector('#bClip .clip-hbtn-n'),
      ...document.querySelectorAll('[data-clip-hbtn] .clip-hbtn-n')];
    return badges.filter(b => b.getBoundingClientRect().width > 0).map(b => {
      const r = b.getBoundingClientRect(), button = b.parentElement.getBoundingClientRect();
      const range = b.ownerDocument.createRange(); range.selectNodeContents(b); const text = range.getBoundingClientRect();
      return { text: b.textContent, height: r.height, width: r.width,
        dx: text.x + text.width / 2 - (r.x + r.width / 2),
        dy: text.y + text.height / 2 - (r.y + r.height / 2),
        contained: r.left >= button.left && r.right <= button.right && r.top >= button.top && r.bottom <= button.bottom };
    });
  });
}

(async () => {
  for (const [engine, browserType] of Object.entries({ chromium, webkit })) {
    const browser = await browserType.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
      await page.goto(new URL('?harness=1', process.env.PREVIEW_URL || 'http://127.0.0.1:62759/').href);
      await page.waitForFunction(() => !!window.fiveEClipUi);
      const frame = page.frameLocator('#harness-workspace iframe');
      await frame.locator('#bClip').waitFor();
      await page.evaluate(() => window.fiveEClipboard.refresh());
      assert.equal(await frame.locator('#bClip .clip-hbtn-n').isVisible(), false);
      results.push({ engine, scenario: '빈 클립보드 배지 숨김', pass: true, visible: false });
      for (const collapsed of [false, true]) {
        await frame.locator('#app').evaluate((el, value) => el.classList.toggle('side-off', value), collapsed);
        await page.waitForTimeout(400);
        assert.deepEqual(await copy(page, { index: Number(collapsed) }), { ok: true, osCopied: true, item: true });
        await page.waitForFunction(() => document.querySelector('.cbs-ghost')?.getAnimations().length > 0);
        const motion = await page.evaluate(() => {
          const ghost = document.querySelector('.cbs-ghost'), flash = document.querySelector('.cbs-flash');
          const scan = document.querySelector('.cbs-scan');
          const flight = ghost?.getAnimations()[0], shutter = flash?.getAnimations()[0];
          if (flight) { flight.pause(); flight.currentTime = 600; }
          if (shutter) { shutter.pause(); shutter.currentTime = 60; }
          const fs = flash ? getComputedStyle(flash) : null;
          return {
            duration: flight?.effect?.getTiming().duration ?? null,
            flashDuration: shutter?.effect?.getTiming().duration ?? null,
            hasScan: !!scan,
            borderWidth: fs ? parseFloat(fs.borderTopWidth) : null,
            pointerEvents: fs?.pointerEvents ?? null,
          };
        });
        assert.equal(motion.duration, 1400, JSON.stringify(motion));
        assert.equal(motion.hasScan, false, '옛 스캔선(.cbs-scan)은 없어야 함');
        if (motion.flashDuration !== null) {
          assert.ok(motion.flashDuration > 0 && motion.flashDuration <= 300, JSON.stringify(motion));
          assert.ok(motion.borderWidth > 0 && motion.borderWidth <= 1.5, JSON.stringify(motion));
          assert.equal(motion.pointerEvents, 'none');
        }
        const badges = await measureBadges(page);
        assert.ok(badges.length > 0);
        for (const badge of badges) {
          assert.ok(Math.abs(badge.dx) <= 1 && Math.abs(badge.dy) <= 1.5, JSON.stringify(badge));
          assert.equal(badge.contained, true);
        }
        const screenshot = path.join(evidence, `${engine}-${collapsed ? 'collapsed' : 'expanded'}-shutter.png`);
        await page.screenshot({ path: screenshot });
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('.cbs-ghost,.cbs-flash')) for (const a of el.getAnimations()) a.finish();
        });
        await page.waitForFunction(() => !document.querySelector('.cbs-ghost,.cbs-flash'));
        results.push({ engine, scenario: collapsed ? '접힌 사이드바 복사' : '펼친 사이드바 복사', pass: true, motion, badges, screenshot });
        await page.waitForTimeout(600);
      }
      // 12-14: #clip-motion-settings 두 토글 자동 삽입 및 4조합 검증
      const comboResults = [];
      await page.evaluate(() => {
        const slot = document.createElement('div');
        slot.id = 'clip-motion-settings';
        document.body.appendChild(slot);
      });
      await page.waitForFunction(() => document.querySelectorAll('#clip-motion-settings [data-clip-motion]').length === 2);
      for (const [wantFlash, wantFly] of [[true, true], [true, false], [false, true], [false, false]]) {
        await page.evaluate(([f, m]) => {
          const btnF = document.querySelector('#clip-motion-settings [data-clip-motion="flash"]');
          const btnM = document.querySelector('#clip-motion-settings [data-clip-motion="fly"]');
          if ((btnF.getAttribute('aria-checked') === 'true') !== f) btnF.click();
          if ((btnM.getAttribute('aria-checked') === 'true') !== m) btnM.click();
        }, [wantFlash, wantFly]);
        const obs = await page.evaluate(async () => {
          const seen = { flash: false, scan: false, ghost: false, flashDuration: null, flashBorderWidth: null };
          const mo = new MutationObserver(() => {
            const f = document.querySelector('.cbs-flash');
            if (f && !seen.flash) {
              seen.flash = true;
              const anim = f.getAnimations()[0];
              seen.flashDuration = anim?.effect?.getTiming().duration ?? null;
              seen.flashBorderWidth = parseFloat(getComputedStyle(f).borderTopWidth);
            }
            if (document.querySelector('.cbs-scan')) seen.scan = true;
            if (document.querySelector('.cbs-ghost')) seen.ghost = true;
          });
          mo.observe(document.body, { childList: true, subtree: true });
          try {
            await window.fiveEClipUi.fly({ left: 500, top: 300, width: 240, height: 160 }, Promise.resolve(null));
            await new Promise(r => setTimeout(r, 80));
            for (const el of document.querySelectorAll('.cbs-ghost,.cbs-flash')) for (const a of el.getAnimations()) a.finish();
            await new Promise(r => setTimeout(r, 40));
          } finally { mo.disconnect(); }
          return seen;
        });
        assert.equal(obs.scan, false, '어떤 조합에서도 .cbs-scan은 없어야 함');
        assert.equal(obs.flash, wantFlash, `flash=${wantFlash}, fly=${wantFly}: ${JSON.stringify(obs)}`);
        assert.equal(obs.ghost, wantFly, `flash=${wantFlash}, fly=${wantFly}: ${JSON.stringify(obs)}`);
        if (wantFlash) {
          assert.ok(obs.flashDuration > 0 && obs.flashDuration <= 300, JSON.stringify(obs));
          assert.ok(obs.flashBorderWidth > 0 && obs.flashBorderWidth <= 1.5, JSON.stringify(obs));
        }
        comboResults.push({ flash: wantFlash, fly: wantFly, ...obs });
      }
      await page.evaluate(() => {
        window.fiveEClipMotion.setFlashOn(true);
        window.fiveEClipMotion.setFlyOn(true);
        document.getElementById('clip-motion-settings')?.remove();
      });
      results.push({ engine, scenario: '찰칵·이동 4조합 및 #clip-motion-settings 토글', pass: true, combos: comboResults });
      // 실제 저장 항목을 늘려 9+ 배지까지 검증한다.
      await page.evaluate(async () => {
        const { clipAdd, clipList } = await import('/js/drawer.js?v=1.7.0-four-session-integration');
        for (let n = (await clipList()).length; n < 10; n++) {
          const canvas = document.createElement('canvas'); canvas.getContext('2d').fillRect(n, n, 20, 20);
          await clipAdd({ src: canvas.toDataURL(), w: 300, h: 150, name: String(n) });
        }
        await window.fiveEClipboard.refresh();
      });
      for (const collapsed of [false, true]) {
        await frame.locator('#app').evaluate((el, value) => el.classList.toggle('side-off', value), collapsed);
        await page.waitForTimeout(400);
        const badges = await measureBadges(page);
        for (const badge of badges) {
          assert.equal(badge.text, '9+'); assert.equal(badge.contained, true);
          assert.ok(Math.abs(badge.dx) <= 1 && Math.abs(badge.dy) <= 1.5, JSON.stringify(badge));
        }
        const screenshot = path.join(evidence, `${engine}-${collapsed ? 'collapsed' : 'expanded'}-9plus.png`);
        await page.screenshot({ path: screenshot });
        results.push({ engine, scenario: `9+ 배지 ${collapsed ? '접힘' : '펼침'}`, pass: true, badges, screenshot });
      }
      // 로그인 흐름과 분리해 실제 AI 패널의 공용 배지 CSS를 검사한다.
      await page.evaluate(() => {
        const panel = document.querySelector('#ai-image-panel'); panel.hidden = false; panel.style.zIndex = '40000';
      });
      await page.locator('[data-clip-hbtn] .clip-hbtn-n').first().waitFor({ state: 'visible' });
      const headerBadges = await measureBadges(page);
      assert.ok(headerBadges.length >= 2, '하네스와 이미지 머리줄 배지를 함께 검사');
      for (const badge of headerBadges) {
        assert.equal(badge.text, '9+'); assert.equal(badge.contained, true);
        assert.ok(Math.abs(badge.dx) <= 1 && Math.abs(badge.dy) <= 1.5, JSON.stringify(badge));
      }
      const headerScreenshot = path.join(evidence, `${engine}-image-header-9plus.png`);
      await page.screenshot({ path: headerScreenshot });
      results.push({ engine, scenario: 'AI 패널 머리줄 숫자 CSS 정렬', pass: true, badges: headerBadges, screenshot: headerScreenshot });
      await page.evaluate(() => { document.querySelector('#ai-image-panel').hidden = true; });
      for (const mode of ['reduced', 'noRect', 'failure']) {
        await page.emulateMedia({ reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' });
        const result = await copy(page, { index: mode, noRect: mode === 'noRect', fail: mode === 'failure', addToClip: false });
        assert.deepEqual(result, { ok: mode !== 'failure', osCopied: mode !== 'failure', item: false });
        assert.equal(await page.locator('.cbs-ghost,.cbs-flash,.cbs-scan').count(), 0);
        await page.locator('.cbs-toast.show').waitFor();
        const toast = await page.locator('.cbs-toast.show').textContent();
        assert.ok(toast.includes(mode === 'failure' ? '복사하지 못했습니다' : '복사됨'));
        results.push({ engine, scenario: mode, pass: true, result, toast, effects: 0 });
      }
    } finally { await browser.close(); }
  }
  fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
})().catch(error => {
  fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({ error: error.stack, completed: results }, null, 2));
  console.error(error); process.exitCode = 1;
});
