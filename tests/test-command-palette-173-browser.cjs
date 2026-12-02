// 1.7.3 시안 17·28: ⌘K 기능 찾기 — 모든 단추·메뉴·설정 이름(초성 포함)으로 찾기, 키가 있으면 옆에 표시,
// 최근 쓴 것이 위로, 입력 칸이 비었을 때 최근 검색어 5개. 키를 뺀 기능(격자 간격·화면 색·공유…)은 여기서 찾는다.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');

const input = page => page.locator('#command-palette-title').locator('..').locator('input');
const options = page => page.evaluate(() => [...document.querySelectorAll('#command-palette-results .object-search-row')].map(r => [...r.children].slice(1).map(c => c.textContent.trim()).join(' ')));
const headings = page => page.evaluate(() => [...document.querySelectorAll('#command-palette-results .object-search-category')].map(h => h.textContent));
const objects = page => page.evaluate(async () => {
  const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
  const { state } = await import(stateUrl); return state.get().objects.length;
});

async function openPalette(page) {
  await page.locator('#canvas').focus();
  await page.keyboard.press('Meta+KeyK');
  await page.locator('#command-palette-title').waitFor({ state: 'visible' });
}

async function run(engineName, engine, origin) {
  const app = await flow.openApp(engine, origin, { ai: false });
  const { page } = app;
  const bad = [];
  try {
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('commandPalette')) localStorage.removeItem(k); });
    await openPalette(page);
    // 초성
    await input(page).fill('ㅂㅈ');
    let rows = await options(page);
    if (!/^복제 ⌘D · 편집$/.test(rows[0] || '')) bad.push(`ㅂㅈ 첫 줄: ${rows[0]}`);
    // 키를 뺀 기능 — 이름으로 찾고, 키는 안 보임
    await input(page).fill('격자');
    rows = await options(page);
    for (const want of ['격자 간격 늘리기 · 보기', '격자 간격 줄이기 · 보기', "격자 보이기 ⌘' · 보기"]) if (!rows.some(r => r.endsWith(want))) bad.push(`격자: ${want} 없음 (${rows.slice(0, 6).join(' | ')})`);
    if (engineName === 'chromium') await page.locator('#command-palette-title').locator('..').screenshot({ path: path.join(process.env.SHOT_DIR || require('node:os').tmpdir(), 'command-palette-grid.png') });
    // 이름과 키 칸이 나뉜다: 「확대⌘+」처럼 이름에 키가 붙어 보이지 않게(대조 검수 12-03)
    await input(page).fill('확대');
    const zoomRow = await page.evaluate(() => [...document.querySelectorAll('#command-palette-results .object-search-row')]
      .map(r => ({ name: r.children[1]?.textContent.trim(), key: r.querySelector('[data-command-key]')?.textContent.trim() || '' }))
      .find(r => r.name === '확대'));
    if (!zoomRow || !zoomRow.key) bad.push(`확대: 이름·키 칸이 안 나뉨 (${JSON.stringify(zoomRow)})`);
    const glued = await page.evaluate(() => [...document.querySelectorAll('#command-palette-results .object-search-row')]
      .map(r => r.children[1]?.textContent.trim() || '').filter(n => /[⌘⌥⇧⌃]/.test(n)));
    if (glued.length) bad.push(`이름에 키 기호가 붙음: ${glued.join(', ')}`);
    for (const name of ['화면 색 바꾸기', 'AI 작업 링크 공유', '백업 만들기', '백업에서 복원', '단축키 늘 보이기', '도구 기본값', '기본 글꼴', '도구 패널 접기·펴기', '속성 패널 접기·펴기', '가운데 고정', '맨 위로(맨 앞으로)', '한 겹 위로']) {
      await input(page).fill(name);
      rows = await options(page);
      if (!rows.some(r => r.includes(name))) bad.push(`${name} 못 찾음`);
    }
    // 화면의 단추·메뉴(따로 적지 않은 것)도 찾음: 가운데 고정 메뉴 줄 · 파일 메뉴 줄
    for (const name of ['기준 좌표 고정', '자유 이동']) {
      await input(page).fill(name);
      rows = await options(page);
      if (!rows.some(r => r.includes(name))) bad.push(`화면 메뉴 「${name}」 못 찾음`);
    }
    // 설정 창 칸
    await input(page).fill('단축키 기준');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    if (focused !== 'pref-shortcut-platform') bad.push(`설정 「단축키 기준」 칸으로 안 감 (${focused})`);
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }

    // 고른 것이 있을 때 「복제」를 고르면 복제(키 ⌘D와 같은 길)
    const box = await page.locator('#canvas').boundingBox();
    await page.locator('#canvas').focus();
    await page.keyboard.press('KeyS');
    await page.mouse.move(box.x + box.width / 2, box.y + 120); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 120, box.y + 210, { steps: 4 }); await page.mouse.up();
    await page.keyboard.press('KeyV');
    await page.keyboard.press('Meta+KeyA');
    const before = await objects(page);
    await openPalette(page);
    await input(page).fill('ㅂㅈ');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    if ((await objects(page)) !== before + 1) bad.push(`⌘K 복제: ${before}→${await objects(page)}`);

    // 빈 칸: 최근 검색어 · 최근 쓴 것
    await openPalette(page);
    const heads = await headings(page);
    rows = await options(page);
    if (heads[0] !== '최근 검색어' || !rows[0]?.includes('ㅂㅈ')) bad.push(`빈 칸 첫 묶음: ${heads.join(',')} / ${rows[0]}`);
    if (!heads.includes('최근') || !rows.some(r => r.includes('복제 ⌘D'))) bad.push(`최근 쓴 것 없음: ${heads.join(',')}`);
    // 「ㅂ」만 쳐도 최근 쓴 복제가 맨 위
    await input(page).fill('ㅂ');
    rows = await options(page);
    if (!rows[0]?.includes('복제')) bad.push(`최근 쓴 것이 위로 안 옴: ${rows[0]}`);
    await page.keyboard.press('Escape');
    // 최근 검색어는 5개까지
    const saved = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.includes('commandPalette.recentQueries'));
      return key ? JSON.parse(localStorage.getItem(key)) : null;
    });
    if (!Array.isArray(saved) || saved.length > 5) bad.push(`최근 검색어 저장: ${JSON.stringify(saved)}`);

    // 합친 뒤 고침(narrow × keys): 좁은 창(800px)에서 위 막대 단추가 「⋯」 안으로 접혀도 ⌘K에서 「격자」「공유」가 찾아지고 실행된다.
    await page.setViewportSize({ width: 800, height: 800 });
    await page.waitForTimeout(500);
    const gridBtnFolded = await page.evaluate(() => document.querySelector('#grid-btn')?.classList.contains('hdr-folded'));
    if (!gridBtnFolded) bad.push('800px에서 격자 단추가 안 접힘 — 검사 전제가 달라짐');
    await openPalette(page);
    for (const name of ['격자', '공유']) {
      await input(page).fill(name);
      rows = await options(page);
      if (!rows.some(r => r.includes(name))) bad.push(`좁은 창(800px)에서 「${name}」을 ⌘K로 못 찾음 (${rows.slice(0, 4).join(' | ')})`);
    }
    // 접힌 「격자 보이기」를 ⌘K로 실행하면 접힌 단추가 그대로 눌린다.
    const gridBefore = await page.evaluate(() => document.querySelector('#grid-btn').getAttribute('aria-pressed'));
    await input(page).fill('격자 보이기');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const gridAfter = await page.evaluate(() => document.querySelector('#grid-btn').getAttribute('aria-pressed'));
    if (gridBefore === gridAfter) bad.push(`좁은 창에서 ⌘K 「격자 보이기」가 안 먹음 (${gridBefore} → ${gridAfter})`);
    assert.deepEqual(bad, [], `${engineName}: ${bad.join(' / ')}`);
    assert.deepEqual(app.errors, [], `${engineName}: 페이지 오류`);
    console.log(`PASS ${engineName} command palette 173`);
  } finally {
    await app.browser.close();
  }
}

(async () => {
  await withServer(async origin => {
    for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
      if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== name) continue;
      await run(name, engine, origin);
    }
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
