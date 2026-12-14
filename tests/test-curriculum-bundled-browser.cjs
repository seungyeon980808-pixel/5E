const assert = require('node:assert/strict');
const {chromium,webkit}=require('playwright');
(async()=>{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage();
   const base=new URL(process.env.PREVIEW_URL||'http://127.0.0.1:62759/');
   await page.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
   await page.goto(new URL('assets/harness/index.html',base).href);
   for(const [code,edition,expected] of [['10통과1-01-04','2022',83],['12물리Ⅰ01-01','2015',132]]){
    await page.evaluate(async params=>(await import('./curriculum-source.js')).openCurriculumSource(params),{code,edition});
    const dialog=page.locator('dialog[open]');
    await dialog.locator('canvas:visible').waitFor({timeout:15000});
    const status=await dialog.locator('[role=status]').innerText();
    console.log(engine.name(),code,status);
    assert.ok(status.includes(expected+'쪽'));
    await dialog.getByText('닫기',{exact:true}).click();
   }
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
