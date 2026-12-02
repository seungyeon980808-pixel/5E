// 1.7.3(사용자 12-01·12-03 시안 25): 「자르기 확정」 단추 아이콘 = 날을 오므린 가위(벌린 가위와 같은 그림체, 날만 오므림).
// 캔버스(5E_image)와 AI 결과 편집이 같은 아이콘을 쓴다. 색은 currentColor — 단추가 벽돌색(--ds-danger)을 입힌다(확정 = 실제로 자른다).
export const CUT_CONFIRM_ICON = '<svg class="cut-confirm-icon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<circle cx="4.6" cy="6.2" r="2.2"/><circle cx="4.6" cy="13.8" r="2.2"/><path d="M6.6 7.3 10.6 10 6.6 12.7"/><path d="M10.6 10H17.8"/><path d="M10.6 9.1 17.8 10"/></svg>';
// 도구 단추·AI 도구 격자의 자르기 = 벌린 가위(index.html 왼쪽 도구와 같은 그림). 24칸 격자용 안쪽 그림.
export const CUT_OPEN_SCISSORS_INNER = '<g transform="scale(1.2)"><circle cx="5" cy="14" r="2.2"/><circle cx="5" cy="6" r="2.2"/><line x1="6.9" y1="12.8" x2="17" y2="5"/><line x1="6.9" y1="7.2" x2="17" y2="15"/></g>';
// 자르기 모양 네 가지(Tab으로 상자 → 직선 → 꺾은선 → 자유곡선). 캔버스·AI 결과 편집이 같은 이름·순서를 쓴다.
export const CUT_SHAPES = [['box', '상자'], ['line', '직선'], ['polyline', '꺾은선'], ['free', '자유곡선']];
