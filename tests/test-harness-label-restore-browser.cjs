const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
(async()=>{
 const out=process.env.EVIDENCE_DIR;if(!out)throw Error('EVIDENCE_DIR required');fs.mkdirSync(out,{recursive:true});
 for(const [name,engine] of Object.entries({chromium,webkit})){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage({viewport:{width:600,height:800}});
   const external=[];
   await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(process.env.PREVIEW_URL).origin?route.continue():(external.push(route.request().url()),route.abort()));
   await page.goto(new URL('assets/harness/figure-editor.html',process.env.PREVIEW_URL).href);
   await page.waitForFunction(()=>typeof window.mountFigureEditor==='function');
   await page.evaluate(async()=>{
    const c=document.createElement('canvas');c.width=400;c.height=240;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,400,240);g.fillStyle='black';g.font='24px sans-serif';g.fillText('A',40,65);g.fillRect(230,130,80,3);
    window.original=c.toDataURL();window.readCalls=0;window.mode='ok';
    const {restoreHarnessLabels}=await import('/js/harness-label-restore.js');
    window.restore=restoreHarnessLabels;
    const read=async()=>{window.readCalls++;if(window.mode==='fail')throw Error('시험 오류');if(window.mode==='empty')return '[]';if(window.mode==='slow')await new Promise(r=>window.release=r);return JSON.stringify([{text:'A',kind:'en',x:.1,y:.17,w:.06,h:.12}]);};
    await window.mountFigureEditor({source:{data:window.original},restoreLabels:data=>restoreHarnessLabels({data,readImageText:read}),stop(){},cancel(){},apply(){}});
   });
   const initial=await page.evaluate(()=>window.readFigure());
   await page.screenshot({path:path.join(out,name+'-before.png')});
   await page.click('#restoreLabels');await page.waitForFunction(()=>!document.querySelector('#restoreLabels').disabled);
   const restored=await page.evaluate(()=>window.readFigure());
   assert.equal(restored.imageEdit.labelPlan.labels.length,1);assert.equal(restored.imageEdit.labelPlan.labels[0].text,'A');assert.equal(restored.imageEdit.reference,initial.imageEdit.reference);assert.notEqual(restored.imageEdit.data,initial.imageEdit.data);
   await page.screenshot({path:path.join(out,name+'-restored.png')});
   await page.click('[data-ai-edit-undo]');
   assert.deepEqual((await page.evaluate(()=>window.readFigure())).imageEdit,initial.imageEdit);
   await page.click('[data-ai-edit-redo]');
   assert.deepEqual((await page.evaluate(()=>window.readFigure())).imageEdit,restored.imageEdit);
   for(const mode of ['fail','empty']){
    await page.evaluate(mode=>window.mode=mode,mode);await page.click('#restoreLabels');await page.waitForFunction(()=>!document.querySelector('#restoreLabels').disabled);
    assert.deepEqual((await page.evaluate(()=>window.readFigure())).imageEdit,restored.imageEdit);
   }
   await page.evaluate(()=>window.mode='slow');await page.click('#restoreLabels');await page.waitForFunction(()=>!!window.release);await page.click('#stop');await page.evaluate(()=>window.release());
   await page.waitForTimeout(150);
   assert.deepEqual((await page.evaluate(()=>window.readFigure())).imageEdit,restored.imageEdit);
   const aborted=await page.evaluate(async()=>{const c=new AbortController();c.abort();try{await window.restore({data:window.original,signal:c.signal,readImageText:()=>{throw Error('must not read')}});return false}catch(e){return e.name==='AbortError'}});assert.equal(aborted,true);
   assert.deepEqual(external,[]);
   fs.writeFileSync(path.join(out,name+'-result.json'),JSON.stringify({pass:true,scenarios:['restore real pixel/label pipeline with mocked OCR','reference preservation','undo exact original','redo exact result','read failure unchanged','empty read unchanged','cancel late result unchanged','pre-abort no read','zero external requests'],initial,restored},null,2));
   await page.goto(new URL('?harness=1',process.env.PREVIEW_URL).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#harness-workspace iframe')?.contentWindow?.__harness);
   await page.evaluate(()=>{
    localStorage.setItem('5e:ai-provider','codex');
    window.fiveEDesktop={readImageText:async()=>JSON.stringify([{text:'A',kind:'en',x:.1,y:.17,w:.06,h:.12}])};
   });
   const frame=page.frames().find(f=>f.url().includes('/assets/harness/index.html'));
   assert.ok(frame);
   const response=await frame.evaluate(data=>new Promise((resolve,reject)=>{
    const requestId=crypto.randomUUID(),timer=setTimeout(()=>reject(Error('bridge timeout')),15000);
    const listen=e=>{if(e.data?.requestId===requestId){clearTimeout(timer);removeEventListener('message',listen);resolve(e.data);}};
    addEventListener('message',listen);parent.postMessage({channel:'5e-harness',action:'figure-restore-labels',requestId,data},location.origin);
   }),initial.imageEdit.data);
   assert.equal(response.error,undefined);assert.equal(response.result.labelPlan.labels.length,1);
   fs.writeFileSync(path.join(out,name+'-bridge.json'),JSON.stringify(response,null,2));
   console.log(name+': PASS (9 editor scenarios + real harness message bridge; OCR mocked)');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
