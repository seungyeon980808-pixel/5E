const assert=require('node:assert/strict');
const fs=require('node:fs');
const pw=require('playwright');
const graph=require('./fixtures/graph-reconstruction/linear.json');
(async()=>{
 for(const engine of ['chromium','webkit']){
  const browser=await pw[engine].launch();
  try{
   const p=await browser.newPage();
   p.setDefaultTimeout(8000);
   p.on('pageerror',e=>console.error(e.stack));
   await p.goto((process.env.PREVIEW_URL||'http://127.0.0.1:62759/')+'?mode=pro&mobile=0&exam=0');
   const result=await p.evaluate(async graph=>{
    const {portablePng,restorePng,plainPng}=await import('/js/ai-portable-png.js');
    const {buildWorkbenchGraph,workbenchGraphDataUrl}=await import('/js/graph/workbench-result.js');
    const {visibleImagePng}=await import('/js/ai-visible-image-output.js');
    const canvas=document.createElement('canvas');canvas.width=480;canvas.height=240;
    const bitmap=canvas.toDataURL(),artboard={w:100,h:100};
    let plan={version:4,frozen:true,labels:[{id:'a',text:'편집 테스트',position:{x:.5,y:.5},anchor:{x:.3,y:.3},mode:'leader',typography:{role:'name'},measuredSize:.04}]};
    const read=async png=>restorePng(await (await fetch(png)).arrayBuffer());
    let png;
    for(let i=0;i<10;i++){
     png=await portablePng(await visibleImagePng({data:bitmap,plan,artboard}),{bitmap,plan,artboard});
     const edit=await read(png);
     if(edit.data!==bitmap||edit.labelPlan.labels[0].text!=='편집 테스트')throw Error('label loss');
     plan=edit.labelPlan;
    }
    if(await read(await plainPng(png)))throw Error('source retained');
    const graphResult=buildWorkbenchGraph(graph,graph.source);
    const g=await portablePng(await workbenchGraphDataUrl(graphResult),{graphResult});
    if((await read(g)).graphResult.objects.length!==graphResult.objects.length)throw Error('graph loss');
    return [png,g];
   },graph);
   await require('./helpers/graph-entry.cjs').openAiWorkflow(p,'image');
   const panel=p.locator('#ai-image-panel');
   await panel.waitFor();
   for(const [i,data] of result.entries()){
    const file={name:'renamed'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')};
    if(i===0)await panel.locator('[data-ai-source-file]').setInputFiles(file);
    else await panel.evaluate(async(el,{name,data})=>{
     const dt=new DataTransfer();
     dt.items.add(new File([await (await fetch(data)).blob()],name,{type:'image/png'}));
     el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
    },{name:file.name,data});
    await p.waitForFunction(name=>document.querySelector('#ai-image-panel').innerText.includes(name),file.name);
    const btn=panel.locator('[data-ai-save-selected]');
    const download=p.waitForEvent('download');
    await btn.click();
    const saved=fs.readFileSync(await (await download).path());
    assert.ok(saved.includes(Buffer.from('5E-Editable-Source')));
    const plain=p.waitForEvent('download');
    await btn.click({modifiers:['Alt']});
    assert.ok(!fs.readFileSync(await (await plain).path()).includes(Buffer.from('5E-Editable-Source')));
    console.log(engine,file.name,'OK');
   }
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
