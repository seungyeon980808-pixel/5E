const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve,join} = require('node:path');
const {webkit, chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const pageSource = readFileSync(resolve(__dirname,'../page/index.html'),'utf8');
const date = new Date(Date.now()+32400000).toISOString().slice(0,10);
const desktop = 'https://5e-desktop-usage.5e-desktop.workers.dev/api/desktop-usage';

async function verify(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({reducedMotion:'reduce', userAgent:'Mozilla/5.0 Safari/605.1.15',colorScheme:'light'});
    page.setDefaultTimeout(10000);
    const id = crypto.randomUUID();
    let mode='web';
    const writes=[];
    await page.addInitScript(value=>{
      Object.defineProperty(navigator,'webdriver',{get:()=>false});
      localStorage.setItem('5e.visitor.v1',value);
    },id);
    await page.route('**/*', async route=>{
      const req=route.request();
      const url=new URL(req.url());
      const headers={'Access-Control-Allow-Origin':req.headers().origin || '*'};
      if(url.pathname==='/page/') {
        const body=mode==='web'?pageSource:pageSource.replace('</head>',`<meta name="5e-desktop-usage" content="${desktop}"></head>`);
        return route.fulfill({body,contentType:'text/html; charset=utf-8'});
      }
      // 구역·단추 집계는 0.8초 머문 뒤 따로 보내며 test-page-reach-browser.cjs가 본다. 느린 컴퓨터에서 이용 수 기록에 섞이지 않게 한다.
      if(url.origin==='https://5e-stats.5e-desktop.workers.dev') return route.abort();
      if(req.method()==='POST') writes.push([url.pathname,req.postDataJSON()]);
      if(url.pathname==='/api/visitor-stats' || url.pathname==='/api/reviews/usage') {
        return route.fulfill({headers,json:{date,timezone:'Asia/Seoul',total:16,today:3}});
      }
      if(req.url()===desktop) {
        if(mode==='offline')return route.abort();
        return route.fulfill({headers,json:{date:mode==='stale'?'2000-01-01':date,timezone:'Asia/Seoul',total:7,today:2}});
      }
      if(url.pathname==='/api/reviews')return route.fulfill({headers,json:{reviews:[],offices:{},subjects:[]}});
      if(url.pathname.startsWith('/page/talk/'))return route.fulfill({path:resolve(__dirname,'..','.'+url.pathname)});
      return route.abort();
    });
    const official='https://www.5e.ai.kr/page/#voices';
    const check=async (url, expected)=>{
      const target = new URL(url);
      target.searchParams.set('scenario',mode);
      await page.goto(target.href);
      assert.equal(await page.locator('meta[name="5e-desktop-usage"]').count(),mode==='web'?0:1);
      await page.waitForFunction(([total,today])=>{
        const value=key=>document.querySelector(`[data-${key}] [aria-label]`)?.getAttribute('aria-label');
        return value('total')===total && value('today')===today;
      },expected);
    };
    await check(official,['16','3']);
    assert.deepEqual(writes,[['/api/visitor-stats',{visitorId:id}]]);
    mode='both';
    await check(official,['23','5']);
    if(process.env.EVIDENCE_DIR)await page.locator('.vnums').screenshot({path:join(process.env.EVIDENCE_DIR,`합산-${engine.name()}.png`)});
    mode='offline';
    await check(official,['16','3']);
    mode='stale';
    await check(official,['16','3']);
    await check('https://5e-reviews.5e-desktop.workers.dev/page/#voices',['16','3']);
    assert.deepEqual(writes,Array(4).fill(['/api/visitor-stats',{visitorId:id}]));
    console.log('통과',engine.name(),'웹 번호 공유·같은 날 합산·오프라인·날짜 오류·별도 주소 조회');
  } finally {
    await browser.close();
  }
}
(async()=>{for(const engine of [chromium,webkit])await verify(engine);})().catch(error=>{console.error(error);process.exitCode=1;});
