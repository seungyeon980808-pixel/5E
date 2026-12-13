// 한글 그림 직접 편집의 취소·반영 줄은 하네스 상태바 위에 남아야 한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engines = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const evidence = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/rhwp-edit-footer');
const fixture = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'fixtures/rights-clear-smoke.png')).toString('base64');

async function addText(page, text) {
  await page.locator('#ai-image-panel [data-ai-edit-tool="text"]').click();
  const box = await page.evaluate(() => [...document.querySelectorAll('#ai-image-panel img')]
    .map(el => el.getBoundingClientRect()).filter(r => r.width > 100 && r.height > 50)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0].toJSON());
  await page.mouse.click(box.x + box.width * .3, box.y + box.height * .3);
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function scenario(browser, name, origin, harness) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  const errors = [], results = [];
  page.on('pageerror', error => errors.push(error.message));
  const prefix = `${name}-${harness ? 'harness' : 'standalone'}`;
  try {
    await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=1&harness=${harness ? 1 : 0}`);
    await h.ready(page);
    if (harness) {
      await page.waitForFunction(() => !!window.fiveEHarnessOpenTool);
      await page.evaluate(() => window.fiveEHarnessOpenTool('hwp'));
      await page.waitForFunction(() => document.documentElement.classList.contains('hx-hwp'));
    }
    await page.evaluate(async src => {
      const {clipAdd, clipGet} = await import('/js/drawer.js?v=1.7.0-four-session-integration');
      const objects = [{id: 'footer-picture', type: 'image', src, x: 0, y: 0, w: 500, h: 400, rotation: 0, opacity: 1, mode: 'edit', layerId: 1, order: 0}];
      const clip = await clipAdd({src, objects, name: '하단 버튼 검사', w: 500, h: 400});
      await window.fiveEClipHostHwp.insert(await clipGet(clip.id));
    }, fixture);
    await h.idle(page);
    await h.doubleClick(page);
    await h.waitDirect(page);
    const initial = (await h.pictures(page))[0].figure.version;
    for (const [width, height, zoom] of [[1440, 900, 1], [1024, 700, 1], [1024, 700, 1.25]]) {
      await page.setViewportSize({width, height});
      await page.evaluate(zoom => document.documentElement.style.setProperty('--ui-zoom', zoom), zoom);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const geometry = await page.evaluate(() => {
        const rect = el => el.getBoundingClientRect().toJSON();
        const footer = document.querySelector('body > .app-footer');
        const buttons = ['[data-ai-hwp-cancel]', '[data-ai-exam-send]'].map(selector => {
          const el = document.querySelector('#ai-image-panel ' + selector), r = rect(el);
          return {selector, ...r, visible: el.checkVisibility(), hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))};
        });
        return {footer: rect(footer), footerVisible: footer.checkVisibility(), buttons, viewport: {width: innerWidth, height: innerHeight}};
      });
      const label = `${prefix}-${width}x${height}-${zoom}`;
      await page.screenshot({path: path.join(evidence, `${label}.png`)});
      results.push({label, ...geometry});
      fs.writeFileSync(path.join(evidence, `${prefix}.json`), JSON.stringify(results, null, 2));
      for (const button of geometry.buttons) {
        assert.ok(button.visible && button.width > 0 && button.height > 0, `${label}: ${button.selector} visible`);
        assert.ok(button.top >= 0 && button.bottom <= height && button.left >= 0 && button.right <= width, `${label}: button inside viewport`);
        if (harness) {
          assert.ok(geometry.footerVisible, `${label}: status bar visible`);
          assert.ok(button.bottom <= geometry.footer.top, `${label}: ${button.selector} does not overlap status bar (${button.bottom} <= ${geometry.footer.top})`);
        }
        assert.ok(button.hit, `${label}: ${button.selector} receives pointer input`);
      }
    }
    await page.setViewportSize({width: 1440, height: 900});
    await page.evaluate(() => document.documentElement.style.setProperty('--ui-zoom', 1));
    await addText(page, 'Cancel');
    await page.locator('#ai-image-panel [data-ai-hwp-cancel]').click();
    await page.locator('#ai-image-panel').waitFor({state: 'hidden'});
    await h.idle(page);
    assert.equal((await h.pictures(page))[0].figure.version, initial, '취소 후 원본 유지');
    await h.doubleClick(page);
    await h.waitDirect(page);
    await addText(page, 'Save');
    await page.locator('#ai-image-panel [data-ai-exam-send]').click();
    await page.locator('#ai-image-panel').waitFor({state: 'hidden'});
    await h.idle(page);
    const saved = await h.pictures(page);
    assert.equal(saved.length, 1, '반영 후 같은 문서의 그림 하나 유지');
    assert.ok(saved[0].figure.version > initial, '수정된 그림을 문서에 저장');
    assert.deepEqual(errors, [], '실행 오류 없음');
    await page.screenshot({path: path.join(evidence, `${prefix}-saved.png`)});
    fs.writeFileSync(path.join(evidence, `${prefix}-actions.json`), JSON.stringify({cancelPreserved: true,sendClosed: true,pictureCount: 1,initialVersion: initial,savedVersion: saved[0].figure.version,errors}, null, 2));
    console.log(`PASS ${prefix}: 3개 크기·배율, 상태바 분리, 버튼 클릭, 취소·반영`);
  } finally { await page.close(); }
}

fs.mkdirSync(evidence, {recursive: true});
h.withServer(async fallback => {
  const origin = new URL(process.env.PREVIEW_URL || fallback).origin;
  for (const name of ['chromium', 'webkit'].filter(name => !process.env.BROWSER_ENGINE || process.env.BROWSER_ENGINE === name)) {
    const browser = await engines[name].launch({headless: true});
    try { for (const harness of [true, false]) await scenario(browser, name, origin, harness); }
    finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
