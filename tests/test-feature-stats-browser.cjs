const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve, extname, join} = require('node:path');
const {webkit, chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = resolve(__dirname,'..');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png'};
const MODULE = '/js/feature-stats.js?v=1.8.1-feature-stats';

async function open(browser, {official = true, tools = false} = {}) {
  const context = await browser.newContext({viewport:{width:1440,height:900}, reducedMotion:'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const sent = [], errors = [], state = {online:true};
  page.on('pageerror',error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(navigator,'webdriver',{get:() => false}));
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === '/api/stats') {
      if (!state.online) return route.abort();
      if (request.method() === 'POST') sent.push(request.postDataJSON());
      return route.fulfill({status:204, headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type'}});
    }
    if (!['www.5e.ai.kr','other.example.org'].includes(url.hostname)) return route.abort();
    const file = join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    try { return route.fulfill({body:readFileSync(file), contentType:types[extname(file)] || 'application/octet-stream'}); }
    catch (error) { if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error; return route.fulfill({status:404}); }
  });
  await page.goto((official ? 'https://www.5e.ai.kr/' : 'https://other.example.org/') + (tools ? '?harness=0' : ''), {waitUntil:'load'});
  if (tools) {
    await page.waitForSelector('#start-screen');
    assert.equal(await dialog(page).count(),0,'시작 창 위에는 묻지 않는다');
    await page.evaluate(() => document.getElementById('start-screen').remove());
  }
  const call = (name, ...args) => page.evaluate(async ([path, fn, values]) => (await import(path))[fn](...values), [MODULE,name,args]);
  return {context, page, sent, errors, state, call};
}
const dialog = page => page.getByRole('alertdialog',{name:'기능 사용 통계를 보내 주시겠어요?'});

async function verify(engine) {
  const browser = await engine.launch();
  try {
    const refuse = await open(browser);
    await dialog(refuse.page).waitFor();
    if (process.env.EVIDENCE_DIR) await refuse.page.screenshot({path:join(process.env.EVIDENCE_DIR,`동의창-${engine.name()}.png`)});
    await refuse.page.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.srcdoc = '<textarea></textarea>';
      frame.onload = () => { frame.contentDocument.querySelector('textarea').focus(); frame.dataset.done = '1'; };
      document.body.append(frame);
    });
    await refuse.page.waitForSelector('iframe[data-done]',{state:'attached'});
    await refuse.page.waitForFunction(() => document.activeElement?.closest('.cd-dialog'));
    await refuse.page.keyboard.press('Escape');
    await dialog(refuse.page).waitFor({state:'detached'});
    await refuse.call('recordFeature','hwp','ok',{ms:900});
    await refuse.page.keyboard.press('Shift');
    await refuse.call('flushFeatureStats');
    assert.deepEqual(refuse.sent,[],'동의하지 않으면 아무것도 보내지 않는다');
    assert.equal(await refuse.page.evaluate(() => localStorage.getItem('5e.featureStats')),'no');
    await refuse.context.close();

    const chat = await open(browser);
    await dialog(chat.page).getByRole('button',{name:'동의하고 보내기'}).click();
    const frame = chat.page.frameLocator('#harness-workspace iframe').first();
    await frame.locator('body').press('Shift');
    await chat.call('flushFeatureStats');
    assert.deepEqual(chat.sent.map(({active,spots,results}) => ({active,spots,results})),[{active:true,spots:{},results:[]}],'대화 화면 안에서 쓴 시각도 센다');
    await chat.page.evaluate(() => dispatchEvent(new CustomEvent('5e:open-settings',{detail:{page:'general'}})));
    const toggle = chat.page.locator('#pref-feature-stats');
    await chat.page.waitForSelector('#pref-feature-stats[aria-checked="true"]');
    await toggle.click();
    await chat.page.waitForSelector('#pref-feature-stats[aria-checked="false"]');
    await chat.call('recordFeature','hwp','ok',{ms:900});
    await chat.call('flushFeatureStats');
    assert.equal(chat.sent.length,1,'설정에서 끄면 그때부터 보내지 않는다');
    await chat.context.close();

    const accept = await open(browser,{tools:true});
    await dialog(accept.page).getByRole('button',{name:'동의하고 보내기'}).click();
    await accept.page.click('#file-menu-btn');
    await accept.page.keyboard.press('Escape');
    await accept.call('recordFeature','hwp','fail',{ms:11000,reason:'convert'});
    await accept.call('recordFeature','hwp','ok',{ms:900});
    await accept.call('recordFeature','save','stop');
    accept.state.online = false;
    await accept.call('flushFeatureStats');
    assert.deepEqual(accept.sent,[]);
    accept.state.online = true;
    await accept.call('flushFeatureStats');
    assert.equal(accept.sent.length,1);
    const [body] = accept.sent;
    assert.deepEqual(Object.keys(body).sort(),['active','os','results','source','spots','version']);
    assert.equal(body.active,true);
    assert.equal(body.spots.file,1);
    assert.deepEqual(body.results,[{feature:'hwp',outcome:'fail',time:5,reason:'convert'},{feature:'hwp',outcome:'again',time:0},{feature:'save',outcome:'stop'}]);
    await accept.call('flushFeatureStats');
    assert.equal(accept.sent.length,1,'보낸 기록은 다시 보내지 않는다');

    assert.deepEqual([...refuse.errors,...chat.errors,...accept.errors],[]);
    await accept.context.close();

    const elsewhere = await open(browser,{official:false, tools:true});
    assert.equal(await elsewhere.call('featureStatsAvailable'),false);
    assert.equal(await dialog(elsewhere.page).count(),0);
    await elsewhere.context.close();
    console.log('통과',engine.name(),'동의·거절·재전송·끄기·공식 주소 밖');
  } finally {
    await browser.close();
  }
}
(async () => { await Promise.all([chromium,webkit].map(verify)); })().catch(error => { console.error(error); process.exitCode = 1; });
