// 문항 카드의 작은 자료 규칙. 긴 그림은 본문을 더 남기고, 넓은 그림은 단독 줄을 유지한다.
export function smallWidth(width,height,inkAspect=height/width){
  if(!(width>0&&height>0)||height/width<.7||inkAspect<1.05)return null;
  return height/width>=1.45||inkAspect>=1.9?35:40;
}

export function autoSlot(q,structure){
  if(structure!=='small'||q.blocks.some(b=>b.kind==='table')||
     !q.blocks.some(b=>b.kind==='text'&&!b.parent&&!b.box&&b.text?.trim()))return null;
  const figures=q.blocks.filter(b=>b.kind==='figure');
  const b=figures[0];
  if(figures.length!==1||b.parent||b.layout!=='세로'||b.size!=null||b.align||b.figure?.widthPt||b.figure?.editable||
     q.locks?.some(l=>l.key==='block:'+b.id))return null;
  return b;
}

// 캔버스의 여백을 제외한 실제 선화 비율. 원본에는 쓰지 않는다.
async function inkRatio(data){
  const im=new Image();im.src=data;await im.decode();
  const c=document.createElement('canvas');
  c.width=144;c.height=144;
  const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,144,144);
  ctx.drawImage(im,0,0,144,144);
  const px=ctx.getImageData(0,0,144,144).data;
  let l=144,t=144,r=-1,b=-1;
  for(let i=0;i<144*144;i++)if(px[i*4]<210){
    const x=i%144,y=Math.floor(i/144);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  return r<0?0:(b-t+1)*im.height/((r-l+1)*im.width);
}

export function labelPlanForWidth(edit,mm){
  const {width,height}=edit.backgroundSize;
  const plan=structuredClone(edit.labelPlan);
  // 9.5pt 안팎. 선택한 글꼴과 교사가 직접 정한 크기는 유지한다.
  const size=Math.min(.32,(width>height?3.65:3.35)*width/(mm*height));
  for(const label of plan.labels){
    if(label.manualStyle&&!label.manualStyle.autoSize)continue;
    label.manualStyle={...label.manualStyle,size,autoSize:false,defaultFontPinned:true};
    // 위쪽 가장자리의 긴 이름표가 커지면 장치 중앙과 상단 선을 피한다.
    const p=label.position;
    if(p&&width>2*height&&label.mode==='text'){
      p.y-=Math.max(0,size-(label.measuredSize||.06))*.44;
    }
    if(p&&p.y<size&&p.x>.65&&label.text.length>=3){
      p.x=Math.max(p.x,.82);p.y=Math.max(p.y,size*1.6);
    }
  }
  return plan;
}

export async function sizedImage(edit,mm){
  const {visibleImagePng}=await import('../../../js/ai-visible-image-output.js');
  const plan=labelPlanForWidth(edit,mm);
  const data=await visibleImagePng({data:edit.data,plan,artboard:{w:100,h:100}});
  const im=new Image();im.src=data;await im.decode();
  return {data,width:im.naturalWidth,height:im.naturalHeight};
}

export async function prepareSmall(q,structure,result){
  const slot=autoSlot(q,structure),edit=result?.imageEdit;
  if(!slot||result?.engine!=='ai-figure'||!edit?.data||!edit.backgroundSize||!edit.labelPlan?.labels)return null;
  const {width,height}=edit.backgroundSize;
  if(height/width<.7)return null;
  try{
    const size=smallWidth(width,height,await inkRatio(result.data));
    if(!size)return null;
    const image=await sizedImage(edit,87*size/100);
    return {slot,size,image};
  }catch(error){
    console.warn('작은 그림 준비 실패, 원래 그림 유지',error.message);
    return null;
  }
}

export function applySmall(q,prepared){
  if(!prepared||autoSlot(q,'small')!==prepared.slot||!prepared.slot.figure)return false;
  const {slot,size,image}=prepared;
  Object.assign(slot,{layout:'어울림',align:'오른쪽',size});
  Object.assign(slot.figure,image,{autoFigureSize:size});
  return true;
}

export async function fitExistingFigures(work){
  for(const q of work.questions){
    const structure=work.plan?.find(row=>row.qid===q.id)?.structure;
    const slot=autoSlot(q,structure);
    if(!slot?.figure?.data)continue;
    const link=q.authoring?.figures?.find(l=>l.blockId===slot.id&&l.kind==='image');
    if(!link||!q.figureSpecs?.some(s=>s.blockId===slot.id&&s.done&&s.kind==='image'))continue;
    const prepared=await prepareSmall(q,structure,{...link,data:slot.figure.data});
    if(applySmall(q,prepared))work.dirty=true;
  }
}

// 출제 화면의 두 칸은 중학교 A4 한 단의 절반을 기준으로 한다.
export const PAIR_MM=40.75;
export async function pairImage(link,mm=PAIR_MM){
  const edit=link?.imageEdit;
  if(edit?.backgroundSize&&edit.labelPlan?.labels?.length)return sizedImage(edit,mm);
  const plan=link?.graphPlan?.graphPlan;
  if(!plan||!/^ai-graph/.test(link.engine))return null;
  const [{prepare},{drawGraph}]=await Promise.all([
    import('../../../js/ai-graph/verify.js'),import('../../../js/ai-graph/draw.js')
  ]);
  const result=await drawGraph(prepare(plan,plan.keyText||''),{printWidth:mm,embedFonts:false});
  if(result.collisions.n||result.collisions.notes.some(t=>t.includes('눈금 뺌'))||result.parts.skippedSeries.length)return null;
  return {data:result.png,width:result.size.wPx,height:result.size.hPx};
}
