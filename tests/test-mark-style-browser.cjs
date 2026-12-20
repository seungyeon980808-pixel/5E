// Start scripts/preview-local-server.cjs on PORT=8979.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const p=await browser.newPage({viewport:{width:1450,height:900}});
  const errors=[];
  p.setDefaultTimeout(3500);
  p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.goto((process.env.PREVIEW_URL||'http://127.0.0.1:8979/')+'?mode=pro&mobile=0&exam=0&fresh=1&harness=0');
    await p.evaluate(async()=>{
      window.loadMod=n=>import('/js/'+n+'.js?v=1.7.0-four-session-integration');
      window.store=(await loadMod('state')).state;
    });
    async function draw(key,y){
      await p.evaluate(()=>document.activeElement.blur());
      await p.keyboard.press(key);
      await p.mouse.click(530,y);await p.mouse.move(840,y);await p.mouse.click(840,y);
    }
    const active=()=>p.evaluate(()=>store.get().objects.at(-1));
    await draw('Shift+l',340);
    assert.equal((await active()).arrowShape,'exam');
    const field=k=>p.locator('[data-mark-control="'+k+'"]');
    await field('arrowShape').selectOption('basic');
    assert.equal((await active()).arrowLenMul,6.5);
    await field('arrowShape').selectOption('exam');
    await field('dimHeadWidth').fill('1.6');await field('dimHeadWidth').press('Tab');
    assert.equal((await active()).dimHeadWidth,1.6);
    await p.locator('button[title="일점쇄선"]:visible').first().click();
    const gap=p.locator('[data-dash-control="dashGap"]');
    await gap.fill('0.9');await gap.press('Tab');
    assert.deepEqual((await active()).dashPattern,[2.4,.9,.3,.9]);
    await p.evaluate(()=>store.update(s=>Object.assign(s.objects.at(-1),{labelShow:true,label:'10 N',labelType:'quantity'})));
    await draw('m',460);
    await p.locator('[data-dimension-inspector] summary').filter({hasText:'선과 화살촉'}).click();
    const dim=k=>p.locator('[data-dim-field="'+k+'"]');
    await dim('dimStyle').selectOption('dashdot');
    assert.equal(await p.locator('#canvas [data-dimension-part="shaft"]').first().getAttribute('stroke-dasharray'),'2.4 0.6 0.3 0.6');
    await p.locator('[data-dimension-inspector] summary').filter({hasText:'보조선'}).click();
    await dim('dimStart.style').selectOption('dashdotdot');
    assert.equal((await p.locator('#canvas [data-dimension-part="extension"]').first().getAttribute('stroke-dasharray')).split(' ').length,6);
    await p.evaluate(()=>document.activeElement.blur());
    await p.keyboard.press('t');await p.mouse.click(650,540);
    await p.locator('.unified-type-btn[data-kind=formula]').click();
    await p.keyboard.insertText('h_0');await p.keyboard.press('Enter');
    assert.equal((await active()).type,'formula');
    assert.equal((await active()).markFont,'hwp');
    const result=await p.evaluate(async()=>{
      const io=await loadMod('project-io'),ex=await loadMod('svg-export'),s=store.get();
      const data=JSON.stringify(io.serialize(s));
      const obj=io.prepareLoadedProject(JSON.parse(data)).active.objects;
      const bounds=ex.getContentBounds(s,{},3);
      const svg=ex.buildExportSvg(s,bounds);
      const {canvas}=await ex.rasterizeExportCanvas(s,{bounds,dpi:144});
      return [obj.length,obj[0].dimHeadWidth,obj[1].dimStyle,obj[2].markFont,/[\ue000-\uf8ff]/.test(data),/NaN|Infinity/.test(svg.outerHTML),canvas.width>0];
    });
    assert.deepEqual(result,[3,1.6,'dashdot','hwp',false,false,true]);
    const checked=await p.evaluate(async()=>{
      const {portableMarkText}=await loadMod('mark-typography');
      const {getContentBounds,buildExportSvg}=await loadMod('svg-export');
      const s=store.get();
      const o={...s.objects[0],type:'polyline',points:[{x:0,y:0},{x:35,y:0},{x:60,y:0}],
        arrowHead:'both',dimHeadWidth:6,arrowLenMul:15,strokeWidth:.4};
      const snapshot={...s,objects:[o]};
      const bounds=getContentBounds(snapshot);
      const heads=buildExportSvg(snapshot,bounds).querySelectorAll('polygon');
      const within=heads.length===2 && Array.from(heads).every(h=>Array.from(h.points).every(pt=>
        pt.x>=bounds.x && pt.x<=bounds.x+bounds.w && pt.y>=bounds.y && pt.y<=bounds.y+bounds.h));
      const legacy={...s.objects[0],labelShow:false};
      for(const name of ['arrowShape','arrowLenMul','dimHeadWidth','dimNotch','markFont']) delete legacy[name];
      const old=buildExportSvg({...s,objects:[legacy]}).querySelector('polygon');
      const portable=buildExportSvg(s);
      portableMarkText(portable);
      return [within,old.points.length,/[\ue000-\uf8ff]/.test(portable.textContent)];
    });
    assert.deepEqual(checked,[true,4,false]);
    assert.deepEqual(errors,[]);
    console.log('PASS arrow, dimension, equation, project data, SVG, raster');
  } finally {await browser.close()}
})();
