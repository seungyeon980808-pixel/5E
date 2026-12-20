// Start scripts/preview-local-server.cjs first with PORT=8979.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel:'chrome', headless:true });
  try {
    const page = await browser.newPage({ viewport:{width:1450,height:900} });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto((process.env.PREVIEW_URL || 'http://127.0.0.1:8979/')+'?mode=pro&mobile=0&exam=0&fresh=1');
    await page.waitForSelector('#canvas');
    await page.keyboard.press('m');
    await page.mouse.click(550,400);
    await page.mouse.move(800,400);
    const drawing = page.locator('#canvas [data-dimension-version="2"]');
    await drawing.first().waitFor({timeout:3000});
    await page.mouse.click(800,400);
    const kind = page.locator('[data-dim-field="dimKind"]');
    for (const mode of ['normal','outsideText','outsideHeads','tinyInside','tiny','curve','chain','radius','diameter','auto']) {
      await kind.selectOption(mode,{timeout:3000});
      const html = await drawing.first().evaluate(el=>el.outerHTML);
      assert.doesNotMatch(html,/NaN|Infinity|undefined/);
      assert.equal((html.match(/data-dimension-part="label"/g)||[]).length,mode==='chain'?2:1);
      assert.equal((html.match(/data-dimension-part="head"/g)||[]).length,mode==='chain'?4:mode==='curve'?0:mode==='radius'?1:2,mode);
    }
    for (const mode of ['tinyInside','tiny']) {
      await kind.selectOption(mode);
      const inner = mode === 'tinyInside';
      const parts = drawing.first();
      assert.equal(await parts.locator('[data-dimension-part="shaft"]').count(), inner ? 1 : 0);
      assert.equal(await parts.locator('[data-dimension-part="tail"]').count(), inner ? 0 : 2);
      assert.equal(await parts.locator('[data-dimension-part="extension"][stroke-dasharray]').count(), inner ? 0 : 2);
      const valid = await page.evaluate(async mode=>{
        const {renderDimension}=await import('/js/dimension-render.js?v=1.7.0-four-session-integration');
        return [0,35,90,180,270].every(deg=>[1,4].every(length=>{
          const x=Math.cos(deg*Math.PI/180), y=Math.sin(deg*Math.PI/180);
          const g=renderDimension({dimKind:mode,p1:{x:0,y:0},p2:{x:x*length,y:y*length},strokeLevel:0,dimensionLabel:'d'});
          const heads=[...g.querySelectorAll('polygon')];
          return heads.length===2 && heads.every((h,i)=>{
            const distances=[...h.points].map(p=>(p.x*x+p.y*y-i*length)*(i?-1:1));
            return mode==='tinyInside' ? Math.min(...distances)>-1e-6 && Math.max(...distances)<length/2 : Math.max(...distances)<1e-6 && Math.min(...distances)<0;
          });
        }));
      },mode);
      assert.ok(valid,mode);
    }
    await kind.selectOption('curve');
    const offset = page.locator('[data-dim-field="dimOffset"]');
    await offset.fill('15');
    await offset.press('Enter');
    await page.mouse.click(480,540);
    const point = await drawing.locator('path[data-dimension-part="shaft"]').first().evaluate(path=>{
      const p = path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM());
      return {x:p.x,y:p.y};
    });
    await page.mouse.click(point.x,point.y);
    await kind.waitFor({timeout:2000});
    assert.equal(await offset.inputValue(),'15');
    await kind.selectOption('auto');
    const results = await page.evaluate(async()=>{
      const load = name=>import('/js/'+name+'.js?v=1.7.0-four-session-integration');
      const {state}=await load('state');
      const {serialize,prepareLoadedProject}=await load('project-io');
      const {buildExportSvg,rasterizeExportCanvas,getContentBounds}=await load('svg-export');
      const s=state.get();
      const copy=prepareLoadedProject(JSON.parse(JSON.stringify(serialize(s)))).active.objects.at(-1);
      const bounds=getContentBounds(s,{},2);
      const svg=buildExportSvg(s,bounds).outerHTML;
      const {canvas}=await rasterizeExportCanvas(s,{dpi:144,bounds});
      return [copy.dimVersion,copy.dimKind,svg.includes('data-dimension-version'),!svg.includes('data-dimension-handle'),canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===0&&v<210)];
    });
    assert.deepEqual(results,[2,'auto',true,true,true]);
    assert.deepEqual(errors,[]);
    console.log('PASS M preview, placement, 10 modes, project round trip, SVG and raster export');
  } finally { await browser.close(); }
})();
