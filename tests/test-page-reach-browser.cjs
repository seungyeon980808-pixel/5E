const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {webkit, chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source = readFileSync(resolve(__dirname,'../page/index.html'),'utf8');

async function verify(engine) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({reducedMotion:'reduce', userAgent:'Mozilla/5.0 Safari/605.1.15'});
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const sent = [];
    let notify = () => {};
    await page.addInitScript(() => Object.defineProperty(navigator,'webdriver',{get:() => false}));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type'};
      if (url.pathname === '/page/') return route.fulfill({body:source,contentType:'text/html; charset=utf-8'});
      if (url.pathname === '/api/stats') {
        if (request.method() === 'POST') { sent.push(request.postDataJSON()); notify(); }
        return route.fulfill({status:204,headers});
      }
      return route.abort();
    });
    const until = check => new Promise((done, fail) => {
      const limit = setTimeout(() => fail(new Error('집계 신호 미수신 ' + JSON.stringify(sent))),10000);
      notify = () => { if (check()) { clearTimeout(limit); done(); } };
      notify();
    });
    const has = (kind, name) => sent.some(body => body[kind]?.includes(name));
    await page.goto('https://www.5e.ai.kr/page/');
    await until(() => has('reach','top'));
    await page.evaluate(() => document.getElementById('faq').scrollIntoView({behavior:'instant'}));
    await until(() => has('reach','faq'));
    await page.evaluate(() => {
      document.querySelector('button.lk.more').click();
      document.getElementById('voices').scrollIntoView({behavior:'instant'});
    });
    await until(() => has('reach','reviews'));
    assert.equal(has('clicks','maker'),false,'스크립트가 누른 단추는 세지 않는다');
    await page.click('button.vask');
    await until(() => has('clicks','review'));
    await page.evaluate(() => document.getElementById('faq').scrollIntoView({behavior:'instant'}));
    await page.click('button.lk.more');
    await until(() => has('clicks','maker'));
    assert.equal(sent.filter(body => body.reach?.includes('faq')).length,1);
    assert.equal(has('reach','image'),false,'지나치기만 한 구역은 세지 않는다');
    for (const body of sent) assert.deepEqual(Object.keys(body).length,2,JSON.stringify(body));
    console.log('통과',engine.name(),'구역 도달·직접 누름·중복 제외');
  } finally {
    await browser.close();
  }
}
(async () => { await Promise.all([chromium,webkit].map(verify)); })().catch(error => { console.error(error); process.exitCode = 1; });
