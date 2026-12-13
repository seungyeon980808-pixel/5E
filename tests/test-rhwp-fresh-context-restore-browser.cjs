// ⑨ 작업기록 없는 새 브라우저 컨텍스트에서 저장된 객체가 문서 하나만으로 복원되는지 검증.
// 기존 test-rhwp-direct-edit-browser.cjs의 checkLabelRoundTrip 패턴을 참고하되,
// 새 컨텍스트(localStorage·IndexedDB 없음)에서 각 형식(.5e/.hwp/.hwpx)을 열어 객체를 확인한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const evidence = process.env.EVIDENCE_DIR;
if (evidence) fs.mkdirSync(evidence, {recursive:true});

const fixture = 'data:image/png;base64,' + fs.readFileSync(path.resolve(__dirname, 'fixtures/rights-clear-smoke.png')).toString('base64');

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([key]) => !process.env.BROWSER_ENGINE || key === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    try {
      // ── 1단계: 원본 컨텍스트에서 그림을 넣고 세 형식으로 저장 ──
      const srcCtx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
      const page = await srcCtx.newPage();
      page.setDefaultTimeout(30000);
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=1', { waitUntil: 'domcontentloaded' });
      await h.ready(page);
      await h.action(page, 'close');
      await page.evaluate(async fixture => {
        const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
        const { prepareLoadedProject, serialize } = await import('/js/project-io.js?v=1.7.0-four-session-integration');
        state.update(s => {
          s.objects = [{
            id: 'restore-test-pic', type: 'image', src: fixture,
            x: -20, y: -15, w: 40, h: 30, rotation: 0, mode: 'edit',
            opacity: 1, exportable: true, aspectLocked: true, cutouts: [], layerId: 1, order: 0
          }];
          s.objects.push({id:'restore-label',type:'labeler',p1:{x:0,y:0},p2:{x:5,y:5},text:'문서 복원 라벨',labelType:'label',labelSize:3,strokeWidth:.2,strokeLevel:0,layerId:1,order:1,locked:false,positionLocked:false});
          s.selectedIds = [];
          s.artboard = { w: 100, h: 100 };
          s.viewBox = { x: -50, y: -50, w: 100, h: 100 };
          s.objects = prepareLoadedProject(serialize(s)).active.objects;
        });
      }, fixture);
      await h.crop(page);
      await h.place(page);
      await h.idle(page);

      const savedFiles = {};
      for (const format of ['5e', 'hwp', 'hwpx']) {
        const download = page.waitForEvent('download');
        await h.action(page, format === '5e' ? 'save' : 'export-' + format);
        savedFiles[format] = fs.readFileSync(await (await download).path());
        if (evidence) fs.writeFileSync(path.join(evidence, `${name}-restore.${format}`), savedFiles[format]);
      }
      await page.close();
      await srcCtx.close();

      // ── 2단계: 새 컨텍스트에서 각 형식을 열고 객체 복원 확인 ──
      for (const format of ['5e', 'hwp', 'hwpx']) {
        const freshCtx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
        assert.deepEqual(await freshCtx.storageState({indexedDB:true}), {cookies:[],origins:[]}, '새 컨텍스트 저장소 비어 있음');
        const fresh = await freshCtx.newPage();
        fresh.setDefaultTimeout(30000);
        const errors = [];
        fresh.on('pageerror', e => errors.push(e.message));
        await h.navigate(fresh, origin + '/?mode=pro&mobile=0&exam=1', { waitUntil: 'domcontentloaded' });
        await h.ready(fresh);

        const open = format === '5e' ? h.openExamProject : h.nativeOpen;
        await open(fresh, { name: 'restore.' + format, mimeType: 'application/octet-stream', buffer: savedFiles[format] });
        await h.idle(fresh);

        const pictures = await h.pictures(fresh);
        assert.ok(pictures.length >= 1, `${format}: 그림이 하나 이상 복원되어야 한다 (실제: ${pictures.length})`);
        const page0 = pictures[0].figure?.source?.pages?.[0];
        assert.ok(page0, `${format}: 편집 가능 PNG 메타가 있어야 한다`);
        assert.equal(pictures.length, 1, `${format}: 그림 수 보존`);
        assert.equal(page0.objects?.find(o => o.type === 'image')?.src, fixture, `${format}: 원본 image 데이터 보존`);

        assert.equal(page0.objects.find(o => o.type === 'labeler')?.text, '문서 복원 라벨', `${format}: 라벨 객체 보존`);

        // 그림을 선택하고 편집에 진입할 수 있는지 확인
        const pt = await h.point(fresh, 'image', 0);
        await fresh.mouse.click(pt.x, pt.y);
        await h.idle(fresh);
        await fresh.locator('#exam-picture-controls .exam-picture-tools').waitFor({ state: 'visible', timeout: 10000 });

        await fresh.locator('#exam-picture-controls [data-picture-modify]').click();
        await h.waitDirect(fresh);
        if (evidence) {
          await fresh.screenshot({path:path.join(evidence, `${name}-${format}-fresh-edit.png`)});
          fs.writeFileSync(path.join(evidence, `${name}-${format}-fresh.json`), JSON.stringify({format,emptyInitialStorage:true,pictureCount:pictures.length,sourcePreserved:true,directEditorVisible:true,objects:page0.objects},null,2));
        }
        assert.deepEqual(errors, [], `${format}: 콘솔 오류 없어야 한다`);
        console.log(`${name} ${format}: 새 컨텍스트에서 객체 복원 통과`);
        await fresh.close();
        await freshCtx.close();
      }
      console.log(`${name}: 새 브라우저 컨텍스트 복원 전체 통과`);
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
