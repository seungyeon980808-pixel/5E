// Run against the 5E preview server. No external services.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({channel:'chrome'});
  try {
    const p = await b.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto((process.env.PREVIEW_URL||'http://127.0.0.1:8979/')+'?mode=pro&mobile=0&exam=0&fresh=1&harness=0');
    await p.evaluate(async()=>{
      const mod=n=>import('/js/'+n+'.js?v=1.7.0-four-session-integration');
      const {scaleSelectionUnits:scale}=await mod('transform');
      const {renderObject}=await mod('render');
      const io=await mod('project-io'), ex=await mod('svg-export');
      window.store=(await mod('state')).state;
      const svg=document.querySelector('#canvas');
      const s=store.get();
      const spring={type:'spring',radius:2,turns:12,leadLength:2};
      const samples=[spring,{type:'standingwave',amplitude:4.2,n:3},
        {type:'chargefield',kind:'uniform'},{type:'fieldlines',kind:'bar'},
        {type:'circuit',element:'switch_spdt'},{type:'circuit',element:'led'},
        {type:'circuit',element:'capacitor',gap:2},{type:'parabola',apex:11},
        {type:'groundarc',sweep:110}];
      const check=(v,msg)=>{if(!v)throw Error(msg)};
      for(const [i,props] of samples.entries()){
        const o={...props,p1:{x:-10,y:-6},p2:{x:10,y:6},strokeWidth:.22,id:'item'+i,layerId:s.activeLayerId,order:0};
        const st={...s,objects:[o],selectedIds:[o.id]};
        const initial=renderObject(o).outerHTML;
        check(scale(st,[o.id],1.5,svg),'scale '+i);
        check(Math.abs(o.p2.x-o.p1.x-30)<1e-6 && o.strokeWidth===.22,'span '+i);
        if(i===0)check(o.radius===3&&o.leadLength===3&&o.turns===12,'coil');
        if(i===6)check(o.gap===3,'plates');
        const loaded=io.prepareLoadedProject(JSON.parse(JSON.stringify(io.serialize(st)))).active.objects[0];
        check(renderObject(loaded).outerHTML===renderObject(o).outerHTML,'reload '+i);
        const bounds=ex.getContentBounds(st,{},1);
        const out=ex.buildExportSvg(st,bounds);
        check(!/NaN|Infinity/.test(out.outerHTML)&&out.querySelector('[data-id]'),'export '+i);
        const {canvas}=await ex.rasterizeExportCanvas(st,{bounds,dpi:144});
        check(canvas.width>0&&canvas.height>0,'raster '+i);
        scale(st,[o.id],2/3,svg);
        check(o.detailScale===undefined,'inverse '+i);
        if(!i)check(renderObject(o).outerHTML===initial,'spring restore');
      }
      const o={...spring,id:'key-test',layerId:s.activeLayerId,strokeWidth:.22,p1:{x:-10,y:0},p2:{x:10,y:0}};
      const locked={...o,id:'locked',locked:true};
      check(!scale({objects:[locked]},['locked'],2,svg)&&locked.radius===2,'lock');
      const pair=[{...o,groupId:'g'},{...o,id:'second',groupId:'g',p1:o.p2,p2:{x:22,y:0}}];
      scale({objects:pair},pair.map(a=>a.id),2,svg);
      check(pair[0].p2.x===pair[1].p1.x&&pair.every(a=>a.radius===4),'group');
      store.update(t=>{t.objects=[o];t.selectedIds=[o.id]});
      document.activeElement.blur();
    });
    await p.keyboard.press('Meta+ArrowUp');
    assert.ok(await p.evaluate(()=>store.get().objects[0].radius>2));
    await p.keyboard.press('Meta+z');
    assert.equal(await p.evaluate(()=>store.get().objects[0].radius),2);
    assert.deepEqual(errors,[]);
    console.log('PASS 9 objects, scale, reload, SVG, raster, group, lock, shortcut, undo');
  } finally {await b.close()}
})()
