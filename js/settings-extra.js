// 11-29: 설정 메뉴의 「기본 글꼴…」·「단축키 늘 보이기」.
import { installShortcutHints, shortcutsAlwaysShown, setShortcutsAlwaysShown } from './shortcut-hints.js?v=1.7.3-1129';

export function initSettingsExtra(doc = document) {
  installShortcutHints(doc);
  const toggle = doc.getElementById('toggle-shortcut-hints');
  const paint = () => {
    if (!toggle) return;
    const on = shortcutsAlwaysShown();
    toggle.setAttribute('aria-checked', String(on));
    toggle.textContent = on ? '단축키 늘 보이기 ✓' : '단축키 늘 보이기';
  };
  toggle?.addEventListener('click', () => { setShortcutsAlwaysShown(!shortcutsAlwaysShown()); paint(); });
  paint();
  doc.getElementById('open-font-defaults')?.addEventListener('click', async () => {
    try {
      const mod = await import('./font-defaults.js?v=1.7.3-1129');
      mod.openFontDefaults?.();
    } catch (error) { console.warn('[5E] 기본 글꼴 창을 열지 못했습니다', error); }
  });
}
