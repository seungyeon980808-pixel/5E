// 12-14 설정 개편(5E-개편비교.html 「설정」): 일반·AI 연결·기능별 설정·데이터·정보 묶음,
// 회사별 계정/API 연결, 진입점마다 같은 회사·방식, 기능별 모델·생각 깊이(오른쪽 드롭다운),
// 대체 모델 접기, 이름 바꾸기, 캡처 모션 자리, 기존 저장 값 보존.
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  for (const engine of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[engine].launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(9000);
      const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
      await page.goto(base + (base.includes('?') ? '&' : '?') + 'harness=1', { waitUntil: 'networkidle', timeout: 45000 });
      // 예전 저장 값(추가 모델·풀이 모델·색 농도)이 남아 있어야 한다.
      await page.evaluate(() => localStorage.setItem('5e.harness.profiles.v1', JSON.stringify({
        extraModels: ['gpt-6.2-terra'], prefs: [[[5], [0], 0], [[2], [0], 2], [[6, 5], [1], 1], [[7], [3], 3]],
        intensity: 2, solvers: [7, 6, 5], confirmSwitch: true, customized: ['0-0'], effortPairs: [[0, 1], [1, 2], [1, 2], [2, 3]],
      })));
      const open = (detail) => page.evaluate(d => window.dispatchEvent(new CustomEvent('5e:open-settings', { detail: d })), detail);

      // 1) 묶음: 설정 · 기능별 설정 · 데이터 · 5E
      await open({ page: 'general' });
      await page.locator('.ag-sheet').waitFor();
      assert.deepEqual(await page.locator('.ag-nav .ag-g').allTextContents(), ['설정', '기능별 설정', '데이터', '5E']);
      assert.equal(await page.locator('.ag-nav [data-tab="connect"]').innerText(), 'AI 연결');

      // 2) 일반 › 이름 바꾸기 → 왼쪽 아래와 저장소, 다시 열어도 그대로
      await page.locator('#pref-user-name').fill('박 선생');
      await page.locator('#pref-user-name').press('Enter');
      await page.locator('#pref-user-name').blur();
      await page.waitForFunction(() => document.querySelector('.ag-me b')?.textContent === '박 선생');
      assert.equal(await page.locator('.ag-me .av').innerText(), '박');
      assert.equal(await page.evaluate(() => localStorage.getItem('5e.preview:5e.userName')), '박 선생');
      // 대화 화면 이름 칸도 따라간다(같은 출처 iframe의 storage 이벤트)
      const f = page.frameLocator('#harness-workspace iframe');
      await page.waitForFunction(() => document.querySelector('#harness-workspace iframe')?.contentDocument?.querySelector('#bMe .who')?.firstChild?.textContent === '박 선생');

      // 3) 진입점: 모델 고르개의 「연결 설정」(antigravity) → Gemini · 계정 연결
      await open({ page: 'connect', service: 'antigravity' });
      await page.locator('.ai-brand-tab[data-brand="gemini"][aria-selected="true"]').waitFor();
      assert.deepEqual(await page.locator('.ai-brand-tab').allInnerTexts(), ['ChatGPT', 'Claude', 'Gemini', 'DeepSeek', 'Grok']);
      assert.equal(await page.locator('.ai-brand[data-brand="gemini"] [data-method="account"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#pref-agy-status').isVisible(), true);
      assert.equal(await page.locator('#pref-gemini-key').isVisible(), false);
      await page.locator('.ai-brand[data-brand="gemini"] [data-method="api"]').click();
      await page.locator('#pref-gemini-key').waitFor();
      // 연결 필요 안내(gemini) · deepseek · codex도 같은 규칙
      for (const [svc, brand, visible] of [['gemini', 'gemini', '#pref-gemini-key'], ['deepseek', 'deepseek', '#pref-deepseek-key'], ['codex', 'chatgpt', '#pref-codex-state']]) {
        await open({ page: 'connect', service: svc });
        await page.locator(`.ai-brand-tab[data-brand="${brand}"][aria-selected="true"]`).waitFor();
        assert.equal(await page.locator(visible).isVisible(), true, svc);
      }
      // Claude: API 연결을 고르면 키 칸이 보이고 연결 방식이 api가 된다
      await page.locator('.ai-brand-tab[data-brand="claude"]').click();
      await page.locator('.ai-brand[data-brand="claude"] [data-method="api"]').click();
      await page.locator('#pref-claude-key').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('5e.ai.claudeMode')), 'api');
      assert.match(await page.locator('#pref-claude-model').innerText(), /Claude Opus 5\.5/);
      // Grok은 준비 중으로만 보인다(가짜 키 칸 없음)
      await page.locator('.ai-brand-tab[data-brand="grok"]').click();
      assert.match(await page.locator('.ai-brand[data-brand="grok"]').innerText(), /준비 중/);
      assert.equal(await page.locator('.ai-brand[data-brand="grok"] input').count(), 0);
      // 찾기: 다른 회사 칸도 맞는 줄이 보인다
      await page.locator('#pref-search').fill('딥시크');
      assert.equal(await page.locator('#pref-deepseek-key').isVisible(), true);
      await page.locator('#pref-search').fill('');

      // 4) 기능별 설정 › AI 모델: 모델 ▾ · 생각 깊이 ▾(오른쪽), 대체 모델은 접힘
      await page.locator('.ag-nav [data-tab="features"]').click();
      const exam = page.locator('select[data-feature-mode="2"][data-feature-rank="0"][data-feature-col="0"]');
      const depth = page.locator('select[data-feature-depth="2"]');
      await exam.waitFor();
      const [mb, db] = await Promise.all([exam.boundingBox(), depth.boundingBox()]);
      assert.ok(db.x > mb.x + mb.width - 1, '생각 깊이는 모델 오른쪽');
      assert.ok(Math.abs(db.y - mb.y) < 4, '같은 줄');
      assert.equal(await page.locator('#pref-feature-backup').evaluate(d => d.open), false);
      assert.equal(await page.locator('select[data-feature-rank="1"]').first().isVisible(), false);
      assert.equal(await exam.inputValue(), '6');
      assert.match(await exam.locator('option[value="3"]').innerText(), /Claude Opus 5\.5/);
      // 연결 안 된 회사 모델은 막힘(고른 값은 그대로 보임)
      await page.waitForFunction(() => document.querySelector('select[data-feature-mode="2"] option[value="3"]')?.disabled === true);
      // 연결 기본값으로 바꾸고 깊이를 「최대」로 → 하네스 저장 값만 그 칸이 바뀐다
      await exam.selectOption('0');
      await depth.selectOption('3');
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.deepEqual(saved.prefs[2][0], [0, 5]);
      assert.equal(saved.prefs[2][2], 3);
      assert.deepEqual(saved.effortPairs[2], [1, 3]);
      assert.deepEqual(saved.extraModels, ['gpt-6.2-terra']);
      assert.equal(saved.intensity, 2);
      assert.equal(saved.confirmSwitch, true);
      assert.deepEqual(saved.prefs[0], [[5], [0], 0]);
      await page.locator('#pref-feature-backup summary').click();
      assert.equal(await page.locator('select[data-feature-mode="2"][data-feature-rank="1"]').inputValue(), '5');
      // 고급 모델 설정: 이미지 모델 아래 접힘, 단계별 모델(roles)·독립 풀이(solvers)
      const adv = page.locator('#pref-feature-advanced');
      assert.equal(await adv.evaluate(d => d.open), false);
      assert.equal(await page.locator('#pref-feature-images').evaluate(d => d.nextElementSibling.id), 'pref-feature-advanced');
      await adv.locator('summary').click();
      const role = (k) => page.locator(`select[data-role-key="${k}"]`);
      const solver = (n) => page.locator(`select[data-solver-slot="${n}"]`);
      for (const k of ['analysis', 'design', 'draft', 'correction']) assert.equal(await role(k).inputValue(), '', k);
      assert.equal(await role('draft').locator('option').first().innerText(), '기본 모델 따름');
      assert.deepEqual(await Promise.all([0, 1, 2].map(n => solver(n).inputValue())), ['7', '6', '5']);
      await page.waitForFunction(() => document.querySelector('select[data-role-key="draft"] option[value="opus"]')?.disabled === true);
      // 미연결 차단을 확인한 뒤 두 서비스의 연결 상태를 모의로 공급한다.
      await page.evaluate(async()=>{const {paintFeatureAvailability}=await import('/js/settings-ai.js');paintFeatureAvailability(document,{claude:true,codex:true});});
      await page.evaluate(() => { window.__hp = 0; window.addEventListener('5e:harness-pref', () => { window.__hp++; }); return 0; });
      await role('draft').selectOption('sonnet');
      await role('analysis').selectOption('gpt-6.1-sol');
      let adv1 = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.deepEqual(adv1.roles, { draft: 'sonnet', analysis: 'gpt-6.1-sol' });
      assert.ok(await page.evaluate(() => window.__hp) >= 2, '저장 때 같은 이벤트');
      await role('draft').selectOption('');
      adv1 = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.deepEqual(adv1.roles, { analysis: 'gpt-6.1-sol' });
      // 중복 고르면 자리 교환: 풀이 ①을 ②의 모델(6)로 → ①=6, ②=7
      await solver(0).selectOption('6');
      adv1 = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.deepEqual(adv1.solvers, [6, 7, 5]);
      assert.deepEqual(await Promise.all([0, 1, 2].map(n => solver(n).inputValue())), ['6', '7', '5']);
      // 후보 밖(연결 기본값·Haiku·일반 gemini·deepseek)은 목록에 없음
      assert.equal(await solver(0).locator('option[value="0"], option[value="4"], option[value="8"], option[value="9"]').count(), 0);
      // 추천 설정 복원: roles 비우고 solvers [7,6,5], 나머지 키는 그대로
      await page.locator('[data-advanced-reset]').click();
      adv1 = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.deepEqual(adv1.roles, {});
      assert.deepEqual(adv1.solvers, [7, 6, 5]);
      assert.equal(adv1.intensity, 2);
      assert.equal(adv1.confirmSwitch, true);
      assert.deepEqual(adv1.extraModels, ['gpt-6.2-terra']);
      assert.deepEqual(adv1.prefs[2][0], [0, 5]);
      // 동료 갈래의 캡처 모션 자리
      assert.equal(await page.locator('#clip-motion-settings').count(), 1);
      // 「연결 관리」는 AI 연결로
      await page.locator('[data-open-connect]').click();
      assert.equal(await page.locator('.ag-page[data-panel="connect"]').isVisible(), true);

      // 5) 하네스 모델 고르개: 모드별 기본값 간소화 — 1순위 줄 오른쪽 생각 깊이, 대체 모델 접힘
      await page.keyboard.press('Escape');
      const menu = f.locator('#profileMenu');
      await f.locator('#homeModel').click();
      await menu.locator('[data-action="tab2"]').click();
      await menu.locator('[data-action="mode2"]').click();
      assert.equal(await menu.locator('select[data-effort]').inputValue(), '3');
      assert.equal(await menu.locator('details').evaluate(d => d.open), false);
      assert.match(await menu.locator('summary').innerText(), /대체 모델 2·3순위/);
      await menu.locator('select[data-effort]').selectOption('1');
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem('5e.harness.profiles.v1')));
      assert.equal(after.prefs[2][2], 1);
      assert.ok(after.effortPairs[2].includes(1));
      assert.deepEqual(errors, []);
      console.log(engine, '설정 개편 · AI 연결 · 기능별 모델 확인');
    } finally {
      await browser.close();
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
