// 12-14 개편안 「exam」: 하네스를 켠 5E에서 exam에 들어가면 출제 대화(프로젝트) 세션 목록이 먼저 보인다.
// 수정일·문항 수·상태 · 찾기 · 위 줄 [출제 세션 · 모든 문항 · 시험지 · 가져오기 ▾](기존 화면·엑셀 불러오기 그대로) · 「이어하기」 → 하네스가 그 대화를 연다.
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) test(`${name}: exam opens on the harness session list and resumes a session`, async t => {
  await h.withServer(async origin => {
    const browser = await engine.launch(); t.after(() => browser.close());
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage(), errors = [];
    page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(e.message));
    const harness = async () => {
      await page.waitForFunction(() => !!document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.X);
      return page.frames().find(f => /assets\/harness\/index\.html/.test(f.url()));
    };
    await h.navigate(page, origin + '/?mode=pro&mobile=0&harness=1');
    let hx = await harness();
    // 실제 하네스 시험지 넷(빈 새 대화 하나 · 보관 하나 포함)을 하네스 저장소에 넣고 다시 연다.
    await hx.evaluate(async () => {
      const X = window.__harness.X, day = d => new Date(Date.now() - d * 86400000).toISOString();
      const mk = t => { const w = X.newExamset({ title: t }); w.meta.title = t; w.chat.push({ role: 'me', text: '안녕', at: day(0) }); return w; };
      const ws = ['물리학Ⅱ · 포물선 운동', '생명과학Ⅰ 기말', '보관한 시험지', '빈 대화'].map(mk);
      const db = await new Promise((res, rej) => { const r = indexedDB.open('5e-harness', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const put = (k, v) => new Promise((res, rej) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      for (const w of ws) await put('work:' + w.projectId, w);
      await put('list', [
        { id: ws[0].projectId, title: ws[0].meta.title, head: 'v0.1', stage: 'design', at: day(0), empty: false, n: 1 },
        { id: ws[1].projectId, title: ws[1].meta.title, head: 'v0.4', stage: 'review', at: day(1), empty: false, n: 20 },
        { id: ws[2].projectId, title: ws[2].meta.title, head: 'v0.0', stage: 'final', at: day(0), empty: false, n: 3 },
        { id: ws[3].projectId, title: ws[3].meta.title, head: 'v0.0', stage: 'design', at: day(0), empty: true, n: 0 },
      ]);
      await put('last', ws[0].projectId);
      localStorage.setItem('5e.harness.side', JSON.stringify({ [ws[2].projectId]: { archived: 1 } }));
      db.close();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    hx = await harness();
    await hx.click('.side [data-tool="exam"]');
    const sheet = await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
    await sheet.waitForSelector('#sessions-view:not([hidden]) .sv-row');

    // 목록: 빈 대화·보관한 대화 없이 최근 고친 순, 줄마다 수정일 · 문항 수 · 상태와 「이어하기」.
    const rows = () => sheet.$$eval('#sessions-view .sv-row', rs => rs.map(r => [r.querySelector('.sv-title').textContent, [...r.querySelectorAll('.sv-meta span')].map(s => s.textContent).join(' · '), r.querySelector('.sv-resume').textContent]));
    assert.deepEqual(await rows(), [
      ['물리학Ⅱ · 포물선 운동', '오늘 수정 · 문항 1개 · 설계 중', '이어하기'],
      ['생명과학Ⅰ 기말', '어제 수정 · 문항 20개 · 검토 중', '이어하기'],
    ]);
    assert.equal(await sheet.textContent('#crumb-view'), '출제 세션');
    assert.deepEqual(await sheet.$$eval('#ex-tabs .sv-tab', bs => bs.map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')])),
      [['출제 세션', 'true'], ['모든 문항', 'false'], ['시험지', 'false'], ['가져오기', null]]);
    const bar = await sheet.$eval('#ex-tabs', n => { const r = n.getBoundingClientRect(), nav = document.querySelector('.pool-nav').getBoundingClientRect(); return { h: r.height, below: Math.round(r.top - nav.bottom) }; });
    assert.equal(bar.below, 0, '위 줄은 목록 줄 바로 아래'); assert.ok(bar.h >= 36 && bar.h <= 44, `위 줄 높이 ${bar.h}`);

    // 찾기.
    await sheet.fill('#sv-query', '생명');
    assert.deepEqual((await rows()).map(r => r[0]), ['생명과학Ⅰ 기말']);
    assert.match(await sheet.textContent('#sessions-view .sv-head p'), /2개 · 찾은 것 1/);
    await sheet.fill('#sv-query', '화학');
    assert.match(await sheet.textContent('#sessions-view .sv-empty'), /찾는 세션이 없습니다/);
    await sheet.fill('#sv-query', '');

    // 모든 문항 → 문항 보관함 「모든 문항」 범위, 시험지 → 시험지 목록, 출제 세션 → 다시 목록.
    await sheet.click('#ex-tabs [data-sv-tab="library"]');
    await sheet.waitForSelector('#library-view:not([hidden]) .lv-head');
    assert.equal(await sheet.textContent('#library-view .lv-head h1'), '모든 문항');
    assert.equal(await sheet.getAttribute('#ex-tabs [data-sv-tab="library"]', 'aria-pressed'), 'true');
    assert.equal(await sheet.locator('#library-view [data-lv-scope="bench"]').isVisible(), true, '작업대 / 모든 문항 범위 고르기는 그대로');
    await sheet.click('#ex-tabs [data-sv-tab="exams"]');
    await sheet.waitForSelector('#exams-view:not([hidden]) .pv-head');
    assert.equal(await sheet.locator('#exams-view [data-nav="open-exam-file"]').isVisible(), true, '시험지 파일 열기 그대로');
    assert.equal(await sheet.getAttribute('#ex-tabs [data-sv-tab="exams"]', 'aria-pressed'), 'true');

    // 가져오기 ▾: 파일 불러오기(엑셀·.5e) → 기존 불러오기 확인 창, 엑셀 양식 받기. Esc로 닫힘.
    await sheet.click('#ex-tabs [data-sv-import]');
    assert.deepEqual(await sheet.$$eval('#ex-tabs .sv-menu [role=menuitem]', bs => bs.map(b => b.firstChild.textContent)), ['파일 불러오기', '엑셀 양식 받기']);
    await page.keyboard.press('Escape');
    assert.equal(await sheet.$eval('#ex-tabs .sv-menu', m => m.hidden), true, 'Esc로 메뉴 닫기');
    await sheet.click('#ex-tabs [data-sv-import]');
    const chooser = page.waitForEvent('filechooser');
    await sheet.click('#ex-tabs [data-sv-imp="file"]');
    const picker = await chooser;
    assert.equal(await sheet.$eval('#ex-tabs .sv-menu', m => m.hidden), true, '고르면 메뉴 닫기');
    const examples = require('../assets/exampool/sheet/examples.json');
    await picker.setFiles({ name: 'sessions.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: examples.format, questions: [examples.questions[0]], documents: [] })) });
    await sheet.waitForSelector('#import-dialog[open]');
    await sheet.click('#import-dialog [data-role="cancel"]');

    // 이어하기 → exam 칸이 닫히고 하네스가 그 대화를 연다.
    await sheet.click('#ex-tabs [data-sv-tab="sessions"]');
    await sheet.waitForSelector('#sessions-view:not([hidden]) .sv-row');
    await sheet.click('#sessions-view .sv-row:nth-child(2) [data-sv-resume]');
    await hx.waitForFunction(() => document.querySelector('#exTitleT')?.textContent === '생명과학Ⅰ 기말');
    await page.waitForFunction(() => !document.documentElement.classList.contains('harness-tool') || document.querySelector('#exampool-sheet-workspace')?.hidden);
    assert.deepEqual(errors, []);
  });
});
