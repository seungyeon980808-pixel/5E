// 12-12: 하네스 옆줄 대화 목록 — 줄 오른쪽 ⋯ / 우클릭 메뉴(Claude 앱 세션 메뉴처럼).
// 고정(P) → 「고정」 머리 아래 맨 위, 이름 변경(R·두 번 누르기) → 줄 안에서 바로, 보관(A) → 맨 아래 「보관함 (n)」에서 꺼내기,
// 복제(F) → 「… 사본」, 삭제 → 확인 한 번 + 되돌리기. 새로 고침 뒤에도 남는지까지 왕복한다.
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  for (const name of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[name].launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => { localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); });
      const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
      const url = base + (base.includes('?') ? '&' : '?') + 'harness=1';
      const frame = async () => {
        await page.waitForFunction(() => !!document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.X);
        return page.frames().find(f => /assets\/harness\/index\.html/.test(f.url()));
      };
      await page.goto(url, { waitUntil: 'networkidle' });
      let f = await frame();
      // 시험지 셋(가·나·다)을 저장소에 넣고 다시 연다.
      await f.evaluate(async () => {
        const X = window.__harness.X, at = new Date().toISOString();
        const mk = t => { const w = X.newExamset({ title: t }); w.meta.title = t; w.chat.push({ role: 'me', text: '안녕', at }); return w; };
        const ws = ['가 시험지', '나 시험지', '다 시험지'].map(mk);
        const db = await new Promise((res, rej) => { const r = indexedDB.open('5e-harness', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        const put = (k, v) => new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); });
        for (const w of ws) await put('work:' + w.projectId, w);
        await put('list', ws.map(w => ({ id: w.projectId, title: w.meta.title, head: 'v0.0', stage: 'design', at, empty: false, n: 0 })));
        await put('last', ws[0].projectId);
        localStorage.removeItem('5e.harness.side');
      });
      await page.reload({ waitUntil: 'networkidle' });
      f = await frame();
      await f.waitForSelector('#examList .xrow >> nth=2');
      const titles = () => f.$$eval('#examList > .xrow:not(.arch) .exam', bs => bs.map(b => b.firstChild.textContent));
      const row = t => f.locator('#examList .xrow', { has: f.locator('.exam', { hasText: t }) }).first();
      const menuOpen = () => f.$eval('#sideMenu', m => !m.hidden);
      const openMenuOf = async t => { await row(t).hover(); await row(t).locator('.xmore').click(); await f.waitForFunction(() => !document.querySelector('#sideMenu').hidden); };
      assert.deepEqual(await titles(), ['가 시험지', '나 시험지', '다 시험지'], `${name}: 학기 묶음 없이 한 목록`);
      assert.equal(await f.$$eval('#examList .grp', g => g.length), 0, `${name}: 고정 전에는 머리 없음`);

      // ⋯는 커서를 올린 줄에만 보인다.
      const waitMenu = expected => f.waitForFunction(value => {
        const row=[...document.querySelectorAll('#examList .xrow')].find(r=>r.querySelector('.exam')?.firstChild.textContent==='다 시험지');
        return row && getComputedStyle(row.querySelector('.xmore')).opacity===value;
      },expected);
      await page.mouse.move(900, 500);
      await waitMenu('0');
      await row('다 시험지').hover();
      await waitMenu('1');

      // 고정(P 키) → 「고정」 머리 아래 맨 위, 새로 고침 뒤에도.
      await openMenuOf('나 시험지');
      assert.equal(await f.$eval('#sideMenu [data-sm="pin"] small', s => s.textContent), 'P', `${name}: 단축 글자만 오른쪽에`);
      await page.keyboard.press('p');
      await f.waitForFunction(() => document.querySelector('#examList .grp')?.textContent === '고정');
      assert.equal(await menuOpen(), false, `${name}: 실행하면 메뉴가 닫힌다`);
      assert.equal(await f.$eval('#examList .xrow .exam', b => b.firstChild.textContent), '나 시험지', `${name}: 고정한 것이 맨 위`);
      await openMenuOf('나 시험지');
      assert.equal(await f.$eval('#sideMenu [data-sm="pin"] [data-smt]', s => s.textContent), '고정 풀기');
      await page.keyboard.press('Escape');
      assert.equal(await menuOpen(), false, `${name}: Esc로 닫기`);

      // 이름 변경: 우클릭 → ↓↓ → Enter → 줄 안 입력 → Enter.
      await row('다 시험지').click({ button: 'right' });
      await f.waitForFunction(() => !document.querySelector('#sideMenu').hidden);
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
      assert.equal(await f.evaluate(() => document.activeElement?.dataset.sm), 'rename', `${name}: ↓↓이 이름 변경에`);
      await page.keyboard.press('Enter');
      await f.waitForSelector('#examList .xren');
      await f.fill('#examList .xren', '다 고친 이름');
      await page.keyboard.press('Enter');
      await f.waitForFunction(() => [...document.querySelectorAll('#examList .exam')].some(b => b.firstChild.textContent === '다 고친 이름'));
      // 두 번 누르기 → 이름 변경, Esc는 그대로.
      await row('가 시험지').dblclick();
      await f.waitForSelector('#examList .xren');
      await f.fill('#examList .xren', '버릴 이름');
      await page.keyboard.press('Escape');
      await f.waitForSelector('#examList .xren', { state: 'detached' });
      assert.ok((await titles()).includes('가 시험지'), `${name}: Esc는 이름을 안 바꾼다`);

      // 보관(A) → 목록에서 빠지고 맨 아래 「보관함 (1)」 → 펼쳐서 보관 풀기.
      await openMenuOf('가 시험지');
      await page.keyboard.press('a');
      await f.waitForSelector('#examList .xarch');
      assert.equal(await f.$eval('#examList .xarch', b => b.textContent.trim()), '보관함 (1)');
      assert.ok(!(await titles()).includes('가 시험지'), `${name}: 보관하면 목록에서 빠진다`);

      // 새로 고침 뒤: 고정·이름·보관이 남아 있다.
      await page.reload({ waitUntil: 'networkidle' });
      f = await frame();
      await f.waitForSelector('#examList .xarch');
      assert.equal(await f.$eval('#examList .grp', g => g.textContent), '고정');
      assert.deepEqual(await titles(), ['나 시험지', '다 고친 이름'], `${name}: 새로 고침 뒤에도 고정·이름·보관 그대로`);
      await f.click('#examList .xarch');
      await row('가 시험지').waitFor();
      await openMenuOf('가 시험지');
      assert.equal(await f.$eval('#sideMenu [data-sm="arch"] [data-smt]', s => s.textContent), '보관 풀기');
      await f.click('#sideMenu [data-sm="arch"]');
      await f.waitForSelector('#examList .xarch', { state: 'detached' });
      assert.ok((await titles()).includes('가 시험지'), `${name}: 보관 풀면 목록으로`);

      // 복제(F) → 「… 사본」, 삭제 → 확인 한 번 + 되돌리기.
      await openMenuOf('다 고친 이름');
      await page.keyboard.press('f');
      await openMenuOf('다 고친 이름 사본');
      await f.click('#sideMenu [data-sm="del"]');
      assert.equal(await menuOpen(), true, `${name}: 첫 번째 삭제는 확인만`);
      assert.equal(await f.$eval('#sideMenu [data-sm="del"] [data-smt]', s => s.textContent), '한 번 더 누르면 삭제');
      await f.click('#sideMenu [data-sm="del"]');
      await row('다 고친 이름 사본').waitFor({ state: 'detached' });
      await f.click('#toast .tact');
      const restored = await row('다 고친 이름 사본').getAttribute('data-xid');
      await page.reload({waitUntil:'domcontentloaded'});
      f = await frame();
      await f.locator('[data-open="'+restored+'"]').click();
      await f.waitForFunction(id => window.__harness.work?.projectId===id, restored);
      const reopened = await f.evaluate(()=>({name:__harness.work.meta.title,text:__harness.work.chat[0]?.text}));
      assert.deepEqual(reopened,{name:'다 고친 이름 사본',text:'안녕'},'다시 연 사본의 이름과 본문');
      assert.equal(await f.$eval('#sideMenu [data-sm="del"]', b => getComputedStyle(b).color !== getComputedStyle(b.previousElementSibling.previousElementSibling).color), true, `${name}: 삭제는 다른 색`);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS harness side menu ${name}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
