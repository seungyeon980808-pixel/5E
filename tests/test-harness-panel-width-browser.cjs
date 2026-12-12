// 12-12: 하네스 결과물 칸(#rp) 기본 폭이 너무 넓었다(1512 창에서 680~790) → 창 폭의 30%(380~600), 대화 칸은 460 이상.
// 끈 폭은 5e.harness.panelW에 기억, 두 번 누르면 기본으로. 입력칸 위 흐림 띠는 클릭을 통과하고, 대화 목록 아래 여백이 띠만큼 더 있다.
// 12-12: 대화 머리줄 아래 흐림 띠도 같은 원리(클릭 통과·목록 위 여백).
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  for (const name of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[name].launch({ headless: true });
    try {
      for (const [W, H, want] of [[1512, 945, [440, 470]], [1024, 700, [300, 380]]]) {
        const page = await browser.newPage({ viewport: { width: W, height: H } });
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.removeItem('5e.harness.panelW'); });
        const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
        await page.goto(base + (base.includes('?') ? '&' : '?') + 'harness=1', { waitUntil: 'networkidle' });
        await page.waitForFunction(() => !!document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness?.showView);
        const f = page.frames().find(x => /assets\/harness\/index\.html/.test(x.url()));
        await f.evaluate(() => { const h = window.__harness; h.work.chat.push({ role: 'me', text: '점검해 줘', at: new Date().toISOString() }); h.showView('work'); h.render(); if (document.querySelector('#work').classList.contains('panel-off')) document.querySelector('#bPane').click(); });
        await f.locator('#thread .msg.u').filter({hasText:'점검해 줘'}).first().waitFor();
        await f.evaluate(async()=>{
          await document.fonts.ready;
          const work=document.querySelector('#work');
          await Promise.all(work.getAnimations({subtree:true})
            .filter(a=>a.effect.getComputedTiming().endTime!==Infinity)
            .map(a=>a.finished.catch(()=>{})));
        });
        const m = () => f.evaluate(() => { const r = s => Math.round(document.querySelector(s).getBoundingClientRect().width); return { rp: r('#rp'), chat: r('#work .chat'), ls: localStorage.getItem('5e.harness.panelW') }; });
        let now = await m();
        assert.ok(now.rp >= want[0] && now.rp <= want[1], `${name} ${W}: 기본 결과물 칸 ${now.rp}`);
        assert.ok(now.chat >= 459, `${name} ${W}: 대화 칸 460 이상 (${now.chat})`);
        const fade = await f.evaluate(() => { const c = getComputedStyle(document.querySelector('.composer'), '::before'); return { pe: c.pointerEvents, h: parseFloat(c.height), pad: parseFloat(getComputedStyle(document.querySelector('#scroll')).paddingBottom) }; });
        assert.equal(fade.pe, 'none', `${name}: 흐림 띠는 클릭 통과`);
        assert.ok(fade.h >= 32 && fade.h <= 48 && fade.pad >= fade.h + 20, `${name}: 흐림 띠 ${fade.h}·아래 여백 ${fade.pad}`);
        // 12-12: 대화 머리줄 바로 아래에도 흐림 띠(위로 올라가는 글이 바탕색으로 사라짐) — 클릭 통과, 맨 위에선 첫 글이 띠 아래에서 시작.
        const top = await f.evaluate(() => { const hd = document.querySelector('#work .chat>.head'), c = getComputedStyle(hd, '::after'), s = document.querySelector('#scroll'); s.scrollTop = 0; const first = document.querySelector('#thread .msg'); return { pe: c.pointerEvents, h: parseFloat(c.height), bg: c.backgroundImage, headBottom: hd.getBoundingClientRect().bottom, firstTop: first.getBoundingClientRect().top }; });
        assert.equal(top.pe, 'none', `${name}: 위 흐림 띠는 클릭 통과`);
        assert.ok(top.h >= 24 && top.h <= 32 && /gradient/.test(top.bg), `${name}: 위 흐림 띠 ${top.h}`);
        assert.ok(top.firstTop >= top.headBottom + top.h, `${name}: 맨 위에서 첫 글이 띠에 가리지 않음 ${JSON.stringify(top)}`);
        if (W === 1512) {
          const sb = await (await f.$('#splitter')).boundingBox();
          const x = sb.x + sb.width / 2, y = sb.y + sb.height / 2;
          await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 120, y, { steps: 6 }); await page.mouse.up();
          now = await m();
          assert.ok(Math.abs(now.rp - 574) <= 6 && Number(now.ls) === now.rp, `${name}: 끈 폭 기억 ${JSON.stringify(now)}`);
          await page.mouse.move(x - 120, y); await page.mouse.down(); await page.mouse.move(5, y, { steps: 6 }); await page.mouse.up();
          now = await m();
          assert.ok(now.chat >= 459, `${name}: 끌어도 대화 칸 460 이상 (${now.chat})`);
          await f.evaluate(() => document.querySelector('#splitter').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
          now = await m();
          assert.ok(now.rp >= want[0] && now.rp <= want[1] && now.ls === null, `${name}: 두 번 누르면 기본 폭 ${JSON.stringify(now)}`);
        }
        assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
        await page.close();
      }
      console.log(`PASS harness panel width ${name}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
