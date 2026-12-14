// 11-11: 파일·붙여넣기·캡처로 넣은 그림의 출처(기출/교과서)를 픽셀 색으로 자동 판단한다.
// 순수 함수만 둔다(DOM·캔버스 의존 없음). 호출자가 캔버스에서 RGBA 픽셀을 읽어 넘긴다.

export const SOURCE_DETECT_MAX_SIDE = 256;
export const SOURCE_DETECT_EXAM_MAX = 0.005;   // 유채색 비율 0.5% 미만 → 기출(무채색에 가까움)
export const SOURCE_DETECT_GENERAL_MIN = 0.03; // 유채색 비율 3% 초과 → 교과서(색이 뚜렷함)

// 11-11: 한 픽셀이 「유채색」인지. 채널 차이가 40보다 크고, 거의 흰색(세 채널 모두 235 이상)은 뺀다.
export function isColoredPixel(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min <= 40) return false;
  if (min >= 235) return false;
  return true;
}

// 11-11: 긴 변이 maxSide를 넘으면 줄여 표본을 만든다(최근접 샘플링, 투명 픽셀은 흰색으로 본다).
export function downscaleRgba(data, width, height, maxSide = SOURCE_DETECT_MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) / scale));
      const si = (sy * width + sx) * 4;
      const di = (y * w + x) * 4;
      const alpha = data[si + 3] / 255;
      out[di] = 255 - (255 - data[si]) * alpha;
      out[di + 1] = 255 - (255 - data[si + 1]) * alpha;
      out[di + 2] = 255 - (255 - data[si + 2]) * alpha;
      out[di + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

// 12-14: 종이 색 맞추기. 누렇게 바랜 종이·조명 아래 찍은 시험지·색 틀어진 스캔은 흑백 그림이어도 모든 픽셀이 한쪽 색으로 기울어
// 유채색 3%를 넘겨 교과서로 갔다(기출 → 교과서 오판). 가장 밝은 픽셀들(종이)의 평균 색이 옅은 한쪽 색이면 그 색을 흰색으로 맞춘 뒤 센다.
// 바탕 자체가 뚜렷한 색(채널 차이 64 초과, 예: 하늘색 바탕)이거나 어두운 그림이면 맞추지 않는다 — 색 바탕 교과서 그림을 흑백으로 오판하지 않게.
// 옅은 색 바탕 위라도 뚜렷한 색 칠은 맞춘 뒤에도 유채색으로 남아 교과서로 간다.
export const SOURCE_DETECT_PAPER_SHARE = 0.25;   // 밝기 상위 25%를 종이로 본다
export const SOURCE_DETECT_PAPER_MIN = 150;      // 종이의 가장 밝은 채널이 이보다 어두우면 종이가 아니다
export const SOURCE_DETECT_PAPER_TINT_MAX = 64;  // 종이 색의 채널 차이가 이 안이면 「바랜 종이」로 보고 맞춘다
export function estimatePaperTone(data, width, height) {
  const total = width * height;
  if (!total) return null;
  const hist = new Uint32Array(256);
  for (let i = 0; i < total * 4; i += 4) hist[(data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000 | 0] += 1;
  const need = Math.max(1, Math.ceil(total * SOURCE_DETECT_PAPER_SHARE));
  let threshold = 255, count = 0;
  for (; threshold > 0; threshold--) { count += hist[threshold]; if (count >= need) break; }
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < total * 4; i += 4) {
    if (((data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000 | 0) < threshold) continue;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
  }
  if (!n) return null;
  const tone = { r: r / n, g: g / n, b: b / n };
  const max = Math.max(tone.r, tone.g, tone.b), min = Math.min(tone.r, tone.g, tone.b);
  if (max < SOURCE_DETECT_PAPER_MIN || min <= 0) return null;
  if (max - min > SOURCE_DETECT_PAPER_TINT_MAX) return null;
  return tone;
}

// 11-11: 유채색 픽셀 비율(0~1). 빈 그림이면 0. 12-14: paperTone을 주면 그 종이 색을 흰색으로 맞춘 뒤 센다.
export function coloredPixelRatio(data, width, height, paperTone = null) {
  const total = width * height;
  if (!total) return 0;
  const kr = paperTone ? 255 / paperTone.r : 1, kg = paperTone ? 255 / paperTone.g : 1, kb = paperTone ? 255 / paperTone.b : 1;
  let colored = 0;
  for (let i = 0; i < total * 4; i += 4) {
    const r = Math.min(255, data[i] * kr), g = Math.min(255, data[i + 1] * kg), b = Math.min(255, data[i + 2] * kb);
    if (isColoredPixel(r, g, b)) colored += 1;
  }
  return colored / total;
}

// 11-11: 비율로 출처를 정한다. 애매하면 'ambiguous'(사용자가 고를 때까지 기다린다).
export function sourceKindForColoredRatio(ratio) {
  if (!Number.isFinite(ratio)) return 'ambiguous';
  if (ratio < SOURCE_DETECT_EXAM_MAX) return 'exam';
  if (ratio > SOURCE_DETECT_GENERAL_MIN) return 'general';
  return 'ambiguous';
}

// 11-11: 픽셀 → 표본 축소 → 비율 → 출처. 결과에 판단 근거(ratio)를 함께 준다.
// 12-14: 종이 색을 맞춘 비율로 정한다(바랜 종이·색 틀어진 스캔의 흑백 기출이 교과서로 가지 않게). 맞추지 않은 비율은 rawRatio.
export function detectImageSourceKind(data, width, height) {
  const small = downscaleRgba(data, width, height);
  const rawRatio = coloredPixelRatio(small.data, small.width, small.height);
  const paperTone = rawRatio >= SOURCE_DETECT_EXAM_MAX ? estimatePaperTone(small.data, small.width, small.height) : null;
  // 맞추기는 종이 색 때문에 생긴 가짜 유채색만 빼는 일이다 — 맞춘 뒤 오히려 늘면 맞추지 않은 값을 쓴다.
  const ratio = paperTone ? Math.min(rawRatio, coloredPixelRatio(small.data, small.width, small.height, paperTone)) : rawRatio;
  return { kind: sourceKindForColoredRatio(ratio), ratio, rawRatio, paperTone };
}
