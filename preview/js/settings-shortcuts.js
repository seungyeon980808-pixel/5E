// 1.8.0(A11·A14·A21): 설정 ⌘, 와 도움말 · 단축키 ⌘/ — 머리줄 설정 단추 메뉴를 빼면서 단추를 누르던 길 대신
// 공통 메뉴 한 벌(app-common-menu.js window.fiveECommon)을 부른다. 키 처리는 앱 공통 표(js/global-shortcuts.js)가 한다 —
// exam·hwp 안에서도 같은 창이 열린다. 여기는 메뉴 줄 이름·키 자리만 남긴다.
export const SETTINGS_COMMANDS = [
  { common: 'settings', label: '설정', code: 'Comma' },
  { common: 'help', label: '도움말 · 단축키', code: 'Slash' },
];

export function initSettingsShortcuts() {
  // 키는 global-shortcuts.js가 받는다(한 일에 키 하나 — 두 곳에서 받으면 창이 두 번 열린다).
}
