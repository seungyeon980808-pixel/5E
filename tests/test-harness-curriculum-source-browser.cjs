const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pw=require('playwright'),out=process.env.EVIDENCE_DIR;if(!out)throw new Error('EVIDENCE_DIR required');
(async()=>{
 const generator=await pw.chromium.launch();const fixture=await generator.newPage();
 await fixture.setContent('<style>section{break-after:page;font:24px sans-serif}</style><section>TEST FIXTURE · 표지</section><section>[12물리01-01] 2022 TEST<br>[12물리Ⅰ01-01] 2015 TEST</section><section>[12물리01-01] TEST REPEAT<br>[12물리Ⅰ01-01] TEST REPEAT</section>');
 const match=path.join(out,'curriculum-test-fixture.pdf');await fixture.pdf({path:match});await fixture.setContent('<h1>TEST FIXTURE: no curriculum code</h1>');const absent=path.join(out,'curriculum-no-code.pdf');await fixture.pdf({path:absent});await generator.close();
 for(const engine of ['chromium','webkit']){
  const browser=await pw[engine].launch();try{
   const page=await browser.newPage({viewport:{width:1400,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(new URL('assets/harness/index.html',process.env.PREVIEW_URL||'http://127.0.0.1:62759/').href);await page.waitForFunction(()=>window.__harness?.work);
   await page.evaluate(()=>{const h=window.__harness;h.work.chat.push({role:'ai',text:'[근거:12물리01-01] [근거:12물리Ⅰ01-01]',at:new Date().toISOString()});h.showView('work');h.render();});
   const results=[];
   for(const [code,edition] of [['12물리01-01','2022'],['12물리Ⅰ01-01','2015']]){
    await page.locator(`[data-std="${code}"]`).click();const open=page.locator('#citePop [data-curriculum-pdf]');await open.waitFor();assert.match(await open.innerText(),new RegExp(edition));
    const text=await page.locator('#citePop .cp-std').first().innerText();assert.ok(text.length>10);
    await open.click();const dialog=page.getByRole('dialog',{name:new RegExp(edition+' 개정 교육과정 원문 PDF')});
    await dialog.locator('input[type=file]').setInputFiles(match);await dialog.locator('canvas:visible').waitFor();assert.match(await dialog.locator('[role=status]').innerText(),/2쪽 · 일치 1\/2/);
    const pixel=await dialog.locator('canvas').evaluate(c=>({width:c.width,height:c.height,ink:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data].some((v,i)=>i%4!==3&&v<200)}));assert.equal(pixel.ink,true);
    await page.screenshot({path:path.join(out,engine+'-curriculum-'+edition+'.png')});await dialog.getByRole('button',{name:'다음 일치 페이지'}).click();await page.waitForFunction(()=>document.querySelector('dialog [role=status]')?.textContent.includes('3쪽 · 일치 2/2'));
    await dialog.locator('input[type=file]').setInputFiles(absent);await dialog.locator('[role=status]').filter({hasText:'찾지 못했습니다'}).waitFor();assert.equal(await dialog.locator('canvas').isVisible(),false);await page.screenshot({path:path.join(out,engine+'-curriculum-'+edition+'-missing.png')});
    await dialog.getByText('닫기',{exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0);results.push({code,edition,text,matchedPages:[2,3],pixel,missingHasNoImage:true,closed:true});
   }
   assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,engine+'-curriculum.json'),JSON.stringify({pass:true,fixtureOnly:true,results,errors},null,2));console.log(engine,'2022/2015 selected PDF page search/render/missing PASS');
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
