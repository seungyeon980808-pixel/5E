// 1.7.3 밤샘 narrow 갈래: 좁은 화면·창 넘침 재현 검사(F101·F102·F104·F147·F148·F155 …).
// 장면마다 함수 하나. 시안 29 추천안대로 겹침·잘림이 없어야 한다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const only = process.env.NARROW_ONLY ? process.env.NARROW_ONLY.split(',') : null;

async function open(engine, origin, { width = 1024, height = 700, query = '?mode=pro&mobile=0&exam=0' } = {}) {
  const browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, new URL('/' + query, origin).href);
  await h.ready(page);
  await h.declineRecovery(page, { quietMs: 500 }).catch(() => {});
  return { browser, page, errors };
}
const shot = async (page, name) => { const dir = process.env.NARROW_SHOTS; if (dir) await page.screenshot({ path: `${dir}/${name}.png` }); };

const scenes = {
  // F104: 페이지를 여러 개 추가해도 지금 페이지 탭이 탭 줄 안에 보인다.
  async pagesActiveTab(engine, origin) {
    for (const [w, hgt] of [[1024, 700], [1280, 800]]) {
      const { browser, page, errors } = await open(engine, origin, { width: w, height: hgt });
      try {
        for (let i = 0; i < 9; i++) await page.locator('#page-add').click();
        await page.waitForTimeout(150);
        const r = await page.evaluate(() => { const a = document.querySelector('#page-tabs .page-tab.is-active').getBoundingClientRect(), t = document.querySelector('#page-tabs').getBoundingClientRect(); return { a: [a.left, a.right], t: [t.left, t.right] }; });
        assert.ok(r.a[0] >= r.t[0] - 1 && r.a[1] <= r.t[1] + 1, `${w}: active tab inside strip ${JSON.stringify(r)}`);
        await shot(page, `F104-${engine.name()}-${w}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
};

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE))
    for (const [name, fn] of Object.entries(scenes)) {
      if (only && !only.includes(name)) continue;
      await fn(engine, origin); console.log(engine.name() + ' ' + name + ' passed');
    }
}))().catch(e => { console.error(e); process.exitCode = 1; });
