// ⑧ 클립보드 드롭 후 한글 편집기의 파란 점선(drag-over) 하이라이트가 남지 않는지 검증.
// drop · dragend · dragleave · Escape · blur 경로 모두 확인.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const evidence = process.env.EVIDENCE_DIR;
if (evidence) fs.mkdirSync(evidence, {recursive:true});
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const hasDragOver = frame => frame.evaluate(() =>
  !!document.getElementById('scroll-container')?.classList.contains('drag-over'));

const addDragOver = frame => frame.evaluate(() =>
  document.getElementById('scroll-container')?.classList.add('drag-over'));

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([key]) => !process.env.BROWSER_ENGINE || key === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=1', { waitUntil: 'domcontentloaded' });
      await h.ready(page);
      await h.action(page, 'demo');
      await h.idle(page);

      const frame = page.frame({ url: /rhwp-studio/ }) || await page.locator('#exam-studio iframe').contentFrame();

      // ── Escape 경로: drag-over가 있으면 Escape로 제거 ──
      await frame.evaluate(() => document.getElementById('scroll-container')?.classList.add('drag-over'));
      assert.ok(await hasDragOver(frame), 'drag-over 추가됨');
      await frame.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
      assert.equal(await hasDragOver(frame), false, 'Escape로 drag-over 제거');

      // ── dragend 경로 ──
      await addDragOver(frame);
      await frame.evaluate(() => document.dispatchEvent(new DragEvent('dragend', { bubbles: true })));
      assert.equal(await hasDragOver(frame), false, 'dragend로 drag-over 제거');

      // ── dragleave (밖으로) 경로 ──
      await addDragOver(frame);
      await frame.evaluate(() => {
        const sc = document.getElementById('scroll-container');
        sc.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: null }));
      });
      assert.equal(await hasDragOver(frame), false, 'dragleave(밖)로 drag-over 제거');

      // ── dragleave (안쪽 이동)은 제거하지 않음 ──
      await addDragOver(frame);
      await frame.evaluate(() => {
        const sc = document.getElementById('scroll-container');
        const child = sc.querySelector('*');
        sc.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: child }));
      });
      assert.equal(await hasDragOver(frame), true, 'dragleave(안쪽)은 drag-over 유지');
      // 정리
      await frame.evaluate(() => document.getElementById('scroll-container')?.classList.remove('drag-over'));

      const outcomes = [];
      for (const surface of ['host', 'iframe']) {
        for (const type of ['drop', 'dragend', 'blur', 'keydown']) {
          await addDragOver(frame);
          if (evidence) await page.screenshot({path:path.join(evidence, `${name}-${surface}-${type}-before.png`)});
          await (surface === 'host' ? page : frame).evaluate(type => {
            const event = type === 'keydown' ? new KeyboardEvent(type, {key:'Escape',bubbles:true})
              : type === 'blur' ? new Event(type) : new DragEvent(type, {bubbles:true});
            window.dispatchEvent(event);
          }, type);
          assert.equal(await hasDragOver(frame), false, `${surface} ${type}: 점선 제거`);
          outcomes.push({surface,type,dragOver:false});
        }
      }
      // 실제 클립 데이터가 있는 drop: 비동기 삽입을 가로채도 즉시 점선을 지운다.
      const beforeCount = (await h.pictures(page)).length;
      const clipId = await page.evaluate(async src => {
        const {clipAdd} = await import('/js/drawer.js?v=1.7.0-four-session-integration');
        return (await clipAdd({src,name:'drop test',w:1,h:1})).id;
      }, 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname,'fixtures/rights-clear-smoke.png')).toString('base64'));
      await addDragOver(frame);
      await frame.evaluate(id => {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('application/x-5e-drawer', id);
        document.getElementById('scroll-container').dispatchEvent(new DragEvent('drop', {dataTransfer,bubbles:true,cancelable:true}));
      }, clipId);
      assert.equal(await hasDragOver(frame), false, '클립 drop 즉시 점선 제거');
      // 비동기 클립 조회가 끝나기 전에도 편집기는 잠시 idle 상태다.
      await frame.waitForFunction(count => window.rhwpStudio.plugins.deps.wasm
        .getPageControlLayout(0).controls.filter(c=>c.type==='image').length > count, beforeCount, {timeout:10000});
      await h.idle(page);
      assert.equal((await h.pictures(page)).length, beforeCount + 1, '클립 그림 정확히 한 개 삽입');
      if (evidence) {
        await page.screenshot({path:path.join(evidence, `${name}-drop-after.png`)});
        fs.writeFileSync(path.join(evidence, `${name}-drop.json`), JSON.stringify({outcomes,clipDrop:true,insertedPictureCount:1,dragleaveOutsideCleared:true,dragleaveInsidePreserved:true},null,2));
      }
      assert.deepEqual(errors, []);
      console.log(`${name}: 클립보드 드롭 하이라이트 정리 통과 (Escape·dragend·dragleave)`);
      await context.close();
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
