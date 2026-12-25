const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function verify({ width, scheme }, engines) {
  const { reviewServer } = await import('../scripts/review-server.mjs');
  const adminToken = crypto.randomUUID();
  const server = reviewServer({ adminToken, email:'teacher@example.org' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const errors = [];
  const pages = [];
  const open = async (browser, query = '') => {
    const page = await browser.newPage({
      viewport:{ width, height: width === 390 ? 844 : 900 }, colorScheme:scheme, reducedMotion:'reduce',
    });
    pages.push(page);
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/page/${query}#voices`);
    await page.waitForSelector('#voices [name=subject]:enabled',{ state:'attached' });
    await page.locator('.nav__links a[href="#voices"]').click();
    return page;
  };
  const capture = async (page, name) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(overflow,0);
    if (!process.env.EVIDENCE_DIR) return;
    const target = page.locator('#voices');
    await target.screenshot({ path:path.join(process.env.EVIDENCE_DIR,`${width}-${scheme}-${name}.png`) });
  };
  const reload = async page => {
    await page.reload();
    await page.waitForSelector('#voices [name=subject]:enabled',{ state:'attached' });
  };
  try {
    const writer = await open(engines[0]);
    const reader = await open(engines[1]);
    const cards = reader.locator('#voices .vtrack li');
    assert.equal(await cards.count(),0);
    assert.equal(await reader.locator('#voices [data-admin],#voices .vlogin').count(),0);
    await capture(reader,'처음');
    await writer.click('#voices [data-write]');
    const text = '시험용 후기입니다. 그림을 고치고 시험지에 바로 넣었어요.';
    await writer.fill('#vtext',text);
    await writer.selectOption('#voices [name=subject]','물리학');
    assert.equal(await writer.textContent('.vprev .vby b'),'익명');
    assert.equal(await writer.textContent('.vprev .vfrom'),'물리학');
    await writer.fill('#voices [name=nick]','시험 작성자');
    await writer.selectOption('#voices [name=edu]','seoul');
    await capture(writer,'작성');
    const submit = '#voices .vact .go';
    await writer.route('**/api/reviews', route=>route.request().method()==='POST'
      ? route.fulfill({ status:503, json:{error:'연결 오류'} }) : route.fallback(), { times:1 });
    await writer.click(submit);
    await writer.waitForFunction(()=>document.querySelector('.verr').textContent==='연결 오류');
    assert.equal(await writer.inputValue('#vtext'),text);
    assert.equal(await writer.isVisible('.vdone'),false);
    await writer.click(submit);
    await writer.waitForSelector('.vdone');
    await reload(reader);
    assert.equal(await cards.count(),1);
    assert.equal(await cards.locator('p').textContent(),text);
    assert.equal(await cards.locator('b').textContent(),'시험 작성자');
    assert.equal(await cards.locator('.vfrom').textContent(),'서울특별시교육청 · 물리학');
    await cards.locator('img').evaluate(img=>img.decode());
    await capture(reader,'다른브라우저');
    await capture(writer,'등록');
    const admin = await open(engines[1],'?manage=reviews');
    const login = async value => {
      await admin.fill('.vlogin input',value);
      await admin.click('.vlogin button');
    };
    await login(crypto.randomUUID());
    await admin.waitForFunction(()=>document.querySelector('.vmsg').textContent.length>0);
    assert.equal(await admin.locator('[data-del]').count(),0);
    await login(adminToken);
    await admin.click('[data-del]');
    await admin.waitForSelector('[data-undo]');
    await reload(reader);
    assert.equal(await cards.count(),0);
    await admin.click('[data-undo]');
    await admin.waitForSelector('[data-del]');
    await reload(reader);
    assert.equal(await cards.locator('p').textContent(),text);
    await admin.click('.vlogin button');
    assert.equal(await admin.locator('[data-del]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('통과',width,scheme,'작성·실패 보존·공유·관리 권한·삭제·복구');
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await new Promise(resolve => server.close(resolve));
  }
}

(async()=>{
  const engines=[];
  try {
    engines.push(await chromium.launch());
    engines.push(await webkit.launch());
    for(const width of [1440,390])for(const scheme of ['light','dark'])await verify({width,scheme},engines);
  } finally {
    await Promise.all(engines.map(engine=>engine.close()));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
