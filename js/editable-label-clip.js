import { labelEditFrame, labelEditObjects, manualLabelPlan } from './ai-label-edit-model.js?v=1.7.0-four-session-integration';

// 출력과 같은 배율로 라벨을 만든다. 합성 PNG와 분리한 배경을 혼동하지 않는다.
export function editableClipObjects(candidate, width, height, artboard = { w:100, h:100 }) {
  if (!candidate?.data || !candidate.labelPlan?.labels?.length) return null;
  if (candidate.backgroundSize) ({width,height}=candidate.backgroundSize);
  if (!(width > 0 && height > 0)) throw Error('배경 그림 크기를 확인할 수 없습니다.');
  const plan = manualLabelPlan(candidate);
  const frame = labelEditFrame(width, height, artboard);
  const image = { ...frame, id:crypto.randomUUID(), type:'image', src:candidate.data,
    x:-frame.w/2, y:-frame.h/2, mode:'edit', opacity:1, aspectLocked:true,
    exportable:true, locked:false, positionLocked:false, imageSelectionLocked:false,
    cutouts:[], aiEditableLabelPlan:plan, aiLabelEditingBackground:true };
  const objects = [image, ...labelEditObjects(plan, image, () => crypto.randomUUID())];
  const groupId = crypto.randomUUID();
  for (const member of objects) member.groupId = groupId;
  return objects;
}

export function clipImageEdit(item) {
  if (!Array.isArray(item?.objects)) return null;
  const image = item.objects.find(o=>o?.type==='image' && o.aiEditableLabelPlan?.labels?.length);
  if (!image?.src || item.objects.some(o=>o!==image && o?.aiParentImageId!==image.id)) return null;
  return {data:image.src, labelPlan:structuredClone(image.aiEditableLabelPlan)};
}
