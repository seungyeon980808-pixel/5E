// Run against the local editor on port 8979.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  const p=await b.newPage({viewport:{width:1450,height:900}});
  p.setDefaultTimeout(5000);
  const errors=[];
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  try{
    await p.goto((process.env.PREVIEW_URL||'http://127.0.0.1:8979/')+'?mode=pro&mobile=0&exam=0&fresh=1&harness=0',{waitUntil:'load',timeout:15000});
    await p.evaluate(async()=>{
      window.mod=n=>import('/js/'+n+'.js?v=1.7.0-four-session-integration');
      window.store=(await mod('state')).state;
    });
    const active=()=>p.evaluate(()=>store.get().objects.at(-1));
    const field=k=>p.locator('[data-physics-field="'+k+'"]');
    const fill=async(k,v)=>{await field(k).fill(String(v));await field(k).press('Tab')};
    async function drag(){
      const h=p.locator('[data-dimension-handle=mark]');
      await h.waitFor();
      const r=await h.boundingBox();
      await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
      await p.mouse.move(r.x+40,r.y+8,{steps:4});await p.mouse.up();
    }
    await p.keyboard.press('Shift+l');await p.mouse.click(475,410);await p.mouse.click(620,350);
    assert.equal((await active()).vectorVersion,2);
    await field('arrowVariant').selectOption('both');
    assert.equal((await active()).arrowHead,'both');
    await field('arrowVariant').selectOption('left');
    const tail=(await active()).p2;
    await fill('angle',90);
    assert.deepEqual((await active()).p2,tail);
    assert.ok(Math.abs((await active()).p1.x-tail.x)<.001);
    await field('arrowVariant').selectOption('right');
    await fill('label','F_1');
    await field('vectorSymbol').check();
    await field('vectorDot').check();
    await field('vectorLabelPos').selectOption('end');
    await fill('length',25);await fill('angle',30);
    const v=await active();
    assert.ok(Math.abs(v.p1.y-v.p2.y-12.5)<.001);
    await drag();
    assert.ok((await active()).vectorLabelX>1);
    await p.evaluate(()=>document.activeElement.blur());
    await p.keyboard.press('a');
    await p.mouse.click(825,335);await p.mouse.click(825,465);await p.mouse.click(814,465);
    assert.equal((await active()).arcMode,'small');
    const count=part=>p.locator('#canvas [data-angle-part="'+part+'"]').count();
    assert.equal(await count('leader'),1);
    await field('arcMeasure').check();
    await drag();
    assert.ok((await active()).arcLabelX>1);
    await field('arcMode').selectOption('rotation');
    assert.equal(await count('head'),1);
    await field('arcExterior').click();
    assert.ok(Math.abs((await active()).sweepAngle)>180);
    await field('arcReverse').click();
    await field('arcMode').selectOption('equal');
    assert.equal(await count('arc'),2);
    await field('arcCount').selectOption('3');
    assert.equal(await count('arc'),3);
    const result=await p.evaluate(async()=>{
      const io=await mod('project-io'),ex=await mod('svg-export'),s=store.get();
      const data=io.prepareLoadedProject(JSON.parse(JSON.stringify(io.serialize(s)))).active;
      const bounds=ex.getContentBounds(s,{},1);
      const svg=ex.buildExportSvg(s,bounds);
      const {canvas}=await ex.rasterizeExportCanvas(s,{bounds,dpi:144});
      return [data.objects[0].vectorSymbol,data.objects[1].arcCount,svg.querySelectorAll('[data-angle-part=arc]').length,!!svg.querySelector('[data-vector-label]'),!(/NaN|Infinity/.test(svg.outerHTML)),canvas.width>0];
    });
    assert.deepEqual(result,[true,3,3,true,true,true]);assert.deepEqual(errors,[]);
    await p.evaluate(()=>document.activeElement.blur());
    await p.keyboard.press('s');
    await p.mouse.move(430,500);await p.mouse.down();await p.mouse.move(510,560,{steps:5});await p.mouse.up();
    const rect=await active();
    assert.equal(rect.type,'rect');
    await p.keyboard.press('Shift+l');await p.keyboard.down('Alt');
    await p.mouse.click(510,530);await p.mouse.click(640,530);
    await p.keyboard.up('Alt');
    const attached=await active();
    assert.equal(attached.dimAnchor1?.id,rect.id);
    await p.evaluate(id=>store.update(s=>{s.objects.find(o=>o.id===id).x+=3}),rect.id);
    assert.ok(Math.abs((await active()).p1.x-attached.p1.x-3)<.001);
    await field('detachAnchors').click();
    assert.ok(!(await active()).dimAnchor1);
    await p.evaluate(() => store.update(s => {
      const vector=s.objects[0];
      delete vector.markFont;
      Object.assign(vector,{labelType:'label',label:'A/B_1',vectorSymbol:false});
      s.selectedIds=[vector.id];
    }));
    await field('vectorLabelPos').selectOption('above');
    const plain=p.locator('#canvas [data-vector-label]');
    assert.equal(await plain.textContent(),'A/B_1');
    assert.equal(await p.evaluate(()=>store.get().objects[0].markFont),undefined);
    await p.evaluate(() => store.update(s => {
      const arc=s.objects[1];
      delete arc.markFont;
      delete arc.arcVersion;
      s.selectedIds=[arc.id];
    }));
    await field('arcMode').selectOption('normal');
    assert.equal(await p.evaluate(()=>store.get().objects[1].markFont),'legacy');
    assert.deepEqual(errors,[]);
    console.log('PASS vector, small angle, drag, rotation, exterior angle, triple arc, save, SVG, raster');
  }finally{await b.close()}
})();
