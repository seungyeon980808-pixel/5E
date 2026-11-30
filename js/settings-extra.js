// 11-29: 설정 메뉴의 「기본 글꼴…」·「단축키 늘 보이기」.
import { installShortcutHints, shortcutsAlwaysShown, setShortcutsAlwaysShown } from './shortcut-hints.js?v=1.7.0-four-session-integration';

export function initSettingsExtra(doc = document) {
  installShortcutHints(doc);
  const toggle = doc.getElementById('toggle-shortcut-hints');
  const bar = doc.getElementById('shortcut-hints-btn');// 1.7.3(사용자 11-30): 머리줄 단추
  const paint = () => {
    const on = shortcutsAlwaysShown();
    if (toggle) { toggle.setAttribute('aria-checked', String(on)); toggle.textContent = on ? '단축키 늘 보이기 ✓' : '단축키 늘 보이기'; }
    if (bar) { bar.setAttribute('aria-pressed', String(on)); bar.dataset.shellTip = on ? '단축키 늘 보이기 켜짐 · 누르면 끔(⌘를 누를 때만 보임)' : '단축키 늘 보이기 · 켜면 키가 늘 보입니다'; }
  };
  const flip = () => { setShortcutsAlwaysShown(!shortcutsAlwaysShown()); paint(); };
  toggle?.addEventListener('click', flip);
  bar?.addEventListener('click', flip);
  doc.defaultView?.addEventListener('5e:shortcut-hints', paint);
  doc.defaultView?.addEventListener('storage', event => { if (event.key === '5e.ui.showShortcuts') paint(); });
  paint();
  doc.getElementById('open-font-defaults')?.addEventListener('click', async () => {
    try {
      const mod = await import('./font-defaults.js?v=1.7.0-four-session-integration');
      mod.openFontDefaults?.();
    } catch (error) { console.warn('[5E] 기본 글꼴 창을 열지 못했습니다', error); }
  });
}
