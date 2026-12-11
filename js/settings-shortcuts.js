import { keyLabel, IS_MAC } from './platform.js?v=1.7.0-four-session-integration';
// 12-11 A21: ⌘, 키 처리는 앱 공통 표(js/global-shortcuts.js)로 옮겼다 — exam·hwp 안에서도 같은 설정 창이 열린다. 여기는 메뉴 줄의 키 글만.

export const SETTINGS_COMMANDS = [
  { id: 'open-screen', label: '환경 설정', key: ',', alt: false, shift: false, shortcut: 'Ctrl+,' },
];

export function commandKeyLabel(shortcut) {
  return IS_MAC ? shortcut.replace('Ctrl+', '⌘').replace('Alt+', '⌥').replace('Shift+', '⇧') : keyLabel(shortcut);
}

export function settingsShortcutRows() {
  return SETTINGS_COMMANDS.map(command => [command.label, commandKeyLabel(command.shortcut)]);
}

export function initSettingsShortcuts() {
  const render = () => {
    for (const command of SETTINGS_COMMANDS) {
      const button = document.getElementById(command.id);
      if (!button) continue;
      const label = document.createElement('span');
      label.textContent = command.label;
      const shortcut = document.createElement('kbd');
      shortcut.textContent = commandKeyLabel(command.shortcut);
      shortcut.style.cssText = 'margin-left:auto;padding-left:16px;font:inherit;font-size:11.5px;color:var(--text-secondary)';
      button.style.display = 'flex';
      button.style.alignItems = 'center';
      button.replaceChildren(label, shortcut);
      button.title = `${command.label} (${commandKeyLabel(command.shortcut)})`;
    }
  };
  render();
  window.addEventListener('5e:shortcut-platform-change', render);
}
