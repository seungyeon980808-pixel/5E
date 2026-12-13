const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, _electron} = require('playwright');
const root = path.resolve(__dirname, '..');
const out = process.env.EVIDENCE_DIR;
assert(out, 'EVIDENCE_DIR required');
const native = process.env.FULLSCREEN_ENGINE === 'electron';
const kind = native ? 'electron' : 'chromium';
const results = {engine:kind, pass:false, scenarios:[]};
fs.mkdirSync(out, {recursive:true});
(async () => {
 let browser, app, page;
 try {
  if (native) {
   assert.equal(process.platform, 'darwin', 'native macOS scenario');
   app = await _electron.launch({args:[root, '--disk-cache-size=1048576'], env:{...process.env,
    FIVE_E_DEV_USER_DATA:path.join(out,'electron-profile'), FIVE_E_DISABLE_GPU:'1'}});
   page = await app.firstWindow();
   await page.waitForURL(url => url.pathname.endsWith('/index.html'));
   results.identity = await app.evaluate(({app}) => ({appPath:app.getAppPath(),platform:process.platform}));
   assert.equal(fs.realpathSync(results.identity.appPath),fs.realpathSync(root));
   page.on('console', msg => { if(msg.type()==='error') console.error(msg.text()); });
   await page.goto(page.url()+'?harness=1');
   await page.evaluate(() => window.fiveEDesktop.startWindow.expand());
   await app.evaluate(({BrowserWindow}) => { const w=BrowserWindow.getAllWindows()[0]; globalThis.__fullscreenTrace=[]; for(const event of ['enter-full-screen','leave-full-screen'])w.on(event,()=>globalThis.__fullscreenTrace.push({event,at:Date.now()})); });
  } else {
   browser = await chromium.launch();
   page = await browser.newPage({viewport:{width:1360,height:850}});
   await page.goto(process.env.PREVIEW_URL+'?harness=1');
  }
  await page.waitForFunction(() => window.fiveEHarnessOpenTool);
  const frame = page.frameLocator('#harness-workspace iframe');
  await frame.locator('#bSide').waitFor();
  const source = await page.evaluate(async () => {
   const url = new URL('./js/tool-area-fullscreen.js',location.href);
   return await (await fetch(url)).text();
  });
  assert.equal(source,fs.readFileSync(path.join(root,'js/tool-area-fullscreen.js'),'utf8'),'running candidate source');
  async function state(expected) {
   await page.waitForFunction(expected => document.documentElement.dataset.fullscreen === (expected?'on':'off'), expected);
   const observed = native ? await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/index.html')).isFullScreen())
    : await page.evaluate(() => !!document.fullscreenElement);
   assert.equal(observed,expected,'real native/browser fullscreen state');
   return observed;
  }
  async function snapshot() {
   return frame.locator('#app').evaluate(async el => {
    getComputedStyle(el).gridTemplateColumns;
    await Promise.all(el.getAnimations().map(animation=>animation.finished));
    return {collapsed:el.classList.contains('side-off'),
    sideVisible:getComputedStyle(el.querySelector('.side')).visibility,sideWidth:el.querySelector('.side').getBoundingClientRect().width,
    sameNode:el.querySelector('.side')===window.__fullscreenSide}; });
  }
  await frame.locator('.side').evaluate(el => { window.__fullscreenSide=el; });
  await page.evaluate(() => window.fiveEHarnessOpenTool('image'));
  const button = page.locator('.tool-area-floating');
  for (const collapsed of [false,true]) {
   if ((await snapshot()).collapsed !== collapsed) await frame.locator('#bSide').press('Meta+b');
   await frame.locator('#app').evaluate((el,collapsed)=>{if(el.classList.contains('side-off')!==collapsed)throw new Error('sidebar shortcut did not change state');},collapsed);
   const before = await snapshot();
   await button.click();
   await state(true);
   await page.waitForFunction(() => document.querySelector('.tool-area-floating').getAttribute('aria-pressed')==='true');
   const during = await snapshot();
   assert.deepEqual(during,before,'sidebar visibility, width, fold state and DOM identity stay intact');
   assert.equal(await page.locator('#harness-workspace').evaluate(el => getComputedStyle(el).visibility),'visible');
   const artifact = `${kind}-${collapsed?'collapsed':'expanded'}-fullscreen.png`;
   await page.screenshot({path:path.join(out,artifact)});
   // A second click must exit the real window, not only update CSS.
   await button.click(); await state(false);
   assert.deepEqual(await snapshot(),before);
   results.scenarios.push({scenario:`image/${collapsed?'collapsed':'expanded'}/button roundtrip`,pass:true,
    observable:{entered:true,exited:true,before,during,after:await snapshot()},artifact});
  }
  await button.click(); await state(true); await page.keyboard.press('Escape'); await state(false);
  results.scenarios.push({scenario:'image/Escape',pass:true,observable:'real fullscreen=false'});
  if (native) {
   await button.click(); await state(true);
   await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w=>w.isFullScreen()).setFullScreen(false));
   await state(false);
   await page.waitForFunction(() => document.querySelector('.tool-area-floating').getAttribute('aria-pressed')==='false');
   results.scenarios.push({scenario:'macOS window exit event',pass:true,observable:'BrowserWindow.isFullScreen=false; aria-pressed=false'});
  }
  await page.evaluate(() => window.fiveEHarness.open());
  await frame.locator('#homePlus').click();
  await frame.locator('#homeMore [data-wt-start]').click();
  await frame.locator('.wt-menu [data-wt-open=card]').click();
  const innerButton = frame.locator('.wt-strip .tool-area-toggle');
  await innerButton.waitFor();
  await frame.locator('#rp').evaluate(el => { window.__fullscreenPanel=el; });
  const before = await snapshot();
  await innerButton.click(); await state(true);
  assert.deepEqual(await snapshot(),before);
  assert.equal(await frame.locator('#rp').evaluate(el => el===window.__fullscreenPanel),true);
  await page.screenshot({path:path.join(out,kind+'-harness-fullscreen.png')});
  await innerButton.press('Escape'); await state(false);
  assert.equal(await frame.locator('#rp').evaluate(el => el===window.__fullscreenPanel),true);
  await innerButton.click(); await state(true);
  await frame.locator('.wt-strip [data-hide]').click(); await state(false);
  results.scenarios.push({scenario:'harness iframe/button, Escape and close',pass:true,
   observable:'real fullscreen entered/exited; sidebar and panel nodes preserved',artifact:kind+'-harness-fullscreen.png'});
  if(app) {
   // 닫기가 macOS 진입 애니메이션보다 먼저 와도 진입 완료 뒤 빠져나온다.
   await page.evaluate(() => window.fiveEHarnessOpenTool('image'));
   await app.evaluate(({BrowserWindow}) => {
    const w=BrowserWindow.getAllWindows()[0];
    globalThis.__fullscreenClosed = new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>reject(new Error('close during entry did not exit')),15000);
     w.once('leave-full-screen',()=>{clearTimeout(timeout);resolve(!w.isFullScreen());});
    });
   });
   await button.evaluate(el=>{el.click();document.querySelector('.tool-area-home').click();});
   assert.equal(await app.evaluate(()=>globalThis.__fullscreenClosed),true);
   await state(false);
   results.scenarios.push({scenario:'close during native enter transition',pass:true,observable:'leave-full-screen fired; BrowserWindow.isFullScreen=false'});
   results.nativeTrace=await app.evaluate(()=>globalThis.__fullscreenTrace);
  }
  results.pass=true;
  console.log('PASS '+kind+' real fullscreen, sidebar states, iframe, Escape and close');
 } catch(error) {
  results.error=error.stack;
  if(app) results.nativeTrace=await app.evaluate(()=>globalThis.__fullscreenTrace);
  if(app) results.nativeWindows=await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().map(w=>({url:w.webContents.getURL(),full:w.isFullScreen(),fullable:w.isFullScreenable(),resizable:w.isResizable(),visible:w.isVisible(),bounds:w.getBounds()})));
  if(page) results.renderer=await page.evaluate(()=>({fullscreen:document.documentElement.dataset.fullscreen,pressed:document.querySelector('.tool-area-floating')?.getAttribute('aria-pressed'),native:!!window.fiveEDesktop?.fullscreen})).catch(()=>null);
  if(page) await page.screenshot({path:path.join(out,kind+'-failure.png')}).catch(()=>{});
  throw error;
 } finally {
  fs.writeFileSync(path.join(out,kind+'-results.json'),JSON.stringify(results,null,2));
  if(app) await app.close();
  if(browser) await browser.close();
 }
})().catch(error => {console.error(error);process.exitCode=1;});
