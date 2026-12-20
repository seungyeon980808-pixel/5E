const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pw = require('playwright');

const out = process.env.EVIDENCE_DIR;
if (!out) throw new Error('EVIDENCE_DIR required');
fs.mkdirSync(out, { recursive: true });
const baseUrl = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';

(async () => {
  // Generate synthetic PDF fixtures (never fake text-drawn canvases).
  const gen = await pw.chromium.launch();
  const fpage = await gen.newPage();
  await fpage.setContent('<style>section{break-after:page;font:24px sans-serif}</style><section>2022 FIXTURE 표지</section><section>[12물리01-01] 2022 첫째 성취기준</section><section>[12물리01-02] 2022 둘째 성취기준</section>');
  const pdf2022 = path.join(out, 'fixture-2022.pdf');
  await fpage.pdf({ path: pdf2022 });
  await fpage.setContent('<style>section{break-after:page;font:24px sans-serif}</style><section>2015 FIXTURE 표지</section><section>[12물리Ⅰ01-01] 2015 첫째 성취기준</section><section>[12물리Ⅰ01-02] 2015 둘째 성취기준</section>');
  const pdf2015 = path.join(out, 'fixture-2015.pdf');
  await fpage.pdf({ path: pdf2015 });
  await gen.close();
  const bytes2022 = fs.readFileSync(pdf2022);

  const report = { pass: true, checks: {} };
  const browser = await pw.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 960 }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    // ── Check 1: Curriculum 2022/2015 official PDF auto-link + reuse + no fake original ──
    await page.route('**/assets/harness/data/2022-science.pdf', route => {
      route.fulfill({ status: 200, contentType: 'application/pdf', body: bytes2022 });
    });
    await page.route('**/assets/harness/data/2015-science.pdf', route => {
      route.abort();
    });
    await page.goto(new URL('assets/harness/index.html', baseUrl).href);
    await page.waitForFunction(() => window.__harness?.work);
    // Clear any leftover IndexedDB cache from earlier runs.
    await page.evaluate(async () => {
      const { clearCachedCurriculumPdf } = await import('./curriculum-source.js');
      await clearCachedCurriculumPdf('2022');
      await clearCachedCurriculumPdf('2015');
      const h = window.__harness;
      h.work.chat.push({ role: 'ai', text: '[근거:12물리01-01] [근거:12물리01-02] [근거:12물리Ⅰ01-01] [근거:12물리Ⅰ01-02]', at: new Date().toISOString() });
      h.showView('work'); h.render();
    });

    // 1a) 2022 auto-links official PDF without file picker.
    await page.locator('[data-std="12물리01-01"]').click();
    await page.locator('#citePop [data-curriculum-pdf]').first().click();
    const d2022 = page.getByRole('dialog', { name: /2022 개정 교육과정 원문 PDF/ });
    await d2022.locator('canvas:visible').waitFor({ timeout: 15000 });
    assert.match(await d2022.locator('[role=status]').innerText(), /2쪽 · 일치 1\/1/);
    await d2022.getByText('닫기', { exact: true }).click();

    // 1b) Reuse cached 2022 PDF even when network is offline & across reload.
    await page.unroute('**/assets/harness/data/2022-science.pdf');
    await page.route('**/assets/harness/data/2022-science.pdf', route => route.abort());
    await page.reload();
    await page.waitForFunction(() => window.__harness?.work);
    await page.evaluate(() => {
      const h = window.__harness;
      h.work.chat.push({ role: 'ai', text: '[근거:12물리01-02] [근거:12물리Ⅰ01-01] [근거:12물리Ⅰ01-02]', at: new Date().toISOString() });
      h.showView('work'); h.render();
    });
    await page.locator('[data-std="12물리01-02"]').click();
    await page.locator('#citePop [data-curriculum-pdf]').first().click();
    const d2022Reload = page.getByRole('dialog', { name: /2022 개정 교육과정 원문 PDF/ });
    await d2022Reload.locator('canvas:visible').waitFor({ timeout: 15000 });
    assert.match(await d2022Reload.locator('[role=status]').innerText(), /3쪽 · 일치 1\/1/);
    await d2022Reload.getByText('닫기', { exact: true }).click();

    // 1c) 2015 fails official auto-link -> NO fake canvas -> user picks once -> reused on second code!
    await page.locator('[data-std="12물리Ⅰ01-01"]').click();
    await page.locator('#citePop [data-curriculum-pdf]').first().click();
    const d2015 = page.getByRole('dialog', { name: /2015 개정 교육과정 원문 PDF/ });
    await d2015.locator('[role=status]').filter({ hasText: '자동 연결하지 못했습니다' }).waitFor({ timeout: 10000 });
    assert.equal(await d2015.locator('canvas').isVisible(), false);
    await d2015.locator('input[type=file]').setInputFiles(pdf2015);
    await d2015.locator('canvas:visible').waitFor({ timeout: 15000 });
    assert.match(await d2015.locator('[role=status]').innerText(), /2쪽 · 일치 1\/1/);
    await d2015.getByText('닫기', { exact: true }).click();

    await page.locator('[data-std="12물리Ⅰ01-02"]').click();
    await page.locator('#citePop [data-curriculum-pdf]').first().click();
    const d2015Reuse = page.getByRole('dialog', { name: /2015 개정 교육과정 원문 PDF/ });
    await d2015Reuse.locator('canvas:visible').waitFor({ timeout: 15000 });
    assert.match(await d2015Reuse.locator('[role=status]').innerText(), /3쪽 · 일치 1\/1/);
    await d2015Reuse.getByText('닫기', { exact: true }).click();
    report.checks.curriculumAutoLinkAndReuse = { pass: true };

    // ── Check 2: Harness figure drawing unified loading UI ──
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'assets/harness/view/paper.js'), 'utf8');
    const figFnMatch = appSrc.match(/function figureHtml[\s\S]*?\n\}/);
    assert.ok(figFnMatch && figFnMatch[0].includes('class="drawing ir-loading"'), 'figureHtml must emit drawing ir-loading');
    await page.evaluate(async () => {
      const h = window.__harness;
      const { newQuestion } = await import('../exampool/sheet/model.js');
      const { syncLoading } = await import('./inline-review.js');
      const q = newQuestion('1');
      q.ask = '물체의 운동을 설명하시오.';
      q.blocks = [
        { id: 'b1', kind: 'text', text: '그림은 등가속도 운동을 나타낸 것이다. 가속도는 일정하다.' },
        { id: 'b2', kind: 'figure', label: '그림 (가)' },
      ];
      h.X.addQuestion(h.work, q);
      h.showView('work');
      h.render();
      document.querySelector('#seg [data-tab="review"]').click();
      // Replace the idle figslot with the exact drawing markup emitted by figureHtml during drawingQ.
      const slot = document.querySelector('#t-review [data-figslot]');
      slot.outerHTML = `<div class="drawing ir-loading" role="status" aria-live="polite" data-figslot="${q.id}|b2"><span class="sr-only">그림 (가) · 그리는 중…</span></div>`;
      syncLoading();
    });
    await page.waitForFunction(() => document.querySelector('#rp').getBoundingClientRect().width > 300, null, { timeout: 5000 });
    await page.locator('.drawing.ir-loading .ai-loading-frame').first().waitFor({ state: 'visible', timeout: 10000 });
    const loadingInfo = await page.locator('.drawing.ir-loading').first().evaluate(el => {
      const frame = el.querySelector('.ai-loading-frame');
      const stages = el.querySelectorAll('.ai-loading-stage');
      const mark = el.querySelector('.rs-mark');
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const fr = frame.getBoundingClientRect();
      return {
        hasFrame: !!frame,
        hasMark: !!mark,
        stageCount: stages.length,
        bgImage: cs.backgroundImage,
        box: { w: Math.round(r.width), h: Math.round(r.height) },
        frameBox: { w: Math.round(fr.width), h: Math.round(fr.height) },
        parentW: Math.round(el.parentElement.getBoundingClientRect().width),
        rpW: Math.round(document.querySelector('#rp').getBoundingClientRect().width),
        rpClass: document.querySelector('#rp').className,
        parentTag: el.parentElement.tagName + '.' + el.parentElement.className,
      };
    });
    assert.equal(loadingInfo.hasFrame, true);
    assert.equal(loadingInfo.hasMark, true);
    assert.equal(loadingInfo.stageCount, 4);
    assert.equal(loadingInfo.bgImage, 'none');
    assert.ok(loadingInfo.frameBox.w > 100 && loadingInfo.frameBox.h >= 120, JSON.stringify(loadingInfo));
    const host = page.locator('.drawing.ir-loading').first();
    for (const width of [246, 388, 550]) {
      await host.evaluate((el, w) => { el.style.width = w+'px'; }, width);
      await page.waitForFunction(() => document.querySelector('.drawing.ir-loading .ai-loading-frame')?.style.top);
      const edges = await host.evaluate(async el => {
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const box = el.getBoundingClientRect(), frame = el.querySelector('.ai-loading-frame').getBoundingClientRect();
        const stages = el.querySelector('.ai-loading-stages').getBoundingClientRect();
        return [frame.left-box.left,frame.top-box.top,box.right-frame.right,box.bottom-frame.bottom,box.bottom-stages.bottom];
      });
      assert.ok(edges.slice(0,4).every(x=>x>=0 && x<=2) && edges[4]>=10, JSON.stringify({width,edges}));
    }
    await host.evaluate(el=>el.style.removeProperty('width'));
    await page.screenshot({ path: path.join(out, 'harness-unified-loading.png') });
    report.checks.harnessUnifiedLoading = { pass: true, loadingInfo };

    // 연속 편집 중 새 문항이 추가되어도 입력과 저장 데이터가 같은지 검사한다.
    const promptCell = page.locator('#t-review p:not(.q)[data-cell$="|ask"]').first();
    const blockCell = page.locator('#t-review [data-cell*="|block:"]').first();
    for (const [cell, text] of [[blockCell, '물체가 등가속도 운동을 한다.'], [promptCell, '가속도의 방향은?']]) {
      await cell.dblclick({position:{x:10,y:8},timeout:3000});
      const input = cell.locator('.eq-ce');
      await input.fill(text, {timeout: 3000});
      await input.press('Control+Enter');
      await input.waitFor({state:'detached',timeout:2000});
      assert.ok((await cell.innerText()).includes(text));
    }
    await promptCell.click();
    await page.evaluate(()=>window.__harness.render());
    const panel = page.locator('.ir-box');
    await panel.getByText('직접 수정',{exact:true}).click({timeout:2500});
    await panel.locator('textarea').fill('물체의 가속도는?');
    await page.evaluate(()=>window.__harness.render());
    await panel.getByText('수정 반영',{exact:true}).click({timeout:2500});
    assert.ok((await promptCell.innerText()).includes('물체의 가속도는?'));
    assert.equal(await page.evaluate(()=>window.__harness.work.questions.at(-1).ask),'물체의 가속도는?');
    report.checks.continuousEdit = {pass:true};
    // ── Check 5: Comment & theme tokens across all 3 themes ──
    const themeResults = {};
    for (const [label, theme, palette] of [['light', 'light', 'classic'], ['dark-classic', 'dark', 'classic'], ['dark-graphite', 'dark', 'graphite']]) {
      await page.evaluate(([t, p]) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.dataset.palette = p;
      }, [theme, palette]);
      await page.locator('#t-review .kq [data-cell]').first().click();
      await page.locator('.ir-box').waitFor({ timeout: 5000 });
      const style = await page.evaluate(() => {
        const box = document.querySelector('.ir-box');
        const pathEl = document.querySelector('.ir-link path');
        const root = getComputedStyle(document.documentElement);
        const bs = getComputedStyle(box);
        const ps = pathEl ? getComputedStyle(pathEl) : null;
        return {
          bg: bs.backgroundColor,
          color: bs.color,
          font: bs.fontFamily,
          borderRadius: bs.borderRadius,
          linkStroke: ps?.stroke || null,
          dsRaise: root.getPropertyValue('--ds-raise').trim(),
          dsAccent: root.getPropertyValue('--ds-accent').trim(),
        };
      });
      assert.ok(style.font.includes('IBM Plex Sans KR') || style.font.includes('Apple SD Gothic Neo') || style.font.includes('sans-serif'));
      assert.notEqual(style.linkStroke, 'rgb(73, 148, 223)', 'inline-review link should use --ds-accent, not hardcoded #4994df');
      themeResults[label] = style;
      await page.keyboard.press('Escape');
    }
    report.checks.commentCommonTheme = { pass: true, themeResults };

    // ── Check 3: Clipboard sidebar count badge alignment (expanded row-center + collapsed safe) ──
    const mainPage = await context.newPage();
    mainPage.on('pageerror', e => errors.push(e.message));
    await mainPage.goto(new URL('?harness=1', baseUrl).href);
    await mainPage.waitForFunction(() => !!window.fiveEClipboard && !!window.fiveEClipUi);
    const frame = mainPage.frameLocator('#harness-workspace iframe');
    await frame.locator('#bClip').waitFor();
    await mainPage.evaluate(async () => {
      const { clipAdd } = await import('/js/drawer.js?v=1.7.0-four-session-integration');
      const c = document.createElement('canvas'); c.width = 80; c.height = 60;
      c.getContext('2d').fillRect(5, 5, 40, 30);
      await clipAdd({ src: c.toDataURL(), w: 80, h: 60, name: '배지 정렬 검사' });
      await window.fiveEClipboard.refresh();
    });
    // Expanded check
    await frame.locator('#app').evaluate(el => el.classList.remove('side-off'));
    await frame.locator('#bClip .clip-hbtn-n').waitFor({ state: 'visible' });
    const expandedBadge = await mainPage.evaluate(() => {
      const doc = document.querySelector('#harness-workspace iframe').contentDocument;
      const btn = doc.querySelector('#bClip');
      const badge = btn.querySelector('.clip-hbtn-n');
      const kbd = btn.querySelector('kbd');
      const br = btn.getBoundingClientRect(), r = badge.getBoundingClientRect(), kr = kbd.getBoundingClientRect();
      return {
        position: doc.defaultView.getComputedStyle(badge).position,
        centerDy: Math.abs((r.top + r.height / 2) - (br.top + br.height / 2)),
        contained: r.left >= br.left && r.right <= br.right && r.top >= br.top && r.bottom <= br.bottom,
        overlapsKbd: !(r.right <= kr.left || r.left >= kr.right || r.bottom <= kr.top || r.top >= kr.bottom),
      };
    });
    assert.equal(expandedBadge.position, 'static');
    assert.ok(expandedBadge.centerDy <= 1.5, JSON.stringify(expandedBadge));
    assert.equal(expandedBadge.contained, true);
    assert.equal(expandedBadge.overlapsKbd, false);

    // Collapsed check
    await frame.locator('#app').evaluate(el => el.classList.add('side-off'));
    await mainPage.waitForTimeout(200);
    const collapsedBadge = await mainPage.evaluate(() => {
      const doc = document.querySelector('#harness-workspace iframe').contentDocument;
      const btn = doc.querySelector('#bClip');
      const badge = btn.querySelector('.clip-hbtn-n');
      const br = btn.getBoundingClientRect(), r = badge.getBoundingClientRect();
      return {
        position: doc.defaultView.getComputedStyle(badge).position,
        contained: r.left >= br.left && r.right <= br.right && r.top >= br.top && r.bottom <= br.bottom,
        width: r.width,
        height: r.height,
      };
    });
    assert.equal(collapsedBadge.position, 'absolute');
    assert.equal(collapsedBadge.contained, true);
    assert.ok(collapsedBadge.width > 0 && collapsedBadge.height > 0);
    report.checks.sidebarBadgeAlignment = { pass: true, expandedBadge, collapsedBadge };

    // ── Check 4: AI panel unmodified original save & copy motion ──
    const aiPage = await context.newPage();
    aiPage.on('pageerror', e => errors.push(e.message));
    await aiPage.goto(new URL('?start=0', baseUrl).href);
    await aiPage.waitForSelector('#file-menu-btn', { timeout: 15000 });
    const origPng = await aiPage.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 96; c.height = 64;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#224466'; ctx.fillRect(0, 0, 96, 64);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(16, 16, 40, 24);
      return c.toDataURL('image/png');
    });
    const sourceFile = path.join(out, 'ai-unmodified-source.png');
    fs.writeFileSync(sourceFile, Buffer.from(origPng.split(',')[1], 'base64'));
    await aiPage.locator('#file-menu-btn').click();
    await aiPage.locator('#image-import').click();
    const chooser = aiPage.waitForEvent('filechooser');
    await aiPage.locator('[data-mode="single-page"]').click();
    await (await chooser).setFiles(sourceFile);
    await aiPage.waitForFunction(() => document.querySelectorAll('#canvas image').length === 1);
    await aiPage.locator('#ai-image-install-open').click();
    await aiPage.locator('#ai-image-panel').waitFor({ state: 'visible', timeout: 10000 });
    await aiPage.waitForFunction(() => document.querySelector('#ai-image-panel .ai-preview-stage > img')?.naturalWidth > 0);
    assert.equal(await aiPage.locator('#ai-image-panel').getAttribute('data-ai-result-count'), '0');
    const saveBtn = aiPage.locator('#ai-image-panel [data-ai-save-selected]');
    const copyBtn = aiPage.locator('#ai-image-panel [data-ai-copy-selected]');
    await saveBtn.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await saveBtn.isDisabled(), false, '미수정 원본 상태에서도 저장 버튼이 활성화되어야 함');
    assert.equal(await copyBtn.isDisabled(), false, '미수정 원본 상태에서도 복사 버튼이 활성화되어야 함');
    const dlPromise = aiPage.waitForEvent('download');
    await saveBtn.click();
    const dl = await dlPromise;
    const savedPath = path.join(out, 'ai-panel-unmodified-save.png');
    await dl.saveAs(savedPath);
    assert.deepEqual(fs.readFileSync(savedPath), fs.readFileSync(sourceFile));
    // Also verify unmodified copy triggers scan/fly motion.
    await aiPage.evaluate(() => { window.fiveEDesktop = { writeClipboardImage: async () => ({ ok: true }) }; });
    await copyBtn.click();
    await aiPage.waitForFunction(() => !!document.querySelector('.cbs-ghost,.cbs-flash'), null, { timeout: 5000 });
    report.checks.unmodifiedAiPanelSaveAndCopyMotion = { pass: true, file: dl.suggestedFilename() };

    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'neon-ui-fixes.json'), JSON.stringify(report, null, 2));
    console.log('ALL 5 NEON UI FIXES VERIFIED PASS');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
