const {chromium,webkit}=require(process.cwd()+'/node_modules/playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');const out=process.env.EVIDENCE_DIR;if(!out)throw new Error('EVIDENCE_DIR를 지정하세요');
(async()=>{for(const [name,engine] of Object.entries({chromium,webkit})){
 const browser=await engine.launch();try{const page=await browser.newPage({viewport:{width:1440,height:950}});
 await page.goto(new URL('assets/harness/index.html',process.env.PREVIEW_URL||'http://127.0.0.1:62759/').href);await page.waitForFunction(()=>window.__harness?.work);
 await page.evaluate(()=>{const h=window.__harness;h.work.chat.push({role:'ai',text:'원문을 확인해 보세요. [기출:p1_2025_11_05]',at:new Date().toISOString()});h.showView('work');h.render();});
 const chip=page.locator('.cite[data-kice="p1_2025_11_05"]');assert.equal(await chip.innerText(),'p1_251105');await chip.click();
 await page.locator('[data-cite-original]').waitFor({timeout:20000});await page.locator('[data-cite-original]').click();
 await page.waitForFunction(()=>{const i=document.querySelector('#citeImage img');return i?.complete&&i.naturalWidth>0;},{},{timeout:60000});
 const image=await page.locator('#citeImage img').evaluate(i=>({width:i.naturalWidth,height:i.naturalHeight}));assert.ok(image.width>500&&image.height>400);await page.screenshot({path:out+'/'+name+'-original.png'});
 await page.keyboard.press('Escape');assert.equal(await page.locator('#citeImage').evaluate(e=>e.open),false);
 await chip.click();await page.locator('[data-cite-original]').waitFor();
 // 이미 성공한 PDF는 오프라인에서도 캐시에서 열린다. 새 문서의 목록 요청 실패를 검증한다.
 await page.locator('[data-cite-original]').evaluate(el=>{const item=JSON.parse(el.dataset.citeOriginal);item.pdfFile='offline.pdf';el.dataset.citeOriginal=JSON.stringify(item);});
 await page.route('**/catalog-bootstrap.json',route=>route.abort());
 await page.locator('[data-cite-original]').click();await page.locator('#citeImage [role="status"]').filter({hasText:'불러오지 못했어요'}).waitFor();
 await page.screenshot({path:out+'/'+name+'-failure.png'});await page.keyboard.press('Escape');
 await page.unroute('**/catalog-bootstrap.json');
 await chip.click();await page.locator('[data-cite-original]').waitFor();await page.locator('[data-cite-original]').click();await page.keyboard.press('Escape');
 assert.equal(await page.locator('#citeImage').evaluate(e=>e.open),false);

 await page.evaluate(async()=>{const h=window.__harness;const {newQuestion}=await import('../exampool/sheet/model.js');const q=newQuestion('1');q.ask='물체의 가속도를 구하시오.';q.explanation='1. 힘과 질량을 확인한다.\n2. 뉴턴 운동 법칙을 적용한다.';h.X.addQuestion(h.work,q);h.X.addComment(h.work,{qid:q.id,text:'첫 번째 코멘트\n조건을 분명하게 해 주세요.'});h.X.addComment(h.work,{qid:q.id,text:'두 번째 코멘트: 풀이를 확인했습니다.'});h.render();document.querySelector('#seg [data-tab="review"]').click();});
 await page.locator('.qtabs [data-pane="sol"]').first().click();const styles=await page.locator('.qpane[data-p="sol"]').first().evaluate(e=>({font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,paragraphs:e.querySelectorAll('p').length}));assert.equal(styles.font,'14px');assert.equal(styles.paragraphs,2);assert.ok(parseFloat(styles.line)>24);
 await page.screenshot({path:out+'/'+name+'-readability.png'});fs.writeFileSync(out+'/'+name+'.json',JSON.stringify({pass:true,shortCode:'p1_251105',image,escapeClosed:true,failureMessage:true,closeDuringLoad:true,styles},null,2));console.log(name,'PASS',image,styles);
 }finally{await browser.close();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
