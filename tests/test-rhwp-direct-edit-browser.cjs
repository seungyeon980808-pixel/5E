// 1.7.3(시안 3의 10장): 한글(5E_hwp) 그림 고치기.
// ① 그림 단추 줄 아이콘 아래 짧은 이름(고치기·AI 변환·그래프·맞춤·설정).
// ② 「고치기」·두 번 누르기 = 생성·변환과 같은 「직접 편집」 화면(도구 8칸). 아래 줄에 「✦ AI 이미지로」「⌇ AI 그래프로」「5E_image에서 자세히 ↗」, 「취소」「한글에 넣기」.
//    고친 것은 저장하지 않았어도 「한글에 넣기」가 먼저 저장하고 같은 자리에 넣는다(그림 수 그대로). 「취소」는 바꾸지 않는다.
// ③ 「5E_image에서 자세히 ↗」는 한글 위에 뜨는 5E_image 편집(body.exam-editing).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const fixture = 'data:image/png;base64,' + fs.readFileSync(path.resolve(__dirname, 'fixtures/rights-clear-smoke.png')).toString('base64');
const panel = page => page.locator('#ai-image-panel');
const directOpen = async page => {
  await panel(page).waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => { const p = document.querySelector('#ai-image-panel'); return p?.dataset.aiHwpDirect === 'true' && p.dataset.aiResultMode === 'manual'; }, null, { timeout: 15000 });
};
const pictureData = async page => (await h.pictures(page)).map(picture => picture.figure?.source?.pages?.[0]?.objects?.find(object => object.type === 'image')?.src || '');

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([key]) => !process.env.BROWSER_ENGINE || key === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => { localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); });
      await h.navigate(page, new URL('', origin).href + '?mode=pro&mobile=0&exam=1', { waitUntil: 'domcontentloaded' }); await h.ready(page);
      await h.action(page, 'close');
      await page.evaluate(async fixture => {
        const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
        const { prepareLoadedProject, serialize } = await import('/js/project-io.js?v=1.7.0-four-session-integration');
        state.update(s => {
          s.objects = [{ id: 'direct-picture', type: 'image', src: fixture, x: -20, y: -15, w: 40, h: 30, rotation: 0, mode: 'edit', opacity: 1, exportable: true, aspectLocked: true, cutouts: [], layerId: 1, order: 0 }];
          s.selectedIds = []; s.artboard = { w: 100, h: 100 }; s.viewBox = { x: -50, y: -50, w: 100, h: 100 };
          s.objects = prepareLoadedProject(serialize(s)).active.objects;
        });
      }, fixture);
      await h.crop(page); await h.place(page);

      // ① 이름 줄
      const pt = await h.point(page, 'image', 0); await page.mouse.click(pt.x, pt.y); await h.idle(page);
      await page.locator('#exam-picture-controls .exam-picture-tools').waitFor({ state: 'visible' });
      assert.deepEqual(await page.locator('#exam-picture-controls .exam-picture-tool-label').allTextContents(), ['고치기', '맞춤', '설정']);
      assert.equal(await page.locator('#exam-picture-controls [data-picture-modify] .exam-picture-tool-label').getAttribute('class'), 'exam-picture-tool-label is-main');

      // ② 고치기 → 직접 편집
      await page.locator('#exam-picture-controls [data-picture-modify]').click();
      await directOpen(page);
      const screen = await page.evaluate(() => {
        const p = document.querySelector('#ai-image-panel'), visible = element => !!element?.getClientRects().length;
        return {
          tools: [...p.querySelectorAll('[data-ai-edit-tool]')].filter(visible).map(button => button.dataset.aiEditTool),
          row: [...p.querySelectorAll('.ai-hwp-direct-row button')].filter(visible).map(button => button.textContent.trim()),
          cancel: visible(p.querySelector('[data-ai-hwp-cancel]')),
          send: p.querySelector('[data-ai-exam-send]').textContent.trim(),
          hiddenOutputs: ['[data-ai-save-selected]', '[data-ai-insert-selected]', '[data-ai-copy-selected]'].every(selector => !visible(p.querySelector(selector))),
        };
      });
      assert.deepEqual(screen.tools, ['select', 'erase', 'crop', 'dimension', 'text', 'leader', 'align-y', 'align-x']);
      assert.deepEqual(screen.row, ['그림 편집', '그래프로 다시 그리기', '⋯']);// 12-03 시안 38: 보통 그림 — AI 이미지로 바꾸기는 「⋯」 안
      assert.ok(screen.cancel, '취소 단추');
      assert.match(screen.send, /^한글에 넣기/);
      assert.ok(screen.hiddenOutputs, '저장·캔버스 삽입·복사는 이 화면에서 숨긴다');

      // 저장하지 않은 고침(텍스트 하나)도 「한글에 넣기」가 먼저 저장하고 같은 자리에 넣는다.
      const before = await pictureData(page);
      await page.locator('#ai-image-panel [data-ai-edit-tool="text"]').click();
      const box = await page.evaluate(() => { const r = [...document.querySelectorAll('#ai-image-panel img')].map(image => image.getBoundingClientRect()).filter(rect => rect.width > 100 && rect.height > 50).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return r && { x: r.x, y: r.y, w: r.width, h: r.height }; });
      await page.mouse.click(box.x + box.w * .3, box.y + box.h * .3); await page.waitForTimeout(300);
      await page.keyboard.type('A'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      await page.locator('#ai-image-panel [data-ai-exam-send]').click();
      await panel(page).waitFor({ state: 'hidden', timeout: 20000 }); await h.idle(page);
      const after = await pictureData(page);
      assert.equal(after.length, before.length, '같은 자리에 바뀌어 그림 수는 그대로');
      assert.notEqual(after[0], before[0], '고친 그림이 들어간다');

      // 두 번 누르기 → 직접 편집, 취소는 아무것도 바꾸지 않는다.
      await h.doubleClick(page, 0); await directOpen(page);
      await page.locator('#ai-image-panel [data-ai-hwp-cancel]').click();
      await panel(page).waitFor({ state: 'hidden', timeout: 10000 }); await h.idle(page);
      assert.deepEqual(await pictureData(page), after, '취소는 바꾸지 않는다');

      // F030: 「한글에 넣기 ↩」 — 자르기를 켠 동안 Enter는 넣지 않고(자르기 몫), 고르기에서는 Enter로 넣는다.
      await h.doubleClick(page, 0); await directOpen(page); await page.waitForTimeout(400);
      await page.evaluate(() => document.activeElement?.blur()); // 단추에 초점이 남아 있으면 Enter는 그 단추 몫이다
      await page.keyboard.press('KeyE');
      await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiCropActive === 'true', null, { timeout: 5000 });
      await page.keyboard.press('Enter'); await page.waitForTimeout(800);
      assert.equal(await panel(page).isVisible(), true, '자르기 중 Enter는 한글에 넣지 않는다');
      await page.keyboard.press('KeyV');
      await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiCropActive !== 'true', null, { timeout: 5000 });
      await page.keyboard.press('Enter');
      await panel(page).waitFor({ state: 'hidden', timeout: 20000 }); await h.idle(page);
      assert.equal((await pictureData(page)).length, after.length, 'Enter로 같은 자리에 넣는다');

      // ③ 5E_image에서 자세히
      await h.doubleClick(page, 0); await directOpen(page);
      await page.locator('#ai-image-panel [data-ai-hwp-original]').click();
      await page.waitForFunction(() => document.body.classList.contains('exam-editing'), null, { timeout: 30000 });

      assert.deepEqual(errors, []);
      await context.close();
      console.log(`${name}: 이름 줄 · 고치기=직접 편집 · 저장 안 한 고침도 한글에 넣기 · 취소 · 5E_image에서 자세히 통과`);
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
