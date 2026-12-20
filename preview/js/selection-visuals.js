export const SELECTION_COLOR = "#0969da";
// 묶음(⌘G) 전체가 선택됐을 때 바깥 상자·구성원 점선 색(12-03 되살림). 캔버스는 늘 흰 종이라
// SELECTION_COLOR처럼 어두운 화면용 색은 따로 두지 않는다.
export const GROUP_SELECTION_COLOR = "#2f9e44";
export const SELECTION_MARQUEE_FILL = "rgba(9,105,218,0.08)";
export const SELECTION_HANDLE_COUNT = 8;
export const SELECTION_STROKE_PX = 1;
export const SELECTION_DASH_PX = [4, 3];
export const SELECTION_HANDLE_PX = 8;
export const SELECTION_HIT_PX = 24;

export function selectionVisualMetrics(zoom) {
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return {
    strokeWorld: SELECTION_STROKE_PX / scale,
    handleWorld: SELECTION_HANDLE_PX / scale,
    hitWorld: SELECTION_HIT_PX / scale,
    dashWorld: SELECTION_DASH_PX.map((value) => value / scale),
  };
}

export function selectionScaleForSvg(svg, viewBox) {
  const rect = svg?.getBoundingClientRect?.();
  if (!rect || !viewBox || !(viewBox.w > 0) || !(viewBox.h > 0)) return 1;
  return Math.min(rect.width / viewBox.w, rect.height / viewBox.h);
}
