// 11-20 시안 「시험지 통째로 변환」(시험지통째변환/index.html 태그 1~6): 5E 라이브러리 PDF 보기에서 평가원·학평 시험지 PDF 하나를 열고
// 「시험지 통째로 변환」 → 한 줄 확인 → 5E_hwp 새 시험지(12-08 9162eec1 직행: 문항 카드·5E_exam 시트를 거치지 않고 3단계 로딩 뒤 수능 양식 HWPX가 5E_hwp에서 열린다).
// 평가원: 2026학년도 수능 물리학Ⅰ 20문항. 학평: 2026학년도 10월 학평 물리학Ⅰ 20문항 — 둘 다 같은 5E_hwp 직행 길(문항 번호 순서·그림 문항 처리 세부는 test-exampool-whole-convert-fixes.mjs가 맡는다).
// 실제 5E 공유 자료(게이트웨이)와 미리 변환한 문항(5e-exam-pdf)을 받는다(인터넷 필요).
const { openLibrary } = require('./helpers/workspace-shortcuts.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const URL_ = process.env.PREVIEW_URL || process.env.EXAM_URL;

async function openPdf(page, name) {
  await openLibrary(page);
  const ui = page.locator('.unified-library-overlay').last();
  await ui.locator('[data-unilib-type="pdf"]').click();
  const title = name === 'p1_2026_11' ? '물리1 26년 수능' : '물리1 26년 10월 학평';
  await require('./helpers/library-query.cjs').setLibraryQuery(ui, name);
  await ui.locator('[data-result-id]').filter({hasText:title}).first().click();
  await ui.locator('[data-unilib-whole]').waitFor({ state: 'visible', timeout: 60_000 });
  return ui;
}

const sheetFrame = page => page.frames().find(f => f.url().includes('/assets/exampool/sheet/index.html'));
async function waitSheet(page) {
  await page.waitForFunction(() => document.querySelector('#exampool-sheet-workspace iframe')?.contentDocument?.querySelector('#status'), null, { timeout: 120_000 });
  return sheetFrame(page);
}
// 저장소(IndexedDB)에 저장된 시험지: 이름 · 문항 수 · 각 문항의 원래 번호(근거 「원본 기출 · … n번」) · 그림 문항인지.
async function storedExam(page, title) {
  return sheetFrame(page).evaluate(async (title) => {
    const db = await new Promise((r, j) => { const o = indexedDB.open('5e-exampool-structure'); o.onsuccess = () => r(o.result); o.onerror = () => j(o.error); });
    const d = await new Promise(r => { const g = db.transaction('state').objectStore('state').get('draft'); g.onsuccess = () => r(g.result); });
    db.close();
    const exams = (d?.exams || []).filter(e => e.title === title);
    if (exams.length !== 1) return { count: exams.length };
    const qs = exams[0].items.map(id => d.questions.find(q => q.id === id));
    return { count: 1, items: qs.map(q => ({ no: Number(/(\d+)번$/.exec(q?.references?.[0]?.label || '')?.[1]), number: q?.number,
      image: q?.blocks?.length === 1 && q.blocks[0].kind === 'figure' && /^data:image\//.test(q.blocks[0].figure?.data || '') && /^기출 그림/.test(q.source || ''),
      figureOnly: q?.figureOnly === true, points: q?.points })) };
  }, title);
}
async function waitStored(page, title, test, what) {
  const until = Date.now() + 120_000; let last;
  while (Date.now() < until) { try { last = await storedExam(page, title); if (test(last)) return last; } catch (error) { last = String(error); } await page.waitForTimeout(500); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
}
const order = items => items.map(i => i.no);
const range = n => Array.from({ length: n }, (_, i) => i + 1);

// 직행 변환이 끝날 때까지: 로딩 오버레이(.whl-back)가 20/20 완료로 떴다가 닫히고, 5E_hwp가 앞에 열려 「시험지를 열었습니다」 안내가 뜬다.
async function waitHwpOpened(page, title, total) {
  await page.waitForFunction(({ title, total }) => {
    const card = document.querySelector('.whl-back');
    return card && card.hidden && card.innerText.includes(title) && card.innerText.includes(`${total}/${total} 완료`)
      && document.querySelector('#rhwp-exam-workspace') && !document.querySelector('#rhwp-exam-workspace').hidden
      && document.body.innerText.includes('시험지를 열었습니다');
  }, { title, total }, { timeout: 180_000 });
}

(async () => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    const evidence = process.env.EVIDENCE_DIR ? path.join(process.env.EVIDENCE_DIR, engine.name()) : null;
    if (evidence) fs.mkdirSync(evidence, { recursive: true });
    const shot = async (page, name) => { if (evidence) await page.screenshot({ path: path.join(evidence, `${name}.png`) }); };
    try {
      // ── 평가원 ──
      {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage(), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { for (const p of ['', '5e.preview:']) localStorage.setItem(`${p}5e.tutorial.bannerSeen`, 'true'); });
        await page.goto(URL_);
        const ui = await openPdf(page, 'p1_2026_11');
        const whole = ui.locator('[data-unilib-whole]');
        assert.equal(await whole.textContent(), '시험지 통째로 변환');
        const box = await whole.boundingBox(), row = await ui.locator('.unilib-actions').boundingBox();
        assert.ok(Math.abs(box.width - row.width) < 2, `${engine.name()}: 한 줄 전체 폭 (${box.width} / ${row.width})`);
        await shot(page, '1-pdf');
        // 확인 줄: Esc는 확인만 닫는다(라이브러리 창은 그대로).
        await whole.click();
        const confirm = ui.locator('[data-unilib-whole-confirm]');
        await confirm.waitFor({ state: 'visible', timeout: 90000 }).catch(async error => { console.error(await ui.locator('[data-unilib-status]').textContent(), await whole.isDisabled()); throw error; });
        assert.equal(await whole.isVisible(), false, '단추 자리가 확인 줄로 바뀐다');
        assert.match(await confirm.innerText(), /2026학년도 수능 물리학Ⅰ 20문항 → 5E_hwp 새 시험지 · 약 10초/);
        assert.deepEqual(await confirm.locator('button').allTextContents(), ['취소', '변환']);
        await shot(page, '2-confirm');
        await page.keyboard.press('Escape');
        await whole.waitFor({ state: 'visible' });
        assert.equal(await ui.isVisible(), true, 'Esc는 라이브러리를 닫지 않는다');
        // Enter = 변환
        await whole.click();
        await confirm.locator('[data-unilib-whole-go]').waitFor({ state: 'visible' });
        await page.keyboard.press('Enter');
        await waitHwpOpened(page, '2026학년도 수능 물리학Ⅰ', 20);
        await shot(page, '3-hwp-opened');
        assert.equal(await page.locator('#exampool-sheet-workspace').evaluate(el => el.hidden || !el.offsetParent), true, '문항 시트는 거치지 않는다');
        assert.deepEqual(errors, [], `${engine.name()}: page errors`);
        await context.close();
      }
      // ── 학평 ──
      {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage(), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { for (const p of ['', '5e.preview:']) localStorage.setItem(`${p}5e.tutorial.bannerSeen`, 'true'); });
        await page.goto(URL_);
        const ui = await openPdf(page, 'p1_2026_10');
        await ui.locator('[data-unilib-whole]').click();
        const confirm = ui.locator('[data-unilib-whole-confirm]');
        await confirm.waitFor({ state: 'visible', timeout: 90000 }).catch(async error => { console.error(await ui.locator('[data-unilib-status]').textContent(), await whole.isDisabled()); throw error; });
        const text = await confirm.innerText();
        assert.match(text, /2026학년도 10월 학평 물리학Ⅰ 20문항 → 5E_hwp 새 시험지/);
        assert.equal(await confirm.locator('[data-unilib-whole-go]').textContent(), '변환');
        await shot(page, '5-hak-confirm');
        await confirm.locator('[data-unilib-whole-go]').click();
        await waitHwpOpened(page, '2026학년도 10월 학평 물리학Ⅰ', 20);
        await shot(page, '6-hak-hwp-opened');
        assert.deepEqual(errors, [], `${engine.name()}: page errors`);
        await context.close();
      }
      // ── 시험지가 아니면 단추가 없다(교과서·여러 파일) ──
      {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        await page.addInitScript(() => { for (const p of ['', '5e.preview:']) localStorage.setItem(`${p}5e.tutorial.bannerSeen`, 'true'); });
        await page.goto(URL_);
        await openLibrary(page);
        const ui = page.locator('.unified-library-overlay').last();
        // 12-08(437b4ed8): PDF 보기에서 고른 결과의 출처가 시험지면 여러 파일이 켜져 있어도 단추가 보인다. 그래서 「여러 파일이면 안 보인다」 대신
        // 「PDF 보기가 아니면(전체 종류) 안 보인다」를 확인하고, PDF 보기로 바꾸면 보인다.
        assert.equal(await ui.locator('[data-unilib-whole]').isVisible(), false, 'PDF 보기가 아니면 안 보인다');
        await ui.locator('[data-unilib-type="pdf"]').click();
        await ui.locator('[data-unilib-whole]').waitFor({ state: 'visible', timeout: 30_000 });
        await ui.locator('[data-unilib-type="all"]').click();
        await ui.locator('[data-unilib-whole]').waitFor({ state: 'hidden', timeout: 30_000 });
        await context.close();
      }
      // ── Lite: 보내기처럼 단추 자체를 숨긴다 ──
      {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        await page.addInitScript(() => { for (const p of ['', '5e.preview:']) localStorage.setItem(`${p}5e.tutorial.bannerSeen`, 'true'); });
        await page.goto(URL_);
        const ui = await openPdf(page, 'p1_2026_11');
        await page.evaluate(() => { document.documentElement.dataset.mode = 'lite'; });
        assert.equal(await ui.locator('[data-unilib-whole]').isVisible(), false, 'Lite에서는 「시험지 통째로 변환」이 안 보인다');
        assert.equal(await ui.locator('[data-unilib-send]').isVisible(), false, 'Lite에서는 보내기도 안 보인다');
        await context.close();
      }
      console.log(`${engine.name()}: whole-exam conversion ok`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
