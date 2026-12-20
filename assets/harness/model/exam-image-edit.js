// 시험지로 넘기기 전에 합성 PNG에 분리된 배경·라벨 원본을 넣는다.
import { labelPaperBounds } from '../../../js/ai-label-edit-model.js?v=1.7.0-four-session-integration';
import { editableClipObjects } from '../../../js/editable-label-clip.js';
import { embedEditablePng, readEditablePng } from '../../../js/editable-png.js?v=1.7.0-four-session-integration';

const decode = data => Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0));
const encode = bytes => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return 'data:image/png;base64,' + btoa(text);
};
async function pngBytes(data) {
  if (data.startsWith('data:image/png;')) return decode(data);
  const image = new Image(); image.src = data; await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  return decode(canvas.toDataURL('image/png'));
}

function attachFigureSource(figure,bytes,edit,width,height) {
  const objects = editableClipObjects(edit, width, height);
  const image = objects[0], id = crypto.randomUUID();
  // 한글에서 원본을 다시 그릴 때도 배경 밖으로 확장된 라벨 여백까지 포함한다.
  const paper=labelPaperBounds(edit.labelPlan,{...image,x:0,y:0});
  const bounds = { x:image.x+paper.x, y:image.y+paper.y, w:paper.w, h:paper.h };
  const source = figure.editable?.source || { version:'0.17', activePageId:id,
    pages:[{ id, name:'그림', artboard:{w:image.w,h:image.h}, guides:[],
    objects:objects.map(o => ({...o, layerId:1})) }] };
  const render = figure.editable?.render || { bounds, options:{includeReferenceImages:true,excludeAllImages:false} };
  const original = {id:figure.editable?.id || id, name:String(figure.name || '그림').slice(0,200),version:1,source,render};
  figure.data = encode(embedEditablePng(bytes, original));
  // 합성 PNG는 figure.data 한 곳에만 둔다. 편집용 원본과 좌표는 유지한다.
  figure.editable = original;
}

export async function resizedFigure(figure,edit,mm){
  const {labelPlanForWidth,sizedImage}=await import('../../exampool/sheet/small-figure.js');
  const next={name:figure.name,...await sizedImage(edit,mm)};
  if(figure.editable?.source){
    attachFigureSource(next,decode(next.data),{...edit,labelPlan:labelPlanForWidth(edit,mm)},next.width,next.height);
  }
  return next;
}

export async function embedExamImageEdits(bundle) {
  // 내보내기 실패·취소가 작업 중 문항을 바꾸지 않도록 복사본에서만 변환한다.
  const result = structuredClone(bundle);
  for (const q of result.questions || []) for (const link of q.authoring?.figures || []) {
    if (!link.imageEdit?.data || !link.imageEdit.labelPlan?.labels?.length) continue;
    const figure = q.blocks?.find(b => b.id === link.blockId)?.figure;
    if (!figure?.data) continue;
    const bytes = await pngBytes(figure.data);
    // 카드에서 직접 고친 원본이 있으면 오래된 AI 계획으로 덮지 않는다.
    if (readEditablePng(bytes)) continue;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16), height = view.getUint32(20);
    let edit=link.imageEdit;
    if((figure.autoFigureSize||figure.pairWidthMm)&&edit.backgroundSize){
      const {labelPlanForWidth}=await import('../../exampool/sheet/small-figure.js');
      edit={...edit,labelPlan:labelPlanForWidth(edit,figure.pairWidthMm||87*figure.autoFigureSize/100)};
    }
    attachFigureSource(figure,bytes,edit,width,height);
  }
  return result;
}
