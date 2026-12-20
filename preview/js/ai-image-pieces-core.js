// AI 결과 그림 직접 편집의 자르기(그림 화소 처리).
// 1.7.3(사용자 12-01 「자르기 다시」): 그림은 바탕(draft.data) + 따로 옮기는 조각(draft.pieces: {id,x,y,w,h,data})이다.
//   · 잘라내기(cutOutRegion) = 영역 부분(보이는 그대로 — 바탕과 조각을 합친 모습)이 새 조각이 되고, 바탕·조각의 그 자리는 비운다.
//   · 지우기(eraseRegion)   = 영역 부분만 비운다(조각 없음).
//   · 선으로 가르기(splitAlongPath) = 열린 선(직선·자유곡선)을 따라 바탕·조각을 나눠, 나뉜 덩어리마다 조각이 된다.
//   비운 자리는 바탕이면 흰색(시험지 종이, 지우개의 지운 자리와 같다), 조각이면 투명. 조각은 거의 흰 화소(245 이상)를 투명하게 해 그림만 옮겨진다.
//   단, 바탕에 투명한 곳이 있으면(지우개 「지운 자리: 투명」 등) 비운 자리도 투명으로 둔다 — 투명이 흰색으로 메워지지 않게(12-02 F176).
//   선으로 가르기는 조각으로 옮겨 간 그림 화소만 바탕에서 비운다(나머지 바탕은 그대로).
//   라벨은 다른 층이라 여기서 건드리지 않는다. 저장·지우개 전에 조각을 바탕에 합친다(flattenPieces).
import { growLabels, labelRegions } from './ai-image-cut-geometry.js?v=1.7.0-four-session-integration';

// decode()는 창이 가려져 있으면 끝나지 않을 때가 있어(확인용 앱에서 4초 넘게 멈춤) load 이벤트로 기다린다.
const loadImage = src => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('그림을 읽지 못했습니다.')); img.src = src; });
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const tracePolygon = (g, points) => { g.beginPath(); points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); };
const WHITE = 245, INK_ALPHA = 8, MIN_INK = 12;
const isInk = (d, i) => d[i + 3] > INK_ALPHA && !(d[i] >= WHITE && d[i + 1] >= WHITE && d[i + 2] >= WHITE);
const newId = () => `piece-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;
const live = pieces => (pieces || []).filter(piece => !piece.deleted);
const boxOf = pts => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
// 바탕 종이: 투명한 화소가 조금이라도(0.1% 넘게) 있으면 투명 바탕 그림으로 본다.
function paperIsClear(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, limit = Math.max(1, Math.floor(w * h * 0.001));
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] === 0 && ++clear >= limit) return true;
  return false;
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// 영역(그림 화소 {x,y,w,h})을 그림 안의 정수 사각형으로.
export function cropPixelRect(rect, W, H) {
  const x = Math.max(0, Math.min(W - 1, Math.round(rect.x))), y = Math.max(0, Math.min(H - 1, Math.round(rect.y)));
  const w = Math.max(0, Math.min(W, Math.round(rect.x + rect.w)) - x), h = Math.max(0, Math.min(H, Math.round(rect.y + rect.h)) - y);
  return { x, y, w, h };
}
// 영역 부분만 잘라 낸 그림(복사용). polygon(자유형)이 있으면 그 모양 밖은 흰색.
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

// 저장·지우개·복사 전에 조각을 바탕에 합친다.
export async function flattenPieces(base, pieces = []) {
  const list = live(pieces);
  if (!list.length) return base;
  const img = await loadImage(base), c = canvasOf(img.naturalWidth, img.naturalHeight), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  for (const piece of list) g.drawImage(await loadImage(piece.data), piece.x, piece.y, piece.w, piece.h);
  return c.toDataURL('image/png');
}

async function pieceCanvas(piece) {
  const c = canvasOf(piece.w, piece.h); c.getContext('2d').drawImage(await loadImage(piece.data), 0, 0, piece.w, piece.h); return c;
}
const inkCount = (g, w, h) => { const d = g.getImageData(0, 0, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (isInk(d, i)) n++; return n; };

// 영역(polygon, 그림 화소) 자리를 바탕(흰색)·조각(투명)에서 비운다. 비운 뒤 그림이 남지 않은 조각은 뺀다.
async function clearRegion(img, pieces, polygon) {
  const W = img.naturalWidth, H = img.naturalHeight, area = boxOf(polygon);
  const base = canvasOf(W, H), bg = base.getContext('2d');
  bg.drawImage(img, 0, 0);
  const clear = paperIsClear(bg, W, H);
  tracePolygon(bg, polygon);
  if (clear) { bg.globalCompositeOperation = 'destination-out'; bg.fill(); bg.globalCompositeOperation = 'source-over'; }
  else { bg.fillStyle = '#fff'; bg.fill(); }
  const next = [];
  for (const piece of live(pieces)) {
    if (!overlaps(piece, area)) { next.push(piece); continue; }
    const c = await pieceCanvas(piece), g = c.getContext('2d');
    g.globalCompositeOperation = 'destination-out'; g.translate(-piece.x, -piece.y); tracePolygon(g, polygon); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
    // 12-03 F177: 그림이 조금이라도 남으면 조각을 남긴다(작은 점·글자 조각이 조용히 사라지지 않게).
    if (inkCount(g, c.width, c.height) >= 1) next.push({ ...piece, data: c.toDataURL('image/png') });
  }
  return { base: base.toDataURL('image/png'), pieces: next };
}
// 바탕과 조각을 합친 모습(보이는 그대로)의 캔버스.
async function flatCanvas(img, pieces) {
  const c = canvasOf(img.naturalWidth, img.naturalHeight), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  for (const piece of live(pieces)) g.drawImage(await loadImage(piece.data), piece.x, piece.y, piece.w, piece.h);
  return c;
}

// ✂ 잘라내기: 영역 부분이 같은 자리의 새 조각(piece)이 되고, 원래 그림에는 그 자리가 빈다.
export async function cutOutRegion(source, pieces, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) throw new RangeError('자를 영역을 조금 더 크게 그려 주세요.');
  const img = await loadImage(source), W = img.naturalWidth, H = img.naturalHeight, area = boxOf(polygon);
  const x = Math.max(0, Math.floor(area.x)), y = Math.max(0, Math.floor(area.y));
  const w = Math.min(W, Math.ceil(area.x + area.w)) - x, h = Math.min(H, Math.ceil(area.y + area.h)) - y;
  if (w < 2 || h < 2) throw new RangeError('자를 영역을 조금 더 크게 그려 주세요.');
  const flat = await flatCanvas(img, pieces);
  const out = canvasOf(w, h), g = out.getContext('2d');
  g.translate(-x, -y); tracePolygon(g, polygon); g.clip(); g.drawImage(flat, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  const pixels = g.getImageData(0, 0, w, h), d = pixels.data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 4) { if (isInk(d, i)) ink++; else d[i + 3] = 0; }
  if (ink < MIN_INK) throw new RangeError('영역 안에 그림이 없습니다.');
  g.putImageData(pixels, 0, 0);
  const piece = { id: newId(), x, y, w, h, data: out.toDataURL('image/png') };
  const rest = await clearRegion(img, pieces, polygon);
  return { base: rest.base, pieces: [...rest.pieces, piece], piece };
}
// ⌫ 지우기: 영역 부분만 비운다.
export async function eraseRegion(source, pieces, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) throw new RangeError('지울 영역을 조금 더 크게 그려 주세요.');
  const img = await loadImage(source), flat = await flatCanvas(img, pieces);
  // 영역 안에 그림이 있는지 먼저 본다(없으면 실행 취소 단계를 만들지 않는다).
  const probe = canvasOf(flat.width, flat.height), pg = probe.getContext('2d');
  tracePolygon(pg, polygon); pg.clip(); pg.drawImage(flat, 0, 0);
  if (inkCount(pg, flat.width, flat.height) < 1) throw new RangeError('영역 안에 지울 그림이 없습니다.');
  return clearRegion(img, pieces, polygon);
}

// 캔버스 하나를 선(path, 이 캔버스 좌표)으로 나눈다. 그림이 있는 덩어리가 둘 이상일 때만 [{x,y,w,h,data}](덩어리 테두리 상자) — 아니면 null.
// moved(선택)를 주면 조각으로 옮겨 간 화소 자리에 1을 적는다(바탕에서 그 화소만 비우려고).
function splitCanvas(canvas, path, lineWidth, moved = null) {
  const w = canvas.width, h = canvas.height, n = w * h;
  const mask = canvasOf(w, h), mg = mask.getContext('2d');
  mg.strokeStyle = '#000'; mg.lineWidth = lineWidth; mg.lineCap = 'round'; mg.lineJoin = 'round';
  mg.beginPath(); path.forEach((p, i) => i ? mg.lineTo(p.x, p.y) : mg.moveTo(p.x, p.y)); mg.stroke();
  const m = mg.getImageData(0, 0, w, h).data, blocked = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) if (m[i * 4 + 3]) { blocked[i] = 1; any = true; }
  if (!any) return null;
  const { labels, count } = labelRegions(blocked, w, h);
  if (count < 2) return null;
  growLabels(labels, w, h, Math.ceil(lineWidth) + 1);
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const ink = new Int32Array(count + 1), x0 = new Int32Array(count + 1).fill(w), y0 = new Int32Array(count + 1).fill(h), x1 = new Int32Array(count + 1).fill(-1), y1 = new Int32Array(count + 1).fill(-1);
  for (let i = 0; i < n; i++) {
    const k = labels[i]; if (!k || !isInk(src, i * 4)) continue;
    ink[k]++; const x = i % w, y = (i - x) / w;
    if (x < x0[k]) x0[k] = x; if (x > x1[k]) x1[k] = x; if (y < y0[k]) y0[k] = y; if (y > y1[k]) y1[k] = y;
  }
  const keep = []; for (let k = 1; k <= count; k++) if (ink[k] >= MIN_INK) keep.push(k);
  if (keep.length < 2) return null;
  if (moved) { const kept = new Uint8Array(count + 1); for (const k of keep) kept[k] = 1; for (let i = 0; i < n; i++) if (kept[labels[i]] && isInk(src, i * 4)) moved[i] = 1; }
  return keep.map(k => {
    const bw = x1[k] - x0[k] + 1, bh = y1[k] - y0[k] + 1, out = canvasOf(bw, bh), og = out.getContext('2d'), data = og.createImageData(bw, bh), d = data.data;
    for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
      const i = (y0[k] + yy) * w + x0[k] + xx; if (labels[i] !== k || !isInk(src, i * 4)) continue;
      const o = (yy * bw + xx) * 4, s = i * 4; d[o] = src[s]; d[o + 1] = src[s + 1]; d[o + 2] = src[s + 2]; d[o + 3] = src[s + 3];
    }
    og.putImageData(data, 0, 0);
    return { x: x0[k], y: y0[k], w: bw, h: bh, data: out.toDataURL('image/png') };
  });
}
// 조각으로 옮겨 가지 않은 그림 화소만 남긴 그림(남은 그림이 없으면 null).
function leftoverCanvas(canvas, moved) {
  const g = canvas.getContext('2d'), data = g.getImageData(0, 0, canvas.width, canvas.height), d = data.data;
  let ink = 0;
  for (let i = 0; i < moved.length; i++) { const o = i * 4; if (moved[i] || !isInk(d, o)) d[o + 3] = 0; else ink++; }
  if (!ink) return null;
  g.putImageData(data, 0, 0);
  return canvas.toDataURL('image/png');
}
// ─ 선으로 가르기: 열린 선(그림 화소 좌표)을 따라 바탕·조각을 나눈다. 나뉜 바탕은 덩어리마다 조각이 되고 바탕 자리는 흰색이 된다.
// split = 실제로 나뉜 그림(바탕·조각) 수. 0이면 아무것도 바꾸지 않는다(호출자가 「가로지르지 않음」을 알린다).
export async function splitAlongPath(source, pieces, path, lineWidth = 2) {
  if (!Array.isArray(path) || path.length < 2) return { base: source, pieces: live(pieces), split: 0, created: [] };
  const img = await loadImage(source), W = img.naturalWidth, H = img.naturalHeight, area = boxOf(path);
  let base = source, split = 0;
  const next = [], created = [];
  const baseCanvas = canvasOf(W, H), bctx = baseCanvas.getContext('2d'); bctx.drawImage(img, 0, 0);
  const moved = new Uint8Array(W * H);
  const parts = splitCanvas(baseCanvas, path, lineWidth, moved);
  if (parts) {
    split++;
    // 조각으로 옮겨 간 그림 화소만 비운다 — 흰 바탕이면 흰색, 투명 바탕이면 투명(원래 투명한 곳은 그대로 투명).
    const clear = paperIsClear(bctx, W, H), data = bctx.getImageData(0, 0, W, H), d = data.data;
    for (let i = 0; i < moved.length; i++) {
      if (!moved[i]) continue;
      const o = i * 4;
      if (clear) d[o + 3] = 0; else { d[o] = 255; d[o + 1] = 255; d[o + 2] = 255; d[o + 3] = 255; }
    }
    bctx.putImageData(data, 0, 0);
    base = baseCanvas.toDataURL('image/png');
    for (const part of parts) { const piece = { id: newId(), ...part }; next.push(piece); created.push(piece); }
  }
  for (const piece of live(pieces)) {
    const grown = { x: area.x - lineWidth, y: area.y - lineWidth, w: area.w + lineWidth * 2, h: area.h + lineWidth * 2 };
    const canvas = overlaps(piece, grown) ? await pieceCanvas(piece) : null, pieceMoved = canvas ? new Uint8Array(canvas.width * canvas.height) : null;
    const pieceParts = canvas ? splitCanvas(canvas, path.map(p => ({ x: p.x - piece.x, y: p.y - piece.y })), lineWidth, pieceMoved) : null;
    if (!pieceParts) { next.push(piece); continue; }
    split++;
    // 12-03 F177: 조각이 되지 못한 작은 덩어리(점·글자 조각)는 버리지 않고 원래 조각 자리에 남긴다.
    const rest = leftoverCanvas(canvas, pieceMoved);
    if (rest) { const made = { ...piece, id: newId(), data: rest }; next.push(made); created.push(made); }
    for (const part of pieceParts) { const made = { id: newId(), ...part, x: piece.x + part.x, y: piece.y + part.y }; next.push(made); created.push(made); }
  }
  // 바탕에서 나온 조각이 앞(맨 아래)이라 원래 있던 조각은 그 위에 그대로 보인다.
  return { base, pieces: next, split, created };
}
