// 1.7.3(사용자 12-01): 「지연 자르기」의 「자르기 확정」 단추 아이콘 — 빨간 벽돌(엇갈려 쌓인 벽돌 세 줄).
// 캔버스(5E_image)와 AI 결과 편집이 같은 아이콘을 쓴다. 색은 currentColor가 아니라 늘 빨강(확정 = 실제로 자른다).
export const CUT_CONFIRM_ICON = '<svg class="cut-confirm-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'
  + '<g fill="#d9473f" stroke="#8f2420" stroke-width=".8">'
  + '<rect x="2.5" y="4" width="9" height="4.6" rx=".8"/><rect x="12.5" y="4" width="9" height="4.6" rx=".8"/>'
  + '<rect x="2.5" y="9.7" width="4" height="4.6" rx=".8"/><rect x="7.5" y="9.7" width="9" height="4.6" rx=".8"/><rect x="17.5" y="9.7" width="4" height="4.6" rx=".8"/>'
  + '<rect x="2.5" y="15.4" width="9" height="4.6" rx=".8"/><rect x="12.5" y="15.4" width="9" height="4.6" rx=".8"/>'
  + '</g></svg>';

// 자르기 모양 네 가지(Tab으로 상자 → 직선 → 꺾은선 → 자유곡선). 캔버스·AI 결과 편집이 같은 이름·순서를 쓴다.
export const CUT_SHAPES = [['box', '상자'], ['line', '직선'], ['polyline', '꺾은선'], ['free', '자유곡선']];
