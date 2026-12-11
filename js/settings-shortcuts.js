import { modKey, shortcutKey, blocksCanvasShortcut } from './platform.js?v=1.7.0-four-session-integration';

// 1.8.0(A11·A14): 설정 ⌘, 와 도움말 · 단축키 ⌘/ — 머리줄 설정 단추 메뉴를 빼면서 단추를 누르던 길 대신
// 공통 메뉴 한 벌(app-common-menu.js window.fiveECommon)을 바로 부른다.
export const SETTINGS_COMMANDS = [
  { common: 'settings', label: '설정', code: 'Comma' },
  { common: 'help', label: '도움말 · 단축키', code: 'Slash' },
];

export function initSettingsShortcuts() {
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || blocksCanvasShortcut(event) || event.repeat || !modKey(event) || event.altKey || event.shiftKey) return;
    const code = event.code || ({ ',': 'Comma', '/': 'Slash' })[shortcutKey(event)];
    const command = SETTINGS_COMMANDS.find(item => item.code === code);
    if (!command || !window.fiveECommon) return;
    event.preventDefault();
    window.fiveECommon.run(command.common);
  });
}
