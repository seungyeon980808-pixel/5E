// 전체 크기 변경에만 적용한다. 끝점 이동과 폭·높이 단독 편집은 기존 의미를 유지한다.
export const scalableEndpoints = new Set([
  'spring', 'standingwave', 'chargefield', 'fieldlines', 'groundarc', 'parabola'
]);

export function detailScale(o) {
  return Number.isFinite(o.detailScale) && o.detailScale > 0 ? o.detailScale : 1;
}

export function scaleAssetDetails(o, src, f) {
  if (!Number.isFinite(f) || f <= 0 || f === 1) return;
  const scale = (key, fallback) => {
    o[key] = (Number.isFinite(src[key]) ? src[key] : fallback) * f;
  };
  switch (src.type) {
    case 'spring':
      scale('radius', src.amplitude ?? 2);
      scale('leadLength', 2);
      return;
    case 'parabola':
      scale('apex', 14);
      return;
    case 'apparatus':
      if (src.kind === 'wire') {
        scale('length', src.w);
        scale('thickness', src.gap ?? Math.max((src.strokeWidth ?? .2) * 6, 1.8));
        o.gap = o.thickness;
      }
      return;
    case 'standingwave':
      scale('amplitude', 4.2);
      break;
    case 'chargefield':
      scale('chargeR', 1.9);
      scale('arrowDist', 6);
      break;
    case 'fieldlines':
      scale('magnetThick', 5.2);
      break;
    case 'circuit':
      scale('bodyScale', 1);
      if (src.element === 'capacitor') scale('gap', 2);
      break;
    case 'solid3d':
      if (src.kind !== 'axes3d' || src.variant !== 'ground') return;
      break;
    default: return;
  }
  // 렌더러 내부에만 있는 여백·접점은 기존 파일의 기본 디자인을 기준으로 누적한다.
  const k = detailScale(src) * f;
  if (Math.abs(k - 1) < 1e-10) delete o.detailScale;
  else o.detailScale = k;
}

// 전기력선 적분 간격과 좌표축 여백은 원래 좌표계에서 계산한다.
// 외부 선 두께와 점선 간격은 인쇄 단위로 유지한다.
export function renderScaledGeometry(obj, render) {
  const k = detailScale(obj);
  if (k === 1) return render(obj);
  const local = {...obj};
  delete local.detailScale;
  const origin = obj.p1 || obj;
  if (obj.p1) {
    local.p2 = {x: origin.x + (obj.p2.x-origin.x)/k, y: origin.y + (obj.p2.y-origin.y)/k};
    for (const key of ['chargeR','arrowDist','magnetThick']) {
      if (Number.isFinite(local[key])) local[key] /= k;
    }
  } else {
    local.w /= k;
    local.h /= k;
  }
  const g = render(local);
  const prev = g.getAttribute('transform') || '';
  g.setAttribute('transform', 'translate('+origin.x+' '+origin.y+') scale('+k+') translate('+(-origin.x)+' '+(-origin.y)+') '+prev);
  for (const node of g.querySelectorAll('[stroke-width],[stroke-dasharray]')) {
    for (const attr of ['stroke-width','stroke-dasharray']) {
      const value = node.getAttribute(attr);
      if (!value) continue;
      const numbers = value.trim().split(/[ ,]+/).map(Number);
      if (numbers.every(Number.isFinite)) node.setAttribute(attr, numbers.map(v=>v/k).join(' '));
    }
  }
  return g;
}
