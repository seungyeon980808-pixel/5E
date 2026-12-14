// 12-14 근거 뷰어 브라우저 검사(바깥 연결 없이 시험용 PDF로만).
// 교육과정 PDF: 형광펜·가운데 이동·토글·쪽 번호 입력·방향키·배율/폭 맞춤·선명도·파일 관리 접기
// 기출 팝업: 코드 표시·전체 원문 이미지 바로·아래 자르기(확인 사항)·중복 그림 숨김·분석 접기·확대
// 실행: EVIDENCE_DIR=<폴더> node tests/test-evidence-viewer-browser.cjs  (PREVIEW_URL이 없으면 저장소를 직접 띄운다)
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const pw=require('playwright');
const ROOT=path.resolve(__dirname,'..');const out=process.env.EVIDENCE_DIR||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'evidence-viewer-'));
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.pdf':'application/pdf','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.ttf':'font/ttf'};
function serve(){return new Promise(resolve=>{const server=http.createServer((req,res)=>{const file=path.join(ROOT,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(ROOT)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);}).listen(0,'127.0.0.1',()=>resolve(server));});}
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHElEQVR4nGNgYGD4z0ABYBzVPKp5VPOo5kEJAAB4WQEBg6y1dQAAAABJRU5ErkJggg==';
(async()=>{
 let base=process.env.PREVIEW_URL,local=null;if(!base){local=await serve();base=`http://127.0.0.1:${local.address().port}/`;}
 // 시험용 PDF 두 개: 교육과정(2·3쪽에 코드) · 기출 시험지(문항 + 확인 사항 상자 + 쪽 번호)
 const gen=await pw.chromium.launch();const fx=await gen.newPage();
 await fx.setContent('<style>section{break-after:page;font:16px sans-serif;padding:40px}</style><section>TEST FIXTURE · 표지</section><section><p>(1) 운동</p><p style="margin-top:420px">[12물리01-01] 뉴턴 운동 법칙으로 물체의 운동을 설명할 수 있다.</p><p>[12물리Ⅰ01-01] 2015 시험 문장을 설명할 수 있다.</p><p>(가) 학습 요소</p></section><section>[12물리01-01] 다시 나오는 쪽을 설명할 수 있다.<br>[12물리Ⅰ01-01] 반복을 설명할 수 있다.</section><section>4쪽 빈 쪽</section>');
 const curPdf=path.join(out,'curriculum-fixture.pdf');await fx.pdf({path:curPdf,format:'A4'});
 await fx.setContent('<style>@page{size:A4;margin:0}body{margin:0;font:15px sans-serif}.q{position:absolute;left:60px;top:60px;width:420px}.chk{position:absolute;left:60px;top:900px;width:420px;border:2px solid #000;padding:8px}.no{position:absolute;left:390px;top:1080px}</style><div class="q"><p>1. 그림은 시험용 지문이다.</p><div style="width:200px;height:120px;border:3px solid #000"></div><p>① 1　② 2　③ 3　④ 4　⑤ 5</p></div><div class="chk">※ 확인 사항 · 답안지의 해당란에 필요한 사항을 정확히 기입했는지 확인하시오.</div><div class="no">4</div>');
 const examPdf=await fx.pdf({path:path.join(out,'exam-fixture.pdf'),width:'210mm',height:'297mm',printBackground:true});
 await gen.close();
 const ID='e1_2025_11_01',BOX=[30,30,380,835];
 const orig={id:ID,question:{blocks:[{kind:'text',text:'그림은 시험용 지문이다.'},{kind:'figure',figure:{data:PNG}}],ask:'옳은 것은?',choices:[1,2,3,4,5].map(n=>({text:String(n)})),kice:{pdfFile:'e1_2025_11.pdf',page:1,box:BOX}}};
 const results={};
 try{for(const engine of ['chromium','webkit']){
  const browser=await pw[engine].launch();try{
   const page=await browser.newPage({viewport:{width:1400,height:1000},deviceScaleFactor:2});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://5e-exam-pdf.5e-desktop.workers.dev/q/'+ID+'.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(orig)}));
   await page.route('https://5e-exam-pdf.5e-desktop.workers.dev/v1/**',r=>r.fulfill({contentType:'application/pdf',body:examPdf}));
   await page.goto(new URL('assets/harness/index.html',base).href);await page.waitForFunction(()=>window.__harness?.work);
   await page.evaluate(id=>{const h=window.__harness;h.work.chat.push({role:'ai',text:`[근거:12물리01-01] [기출:${id}]`,at:new Date().toISOString()});h.showView('work');h.render();},ID);

   // ── 교육과정 PDF ──
   await page.locator('[data-std="12물리01-01"]').click();await page.locator('#citePop [data-curriculum-pdf]').first().click();
   const dialog=page.getByRole('dialog',{name:/2022 개정 교육과정 원문 PDF/});
   await dialog.locator('input[type=file]').setInputFiles(curPdf);
   await page.waitForFunction(()=>/2쪽 · 일치 1\/2/.test(document.querySelector('.cite-curriculum [role=status]')?.textContent||''));
   await dialog.locator('canvas:visible').waitFor();
   const marks=await dialog.locator('.cite-cur-mark').count();assert.ok(marks>=1,'형광펜 칸');
   const markBox=await dialog.locator('.cite-cur-mark').first().boundingBox(),stageBox=await dialog.locator('.cite-cur-stage').boundingBox();
   const centered=Math.abs((markBox.y+markBox.height/2)-(stageBox.y+stageBox.height/2))<stageBox.height*.25;assert.ok(centered,'형광펜이 가운데로');
   assert.equal(await dialog.locator('.cite-cur-files').evaluate(d=>d.open),false,'파일 관리 접힘');
   const sharp=await dialog.locator('canvas').evaluate(c=>({px:c.width,css:c.getBoundingClientRect().width}));assert.ok(sharp.px>=sharp.css*1.9,'레티나 선명도');
   await page.screenshot({path:path.join(out,engine+'-curriculum-highlight.png')});
   await dialog.getByRole('button',{name:'형광펜'}).click();assert.equal(await dialog.locator('.cite-cur-marks').isVisible(),false);
   await dialog.getByRole('button',{name:'형광펜'}).click();assert.equal(await dialog.locator('.cite-cur-marks').isVisible(),true);
   await dialog.getByLabel('쪽 번호').fill('4');await dialog.getByLabel('쪽 번호').press('Enter');
   await page.waitForFunction(()=>/· 4쪽$/.test(document.querySelector('.cite-curriculum [role=status]')?.textContent||''),null,{timeout:8000}).catch(async e=>{throw new Error('쪽 이동 실패: '+await dialog.locator('[role=status]').innerText()+' / 입력 '+await dialog.getByLabel('쪽 번호').inputValue());});
   await dialog.locator('.cite-cur-stage').click();await page.keyboard.press('ArrowLeft');
   await page.waitForFunction(()=>/3쪽 · 일치 2\/2/.test(document.querySelector('.cite-curriculum [role=status]')?.textContent||''));
   await dialog.getByRole('button',{name:'이전 일치 페이지'}).click();
   await page.waitForFunction(()=>/2쪽 · 일치 1\/2/.test(document.querySelector('.cite-curriculum [role=status]')?.textContent||''));
   const fitW=await dialog.locator('canvas').evaluate(c=>c.getBoundingClientRect().width);
   await dialog.getByLabel('배율').selectOption('3');await page.waitForFunction(w=>document.querySelector('.cite-curriculum canvas').getBoundingClientRect().width>w*1.5,fitW);
   await dialog.getByLabel('배율').selectOption('fit');await page.waitForFunction(w=>Math.abs(document.querySelector('.cite-curriculum canvas').getBoundingClientRect().width-w)<3,fitW);
   const fitPx=await dialog.locator('canvas').evaluate(c=>c.width/c.getBoundingClientRect().width);assert.ok(fitPx>=1.9,'폭 맞춤 복귀 뒤 선명도');
   await dialog.getByRole('button',{name:'닫기',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0);

   // ── 기출 팝업 ──
   await page.locator(`.cite[data-kice="${ID}"]`).click();
   await page.locator('#citePop .cite-orig img').waitFor({timeout:30000});
   assert.ok((await page.locator('#citePop .cp-codes code').first().innerText()).includes(ID),'코드 표시');
   assert.equal(await page.locator('#citePop .cq-dup').first().isVisible(),false,'중복 그림 숨김');
   assert.equal(await page.locator('#citePop details.cp-text').evaluate(d=>d.open),false,'글은 접힘');
   const img=await page.locator('#citePop .cite-orig img').evaluate(i=>({w:i.naturalWidth,h:i.naturalHeight}));
   const full=(BOX[3]-BOX[1])*2;assert.ok(img.h<full*0.75,`확인 사항·쪽 번호·빈칸 잘림 ${img.h}/${full}`);assert.ok(img.h>150,'문항은 남김');
   await page.screenshot({path:path.join(out,engine+'-kice-pop.png')});
   await page.locator('#citePop .cite-orig').click();await page.waitForFunction(()=>document.querySelector('#citeImage img')?.naturalWidth>0);
   const w0=await page.locator('#citeImage img').evaluate(i=>i.getBoundingClientRect().width);
   await page.locator('#citeImage [data-zoom="+"]').click();const w1=await page.locator('#citeImage img').evaluate(i=>i.getBoundingClientRect().width);assert.ok(w1>w0*1.3,'확대');
   assert.equal(await page.locator('#citeImage .cite-zoom-no').innerText(),'150%');
   await page.locator('#citeImage img').click();const w2=await page.locator('#citeImage img').evaluate(i=>i.getBoundingClientRect().width);assert.ok(Math.abs(w2-w0)<2,'폭 맞춤 복귀');
   await page.screenshot({path:path.join(out,engine+'-kice-zoom.png')});
   await page.keyboard.press('Escape');assert.equal(await page.locator('#citeImage').evaluate(e=>e.open),false);
   assert.deepEqual(errors,[]);results[engine]={marks,centered,sharp,fitPx,img,full,zoom:[w0,w1,w2]};console.log(engine,'근거 뷰어 PASS',JSON.stringify(results[engine]));
  }finally{await browser.close();}
 }
 fs.writeFileSync(path.join(out,'evidence-viewer.json'),JSON.stringify({pass:true,fixtureOnly:true,results},null,2));console.log('증거:',out);
 }finally{local?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
