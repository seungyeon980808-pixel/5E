import { labelEditFrame, labelEditObjects, labelPaperBounds, exportPaperRaster } from './ai-label-edit-model.js?v=1.7.0-four-session-integration';
import { prepareEditableLabelFonts } from './ai-label-typography.js?v=1.7.0-four-session-integration';
import { renderObject } from './render/scene.js?v=1.7.0-four-session-integration';
import { ensureEmbeddedFonts } from './svg-export.js?v=1.7.0-four-session-integration';

const NS = 'http://www.w3.org/2000/svg';
function imageFrom(src) {
  return new Promise((resolve,reject) => {
    const image = new Image(); image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('출력할 이미지를 읽지 못했습니다.'));
    image.src = src;
  });
}

// Use the same native objects and image frame as the editor and canvas output.
// Preserve alpha and the unflattened candidate; this raster is an export only.
export async function visibleImagePng({ data, plan, artboard, onLabels, isCurrent = () => true }) {
  const raster = await imageFrom(data), width = raster.naturalWidth, height = raster.naturalHeight;
  if (!width || !height || width*height > 16_777_216) throw new Error('이미지 출력 크기를 확인하세요.');
  if (!isCurrent()) throw new Error('출력 중 선택한 결과가 바뀌었습니다.');
  if (!plan?.labels?.length && /^data:image\/png;/.test(data)) return data;
  // 1.7.3: 라벨을 그림 밖으로 옮겨 판이 늘어났으면 늘어난 판 전체를 그린다(그림 배율은 그대로, 그림은 판 안 원래 자리).
  if (plan?.labels?.length) await prepareEditableLabelFonts(plan.labels);
  if (plan?.labels?.length) onLabels?.(plan,width,height);
  const frame = plan?.labels?.length ? labelEditFrame(width,height,artboard) : null;
  const objects = frame ? labelEditObjects(plan,frame) : [];
  const paper = frame ? labelPaperBounds(plan,frame,objects) : { x:0, y:0, w:1, h:1, grown:false };
  // 12-14: 판 크기·그림 자리를 따로 반올림하면 그림 가장자리 1px이 잘리거나 라벨 층이 반 픽셀 어긋난다 — 정수 격자 하나로 정한다.
  const raster2 = frame ? exportPaperRaster(paper,frame,width,height) : null;
  const outW = raster2 ? raster2.width : width, outH = raster2 ? raster2.height : height;
  const offX = raster2 ? raster2.offsetX : 0, offY = raster2 ? raster2.offsetY : 0;
  if (outW*outH > 16_777_216) throw new Error('판이 너무 커져 출력할 수 없습니다. 라벨을 그림 가까이로 옮기세요.');
  const canvas = document.createElement('canvas'); canvas.width = outW; canvas.height = outH;
  try {
    const context = canvas.getContext('2d'); context.drawImage(raster,offX,offY);
    // 바탕이 있는 그림이면 늘어난 자리도 흰 종이로 — 투명 바탕 그림은 투명 그대로 둔다.
    if (paper.grown && context.getImageData(offX,offY,1,1).data[3] === 255) {
      context.globalCompositeOperation = 'destination-over'; context.fillStyle = '#fff'; context.fillRect(0,0,outW,outH);
      context.globalCompositeOperation = 'source-over';
    }
    if (plan?.labels?.length) {
      const css = await ensureEmbeddedFonts();
      const svg = document.createElementNS(NS,'svg');
      svg.setAttribute('xmlns',NS); svg.setAttribute('width',outW); svg.setAttribute('height',outH);
      svg.setAttribute('viewBox',`${raster2.viewBox.x} ${raster2.viewBox.y} ${raster2.viewBox.w} ${raster2.viewBox.h}`);
      const style = document.createElementNS(NS,'style'); style.textContent = css; svg.append(style);
      objects.forEach(object => svg.append(renderObject(object)));
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
      let overlay; try { overlay = await imageFrom(url); } finally { URL.revokeObjectURL(url); }
      context.drawImage(overlay,0,0,outW,outH);
    }
    if (!isCurrent()) throw new Error('출력 중 선택한 결과가 바뀌었습니다.');
    return canvas.toDataURL('image/png');
  } finally { canvas.width = canvas.height = 0; }
}
