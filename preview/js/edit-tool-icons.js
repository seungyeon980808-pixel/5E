// 결정 E01(12-08 시안-선도구): 캔버스 도구 칸(index.html #tool-list)과 AI 이미지 창 「직접 편집」 도구 줄이 쓰는 아이콘 한 벌.
// 캔버스 아이콘이 기준이다(틀 20 · 선 1.5). index.html의 같은 도구 아이콘과 글자 하나까지 같아야 한다
// (tests/test-edit-tool-icons.mjs가 맞춰 본다). 바꿀 때는 index.html도 같이 바꾼다.
export const EDIT_TOOL_ICON_ATTRS = 'viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
export const EDIT_TOOL_ICONS = Object.freeze({
  select: '<path d="M4 3 L4 15.5 L7.5 12 L9.8 16.5 L11.7 15.6 L9.4 11.2 L14.5 11 Z"/>',
  rotate: '<path d="M15 5.5 A6.5 6.5 0 1 0 16.5 10"/><polyline points="14,3 16.5,5.5 14,8"/>',
  erase: '<path d="M8.2 15.5 L3.5 10.8 L10.8 3.5 L15.5 8.2 Z"/><line x1="7" y1="15.5" x2="16.5" y2="15.5"/><line x1="6.2" y1="8.1" x2="10.9" y2="12.8"/>',
  crop: '<circle cx="5" cy="14" r="2.2"/><circle cx="5" cy="6" r="2.2"/><line x1="6.9" y1="12.8" x2="17" y2="5"/><line x1="6.9" y1="7.2" x2="17" y2="15"/>',
  text: '<line x1="4" y1="5" x2="16" y2="5"/><line x1="10" y1="5" x2="10" y2="16"/>',
  leader: '<path d="M3 17 L10 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="3" cy="17" r="1.4" fill="currentColor"/><text x="13.5" y="8.5" font-size="9" font-family="serif" text-anchor="middle" dominant-baseline="middle" fill="currentColor">㉠</text>',
  line: '<line x1="4.5" y1="15.5" x2="15.5" y2="4.5"/><circle cx="4.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="4.5" r="1.2" fill="currentColor" stroke="none"/>',
  arrow: '<line x1="4.5" y1="15.5" x2="13" y2="7"/><path d="M16 4 L10.6 6.2 L12.4 7.6 L13.8 9.4 Z" fill="currentColor" stroke="none"/>',
  dimension: '<line x1="3.5" y1="5" x2="3.5" y2="15"/><line x1="16.5" y1="5" x2="16.5" y2="15"/><line x1="6" y1="10" x2="14" y2="10"/><path d="M4 10 L7.5 8.2 L7 10 L7.5 11.8 Z M16 10 L12.5 8.2 L13 10 L12.5 11.8 Z" fill="currentColor" stroke="none"/>',
  'align-y': '<line x1="10" y1="3" x2="10" y2="17"/><rect x="5" y="5.5" width="10" height="3"/><rect x="6.5" y="11.5" width="7" height="3"/>',
  'align-x': '<line x1="3" y1="10" x2="17" y2="10"/><rect x="5.5" y="5" width="3" height="10"/><rect x="11.5" y="6.5" width="3" height="7"/>',
});
// 지시선 라벨처럼 선 속성을 안에서 따로 정하는 아이콘은 바깥 svg에 선 속성을 두지 않는다(index.html과 같게).
const BARE = new Set(['leader']);
export function editToolIcon(id) {
  const inner = EDIT_TOOL_ICONS[id] || '';
  return `<svg ${BARE.has(id) ? 'viewBox="0 0 20 20"' : EDIT_TOOL_ICON_ATTRS} aria-hidden="true">${inner}</svg>`;
}
