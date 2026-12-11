// 「전체 통일/수정」 창을 없애고 그 일을 오른쪽 속성 칸으로 옮긴 것을 확인한다.
//   ① 창·단추·⌥U 가 없고, 여러 개 골랐을 때 속성 칸 맨 위에 맞춤 6 + 간격 2(3개 이상일 때만)
//      — 맞춤은 고른 것 전체 테두리 기준, 하나만 골랐으면 종이(아트보드) 기준, 간격은 양 끝 그대로 사이만 고르게
//   ② 여러 개일 때 「n개 고름」 줄, 글꼴 칸(글꼴·크기 두 줄), 오브젝트 보호 칸, 값이 다르면 「–」,
//      잠긴 것 건너뛰기, 그 종류에만 넣기
//   ③ 자·각도기 단추와 도구 기본값의 자·각도기 눈금이 빠짐(예전 파일 속 자는 그대로)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const shotDir = process.env.ARRANGE_SHOT_DIR || '';

async function scenario(engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    // 1.8.0 D02: 레이어 칸은 기본 끔 — 레이어 이름 툴팁을 보려고 켠다.
    await page.addInitScript(() => localStorage.setItem('5e.preview:5e.image.chrome', JSON.stringify({ layers: true })));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    const { stateUrl } = h.runtime(page);
    const objects = async () => (await h.drawing(page, stateUrl)).objects;
    const byId = async id => (await objects()).find(o => o.id === id);
    const undoCount = async () => (await h.drawing(page, stateUrl)).undo;
    const seed = async (list, selected) => page.evaluate(async ({ stateUrl, list, selected }) => {
      const { state, ptToMm } = await import(stateUrl);
      state.update(s => {
        s.objects = list.map((o, i) => ({ layerId: s.activeLayerId, order: i, strokeWidth: 0.2, strokeLevel: 0,
          fillLevel: 255, ...o, ...(o.pt ? { fontSize: ptToMm(o.pt) } : {}) }))
          .map(o => { delete o.pt; return o; });
        s.selectedIds = selected; s.targetedId = null; s.undoStack = []; s.redoStack = [];
        s.artboard = { w: 90, h: 60 };
      });
    }, { stateUrl, list, selected });
    const select = async ids => page.evaluate(async ({ stateUrl, ids }) => {
      const { state } = await import(stateUrl);
      state.update(s => { s.selectedIds = ids; s.targetedId = null; });
    }, { stateUrl, ids });
    const arrange = page.locator('#inspector [data-insp-arrange]');
    const rects = [
      { id: 'a', type: 'rect', x: -30, y: -10, w: 10, h: 6 },
      { id: 'b', type: 'rect', x: 0, y: 5, w: 6, h: 4, strokeWidth: 0.4 },
      { id: 'c', type: 'rect', x: 20, y: -5, w: 4, h: 4 },
    ];

    /* ① 창이 없어짐 */
    assert.equal(await page.locator('#bulk-edit-open').count(), 0, '작업 도구에 「전체 통일/수정」 단추가 없어야 함');
    await page.locator('#canvas').click({ position: { x: 20, y: 20 } });
    await page.keyboard.press('Alt+u');
    assert.equal(await page.locator('.bulk-modal').count(), 0, '⌥U 로 열리는 창이 없어야 함');

    /* ① 맞춤 6 + 간격 2 */
    await seed(rects, ['a', 'b']);
    await arrange.waitFor({ state: 'visible' });
    assert.equal(await arrange.locator('[data-align]').count(), 6, '맞춤 단추 6개');
    assert.equal(await arrange.locator('[data-distribute]').count(), 2, '간격 단추 2개');
    assert.equal((await arrange.locator('summary').textContent()).trim(), '정렬');
    assert.equal(await arrange.locator('[data-arrange-spacing]').first().isVisible(), false, '2개면 간격 단추 숨김');
    // 정렬 칸은 머리줄 바로 아래(「이미지 관리」보다 위). 이미지가 없으면 「이미지 관리」 칸 자체가 없다(대조 검수 12-03).
    const firstVisibleIsArrange = () => page.locator('#inspector > *, #inspector-content > *').evaluateAll(nodes =>
      nodes.filter(n => n.id !== 'inspector-content' && n.id !== 'inspector-empty' && !n.matches('.insp-mode-bar'))
        .find(n => n.offsetParent !== null && getComputedStyle(n).display !== 'none')?.matches('[data-insp-arrange]'));
    assert.equal(await firstVisibleIsArrange(), true, '정렬 칸이 속성 칸 맨 위');
    assert.equal(await page.locator('#inspector .insp-bg-section').isVisible(), false, '이미지가 없으면 「이미지 관리」 칸 숨김');
    assert.equal(await page.locator('#inspector').getByText('이미지 없음').filter({ visible: true }).count(), 0, '「이미지 없음」 글자 줄도 없음');
    // 도형만 여러 개 = 선 칸은 선 색·진하기·굵기만(화살표·라벨·파장·진폭·직선부·전선 기호 없음)
    const lineRows = () => page.locator('#inspector-content .insp-section').filter({ has: page.locator('summary', { hasText: /^선$/ }) })
      .locator('.insp-body > *').evaluateAll(ns => ns.filter(n => n.offsetParent !== null && getComputedStyle(n).display !== 'none')
        .map(n => [...n.querySelectorAll('.insp-field-label, .cp-label')].map(l => l.textContent.trim()).join('/')));
    assert.deepEqual(await lineRows(), ['선 색/진하기', '선 굵기'], '도형 둘: 선 칸은 선 색·진하기·굵기만');
    // 이미지가 있어도 정렬이 「이미지 관리」 위
    await seed([...rects, { id: 'im', type: 'image', x: 30, y: 10, w: 10, h: 10, src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }], ['a', 'b']);
    await arrange.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#inspector .insp-bg-section').isVisible(), true, '이미지가 있으면 「이미지 관리」 보임');
    assert.equal(await firstVisibleIsArrange(), true, '이미지가 있어도 정렬 칸이 맨 위');
    await seed(rects, ['a', 'b']);
    await select(['a', 'b', 'c']);
    assert.equal(await arrange.locator('[data-arrange-spacing]').first().isVisible(), true, '3개면 간격 단추 보임');

    await arrange.locator('[data-align="left"]').click();
    let o = await objects();
    assert.deepEqual(o.map(x => x.x), [-30, -30, -30], '왼쪽 맞춤 = 고른 것 전체 테두리 왼쪽 끝');
    assert.equal(await undoCount(), 1, '한 번 누름 = 되돌리기 한 번');
    await page.keyboard.press('Meta+z');
    assert.deepEqual((await objects()).map(x => x.x), [-30, 0, 20]);

    await arrange.locator('[data-align="bottom"]').click();
    o = await objects();
    assert.deepEqual(o.map(x => x.y + x.h), [9, 9, 9], '아래 맞춤');
    await page.keyboard.press('Meta+z');

    await arrange.locator('[data-align="hcenter"]').click();
    o = await objects();
    assert.deepEqual(o.map(x => x.x + x.w / 2), [-3, -3, -3], '가로 가운데 맞춤');
    await page.keyboard.press('Meta+z');

    // 간격 같게: 양 끝(a 왼쪽 끝 -30, c 오른쪽 끝 24)은 그대로, 사이 빈 거리만 같게
    await arrange.locator('[data-distribute="h"]').click();
    o = await objects();
    const [a, b, c] = o;
    assert.equal(a.x, -30); assert.equal(c.x + c.w, 24);
    assert.ok(Math.abs((b.x - (a.x + a.w)) - (c.x - (b.x + b.w))) < 1e-9, '가로 간격이 같아야 함');
    await page.keyboard.press('Meta+z');
    await arrange.locator('[data-distribute="v"]').click();
    o = await objects();
    const ys = [...o].sort((p, q) => p.y - q.y);
    assert.equal(ys[0].y, -10); assert.equal(ys[2].y + ys[2].h, 9);
    assert.ok(Math.abs((ys[1].y - (ys[0].y + ys[0].h)) - (ys[2].y - (ys[1].y + ys[1].h))) < 1e-9, '세로 간격이 같아야 함');
    await page.keyboard.press('Meta+z');

    // 잠긴 것은 움직이지 않는다
    await seed([...rects.slice(0, 2), { ...rects[2], locked: true }], ['a', 'b', 'c']);
    await arrange.locator('[data-align="right"]').click();
    o = await objects();
    assert.deepEqual(o.map(x => x.x + x.w), [6, 6, 24], '잠긴 것은 그대로, 나머지만 맞춤');

    // 하나만 골랐을 때 = 종이(90×60, 가운데가 원점)에 맞춤
    await seed(rects, ['a']);
    await arrange.waitFor({ state: 'visible' });
    assert.equal(await arrange.locator('[data-arrange-spacing]').first().isVisible(), false);
    await arrange.locator('[data-align="hcenter"]').click();
    assert.equal((await byId('a')).x, -5, '하나면 종이 가로 가운데로');
    await arrange.locator('[data-align="vcenter"]').click();
    assert.equal((await byId('a')).y, -3, '하나면 종이 세로 가운데로');
    assert.equal((await arrange.locator('summary').textContent()).trim(), '종이에 맞춤');
    const singleVisible = await arrange.locator('[data-align]').evaluateAll(ns => ns.filter(n => n.offsetParent).map(n => n.dataset.align));
    assert.deepEqual(singleVisible, ['hcenter', 'vcenter'], '하나면 가운데 두 단추만(시안)');
    assert.equal((await arrange.locator('[data-align="hcenter"] .insp-arrange-text').textContent()), '가로 가운데');
    assert.equal(await arrange.locator('[data-align="hcenter"]').getAttribute('title'), '종이 가로 가운데로', '전문은 말풍선');
    for (const key of ['hcenter', 'vcenter']) {
      const cut = await arrange.locator('[data-align="' + key + '"] .insp-arrange-text').evaluate(n => n.scrollWidth > n.clientWidth + 0.5);
      assert.equal(cut, false, '종이에 맞춤 「' + key + '」 글이 잘리지 않음');
    }

    // 묶음은 한 덩어리로 움직인다
    await page.evaluate(async ({ stateUrl }) => {
      const { state } = await import(stateUrl);
      state.update(s => {
        s.objects.find(x => x.id === 'a').groupId = 'g1'; s.objects.find(x => x.id === 'b').groupId = 'g1';
        s.groups = [{ id: 'g1', memberIds: ['a', 'b'] }];
        s.objects.find(x => x.id === 'a').x = -30;
        s.selectedIds = ['a', 'b', 'c']; s.undoStack = [];
      });
    }, { stateUrl });
    await arrange.locator('[data-align="left"]').click();
    o = await objects();
    assert.deepEqual(o.map(x => x.x), [-30, 0, -30], '묶음(a·b)은 함께, c만 왼쪽으로');

    /* ② 여러 개 골랐을 때 속성 칸 */
    const mixed = [
      { id: 'l1', type: 'line', p1: { x: -20, y: 0 }, p2: { x: -10, y: 0 }, strokeWidth: 0.3 },
      { id: 'r1', type: 'rect', x: 0, y: 0, w: 5, h: 5, strokeWidth: 0.2 },
      { id: 'r2', type: 'rect', x: 10, y: 0, w: 5, h: 5, strokeWidth: 0.2, locked: true },
      { id: 't1', type: 'text', x: 5, y: 10, text: '가', pt: 10 },
      { id: 't2', type: 'text', x: 15, y: 10, text: '나', pt: 12 },
    ];
    await seed(mixed, mixed.map(x => x.id));
    await arrange.waitFor({ state: 'visible' });
    assert.equal((await arrange.locator('[data-arrange-count]').textContent()).trim(), '5개 고름 · 선 1 · 도형 2 · 글자 2');
    const multiFont = page.locator('#inspector-content [data-insp-multi-font]');
    assert.equal(await multiFont.isVisible(), true, '글자가 섞여 있으면 글꼴 칸이 보임');
    assert.equal(await multiFont.locator('.insp-row').count(), 2, '글꼴 칸은 글꼴·크기 두 줄만');
    const sizeInput = multiFont.locator('input[type="number"]');
    assert.equal(await sizeInput.inputValue(), '', '크기가 섞이면 비어 있음');
    assert.equal(await sizeInput.getAttribute('placeholder'), '–', '섞였다는 표시 「–」');
    const widthNum = page.locator('#inspector-content .insp-row').filter({ hasText: '선 굵기' }).locator('input[type="number"]').first();
    assert.equal(await widthNum.inputValue(), '', '선 굵기가 섞이면 비어 있음');
    assert.equal(await widthNum.getAttribute('placeholder'), '–');

    await sizeInput.fill('14'); await sizeInput.press('Enter');
    o = await objects();
    const pt = mm => Math.round(mm / 25.4 * 72 * 10) / 10;
    assert.equal(pt(o.find(x => x.id === 't1').fontSize), 14);
    assert.equal(pt(o.find(x => x.id === 't2').fontSize), 14);
    assert.equal(o.find(x => x.id === 'r1').fontSize, undefined, '글자 크기는 글자에만');
    await page.keyboard.press('Meta+z');
    assert.equal(pt((await byId('t1')).fontSize), 10, '글자 크기 바꾸기는 되돌리기 한 번');

    const famSel = multiFont.locator('select');
    const famValue = await famSel.locator('option').nth(1).getAttribute('value');
    await famSel.selectOption(famValue);
    o = await objects();
    assert.equal(o.find(x => x.id === 't1').fontFamily, famValue);
    assert.equal(o.find(x => x.id === 't2').fontFamily, famValue);
    assert.equal(o.find(x => x.id === 'r1').fontFamily, undefined, '글꼴은 글자에만');

    await widthNum.fill('0.5'); await widthNum.press('Enter');
    o = await objects();
    assert.equal(o.find(x => x.id === 'l1').strokeWidth, 0.5);
    assert.equal(o.find(x => x.id === 'r1').strokeWidth, 0.5);
    assert.equal(o.find(x => x.id === 'r2').strokeWidth, 0.2, '잠긴 것은 건너뜀');
    assert.equal(o.find(x => x.id === 't1').strokeWidth, 0.2, '선이 없는 글자에는 넣지 않음');

    const protect = page.locator('#inspector-content .insp-section').filter({ hasText: '오브젝트 보호' });
    assert.equal(await protect.isVisible(), true, '여러 개일 때도 오브젝트 보호 칸');
    assert.equal(await protect.locator('[data-protect-all="lock"] .insp-key').textContent(), 'K', '모두 잠그기 옆 키 글자');
    assert.equal(await protect.getByRole('button', { name: '오브젝트 묶기' }).isVisible(), true, '묶기 단추는 보호 칸 안');
    await protect.locator('[data-protect-all="lock"]').click();
    assert.ok((await objects()).every(x => x.locked === true), '한꺼번에 잠그기');
    await page.keyboard.press('Meta+z');
    assert.equal((await byId('r1')).locked, undefined, '잠그기는 되돌리기 한 번');
    await protect.locator('[data-protect-all="lock"]').click();
    await protect.locator('[data-protect-all="unlock"]').click();
    assert.ok((await objects()).every(x => !x.locked), '한꺼번에 풀기');

    // 글자가 없으면 글꼴 칸이 안 보임
    await select(['l1', 'r1']);
    assert.equal(await multiFont.isVisible(), false);
    assert.equal((await arrange.locator('[data-arrange-count]').textContent()).trim(), '2개 고름 · 선 1 · 도형 1');
    if (shotDir) {
      await seed(mixed.map(x => ({ ...x, locked: false })), mixed.map(x => x.id));
      fs.mkdirSync(shotDir, { recursive: true });
      await page.locator('#panel-right').screenshot({ path: path.join(shotDir, engine.name() + '-multi-panel.png') });
    }

    /* ④ 속성 칸 두 모드: 처음 자세히, 아이콘만이면 이름표·칸 제목 대신 아이콘·말풍선, 고른 모드 기억 */
    await seed(mixed.map(x => ({ ...x, locked: false })), mixed.map(x => x.id));
    const panel = page.locator('#panel-right');
    const head = page.locator('#panel-right .pf-head');
    assert.equal(await panel.getAttribute('data-insp-mode'), 'detail', '처음은 자세히');
    assert.equal((await head.locator('.pf-title').textContent()).trim(), '5개 선택', '머리줄에 「n개 선택」');
    assert.equal(await head.locator('[data-insp-mode-btn="icons"]').isVisible(), true, '머리줄 오른쪽 모드 단추');
    const widthLabel = page.locator('#inspector-content .insp-row').filter({ hasText: '선 굵기' }).locator('.insp-field-label').first();
    assert.notEqual(await widthLabel.evaluate(n => getComputedStyle(n).fontSize), '0px', '자세히: 이름표 글자 보임');
    if (shotDir) await panel.screenshot({ path: path.join(shotDir, engine.name() + '-mode-detail.png') });
    await head.locator('[data-insp-mode-btn="icons"]').click();
    assert.equal(await panel.getAttribute('data-insp-mode'), 'icons');
    assert.equal(await widthLabel.evaluate(n => getComputedStyle(n).fontSize), '0px', '아이콘만: 이름표 글자 숨김');
    assert.equal(await widthLabel.evaluate(n => getComputedStyle(n, '::before').content), '"≡"', '아이콘만: 이름표 자리에 아이콘');
    assert.equal(await widthLabel.evaluate(n => n.closest('.insp-row').title), '선 굵기', '말풍선에 이름');
    assert.equal(await protect.locator('[data-protect-all="lock"]').getAttribute('title'), '모두 잠그기 · K', '말풍선 「이름 · 키」');
    assert.equal(await arrange.locator('[data-align="left"] .insp-arrange-text').isVisible(), false, '정렬 단추도 아이콘만');
    assert.equal(await arrange.locator('summary').isVisible(), false, '칸 제목 숨김');
    // 아이콘만: 뜻 없는 한 글자 이름표(라·파·진…)가 없다 — 표에 없는 이름표는 작은 점 + 말풍선
    const oneLetter = await page.locator('#panel-right .insp-field-label').evaluateAll(ns => ns
      .filter(n => n.offsetParent !== null)
      .map(n => [n.textContent.trim(), n.dataset.icon]).filter(([t, i]) => t.length > 1 && i === t[0] && /[가-힣]/.test(i)));
    assert.deepEqual(oneLetter, [], '한 글자 이름표 없음');
    if (shotDir) await panel.screenshot({ path: path.join(shotDir, engine.name() + '-mode-icons.png') });
    await page.reload(); await h.ready(page);
    assert.equal(await page.locator('#panel-right').getAttribute('data-insp-mode'), 'icons', '고른 모드 기억');
    // 새로 고친 뒤 뜨는 복구 창을 건드리지 않게 ⌘K 명령과 같은 이벤트로 되돌린다.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('5e:inspector-mode-toggle')));
    assert.equal(await page.locator('#panel-right').getAttribute('data-insp-mode'), 'detail');

    /* ③ 자·각도기 단추 없음 */
    assert.equal(await page.locator('#tool-list [data-tool="RULER"]').count(), 0, '자 단추 없음');
    assert.equal(await page.locator('#tool-list [data-tool="PROTRACTOR"]').count(), 0, '각도기 단추 없음');
    assert.equal(await page.locator('#defaults-ruler-tick, #defaults-protractor-tick').count(), 0, '도구 기본값에 자·각도기 눈금 없음');
    // 예전 파일 속 자는 그대로 열리고 속성 칸도 그대로
    await seed([{ id: 'old-ruler', type: 'gauge', kind: 'ruler', x: 0, y: 0, w: 20, h: 5, tickIntervalMm: 10, fillNone: true }], ['old-ruler']);
    assert.equal((await byId('old-ruler')).kind, 'ruler');

    /* F113: 잘리는 레이어 이름은 마우스를 올리면 전체 이름이 보여야 한다 */
    const longName = '광합성과 세포 호흡에서 에너지 전환을 보여 주는 아주 긴 레이어 이름';
    await page.evaluate(async ({ stateUrl, longName }) => {
      const { state } = await import(stateUrl);
      state.update(s => { s.layers[0].name = longName; s.selectedIds = []; });
    }, { stateUrl, longName });
    assert.equal(await page.locator('.insp-layer-name').filter({ hasText: longName }).first().getAttribute('title'), longName, '레이어 이름 툴팁');

    assert.deepEqual(errors, []);
    console.log(engine.name() + ': 정렬 칸·여러 개 속성 칸·자·각도기 빼기 통과');
  } finally { await browser.close(); }
}

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) await scenario(engine, origin);
}))().catch(error => { console.error(error); process.exitCode = 1; });
