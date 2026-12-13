const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const h = require('./helpers/rhwp-exam.cjs');
const evidence = process.env.EVIDENCE_DIR || fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hwp-original-'));
assert.ok(evidence, 'EVIDENCE_DIR is required');
(async () => {
  fs.mkdirSync(evidence, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(15000);
  const observations = [];
  try {
    await h.navigate(page, process.env.PREVIEW_URL + '?mode=pro&mobile=0&exam=0');
    await h.ready(page);
    const fixture = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'fixtures/rights-clear-smoke.png')).toString('base64');
    await page.evaluate(dataUrl => window.dispatchEvent(new CustomEvent('5e:ai-open-reference', { detail: {
      reference: { dataUrl, name: '검사 그림', sourceKind: 'exam-figure' }, conversionKind: 'image', directEdit: true,
      hwpTarget: { figureId: 'original-view-test', label: '검사 그림' }
    } })), fixture);
    const panel = page.locator('#ai-image-panel');
    await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiResultMode === 'manual');
    async function check(name, pristine) {
      await page.waitForFunction(value => document.querySelector('#ai-image-panel')?.dataset.aiHwpPristine === String(value), pristine);
      assert.equal(await panel.locator('[data-ai-layout-mode="source"]').isVisible(), !pristine);
      assert.equal(await panel.locator('[data-ai-layout-mode="result"]').innerText(), pristine ? '원본' : '수정본');
      assert.equal(await panel.locator('.ai-result-pane .ai-pane-metadata > strong').innerText(), pristine ? '원본' : '수정본');
      assert.equal(await panel.locator('[data-ai-compare]').isDisabled(), pristine);
      if (pristine) assert.equal(await panel.getAttribute('data-ai-layout'), 'result');
      assert.equal(await panel.locator('[data-ai-layout-mode="side-by-side"]').isDisabled(), pristine);
      assert.equal(await panel.getAttribute('data-ai-result-mode'), 'manual');
      assert.equal(await panel.locator('[data-ai-edit-tool="text"]').isVisible(), true);
      const artifact = path.join(evidence, name + '.png');
      await page.screenshot({ path: artifact });
      observations.push({ scenario: name, passed: true, pristine, artifact });
    }
    await check('initial-original', true);
    await panel.locator('[data-ai-edit-tool="text"]').click();
    await check('tool-selection-unchanged', true);
    const image = panel.locator('.is-ai-active-candidate .ai-preview-stage > img');
    const box = await image.boundingBox();
    assert.ok(box);
    await page.mouse.click(box.x + box.width * .3, box.y + box.height * .3);
    await panel.locator('.ai-label-inplace').fill('A'); await page.keyboard.press('Enter');
    await check('actual-label-edit', false);
    await panel.locator('.ai-compare-menu summary').click();
    await panel.locator('[data-ai-layout-mode="side-by-side"]').click();
    assert.equal(await panel.getAttribute('data-ai-layout'), 'side-by-side');
    await check('comparison-enabled', false);
    for (let step = 0; step < 5 && await panel.getAttribute('data-ai-hwp-pristine') !== 'true'; step += 1) {
      await panel.locator('[data-ai-edit-undo]').click();
      await page.waitForTimeout(200);
    }
    await check('undo-original', true);
    await panel.locator('[data-ai-edit-redo]').click();
    await check('redo-modified', false);
    fs.writeFileSync(path.join(evidence, 'observations.json'), JSON.stringify(observations, null, 2));
    console.log('PASS: initial, tool-only, edit, undo, redo');
  } catch (error) {
    await page.screenshot({ path: path.join(evidence, 'failure.png') });
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
