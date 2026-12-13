const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const evidence = path.join(process.env.EVIDENCE_DIR || '.omo/evidence', 'clipboard-copy-target');
fs.mkdirSync(evidence, { recursive: true });
(async () => {
  const results = [];
  for (const [engine, browserType] of Object.entries({ chromium, webkit })) {
    const browser = await browserType.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
      await page.goto(new URL('?harness=1', process.env.PREVIEW_URL).href);
      const frame = page.frameLocator('#harness-workspace iframe');
      await frame.locator('#bClip').waitFor();
      await page.waitForFunction(() => !!window.fiveEClipUi);
      for (const collapsed of [false, true]) {
        await frame.locator('#app').evaluate((el, value) => el.classList.toggle('side-off', value), collapsed);
        await page.waitForTimeout(400);
        const result = await page.evaluate(async () => {
          const q = '?v=1.7.0-four-session-integration';
          const c = await import('/js/clip-copy.js' + q), d = await import('/js/drawer.js' + q);
          const before = (await d.clipList()).length;
          let release;
          window.fiveEDesktop = { writeClipboardImage: () => new Promise(r => release = r) };
          const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 80;
          canvas.getContext('2d').fillRect(10, 10, 80 + before, 50);
          const copying = c.copyToClipboard({ canvas, sourceRect: { left: 500, top: 300, width: 120, height: 80 } });
          await new Promise(r => setTimeout(r, 30));
          const pending = (await d.clipList()).length === before && !document.querySelector('.cbs-ghost');
          release({ ok: true });
          const copied = await copying;
          const ghost = document.querySelector('.cbs-ghost');
          while (!ghost.getAnimations().length) await new Promise(requestAnimationFrame);
          const animation = ghost.getAnimations()[0]; animation.pause(); animation.currentTime = animation.effect.getComputedTiming().endTime;
          const gr = ghost.getBoundingClientRect();
          const f = document.querySelector('#harness-workspace iframe'), b = f.contentDocument.querySelector('#bClip');
          const fr = f.getBoundingClientRect(), br = b.getBoundingClientRect();
          const dx = gr.left + gr.width / 2 - (fr.left + (br.left + br.width / 2 + f.clientLeft) * fr.width / f.offsetWidth);
          const dy = gr.top + gr.height / 2 - (fr.top + (br.top + br.height / 2 + f.clientTop) * fr.height / f.offsetHeight);
          const count = b.querySelector('.clip-hbtn-n').textContent;
          animation.finish(); await new Promise(r => setTimeout(r, 30));
          const highlighted = b.getAnimations().length > 0 && b.querySelector('.clip-hbtn-n').getAnimations().length > 0;
          return { ok: copied.ok, pending, dx, dy, count, expected: String(before + 1), highlighted };
        });
        assert.equal(result.ok, true); assert.equal(result.pending, true);
        assert.ok(Math.abs(result.dx) < 1 && Math.abs(result.dy) < 1, JSON.stringify(result));
        assert.equal(result.count, result.expected); assert.equal(result.highlighted, true);
        await page.screenshot({ path: path.join(evidence, `${engine}-${collapsed ? 'collapsed' : 'expanded'}.png`) });
        results.push({ engine, collapsed, ...result });
        await page.waitForTimeout(650);
      }
      await page.evaluate(async () => {
        const { clipAdd } = await import('/js/drawer.js?v=1.7.0-four-session-integration');
        const canvas = document.createElement('canvas');
        for (const [index, kind] of ['img', 'obj', 'graph'].entries()) { canvas.getContext('2d').fillRect(index * 20, 0, 10, 10); await clipAdd({ src: canvas.toDataURL(), w: 300, h: 150, kind, name: kind }); }
        await window.fiveEClipboard.refresh(); window.fiveEClipboard.open();
      });
      for (const [kind, label] of Object.entries({ img: '이미지', obj: '객체', graph: '그래프' })) {
        const badge = page.locator(`.cbs-card[data-kind="${kind}"] .cbs-im .cbs-thumb-kind`).first();
        await badge.waitFor({ state: 'visible' }); assert.equal(await badge.textContent(), label);
        assert.equal(await badge.locator('svg').count(), 1);
      }
      await page.screenshot({ path: path.join(evidence, `${engine}-badges.png`) });
      results.push({ engine, badges: true });
    } finally { await browser.close(); }
  }
  fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
})().catch(error => { console.error(error); process.exitCode = 1; });
