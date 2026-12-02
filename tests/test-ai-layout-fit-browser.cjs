// 1.7.3 AI 결과 편집 화면 넘침·겹침(F115~F122, F182) — 창 크기마다 겹치거나 잘리지 않는지 잰다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(__dirname, 'test-ai-workspace-lifecycle-browser.cjs'), 'utf8');
const harness = source.slice(source.indexOf('function seedRequestWorkspaces('), source.indexOf('\nfor (const count of [1, 10, 30])'));
const fixture = new Function('require', 'root', 'fs', 'path', 'assert', 'chromium', 'webkit', harness + ';return requestBrowserFixture;')(require, root, fs, path, assert, chromium, webkit);
const P = '#ai-image-panel';
const SIZES = [{ width: 1024, height: 700 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }];

async function open(t, engine, size, { screen = '', manual = false } = {}) {
  process.env.TASK2_ENGINE = engine;
  const evidence = path.join(process.env.EVIDENCE_DIR || path.join(root, '.omo/evidence/ai-layout-fit'), engine);
  fs.mkdirSync(evidence, { recursive: true });
  const { page } = await fixture(t, 2, evidence);
  await page.setViewportSize(size);
  if (screen) { await page.evaluate(s => { localStorage.setItem('5e.screenSize', s); document.documentElement.setAttribute('data-screen', s); }, screen); }
  await page.waitForTimeout(500);
  if (manual) { await page.locator(`${P} [data-result-mode="manual"]`).click(); await page.waitForTimeout(300); }
  return { page, evidence };
}

for (const engine of ['chromium', 'webkit']) {
  test(`${engine}: F115 「전체 선택」 글자가 「삭제」 위로 넘치지 않고 두 줄로 놓인다`, { timeout: 120000 }, async t => {
    for (const size of SIZES) {
      const { page, evidence } = await open(t, engine, size);
      const r = await page.evaluate(() => {
        const q = s => document.querySelector(`#ai-image-panel ${s}`);
        const all = q('[data-ai-tab-select-all]'), del = q('[data-ai-tab-clear]'), count = q('[data-ai-selection-count]');
        const b = e => e.getBoundingClientRect();
        const rg = document.createRange(); rg.selectNodeContents(all);
        const hit = document.elementFromPoint(b(all).x + b(all).width / 2, b(all).y + b(all).height / 2);
        return { allW: b(all).width, textW: rg.getBoundingClientRect().width, allR: b(all).right, delL: b(del).left, countBottom: b(count).bottom, allTop: b(all).top, hit: hit === all };
      });
      assert.ok(r.allW >= r.textW - 0.5, `글자(${r.textW})가 단추(${r.allW})보다 넓다 @${size.width}`);
      assert.ok(r.allR <= r.delL + 0.5, `「전체 선택」이 「삭제」를 덮는다 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(r.countBottom <= r.allTop + 1, `「N개 선택」은 윗줄 @${size.width}`);
      assert.ok(r.hit, '단추 가운데를 누르면 그 단추가 잡힌다');
      await page.screenshot({ path: path.join(evidence, `F115-${size.width}.png`) });
    }
  });
}

const IMG = `${P} .is-ai-active-candidate .ai-preview-stage > img`;
async function drag(page, from, to) {
  await page.mouse.move(...from); await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(...to, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(350);
}
// 보이는 그림 칸(그림 ∩ 잘라 보이는 칸) 안의 모서리
async function visibleBox(page) {
  return page.locator(IMG).evaluate(img => {
    const g = img.getBoundingClientRect(); let L = g.left, T = g.top, R = g.right, B = g.bottom;
    for (let el = img.parentElement; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const q = el.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom);
    }
    return { L, T, R, B };
  });
}

for (const engine of ['chromium', 'webkit']) {
  for (const zoomed of [false, true]) {
    test(`${engine}: F117·F118 자르기 상자 막대가 보이는 칸 안에 있고 단추를 누를 수 있다 (${zoomed ? '확대' : '맞춤'})`, { timeout: 180000 }, async t => {
      for (const size of SIZES.slice(0, 2)) {
        const { page, evidence } = await open(t, engine, size, { manual: true });
        if (zoomed) for (let i = 0; i < 6; i++) await page.locator(`${P} [data-ai-zoom-action="in"]`).click();
        await page.locator(`${P} [data-ai-edit-tool="crop"]`).click(); await page.waitForTimeout(300);
        const v = await visibleBox(page);
        await drag(page, [zoomed ? v.L + (v.R - v.L) * .6 : v.R - 60, zoomed ? v.T + (v.B - v.T) * .6 : v.B - 50], [v.R - 4, v.B - 4]);
        const r = await page.evaluate(() => {
          const bar = document.querySelector('#ai-image-panel .crop-region-bar'); if (!bar || bar.hidden) return { none: true };
          const host = bar.closest('.ai-crop-host'); let L = 0, T = 0, R = innerWidth, B = innerHeight;
          for (let el = host.parentElement; el && el !== document.body; el = el.parentElement) { const cs = getComputedStyle(el); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue; const q = el.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); }
          const conv = document.querySelector('#ai-image-panel .ai-conversation').getBoundingClientRect();
          const vis = { L, T, R: Math.min(R, conv.left), B };
          const b = bar.getBoundingClientRect();
          const btns = [...bar.querySelectorAll('button')].map(x => { const q = x.getBoundingClientRect(); const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return top === x || x.contains(top); });
          return { b: [b.left, b.top, b.right, b.bottom], vis, btns };
        });
        await page.screenshot({ path: path.join(evidence, `F117-${zoomed ? 'zoom' : 'fit'}-${size.width}.png`) });
        assert.ok(!r.none, '막대가 보인다');
        assert.ok(r.btns.length >= 4 && r.btns.every(Boolean), `막대 단추를 모두 누를 수 있다 @${size.width} ${JSON.stringify(r)}`);
        assert.ok(r.b[0] >= r.vis.L - 1 && r.b[2] <= r.vis.R + 1 && r.b[1] >= r.vis.T - 1 && r.b[3] <= r.vis.B + 1, `막대가 보이는 칸 안 @${size.width} ${JSON.stringify(r)}`);
      }
    });
  }

  test(`${engine}: F119·F120 창 크기·패널 접기·보기 바꾸기 뒤 조각 층과 자르기 덮개가 그림을 따라간다`, { timeout: 180000 }, async t => {
    const { page, evidence } = await open(t, engine, SIZES[2], { manual: true });
    await page.locator(`${P} [data-ai-edit-tool="crop"]`).click(); await page.waitForTimeout(300);
    const b = await page.locator(IMG).boundingBox();
    await drag(page, [b.x + b.width * .03, b.y + b.height * .3], [b.x + b.width * .2, b.y + b.height * .6]);
    const hostGap = () => page.evaluate(() => {
      const img = document.querySelector('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img').getBoundingClientRect(), h = document.querySelector('#ai-image-panel .ai-crop-host').getBoundingClientRect();
      return [h.x - img.x, h.y - img.y, h.width - img.width, h.height - img.height].map(Math.round);
    });
    for (const step of ['left', 'resize']) {
      if (step === 'left') await page.locator(`${P} [data-panel-toggle="left"]`).first().click(); else await page.setViewportSize(SIZES[1]);
      await page.waitForTimeout(700);
      const g = await hostGap(); assert.ok(g.every(n => Math.abs(n) <= 1), `자르기 덮개가 그림과 어긋남(${step}) ${JSON.stringify(g)}`);
    }
    await page.setViewportSize(SIZES[2]); await page.waitForTimeout(500);
    await page.locator(`${P} [data-crop-action="cutout"]`).click();
    await page.waitForSelector(`${P} img[data-ai-piece]`, { timeout: 20000 });
    const gap = () => page.evaluate(() => {
      const img = document.querySelector('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img').getBoundingClientRect(), l = document.querySelector('#ai-image-panel .ai-cut-pieces').getBoundingClientRect();
      return [l.x - img.x, l.y - img.y, l.width - img.width, l.height - img.height].map(Math.round);
    });
    const steps = [() => page.setViewportSize(SIZES[1]), () => page.locator(`${P} [data-panel-toggle="right"]`).first().click(), () => page.locator(`${P} [data-ai-layout-mode="result"]`).click()];
    for (const [i, go] of steps.entries()) {
      await go(); await page.waitForTimeout(700);
      const g = await gap(); assert.ok(g.every(n => Math.abs(n) <= 1), `조각 층이 그림과 어긋남(단계 ${i}) ${JSON.stringify(g)}`);
    }
    await page.screenshot({ path: path.join(evidence, 'F119-after.png') });
  });

  test(`${engine}: F116 가운데 도구 줄이 한 줄을 지키고 라벨·코멘트 표시는 눈 메뉴로 누를 수 있다`, { timeout: 240000 }, async t => {
    const cases = [[SIZES[0], ''], [{ width: 1100, height: 800 }, ''], [SIZES[1], 'wide'], [SIZES[2], '']];
    for (const [size, screen] of cases) {
      const { page, evidence } = await open(t, engine, size, { manual: true, screen });
      const r = await page.evaluate(() => {
        const q = s => document.querySelector(`#ai-image-panel ${s}`), b = e => e.getBoundingClientRect();
        const heading = q('.ai-compare-heading'), conv = b(q('.ai-conversation')), ann = q('.ai-annotation-toolbar');
        const hit = el => { const x = b(el); const top = document.elementFromPoint(x.x + x.width / 2, x.y + x.height / 2); return top === el || el.contains(top); };
        const compact = heading.dataset.aiFit === 'compact';
        const eye = q('[data-ai-visibility-button]');
        const kids = [...heading.children].filter(c => c.getBoundingClientRect().width > 0);
        const right = Math.max(...kids.map(c => b(c).right));
        return { compact, h: b(heading).height, heads: Math.round(heading.scrollWidth - heading.clientWidth), annRight: b(ann).right, convLeft: conv.left, right,
          label: hit(q('[data-ai-label-toggle]')), comment: hit(q('[data-ai-comment-visibility]')), eye: compact ? hit(eye) : null };
      });
      await page.screenshot({ path: path.join(evidence, `F116-${size.width}${screen ? '-' + screen : ''}.png`), clip: { x: 0, y: 0, width: size.width, height: 160 } });
      const tag = `@${size.width}${screen} ${JSON.stringify(r)}`;
      assert.ok(r.heads <= 1, `머리줄이 넘친다 ${tag}`);
      assert.ok(r.right <= r.convLeft + 1, `도구 줄이 오른쪽 칸 밑으로 들어간다 ${tag}`);
      assert.ok(r.h < 50, `한 줄(높이 유지) ${tag}`);
      if (r.compact) {
        assert.ok(r.eye, `눈 아이콘을 누를 수 있다 ${tag}`);
        await page.locator(`${P} [data-ai-visibility-button]`).click();
        const menu = await page.evaluate(() => { const m = document.querySelector('#ai-image-panel .ai-visibility-menu'); return { open: !m.hidden, items: [...m.querySelectorAll('[role=menuitemcheckbox]')].map(i => i.textContent.replace('✓', '').trim()), r: m.getBoundingClientRect().toJSON() }; });
        assert.ok(menu.open && menu.items.join() === '라벨,코멘트', JSON.stringify(menu));
        assert.ok(menu.r.right <= size.width && menu.r.bottom <= size.height, `메뉴가 화면 안 ${JSON.stringify(menu)}`);
        const before = await page.locator(`${P} [data-ai-comment-visibility]`).getAttribute('aria-pressed');
        await page.screenshot({ path: path.join(evidence, `F116-menu-${size.width}${screen ? '-' + screen : ''}.png`), clip: { x: 0, y: 0, width: size.width, height: 260 } });
        await page.locator(`${P} .ai-visibility-item`).nth(1).click();
        assert.notEqual(await page.locator(`${P} [data-ai-comment-visibility]`).getAttribute('aria-pressed'), before, '메뉴의 「코멘트」가 진짜 스위치를 바꾼다');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator(`${P} .ai-visibility-menu`).evaluate(m => m.hidden), true, 'Esc로 메뉴가 닫힌다');
      } else {
        assert.ok(r.label && r.comment, `라벨·코멘트 스위치를 누를 수 있다 ${tag}`);
      }
    }
  });

  test(`${engine}: F122 내보내기 줄이 좁을 때 2×2 두 줄이고 톱니가 저장 칸 안에 있다`, { timeout: 180000 }, async t => {
    for (const size of SIZES) {
      const { page, evidence } = await open(t, engine, size, { manual: true });
      const r = await page.evaluate(() => {
        const q = s => document.querySelector(`#ai-image-panel ${s}`), b = e => e.getBoundingClientRect();
        const save = q('[data-ai-save-selected]'), copy = q('[data-ai-copy-selected]'), ins = q('[data-ai-insert-selected]'), exam = q('[data-ai-exam-send]'), gear = q('.ai-save-where-gear');
        const over = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
        const btns = [save, copy, ins, exam].map(b);
        const copyText = copy.querySelector('span');
        return { rows: new Set(btns.map(x => Math.round(x.top))).size, gearInSave: b(gear).left >= b(save).left && b(gear).right <= b(save).right, gearOverlap: [copy, ins, exam].some(x => over(b(gear), b(x))),
          copyClipped: copyText ? copyText.scrollWidth > copyText.clientWidth + 1 : false, examClipped: exam.scrollWidth > exam.clientWidth + 1, saveClipped: save.scrollWidth > save.clientWidth + 1, widthCols: new Set(btns.map(x => Math.round(x.left))).size };
      });
      await page.screenshot({ path: path.join(evidence, `F122-${size.width}.png`) });
      assert.ok(!r.gearOverlap, `톱니가 다른 단추와 겹침 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(r.gearInSave, `톱니는 저장 칸 안 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(!r.copyClipped && !r.examClipped && !r.saveClipped, `단추 글자가 잘리지 않는다 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(r.rows <= 2 && (r.rows === 2 ? r.widthCols === 2 : true), `한 줄 또는 2×2 @${size.width} ${JSON.stringify(r)}`);
    }
  });

  test(`${engine}: F121 텍스트 도구로 가장자리를 눌러도 그림 칸이 밀리지 않고 간단 편집기 단추가 보인다`, { timeout: 180000 }, async t => {
    for (const size of [SIZES[0], SIZES[2]]) {
      const { page, evidence } = await open(t, engine, size, { manual: true });
      await page.locator(`${P} [data-ai-edit-tool="text"]`).click(); await page.waitForTimeout(300);
      const b = await page.locator(IMG).boundingBox();
      await page.mouse.click(b.x + b.width - 6, b.y + b.height - 6); await page.waitForTimeout(400);
      await page.keyboard.type('세포막', { delay: 10 }); await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const img = document.querySelector('#ai-image-panel .is-ai-active-candidate .ai-preview-stage > img'), st = img.parentElement, box = document.querySelector('#ai-image-panel .lfi-simple');
        const btns = box ? [...box.querySelectorAll('button')].map(x => { const q = x.getBoundingClientRect(); const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return top === x || x.contains(top); }) : [];
        const bq = box?.getBoundingClientRect(), sq = st.getBoundingClientRect();
        return { scroll: [st.scrollLeft, st.scrollTop], imgDx: Math.round(img.getBoundingClientRect().x - sq.x), btns, inside: !!bq && bq.left >= sq.left - 1 && bq.right <= sq.right + 1 };
      });
      await page.screenshot({ path: path.join(evidence, `F121-${size.width}.png`) });
      assert.deepEqual(r.scroll, [0, 0], `그림 칸이 스크롤되면 안 된다 @${size.width}`);
      assert.equal(r.imgDx, 0, '그림이 밀리지 않는다');
      assert.ok(r.btns.length >= 5 && r.btns.every(Boolean), `간단 편집기 단추를 모두 누를 수 있다 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(r.inside, '간단 편집기가 그림 칸 안에 있다');
    }
  });
}
