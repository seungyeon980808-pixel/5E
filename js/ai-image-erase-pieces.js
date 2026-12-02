// 1.7.3 F037: 지우개는 따로 옮기던 조각을 바탕에 합치지 않는다 — 문지른 곳만 지운다(바탕이든 조각이든).
// 바탕은 지우개 처리기(흰색/투명 선택)로, 조각은 같은 문지른 자리를 조각 좌표로 옮겨 투명하게 비운다.
// 비운 뒤 그림이 거의 남지 않은 조각은 뺀다(자르기 상자 「지우기」와 같은 규칙).
import { eraseImageRegion } from './ai-image-erase-core.js?v=1.7.0-four-session-integration';

const MIN_INK = 1, INK_ALPHA = 8;// F177: 조금이라도 남으면 조각을 남긴다
const loadImage = src => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('그림을 읽지 못했습니다.')); img.src = src; });

function reach(operation) {
  const xs = operation.points.map(p => p.x), ys = operation.points.map(p => p.y);
  const pad = operation.mode === 'brush' ? (operation.diameter || 0) / 2 + 2 : 2;
  return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
}
async function hasInk(data, doc) {
  const img = await loadImage(data), c = doc.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > INK_ALPHA && ++n >= MIN_INK) return true;
  return false;
}

// pieces: [{id,x,y,w,h,data}], operation: 지우개 한 번(그림 화소 좌표). → { pieces, changed }
export async function erasePieces(pieces, operation, { signal, doc = document } = {}) {
  const area = reach(operation), next = [];
  let changed = 0;
  for (const piece of pieces || []) {
    if (piece.deleted || area.x1 < piece.x || area.y1 < piece.y || area.x0 > piece.x + piece.w || area.y0 > piece.y + piece.h) { next.push(piece); continue; }
    const result = await eraseImageRegion(piece.data, { ...operation, background: 'transparent',
      points: operation.points.map(p => ({ x: p.x - piece.x, y: p.y - piece.y })) }, { signal });
    if (!result) { next.push(piece); continue; }
    changed++;
    if (await hasInk(result.data, doc)) next.push({ ...piece, data: result.data });
  }
  return { pieces: next, changed };
}
