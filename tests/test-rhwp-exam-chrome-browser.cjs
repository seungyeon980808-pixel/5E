// 12-14 시안(5E-개편비교 「한글과 캔버스」): 5E_hwp 머리줄 [도구 모음 ▾] [n / m쪽 ▾] [배율 ▾] [파일 ▾],
// 파일 메뉴 묶음·설명 툴팁·파일 닫기(저장 보호), 오른쪽 칸 폭 끌기(기억), 아래 [이미지 | 객체화 | 그래프]. 실제 단추를 눌러 본다.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const fixture = fs.readFileSync(path.resolve(__dirname, 'fixtures/rights-clear-smoke.png'));

const prelude = `const b=window.fiveEHwpPalette.native.bridge(),d=b.wasm.borrowDocumentHandle();
const text=()=>[...Array(d.getParagraphCount(0)).keys()].map(p=>d.getTextRange(0,p,0,d.getParagraphLength(0,p))).join('\\n');`;
const inPage = (page, body, arg) => page.evaluate(new Function('arg', `return (async()=>{${prelude}${body}})()`), arg);
const statusOk = async page => assert.equal(await page.locator('#exam-status').getAttribute('data-error'), 'false', await page.locator('#exam-status').textContent());

for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) test(`${name}: 5E_hwp 머리줄·오른쪽 칸 개편`, async () => {
  await h.withServer(async origin => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 950 } }), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=1'); await h.ready(page); await h.idle(page);

      // 1) 머리줄 순서: 도구 모음 → 쪽 → 배율 → 파일. 아래 쪽·배율 줄은 보이지 않는다.
      await page.locator('[data-exam-menu="page"]').waitFor();
      const order = await page.evaluate(() => [...document.querySelectorAll('#rhwp-exam-workspace .exam-topbar [data-exam-menu]')].filter(b => b.getClientRects().length).map(b => b.dataset.examMenu));
      assert.deepEqual(order, ['tools', 'page', 'zoom', 'file']);
      assert.equal(await page.locator('.exam-meta').isVisible(), false);
      assert.equal(await page.locator('[data-exam-mode="focus"]').isVisible(), false, '모드 단추는 도구 모음 안에');

      // 2) 도구 모음: 모드 세 개(설명 포함) + 한글 원본 도구(설명 툴팁). 원본 도구는 집중 모드에서도 실행된다.
      await page.locator('[data-exam-menu="tools"]').click();
      assert.equal(await page.locator('#exam-tools-menu [data-exam-mode]').count(), 3);
      assert.match(await page.locator('#exam-tools-menu [data-exam-mode="basic"] small').textContent(), /원본/);
      const tips = await page.locator('#exam-tools-menu [data-chrome-cmd]').evaluateAll(list => list.map(b => b.title));
      assert.ok(tips.length >= 8 && tips.every(Boolean), '원본 도구마다 설명 툴팁');
      await page.locator('#exam-tools-menu [data-chrome-cmd="view:ctrl-mark"]').click(); await h.idle(page);
      assert.equal(await page.locator('#exam-tools-menu').isVisible(), false); await statusOk(page);
      await page.locator('[data-exam-menu="tools"]').click(); await page.locator('#exam-tools-menu [data-exam-mode="basic"]').click();
      assert.equal(await page.locator('#rhwp-exam-workspace').getAttribute('data-tool-mode'), 'basic');
      await page.locator('[data-exam-menu="tools"]').click(); await page.locator('#exam-tools-menu [data-exam-mode="focus"]').click();
      assert.equal(await page.locator('#rhwp-exam-workspace').getAttribute('data-tool-mode'), 'focus');

      // 3) 파일 메뉴: 묶음 제목 넷, 모든 항목에 설명 툴팁, 인쇄·파일 닫기.
      await page.locator('[data-exam-menu="file"]').click();
      assert.deepEqual(await page.locator('#exam-file-menu .exam-menu-head').allTextContents(), ['새로 만들기 · 열기', '저장', '인쇄', '예시 · 닫기']);
      const fileTips = await page.locator('#exam-file-menu button').evaluateAll(list => list.filter(b => !b.hidden).map(b => [b.textContent.trim(), b.title]));
      assert.ok(fileTips.every(([, t]) => t), `파일 메뉴 툴팁: ${JSON.stringify(fileTips)}`);
      assert.ok(fileTips.some(([l]) => l === '파일 닫기') && fileTips.some(([l]) => l.startsWith('인쇄')));
      await page.keyboard.press('Escape');

      // 4) 쪽: 여러 쪽 문서를 만들고 머리줄 쪽 메뉴로 찾아가기.
      await inPage(page, `const lines=Array.from({length:140},(_, i)=>'문항 '+(i+1)+' 줄입니다.');d.insertText(0,0,0,lines[0]);for(let i=1;i<lines.length;i++){d.splitParagraph(0,i-1,d.getParagraphLength(0,i-1));d.insertText(0,i,0,lines[i]);}b.deps.eventBus.emit('document-changed');`);
      await page.waitForFunction(() => /\/\s*[2-9]\d*쪽/.test(document.querySelector('[data-exam-menu="page"]')?.textContent || ''), null, { timeout: 15000 });
      const total = Number((await page.locator('[data-exam-menu="page"]').textContent()).match(/\/\s*(\d+)/)[1]);
      await page.locator('[data-exam-menu="page"]').click();
      await page.locator('[data-chrome-page-input]').fill('2'); await page.keyboard.press('Enter'); await h.idle(page);
      await page.waitForFunction(() => /^\s*2\s*\//.test(document.querySelector('[data-exam-menu="page"]').textContent), null, { timeout: 5000 });
      await page.locator('[data-exam-menu="page"]').click(); await page.locator('[data-chrome-page="last"]').click(); await h.idle(page);
      await page.waitForFunction(t => new RegExp(`^\\s*${t}\\s*/`).test(document.querySelector('[data-exam-menu="page"]').textContent), total, { timeout: 5000 });
      await statusOk(page);

      // 5) 배율: 150% → 폭 맞춤 → 한쪽 맞춤.
      await page.locator('[data-exam-menu="zoom"]').click(); await page.locator('[data-chrome-zoom="150"]').click(); await h.idle(page);
      await page.waitForFunction(() => document.querySelector('[data-exam-menu="zoom"]').textContent.includes('150%'), null, { timeout: 5000 });
      const fit = mode => page.evaluate(() => window.fiveEHwpPalette.native.bridge().input.viewportManager.getZoomFitMode());
      for (const mode of ['fitWidth', 'fitPage']) {
        await page.locator('[data-exam-menu="zoom"]').click(); await page.locator(`#exam-zoom-menu [data-chrome-zoom="${mode}"]`).click(); await h.idle(page);
        assert.equal(await fit(mode), mode); await statusOk(page);
        await page.locator('[data-exam-menu="zoom"]').click();
        await page.waitForFunction(m => document.querySelector(`#exam-zoom-menu [data-chrome-zoom="${m}"]`).getAttribute('aria-checked') === 'true', mode, { timeout: 3000 });
        await page.keyboard.press('Escape');
      }

      // 6) 오른쪽 칸 폭: 왼쪽 가장자리를 끌면 넓어지고 기억, 두 번 누르면 기본 폭.
      const paneW = () => page.locator('.exam-figs-pane').evaluate(n => Math.round(n.getBoundingClientRect().width));
      assert.equal(await paneW(), 280);
      const box = await page.locator('.exam-figs-resizer').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 200); await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 80, box.y + 200, { steps: 4 }); await page.mouse.move(box.x + box.width / 2 - 160, box.y + 200, { steps: 4 }); await page.mouse.up();
      const wide = await paneW();
      assert.ok(wide >= 430 && wide <= 450, `끈 만큼 넓어짐: ${wide}`);
      assert.equal(await page.evaluate(() => localStorage.getItem('5e.hwp.figsWidth')), String(wide));
      assert.equal(await page.locator('#rhwp-exam-workspace').getAttribute('data-figs-wide'), 'true');
      await page.locator('.exam-figs-resizer').dblclick();
      assert.equal(await paneW(), 280);
      await page.locator('.exam-figs-resizer').focus(); await page.keyboard.press('ArrowLeft');
      assert.equal(await paneW(), 300, '←키로 20px 넓힘');

      // 7) 아래 [이미지 | 객체화 | 그래프]: 그림이 없으면 꺼짐, 그림이 있으면 그 길로 빠른 변환 알림을 보낸다.
      assert.deepEqual(await page.locator('.exam-figs-actions button:visible').allTextContents(), ['이미지', '객체화', '그래프']);
      assert.equal(await page.locator('[data-fb-as="objectify"]').isDisabled(), true);
      await page.evaluate(bytes => {
        const deps = document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps, w = deps.wasm, input = deps.getInputHandler();
        input.executeOperation({ kind: 'snapshot', operationType: 'chrome-picture-fixture', operation: () => { const r = w.insertPicture(0, 0, 0, '', new Uint8Array(bytes), 18000, 12000, 600, 400, 'png', '외부 그림', null, null); w.setPictureProperties(0, r.paraIdx, r.controlIdx, { treatAsChar: true }); return { sectionIndex: 0, paragraphIndex: r.paraIdx, charOffset: 0 }; } });
        deps.eventBus.emit('document-changed');
        window.__chromeQuick = [];
        window.addEventListener('5e:ai-quick-convert', e => { window.__chromeQuick.push({ kind: e.detail.conversionKind, prompt: e.detail.prompt }); setTimeout(() => window.dispatchEvent(new CustomEvent('5e:ai-quick-convert-failed', { detail: { figureId: e.detail.hwpTarget.figureId } })), 0); });
      }, [...fixture]);
      await page.locator('.exam-figure').first().waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-fb-as="objectify"]').disabled, null, { timeout: 5000 });
      assert.match(await page.locator('[data-fb-as="objectify"]').getAttribute('title'), /바꾸지 않은 그림 1개 모두/);
      await page.locator('[data-fb-as="objectify"]').click();
      await page.waitForFunction(() => window.__chromeQuick.length === 1, null, { timeout: 30000 });
      const sent = await page.evaluate(() => window.__chromeQuick[0]);
      assert.equal(sent.kind, 'image'); assert.match(sent.prompt, /편집 가능한 객체/);

      // 8) 파일 닫기: 저장하지 않은 변경이 있으면 묻는다 — 취소면 그대로, 「저장하지 않고 닫기」면 빈 시험지.
      await page.waitForFunction(() => document.querySelector('#rhwp-exam-workspace').getAttribute('aria-busy') !== 'true');
      await h.action(page, 'close-document');
      const dialog = page.locator('.exam-close-document-dialog');
      await dialog.waitFor();
      await dialog.locator('.cd-btn[data-role="cancel"]').click(); await h.idle(page);
      assert.match(await inPage(page, 'return text();'), /문항 1 줄입니다/);
      await h.action(page, 'close-document');
      await dialog.waitFor(); await dialog.locator('.cd-btn[data-role="discard"]').click(); await h.idle(page);
      await page.waitForFunction(() => document.querySelector('#rhwp-exam-workspace').getAttribute('aria-busy') !== 'true');
      assert.equal((await inPage(page, 'return text();')).trim(), '');
      assert.equal(await page.locator('#rhwp-exam-workspace').getAttribute('data-document-name'), '제목 없음');
      // 빈 시험지는 묻지 않고 「닫을 시험지가 없습니다」.
      await h.action(page, 'close-document'); await h.idle(page);
      assert.equal(await dialog.count(), 0);
      assert.match(await page.locator('#exam-status').textContent(), /닫을 시험지가 없습니다/);

      if (engine === webkit && process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'hwp-chrome-webkit.png') });
      // 9) 좁은 창: 닫기 단추는 화면 안, 700px 이하에서는 쪽·배율 단추 대신 도구 모음 안 「보기」로 닿는다.
      for (const width of [720, 390]) {
        await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(200);
        const right = await page.locator('[data-exam-action="close"]').evaluate(n => n.getBoundingClientRect().right);
        assert.ok(right <= width, `닫기 단추가 화면 안(${width}px): ${right}`);
      }
      await page.locator('[data-exam-menu="tools"]').click();
      await page.locator('#exam-tools-menu [data-chrome-zoom="fitWidth"]').click(); await h.idle(page);
      assert.equal(await page.evaluate(() => window.fiveEHwpPalette.native.bridge().input.viewportManager.getZoomFitMode()), 'fitWidth');
      await page.setViewportSize({ width: 1440, height: 900 });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
});
