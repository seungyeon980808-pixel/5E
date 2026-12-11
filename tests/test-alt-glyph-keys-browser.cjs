// 12-11 원칙 ⑤: 맥에서 ⌥+글자는 특수 글자를 친다(⌥O ø · ⌥G © · ⌥I ˆ · ⌥P π · ⌥V √).
// 5E는 이 키를 단축키로 쓰거나 썼으므로(⌥G 그래프 · ⌥I AI 이미지 · ⌥P 내보내기 · ⌥V 클립보드 · 옛 ⌥O 오브젝트),
// 글 입력칸에 초점이 있을 때 눌러도 이상한 글자가 들어가지 않아야 한다.
// 세 곳: 하네스 대화 입력칸 · image 텍스트 객체 편집 · exam 문항 카드 글 칸.
// 맥 자판을 그대로 흉내 내려고 CDP로 「key=ø, code=KeyO, ⌥, text=ø」 키를 보낸다(막지 않으면 브라우저가 글자를 넣는다). 크롬만.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const KEYS = [['KeyO', 'ø', 79], ['KeyG', '©', 71], ['KeyI', 'ˆ', 73], ['KeyP', 'π', 80], ['KeyV', '√', 86]];
const GLYPHS = /[ø©ˆπ√]/;

async function altKeys(page) {
  const cdp = await page.context().newCDPSession(page);
  for (const [code, text, vk] of KEYS) {
    const base = { modifiers: 1, key: text, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text, unmodifiedText: code.slice(3).toLowerCase(), ...base });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await page.waitForTimeout(150);
    // ⌥V는 클립보드를, ⌥P는 내보내기 창을 열 수 있다 — 글자 검사가 목적이므로 닫고 입력칸으로 돌아간다.
    await page.evaluate(() => { window.fiveEClipboard?.close?.(); document.querySelector('#export-overlay:not([hidden]) [data-close], #export-overlay:not([hidden]) .modal-close')?.click(); });
  }
  await cdp.detach();
}

(async () => {
  if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== 'chromium') { console.log('SKIP alt glyph keys (크롬만 — CDP 키)'); return; }
  const bad = [];
  await h.withServer(async origin => {
    const browser = await chromium.launch();
    try {
      // ① 하네스 대화 입력칸(첫 화면 입력칸)
      {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { try { localStorage.setItem('5e.harness', '1'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); } catch {} });
        await page.goto(origin + '/?harness=1', { waitUntil: 'load' });
        await page.waitForFunction(() => !!document.querySelector('#harness-workspace iframe')?.contentDocument?.querySelector('#homeIn'));
        const hx = page.frames().find(f => /assets\/harness\/index\.html/.test(f.url()));
        await hx.waitForSelector('#homeIn', { state: 'visible' });
        await hx.click('#homeIn'); await page.keyboard.type('ab');
        await altKeys(page);
        await hx.focus('#homeIn'); await page.keyboard.type('c');
        const v = await hx.locator('#homeIn').inputValue();
        if (GLYPHS.test(v)) bad.push(`하네스 입력칸에 글자가 들어감: ${JSON.stringify(v)}`);
        if (v !== 'abc') bad.push(`하네스 입력칸 글이 바뀜: ${JSON.stringify(v)}`);
        if (errors.length) bad.push(`하네스 페이지 오류: ${errors.join(' / ')}`);
        await page.close();
      }
      // ② image 텍스트 객체 편집
      {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await h.navigate(page, origin + '/?mode=pro&mobile=0'); await h.ready(page);
        await page.locator('#canvas').click({ position: { x: 650, y: 350 } });
        await page.keyboard.press('t');
        await page.locator('#canvas').click({ position: { x: 650, y: 350 } });
        const editor = page.locator('.unified-text-editor');
        await editor.waitFor({ state: 'visible' });
        const source = editor.locator('textarea').first();
        await source.click(); await page.keyboard.type('ab');
        await altKeys(page);
        await source.focus(); await page.keyboard.type('c');
        const v = await source.inputValue();
        if (GLYPHS.test(v)) bad.push(`텍스트 객체 편집에 글자가 들어감: ${JSON.stringify(v)}`);
        if (v !== 'abc') bad.push(`텍스트 객체 글이 바뀜: ${JSON.stringify(v)}`);
        if (errors.length) bad.push(`image 페이지 오류: ${errors.join(' / ')}`);
        await page.close();
      }
      // ③ exam 문항 카드 글 칸(발문)
      {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        page.setDefaultTimeout(60000);
        await h.navigate(page, origin + '/?mode=pro&mobile=0'); await h.ready(page);
        await page.locator('.app-switch-image [data-app-switch="exam"]').evaluate(b => b.click());
        const sheet = await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
        await sheet.waitForSelector('.pool-nav [data-pool="drafting"]');
        await sheet.waitForFunction(() => document.querySelector('#status').textContent !== '준비 중');
        const q = await sheet.evaluate(async () => { const { questionFromShape } = await import('./templates.js'); const q = questionFromShape({ form: 'single', struct: 'big' }, '1'); q.ask = ''; return q; });
        await sheet.setInputFiles('#excel-file', { name: 'one.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: '5e-question-sheet-v2', questions: [q], documents: [] })) });
        await sheet.waitForSelector('#import-dialog[open]'); await sheet.check('input[name="import-mode"][value="update"]'); await sheet.click('#apply-import');
        await sheet.waitForFunction(id => [...document.querySelectorAll('[data-open-card]')].some(el => el.dataset.openCard === id && el.getClientRects().length), q.id);
        await sheet.evaluate(id => [...document.querySelectorAll('[data-open-card]')].find(el => el.dataset.openCard === id && el.getClientRects().length).click(), q.id);
        await sheet.waitForSelector('#card-view:not([hidden]) #cv-ask + .eq-ce');
        await sheet.click('#cv-ask + .eq-ce'); await page.keyboard.type('ab');
        await altKeys(page);
        await sheet.click('#cv-ask + .eq-ce'); await page.keyboard.press('End'); await page.keyboard.type('c');
        await sheet.waitForTimeout(400);
        const v = await sheet.locator('#cv-ask').inputValue();
        if (GLYPHS.test(v)) bad.push(`exam 카드 발문에 글자가 들어감: ${JSON.stringify(v)}`);
        if (v !== 'abc') bad.push(`exam 카드 발문 글이 바뀜: ${JSON.stringify(v)}`);
        if (errors.length) bad.push(`exam 페이지 오류: ${errors.join(' / ')}`);
        await page.close();
      }
    } finally { await browser.close(); }
  });
  assert.deepEqual(bad, [], bad.join('\n'));
  console.log('PASS alt glyph keys chromium');
})().catch(error => { console.error(error); process.exitCode = 1; });
