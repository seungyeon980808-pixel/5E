const assert=require('node:assert/strict');
const playwright=require('playwright');
(async()=>{
 for(const engine of ['chromium','webkit']){
  const b=await playwright[engine].launch();
  try{
   const p=await b.newPage();
   await p.goto(process.env.PREVIEW_URL+'?harness=1');
   const nav=p.frameLocator('#harness-workspace iframe').locator('#app');
   const ys=await nav.evaluate(app=>{
    app.classList.add('side-off');
    return [...app.querySelectorAll('.nav[data-rail]')].map(el=>el.getBoundingClientRect().top);
   });
   assert.equal(ys.length,5);
   assert.ok(ys.slice(1).every((v,i)=>v-ys[i]>=33),JSON.stringify(ys));
   const r=await p.evaluate(async()=>{
    const {joinEditableScenes,repairSceneCaption}=await import('/js/harness-figure-scenes.js');
    const {visibleImagePng}=await import('/js/ai-visible-image-output.js');
    const c=document.createElement('canvas');c.width=480;c.height=230;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,480,230);
    const image=c.toDataURL(), labelPlan={frozen:true,labels:[{id:'a',text:'A',mode:'text',anchor:{x:.5,y:.5},position:{x:.5,y:.5},measuredSize:.04,typography:{role:'name'}}]};
    const scene={image,labelPlan};
    const {imageEdit,data}=await joinEditableScenes([scene,scene],['(가)','(나)']);
    const issue=['그림 아래 가운데에 실험 이름표 ‘(가)’가 없다.'];
    const base={data:image,imageEdit:{data:image,labelPlan}};
    const fixed=await repairSceneCaption(base,'실험 (가)',issue);
    const guarded=await Promise.all([
      repairSceneCaption(fixed,'실험 (가)',issue),
      repairSceneCaption(base,'(가)와 (나)',issue),
      repairSceneCaption(base,'실험 (가)',[...issue,'축 충돌']),
      repairSceneCaption(base,'실험 (가)',['아래 (가)와 선이 겹쳐 읽을 수 없다.'])
    ]);
    if(!guarded.every(x=>x===null)||fixed.height<=230||fixed.width!==480||
       fixed.imageEdit.labelPlan.labels.at(-1).text!=='(가)'||labelPlan.labels.length!==1)throw Error('단일 칸 이름 수선 실패');
    const widths=[];
    for(const x of [0,1]){
     Object.assign(labelPlan.labels[0],{position:{x,y:.5},text:'스마트 기기'});
     const im=new Image();im.src=await visibleImagePng({data:image,plan:labelPlan,artboard:{w:100,h:100}});
     await im.decode();widths.push(im.naturalWidth);
    }
    const bg=new Image();bg.src=imageEdit.data;await bg.decode();ctx.drawImage(bg,0,0,480,230);
    return {labels:imageEdit.labelPlan.labels,widths,clean:ctx.getImageData(0,0,480,230).data.every(x=>x===255)&&data!==imageEdit.data};
   });
   assert.ok(r.clean);assert.equal(new Set(r.labels.map(l=>l.id)).size,4);
   assert.ok(r.labels[0].position.x<.5&&r.labels[2].position.x>.5);
   assert.ok(r.widths.every(w=>w>480),JSON.stringify(r.widths));
   console.log(engine,ys,r.widths);
  }finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
