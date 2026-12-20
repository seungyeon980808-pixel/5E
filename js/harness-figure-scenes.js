// 라벨 좌표는 각 원본 그림의 폭·높이에 대한 비율이다. 합친 배경을 기준으로 한 번만 변환한다.
export function joinLayout(scenes) {
  const height=Math.max(...scenes.map(s=>s.paper.h));
  const gap=Math.round(height*.08), font=Math.max(26,Math.round(height/11));
  let left=0;
  const cells=scenes.map(({paper:p,width,height:h})=>{
    const cell={width,height:h,x:left-p.x,y:Math.round((height-p.h)/2)-p.y,cx:left+p.w/2};
    left+=p.w+gap;
    return cell;
  });
  return {cells,width:left-gap,height:height+2*font,font};
}

export function joinPlans(scenes,layout){
  const out={version:4,policyVersion:4,frozen:true,status:'review',reviewRequired:true,labels:[],relationGroups:[]};
  scenes.forEach(({plan,width:w,height:h},i)=>{
    if(!plan?.labels?.length)return;
    const {x,y}=layout.cells[i];
    appendLabels(out,{w,h,plan:structuredClone(plan)},x,y,layout.width,layout.height,'scene-'+(i+1)+'-');
  });
  return out.labels.length?out:null;
}

const artboard={w:100,h:100};
async function sceneFrame(scene){
  const image=new Image();
  image.src=scene.image;
  await image.decode();
  const {naturalWidth:w,naturalHeight:h}=image;
  const {labelEditFrame,labelEditObjects,labelPaperBounds,manualLabelPlan,preserveLabelPresentation}=await import('./ai-label-edit-model.js?v=1.7.0-four-session-integration');
  const {prepareEditableLabelFonts}=await import('./ai-label-typography.js?v=1.7.0-four-session-integration');
  const plan=manualLabelPlan(scene), frame=labelEditFrame(w,h,artboard);
  if(plan.labels.length)await prepareEditableLabelFonts(plan.labels);
  const objects=labelEditObjects(plan,frame);
  preserveLabelPresentation(plan,objects,frame);
  const paper=labelPaperBounds(plan,frame,objects);
  return {image,width:w,height:h,plan,paper:{x:Math.round(paper.x*w/frame.w),y:Math.round(paper.y*h/frame.h),
    w:Math.ceil(paper.w*w/frame.w),h:Math.ceil(paper.h*h/frame.h)}};

}

// 원본 배경만 합치고 글자와 지시선은 새 판의 상대 좌표로 보존한다.
function appendLabels(out,{w,h,plan},x,y,W,H,prefix){
  const point=p=>p&&({...p,x:(x+p.x*w)/W,y:(y+p.y*h)/H});
  for(const l of plan.labels){
    l.id=prefix+l.id;
    for(const k of ['position','anchor','elbow'])if(l[k])l[k]=point(l[k]);
    if(l.extraAnchors)l.extraAnchors=l.extraAnchors.map(point);
    for(const route of l.leaderRoutes||[]){
      for(const k of ['start','target'])if(route[k])route[k]=point(route[k]);
      if(route.controls)route.controls=route.controls.map(point);
    }
    if(l.dimension)for(const k of ['a','b'])if(l.dimension[k])l.dimension[k]=point(l.dimension[k]);
    const b=l.typography?.bounds;
    if(b)l.typography.bounds={...point(b),w:b.w*w/W,h:b.h*h/H};
    if(l.manualStyle?.size)l.manualStyle.size*=h/H;
    const size=l.measuredSize||plan.measuredLabelSize;
    if(size)l.measuredSize=size*h/H;
    out.labels.push(l);
  }
  for(const g of plan.relationGroups||[])out.relationGroups.push({...g,id:prefix+g.id,labelIds:g.labelIds.map(id=>prefix+id)});
}
export async function joinEditableScenes(scenes,names){
  const frames=await Promise.all(scenes.map(sceneFrame));
  const {visibleImagePng}=await import('./ai-visible-image-output.js?v=1.7.0-four-session-integration');
  const layout=joinLayout(frames),{width:W,height:H,font}=layout;
  const scale=Math.min(1,Math.sqrt(16777216/(W*H)),16384/W,16384/H);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.floor(W*scale));canvas.height=Math.max(1,Math.floor(H*scale));
  const ctx=canvas.getContext('2d');
  ctx.scale(canvas.width/W,canvas.height/H);
  ctx.fillStyle='white';ctx.fillRect(0,0,W,H);
  const plan=joinPlans(frames,layout)||{version:4,frozen:true,labels:[],relationGroups:[]};
  plan.paperGrowAuto=true;
  let captionIndex=0;
  frames.forEach((f,k)=>{
    const {x,y,cx}=layout.cells[k];
    ctx.drawImage(f.image,x,y);
    const position={x:cx/W,y:(H-font)/H};
    captionIndex+=f.plan.labels.length;
    plan.labels.splice(captionIndex++,0,{id:'caption'+k,text:names[k]||'('+(k+1)+')',mode:'text',position,anchor:{...position},
      typography:{role:'name'},measuredSize:font/H,manualStyle:{size:font/H}});

  });
  const data=canvas.toDataURL('image/png');
  return {data:await visibleImagePng({data,plan,artboard}),imageEdit:{data,labelPlan:plan,backgroundSize:{width:canvas.width,height:canvas.height}}};
}

// 그림 엔진은 장면 이름을 지운다. 검수에서 그 이름 하나만 빠졌다면 원본 그림은 재생성하지 않는다.
export async function repairSceneCaption(result, description, problems) {
  const edit=result?.imageEdit;
  if(!edit?.data||!edit.labelPlan?.labels||result.graph||result.scenes>1||problems?.length!==1)return null;
  const issue=problems[0], names=new Set(String(description).match(/\([가나다라마]\)/g)||[]);
  if(names.size!==1)return null;
  const [caption]=names;
  if(!issue.includes(caption)||!/(없|누락|빠[졌진져]|표시되지 않)/.test(issue)||
    !/(아래|하단|칸 이름|실험 이름|장면 이름)/.test(issue)||/(겹|잘[림려]|틀[린렸]|불일치)/.test(issue))return null;
  if(edit.labelPlan.labels.some(l=>String(l.text).replace(/\s/g,'').includes(caption)))return null;
  const next=await joinEditableScenes([{image:edit.data,labelPlan:edit.labelPlan}],[caption]);
  return {...result,...next,...next.imageEdit.backgroundSize};
}
