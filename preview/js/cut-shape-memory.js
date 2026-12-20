// 1.7.3 밤샘 F039: 자르기 모양(상자·직선·꺾은선·자유곡선)을 고른 것 「하나」만 기억한다.
// 캔버스(5E_image)의 자르기·지연 자르기와 AI 결과 편집의 자르기·지연 자르기가 같은 기억을 쓴다(한쪽에서 고르면 다른 쪽도 이어진다).
// 값은 AI 쪽 이름('box'|'line'|'polyline'|'free')으로 저장하고, 캔버스는 자유곡선을 'freehand'라 부르므로 읽고 쓸 때 바꾼다.
export const CUT_SHAPE_KEY = '5e.cut.shape';
const LEGACY_KEYS = ['5e.cut.mode.crop', '5e.cut.mode.delayed', '5e.ai.cut.shape', '5e.ai.cut.shape.defer'];
const SHAPES = ['box', 'line', 'polyline', 'free'];
const norm = v => (v === 'freehand' ? 'free' : v);
let lastWritten = null;   // 같은 값을 거듭 쓰면 알림을 다시 보내지 않는다
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };

// 저장된 하나를 돌려준다. 새 키가 없으면 옛 키(도구마다 따로 기억하던 값) 중 처음 있는 것을 이어받는다.
export function readCutShape() {
  for (const key of [CUT_SHAPE_KEY, ...LEGACY_KEYS]) {
    const v = norm(read(key));
    if (SHAPES.includes(v)) return v;
  }
  return 'box';
}
export function writeCutShape(shape) {
  const v = norm(shape);
  if (!SHAPES.includes(v)) return;
  if (lastWritten === v) return;
  lastWritten = v;
  try { localStorage.setItem(CUT_SHAPE_KEY, v); } catch { /* 저장 못 해도 이번엔 그대로 */ }
  window.dispatchEvent(new CustomEvent('5e:cut-shape-memory', { detail: { shape: v } }));
}
// 캔버스 쪽 이름('freehand')과 주고받는다.
export const toCanvasShape = v => (norm(v) === 'free' ? 'freehand' : norm(v));
