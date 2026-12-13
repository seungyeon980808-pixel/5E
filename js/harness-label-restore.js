import { LABEL_READ_PROMPT, parseLabelRead } from './ai-direct-label-plan.js?v=1.7.0-four-session-integration';
import { AI_LABEL_READ_MODEL, labelPlanFromRead, measuredLabelSizes } from './ai-image-label-run.js?v=1.7.0-four-session-integration';
import { snapReadItemsToGlyphInk, eraseBoxOf, finalLabelItems, withGlyphLabelSizes } from './ai-generated-label-snap.js?v=1.7.0-four-session-integration';
import { eraseLabelsAndLeaders } from './ai-label-leader-erase.js?v=1.7.0-four-session-integration';
import { eraseGlyphsInBoxes } from './ai-create-chat.js?v=1.7.0-four-session-integration';

// 기존 생성 그림의 라벨 복원 엔진. 원본은 건드리지 않고 새 편집 초안만 반환한다.
export async function restoreHarnessLabels({data, readImageText, signal}) {
  const check=()=>signal?.throwIfAborted();
  check();
  if(typeof readImageText!=='function')throw Error('연결된 AI가 라벨 읽기를 지원하지 않습니다.');
  if(typeof data!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(data))throw Error('복원할 그림이 없습니다.');
  let items=[];
  for(let attempt=0;attempt<2&&!items.length;attempt++){
    const read=await readImageText({model:AI_LABEL_READ_MODEL,text:LABEL_READ_PROMPT+'\n각 항목에 onDimensionLine을 추가한다. 길이 치수선의 두 화살촉 사이 한가운데 글자가 선과 겹친 경우만 true, 일반 라벨은 false다.',attachments:[data]});
    check();items=parseLabelRead(typeof read==='string'?read:String(read?.text??''));
  }
  if(!items.length)throw Error('읽을 수 있는 라벨이 없습니다. 원본은 유지됩니다.');
  const picture=new Image();picture.src=data;await picture.decode();check();
  const canvas=document.createElement('canvas');canvas.width=picture.naturalWidth;canvas.height=picture.naturalHeight;
  const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(picture,0,0);
  const pixels=g.getImageData(0,0,canvas.width,canvas.height),untouched=pixels.data.slice();
  let snapped=items.map(item=>({...item,glyph:null}));
  try{snapped=snapReadItemsToGlyphInk(untouched,canvas.width,canvas.height,items);}catch{}
  items=snapped.map(({glyph,...item})=>({...item,...eraseBoxOf({...item,glyph})}));
  try{items=eraseLabelsAndLeaders(pixels.data,canvas.width,canvas.height,items).items;}
  catch{pixels.data.set(untouched);items=items.map(item=>({...item,leader:null}));eraseGlyphsInBoxes(pixels.data,canvas.width,canvas.height,items);}
  g.putImageData(pixels,0,0);
  items=finalLabelItems(snapped,items,{redrawn:false});
  let labelPlan=labelPlanFromRead(items,{figureRestore:true}),sized;
  try{sized=await measuredLabelSizes(data,labelPlan.labels,signal);}catch(error){if(error?.name==='AbortError')throw error;}
  labelPlan=withGlyphLabelSizes(labelPlan,items,sized?.sizes);check();
  return {data:canvas.toDataURL('image/png'),labelPlan,count:labelPlan.labels.length};
}
