// 1.7.3 시안 28 ⑩ · F009·F077·F095: 단축키 목록(⌘/ → 설정 › 단축키, 12-11 원칙 ②로 옛 목록 창 대신)이 실제 키와 같고, 표기가 한 가지(맥 ⇧⌘Z / 윈도우 Ctrl+Shift+Z)이며,
// 옛 이름(가르기)·뺀 키가 없고, 빠졌던 키(Y·D·N·A·⇧T·F·K·G·PageUp·⇧C/⇧V·⇧1/⇧2·⌘=/⌘−·⌥O/L/G/I)가 있다.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');

const PAGE = '.settings-preferences-overlay .ag-page[data-panel="shortcuts"]';
const rows = page => page.evaluate(sel => [...document.querySelectorAll(sel + ' .ag-r[data-sc-row]')].map(r => [r.querySelector('.n .t').textContent, r.querySelector('kbd').textContent]), PAGE);

async function run(engineName, engine, origin) {
  const app = await flow.openApp(engine, origin, { ai: false });
  const { page } = app;
  const bad = [];
  try {
    await page.locator('#canvas').focus();
    await page.keyboard.press('Meta+Slash');
    await page.locator(PAGE + '.is-on').waitFor();
    const mac = await rows(page);
    const map = Object.fromEntries(mac);
    const titles = await page.evaluate(sel => [...document.querySelectorAll(sel + ' .ag-sec')].filter(s => s.querySelector('[data-sc-row]')).map(s => s.querySelector('.ag-h2').textContent.replace(/^.*›\s*/, '')), PAGE);
    // ⌘/ 길과 이름 칸 메뉴(도움말 · 단축키) 길이 같은 쪽을 연다
    if (await page.evaluate(() => document.querySelector('.ag-sheet')?.dataset.page) !== 'shortcuts') bad.push('⌘/가 설정 › 단축키를 열지 않음');
    if (await page.locator('.shortcut-modal').count()) bad.push('옛 단축키 목록 창이 남아 있음');
    if (titles.join(',') !== '앱 공통,도구,편집,보기,파일,창 열기,AI 편집,하네스 (출제 대화),hwp (한글식)') bad.push(`묶음 ${titles}`);// 12-11 A11: 앱 공통·하네스·hwp 한글식 키도 이 창 하나에
    for (const [name, key] of mac) {
      if (/Ctrl|Shift\+|Alt\+|[⌘⌥⇧]\+/.test(key)) bad.push(`맥 표기 섞임: ${name}=${key}`);
      if (/가르기/.test(name)) bad.push(`옛 이름: ${name}`);
    }
    const want = {
      '직각삼각형': 'Y', '자유 그리기': 'D', '점': 'N', '각도 호 / 직각 표시': 'A / ⇧A', '지시선 라벨': '⇧T', '잠금': 'K',
      '다시 실행': '⇧⌘Z', '복제': '⌘D', '묶기': '⌘G', '묶음 풀기': '⇧⌘G', '한 겹 위로 / 한 겹 아래로': '⌘] / ⌘[ · PageUp / PageDown',
      '스타일 복사 / 붙이기': '⇧C / ⇧V', '도화지에 맞춤 / 고른 것에 맞춤': '⇧1 / ⇧2', '확대 / 축소': '⌘= / ⌘−', '초점 있는 칸 접기 · 펴기 (image 두 패널 · 하네스 결과물 칸 · hwp 왼쪽 칸)': '⌘\\',
      '지연 자르기 / 확정': '⌘E / ⌘↩', '그래프 · AI 이미지': '⌥G · ⌥I', '오브젝트 (도구 · 그림 찾기)': '⌘F', '설정': '⌘,', '라이브러리': '⌥⌘L', '전체 화면': '⌃⌘F', '화면 색 바꾸기': '⇧⌘L', '찾기 (대화 · 문항 · 기능)': '⌘K', '굵게 / 밑줄 / 기울임': '⌘B / ⌘U / ⌘I', '원본 · 수정본 · 비교': '⌥1 · ⌥2 · ⌥3',
    };
    for (const [name, key] of Object.entries(want)) if (map[name] !== key) bad.push(`${name}: ${JSON.stringify(map[name])} ≠ ${key}`);
    // 12-11 A03: 한 일에 키 하나 — 옛 ⌥L(라이브러리)·⌥↩(전체 화면)·⌥⌘4(라이브러리)는 목록에 없다(⌥⌘4는 hwp 화면 모드에만).
    for (const gone of ['⇧⌘/', '⇧⌘,', '⌘Space', '⇧⌘\\', '⇧⌘I', '⌥↩', '⌥L ·', '· ⌥L']) {
      const hit = mac.find(([, key]) => key.includes(gone));
      if (hit) bad.push(`뺀 키가 목록에: ${hit.join('=')}`);
    }
    for (const [name, key] of mac) if (/⌥⌘4/.test(key) && !/화면 모드/.test(name)) bad.push(`⌥⌘4가 화면 모드 밖에: ${name}`);
    const keyless = await page.locator('[data-shortcut-keyless]').textContent();
    for (const word of ['격자 간격', '도구 기본값', '기본 글꼴', '백업', '복원', '공유', '패널 하나씩', '단축키 늘 보이기']) if (!keyless.includes(word)) bad.push(`키 없이 찾기 줄에 ${word} 없음`);
    if (engineName === 'chromium') await page.locator('.settings-preferences-overlay .ag-sheet').screenshot({ path: path.join(process.env.SHOT_DIR || require('node:os').tmpdir(), 'shortcut-dialog-mac.png') });

    // 윈도우 기준으로 바꾸면 Ctrl+Shift+Z 한 가지
    await page.locator('#pref-shortcut-platform').selectOption('windows');
    await page.waitForTimeout(100);
    const win = Object.fromEntries(await rows(page));
    for (const [name, key] of Object.entries(win)) if (/[⌘⌥⇧]/.test(key)) bad.push(`윈도우 표기에 맥 기호: ${name}=${key}`);
    for (const [name, key] of Object.entries({ '다시 실행': 'Ctrl+Shift+Z', '복제': 'Ctrl+D', '묶음 풀기': 'Ctrl+Shift+G', 'image · exam · hwp 바꾸기': 'Ctrl+Alt+1 · Ctrl+Alt+2 · Ctrl+Alt+3', '전체 화면': 'F11', '라이브러리': 'Ctrl+Alt+L' })) {
      if (win[name] !== key) bad.push(`윈도우 ${name}: ${JSON.stringify(win[name])} ≠ ${key}`);
    }
    await page.locator('#pref-shortcut-platform').selectOption('mac');
    await page.keyboard.press('Escape');

    assert.deepEqual(bad, [], `${engineName}: ${bad.join(' / ')}`);
    assert.deepEqual(app.errors, [], `${engineName}: 페이지 오류`);
    console.log(`PASS ${engineName} shortcut dialog 173`);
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
