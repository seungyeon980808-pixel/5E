const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit}=require('playwright'),h=require('./helpers/rhwp-exam.cjs');
const out=process.env.EVIDENCE_DIR;if(!out)throw Error('EVIDENCE_DIR required');fs.mkdirSync(out,{recursive:true});
h.withServer(async origin=>{
 for(const [name,engine] of Object.entries({chromium,webkit})){
  const browser=await engine.launch();try{
   const page=await browser.newPage({viewport:{width:1440,height:950}});
   await h.navigate(page,origin+'/?mode=pro&mobile=0&exam=0&harness=0');await h.ready(page);
   const stateUrl=h.runtime(page).stateUrl;
   await page.evaluate(async ({src,stateUrl})=>{
    const {editableClipObjects}=await import('/js/editable-label-clip.js');
    const {insertClipObjects}=await import('/js/editor-clipboard.js?v=1.7.0-four-session-integration');
    const {state}=await import(stateUrl);
    const objects=editableClipObjects({data:src,labelPlan:{frozen:true,labels:[{id:'A',text:'A',position:{x:.2,y:.2},anchor:{x:.3,y:.4},mode:'leader',measuredSize:.04}]}},500,300);
    for(const o of objects)delete o.groupId;
    objects[0].imageSelectionLocked=false;
    state.update(s=>{s.objects=[];s.selectedIds=[];});insertClipObjects(objects);
   },{stateUrl,src:'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'fixtures/rights-clear-smoke.png')).toString('base64')});
   const read=()=>page.evaluate(async url=>structuredClone((await import(url)).state.get().objects),stateUrl);
   const before=await read();assert.ok(before[0].groupId);assert.ok(before.every(o=>o.groupId===before[0].groupId));
   await page.screenshot({path:path.join(out,name+'-before.png')});
   const box=await page.locator('#canvas [data-id="'+before[0].id+'"]').first().boundingBox();assert.ok(box);
   await page.mouse.move(box.x+box.width*.7,box.y+box.height*.6);await page.mouse.down();await page.mouse.move(box.x+box.width*.7+45,box.y+box.height*.6+25,{steps:8});await page.mouse.up();
   const after=await read(),dx=after[0].x-before[0].x,dy=after[0].y-before[0].y;
   assert.ok(Math.hypot(dx,dy)>1,'실제 마우스 이동');
   for(let i=1;i<before.length;i++)for(const k of ['p1','p2']){assert.ok(Math.abs(after[i][k].x-before[i][k].x-dx)<1e-6);assert.ok(Math.abs(after[i][k].y-before[i][k].y-dy)<1e-6);}
   await page.screenshot({path:path.join(out,name+'-after.png')});
   fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify({passed:true,dx,dy,before,after},null,2));console.log(name+': PASS legacy unlocked image + label move together');
  }finally{await browser.close();}
 }
}).catch(e=>{console.error(e);process.exitCode=1;});
