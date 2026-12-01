// AI 결과 그림 직접 편집의 자르기(그림 화소 처리).
// 1.7.3 시안 23: 자르기는 「영역 안만 남기기」(cropImageRegion)다. 11-26의 「떼어 옮기는 조각」은 없앴다 —
// 옛 수정본에 조각(draft.pieces)이 남아 있으면 저장·지우개·자르기 전에 바탕 그림에 합친다(flattenPieces).

// decode()는 창이 가려져 있으면 끝나지 않을 때가 있어(확인용 앱에서 4초 넘게 멈춤) load 이벤트로 기다린다.
const loadImage = src => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('그림을 읽지 못했습니다.')); img.src = src; });
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tracePolygon = (g, points) => { g.beginPath(); points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); };

// 1.7.3 시안 23 「자르기 통일」: 영역 안만 남기고 나머지를 버린다(사진 앱의 자르기).
// rect는 남길 영역(그림 화소, 정수 {x,y,w,h}), polygon(자유형, 그림 화소)이 있으면 그 모양 밖은 흰색으로 채운다(지우개의 지운 자리와 같은 종이 색).
export function cropPixelRect(rect, W, H) {
  const x = Math.max(0, Math.min(W - 1, Math.round(rect.x))), y = Math.max(0, Math.min(H - 1, Math.round(rect.y)));
  const w = Math.max(0, Math.min(W, Math.round(rect.x + rect.w)) - x), h = Math.max(0, Math.min(H, Math.round(rect.y + rect.h)) - y);
  return { x, y, w, h };
}
export async function cropImageRegion(source, rect, polygon = null) {
  const img = await loadImage(source), { x, y, w, h } = cropPixelRect(rect, img.naturalWidth, img.naturalHeight);
  if (w < 2 || h < 2) throw new RangeError('자를 영역을 조금 더 크게 그려 주세요.');
  const out = canvasOf(w, h), g = out.getContext('2d');
  if (polygon?.length >= 3) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.translate(-x, -y); tracePolygon(g, polygon); g.clip(); g.drawImage(img, 0, 0);
  } else g.drawImage(img, -x, -y);
  return { data: out.toDataURL('image/png'), x, y, w, h, sourceWidth: img.naturalWidth, sourceHeight: img.naturalHeight };
}

// 저장·지우개·다시 자르기 전에 조각을 바탕에 합친다.
export async function flattenPieces(base, pieces = []) {
  const live = pieces.filter(piece => !piece.deleted);
  if (!live.length) return base;
  const img = await loadImage(base), c = canvasOf(img.naturalWidth, img.naturalHeight), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  for (const piece of live) g.drawImage(await loadImage(piece.data), piece.x, piece.y, piece.w, piece.h);
  return c.toDataURL('image/png');
}
